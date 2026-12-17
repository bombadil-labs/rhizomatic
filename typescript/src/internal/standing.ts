// The traversal and judgment of the standing step (docs/alg2/3-28-standing.md, spec/alg2/08-discovery.md
// §§3, 5 and 6). ../standing.ts wraps runStanding in the public run with the fixed LIMITS. Tests
// can pass smaller private limits to exercise the same checks.
import { isUint8Array } from "node:util/types";
import { ExecutionLimit } from "../restricted.ts";
import {
  inspectValue, makeValue, MAX_NODES, seedRefs, type Value, type ValueInput, type ValueType, ValueWork,
} from "../value.ts";
import { StandingWork } from "./standing-work.ts";

/** Inclusive limits of one call. A private execution policy of this witness, not a wire rule. */
export interface StandingLimits {
  /** Supplied pairs over all groups of one call, ignores included. */
  readonly pairs: number;
  /** Expanded nodes of each output Value, its type included. */
  readonly nodes: number;
}

export const LIMITS: StandingLimits = Object.freeze({ pairs: 65_536, nodes: MAX_NODES });

/** A decided pair as the lookup supplies it. A null disposition is a missing required input. */
export interface DecidedPair {
  readonly source: Uint8Array;
  readonly disposition: "ignore" | "dispute" | "suppress" | null;
}

/** The caller's index of grouped, decided pairs by target. null is a missing group. */
export type GroupLookup = (target: Uint8Array) => readonly DecidedPair[] | null;

/** Everything a passed run retains beside its inputs. */
export interface Judged {
  readonly survivors: Value;
  readonly causes: Value;
  readonly decisions: Value;
  readonly causeOrder: Uint32Array;
  readonly decisionOrder: Uint32Array;
  readonly candidates: Value;
  readonly refs: readonly Uint8Array[];
  readonly standing: Uint8Array;
  readonly pairTarget: Uint32Array;
  readonly pairSource: readonly Uint8Array[];
  readonly pairDisposition: Uint8Array;
  readonly pairEffective: Uint8Array;
  readonly effStarts: Uint32Array;
  readonly split: Uint32Array;
  readonly effective: Uint32Array;
  /** The vertex of each pair's source, −1 if never reached. */
  readonly pairSourceVertex: Int32Array;
}

export type RunStandingResult =
  | { readonly ok: true; readonly judged: Judged }
  | { readonly ok: false; readonly reason: "incomplete" | "cycle" };

const DISPOSITIONS = Object.freeze(["dispute", "ignore", "suppress"] as const);
const IGNORE = 1;
const SUPPRESS = 2;

/** A fixed-width key: one UTF-16 unit per octet, so equal Refs give equal strings. */
function keyOf(ref: Uint8Array): string {
  return String.fromCharCode(...ref);
}

/** A private copy of a caller's 32-octet view, by its actual extent, taken once. */
function copyRef(x: unknown): Uint8Array {
  if (!isUint8Array(x)) throw new TypeError("a source must be a Uint8Array");
  const length = Reflect.get(Uint8Array.prototype, "length", x);
  if (length !== 32) throw new TypeError("a source Ref is 32 octets");
  const buffer = Reflect.get(Uint8Array.prototype, "buffer", x);
  const offset = Reflect.get(Uint8Array.prototype, "byteOffset", x);
  return new Uint8Array(new Uint8Array(buffer, offset, 32));
}

/**
 * Judges D against the decided groups returned by lookup (see ../standing.ts). Checks the meter,
 * D's handle and exact schema and the callable before any lookup. Returns incomplete at the first
 * known missing group or decision, then cycle for an admitted cycle anywhere reached, then checks
 * the output sizes and builds them.
 */
