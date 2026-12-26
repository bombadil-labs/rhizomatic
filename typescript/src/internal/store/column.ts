// Column adapter turning a local Store and an external CoverageSigner into evaluator callbacks.

import { GENERATION, PROFILE, sha256 } from "../assertion.ts";
import type { StrictAnswer } from "../acquire.ts";
import { Budget, resolveLimits, type Limits } from "../budget.ts";
import { registerSelfSignedLookup, type Candidates, type RosterEntry } from "../coverage.ts";
import { primeOrderPoint, readLocalSigner, type KeySigner } from "../ed25519.ts";
import { fixed32, makeObservation, makeReceipt } from "../evidence.ts";
import { scanItem } from "../framing.ts";
import { latin1 } from "../octets.ts";
import type { ContextColumn } from "../program.ts";
import { signRef } from "../proof.ts";
import { encodeRequest, inspectRequest, isRequest, makePrefixIn, type Cutoff, type Request } from "../request.ts";
import { equal, Writer } from "../restricted.ts";
import { envelope } from "../wire.ts";
import type { RootColumn } from "../root.ts";
import type { Store } from "./index.ts";

const OBSERVATION_TOKEN_DOMAIN = "rhizomatic.store.observation";

export type { KeySigner };

/** External signer pair for coverage receipts (issuer K) and observations (observer J). */
export interface CoverageSigner {
  readonly issuer: KeySigner;
  readonly observer: KeySigner;
}

export interface StoreColumnConfig {
  readonly name: string;
  readonly source: Uint8Array;
  readonly revision: Uint8Array;
  readonly boundary: Uint8Array;
  readonly cutoffs?: readonly Cutoff[];
  readonly trust: {
    readonly authority: Uint8Array;
    readonly choice: Uint8Array;
    readonly accepted: readonly { readonly issuer: Uint8Array; readonly observer: Uint8Array }[];
  };
  readonly limits?: Limits;
}

interface Authority {
  readonly issuer: Uint8Array;
  readonly observer: Uint8Array;
}

interface HeldEvidence {
  readonly body: Uint8Array;
  readonly proof: Uint8Array;
}

function nonemptyBytes(value: unknown, what: string): Uint8Array {
  if (!(value instanceof Uint8Array) || value.length === 0) throw new TypeError(`${what} must be a nonempty Uint8Array`);
  return new Uint8Array(value);
}

function require32(value: unknown, what: string): Uint8Array {
  const copy = fixed32(value);
  if (copy === null) throw new TypeError(`${what} must be a 32-octet Uint8Array`);
  return copy;
}

function readSigner(value: unknown, what: string): KeySigner {
  if (readLocalSigner(value) !== undefined) return value as KeySigner;
  if (typeof value !== "object" || value === null) throw new TypeError(`${what} must be an object with key and sign`);
  const s = value as Record<string, unknown>;
  const key = require32(s.key, `${what}.key`);
  if (!primeOrderPoint(key)) throw new TypeError(`${what}.key must be a valid Ed25519 public key`);
  if (typeof s.sign !== "function") throw new TypeError(`${what}.sign must be a function`);
  return { key, sign: s.sign as (message: Uint8Array) => Uint8Array };
}

function readAuthorities(value: unknown): readonly Authority[] {
  if (!Array.isArray(value)) throw new TypeError("config.trust.accepted must be an array");
  const seen = new Set<string>();
  return value.map((item) => {
    if (typeof item !== "object" || item === null) throw new TypeError("each accepted authority must be an object");
    const fields = item as Record<string, unknown>;
    const issuer = require32(fields.issuer, "accepted issuer");
    const observer = require32(fields.observer, "accepted observer");
    const k = latin1(issuer);
    if (seen.has(k)) throw new TypeError("accepted authorities must name each issuer once");
    seen.add(k);
    return { issuer, observer };
  });
}

/** Deterministic 32-octet observation token over (q, K, J, receiptRef); distinct whenever K's receipt changes. */
function observationToken(q: Request, issuer: Uint8Array, observer: Uint8Array, receiptRef: Uint8Array): Uint8Array {
  return sha256(
    new Writer()
      .head(4, 7).text(OBSERVATION_TOKEN_DOMAIN).head(0, GENERATION).text(PROFILE)
      .bstr(encodeRequest(q)).bstr(issuer).bstr(observer).bstr(receiptRef)
      .finish(),
  );
}

