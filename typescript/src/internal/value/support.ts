// Support changes and their bytes: spec/alg2/10-observations.md §4 and 12-result-bytes.md §3.

import { itemEnd, Work } from "../../restricted.ts";
import { MAX_ITEM_OCTETS, MAX_NODES } from "../limits.ts";
import {
  construct, open, type P, RECORD, SET, type Ty, type Value, type ValueType,
} from "./rep.ts";
import { ValueWork } from "./work.ts";
import { compareText, order, typeEqual } from "./order.ts";
import { Build, Invalid } from "./construct.ts";
import { showType } from "./inspect.ts";
import { Cursor, Out, PortableSizer, readPayload, readType, snapshot } from "./bytes.ts";

// ---- Support changes (spec/alg2/10-observations.md §4, 12-result-bytes.md §3, docs/alg2/4-3-support.md)
//
// ./internal/support.ts frames the report, its sides and the outcome tag and owns the sealed
// report. The helpers below handle the typed part of a "changes" outcome because they
// need the private checked representation: computing the six relations from four checked
// relations, reserving room for the sides, and reading them from received bytes. A
// SupportDelta holds the checked Q, V and W types and the six sets. Only a calculation supplies a writer.
// Decoding changes for inspection grants no way to reissue that claim under new side records.

const SUPPORT_CHANGES = "changes";
const VERDICT_NAMES: readonly string[] = Object.freeze(["question", "verdict"]);
const SUPPORT_NAMES: readonly string[] = Object.freeze(["question", "verdict", "witness"]);

interface DeltaState {
  readonly q: Ty;
  readonly v: Ty;
  readonly w: Ty;
  /** Set(Record{question Q, verdict V}) and Set(Record{question Q, verdict V, witness W}). */
  readonly verdictTy: Ty;
  readonly supportTy: Ty;
  /** addedVerdicts, removedVerdicts, addedSupport, removedSupport, unmatchedBefore, unmatchedAfter. */
  readonly sets: readonly Value[];
}

const sealedDelta = Symbol("support delta");
let constructDelta: (state: DeltaState) => SupportDelta;
let openDelta: (x: unknown) => DeltaState | null;