export function runStanding(candidates: Value, lookup: GroupLookup, meter: StandingWork, limits: StandingLimits): RunStandingResult {
  StandingWork.check(meter);
  const vw = StandingWork.valueMeter(meter);
  const seeds = seedRefs(candidates, vw); // the handle, then the exact schema Set({ref Ref})
  if (typeof lookup !== "function") throw new TypeError("the lookup must be a function");
  const { pairs, nodes } = limits;
  if (!Number.isSafeInteger(pairs) || pairs < 0 || pairs > LIMITS.pairs ||
      !Number.isSafeInteger(nodes) || nodes < 0 || nodes > LIMITS.nodes) {
    throw new TypeError("private limits can only be lowered");
  }
  StandingWork.call(meter);

  // Reached vertices in visit order; D first, in Set order.
  const refs: Uint8Array[] = [];
  const index = new Map<string, number>();
  for (const ref of seeds) {
    index.set(keyOf(ref), refs.length);
    refs.push(ref);
  }
  StandingWork.candidate(meter, seeds.length);

  const pairTarget: number[] = [];
  const pairSource: Uint8Array[] = [];
  const pairKey: string[] = [];
  const pairCode: number[] = [];
  const seenAt = new Map<string, number>(); // source key → last target vertex holding it
  let remaining = pairs;

  for (let t = 0; t < refs.length; t += 1) {
    StandingWork.lookup(meter);
    const reply: unknown = Reflect.apply(lookup, undefined, [new Uint8Array(refs[t]!)]);
    if (reply === null) {
      StandingWork.refuse(meter);
      return { ok: false, reason: "incomplete" };
    }
    if (!Array.isArray(reply)) throw new TypeError("a group must be an array or null");
    const count: unknown = reply.length;
    if (typeof count !== "number" || !Number.isInteger(count) || count < 0 || count > 0xffff_ffff) {
      throw new TypeError("invalid array length");
    }
    if (count > remaining) throw new ExecutionLimit(`a call supplies more than ${pairs} pairs`);
    remaining -= count;
    StandingWork.pairs(meter, count);
    for (let i = 0; i < count; i += 1) {
      if (!Object.hasOwn(reply, i)) throw new TypeError("a group entry is missing");
      const entry: unknown = reply[i];
      if (typeof entry !== "object" || entry === null || Array.isArray(entry)) throw new TypeError("a group entry must be a record");
      const source = copyRef((entry as { source: unknown }).source);
      const disposition: unknown = (entry as { disposition: unknown }).disposition;
      if (disposition === null) {
        StandingWork.refuse(meter);
        return { ok: false, reason: "incomplete" };
      }
      const code = DISPOSITIONS.findIndex((d) => d === disposition);
      if (code < 0) throw new TypeError("a disposition is ignore, dispute or suppress");
      const key = keyOf(source);
      if (seenAt.get(key) === t) throw new TypeError("a source occurs at most once in a group");
      seenAt.set(key, t);
      pairTarget.push(t);
      pairSource.push(source);
      pairKey.push(key);
      pairCode.push(code);
      if (code === IGNORE) continue;
      StandingWork.admit(meter);
      if (!index.has(key)) {
        index.set(key, refs.length);
        refs.push(source);
        StandingWork.reach(meter);
      }
    }
  }

  // Judgment on complete input: adjacency of admitted edges, then sources before targets.
  const v = refs.length;
  const p = pairTarget.length;
  const pairSourceVertex = new Int32Array(p);
  const inStart = new Uint32Array(v + 1);
  const outStart = new Uint32Array(v + 1);
  for (let x = 0; x < p; x += 1) {
    const s = index.get(pairKey[x]!);
    pairSourceVertex[x] = s === undefined ? -1 : s;
    if (pairCode[x] === IGNORE) continue;
    inStart[pairTarget[x]! + 1]! += 1;
    outStart[s! + 1]! += 1;
  }
  for (let x = 0; x < v; x += 1) {
    inStart[x + 1]! += inStart[x]!;
    outStart[x + 1]! += outStart[x]!;
  }
  const admitted = inStart[v]!;
  const inList = new Uint32Array(admitted);
  const outList = new Uint32Array(admitted);
  const inFill = inStart.slice(0, v);
  const outFill = outStart.slice(0, v);
  for (let x = 0; x < p; x += 1) {
    if (pairCode[x] === IGNORE) continue;
    inList[inFill[pairTarget[x]!]!++] = x;
    outList[outFill[pairSourceVertex[x]!]!++] = x;
  }
  const pending = new Uint32Array(v);
  const ready: number[] = [];
  for (let x = 0; x < v; x += 1) {
    pending[x] = inStart[x + 1]! - inStart[x]!;
    if (pending[x] === 0) ready.push(x);
  }
  const standing = new Uint8Array(v);
  let judged = 0;
  while (ready.length > 0) {
    const x = ready.pop()!;
    StandingWork.judge(meter);
    judged += 1;
    let stands = 1;
    for (let w = inStart[x]!; w < inStart[x + 1]!; w += 1) {
      StandingWork.edgeVisit(meter);
      const y = inList[w]!;
      if (pairCode[y] === SUPPRESS && standing[pairSourceVertex[y]!] === 1) stands = 0;
    }
    standing[x] = stands;
    for (let w = outStart[x]!; w < outStart[x + 1]!; w += 1) {
      StandingWork.edgeVisit(meter);
      const target = pairTarget[outList[w]!]!;
      pending[target]! -= 1;
      if (pending[target] === 0) ready.push(target);
    }
  }
  if (judged < v) {
    StandingWork.refuse(meter);
    return { ok: false, reason: "cycle" };
  }

  // Effective pairs, grouped by target: suppressors first, then disputes.
  const pairEffective = new Uint8Array(p);
  const effStarts = new Uint32Array(v + 1);
  const split = new Uint32Array(v);
  for (let x = 0; x < p; x += 1) {
    if (pairCode[x] === IGNORE || standing[pairSourceVertex[x]!] !== 1) continue;
    pairEffective[x] = 1;
    effStarts[pairTarget[x]! + 1]! += 1;
    if (pairCode[x] === SUPPRESS) split[pairTarget[x]!]! += 1;
  }
  for (let x = 0; x < v; x += 1) effStarts[x + 1]! += effStarts[x]!;
  const e = effStarts[v]!;
  StandingWork.effective(meter, e);

  // All three sizes are known before building any result. Each group has at most
  // one decision per source, so canonicalization cannot collapse a row or a cause.
  let survivorsCount = 0;
  for (let x = 0; x < seeds.length; x++) survivorsCount += standing[x]!;
  const sizes = [4 + 2 * survivorsCount, 8 + 4 * v + e, 7 + 5 * p] as const;
  if (sizes.some((n) => n > nodes)) throw new ExecutionLimit(`a standing output exceeds ${nodes} expanded nodes`);

  // Use the ordinary checked constructor for every result. Its payloads never
  // alias the graph arrays that the internal runner returns for linking.
  const before = ValueWork.comparisonCount(vw);
  const survivors = relation(vw, [["ref", REF]],
    seeds.filter((_, x) => standing[x] === 1).map((r) => [["ref", ref(r)]]));
  const disputes: ValueInput[][] = Array.from({ length: v }, () => []);
  const suppressors: ValueInput[][] = Array.from({ length: v }, () => []);
  const byPair = new Map<string, number>();
  const decisionRows: ValueInput[] = [];
  for (let x = 0; x < p; x++) {
    const t = pairTarget[x]!;
    const source = ref(pairSource[x]!);
    const active = pairEffective[x] === 1;
    const code = pairCode[x]!;
    if (active) (code === SUPPRESS ? suppressors : disputes)[t]!.push(source);
    byPair.set(pairKey[x]! + keyOf(refs[t]!), x);
    decisionRows.push([
      ["disposition", { kind: "text", value: DISPOSITIONS[code]! }],
      ["effective", { kind: "bool", value: active }],
      ["source", source], ["target", ref(refs[t]!)],
    ]);
  }
  const causes = relation(vw, [["disputes", REF_SET], ["suppressors", REF_SET], ["target", REF]],
    refs.map((r, x) => [["disputes", disputes[x]!], ["suppressors", suppressors[x]!], ["target", ref(r)]]));
  const decisions = relation(vw, [
    ["disposition", { kind: "text" }], ["effective", { kind: "bool" }], ["source", REF], ["target", REF],
  ], decisionRows);
  StandingWork.sortComparisons(meter, ValueWork.comparisonCount(vw) - before);
  StandingWork.nodes(meter, ...sizes);

  // Recover the actual Set order once. For a fixed target, disposition and
  // effective flag, decisions are already in the element order of the cause set.
  const causeOrder = rowOrder(causes, v, (r) => index.get(refKey(r, 2)));
  const decisionOrder = rowOrder(decisions, p, (r) => byPair.get(refKey(r, 2) + refKey(r, 3)));
  const effective = new Uint32Array(e);
  const supFill = effStarts.slice(0, v);
  const disFill = new Uint32Array(v);
  for (let x = 0; x < v; x++) disFill[x] = effStarts[x]! + split[x]!;
  for (const x of decisionOrder) {
    if (pairEffective[x] !== 1) continue;
    const t = pairTarget[x]!;
    const fill = pairCode[x] === SUPPRESS ? supFill : disFill;
    effective[fill[t]!++] = x;
  }
  return { ok: true, judged: {
    candidates, refs, standing, pairTarget: Uint32Array.from(pairTarget), pairSource,
    pairDisposition: Uint8Array.from(pairCode), pairEffective, effStarts, split, effective,
    survivors, causes, decisions, causeOrder, decisionOrder, pairSourceVertex,
  } };
}

const REF = { kind: "ref" } as const;
const REF_SET = { kind: "set", of: REF } as const;
const ref = (address: Uint8Array) => ({ kind: "ref", address } as const);

function relation(meter: ValueWork, fields: [string, ValueType][], rows: ValueInput[]): Value {
  const result = makeValue({ kind: "set", of: { kind: "record", fields } }, rows, meter);
  if (!result.ok) throw new Error("invalid standing relation");
  return result.value;
}

type Row = readonly (readonly [string, ValueInput])[];

function refKey(row: Row, field: number): string {
  return keyOf((row[field]![1] as { address: Uint8Array }).address);
}

function rowOrder(value: Value, count: number, find: (row: Row) => number | undefined): Uint32Array {
  const rows = inspectValue(value).value as readonly Row[];
  if (rows.length !== count) throw new Error("standing rows unexpectedly coalesced");
  return Uint32Array.from(rows, (row) => {
    const at = find(row);
    if (at === undefined) throw new Error("standing row missing from the graph");
    return at;
  });
}

export { DISPOSITIONS, StandingWork };
