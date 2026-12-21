// The evaluation and Replay of one authorized success (spec/alg2/15-replay.md §§1–3) under the
// local policy of docs/alg2/4-17-retain-replay.md. ../retain.ts holds the public exports and
// documents the entry; the driver that binds and executes lives in ./calls.ts, which alone holds the
// key this module checks. The sealed record, its constructor, the assembly and the limits a test
// lowers never leave here.
//
// The assembly takes what the run already established, selected by the driver after the Basis:
// the genuine root binding and its digest, the table columns with their checked prefixes, the root
// slots and every changed binding of the root, the caller's context Value, the Basis entries in
// table order with their strict (or probe-only, docs/alg2/3-64-ready.md) DemandEntry, the Basis and its links. It bounds and sizes the
// evaluation before allocating it, writes it once and hands it to the default 4.16 reader, which
// checks, hashes and seals it; then the same for the Replay item. Nothing is asked of a route, a
// decision or a callback, and no signature, row, coverage or consistency check is repeated.

import type { DemandEntry } from "../demands.ts";
import { prefixRevision, type ColumnPrefix } from "../request.ts";
import { ExecutionLimit, Writer } from "../restricted.ts";
import { MAX_AGGREGATE_NODES, MAX_NODES, MAX_TYPE_LEVELS, sizeSegments, ValueWork, type Segment, type Value } from "../value.ts";
import { basisDigest, type BasisItem } from "./basis.ts";
import { requireCallsKey } from "./calls.ts";
import { requireExportKey } from "./export.ts";
import { coverageAuthorities } from "./decisions.ts";
import { ProduceWork, type BasisLinks, type Prepared } from "./produce.ts";
import { decodeReplayWith, loweredReplay, REPLAY_LIMITS, replayItemDigest, ReplayWork, type ReplayItem, type ReplayLimits } from "./replay.ts";
import type { RootBinding } from "./root.ts";

// ---------------------------------------------------------------------------------------------
// Limits

/**
 * The private ceilings of the two new items: exactly the 4.16 reader's (REPLAY_LIMITS), which checks
 * each of them last. The earlier ceilings of the run and of its Basis stay where they are.
 */
export type RetainLimits = ReplayLimits;
/**
 * Each supplied limit is a nonnegative integer no greater than the default. For tests. The default
 * is read at call time: this module and ./replay.ts can load in either order.
 */
export function loweredRetain(limits: unknown): RetainLimits {
  return limits === REPLAY_LIMITS ? REPLAY_LIMITS : loweredReplay(limits);
}

// ---------------------------------------------------------------------------------------------
// Work

function counters() {
  return {
    executions: 0, records: 0, assemblies: 0, items: 0,
    columns: 0, names: 0, nameOctets: 0, revisionOctets: 0, nameComparisons: 0, nameCompared: 0,
    entries: 0, authorities: 0,
    appearances: 0, proofs: 0, proofComparisons: 0, proofCompared: 0,
    links: 0, lookups: 0, positions: 0,
    pairs: 0, pairNodes: 0, fractions: 0, sizedOctets: 0, writtenOctets: 0,
  };
}
type Counters = ReturnType<typeof counters>;
let countsOf: (meter: unknown) => Counters;
let produceOfMeter: (meter: RetainWork) => ProduceWork;
let valueOfMeter: (meter: RetainWork) => ValueWork;
let readerOfMeter: (meter: RetainWork) => ReplayWork;

/**
 * Counts of executions that retain a Replay. It only accumulates; every allowance belongs to one
 * execution. The binding, the root, the execution and the Basis count on produce exactly as in 4.10;
 * the typed work of sizing the evaluation on value; the default reader's checks of both new items,
 * their hashes included, on reader. Nothing a caller reads changes a check.
 */
export class RetainWork {
  readonly #counts = counters();
  readonly #produce = new ProduceWork();
  readonly #value = new ValueWork();
  readonly #reader = new ReplayWork();

