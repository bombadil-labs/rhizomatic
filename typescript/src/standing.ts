// Which corrections still act? The standing step of spec/alg2/08-discovery.md §§3, 5 and 6 over an
// already decided graph, under the local policy of docs/alg2/3-28-standing.md.
//
// standing takes a checked D of type Set({ref Ref}), a synchronous lookup by target Ref and an
// optional StandingWork. The caller has already explored the actual answers, grouped every
// occurrence of each ordered pair, settled identity and coverage and decided each pair. The lookup
// is a local index of those decisions. It establishes neither authority nor completeness and no
// host function is a rule of the language. No store, hash or proof is consulted here.
//
// The meter, D's handle and exact schema and the callable are checked before any lookup, even on
// an empty D. Starting with D in Set order, each reached Ref is looked up exactly once, leaves
// included, with one argument, a fresh 32-octet copy, and no receiver. A reply is an array of
// {source, disposition} records, empty when nothing corrects the target, or null for a missing
// group. Its length is read once and charged against the call's 65,536-pair ceiling before any
// entry; then each own entry once in order, its source once and copied by its actual extent
// before its disposition is read once. A disposition is exactly the Text ignore, dispute or
// suppress, or null for a missing decision. dispute and suppress admit the edge and reach the
// source, even an already reached one; ignore is recorded and never followed. The first missing
// group or decision returns incomplete at once: an omission anywhere reached outranks a cycle.
// No other group is ever read.
//
// On complete input every reached vertex is judged once, admitted sources before their targets.
// An admitted cycle anywhere reached, a self-loop or disputes alone included, gives cycle. A
// target stands iff no standing source suppresses it; an admitted pair is effective iff its
// source stands; an ignore is never effective. Then the three output sizes are checked against
// 65,536 expanded nodes each, 4 + 2S, 8 + 4V + E and 7 + 5P, before any is built.
//
// A passed run is opaque. It exposes D, survivors Set({ref Ref}) of the standing members of D,
// causes Set({disputes Set(Ref), suppressors Set(Ref), target Ref}) with a row for every reached
// target, and decisions Set({disposition Text, effective Bool, source Ref, target Ref}) with a row
// for every pair, ignores included. By causes row: the target, its standing, the decisions row of
// each element of each cause set in element order, and every decisions row at that target in
// ascending order. By decisions row: the four fields and the causes row of its source, or null if
// the source was never reached. Each access is direct: no relation is scanned.
//
// Misuse throws TypeError: a forged D, meter or wrong schema, a non-callable lookup, an undefined
// or non-array reply, a hole or inherited entry, a non-record entry, a source that is not a
// 32-octet Uint8Array, an unknown disposition, and a duplicate source in one group even with equal
// decisions. A bad inspection position throws RangeError. A local limit throws ExecutionLimit with
// no result. Host exceptions propagate unchanged. Every limit is local to one call.
//
// Work. Before the ordered outputs, work and space are linear in reached Refs and supplied pairs
// with expected constant-time Map lookups on 32-unit string keys. The meter counts calls,
// candidates, lookups, pairs, admitted edges, reached Refs, vertices judged, edge visits during
// judgment (at most two per admitted edge), effective pairs, refusals, sort comparisons, the
// output nodes and the retained links. The sorts take O(N log(N + 1)) element comparisons for N
// vertices plus pairs, also charged on the ValueWork with their components. Linking is one indexed
// pass over the ordered rows. Copies outside the counters: one 32-octet copy per D element, per
// lookup argument (temporary) and per supplied source; one 32-unit key per reached Ref and per pair
// (temporary), and the index arrays of the sorts and adjacency lists (temporary, linear).

import { isValue, type Value } from "./value.ts";
import { DISPOSITIONS, LIMITS, runStanding, StandingWork, type GroupLookup, type Judged } from "./internal/standing.ts";

export { StandingWork } from "./internal/standing-work.ts";
export type { DecidedPair, GroupLookup } from "./internal/standing.ts";