/** The checked Q, V and W and the six relations of one changes outcome. Immutable. */
export class SupportDelta {
  readonly #state: DeltaState;
  private constructor(token: typeof sealedDelta, state: DeltaState) {
    if (token !== sealedDelta) throw new TypeError("only a support calculation or a received report produces a SupportDelta");
    this.#state = state;
    Object.freeze(this);
  }
  static {
    constructDelta = (state) => new SupportDelta(sealedDelta, state);
    openDelta = (x) => (typeof x === "object" && x !== null && #state in x ? (x as SupportDelta).#state : null);
  }
}

function deltaOf(x: unknown): DeltaState {
  const s = openDelta(x);
  if (s === null) throw new TypeError("expected a SupportDelta");
  return s;
}

/** Set i of the six, in wire order: a checked relation, immutable. Bad positions throw RangeError. */
export function supportDeltaSet(delta: SupportDelta, i: number): Value {
  const s = deltaOf(delta);
  if (typeof i !== "number" || !Number.isInteger(i) || i < 0 || i > 5) throw new RangeError("a change set position is 0 to 5");
  return s.sets[i]!;
}

/** Fresh copies of the question, verdict and witness types. */
export function supportDeltaTypes(delta: SupportDelta): { readonly question: ValueType; readonly verdict: ValueType; readonly witness: ValueType } {
  const s = deltaOf(delta);
  return { question: showType(s.q), verdict: showType(s.v), witness: showType(s.w) };
}

/** Set(Record) with exactly these field names, in order: the field types, or null. */
function relationOf(m: ValueWork, ty: Ty, names: readonly string[]): readonly Ty[] | null {
  if (ty.k !== SET) return null;
  const of = (ty as { of: Ty }).of;
  if (of.k !== RECORD) return null;
  const r = of as Extract<Ty, { k: typeof RECORD }>;
  if (r.names.length !== names.length) return null;
  for (let i = 0; i < names.length; i += 1) if (compareText(m, r.names[i]!, names[i]!) !== 0) return null;
  return r.types;
}

function supportRelation(q: Ty, v: Ty, w?: Ty): Ty {
  const names = w === undefined ? VERDICT_NAMES : SUPPORT_NAMES;
  const types = Object.freeze(w === undefined ? [q, v] : [q, v, w]);
  return Object.freeze({ k: SET, of: Object.freeze({ k: RECORD, names, types }) });
}

/** The work of one calculation, beside the typed work on the meter. */
export interface SupportComputed {
  /** Allocate the measured report and fill its outcome. The caller fills the reserved prefix. */
  readonly write: (prefixOctets: number, maxOctets: number) => Uint8Array;
  readonly delta: SupportDelta;
  /** Supplied rows read, each once: both verdict relations and both support relations. */
  readonly rows: number;
  /** Comparisons of a (question, verdict) pair: splitting each side's support, then merging the verdicts. */
  readonly pairComparisons: number;
  /** Comparisons of two witnesses inside one continuing pair. */
  readonly witnessComparisons: number;
}

/**
 * The six relations of 10 §4 from the before and after verdict and support relations, or null
 * when the schemas fail: each verdict relation exactly Set(Record{question Q, verdict V}), each
 * support relation exactly Set(Record{question Q, verdict V, witness W}), Q and V equal within each
 * side and Q, V and W equal across sides, empty relations included. The schemas are compared once,
 * before any row. Then two ordered passes, each linear in the rows: each side's support is split
 * against its own verdicts into retained groups and unmatched triples, and the two verdict sets are
 * merged by the full pair, walking the two retained witness groups together only for a continuing
 * pair. Every row keeps its checked payload and the output sets come out in strict typed order.
 * A forged Value or meter throws TypeError.
 */
export function computeSupportDelta(beforeVerdicts: Value, beforeSupport: Value, afterVerdicts: Value, afterSupport: Value, meter: ValueWork): SupportComputed | null {
  if (!Work.isWork(ValueWork.budget(meter))) throw new TypeError("the meter must be a ValueWork");
  const m = meter;
  const bv = open(beforeVerdicts);
  const bs = open(beforeSupport);
  const av = open(afterVerdicts);
  const as = open(afterSupport);
  const bvT = relationOf(m, bv.type, VERDICT_NAMES);
  const bsT = relationOf(m, bs.type, SUPPORT_NAMES);
  const avT = relationOf(m, av.type, VERDICT_NAMES);
  const asT = relationOf(m, as.type, SUPPORT_NAMES);
  if (bvT === null || bsT === null || avT === null || asT === null) return null;
  const [q, v] = bvT as [Ty, Ty];
  const w = bsT[2]!;
  if (!typeEqual(m, q, bsT[0]!) || !typeEqual(m, v, bsT[1]!)) return null;
  if (!typeEqual(m, avT[0]!, asT[0]!) || !typeEqual(m, avT[1]!, asT[1]!)) return null;
  if (!typeEqual(m, q, avT[0]!) || !typeEqual(m, v, avT[1]!) || !typeEqual(m, w, asT[2]!)) return null;

  const A = bv.payload as readonly (readonly P[])[];
  const S = bs.payload as readonly (readonly P[])[];
  const B = av.payload as readonly (readonly P[])[];
  const T = as.payload as readonly (readonly P[])[];
  let pairs = 0;
  let witnesses = 0;
  const pair = (x: readonly P[], y: readonly P[]): number => {
    pairs++;
    ValueWork.comparison(m);
    return order(m, q, x[0]!, y[0]!) || order(m, v, x[1]!, y[1]!);
  };
  // Pass 1, per side: the retained triples grouped by their verdict's position, and the rest.
  const split = (verdicts: readonly (readonly P[])[], support: readonly (readonly P[])[]) => {
    const counts = new Array<number>(verdicts.length).fill(0);
    const retained: (readonly P[])[] = [];
    const unmatched: (readonly P[])[] = [];
    let i = 0;
    for (const t of support) {
      let c = 1;
      while (i < verdicts.length) {
        c = pair(verdicts[i]!, t);
        if (c < 0) i += 1;
        else break;
      }
      if (i < verdicts.length && c === 0) {
        retained.push(t);
        counts[i]! += 1;
      } else {
        unmatched.push(t);
      }
    }
    return { counts, retained, unmatched };
  };
  const before = split(A, S);
  const after = split(B, T);
  // Pass 2: the verdict merge, and for each continuing pair its two witness groups together.
  const addedVerdicts: (readonly P[])[] = [];
  const removedVerdicts: (readonly P[])[] = [];
  const addedSupport: (readonly P[])[] = [];
  const removedSupport: (readonly P[])[] = [];
  let i = 0;
  let j = 0;
  let s = 0;
  let t = 0;
  while (i < A.length || j < B.length) {
    const c = i === A.length ? 1 : j === B.length ? -1 : pair(A[i]!, B[j]!);
    if (c < 0) {
      removedVerdicts.push(A[i]!);
      s += before.counts[i]!;
      i += 1;
    } else if (c > 0) {
      addedVerdicts.push(B[j]!);
      t += after.counts[j]!;
      j += 1;
    } else {
      const sEnd = s + before.counts[i]!;
      const tEnd = t + after.counts[j]!;
      while (s < sEnd || t < tEnd) {
        let d: number;
        if (s === sEnd) d = 1;
        else if (t === tEnd) d = -1;
        else {
          witnesses++;
          ValueWork.comparison(m);
          d = order(m, w, before.retained[s]![2]!, after.retained[t]![2]!);
        }
        if (d < 0) removedSupport.push(before.retained[s++]!);
        else if (d > 0) addedSupport.push(after.retained[t++]!);
        else {
          s += 1;
          t += 1;
        }
      }
      i += 1;
      j += 1;
    }
  }
  const verdictTy = bv.type;
  const supportTy = bs.type;
  const set = (ty: Ty, rows: (readonly P[])[]) => construct(ty, Object.freeze(rows));
  const delta = constructDelta(Object.freeze({
    q, v, w, verdictTy, supportTy,
    sets: Object.freeze([
      set(verdictTy, addedVerdicts), set(verdictTy, removedVerdicts),
      set(supportTy, addedSupport), set(supportTy, removedSupport),
      set(supportTy, before.unmatched), set(supportTy, after.unmatched),
    ]),
  }));
  const write = (prefixOctets: number, maxOctets: number) => writeSupportChanges(prefixOctets, delta, maxOctets, m);
  return Object.freeze({ delta, write, rows: A.length + S.length + B.length + T.length, pairComparisons: pairs, witnessComparisons: witnesses });
}

/**
 * Reserve space for the measured prefix, then write the changes computed above.
 * The caller must fill exactly that prefix with the envelope and both sides.
 * No output storage is allocated until the whole item fits.
 */
function writeSupportChanges(prefixOctets: number, delta: SupportDelta, maxOctets: number, meter: ValueWork): Uint8Array {
  const d = deltaOf(delta);
  if (!Number.isSafeInteger(prefixOctets) || prefixOctets < 0) throw new TypeError("invalid report prefix size");
  if (!Number.isSafeInteger(maxOctets) || maxOctets < 0 || maxOctets > MAX_ITEM_OCTETS) throw new TypeError("invalid report size limit");
  const sizer = new PortableSizer(prefixOctets, maxOctets, "a support report", meter);
  sizer.add(1);
  sizer.text(SUPPORT_CHANGES);
  sizer.type(d.q);
  sizer.type(d.v);
  sizer.type(d.w);
  d.sets.forEach((x, i) => sizer.payload(i < 2 ? d.verdictTy : d.supportTy, open(x).payload));
  const out = new Out(meter, new Uint8Array(sizer.total));
  out.at = prefixOctets;
  out.head(4, 10);
  out.text(SUPPORT_CHANGES);
  out.type(d.q);
  out.type(d.v);
  out.type(d.w);
  d.sets.forEach((x, i) => out.payload(i < 2 ? d.verdictTy : d.supportTy, open(x).payload));
  if (out.at !== out.bytes.length) throw new Error("a support report's size disagrees with its encoding");
  return out.bytes;
}

/**
 * Reads one changes outcome item at offset `at` of `bytes`: ["changes", Q, V, W, six Set payloads].
 * Returns null on any violation (framing of the item at `at`, arity, tag, a type item, a payload
 * outside its type, a repeated or descending row at any depth). Each implied relation has its own
 * construction allowance: the Set and the named row record count one type node each and one payload
 * node per appearance, Q, V and W start at level three, and every shared subtree counts per
 * appearance. Q, V and W are read once, under one allowance bounding the support relation's type.
 * A crossing throws ExecutionLimit. The fraction budget is the meter's Work, shared across the six
 * sets and with any other use of that Work. Nothing is sorted or repaired. Callable on its own: it
 * frames the outcome item again and charges that scan.
 */
export function readSupportChanges(bytes: Uint8Array, at: number, meter: ValueWork): { readonly delta: SupportDelta; readonly end: number } | null {
  if (!Work.isWork(ValueWork.budget(meter))) throw new TypeError("the meter must be a ValueWork");
  if (!Number.isSafeInteger(at) || at < 0) throw new TypeError("invalid offset");
  const input = snapshot(meter, bytes);
  const end = itemEnd(input, at, ValueWork.budget(meter));
  if (end === null) return null;
  const c = new Cursor(input);
  c.at = at;
  try {
    if (c.array() !== 10) throw new Invalid();
    const tag = c.text();
    if (tag === null) throw new Invalid();
    ValueWork.octets(meter, c.textOctets);
    if (tag !== SUPPORT_CHANGES) throw new Invalid();
    const types = new Build(meter);
    types.remaining = MAX_NODES - 2;
    let left = types.remaining;
    const nodes = () => {
      const n = left - types.remaining;
      left = types.remaining;
      return n;
    };
    const q = readType(types, c, 3);
    const nq = nodes();
    const v = readType(types, c, 3);
    const nv = nodes();
    const w = readType(types, c, 3);
    const nw = nodes();
    const verdictTy = supportRelation(q, v);
    const supportTy = supportRelation(q, v, w);
    const sets: Value[] = [];
    for (let i = 0; i < 6; i += 1) {
      const ty = i < 2 ? verdictTy : supportTy;
      const b = new Build(meter);
      b.remaining = MAX_NODES - 2 - nq - nv - (i < 2 ? 0 : nw);
      sets.push(construct(ty, readPayload(b, c, ty)));
    }
    if (c.at !== end) throw new Error("a framed changes outcome was not fully consumed");
    return Object.freeze({ delta: constructDelta(Object.freeze({ q, v, w, verdictTy, supportTy, sets: Object.freeze(sets) })), end });
  } catch (error) {
    if (error instanceof Invalid) return null;
    throw error;
  }
}
