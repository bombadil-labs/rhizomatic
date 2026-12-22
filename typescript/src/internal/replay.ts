// Standalone evaluation and Replay items: spec/alg2/15-replay.md §§1–3 and 5.

import { isIndexName, keyResponseType, type IndexName } from "../request.ts";
import { ExecutionLimit, Reader } from "../restricted.ts";
import { type FractionBudget, freshFractionBudget } from "./fractions.ts";
import type { Value } from "../value.ts";
import {
  checkedDigest, compareSpans, fault, itemInput, openDomain, readPair, readShape, readText, refusals, snapshotItem, type Span,
} from "./items.ts";
import { compareOctets, copy, sameOctets } from "./octets.ts";
import { lowerLimits, position } from "./host.ts";

export interface ReplayLimits {
  readonly octets: number;
  readonly revisions: number;
  readonly requests: number;
  readonly authorities: number;
  readonly authorityAppearances: number;
  readonly authentications: number;
  readonly keyNodes: number;
}

export const REPLAY_LIMITS: ReplayLimits = Object.freeze({
  octets: 16_777_216,
  revisions: 17_408,
  requests: 1_024,
  authorities: 1_024,
  authorityAppearances: 65_536,
  authentications: 65_536,
  keyNodes: 262_144,
});

/** Each supplied limit is a nonnegative integer no greater than the default. For tests. */
export function loweredReplay(limits: unknown): ReplayLimits {
  return lowerLimits(REPLAY_LIMITS, limits);
}

export type ReplayKind = "evaluation" | "replay";
export type ReplayRefusal = "invalid-encoding" | "unsupported" | "invalid-evaluation" | "invalid-replay" | "address-mismatch";
export type DecodeReplayItem =
  | { readonly ok: true; readonly item: ReplayItem }
  | { readonly ok: false; readonly reason: ReplayRefusal };

interface RevisionState {
  readonly name: string;
  readonly span: Span;
  readonly revision: Uint8Array;
}
interface AuthorityState {
  readonly issuer: Uint8Array;
  readonly observer: Uint8Array;
  readonly observation: Uint8Array;
}
interface RequestState {
  readonly name: string;
  /** The position of the exact name in the revision list. */
  readonly revision: number;
  readonly index: IndexName;
  readonly key: Value;
  readonly strict: boolean;
  readonly authorities: readonly AuthorityState[];
}
interface AuthenticationState {
  readonly proof: Uint8Array;
  readonly signer: Uint8Array;
  readonly ref: Uint8Array;
  readonly signature: Uint8Array;
}
interface EvaluationFields {
  readonly invocation: Uint8Array;
  readonly revisions: readonly RevisionState[];
  readonly context: Value;
  readonly requests: readonly RequestState[];
  readonly authentications: readonly AuthenticationState[];
}
interface ReplayFields {
  readonly evaluation: Uint8Array;
  readonly basis: Uint8Array;
}
interface ItemState {
  readonly kind: ReplayKind;
  readonly bytes: Uint8Array;
  readonly digest: Uint8Array;
  readonly evaluation: EvaluationFields | null;
  readonly replay: ReplayFields | null;
}

const sealedItem = Symbol("replay item");
let constructItem: (state: ItemState) => ReplayItem;
let openItem: (x: unknown) => ItemState | null;

