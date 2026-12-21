// Standalone evaluation and Replay items (spec/alg2/15-replay.md §§1–3 and 5) under the local
// policy of docs/alg2/4-16-replay-reader.md. ../replay.ts holds the public exports and documents
// the entry. The sealed state, its constructor and the limits a test lowers never leave this module.
//
// A ReplayItem is one checked item of either domain: its kind, its exact bytes, their SHA-256 and
// every field in received order. It is a claim about a successful run. Nothing here requests
// anything from a store, checks a signature, searches for a proof, executes, produces, decides an
// authority, interprets a premise, grants or verifies, resolves a named object or compares the
// item with bindings, demands or any other item.

import { isSharedArrayBuffer, isUint8Array } from "node:util/types";
import { sha256 } from "../assertion.ts";
import { isIndexName, keyResponseType, type IndexName } from "../request.ts";
import { equal, ExecutionLimit, framed, memberWork, Reader, Work } from "../restricted.ts";
import { readEmbeddedPair, ValueWork, type Value } from "../value.ts";
import { requireExportKey } from "./export.ts";

// ---------------------------------------------------------------------------------------------
// Limits

/** The private ceilings of one item, inclusive. They bound work here and add no wire rule. */
export interface ReplayLimits {
  /** Octets of the whole item, envelope included. */
  readonly octets: number;
  /** Revision entries of an evaluation. */
  readonly revisions: number;
  /** Request entries of an evaluation. */
  readonly requests: number;
  /** Authorities of one request. */
  readonly authorities: number;
  /** Authority appearances across all requests. */
  readonly authorityAppearances: number;
  /** Authentication entries. */
  readonly authentications: number;
  /** Expanded type plus payload nodes across every request key. */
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
  if (typeof limits !== "object" || limits === null) throw new TypeError("limits must be an object");
  const out: Record<string, number> = {};
  for (const k of Object.keys(REPLAY_LIMITS) as (keyof ReplayLimits)[]) {
    const n: unknown = (limits as Record<string, unknown>)[k];
    if (typeof n !== "number" || !Number.isInteger(n) || n < 0 || n > REPLAY_LIMITS[k]) {
      throw new TypeError("a private limit can only be lowered");
    }
    out[k] = n;
  }
  return Object.freeze(out as unknown as ReplayLimits);
}

// ---------------------------------------------------------------------------------------------
// Work

function counters() {
  return {
    items: 0, evaluations: 0, replays: 0, inputOctets: 0, copiedOctets: 0,
    framedOctets: 0, framedItems: 0, pairScans: 0, pairScanOctets: 0, proofScans: 0, proofScanOctets: 0,
    hashes: 0, hashedOctets: 0,
    typeNodes: 0, valueNodes: 0, typeChecks: 0, valueComparisons: 0, valueComponents: 0, valueOctets: 0, valueWidths: 0, fractions: 0,
    sequences: 0, digests: 0, revisions: 0, contexts: 0, requests: 0, keys: 0, keyNodes: 0, authorities: 0, authentications: 0,
    revisionComparisons: 0, revisionOctets: 0, nameSteps: 0, nameSearches: 0, nameOctets: 0,
    tripleComparisons: 0, tripleOctets: 0, issuerComparisons: 0, issuerOctets: 0,
    proofShapes: 0, proofComparisons: 0, proofOctets: 0,
    equalities: 0, equalityOctets: 0,
  };
}
type Counters = ReturnType<typeof counters>;
let countsOf: (meter: unknown) => Counters;

/**
 * Counts of reading evaluation and Replay items and comparing them. It only accumulates. Each item
 * gets its own Work and ValueWork, hence a fresh fraction budget and fresh allowances, and their
 * counts are added here when the item ends, even when it stops at a fault or a limit. Nothing a
 * caller reads changes a check.
 */
export class ReplayWork {
  readonly #counts = counters();

