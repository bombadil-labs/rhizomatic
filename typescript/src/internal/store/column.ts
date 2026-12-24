// Column adapter turning a local Store and an external CoverageSigner into evaluator callbacks.

import { GENERATION, PROFILE, sha256 } from "../assertion.ts";
import type { StrictAnswer } from "../acquire.ts";
import type { Limits } from "../budget.ts";
import type { Candidates, RosterEntry } from "../coverage.ts";
import { makeObservation, makeReceipt } from "../evidence.ts";
import { latin1 } from "../octets.ts";
import type { ContextColumn } from "../program.ts";
import { SIGNATURE_DOMAIN } from "../proof.ts";
import { encodeRequest, inspectRequest, isRequest, type Cutoff, type Request } from "../request.ts";
import { equal, Writer } from "../restricted.ts";
import type { RootColumn } from "../root.ts";
import type { Store } from "./index.ts";

const PROOF_MESSAGE_DOMAIN = "rhizomatic.proof";
const OBSERVATION_TOKEN_DOMAIN = "rhizomatic.store.observation";

/** External signing handle for one Ed25519 key; private key material stays outside the store. */
export interface KeySigner {
  readonly key: Uint8Array;
  readonly sign: (message: Uint8Array) => Uint8Array;
}

/** External signer pair for coverage receipts (issuer K) and observations (observer J). */
export interface CoverageSigner {
  readonly issuer: KeySigner;
  readonly observer: KeySigner;
}

/** One accepted (issuer K, observer J) pair under a coverage trust choice. */
export interface AcceptedAuthority {
  readonly issuer: Uint8Array;
  readonly observer: Uint8Array;
}

/** Trust coordinate recorded in the invocation, with optional accepted authority filter for pins. */
export interface StoreTrust {
  readonly authority: Uint8Array;
  readonly choice: Uint8Array;
  readonly accepted?: readonly AcceptedAuthority[] | ((q: Request) => readonly AcceptedAuthority[]);
}

export interface StoreColumnConfig {
  readonly name: string;
  readonly source: Uint8Array;
  readonly revision: Uint8Array;
  readonly boundary: Uint8Array;
  readonly cutoffs?: readonly Cutoff[];
  readonly generation?: number;
  readonly profile?: string;
  readonly trust: StoreTrust;
  readonly allowBatch?: boolean;
  readonly limits?: Limits;
}

export type StoreColumn = RootColumn & ContextColumn & {
  readonly answer: (q: Request) => StrictAnswer;
};

interface HeldEvidence {
  readonly body: Uint8Array;
  readonly proof: Uint8Array;
}

function nonemptyBytes(value: unknown, what: string): Uint8Array {
  if (!(value instanceof Uint8Array) || value.length === 0) {
    throw new TypeError(`${what} must be a nonempty Uint8Array`);
  }
  return new Uint8Array(value);
}

function fixed32(value: unknown, what: string): Uint8Array {
  if (!(value instanceof Uint8Array) || value.length !== 32) {
    throw new TypeError(`${what} must be a 32-octet Uint8Array`);
  }
  return new Uint8Array(value);
}

function readSigner(value: unknown, what: string): { readonly key: Uint8Array; readonly sign: (message: Uint8Array) => Uint8Array } {
  if (typeof value !== "object" || value === null) throw new TypeError(`${what} must be an object with key and sign`);
  const s = value as Record<string, unknown>;
  const key = fixed32(s.key, `${what}.key`);
  if (typeof s.sign !== "function") throw new TypeError(`${what}.sign must be a function`);
  return { key, sign: s.sign as (message: Uint8Array) => Uint8Array };
}

function readAuthorities(value: unknown): readonly AcceptedAuthority[] {
  if (!Array.isArray(value)) throw new TypeError("accepted authorities must be an array");
  const seen = new Set<string>();
  const out: AcceptedAuthority[] = [];
  for (const item of value) {
    if (typeof item !== "object" || item === null) throw new TypeError("each accepted authority must be an object");
    const fields = item as Record<string, unknown>;
    const issuer = fixed32(fields.issuer, "accepted issuer");
    const observer = fixed32(fields.observer, "accepted observer");
    const k = latin1(issuer);
    if (seen.has(k)) throw new TypeError("accepted authorities must name each issuer once");
    seen.add(k);
    out.push({ issuer, observer });
  }
  return out;
}

function copyCutoffs(value: unknown): Cutoff[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new TypeError("cutoffs must be an array");
  return value.map((item) => {
    if (!Array.isArray(item) || item.length !== 3) throw new TypeError("each cutoff must be a [op, time, includeUntimed] triple");
    const [op, time, includeUntimed] = item as unknown[];
    if (typeof op !== "number" || typeof time !== "bigint" || typeof includeUntimed !== "boolean") {
      throw new TypeError("each cutoff must be [number, bigint, boolean]");
    }
    return [op, time, includeUntimed] as const;
  });
}