export type Disposition = "ignore" | "dispute" | "suppress";

interface State {
  readonly candidates: Value;
  readonly survivors: Value;
  readonly causes: Value;
  readonly decisions: Value;
  /** By vertex. */
  readonly refs: readonly Uint8Array[];
  readonly standing: Uint8Array;
  readonly effStarts: Uint32Array;
  readonly split: Uint32Array;
  /** The decisions row of each effective pair, in the layout of effStarts and split. */
  readonly links: Uint32Array;
  /** The vertex of each causes row. */
  readonly causeOrder: Uint32Array;
  /** Causes row r lists decisions rows decList[decStarts[r]..decStarts[r + 1]]. */
  readonly decStarts: Uint32Array;
  readonly decList: Uint32Array;
  /** By decisions row. */
  readonly decTargetRow: Uint32Array;
  readonly decSource: readonly Uint8Array[];
  readonly decDisposition: Uint8Array;
  readonly decEffective: Uint8Array;
  /** The causes row of the source, −1 if never reached. */
  readonly decSourceRow: Int32Array;
}

/** The inputs and three relations of a passed run. Values are immutable handles. */
export interface StandingFields {
  readonly candidates: Value;
  readonly survivors: Value;
  readonly causes: Value;
  readonly decisions: Value;
  /** Causes rows: every reached target. */
  readonly targets: number;
  /** Decisions rows: every pair. */
  readonly pairs: number;
  /** Cause elements: every effective pair. */
  readonly effective: number;
}

/** One causes row: fresh copies. */
export interface StandingTargetFields {
  readonly target: Uint8Array;
  readonly standing: boolean;
  /** The decisions row of each suppressors element, in element order. */
  readonly suppressors: number[];
  /** The decisions row of each disputes element, in element order. */
  readonly disputes: number[];
  /** Every decisions row at this target, ascending, ignored and ineffective ones included. */
  readonly decisions: number[];
}

/** One decisions row: fresh copies. */
export interface StandingDecisionFields {
  readonly target: Uint8Array;
  readonly source: Uint8Array;
  readonly disposition: Disposition;
  readonly effective: boolean;
  /** The causes row of the source, or null if the source was never reached. */
  readonly sourceRow: number | null;
}

export type StandingResult =
  | { readonly ok: true; readonly run: Standing }
  | { readonly ok: false; readonly reason: "incomplete" | "cycle" };

const sealed = Symbol("standing");
let construct: (state: State) => Standing;
let open: (run: unknown) => State;