  static {
    countsOf = (meter) => {
      if (typeof meter !== "object" || meter === null || !(#counts in meter)) throw new TypeError("the meter must be a ReplayWork");
      return (meter as ReplayWork).#counts;
    };
  }

  /** Items begun, after the host arguments passed, and how many of each domain were asked for. */
  get items() { return this.#counts.items; }
  get evaluations() { return this.#counts.evaluations; }
  get replays() { return this.#counts.replays; }
  /** The true extent of each input within the octet ceiling. */
  get inputOctets() { return this.#counts.inputOctets; }
  /** Octets copied: each input snapshot, each expected digest and the byte strings inside checked
   * Values. Other byte fields are views into the owned snapshot. */
  get copiedOctets() { return this.#counts.copiedOctets; }
  /** Octets and items examined by framing: the whole item, each embedded pair again and each proof
   * Bstr's contents again. */
  get framedOctets() { return this.#counts.framedOctets; }
  get framedItems() { return this.#counts.framedItems; }
  /** The extra framing scans of embedded pairs (context and keys) inside framedOctets. */
  get pairScans() { return this.#counts.pairScans; }
  get pairScanOctets() { return this.#counts.pairScanOctets; }
  /** The extra framing scans of proof contents inside framedOctets. */
  get proofScans() { return this.#counts.proofScans; }
  get proofScanOctets() { return this.#counts.proofScanOctets; }
  /** SHA-256 calls and octets: the whole item, once, after shape. */
  get hashes() { return this.#counts.hashes; }
  get hashedOctets() { return this.#counts.hashedOctets; }
  /** Typed work of every embedded pair (ValueWork): nodes, type checks, element comparisons and
   * components, Text and byte octets, integer widths and fraction units. */
  get typeNodes() { return this.#counts.typeNodes; }
  get valueNodes() { return this.#counts.valueNodes; }
  get typeChecks() { return this.#counts.typeChecks; }
  get valueComparisons() { return this.#counts.valueComparisons; }
  get valueComponents() { return this.#counts.valueComponents; }
  get valueOctets() { return this.#counts.valueOctets; }
  get valueWidths() { return this.#counts.valueWidths; }
  get fractions() { return this.#counts.fractions; }
  /** Sequence heads read (revisions, requests, each authority list, authentications), including
   * empty and over-limit lists, and the 32-octet digest fields read. */
  get sequences() { return this.#counts.sequences; }
  get digests() { return this.#counts.digests; }
  /** Entries read by kind: revisions, context pairs, requests, keys and their nodes added to the
   * aggregate, authority appearances and authentications. */
  get revisions() { return this.#counts.revisions; }
  get contexts() { return this.#counts.contexts; }
  get requests() { return this.#counts.requests; }
  get keys() { return this.#counts.keys; }
  get keyNodes() { return this.#counts.keyNodes; }
  get authorities() { return this.#counts.authorities; }
  get authentications() { return this.#counts.authentications; }
  /** Adjacent revision name comparisons and the octets they examined. */
  get revisionComparisons() { return this.#counts.revisionComparisons; }
  get revisionOctets() { return this.#counts.revisionOctets; }
  /** Name matching: comparisons of a request name with revision names in the forward pass or the
   * one bounded search for an earlier name, the searches begun, and the octets examined. */
  get nameSteps() { return this.#counts.nameSteps; }
  get nameSearches() { return this.#counts.nameSearches; }
  get nameOctets() { return this.#counts.nameOctets; }
  /** Adjacent request triple comparisons and the name, index and key octets they examined. */
  get tripleComparisons() { return this.#counts.tripleComparisons; }
  get tripleOctets() { return this.#counts.tripleOctets; }
  /** Adjacent issuer comparisons within one request and the key octets they examined. */
  get issuerComparisons() { return this.#counts.issuerComparisons; }
  get issuerOctets() { return this.#counts.issuerOctets; }
  /** Proof contents opened for the shape check, adjacent proof comparisons and their octets. */
  get proofShapes() { return this.#counts.proofShapes; }
  get proofComparisons() { return this.#counts.proofComparisons; }
  get proofOctets() { return this.#counts.proofOctets; }
  /** Item comparisons and the octets examined, through the first difference inclusive. */
  get equalities() { return this.#counts.equalities; }
  get equalityOctets() { return this.#counts.equalityOctets; }

  toJSON() {
    return { ...this.#counts };
  }
}

// ---------------------------------------------------------------------------------------------
// The sealed item

export type ReplayKind = "evaluation" | "replay";
export type ReplayRefusal = "invalid-encoding" | "unsupported" | "invalid-evaluation" | "invalid-replay" | "address-mismatch";
export type DecodeReplayItem =
  | { readonly ok: true; readonly item: ReplayItem }
  | { readonly ok: false; readonly reason: ReplayRefusal };

interface RevisionState {
  readonly name: string;
  /** The span of the name's UTF-8 contents in the snapshot. */
  readonly span: readonly [number, number];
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
  /** The 167 proof octets inside the Bstr, then its three fields, all views into the snapshot. */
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
  /** The owned snapshot, never handed out. Every byte field below is a view into it. */
  readonly bytes: Uint8Array;
  readonly digest: Uint8Array;
  readonly evaluation: EvaluationFields | null;
  readonly replay: ReplayFields | null;
}

const sealedItem = Symbol("replay item");
let constructItem: (state: ItemState) => ReplayItem;
let openItem: (x: unknown) => ItemState | null;

/**
 * One checked evaluation or Replay item (15 §§1–3): exact bytes, digest and decoded fields. A claim
 * about a successful run: it carries no verification, resolution, authority or evidence. Immutable.
 */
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
function position(i: unknown, length: number): number {
  if (typeof i !== "number" || !Number.isInteger(i) || i < 0 || i >= length) throw new RangeError("a position is within the sequence");
  return i;
}
const copy = (b: Uint8Array) => new Uint8Array(b);

/** Whether x is a genuine item of either kind. Reads no caller-defined property. */
export function isReplayItem(x: unknown): x is ReplayItem {
  return openItem(x) !== null;
}
export function replayItemKind(x: ReplayItem): ReplayKind { return stateOf(x).kind; }
/** A fresh copy of the exact item. */
export function replayItemBytes(x: ReplayItem): Uint8Array { return copy(stateOf(x).bytes); }
export function replayItemLength(x: ReplayItem): number { return stateOf(x).bytes.length; }
/**
 * The exact owned item and its retained digest, borrowed, never copied, for the Replay sender of
 * ./export.ts alone, which holds the key (TypeError otherwise). A forged item throws TypeError.
 */
export function replayItemBorrowed(key: unknown, x: unknown): { readonly bytes: Uint8Array; readonly digest: Uint8Array } {
  requireExportKey(key);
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
/**
 * Request entry i in wire order: its name, the position of that exact name in the revision list,
 * the index, the checked key, the strict flag and every authority triple, all fresh.
 */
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
/**
 * The question fields of request entry i alone (docs/alg2/4-18-replay-question.md): the position of
 * its exact name in the revision list, the index and the shared checked key. No copy, no authority.
 */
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

/** For the verifier's comparison counters. Read the actual work even if a caller shadows the getter. */
export function replayEqualityOctets(meter: ReplayWork): number {
  return countsOf(meter).equalityOctets;
}

/**
 * Whether two items of the same kind are equal: lengths first, then actual octets through the
 * first difference inclusive, or to the end. No digest shortcut. Items of different kinds throw
 * TypeError. Counts the octets examined.
 */
export function sameReplayItemWith(a: unknown, b: unknown, meter: unknown): boolean {
  const counts = countsOf(meter);
  const sa = stateOf(a);
  const sb = stateOf(b);
  if (sa.kind !== sb.kind) throw new TypeError("only items of the same kind are compared");
  const x = sa.bytes;
  const y = sb.bytes;
  counts.equalities++;
  if (x.length !== y.length) return false;
  for (let i = 0; i < x.length; i += 1) {
    if (x[i] !== y[i]) {
      counts.equalityOctets += i + 1;
      return false;
    }
  }
  counts.equalityOctets += x.length;
  return true;
}

// ---------------------------------------------------------------------------------------------
// Decoding

const DOMAINS: Readonly<Record<ReplayKind, string>> = Object.freeze({ evaluation: "rhizomatic.evaluation", replay: "rhizomatic.replay" });
const PROFILE = "preview.1";
const SIGNATURE_DOMAIN = "rhizomatic.signature";
const PROOF_OCTETS = 167;

/** The true extent of a Uint8Array or Buffer, read through the intrinsic accessors. */
export function extent(x: unknown, what: string): { buffer: ArrayBufferLike; offset: number; length: number } {
  if (!isUint8Array(x)) throw new TypeError(`${what} must be a Uint8Array`);
  const buffer: ArrayBufferLike = Reflect.get(Uint8Array.prototype, "buffer", x);
  if (!isSharedArrayBuffer(buffer) && Reflect.get(ArrayBuffer.prototype, "detached", buffer) === true) throw new TypeError(`${what} is detached`);
  const offset: number = Reflect.get(Uint8Array.prototype, "byteOffset", x);
  const length: number = Reflect.get(Uint8Array.prototype, "length", x);
  return { buffer, offset, length };
}

/**
 * Checks one item of the expected domain with an optional expected SHA-256 (15 §5). Host
 * arguments first (TypeError): the meter, the domain, the input and a 32-octet digest. Then the
 * input's true extent against the octet ceiling (ExecutionLimit) before both are copied once. The
 * snapshot is framed, read, hashed and retained. Then in order: one restricted array with the
 * expected domain first (invalid-encoding), generation and profile (unsupported), the exact shape
 * with the structural ceilings (invalid-evaluation or invalid-replay, or ExecutionLimit, the first
 * met in item order), the hash of the whole item, once, and the expected digest (address-mismatch).
 */
export function decodeReplayWith(domain: unknown, bytes: unknown, expected: unknown, meter: unknown, requested: ReplayLimits, outer: Work | null = null): DecodeReplayItem {
  const counts = countsOf(meter);
  const limits = requested === REPLAY_LIMITS ? requested : loweredReplay(requested);
  if (domain !== "evaluation" && domain !== "replay") throw new TypeError("the domain is \"evaluation\" or \"replay\"");
  const input = extent(bytes, "the input");
  const want = expected === undefined ? null : extent(expected, "an expected digest");
  if (want !== null && want.length !== 32) throw new TypeError("an expected digest has exactly 32 octets");
  counts.items++;
  counts[domain === "evaluation" ? "evaluations" : "replays"]++;
  if (input.length > limits.octets) throw new ExecutionLimit(`a ${domain} item exceeds ${limits.octets} octets`);
  // Fresh allowances per item. Under file intake the fraction checks also bind the intake Work.
  const work = memberWork(outer);
  const vm = new ValueWork(work);
  const local = counters();
  try {
    const item = new Uint8Array(new Uint8Array(input.buffer, input.offset, input.length));
    Work.copy(work, item.length);
    local.inputOctets += item.length;
    const digestWanted = want === null ? null : new Uint8Array(new Uint8Array(want.buffer, want.offset, 32));
    if (digestWanted !== null) Work.copy(work, 32);
    const read = readItem(domain, item, vm, local, limits);
    if (read.ok === false) return read;
    Work.hash(work, item.length);
    const digest = sha256(item);
    if (digestWanted !== null && !equal(digest, digestWanted)) return { ok: false, reason: "address-mismatch" };
    return { ok: true, item: constructItem(Object.freeze({ kind: domain, bytes: item, digest, ...read.fields })) };
  } finally {
    settle(counts, local, work, vm);
  }
}

/** Adds one item's counts, and its Work and ValueWork, to the meter. */
function settle(into: Counters, local: Counters, work: Work, vm: ValueWork): void {
  const w = work.toJSON();
  const v = vm.toJSON();
  local.copiedOctets += w.copied;
  local.framedOctets += w.framed;
  local.framedItems += w.items;
  local.hashes += Work.hashCount(work);
  local.hashedOctets += w.hashed;
  local.typeNodes += v.typeNodes;
  local.valueNodes += v.valueNodes;
  local.typeChecks += v.typeChecks;
  local.valueComparisons += v.comparisons;
  local.valueComponents += v.components;
  local.valueOctets += v.octets;
  local.valueWidths += v.widths;
  local.fractions += w.fractions;
  for (const k of Object.keys(local) as (keyof Counters)[]) {
    if (k === "items" || k === "evaluations" || k === "replays") continue;
    into[k] += local[k];
  }
}

type Fields = Pick<ItemState, "evaluation" | "replay">;
type Read =
  | { readonly ok: true; readonly fields: Fields }
  | { readonly ok: false; readonly reason: Exclude<ReplayRefusal, "address-mismatch"> };

const ENCODING: Read = Object.freeze({ ok: false, reason: "invalid-encoding" });
const UNSUPPORTED: Read = Object.freeze({ ok: false, reason: "unsupported" });
const INVALID: Readonly<Record<ReplayKind, Read>> = Object.freeze({
  evaluation: Object.freeze({ ok: false, reason: "invalid-evaluation" }),
  replay: Object.freeze({ ok: false, reason: "invalid-replay" }),
});

/** A shape fault, thrown inside the shape check and caught at its boundary. */
class Shape {}
function fault(): never {
  throw new Shape();
}

function readItem(domain: ReplayKind, item: Uint8Array, vm: ValueWork, c: Counters, limits: ReplayLimits): Read {
  if (item.length === 0 || !framed(item, ValueWork.budget(vm))) return ENCODING;
  const r = new Reader(item);
  const count = r.arrayHead();
  if (count === null || count === 0 || r.textOrNull() !== DOMAINS[domain]) return ENCODING;
  if (count < 2 || r.smallUint() !== 2) return UNSUPPORTED;
  if (count < 3 || r.textOrNull() !== PROFILE) return UNSUPPORTED;
  try {
    const shape = new ShapeReader(item, r, vm, c, limits);
    const fields: Fields = domain === "evaluation"
      ? { evaluation: shape.evaluation(count), replay: null }
      : { evaluation: null, replay: shape.replay(count) };
    if (r.position !== item.length) throw new Error("a framed item was not fully consumed");
    return { ok: true, fields };
  } catch (error) {
    if (error instanceof Shape) return INVALID[domain];
    throw error;
  }
}

/**
 * The 03 §3 steps 2–3 shape of one proof inside an authentication Bstr, without the Ref comparison
 * or the signature: one complete restricted item filling the 167 octets, the signature domain,
 * generation 2, the profile, exactly six fields and byte strings of 32, 32 and 64 octets. Null on
 * any fault, an unsupported inner generation or profile included. The fields are views.
 */
function proofShape(view: Uint8Array, work: Work): { signer: Uint8Array; ref: Uint8Array; signature: Uint8Array } | null {
  if (!framed(view, work)) return null;
  const r = new Reader(view);
  const count = r.arrayHead();
  if (count === null || count === 0 || r.textOrNull() !== SIGNATURE_DOMAIN) return null;
  if (count < 2 || r.smallUint() !== 2) return null;
  if (count < 3 || r.textOrNull() !== PROFILE) return null;
  if (count !== 6) return null;
  const signer = r.bstrView();
  if (signer === null || signer.length !== 32) return null;
  const ref = r.bstrView();
  if (ref === null || ref.length !== 32) return null;
  const signature = r.bstrView();
  if (signature === null || signature.length !== 64) return null;
  return { signer, ref, signature };
}

/**
 * The shape check after the profile (15 §5 step 3), in item order. The first fault (Shape) or
 * crossing (ExecutionLimit) decides. Byte fields are views into the snapshot.
 */
class ShapeReader {
  readonly #item: Uint8Array;
  readonly #r: Reader;
  readonly #vm: ValueWork;
  readonly #c: Counters;
  readonly #limits: ReplayLimits;
  #keyNodes = 0;
  #authorities = 0;

  constructor(item: Uint8Array, r: Reader, vm: ValueWork, c: Counters, limits: ReplayLimits) {
    this.#item = item;
    this.#r = r;
    this.#vm = vm;
    this.#c = c;
    this.#limits = limits;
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
    this.#c.digests++;
    const v = this.#r.bstrView();
    if (v === null || v.length !== 32) fault();
    return v!;
  }

  /** A sequence head, its count checked against the remaining allowance before any entry is read. */
  #sequence(remaining: number, what: string): number {
    const n = this.#r.arrayHead();
    if (n === null) fault();
    this.#c.sequences++;
    if (n! > remaining) throw new ExecutionLimit(`an item exceeds its allowance of ${what}`);
    return n!;
  }

  /** A Text item: its decoded string and the span of its UTF-8 contents. */
  #text(): { readonly text: string; readonly span: readonly [number, number] } {
    const start = this.#r.position;
    const s = this.#r.textOrNull();
    if (s === null) fault();
    const info = this.#item[start]! & 31;
    const head = info < 24 ? 1 : 1 + (1 << (info - 24));
    return { text: s!, span: [start + head, this.#r.position] };
  }

  /** Unsigned octet order of two spans of the item, a proper prefix first, and the octets examined. */
  #compare(a: readonly [number, number], b: readonly [number, number]): { readonly order: number; readonly octets: number } {
    const item = this.#item;
    const la = a[1] - a[0];
    const lb = b[1] - b[0];
    const n = Math.min(la, lb);
    let i = 0;
    while (i < n && item[a[0] + i] === item[b[0] + i]) i += 1;
    const octets = i < n ? i + 1 : i;
    return { order: i < n ? item[a[0] + i]! - item[b[0] + i]! : la - lb, octets };
  }

  /** One embedded pair at the current position, its extra framing scan counted. Null on a fault. */
  #pair(): { readonly value: Value; readonly end: number; readonly nodes: number } | null {
    const work = ValueWork.budget(this.#vm);
    const before = work.framed;
    try {
      return readEmbeddedPair(this.#item, this.#r.position, this.#vm);
    } finally {
      // The scan completes even if a type, node or fraction limit stops construction.
      this.#c.pairScans++;
      this.#c.pairScanOctets += work.framed - before;
    }
  }

  /** [Text name, nonempty Bstr] in strictly increasing name order (unsigned UTF-8, a proper prefix first). */
  #revisions(): readonly RevisionState[] {
    const n = this.#sequence(this.#limits.revisions, "revisions");
    const out: RevisionState[] = [];
    for (let i = 0; i < n; i += 1) {
      this.#c.revisions++;
      if (this.#r.arrayHead() !== 2) fault();
      const name = this.#text();
      const revision = this.#r.bstrView();
      if (revision === null || revision.length === 0) fault();
      if (i > 0) {
        this.#c.revisionComparisons++;
        const s = this.#compare(out[i - 1]!.span, name.span);
        this.#c.revisionOctets += s.octets;
        if (s.order >= 0) fault();
      }
      out.push(Object.freeze({ name: name.text, span: name.span, revision: revision! }));
    }
    return Object.freeze(out);
  }

  /**
   * One complete canonical embedded pair, read whole before its type must be a named record. The
   * pair is checked, so a record type is exactly the head 82 0e after the pair's own head. Bytes
   * contents stay uninterpreted. Its nodes join no aggregate; its fraction work shares the item's budget.
   */
  #context(): Value {
    const start = this.#r.position;
    const pair = this.#pair();
    if (pair === null) fault();
    this.#c.contexts++;
    if (this.#item[start + 1] !== 0x82 || this.#item[start + 2] !== 0x0e) fault();
    this.#r.seek(pair!.end);
    return pair!.value;
  }

  /** One request name compared with one revision name: the order and the octets examined. */
  #nameStep(revision: RevisionState, name: readonly [number, number]): number {
    this.#c.nameSteps++;
    const s = this.#compare(revision.span, name);
    this.#c.nameOctets += s.octets;
    return s.order;
  }

  /**
   * [name, index, key, strict, authorities] entries. Each name's membership is decided exactly as
   * soon as it is read: a forward pass over the sorted revisions for a name not before the
   * previous request's name, or one bounded search below the pass for an earlier name (whose
   * entry then fails the order check, so at most one search runs per item). Then the index, the
   * complete key pair and its schema, the triple order against the previous entry, and only then
   * the key's nodes join the aggregate. The strict flag is Boolean, the authorities nonempty with
   * strictly increasing issuers.
   */
  #requests(revisions: readonly RevisionState[]): readonly RequestState[] {
    const n = this.#sequence(this.#limits.requests, "requests");
    const out: RequestState[] = [];
    let prev: { readonly name: readonly [number, number]; readonly index: readonly [number, number]; readonly key: readonly [number, number] } | null = null;
    let cursor = 0;
    for (let i = 0; i < n; i += 1) {
      this.#c.requests++;
      if (this.#r.arrayHead() !== 5) fault();
      const name = this.#text();
      // The name's place relative to the previous request's name, kept for the order check below.
      let nameOrder = 1;
      if (prev !== null) {
        this.#c.tripleComparisons++;
        const s = this.#compare(prev.name, name.span);
        this.#c.tripleOctets += s.octets;
        nameOrder = -s.order;
      }
      let revision = -1;
      if (nameOrder >= 0) {
        for (; cursor < revisions.length; cursor += 1) {
          const s = this.#nameStep(revisions[cursor]!, name.span);
          if (s === 0) revision = cursor;
          if (s >= 0) break;
        }
      } else {
        // The cursor names the previous request’s revision. Only earlier revisions can match.
        this.#c.nameSearches++;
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
      const index = this.#text();
      if (!isIndexName(index.text)) fault();
      // The key: a complete canonical pair with one of the index's key schemas.
      const keyStart = this.#r.position;
      const key = this.#pair();
      if (key === null) fault();
      this.#c.keys++;
      if (keyResponseType(index.text, key!.value, this.#vm) === null) fault();
      const triple = { name: name.span, index: index.span, key: [keyStart, key!.end] as const };
      // Order before the key's nodes join the aggregate: a repeat at the crossing key is a fault.
      if (prev !== null) {
        if (nameOrder < 0) fault();
        if (nameOrder === 0) {
          const x = this.#compare(prev.index, triple.index);
          this.#c.tripleOctets += x.octets;
          if (x.order > 0) fault();
          if (x.order === 0) {
            const k = this.#compare(prev.key, triple.key);
            this.#c.tripleOctets += k.octets;
            if (k.order >= 0) fault();
          }
        }
      }
      prev = triple;
      if (key!.nodes > this.#limits.keyNodes - this.#keyNodes) {
        throw new ExecutionLimit(`request keys exceed ${this.#limits.keyNodes} expanded nodes`);
      }
      this.#keyNodes += key!.nodes;
      this.#c.keyNodes += key!.nodes;
      this.#r.seek(key!.end);
      const strict = this.#r.bool();
      if (strict === null) fault();
      const authorities = this.#authorityList();
      out.push(Object.freeze({
        name: name.text, revision, index: index.text as IndexName, key: key!.value, strict: strict!, authorities,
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
      this.#c.authorities++;
      if (this.#r.arrayHead() !== 3) fault();
      const issuer = this.#digest();
      const observer = this.#digest();
      const observation = this.#digest();
      if (j > 0) {
        this.#c.issuerComparisons++;
        const a = out[j - 1]!.issuer;
        let k = 0;
        while (k < 32 && a[k] === issuer[k]) k += 1;
        this.#c.issuerOctets += k < 32 ? k + 1 : k;
        if (k === 32 || a[k]! > issuer[k]!) fault();
      }
      out.push(Object.freeze({ issuer, observer, observation }));
    }
    return Object.freeze(out);
  }

  /** Bstrs of exactly 167 octets, each one complete proof shape, in strict unsigned order of all 167 octets. */
  #authentications(): readonly AuthenticationState[] {
    const n = this.#sequence(this.#limits.authentications, "authentications");
    const out: AuthenticationState[] = [];
    const work = ValueWork.budget(this.#vm);
    for (let i = 0; i < n; i += 1) {
      this.#c.authentications++;
      // The length is read from the head before the contents are opened.
      const proof = this.#r.bstrView();
      if (proof === null || proof.length !== PROOF_OCTETS) fault();
      this.#c.proofShapes++;
      const before = work.framed;
      const shape = proofShape(proof!, work);
      this.#c.proofScans++;
      this.#c.proofScanOctets += work.framed - before;
      if (shape === null) fault();
      if (i > 0) {
        this.#c.proofComparisons++;
        const a = out[i - 1]!.proof;
        let k = 0;
        while (k < PROOF_OCTETS && a[k] === proof![k]) k += 1;
        this.#c.proofOctets += k < PROOF_OCTETS ? k + 1 : k;
        if (k === PROOF_OCTETS || a[k]! > proof![k]!) fault();
      }
      out.push(Object.freeze({ proof: proof!, ...shape! }));
    }
    return Object.freeze(out);
  }
}