export class ReplayItem {
  readonly #state: ItemState;
  private constructor(token: typeof sealedItem, state: ItemState) {
    if (token !== sealedItem) throw new TypeError("only decoding produces a ReplayItem");
    this.#state = state;
    Object.freeze(this);
  }
  static {
    constructItem = (state) => new ReplayItem(sealedItem, state);
    openItem = (x) => (typeof x === "object" && x !== null && #state in x ? (x as ReplayItem).#state : null);
  }
}

function stateOf(x: unknown): ItemState {
  const s = openItem(x);
  if (s === null) throw new TypeError("expected a ReplayItem");
  return s;
}
function evaluationOf(x: unknown): EvaluationFields {
  const s = stateOf(x);
  if (s.evaluation === null) throw new TypeError("a Replay item has no evaluation fields");
  return s.evaluation;
}
function replayOf(x: unknown): ReplayFields {
  const s = stateOf(x);
  if (s.replay === null) throw new TypeError("an evaluation item has no Replay fields");
  return s.replay;
}

export function isReplayItem(x: unknown): x is ReplayItem {
  return openItem(x) !== null;
}
export function replayItemKind(x: ReplayItem): ReplayKind { return stateOf(x).kind; }
/** A fresh copy of the exact item. */
export function replayItemBytes(x: ReplayItem): Uint8Array { return copy(stateOf(x).bytes); }
export function replayItemLength(x: ReplayItem): number { return stateOf(x).bytes.length; }
/** The exact owned item and its retained digest, borrowed for the Replay sender of ./export.ts. */
export function replayItemBorrowed(x: unknown): { readonly bytes: Uint8Array; readonly digest: Uint8Array } {
  const s = stateOf(x);
  return { bytes: s.bytes, digest: s.digest };
}
/** A fresh copy of the 32 raw SHA-256 octets of the whole item. */
export function replayItemDigest(x: ReplayItem): Uint8Array { return copy(stateOf(x).digest); }

/** Replay fields. Each throws TypeError on an evaluation item. */
export function replayEvaluation(x: ReplayItem): Uint8Array { return copy(replayOf(x).evaluation); }
export function replayBasis(x: ReplayItem): Uint8Array { return copy(replayOf(x).basis); }

/** Evaluation fields. Each throws TypeError on a Replay item. */
export function evaluationInvocation(x: ReplayItem): Uint8Array { return copy(evaluationOf(x).invocation); }
export function evaluationRevisions(x: ReplayItem): number { return evaluationOf(x).revisions.length; }
/** Revision entry i in wire order: its exact name and a fresh copy of its revision octets. */
export function evaluationRevision(x: ReplayItem, i: number): { readonly name: string; readonly revision: Uint8Array } {
  const rs = evaluationOf(x).revisions;
  const r = rs[position(i, rs.length)]!;
  return { name: r.name, revision: copy(r.revision) };
}
/** The context record as a checked Value. */
export function evaluationContext(x: ReplayItem): Value { return evaluationOf(x).context; }
export function evaluationRequests(x: ReplayItem): number { return evaluationOf(x).requests.length; }
export function evaluationRequest(x: ReplayItem, i: number): {
  readonly name: string; readonly revision: number; readonly index: IndexName; readonly key: Value; readonly strict: boolean;
  readonly authorities: { readonly issuer: Uint8Array; readonly observer: Uint8Array; readonly observation: Uint8Array }[];
} {
  const qs = evaluationOf(x).requests;
  const q = qs[position(i, qs.length)]!;
  return {
    name: q.name, revision: q.revision, index: q.index, key: q.key, strict: q.strict,
    authorities: q.authorities.map((a) => ({ issuer: copy(a.issuer), observer: copy(a.observer), observation: copy(a.observation) })),
  };
}
export function evaluationQuestion(x: ReplayItem, i: number): { readonly revision: number; readonly index: IndexName; readonly key: Value } {
  const qs = evaluationOf(x).requests;
  const q = qs[position(i, qs.length)]!;
  return { revision: q.revision, index: q.index, key: q.key };
}
export function evaluationAuthentications(x: ReplayItem): number { return evaluationOf(x).authentications.length; }
/** Authentication i in wire order: the complete 167 proof octets, its signer, Ref and signature, all fresh. */
export function evaluationAuthentication(x: ReplayItem, i: number): {
  readonly proof: Uint8Array; readonly signer: Uint8Array; readonly ref: Uint8Array; readonly signature: Uint8Array;
} {
  const as = evaluationOf(x).authentications;
  const a = as[position(i, as.length)]!;
  return { proof: copy(a.proof), signer: copy(a.signer), ref: copy(a.ref), signature: copy(a.signature) };
}

export function sameReplayItemWith(a: unknown, b: unknown): boolean {
  const sa = stateOf(a);
  const sb = stateOf(b);
  if (sa.kind !== sb.kind) throw new TypeError("only items of the same kind are compared");
  return sameOctets(sa.bytes, sb.bytes);
}

const DOMAINS: Readonly<Record<ReplayKind, string>> = Object.freeze({ evaluation: "rhizomatic.evaluation", replay: "rhizomatic.replay" });
const EVALUATION = refusals("invalid-evaluation");
const REFUSED = { evaluation: EVALUATION, replay: { ...EVALUATION, invalid: refusals("invalid-replay").invalid } };
const SIGNATURE_DOMAIN = "rhizomatic.signature";
const PROOF_OCTETS = 167;

export function decodeReplayWith(
  domain: unknown, bytes: unknown, expected: unknown, requested: ReplayLimits, fractions: FractionBudget = freshFractionBudget(),
): DecodeReplayItem {
  const limits = loweredReplay(requested);
  if (domain !== "evaluation" && domain !== "replay") throw new TypeError("the domain is \"evaluation\" or \"replay\"");
  const input = itemInput(bytes, expected);
  if (input.item.length > limits.octets) throw new ExecutionLimit(`a ${domain} item exceeds ${limits.octets} octets`);
  const owned = snapshotItem(input);
  const item = owned.item;
  const read = readShape(item, DOMAINS[domain], REFUSED[domain], (r, count): Fields => {
    const shape = new ShapeReader(item, r, limits, fractions);
    return domain === "evaluation" ? { evaluation: shape.evaluation(count), replay: null } : { evaluation: null, replay: shape.replay(count) };
  });
  if (read.ok === false) return read;
  const digest = checkedDigest(owned);
  if (digest === null) return { ok: false, reason: "address-mismatch" };
  return { ok: true, item: constructItem(Object.freeze({ kind: domain, bytes: item, digest, ...read.fields })) };
}

type Fields = Pick<ItemState, "evaluation" | "replay">;
function proofShape(view: Uint8Array): { signer: Uint8Array; ref: Uint8Array; signature: Uint8Array } | null {
  const opened = openDomain(view, SIGNATURE_DOMAIN, EVALUATION);
  if (!opened.ok || opened.count !== 6) return null;
  const r = opened.reader;
  const signer = r.bstrView();
  if (signer === null || signer.length !== 32) return null;
  const ref = r.bstrView();
  if (ref === null || ref.length !== 32) return null;
  const signature = r.bstrView();
  if (signature === null || signature.length !== 64) return null;
  return { signer, ref, signature };
}

class ShapeReader {
  readonly #item: Uint8Array;
  readonly #r: Reader;
  readonly #limits: ReplayLimits;
  readonly #fractions: FractionBudget;
  #keyNodes = 0;
  #authorities = 0;