/** Builds a 167-octet detached proof (spec/alg2/03-proofs.md §1) using an external signer. */
function buildProof(sign: (message: Uint8Array) => Uint8Array, key: Uint8Array, ref: Uint8Array): Uint8Array {
  const message = new Writer()
    .head(4, 5).text(PROOF_MESSAGE_DOMAIN).head(0, GENERATION).text(PROFILE)
    .bstr(key).bstr(ref)
    .finish();
  const signature = sign(new Uint8Array(message));
  if (!(signature instanceof Uint8Array) || signature.length !== 64) {
    throw new TypeError("signer must return a 64-octet signature");
  }
  return new Writer()
    .head(4, 6).text(SIGNATURE_DOMAIN).head(0, GENERATION).text(PROFILE)
    .bstr(key).bstr(ref).bstr(signature)
    .finish();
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

/** Adapts a local Store and an external CoverageSigner into one evaluator column. */
export function storeColumn(store: Store, config: StoreColumnConfig, signer: CoverageSigner): StoreColumn {
  if (typeof store !== "object" || store === null || typeof store.query !== "function") {
    throw new TypeError("store must provide a query function");
  }
  if (typeof config !== "object" || config === null) throw new TypeError("config must be an object");
  if (typeof config.name !== "string" || !config.name.isWellFormed()) throw new TypeError("config.name must be well-formed Text");
  const source = nonemptyBytes(config.source, "config.source");
  const revision = nonemptyBytes(config.revision, "config.revision");
  const boundary = nonemptyBytes(config.boundary, "config.boundary");
  const cutoffs = copyCutoffs(config.cutoffs);
  const generation = config.generation ?? GENERATION;
  if (typeof generation !== "number" || !Number.isSafeInteger(generation)) throw new TypeError("config.generation must be a safe integer");
  const profile = config.profile ?? PROFILE;
  if (typeof profile !== "string") throw new TypeError("config.profile must be Text");

  if (typeof config.trust !== "object" || config.trust === null) throw new TypeError("config.trust must be an object");
  const trustAuthority = nonemptyBytes(config.trust.authority, "config.trust.authority");
  const trustChoice = nonemptyBytes(config.trust.choice, "config.trust.choice");
  const rawAccepted = config.trust.accepted;
  if (rawAccepted !== undefined && typeof rawAccepted !== "function" && !Array.isArray(rawAccepted)) {
    throw new TypeError("config.trust.accepted must be an array or a function");
  }
  const staticAccepted = Array.isArray(rawAccepted) ? readAuthorities(rawAccepted) : null;
  const dynamicAccepted = typeof rawAccepted === "function" ? rawAccepted : null;

  if (config.allowBatch !== undefined && typeof config.allowBatch !== "boolean") {
    throw new TypeError("config.allowBatch must be a boolean");
  }
  const allowBatch = config.allowBatch === true;
  const limits = config.limits === undefined ? undefined : { ...config.limits };

  if (typeof signer !== "object" || signer === null) throw new TypeError("signer must be an object with issuer and observer");
  const issuer = readSigner(signer.issuer, "signer.issuer");
  const observer = readSigner(signer.observer, "signer.observer");

  const held = new Map<string, HeldEvidence>();
  const matchesColumn = (q: Request): boolean => {
    const f = inspectRequest(q);
    return equal(f.source, source) && equal(f.revision, revision) && equal(f.boundary, boundary);
  };
  const nullPins = (authorities: readonly AcceptedAuthority[]): RosterEntry[] =>
    authorities.map((a) => ({ issuer: new Uint8Array(a.issuer), pin: null }));

  function pins(q: Request): readonly RosterEntry[] {
    if (!isRequest(q)) throw new TypeError("expected a checked Request");
    const authorities = dynamicAccepted !== null
      ? readAuthorities(dynamicAccepted(q))
      : staticAccepted ?? [{ issuer: issuer.key, observer: observer.key }];
    if (authorities.length === 0) return [];
    const matchIndex = authorities.findIndex((a) => equal(a.issuer, issuer.key) && equal(a.observer, observer.key));
    if (matchIndex < 0 || !matchesColumn(q)) return nullPins(authorities);

    const [ans] = store.query([q], limits === undefined ? { allowBatch, includeBodies: false } : { allowBatch, includeBodies: false, limits });
    if (ans === undefined || ans.kind === "missing") return nullPins(authorities);

    const receipt = makeReceipt({
      request: q,
      author: issuer.key,
      qualification: ans.qualification,
      answer: ans.kind === "complete" ? ans.digest : null,
    }, limits);
    if (!receipt.ok) throw new Error("failed to encode coverage receipt");
    const receiptProof = buildProof(issuer.sign, issuer.key, receipt.ref);

    const token = observationToken(q, issuer.key, observer.key, receipt.ref);
    const obs = makeObservation({
      request: q,
      author: observer.key,
      issuer: issuer.key,
      token,
      members: [receipt.ref],
    }, limits);
    if (!obs.ok) throw new Error("failed to encode coverage observation");
    const obsProof = buildProof(observer.sign, observer.key, obs.ref);

    held.set(latin1(receipt.ref), { body: receipt.bytes, proof: receiptProof });
    held.set(latin1(obs.ref), { body: obs.bytes, proof: obsProof });

    return authorities.map((a, i) => (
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

  function answer(q: Request): StrictAnswer {
    if (!isRequest(q)) throw new TypeError("expected a checked Request");
    if (!matchesColumn(q)) return { response: null, candidates: [] };
    const [ans] = store.query([q], limits === undefined ? { allowBatch, includeBodies: true } : { allowBatch, includeBodies: true, limits });
    if (ans === undefined || ans.kind !== "complete") return { response: null, candidates: [] };
    return { response: ans.rows, candidates: ans.bodies ?? [] };
  }

  return {
    name: config.name,
    source: new Uint8Array(source),
    revision: new Uint8Array(revision),
    boundary: new Uint8Array(boundary),
    cutoffs: copyCutoffs(cutoffs),
    generation,
    profile,
    trust: { authority: new Uint8Array(trustAuthority), choice: new Uint8Array(trustChoice) },
    pins,
    lookup,
    answer,
  };
}
