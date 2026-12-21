// Standalone Basis items (spec/alg2/14-basis.md §§1, 2 and 4) under the local policy of
// docs/alg2/4-9-basis-reader.md. ../basis.ts holds the public exports and documents the entry.
// The sealed state, its constructor and the limits a test lowers never leave this module.
//
// A BasisItem is one checked item: its exact bytes, their SHA-256 and every field in received
// order. It is a claim about a successful run. Nothing here resolves a program, binds a name,
// authorizes, executes, checks a calculation, a signature or coverage evidence, or builds an
// item from host records.

import { createHash } from "node:crypto";
import { isSharedArrayBuffer, isUint8Array } from "node:util/types";
import { sha256 } from "../assertion.ts";
import { isIndexName, keyResponseType, type IndexName } from "../request.ts";
import { equal, ExecutionLimit, framed, memberWork, Reader, Work, Writer } from "../restricted.ts";
import { hasType, labelOrder, readEmbeddedPair, readResultRecord, ValueWork, type RecordField, type Value } from "../value.ts";
import {
  basisShape, counters as invocationCounters, fault, INVOCATION_LIMITS, Shape, type ComponentState, type Cutoff, type InvocationLimits,
  type RestrictionState,
} from "./invocation.ts";
import { decodeResultWith, projectResultWith, RESULT_LIMITS, ResultWork, type PortableResult } from "./result.ts";
import { requireExportKey } from "./export.ts";

// ---------------------------------------------------------------------------------------------
// Limits

/**
 * The private ceilings of one item, inclusive. They bound work here and add no wire rule. The
 * result field limit replaces the selection limit of 4.5.
 */
export interface BasisLimits extends Omit<InvocationLimits, "selections"> {
  /** Fields of the outputs and candidates records together. */
  readonly fields: number;
  /** Request table entries. */
  readonly requests: number;
  /** Issuers of one entry. */
  readonly issuers: number;
  /** Issuer appearances across the whole table. */
  readonly issuerAppearances: number;
  /** Expanded type plus payload nodes across every request key and strict response. */
  readonly requestNodes: number;
}

const { selections, ...sharedLimits } = INVOCATION_LIMITS;
export const BASIS_LIMITS: BasisLimits = Object.freeze({
  ...sharedLimits,
  fields: selections,
  requests: 1_024,
  issuers: 1_024,
  issuerAppearances: 65_536,
  requestNodes: 262_144,
});

/** Each supplied limit is a nonnegative integer no greater than the default. For tests. */
export function loweredBasis(limits: unknown): BasisLimits {
  if (typeof limits !== "object" || limits === null) throw new TypeError("limits must be an object");
  const out: Record<string, number> = {};
  for (const k of Object.keys(BASIS_LIMITS) as (keyof BasisLimits)[]) {
    const n: unknown = (limits as Record<string, unknown>)[k];
    if (typeof n !== "number" || !Number.isInteger(n) || n < 0 || n > BASIS_LIMITS[k]) {
      throw new TypeError("a private limit can only be lowered");
    }
    out[k] = n;
  }
  return Object.freeze(out as unknown as BasisLimits);
}

// ---------------------------------------------------------------------------------------------
// Work

function counters() {
  return {
    ...invocationCounters(),
    // Basis entries and their checks.
    sequences: 0, parameterOrdinals: 0, requests: 0, keys: 0, requestNodes: 0, tripleComparisons: 0, tripleOctets: 0,
    issuers: 0, issuerComparisons: 0, issuerOctets: 0, unavailable: 0, commitmentsOnly: 0, rows: 0,
    fields: 0, labelComparisons: 0, commitments: 0, commitmentOctets: 0,
    // Equality of two items and explicit projections, separately.
    equalities: 0, equalityOctets: 0,
    projections: 0, projectedOctets: 0, projectionCopied: 0, projectionFramed: 0, projectionHashes: 0, projectionHashed: 0,
    projectionTypeNodes: 0, projectionValueNodes: 0, projectionFractions: 0, projectionFields: 0,
  };
}
type Counters = ReturnType<typeof counters>;
let countsOf: (meter: unknown) => Counters;

/**
 * Counts of reading Basis items, comparing them and projecting their results. It only
 * accumulates. Each item gets its own Work and ValueWork, hence a fresh fraction budget and fresh
 * allowances, and their counts are added here when the item ends, even when it stops at a fault
 * or a limit. Each projection gets its own result meter, added to the projection counts. Nothing
 * a caller reads changes a check.
 */
export class BasisWork {
  readonly #counts = counters();