  constructor(item: Uint8Array, r: Reader, limits: ReplayLimits, fractions: FractionBudget) {
    this.#item = item;
    this.#r = r;
    this.#limits = limits;
    this.#fractions = fractions;
  }

  replay(count: number): ReplayFields {
    if (count !== 5) fault();
    const evaluation = this.#digest();
    const basis = this.#digest();
    return Object.freeze({ evaluation, basis });
  }

  evaluation(count: number): EvaluationFields {
    if (count !== 8) fault();
    const invocation = this.#digest();
    const revisions = this.#revisions();
    const context = this.#context();
    const requests = this.#requests(revisions);
    const authentications = this.#authentications();
    return Object.freeze({ invocation, revisions, context, requests, authentications });
  }

  /** A 32-octet byte string. */
  #digest(): Uint8Array {
    const v = this.#r.bstrView();
    if (v === null || v.length !== 32) fault();
    return v!;
  }

  /** A sequence head, its count checked against the remaining allowance before any entry is read. */
  #sequence(remaining: number, what: string): number {
    const n = this.#r.arrayHead();
    if (n === null) fault();
    if (n! > remaining) throw new ExecutionLimit(`an item exceeds its allowance of ${what}`);
    return n!;
  }

  /** [Text name, nonempty Bstr] in strictly increasing name order (unsigned UTF-8, a proper prefix first). */
  #revisions(): readonly RevisionState[] {
    const n = this.#sequence(this.#limits.revisions, "revisions");
    const out: RevisionState[] = [];
    for (let i = 0; i < n; i += 1) {
      if (this.#r.arrayHead() !== 2) fault();
      const name = readText(this.#item, this.#r);
      const revision = this.#r.bstrView();
      if (revision === null || revision.length === 0) fault();
      if (i > 0 && compareSpans(this.#item, out[i - 1]!.span, name.span) >= 0) fault();
      out.push(Object.freeze({ name: name.text, span: name.span, revision: revision! }));
    }
    return Object.freeze(out);
  }

  /** Canonical embedded pair whose type must be a named record (head 82 0e after the pair head). */
  #context(): Value {
    const start = this.#r.position;
    const pair = readPair(this.#item, this.#r, this.#fractions);
    if (this.#item[start + 1] !== 0x82 || this.#item[start + 2] !== 0x0e) fault();
    this.#r.seek(pair.end);
    return pair.value;
  }

  /** One request name compared with one revision name. */
  #nameStep(revision: RevisionState, name: Span): number {
    return compareSpans(this.#item, revision.span, name);
  }

  /** Checks name membership via a forward pass over sorted revisions (at most one fallback search on out-of-order names, which then fails). */
  #requests(revisions: readonly RevisionState[]): readonly RequestState[] {
    const n = this.#sequence(this.#limits.requests, "requests");
    const out: RequestState[] = [];
    let prev: { readonly name: Span; readonly index: Span; readonly key: Span } | null = null;
    let cursor = 0;
    for (let i = 0; i < n; i += 1) {
      if (this.#r.arrayHead() !== 5) fault();
      const name = readText(this.#item, this.#r);
      // Relative order against the previous request's name, used by the monotonicity check below.
      const nameOrder = prev === null ? 1 : -compareSpans(this.#item, prev.name, name.span);
      let revision = -1;
      if (nameOrder >= 0) {
        for (; cursor < revisions.length; cursor += 1) {
          const s = this.#nameStep(revisions[cursor]!, name.span);
          if (s === 0) revision = cursor;
          if (s >= 0) break;
        }
      } else {
        // The cursor names the previous request’s revision. Only earlier revisions can match.
        let lo = 0;
        let hi = cursor;
        while (lo < hi) {
          const mid = lo + ((hi - lo) >> 1);
          const s = this.#nameStep(revisions[mid]!, name.span);
          if (s === 0) {
            revision = mid;
            break;
          }
          if (s < 0) lo = mid + 1;
          else hi = mid;
        }
      }
      if (revision < 0) fault();
      const index = readText(this.#item, this.#r);
      if (!isIndexName(index.text)) fault();
      // The key: a complete canonical pair with one of the index's key schemas.
      const keyStart = this.#r.position;
      const key = readPair(this.#item, this.#r, this.#fractions);
      if (keyResponseType(index.text, key.value) === null) fault();
      const triple = { name: name.span, index: index.span, key: [keyStart, key.end] as const };
      // Order before the key's nodes join the aggregate: a repeat at the crossing key is a fault.
      if (prev !== null) {
        if (nameOrder < 0) fault();
        if (nameOrder === 0) {
          const byIndex = compareSpans(this.#item, prev.index, triple.index);
          if (byIndex > 0) fault();
          if (byIndex === 0 && compareSpans(this.#item, prev.key, triple.key) >= 0) fault();
        }
      }
      prev = triple;
      if (key.nodes > this.#limits.keyNodes - this.#keyNodes) {
        throw new ExecutionLimit(`request keys exceed ${this.#limits.keyNodes} expanded nodes`);
      }
      this.#keyNodes += key.nodes;
      this.#r.seek(key.end);
      const strict = this.#r.bool();
      if (strict === null) fault();
      const authorities = this.#authorityList();
      out.push(Object.freeze({
        name: name.text, revision, index: index.text as IndexName, key: key.value, strict: strict!, authorities,
      }));
    }
    return Object.freeze(out);
  }

  /** A nonempty list of [issuer, observer, observation Ref], issuers strictly increasing by unsigned octets. */
  #authorityList(): readonly AuthorityState[] {
    const n = this.#sequence(this.#limits.authorities, "authorities");
    if (n > this.#limits.authorityAppearances - this.#authorities) {
      throw new ExecutionLimit(`an evaluation exceeds ${this.#limits.authorityAppearances} authority appearances`);
    }
    this.#authorities += n;
    if (n === 0) fault();
    const out: AuthorityState[] = [];
    for (let j = 0; j < n; j += 1) {
      if (this.#r.arrayHead() !== 3) fault();
      const issuer = this.#digest();
      const observer = this.#digest();
      const observation = this.#digest();
      if (j > 0 && compareOctets(out[j - 1]!.issuer, issuer) >= 0) fault();
      out.push(Object.freeze({ issuer, observer, observation }));
    }
    return Object.freeze(out);
  }

  /** Bstrs of exactly 167 octets, each one complete proof shape, in strict unsigned order of all 167 octets. */
  #authentications(): readonly AuthenticationState[] {
    const n = this.#sequence(this.#limits.authentications, "authentications");
    const out: AuthenticationState[] = [];
    for (let i = 0; i < n; i += 1) {
      // The length is read from the head before the contents are opened.
      const proof = this.#r.bstrView();
      if (proof === null || proof.length !== PROOF_OCTETS) fault();
      const shape = proofShape(proof!);
      if (shape === null) fault();
      if (i > 0 && compareOctets(out[i - 1]!.proof, proof!) >= 0) fault();
      out.push(Object.freeze({ proof: proof!, ...shape! }));
    }
    return Object.freeze(out);
  }
}