/** Adapts a local Store and an external CoverageSigner into one evaluator column. Caches signed coverage for one run and never clears it; create one column per run and drop it afterward. */
export function storeColumn(store: Store, config: StoreColumnConfig, signer: CoverageSigner): RootColumn & ContextColumn {
  if (typeof store !== "object" || store === null || typeof store.query !== "function") {
    throw new TypeError("store must provide a query function");
  }
  if (typeof config !== "object" || config === null) throw new TypeError("config must be an object");
  if (typeof config.name !== "string" || !config.name.isWellFormed()) throw new TypeError("config.name must be well-formed Text");

  const prefix = makePrefixIn(
    { source: config.source, revision: config.revision, boundary: config.boundary, cutoffs: config.cutoffs ?? [] },
    null,
    new Budget(),
  );
  const source = prefix.bytes.slice(prefix.source.start, prefix.source.end);
  const revision = prefix.bytes.slice(prefix.revision.start, prefix.revision.end);
  const boundary = prefix.bytes.slice(prefix.boundary.start, prefix.boundary.end);
  const cutoffs: Cutoff[] = prefix.cutoffs.map((c) => [c.op, c.time, c.untimed] as const);

  if (typeof config.trust !== "object" || config.trust === null) throw new TypeError("config.trust must be an object");
  const trustAuthority = nonemptyBytes(config.trust.authority, "config.trust.authority");
  const trustChoice = nonemptyBytes(config.trust.choice, "config.trust.choice");
  const accepted = readAuthorities(config.trust.accepted);
  const limits = config.limits === undefined ? undefined : resolveLimits(config.limits);

  if (typeof signer !== "object" || signer === null) throw new TypeError("signer must be an object with issuer and observer");
  const issuer = readSigner(signer.issuer, "signer.issuer");
  const observer = readSigner(signer.observer, "signer.observer");
  const matchIndex = accepted.findIndex((a) => equal(a.issuer, issuer.key) && equal(a.observer, observer.key));

  const held = new Map<string, HeldEvidence>();
  const emptyAnswers = new Map<string, Uint8Array>();
  const VALUE_PREFIX = envelope(5, "rhizomatic.value");
  const isEmptySetResponse = (rows: Uint8Array): boolean => {
    if (rows.length <= VALUE_PREFIX.length + 1 || !equal(rows.subarray(0, VALUE_PREFIX.length), VALUE_PREFIX)) return false;
    const t = scanItem(rows, VALUE_PREFIX.length);
    return t !== null && t.end === rows.length - 1 && rows[t.end] === 0x80;
  };
  const matchesColumn = (q: Request): boolean => {
    const f = inspectRequest(q);
    return equal(f.source, source) && equal(f.revision, revision) && equal(f.boundary, boundary);
  };
  const nullPins = (): RosterEntry[] => accepted.map((a) => ({ issuer: new Uint8Array(a.issuer), pin: null }));
  const queryOpts = (includeBodies: boolean) =>
    limits === undefined ? { allowBatch: true, includeBodies } : { allowBatch: true, includeBodies, limits };

  function pins(q: Request): readonly RosterEntry[] {
    if (!isRequest(q)) throw new TypeError("expected a checked Request");
    if (accepted.length === 0) return [];
    if (matchIndex < 0 || !matchesColumn(q)) return nullPins();

    const [ans] = store.query([q], queryOpts(false));
    if (ans === undefined || ans.kind === "missing") return nullPins();
    if (ans.kind === "complete" && isEmptySetResponse(ans.rows)) emptyAnswers.set(latin1(encodeRequest(q)), ans.rows);

    const receipt = makeReceipt({
      request: q, author: issuer.key, qualification: ans.qualification,
      answer: ans.kind === "complete" ? ans.digest : null,
    }, limits);
    if (!receipt.ok) throw new Error("failed to encode coverage receipt");
    const receiptProof = signRef(receipt.ref, issuer).proof;

    const token = observationToken(q, issuer.key, observer.key, receipt.ref);
    const obs = makeObservation({
      request: q, author: observer.key, issuer: issuer.key, token, members: [receipt.ref],
    }, limits);
    if (!obs.ok) throw new Error("failed to encode coverage observation");
    const obsProof = signRef(obs.ref, observer).proof;

    held.set(latin1(receipt.ref), { body: receipt.bytes, proof: receiptProof });
    held.set(latin1(obs.ref), { body: obs.bytes, proof: obsProof });

    return accepted.map((a, i) => (
      i === matchIndex
        ? { issuer: new Uint8Array(a.issuer), pin: { observer: new Uint8Array(a.observer), observation: new Uint8Array(obs.ref) } }
        : { issuer: new Uint8Array(a.issuer), pin: null }
    ));
  }

  function lookup(ref: Uint8Array): Candidates | null {
    if (!(ref instanceof Uint8Array) || ref.length !== 32) return null;
    const hit = held.get(latin1(ref));
    return hit === undefined ? null : { bodies: [new Uint8Array(hit.body)], proofs: [new Uint8Array(hit.proof)] };
  }
  registerSelfSignedLookup(lookup, (ref, proof) => { const hit = held.get(latin1(ref)); return hit !== undefined && equal(hit.proof, proof); });

  function answer(q: Request): StrictAnswer {
    if (!isRequest(q)) throw new TypeError("expected a checked Request");
    if (!matchesColumn(q)) return { response: null, candidates: [] };
    const cachedEmpty = emptyAnswers.get(latin1(encodeRequest(q)));
    if (cachedEmpty !== undefined) return { response: cachedEmpty, candidates: [] };
    const [ans] = store.query([q], queryOpts(true));
    if (ans === undefined || ans.kind !== "complete") return { response: null, candidates: [] };
    return { response: ans.rows, candidates: ans.bodies ?? [] };
  }

  return {
    name: config.name, source: new Uint8Array(source), revision: new Uint8Array(revision), boundary: new Uint8Array(boundary),
    cutoffs: cutoffs.map((c) => [...c] as const), generation: GENERATION, profile: PROFILE,
    trust: { authority: trustAuthority, choice: trustChoice },
    pins, lookup, answer,
  };
}