  static {
    countsOf = (meter) => {
      if (typeof meter !== "object" || meter === null || !(#counts in meter)) throw new TypeError("the meter must be a BasisWork");
      return (meter as BasisWork).#counts;
    };
  }

  /** Items begun, after the host arguments passed. */
  get items() { return this.#counts.items; }
  /** The true extent of each input within the octet ceiling. */
  get inputOctets() { return this.#counts.inputOctets; }
  /** Octets copied: each input snapshot, each expected digest and the byte strings inside checked
   * Values. Other byte fields are views into the owned snapshot. */
  get copiedOctets() { return this.#counts.copiedOctets; }
  /** Octets and items examined by framing: the whole item, then each embedded pair again. */
  get framedOctets() { return this.#counts.framedOctets; }
  get framedItems() { return this.#counts.framedItems; }
  /** The extra framing scans of embedded pairs (arguments, keys, responses, both records) inside framedOctets. */
  get pairScans() { return this.#counts.pairScans; }
  get pairScanOctets() { return this.#counts.pairScanOctets; }
  /** SHA-256 calls and octets: the whole item, once after shape, and each strict commitment. */
  get hashes() { return this.#counts.hashes; }
  get hashedOctets() { return this.#counts.hashedOctets; }
  /** The strict commitments among those hashes, and their octets (29-octet prefix, type and payload). */
  get commitments() { return this.#counts.commitments; }
  get commitmentOctets() { return this.#counts.commitmentOctets; }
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
  /** Variable-length sequence heads outside typed pairs, including the head that crosses a ceiling. */
  get sequences() { return this.#counts.sequences; }
  /** Publication entries and the ordinals of each kind of path. */
  get publications() { return this.#counts.publications; }
  get importOrdinals() { return this.#counts.importOrdinals; }
  get callOrdinals() { return this.#counts.callOrdinals; }
  /** Argument entries read, their parameter ordinals and their nodes added to the aggregate. */
  get arguments() { return this.#counts.arguments; }
  get parameterOrdinals() { return this.#counts.parameterOrdinals; }
  get argumentNodes() { return this.#counts.argumentNodes; }
  /** Slots, component appearances, restrictions, retained entries, narrowings and cutoff triples. */
  get slots() { return this.#counts.slots; }
  get components() { return this.#counts.components; }
  get restrictions() { return this.#counts.restrictions; }
  get retained() { return this.#counts.retained; }
  get narrowings() { return this.#counts.narrowings; }
  get cutoffs() { return this.#counts.cutoffs; }
  /** Encoded octets of every integer read outside typed pairs, and integer order comparisons. */
  get integerOctets() { return this.#counts.integerOctets; }
  get orderComparisons() { return this.#counts.orderComparisons; }
  /** Root and narrowing name index operations, their UTF-8 octets, branch lookups and octets
   * compared within edges, then repeated components compared with their representative. */
  get nameChecks() { return this.#counts.nameChecks; }
  get nameOctets() { return this.#counts.nameOctets; }
  get nameBranches() { return this.#counts.nameBranches; }
  get nameComparedOctets() { return this.#counts.nameComparedOctets; }
  get componentComparisons() { return this.#counts.componentComparisons; }
  get comparedOctets() { return this.#counts.comparedOctets; }
  /** Request entries read, keys checked and expanded nodes of keys and strict responses added. */
  get requests() { return this.#counts.requests; }
  get keys() { return this.#counts.keys; }
  get requestNodes() { return this.#counts.requestNodes; }
  /** Adjacent triple comparisons and the name, index and key octets they examined. */
  get tripleComparisons() { return this.#counts.tripleComparisons; }
  get tripleOctets() { return this.#counts.tripleOctets; }
  /** Issuer appearances read, adjacent issuer comparisons and the key octets they examined. */
  get issuers() { return this.#counts.issuers; }
  get issuerComparisons() { return this.#counts.issuerComparisons; }
  get issuerOctets() { return this.#counts.issuerOctets; }
  /** Responses read by form. */
  get unavailable() { return this.#counts.unavailable; }
  get commitmentsOnly() { return this.#counts.commitmentsOnly; }
  get rows() { return this.#counts.rows; }
  /** Result fields read in both records, and label comparisons for order and disjointness. */
  get fields() { return this.#counts.fields; }
  get labelComparisons() { return this.#counts.labelComparisons; }
  /** Item comparisons and the octets examined, through the first difference inclusive. */
  get equalities() { return this.#counts.equalities; }
  get equalityOctets() { return this.#counts.equalityOctets; }
  /** Explicit projections, the Candidates octets assembled, and the work of each fresh result reader
   * and projection: octets copied, framed and hashed, SHA-256 calls, typed nodes, fraction units
   * and fields. */
  get projections() { return this.#counts.projections; }
  get projectedOctets() { return this.#counts.projectedOctets; }
  get projectionCopied() { return this.#counts.projectionCopied; }
  get projectionFramed() { return this.#counts.projectionFramed; }
  get projectionHashes() { return this.#counts.projectionHashes; }
  get projectionHashed() { return this.#counts.projectionHashed; }
  get projectionTypeNodes() { return this.#counts.projectionTypeNodes; }
  get projectionValueNodes() { return this.#counts.projectionValueNodes; }
  get projectionFractions() { return this.#counts.projectionFractions; }
  get projectionFields() { return this.#counts.projectionFields; }

  toJSON() {
    const { roots: _r, calls: _c, selected: _s, designated: _d, disjointSteps: _j, ...rest } = this.#counts;
    return { ...rest };
  }
}

// ---------------------------------------------------------------------------------------------
// The sealed item

export type BasisRefusal = "invalid-encoding" | "unsupported" | "invalid-basis" | "address-mismatch";
export type DecodeBasis =
  | { readonly ok: true; readonly basis: BasisItem }
  | { readonly ok: false; readonly reason: BasisRefusal };
export type Qualification = 0 | 1 | 2;

/** One response as received: null, a 32-octet commitment, or the embedded pair of a strict use. */
type ResponseState =
  | { readonly form: "unavailable" }
  | { readonly form: "commitment"; readonly commitment: Uint8Array }
  | { readonly form: "rows"; readonly rows: Value; readonly span: readonly [number, number] };

interface RequestState {
  readonly name: string;
  readonly index: IndexName;
  readonly key: Value;
  readonly issuers: readonly { readonly key: Uint8Array; readonly spoke: boolean }[];
  readonly qualification: Qualification;
  readonly response: ResponseState;
}

interface BasisState {
  /** The owned snapshot, never handed out. Every byte field below is a view into it. */
  readonly bytes: Uint8Array;
  readonly digest: Uint8Array;
  readonly pin: Uint8Array;
  readonly publications: readonly { readonly importPath: readonly bigint[]; readonly ref: Uint8Array }[];
  readonly at: bigint | null;
  readonly args: readonly { readonly ordinal: bigint; readonly value: Value }[];
  readonly slots: readonly (readonly ComponentState[])[];
  readonly restrictions: readonly RestrictionState[];
  readonly requests: readonly RequestState[];
  /** One commitment per request: the derived digest of a strict response, else null. */
  readonly commitments: readonly (Uint8Array | null)[];
  readonly outputs: readonly RecordField[];
  readonly candidates: readonly RecordField[];
  /** The offset of the outputs pair. The candidates pair follows it and ends the item. */
  readonly records: number;
}

const sealedBasis = Symbol("basis item");
let constructBasis: (state: BasisState) => BasisItem;
let openBasis: (x: unknown) => BasisState | null;

/**
 * One checked Basis item (14 §§1–2): exact bytes, digest and decoded fields. A claim about a
 * successful run: it carries no verification, program, binding, authorization or evidence. Immutable.
 */
export class BasisItem {
  readonly #state: BasisState;
  private constructor(token: typeof sealedBasis, state: BasisState) {
    if (token !== sealedBasis) throw new TypeError("only decoding produces a BasisItem");
    this.#state = state;
    Object.freeze(this);
  }
  static {
    constructBasis = (state) => new BasisItem(sealedBasis, state);
    openBasis = (x) => (typeof x === "object" && x !== null && #state in x ? (x as BasisItem).#state : null);
  }
}

function stateOf(x: unknown): BasisState {
  const s = openBasis(x);
  if (s === null) throw new TypeError("expected a BasisItem");
  return s;
}
function position(i: unknown, length: number): number {
  if (typeof i !== "number" || !Number.isInteger(i) || i < 0 || i >= length) throw new RangeError("a position is within the sequence");
  return i;
}
const copy = (b: Uint8Array) => new Uint8Array(b);
const cutoffsCopy = (cs: readonly Cutoff[]) => cs.map(([op, time, inc]) => [op, time, inc] as const);

/** Whether x is a genuine Basis item. Reads no caller-defined property. */
export function isBasis(x: unknown): x is BasisItem {
  return openBasis(x) !== null;
}
/** A fresh copy of the exact item. */
export function basisBytes(b: BasisItem): Uint8Array { return copy(stateOf(b).bytes); }
/**
 * The exact owned item, borrowed, never copied, for the Replay sender of ./export.ts alone, which
 * holds the key (TypeError otherwise). A forged item throws TypeError.
 */
export function basisBorrowed(key: unknown, b: unknown): Uint8Array {
  requireExportKey(key);
  return stateOf(b).bytes;
}
export function basisLength(b: BasisItem): number { return stateOf(b).bytes.length; }
/** A fresh copy of the 32 raw SHA-256 octets of the whole item. */
export function basisDigest(b: BasisItem): Uint8Array { return copy(stateOf(b).digest); }
/** The root program pin, fresh. */
export function basisPin(b: BasisItem): Uint8Array { return copy(stateOf(b).pin); }
export function basisPublications(b: BasisItem): number { return stateOf(b).publications.length; }
/** Publication i in wire order: a fresh import path of exact ordinals and a fresh Ref. */
export function basisPublication(b: BasisItem, i: number): { readonly importPath: bigint[]; readonly ref: Uint8Array } {
  const ps = stateOf(b).publications;
  const p = ps[position(i, ps.length)]!;
  return { importPath: [...p.importPath], ref: copy(p.ref) };
}
/** null for history, or the exact effective time. */
export function basisAt(b: BasisItem): bigint | null { return stateOf(b).at; }
export function basisArguments(b: BasisItem): number { return stateOf(b).args.length; }
/** Argument entry i in wire order: its exact parameter ordinal and its checked Value. */
export function basisArgument(b: BasisItem, i: number): { readonly ordinal: bigint; readonly value: Value } {
  const as = stateOf(b).args;
  const a = as[position(i, as.length)]!;
  return { ordinal: a.ordinal, value: a.value };
}
export function basisSlots(b: BasisItem): number { return stateOf(b).slots.length; }
export function basisComponents(b: BasisItem, slot: number): number {
  const slots = stateOf(b).slots;
  return slots[position(slot, slots.length)]!.length;
}
/** Component j of root slot i, every field fresh. A Basis component has no trust. */
export function basisComponent(b: BasisItem, slot: number, j: number): {
  readonly name: string; readonly source: Uint8Array; readonly boundary: Uint8Array; readonly cutoffs: Cutoff[];
} {
  const slots = stateOf(b).slots;
  const cs = slots[position(slot, slots.length)]!;
  const c = cs[position(j, cs.length)]!;
  return { name: c.name, source: copy(c.source), boundary: copy(c.boundary), cutoffs: cutoffsCopy(c.cutoffs) };
}
export function basisRestrictions(b: BasisItem): number { return stateOf(b).restrictions.length; }
/** Restriction i in wire order: a fresh call path of instruction ordinals, the child slot and each retained entry. */
export function basisRestriction(b: BasisItem, i: number): {
  readonly callPath: bigint[]; readonly slot: bigint;
  readonly retained: ({ readonly parent: bigint } | { readonly parent: bigint; readonly name: string; readonly boundary: Uint8Array; readonly cutoffs: Cutoff[] })[];
} {
  const rs = stateOf(b).restrictions;
  const r = rs[position(i, rs.length)]!;
  return {
    callPath: [...r.callPath], slot: r.slot,
    retained: r.retained.map((e) => (e.narrowed === null
      ? { parent: e.parent }
      : { parent: e.parent, name: e.narrowed.name, boundary: copy(e.narrowed.boundary), cutoffs: cutoffsCopy(e.narrowed.cutoffs) })),
  };
}
export function basisRequests(b: BasisItem): number { return stateOf(b).requests.length; }

/** A response as inspected: unavailable, a commitment only, or the strict rows with their derived commitment. */
export type BasisResponse =
  | { readonly form: "unavailable" }
  | { readonly form: "commitment"; readonly commitment: Uint8Array }
  | { readonly form: "rows"; readonly rows: Value; readonly commitment: Uint8Array };

/** Request entry i in wire order: name, index, checked key, every issuer, qualification and response, all fresh. */
export function basisRequest(b: BasisItem, i: number): {
  readonly name: string; readonly index: IndexName; readonly key: Value;
  readonly issuers: { readonly key: Uint8Array; readonly spoke: boolean }[];
  readonly qualification: Qualification; readonly response: BasisResponse;
} {
  const s = stateOf(b);
  const at = position(i, s.requests.length);
  const q = s.requests[at]!;
  const r = q.response;
  const response: BasisResponse = r.form === "unavailable" ? { form: "unavailable" }
    : r.form === "commitment" ? { form: "commitment", commitment: copy(r.commitment) }
      : { form: "rows", rows: r.rows, commitment: copy(s.commitments[at]!) };
  return {
    name: q.name, index: q.index, key: q.key, issuers: q.issuers.map((x) => ({ key: copy(x.key), spoke: x.spoke })),
    qualification: q.qualification, response,
  };
}

function recordOf(b: BasisItem, record: unknown): readonly RecordField[] {
  const s = stateOf(b);
  if (record === "outputs") return s.outputs;
  if (record === "candidates") return s.candidates;
  throw new TypeError("a record is \"outputs\" or \"candidates\"");
}
/** The number of fields of one result record. */
export function basisFields(b: BasisItem, record: "outputs" | "candidates"): number { return recordOf(b, record).length; }
/** Field i of one record in wire order: its label and its checked relation. */
export function basisField(b: BasisItem, record: "outputs" | "candidates", i: number): { readonly label: string; readonly value: Value } {
  const fields = recordOf(b, record);
  const f = fields[position(i, fields.length)]!;
  return { label: f.label, value: f.value };
}

/** For the verifier's comparison counters. Read the actual work even if a caller shadows the getter. */
export function basisEqualityOctets(meter: BasisWork): number {
  return countsOf(meter).equalityOctets;
}

/**
 * Whether two items are equal: lengths first, then actual octets through the first difference
 * inclusive, or to the end. No digest shortcut. Counts the octets examined.
 */
export function sameBasisWith(a: unknown, b: unknown, meter: unknown): boolean {
  const counts = countsOf(meter);
  const x = stateOf(a).bytes;
  const y = stateOf(b).bytes;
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
// Projection

/** ["rhizomatic.result", 2, "preview.1", "candidates", then the two record pairs. */
const CANDIDATES_HEAD = new Writer().head(4, 6).text("rhizomatic.result").head(0, 2).text("preview.1").text("candidates").finish();

/**
 * The Candidates result of the item's two exact record pairs (14 §1, 12 §1), or its ordinary Answer
 * projection. The pairs are copied behind the Candidates envelope and read by the default 4.2
 * reader with a fresh meter; the result owns its own copy and refers to nothing of the Basis. A
 * refusal or local stop there would be a defect of this witness: it throws Error.
 */
export function projectBasisWith(b: unknown, level: unknown, meter: unknown): PortableResult {
  const counts = countsOf(meter);
  const s = stateOf(b);
  if (level !== "candidates" && level !== "answer") throw new TypeError("a projection level is \"candidates\" or \"answer\"");
  counts.projections++;
  const pairs = s.bytes.subarray(s.records);
  const assembled = new Uint8Array(CANDIDATES_HEAD.length + pairs.length);
  assembled.set(CANDIDATES_HEAD, 0);
  assembled.set(pairs, CANDIDATES_HEAD.length);
  counts.projectedOctets += assembled.length;
  counts.projectionCopied += pairs.length;
  const rw = new ResultWork();
  try {
    let decoded;
    try {
      decoded = decodeResultWith(assembled, undefined, rw, RESULT_LIMITS);
    } catch (error) {
      if (error instanceof ExecutionLimit) throw new Error("a checked Basis exceeded the result reader's limits");
      throw error;
    }
    if (!decoded.ok) throw new Error(`a checked Basis gave a ${decoded.reason} Candidates result`);
    return level === "candidates" ? decoded.result : projectResultWith(decoded.result, rw);
  } finally {
    const j = rw.toJSON();
    counts.projectionCopied += j.work.copied;
    counts.projectionFramed += j.work.framed;
    counts.projectionHashed += j.work.hashed;
    counts.projectionHashes += Work.hashCount(ValueWork.budget(rw.value));
    counts.projectionTypeNodes += j.value.typeNodes;
    counts.projectionValueNodes += j.value.valueNodes;
    counts.projectionFractions += j.work.fractions;
    counts.projectionFields += j.fields;
  }
}

// ---------------------------------------------------------------------------------------------
// Decoding

const DOMAIN = "rhizomatic.basis";
const PROFILE = "preview.1";
/** ["rhizomatic.value", 2, "preview.1" before a standalone type and payload (05 §1): 29 octets. */
const VALUE_PREFIX = new Writer().head(4, 5).text("rhizomatic.value").head(0, 2).text("preview.1").finish();

/** The true extent of a Uint8Array or Buffer, read through the intrinsic accessors. */
function extent(x: unknown, what: string): { buffer: ArrayBufferLike; offset: number; length: number } {
  if (!isUint8Array(x)) throw new TypeError(`${what} must be a Uint8Array`);
  const buffer: ArrayBufferLike = Reflect.get(Uint8Array.prototype, "buffer", x);
  if (!isSharedArrayBuffer(buffer) && Reflect.get(ArrayBuffer.prototype, "detached", buffer) === true) throw new TypeError(`${what} is detached`);
  const offset: number = Reflect.get(Uint8Array.prototype, "byteOffset", x);
  const length: number = Reflect.get(Uint8Array.prototype, "length", x);
  return { buffer, offset, length };
}

/**
 * Checks one supplied item with an optional expected SHA-256 (14 §4). Host arguments first
 * (TypeError): the meter, the input and a 32-octet digest. Then the input's true extent against
 * the octet ceiling (ExecutionLimit) before both are copied once. The snapshot is framed, read,
 * hashed and retained. Then in order: one restricted array with the domain first
 * (invalid-encoding), generation and profile (unsupported), the exact shape with the structural
 * ceilings (invalid-basis or ExecutionLimit, the first met in item order), the hash of the whole
 * item, once, and the expected digest (address-mismatch). Only an accepted item has its strict
 * commitments derived, each once.
 */
export function decodeBasisWith(bytes: unknown, expected: unknown, meter: unknown, requested: BasisLimits, outer: Work | null = null): DecodeBasis {
  const counts = countsOf(meter);
  const limits = requested === BASIS_LIMITS ? requested : loweredBasis(requested);
  const input = extent(bytes, "the input");
  const want = expected === undefined ? null : extent(expected, "an expected digest");
  if (want !== null && want.length !== 32) throw new TypeError("an expected digest has exactly 32 octets");
  counts.items++;
  if (input.length > limits.octets) throw new ExecutionLimit(`a Basis item exceeds ${limits.octets} octets`);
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
    const read = readItem(item, vm, local, limits);
    if (read.ok === false) return read;
    Work.hash(work, item.length);
    const digest = sha256(item);
    if (digestWanted !== null && !equal(digest, digestWanted)) return { ok: false, reason: "address-mismatch" };
    const commitments = read.fields.requests.map((q) => (q.response.form === "rows" ? commitment(item, q.response.span, work, local) : null));
    return { ok: true, basis: constructBasis(Object.freeze({ ...read.fields, bytes: item, digest, commitments: Object.freeze(commitments) })) };
  } finally {
    settle(counts, local, work, vm);
  }
}

/** 05 §3: SHA-256 of the standalone value, its prefix then the pair's unchanged type and payload. */
function commitment(item: Uint8Array, [start, end]: readonly [number, number], work: Work, c: Counters): Uint8Array {
  // Skip the embedded pair's one-octet head (0x82). The type and payload follow it unchanged.
  const body = item.subarray(start + 1, end);
  const n = VALUE_PREFIX.length + body.length;
  Work.hash(work, n);
  c.commitments++;
  c.commitmentOctets += n;
  return new Uint8Array(createHash("sha256").update(VALUE_PREFIX).update(body).digest());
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
    if (k === "items") continue;
    into[k] += local[k];
  }
}

type Fields = Omit<BasisState, "bytes" | "digest" | "commitments">;
type Read =
  | { readonly ok: true; readonly fields: Fields }
  | { readonly ok: false; readonly reason: Exclude<BasisRefusal, "address-mismatch"> };

const ENCODING: Read = Object.freeze({ ok: false, reason: "invalid-encoding" });
const UNSUPPORTED: Read = Object.freeze({ ok: false, reason: "unsupported" });
const INVALID: Read = Object.freeze({ ok: false, reason: "invalid-basis" });

function readItem(item: Uint8Array, vm: ValueWork, c: Counters, limits: BasisLimits): Read {
  if (item.length === 0 || !framed(item, ValueWork.budget(vm))) return ENCODING;
  const r = new Reader(item);
  const count = r.arrayHead();
  if (count === null || count === 0 || r.textOrNull() !== DOMAIN) return ENCODING;
  if (count < 2 || r.smallUint() !== 2) return UNSUPPORTED;
  if (count < 3 || r.textOrNull() !== PROFILE) return UNSUPPORTED;
  try {
    const fields = new BasisReader(item, r, vm, c, limits).read(count);
    if (r.position !== item.length) throw new Error("a framed Basis item was not fully consumed");
    return { ok: true, fields };
  } catch (error) {
    if (error instanceof Shape) return INVALID;
    throw error;
  }
}

/** Unsigned octet order of two spans of the item, a proper prefix first. Charges the octets examined. */
function compareSpans(item: Uint8Array, a: readonly [number, number], b: readonly [number, number], c: Counters): number {
  const la = a[1] - a[0];
  const lb = b[1] - b[0];
  const n = Math.min(la, lb);
  let i = 0;
  while (i < n && item[a[0] + i] === item[b[0] + i]) i += 1;
  c.tripleOctets += i < n ? i + 1 : i;
  if (i < n) return item[a[0] + i]! - item[b[0] + i]!;
  return la - lb;
}

/** The spans of one triple: the UTF-8 of the name and the index, and the complete key pair. */
interface Triple {
  readonly name: readonly [number, number];
  readonly index: readonly [number, number];
  readonly key: readonly [number, number];
}

/**
 * The shape check of a Basis after the profile (14 §4 step 3), in item order. The landed 4.5
 * reader reads the pin, publications, slots and restrictions with four-field components. The first
 * fault (Shape) or crossing (ExecutionLimit) decides. Byte fields are views into the snapshot.
 */
class BasisReader {
  readonly #item: Uint8Array;
  readonly #r: Reader;
  readonly #vm: ValueWork;
  readonly #c: Counters;
  readonly #limits: BasisLimits;
  readonly #shape: ReturnType<typeof basisShape>;
  #requestNodes = 0;
  #issuers = 0;

  constructor(item: Uint8Array, r: Reader, vm: ValueWork, c: Counters, limits: BasisLimits) {
    this.#item = item;
    this.#r = r;
    this.#vm = vm;
    this.#c = c;
    this.#limits = limits;
    this.#shape = basisShape(item, r, vm, c, limits);
  }

  read(count: number): Fields {
    if (count !== 12) fault();
    const shape = this.#shape;
    const pin = shape.ref();
    const publications = shape.publications();
    const at = this.#r.peekNull() ? null : shape.integer();
    const args = this.#arguments();
    const slots = shape.slots();
    const restrictions = shape.restrictions();
    const requests = this.#requests();
    const records = this.#r.position;
    const { outputs, candidates } = this.#records();
    return { pin, publications, at, args, slots, restrictions, requests, outputs, candidates, records };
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

  /** [ordinal, pair] entries in strictly increasing parameter order, each pair complete before its nodes join the aggregate. */
  #arguments(): Fields["args"] {
    const n = this.#shape.sequence(this.#limits.arguments, "arguments");
    const out: { readonly ordinal: bigint; readonly value: Value }[] = [];
    let nodes = 0;
    for (let i = 0; i < n; i += 1) {
      if (this.#r.arrayHead() !== 2) fault();
      const ordinal = this.#shape.ordinal("parameter");
      this.#c.parameterOrdinals++;
      if (i > 0 && !this.#shape.less(out[i - 1]!.ordinal, ordinal)) fault();
      const pair = this.#pair();
      if (pair === null) fault();
      this.#c.arguments++;
      if (pair!.nodes > this.#limits.argumentNodes - nodes) throw new ExecutionLimit(`Basis arguments exceed ${this.#limits.argumentNodes} expanded nodes`);
      nodes += pair!.nodes;
      this.#c.argumentNodes += pair!.nodes;
      out.push(Object.freeze({ ordinal, value: pair!.value }));
      this.#r.seek(pair!.end);
    }
    return Object.freeze(out);
  }

  /** Adds checked nodes to the request aggregate, stopping on the crossing pair. */
  #requestCharge(nodes: number): void {
    if (nodes > this.#limits.requestNodes - this.#requestNodes) {
      throw new ExecutionLimit(`Basis request keys and responses exceed ${this.#limits.requestNodes} expanded nodes`);
    }
    this.#requestNodes += nodes;
    this.#c.requestNodes += nodes;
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

  /** Strict order by name, then index (Text order), then the complete encoded key pair (unsigned octets). */
  #after(prev: Triple, next: Triple): boolean {
    this.#c.tripleComparisons++;
    const item = this.#item;
    const name = compareSpans(item, prev.name, next.name, this.#c);
    if (name !== 0) return name < 0;
    const index = compareSpans(item, prev.index, next.index, this.#c);
    if (index !== 0) return index < 0;
    return compareSpans(item, prev.key, next.key, this.#c) < 0;
  }

  #requests(): Fields["requests"] {
    const n = this.#shape.sequence(this.#limits.requests, "request entries");
    const out: RequestState[] = [];
    let prev: Triple | null = null;
    for (let i = 0; i < n; i += 1) {
      this.#c.requests++;
      if (this.#r.arrayHead() !== 6) fault();
      const name = this.#text();
      const index = this.#text();
      if (!isIndexName(index.text)) fault();
      // The key: a complete canonical pair with one of the index's key schemas, even on a probe.
      const keyStart = this.#r.position;
      const key = this.#pair();
      if (key === null) fault();
      this.#c.keys++;
      const type = keyResponseType(index.text, key!.value, this.#vm);
      if (type === null) fault();
      const triple: Triple = { name: name.span, index: index.span, key: [keyStart, key!.end] };
      // Order before the key's nodes join the aggregate: a repeat at the crossing key is a fault.
      if (prev !== null && !this.#after(prev, triple)) fault();
      prev = triple;
      this.#requestCharge(key!.nodes);
      this.#r.seek(key!.end);
      const issuers = this.#issuerList();
      const qualificationStart = this.#r.position;
      const qualification = this.#r.smallUint();
      this.#c.integerOctets += this.#r.position - qualificationStart;
      if (qualification === null || qualification > 2) fault();
      const response = this.#response(type!);
      out.push(Object.freeze({
        name: name.text, index: index.text as IndexName, key: key!.value, issuers, qualification: qualification as Qualification, response,
      }));
    }
    return Object.freeze(out);
  }

  /** Strictly increasing 32-octet keys with Boolean spokes, at least one true; every false kept. */
  #issuerList(): RequestState["issuers"] {
    const n = this.#shape.sequence(this.#limits.issuers, "issuers");
    if (n > this.#limits.issuerAppearances - this.#issuers) throw new ExecutionLimit(`a Basis table exceeds ${this.#limits.issuerAppearances} issuer appearances`);
    this.#issuers += n;
    const out: { readonly key: Uint8Array; readonly spoke: boolean }[] = [];
    let spoke = false;
    for (let j = 0; j < n; j += 1) {
      this.#c.issuers++;
      if (this.#r.arrayHead() !== 2) fault();
      const key = this.#r.bstrView();
      if (key === null || key.length !== 32) fault();
      if (j > 0) {
        this.#c.issuerComparisons++;
        const a = out[j - 1]!.key;
        let k = 0;
        while (k < 32 && a[k] === key![k]) k += 1;
        this.#c.issuerOctets += k < 32 ? k + 1 : k;
        if (k === 32 || a[k]! > key![k]!) fault();
      }
      const flag = this.#r.bool();
      if (flag === null) fault();
      spoke ||= flag!;
      out.push(Object.freeze({ key: key!, spoke: flag! }));
    }
    if (!spoke) fault();
    return Object.freeze(out);
  }

  /** null, a 32-octet commitment, or the pair of the exact response type for the index and key schema. */
  #response(type: NonNullable<ReturnType<typeof keyResponseType>>): ResponseState {
    if (this.#r.peekNull()) {
      this.#c.unavailable++;
      return Object.freeze({ form: "unavailable" });
    }
    const head = this.#item[this.#r.position]! >> 5;
    if (head === 2) {
      const d = this.#r.bstrView();
      if (d === null || d.length !== 32) fault();
      this.#c.commitmentsOnly++;
      return Object.freeze({ form: "commitment", commitment: d! });
    }
    if (head !== 4) fault();
    const start = this.#r.position;
    const pair = this.#pair();
    if (pair === null || !hasType(pair.value, type, this.#vm)) fault();
    this.#requestCharge(pair!.nodes);
    this.#c.rows++;
    this.#r.seek(pair!.end);
    return Object.freeze({ form: "rows", rows: pair!.value, span: Object.freeze([start, pair!.end] as const) });
  }

  /** The outputs and candidates record pairs under the result reader's rules, with disjoint labels. */
  #records(): { outputs: readonly RecordField[]; candidates: readonly RecordField[] } {
    const read = (allowance: number, minimum: 0 | 1) => {
      const work = ValueWork.budget(this.#vm);
      const before = work.framed;
      try {
        return readResultRecord(this.#item, this.#r.position, allowance, minimum, this.#vm, (n) => { this.#c.labelComparisons += n; });
      } finally {
        this.#c.pairScans++;
        this.#c.pairScanOctets += work.framed - before;
      }
    };
    const outputs = read(this.#limits.fields, 1);
    if (outputs === null) fault();
    this.#c.fields += outputs!.fields.length;
    this.#r.seek(outputs!.end);
    const candidates = read(this.#limits.fields - outputs!.fields.length, 0);
    if (candidates === null) fault();
    this.#c.fields += candidates!.fields.length;
    this.#r.seek(candidates!.end);
    // Both label lists are in strict Text order. One merge finds a shared label.
    const a = outputs!.fields;
    const b = candidates!.fields;
    for (let i = 0, j = 0; i < a.length && j < b.length;) {
      this.#c.labelComparisons++;
      const s = labelOrder(a[i]!.label, b[j]!.label, this.#vm);
      if (s === 0) fault();
      if (s < 0) i += 1;
      else j += 1;
    }
    return { outputs: a, candidates: b };
  }
}