/** One passed standing step with its inputs, three relations and links. */
export class Standing {
  readonly #state: State;
  private constructor(token: typeof sealed, state: State) {
    if (token !== sealed) throw new TypeError("only standing produces a Standing");
    this.#state = state;
    Object.freeze(this);
  }
  static {
    construct = (state) => new Standing(sealed, state);
    open = (run) => {
      if (typeof run !== "object" || run === null || !(#state in run)) throw new TypeError("expected a Standing from standing");
      return (run as Standing).#state;
    };
  }
}

export function isStanding(x: unknown): x is Standing {
  try {
    open(x);
    return true;
  } catch {
    return false;
  }
}

/** Judges D against the decided groups of lookup (see the module comment). */
export function standing(candidates: Value, lookup: GroupLookup, meter: StandingWork = new StandingWork()): StandingResult {
  if (!isValue(candidates)) throw new TypeError("D must be a checked Value");
  const result = runStanding(candidates, lookup, meter, LIMITS);
  if (!result.ok) return result;
  return { ok: true, run: construct(link(result.judged, meter)) };
}

/** One indexed pass over the ordered rows. */
function link(j: Judged, meter: StandingWork): State {
  const v = j.refs.length;
  const p = j.pairTarget.length;
  const e = j.effective.length;
  const rowOfVertex = new Uint32Array(v);
  for (let r = 0; r < v; r += 1) rowOfVertex[j.causeOrder[r]!] = r;
  const rowOfPair = new Uint32Array(p);
  for (let k = 0; k < p; k += 1) rowOfPair[j.decisionOrder[k]!] = k;

  const links = new Uint32Array(e);
  for (let w = 0; w < e; w += 1) links[w] = rowOfPair[j.effective[w]!]!;

  const decStarts = new Uint32Array(v + 1);
  const decTargetRow = new Uint32Array(p);
  const decSource: Uint8Array[] = new Array(p);
  const decDisposition = new Uint8Array(p);
  const decEffective = new Uint8Array(p);
  const decSourceRow = new Int32Array(p);
  for (let k = 0; k < p; k += 1) {
    const pair = j.decisionOrder[k]!;
    const r = rowOfVertex[j.pairTarget[pair]!]!;
    decTargetRow[k] = r;
    decStarts[r + 1]! += 1;
    decSource[k] = j.pairSource[pair]!;
    decDisposition[k] = j.pairDisposition[pair]!;
    decEffective[k] = j.pairEffective[pair]!;
    const s = j.pairSourceVertex[pair]!;
    decSourceRow[k] = s < 0 ? -1 : rowOfVertex[s]!;
  }
  for (let r = 0; r < v; r += 1) decStarts[r + 1]! += decStarts[r]!;
  const decList = new Uint32Array(p);
  const fill = decStarts.slice(0, v);
  for (let k = 0; k < p; k += 1) decList[fill[decTargetRow[k]!]!++] = k;

  // By vertex: refs, standing, split, causeOrder; two bounds arrays; links; six arrays by pair.
  StandingWork.links(meter, e, p, p, 4 * v + 2 * (v + 1) + e + 6 * p);
  return Object.freeze({
    candidates: j.candidates, survivors: j.survivors, causes: j.causes, decisions: j.decisions,
    refs: Object.freeze(j.refs.slice()), standing: j.standing, effStarts: j.effStarts, split: j.split, links,
    causeOrder: j.causeOrder, decStarts, decList, decTargetRow, decSource: Object.freeze(decSource), decDisposition,
    decEffective, decSourceRow,
  });
}

/** The inputs and three relations. */
export function inspectStanding(run: Standing): StandingFields {
  const s = open(run);
  return {
    candidates: s.candidates,
    survivors: s.survivors,
    causes: s.causes,
    decisions: s.decisions,
    targets: s.causeOrder.length,
    pairs: s.decSource.length,
    effective: s.links.length,
  };
}

function position(x: unknown, length: number, what: string): number {
  if (typeof x !== "number" || !Number.isInteger(x) || x < 0 || x >= length) {
    throw new RangeError(`${what} must be an integer within the run`);
  }
  return x;
}

/** One causes row by zero-based position. Copying is proportional to its lists. */
export function standingTarget(run: Standing, row: number): StandingTargetFields {
  const s = open(run);
  const r = position(row, s.causeOrder.length, "a causes row");
  const x = s.causeOrder[r]!;
  const lo = s.effStarts[x]!;
  const mid = lo + s.split[x]!;
  const hi = s.effStarts[x + 1]!;
  return {
    target: new Uint8Array(s.refs[x]!),
    standing: s.standing[x] === 1,
    suppressors: Array.from(s.links.subarray(lo, mid)),
    disputes: Array.from(s.links.subarray(mid, hi)),
    decisions: Array.from(s.decList.subarray(s.decStarts[r]!, s.decStarts[r + 1]!)),
  };
}

/** One decisions row by zero-based position. */
export function standingDecision(run: Standing, row: number): StandingDecisionFields {
  const s = open(run);
  const k = position(row, s.decSource.length, "a decisions row");
  const sr = s.decSourceRow[k]!;
  return {
    target: new Uint8Array(s.refs[s.causeOrder[s.decTargetRow[k]!]!]!),
    source: new Uint8Array(s.decSource[k]!),
    disposition: DISPOSITIONS[s.decDisposition[k]!]!,
    effective: s.decEffective[k] === 1,
    sourceRow: sr < 0 ? null : sr,
  };
}