  static {
    countsOf = (meter) => {
      if (typeof meter !== "object" || meter === null || !(#counts in meter)) throw new TypeError("the meter must be a RetainWork");
      return (meter as RetainWork).#counts;
    };
    produceOfMeter = (meter) => meter.#produce;
    valueOfMeter = (meter) => meter.#value;
    readerOfMeter = (meter) => meter.#reader;
  }

  /** The earlier work: binding, root, execution and Basis, as a 4.10 meter counts it. */
  get produce() { return this.#produce; }
  /** Typed work of sizing and writing the evaluation: its context and keys. */
  get value() { return this.#value; }
  /** The default 4.16 reader's check of each assembled item: framing, shapes, orders and one hash each. */
  get reader() { return this.#reader; }
  /** Executions begun after the meter, limits, selection and batch flag passed; records sealed. */
  get executions() { return this.#counts.executions; }
  get records() { return this.#counts.records; }
  /** Items whose assembly began (evaluation, then Replay) and items written. */
  get assemblies() { return this.#counts.assemblies; }
  get items() { return this.#counts.items; }
  /** Bound name appearances examined (root slot members and narrowings), distinct names kept. */
  get columns() { return this.#counts.columns; }
  get names() { return this.#counts.names; }
  /** UTF-8 octets prepared once per distinct name, and revision octets copied once per name. */
  get nameOctets() { return this.#counts.nameOctets; }
  get revisionOctets() { return this.#counts.revisionOctets; }
  /** Name comparisons while ordering, and the octets they examined. */
  get nameComparisons() { return this.#counts.nameComparisons; }
  get nameCompared() { return this.#counts.nameCompared; }
  /** Request entries and authority appearances read from the decided coverage. */
  get entries() { return this.#counts.entries; }
  get authorities() { return this.#counts.authorities; }
  /** Accepted proof appearances before deduplication, and distinct proofs kept. */
  get appearances() { return this.#counts.appearances; }
  get proofs() { return this.#counts.proofs; }
  /** Proof comparisons while ordering and deduplicating, and the octets they examined. */
  get proofComparisons() { return this.#counts.proofComparisons; }
  get proofCompared() { return this.#counts.proofCompared; }
  /** Occurrence links sealed (two per appearance), position lookups and positions they examined. */
  get links() { return this.#counts.links; }
  get lookups() { return this.#counts.lookups; }
  get positions() { return this.#counts.positions; }
  /** Embedded pairs sized, their expanded nodes and the fraction units a fresh reader spends. */
  get pairs() { return this.#counts.pairs; }
  get pairNodes() { return this.#counts.pairNodes; }
  get fractions() { return this.#counts.fractions; }
  /** Octets measured (up to a crossing) and written, both items. */
  get sizedOctets() { return this.#counts.sizedOctets; }
  get writtenOctets() { return this.#counts.writtenOctets; }

  /** An independent snapshot of this meter's own counts; produce, value and reader give theirs. */
  toJSON() {
    return { ...this.#counts };
  }
}

/** The meter's parts, for the driver alone. */
export function retainMeter(key: unknown, meter: unknown): { readonly counts: Counters; readonly produce: ProduceWork } {
  requireCallsKey(key);
  const counts = countsOf(meter);
  return { counts, produce: produceOfMeter(meter as RetainWork) };
}

// ---------------------------------------------------------------------------------------------
// The sealed record

export type ProofRole = "observation" | "receipt";

interface RecordState {
  readonly root: RootBinding;
  readonly basis: BasisItem;
  readonly links: BasisLinks;
  readonly evaluation: ReplayItem;
  readonly replay: ReplayItem;
  /** By evaluation request position: the run entry and its strict DemandEntry, or the probe one of an entry used only by probes (docs/alg2/3-64-ready.md). */
  readonly entries: readonly { readonly entry: number; readonly demand: DemandEntry }[];
  /** The first global issuer of each request position, n + 1 values. */
  readonly issuerStart: Int32Array;
  /** The request position of each global issuer. */
  readonly issuerRequest: Int32Array;
  /** The first occurrence of each global issuer, G + 1 values, and its observation proof count. */
  readonly occurrenceStart: Int32Array;
  readonly observed: Int32Array;
  /** The global issuer and the authentication position of each occurrence. */
  readonly occurrenceIssuer: Int32Array;
  readonly occurrenceProof: Int32Array;
  /** The first slot in byProof of each authentication, A + 1 values, and the occurrences grouped by it. */
  readonly proofStart: Int32Array;
  readonly byProof: Int32Array;
}

const sealedRecord = Symbol("replay record");
let constructRecord: (state: RecordState) => ReplayRecord;
let openRecord: (x: unknown) => RecordState | null;

/**
 * The local record of one retained Replay (docs/alg2/4-17-retain-replay.md): the genuine root
 * binding of the execution, the evaluation, the Basis, the Replay, each request's original strict
 * use and the links between every accepted coverage proof occurrence and its authentication. It
 * belongs to the local caller beside the run. No result, observation or item refers to it, and it
 * grants no permission to disclose anything. It marks nothing verified. Immutable.
 */
export class ReplayRecord {
  readonly #state: RecordState;
  private constructor(token: typeof sealedRecord, state: RecordState) {
    if (token !== sealedRecord) throw new TypeError("only a retained Replay issues a record");
    this.#state = state;
    Object.freeze(this);
  }
  static {
    constructRecord = (state) => new ReplayRecord(sealedRecord, state);
    openRecord = (x) => (typeof x === "object" && x !== null && #state in x ? (x as ReplayRecord).#state : null);
  }
}

function recordOf(x: unknown): RecordState {
  const s = openRecord(x);
  if (s === null) throw new TypeError("expected a ReplayRecord");
  return s;
}
function position(i: unknown, length: number): number {
  if (typeof i !== "number" || !Number.isInteger(i) || i < 0 || i >= length) throw new RangeError("a position is within the record");
  return i;
}

/**
 * The retained parts of a genuine record for the Replay sender of ./export.ts alone, which holds
 * the key (TypeError otherwise): the root binding, the four items and, by evaluation request
 * position (Basis table order), the strict DemandEntry of each run entry, or the probe one of an
 * entry used only by probes. Borrowed shared handles. A forged or proxied record throws TypeError.
 */
export function recordBorrowed(key: unknown, x: unknown): {
  readonly root: RootBinding; readonly basis: BasisItem; readonly evaluation: ReplayItem; readonly replay: ReplayItem;
  readonly entries: readonly { readonly entry: number; readonly demand: DemandEntry }[];
} {
  requireExportKey(key);
  const s = recordOf(x);
  return { root: s.root, basis: s.basis, evaluation: s.evaluation, replay: s.replay, entries: s.entries };
}

/** Whether x is a genuine record. Reads no caller-defined property. */
export function isReplayRecord(x: unknown): x is ReplayRecord { return openRecord(x) !== null; }
/** The genuine root binding of the execution, a shared sealed handle: its selection, programs, publications and invocation bytes. */
export function replayRecordRoot(x: ReplayRecord): RootBinding { return recordOf(x).root; }
/** The Basis and its local links, shared sealed handles. */
export function replayRecordBasis(x: ReplayRecord): BasisItem { return recordOf(x).basis; }
export function replayRecordLinks(x: ReplayRecord): BasisLinks { return recordOf(x).links; }
/** The evaluation and the Replay, shared sealed 4.16 items. */
export function replayRecordEvaluation(x: ReplayRecord): ReplayItem { return recordOf(x).evaluation; }
export function replayRecordReplay(x: ReplayRecord): ReplayItem { return recordOf(x).replay; }

/**
 * The original strict use behind evaluation request position p: the run entry, numbered by first use,
 * and a fresh DemandEntry record of its shared sealed request, coverage and response handles; for an
 * entry used only by probes (docs/alg2/3-64-ready.md), its probe record of request and coverage.
 * One position examined.
 */
export function replayRecordEntry(x: ReplayRecord, p: number, meter: RetainWork = new RetainWork()): { readonly entry: number; readonly demand: DemandEntry } {
  const c = countsOf(meter);
  const s = recordOf(x);
  const e = s.entries[position(p, s.entries.length)]!;
  c.lookups++;
  c.positions++;
  const d = e.demand;
  // An entry used only by probes keeps its probe DemandEntry (docs/alg2/3-64-ready.md).
  if (d.mode !== "strict") return { entry: e.entry, demand: { mode: d.mode, request: d.request, coverage: d.coverage } };
  return { entry: e.entry, demand: { mode: d.mode, request: d.request, coverage: d.coverage, response: d.response } };
}

/**
 * The authentication position of one accepted coverage proof occurrence: request position p, issuer
 * position i within that request's authorities, the role and proof position k within that body's
 * original accepted proofs, observation or receipt. A role other than the two throws TypeError; a
 * position outside the record, a receipt of a silent issuer included, throws RangeError. Four
 * positions examined.
 */
export function replayRecordProof(x: ReplayRecord, p: number, i: number, role: ProofRole, k: number, meter: RetainWork = new RetainWork()): number {
  const c = countsOf(meter);
  const s = recordOf(x);
  if (role !== "observation" && role !== "receipt") throw new TypeError("a role is \"observation\" or \"receipt\"");
  const q = position(p, s.entries.length);
  const first = s.issuerStart[q]!;
  const g = first + position(i, s.issuerStart[q + 1]! - first);
  const start = s.occurrenceStart[g]!;
  const observed = s.observed[g]!;
  const o = role === "observation" ? start + position(k, observed) : start + observed + position(k, s.occurrenceStart[g + 1]! - start - observed);
  c.lookups++;
  c.positions += 4;
  return s.occurrenceProof[o]!;
}

/** The number of occurrences of authentication a. */
export function replayRecordOccurrenceCount(x: ReplayRecord, a: number): number {
  const s = recordOf(x);
  const b = position(a, s.proofStart.length - 1);
  return s.proofStart[b + 1]! - s.proofStart[b]!;
}

/**
 * Every occurrence of authentication a, in order of request position, issuer position, role
 * (observation first) and proof position: a fresh array of fresh records. Constant work per occurrence.
 */
export function replayRecordOccurrences(x: ReplayRecord, a: number, meter: RetainWork = new RetainWork()): {
  readonly request: number; readonly issuer: number; readonly role: ProofRole; readonly proof: number;
}[] {
  const c = countsOf(meter);
  const s = recordOf(x);
  const b = position(a, s.proofStart.length - 1);
  const out: { readonly request: number; readonly issuer: number; readonly role: ProofRole; readonly proof: number }[] = [];
  for (let j = s.proofStart[b]!; j < s.proofStart[b + 1]!; j += 1) {
    const o = s.byProof[j]!;
    const g = s.occurrenceIssuer[o]!;
    const q = s.issuerRequest[g]!;
    const at = o - s.occurrenceStart[g]!;
    const observed = s.observed[g]!;
    out.push(at < observed
      ? { request: q, issuer: g - s.issuerStart[q]!, role: "observation", proof: at }
      : { request: q, issuer: g - s.issuerStart[q]!, role: "receipt", proof: at - observed });
    c.positions += 4;
  }
  c.lookups++;
  return out;
}

// ---------------------------------------------------------------------------------------------
// The assembly

/** What the evaluation and the record keep of one successful run, selected by the driver. */
export interface ReplayParts {
  readonly root: RootBinding;
  /** The root invocation digest, 32 octets. */
  readonly invocation: Uint8Array;
  /** Every table column, its name and checked prefix; positions below index it. */
  readonly columns: readonly { readonly name: string; readonly prefix: ColumnPrefix }[];
  /** Each root slot's flattened column positions. */
  readonly slots: readonly (readonly number[])[];
  /** Every changed binding of the root, idle ones included. */
  readonly changed: readonly { readonly retained: readonly (readonly [parent: number, column: number, narrowed: boolean])[] }[];
  /** The caller's context, a checked named record. */
  readonly context: Value;
  /** The Basis entries in table order, the strict use of each run entry, the Basis and its links. */
  readonly order: readonly Prepared[];
  readonly entry: (e: number) => { readonly column: number; readonly demand: DemandEntry };
  readonly basis: BasisItem;
  readonly links: BasisLinks;
}

const utf8 = new TextEncoder();
const PROOF_OCTETS = 167;
/** The array heads, domains, generation and profile of the two items. */
const EVALUATION_ENVELOPE = new Writer().head(4, 8).text("rhizomatic.evaluation").head(0, 2).text("preview.1").finish();
const REPLAY_ENVELOPE = new Writer().head(4, 5).text("rhizomatic.replay").head(0, 2).text("preview.1").finish();
const REPLAY_OCTETS = REPLAY_ENVELOPE.length + 2 * 34;

/** Unsigned octet order, a proper prefix first. Returns the order and the octets examined. */
function compare(a: Uint8Array, b: Uint8Array): [order: number, examined: number] {
  const n = Math.min(a.length, b.length);
  let i = 0;
  while (i < n && a[i] === b[i]) i += 1;
  if (i < n) return [a[i]! - b[i]!, i + 1];
  return [a.length - b.length, i];
}

/**
 * A stable bottom-up balanced merge sort of positions 0 … N − 1 by their byte strings. One round
 * examines at most N + B octets, B the total octets, over ceil(log2 N) rounds.
 */
function mergeOrder(keys: readonly Uint8Array[], charge: (examined: number) => void): Int32Array {
  let a = Int32Array.from({ length: keys.length }, (_, i) => i);
  let b = new Int32Array(keys.length);
  for (let width = 1; width < a.length; width *= 2) {
    for (let lo = 0; lo < a.length; lo += 2 * width) {
      const mid = Math.min(lo + width, a.length);
      const hi = Math.min(lo + 2 * width, a.length);
      let i = lo;
      let j = mid;
      let k = lo;
      while (i < mid && j < hi) {
        const [s, examined] = compare(keys[a[i]!]!, keys[a[j]!]!);
        charge(examined);
        b[k++] = s <= 0 ? a[i++]! : a[j++]!;
      }
      while (i < mid) b[k++] = a[i++]!;
      while (j < hi) b[k++] = a[j++]!;
    }
    [a, b] = [b, a];
  }
  return a;
}

/**
 * The distinct bound column positions of one binding (15 §1, docs/alg2/4-17-retain-replay.md and
 * docs/alg2/4-18-replay-question.md), in first appearance order: every root slot member, then the
 * column of every narrowing of every changed list, idle sites included. A retained parent adds no
 * name; unbound table columns add none. One mark per table column; appearance is called once per
 * member examined.
 */
export function boundColumns(
  width: number, slots: readonly (readonly number[])[],
  changed: readonly { readonly retained: readonly (readonly [parent: number, column: number, narrowed: boolean])[] }[], appearance: () => void,
): number[] {
  const bound = new Uint8Array(width);
  const used: number[] = [];
  const bind = (j: number) => {
    appearance();
    if (bound[j] === 1) return;
    bound[j] = 1;
    used.push(j);
  };
  for (const slot of slots) for (const j of slot) bind(j);
  for (const r of changed) for (const [, j, narrowed] of r.retained) if (narrowed) bind(j);
  return used;
}

/**
 * The UTF-8 name of each used column, prepared once, and their order by unsigned octets, a proper
 * prefix first: a stable balanced merge sort, then an adjacent equality check over complete names.
 * Table names are distinct, so equal neighbours are a defect (Error). prepared is called with each
 * name's octets; compared once per comparison with the octets it examined.
 */
export function orderNames(
  columns: readonly { readonly name: string }[], used: readonly number[], prepared: (octets: number) => void, compared: (examined: number) => void,
): { readonly names: readonly Uint8Array[]; readonly order: Int32Array } {
  const names = used.map((j) => {
    const name = utf8.encode(columns[j]!.name);
    prepared(name.length);
    return name;
  });
  const order = mergeOrder(names, compared);
  for (let i = 1; i < order.length; i += 1) {
    const [s, examined] = compare(names[order[i - 1]!]!, names[order[i]!]!);
    compared(examined);
    // Table names are distinct; one name, one column.
    if (s === 0) throw new Error("two bound columns share one name");
  }
  return { names, order };
}

/** Unsigned octet order of two byte strings, a proper prefix first, with the octets examined. */
export { compare as compareOctets };

/**
 * Bound, write and check the evaluation (15 §§1–2), then the Replay (15 §3), and seal the record.
 * Every sequence is counted against its ceiling before the item is sized, and the whole item is
 * sized against the remaining ceilings before its buffer exists; the default 4.16 reader then
 * checks, hashes once and seals each. A refusal of bytes this witness assembled is a defect and
 * throws Error. A crossing throws ExecutionLimit and nothing later is written or hashed.
 */
export function assembleReplay(key: unknown, parts: ReplayParts, limits: RetainLimits, meter: unknown): ReplayRecord {
  requireCallsKey(key);
  const c = countsOf(meter);
  const vm = valueOfMeter(meter as RetainWork);
  const rm = readerOfMeter(meter as RetainWork);
  c.assemblies++;

  // Revisions: one per distinct bound name, from the root slots and every changed list.
  const used = boundColumns(parts.columns.length, parts.slots, parts.changed, () => void c.columns++);
  if (used.length > limits.revisions) throw new ExecutionLimit(`an evaluation exceeds ${limits.revisions} revisions`);
  const { names, order: byName } = orderNames(parts.columns, used, (octets) => void (c.nameOctets += octets), (examined) => {
    c.nameComparisons++;
    c.nameCompared += examined;
  });
  const revisions: { readonly name: Uint8Array; readonly revision: Uint8Array }[] = [];
  for (let i = 0; i < byName.length; i += 1) {
    const revision = prefixRevision(parts.columns[used[byName[i]!]!]!.prefix);
    c.revisionOctets += revision.length;
    revisions.push({ name: names[byName[i]!]!, revision });
  }
  c.names += revisions.length;

  // Requests in table order, each with every accepted issuer of its decided coverage.
  const n = parts.order.length;
  if (n > limits.requests) throw new ExecutionLimit(`an evaluation exceeds ${limits.requests} requests`);
  const entries: { readonly entry: number; readonly demand: DemandEntry }[] = [];
  const authorities: ReturnType<typeof coverageAuthorities>[] = [];
  const issuerStart = new Int32Array(n + 1);
  let total = 0;
  for (let p = 0; p < n; p += 1) {
    const e = parts.order[p]!.entry;
    const { demand } = parts.entry(e);
    // docs/alg2/3-64-ready.md: the strict flag is true exactly when some use of the entry is strict.
    c.entries++;
    const list = coverageAuthorities(key, demand.coverage);
    if (list.length > limits.authorities) throw new ExecutionLimit(`an evaluation request exceeds ${limits.authorities} authorities`);
    if (list.length > limits.authorityAppearances - total) throw new ExecutionLimit(`an evaluation exceeds ${limits.authorityAppearances} authority appearances`);
    total += list.length;
    c.authorities += list.length;
    issuerStart[p + 1] = issuerStart[p]! + list.length;
    entries.push(Object.freeze({ entry: e, demand }));
    authorities.push(list);
  }

  // Every accepted proof occurrence in request, issuer, role and proof order, observation first.
  const issuerRequest = new Int32Array(total);
  const occurrenceStart = new Int32Array(total + 1);
  const observed = new Int32Array(total);
  const proofs: Uint8Array[] = [];
  const occurrenceIssuerList: number[] = [];
  let g = 0;
  for (let p = 0; p < n; p += 1) {
    for (const a of authorities[p]!) {
      issuerRequest[g] = p;
      occurrenceStart[g] = proofs.length;
      observed[g] = a.observationProofs.length;
      for (const proof of a.observationProofs) {
        proofs.push(proof);
        occurrenceIssuerList.push(g);
      }
      for (const proof of a.receiptProofs ?? []) {
        proofs.push(proof);
        occurrenceIssuerList.push(g);
      }
      g += 1;
    }
  }
  occurrenceStart[total] = proofs.length;
  for (const proof of proofs) if (proof.length !== PROOF_OCTETS) throw new Error("an accepted author proof has 167 octets");
  c.appearances += proofs.length;
  const byProof = mergeOrder(proofs, (examined) => {
    c.proofComparisons++;
    c.proofCompared += examined;
  });
  // Adjacent equality on all 167 octets: equal proofs share one authentication.
  const occurrenceProof = new Int32Array(proofs.length);
  const starts: number[] = [];
  const distinct: Uint8Array[] = [];
  for (let j = 0; j < byProof.length; j += 1) {
    const o = byProof[j]!;
    let same = false;
    if (j > 0) {
      const [s, examined] = compare(proofs[byProof[j - 1]!]!, proofs[o]!);
      c.proofComparisons++;
      c.proofCompared += examined;
      same = s === 0;
    }
    if (!same) {
      starts.push(j);
      distinct.push(proofs[o]!);
    }
    occurrenceProof[o] = distinct.length - 1;
  }
  if (distinct.length > limits.authentications) throw new ExecutionLimit(`an evaluation exceeds ${limits.authentications} authentications`);
  c.proofs += distinct.length;
  starts.push(byProof.length);

  // The evaluation, in order: raw octets and typed pieces.
  const segments: Segment[] = [];
  let w = new Writer();
  const flush = () => {
    const bytes = w.finish();
    if (bytes.length > 0) segments.push(bytes);
    w = new Writer();
  };
  const append = (b: Segment) => {
    flush();
    segments.push(b);
  };

  append(EVALUATION_ENVELOPE);
  w.stableBstr(parts.invocation);
  w.head(4, revisions.length);
  for (const r of revisions) {
    w.head(4, 2).head(3, r.name.length);
    append(r.name);
    w.stableBstr(r.revision);
  }
  append({ pair: parts.context, aggregate: 0 });
  w.head(4, n);
  for (let p = 0; p < n; p += 1) {
    const q = parts.order[p]!;
    w.head(4, 5).head(3, q.name.length);
    append(q.name);
    w.head(3, q.index.length);
    append(q.index);
    append({ pair: q.key, aggregate: 1 });
    w.simple(entries[p]!.demand.mode === "strict" ? 0xf5 : 0xf4);
    const list = authorities[p]!;
    w.head(4, list.length);
    for (const a of list) w.head(4, 3).stableBstr(a.issuer).stableBstr(a.observer).stableBstr(a.observation);
  }
  w.head(4, distinct.length);
  for (const proof of distinct) {
    w.head(2, proof.length);
    append(proof);
  }
  flush();

  const sized = sizeSegments(segments, {
    octets: limits.octets, levels: MAX_TYPE_LEVELS, pairNodes: MAX_NODES, aggregates: [MAX_AGGREGATE_NODES, limits.keyNodes],
  }, vm, {
    pair: (nodes) => {
      c.pairs++;
      c.pairNodes += nodes;
    },
    measured: (octets, units) => {
      c.sizedOctets += octets;
      c.fractions += units;
    },
  }, "evaluation");
  const bytes = sized.write();
  c.writtenOctets += bytes.length;
  c.items++;
  const evaluation = decodeReplayWith("evaluation", bytes, undefined, rm, limits);
  if (!evaluation.ok) throw new Error(`an assembled evaluation gave ${evaluation.reason}`);

  // The Replay: the evaluation digest, then the Basis digest.
  c.assemblies++;
  if (REPLAY_OCTETS > limits.octets) {
    c.sizedOctets += REPLAY_OCTETS;
    throw new ExecutionLimit(`a Replay exceeds ${limits.octets} octets`);
  }
  c.sizedOctets += REPLAY_OCTETS;
  const replayBytes = new Uint8Array(REPLAY_OCTETS);
  replayBytes.set(REPLAY_ENVELOPE, 0);
  let at = REPLAY_ENVELOPE.length;
  for (const digest of [replayItemDigest(evaluation.item), basisDigest(parts.basis)]) {
    if (digest.length !== 32) throw new Error("a digest has 32 octets");
    replayBytes[at] = 0x58;
    replayBytes[at + 1] = 32;
    replayBytes.set(digest, at + 2);
    at += 34;
  }
  c.writtenOctets += replayBytes.length;
  c.items++;
  const replay = decodeReplayWith("replay", replayBytes, undefined, rm, limits);
  if (!replay.ok) throw new Error(`an assembled Replay gave ${replay.reason}`);

  // The links: each occurrence to its authentication, each authentication to its occurrences.
  const proofStart = Int32Array.from(starts);
  c.links += 2 * proofs.length;
  c.records++;
  return constructRecord(Object.freeze({
    root: parts.root, basis: parts.basis, links: parts.links, evaluation: evaluation.item, replay: replay.item,
    entries: Object.freeze(entries), issuerStart, issuerRequest, occurrenceStart, observed,
    occurrenceIssuer: Int32Array.from(occurrenceIssuerList), occurrenceProof, proofStart, byProof,
  }));
}
