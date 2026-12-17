// Which occurrences led to one correction decision? One authorized correct with no tests and a
// constant fallback (spec/alg2/08-discovery.md §§1 and 3–7, with 04, 05 and 06), under the local
// policy of docs/alg2/3-29-constant.md.
//
// correct takes a checked D Set({ref Ref}), a checked role relation Set({role Text}), the fallback,
// one common clock, one ordered flattened slot S of 3.24 strict columns and an optional DemandsWork.
// The caller has checked the instruction and every binding, H and P included, and authorized the
// recursive disclosure of keys. Only S supplies requests: a constant rule needs no header, proof or
// pointers request. No rule callback exists. The fallback is exactly the primitive Text ignore,
// dispute or suppress; anything else, allow included, throws TypeError before the slot is read.
// Then the preflight of discover: handles, meter, exact schemas, clock, column count, the seed
// reservation and every column once, even for an empty operand.
//
// The traversal is discover's whole queue. D is queued in typed order. At each reached Ref t, in
// role order then slot order, the reader strictly asks incoming at {role, target = Ref(t)}, context
// omitted, with the three 3.24 passes per visit. The rows of each individually valid response, in
// demand order then local row order, witness ordered pairs (n, t) for the citing Ref n. Each pair
// is decided once, across all roles, positions and components, by the fallback, at every depth.
// Ignore records the pair and follows nothing. Dispute and suppress offer n to the queue at the
// first encounter of the pair; n is queued unless already queued or visited. A pair to a reached
// Ref is kept. No failed answer, unused candidate or other pointer of a body is expanded.
//
// One 3.20 comparison runs across all visits. A known identity conflict refuses at the end of its
// visit. Otherwise exploration finishes; any failed demand or inventory disagreement gives
// incomplete; then 3.21 runs once across all demands, skipped for none. Only then the standing step
// of 3.28 runs once over D with one local group per reached target, empty at leaves, and makes no
// store call. It can refuse cycle. A refusal returns only its reason: identity-conflict, then
// incomplete, then cycle. A local limit throws ExecutionLimit with no result.
//
// A passed run retains D, the roles, the fallback, the names in slot order, the visits by Ref in
// encounter order, the checked strict Demands, each response size, the completed misses and the
// Standing with its three relations and links. Demand (i × r + j) × c + k belongs to visit i, role
// j and component k, and leads back by direct access. Each decisions row, ignored and ineffective
// ones included, leads to its matching occurrences in increasing authored position, each with all
// its (demand, local row) links in demand order. Each received row leads back to its decisions row
// and to its occurrence within that group. Follow a link with demandAt and rowEvidence to q, the
// receipt evidence, the containing body and the authored position. Every lookup is by index.
//
// correctByRule (docs/alg2/3-31-follow.md) takes a bound 3.30 rule in place of the fallback and
// checks that handle before the slot. Same queue, demands, reservations, passes and refusals. At
// each target t, after the identity check of the visit, the rows of the individually valid
// responses form one group per source n in first encounter order: one borrowed Pointer per
// distinct authored position, every (demand, local row) kept. If any test of the rule has a
// matching form, one failed request at t blocks the visit: no grouping, sort, judgment or edge,
// and the run later refuses. A rule without one judges every witnessed pair despite a failed
// sibling. Every group is sorted once, then each pair is judged once in encounter order by the
// 3.30 evaluator, the same rule at every depth; dispute and suppress offer n to the queue. Standing
// uses each selected disposition. The run also keeps the rule and, by decisions row, the exact
// judgment: its group index x is occurrence x of that row. A constant call keeps null for both.
// One allowance of 1,048,576 steps, comparison components and arithmetic units covers every
// judgment of one call, nested calls included; judgments are counted on the CorrectWork's own
// RuleWork. Outside the meters: per pair a 32-octet source copy, a position map, the open link
// lists, the borrowed Pointer list, the sort's two arrays, one Pointer Value wrapper per entry and
// one pair Value; per response with a new position one array of borrowed row payloads.
//
// Work: the traversal and its checks are discover's, counted on a separate DiscoverWork; pairs,
// occurrences, links, the join to the decisions rows and retained positions on the CorrectWork;
// standing on its own StandingWork over the shared ValueWork. Apart from those checks and standing,
// work and storage are linear in the inputs, reached Refs, demands and received rows with expected
// constant-time keyed lookups, plus one counted merge sort of the p distinct positions of each
// pair. Temporary copies outside the counters: one 32-octet source per pair, the fixed-width keys
// of the per-visit pair index and of the join, the groups supplied to standing and the two Refs
// that standingDecision copies for each decisions row during the join.

import { compareCorrection, compareFollow, demandAt, demandCount, DemandsWork, type CorrectionComparison, type Demands } from "./demands.ts";
import type { Column } from "./internal/acquire.ts";
import { CorrectWork } from "./internal/correct-work.ts";
import type { Fallback } from "./internal/decisions.ts";
import { responseValue } from "./internal/decisions.ts";
import { standingDecision, standing, inspectStanding, type DecidedPair, type Standing } from "./standing.ts";
import { setSize, type BoundRule, type RuleJudgment, type Value } from "./value.ts";
import type { Contribution } from "./discover.ts";

export { CorrectWork } from "./internal/correct-work.ts";
export type { Fallback } from "./internal/decisions.ts";

interface State {
  readonly candidates: Value;
  readonly roles: Value;
  readonly fallback: Fallback;
  /** The bound rule of a 3.31 call, null for a constant call. */
  readonly rule: BoundRule | null;
  /** By pair, the retained 3.30 judgment of a 3.31 call; null for a constant call. */
  readonly judgments: readonly RuleJudgment[] | null;
  readonly names: readonly string[];
  readonly visits: readonly Uint8Array[];
  readonly roleCount: number;
  readonly components: number;
  readonly demands: Demands;
  readonly standing: Standing;
  /** The response size at each demand. */
  readonly sizes: Uint32Array;
  /** The demands with an empty response, ascending. */
  readonly misses: Uint32Array;
  /** Demand d's received rows are rowOcc[rowStart[d]..rowStart[d + 1]], by local row. */
  readonly rowStart: Uint32Array;
  /** The occurrence of each received row. */
  readonly rowOcc: Uint32Array;
  /** The decisions row of each pair, and the pair of each decisions row. */
  readonly pairRow: Uint32Array;
  readonly rowPair: Uint32Array;
  /** Pair e's occurrences are occStart[e]..occStart[e + 1], in increasing authored position. */
  readonly occStart: Uint32Array;
  readonly occPos: Float64Array;
  readonly occPair: Uint32Array;
  /** Occurrence o's links are linkStart[o]..linkStart[o + 1], in demand order. */
  readonly linkStart: Uint32Array;
  readonly linkDemand: Uint32Array;
  readonly linkRow: Uint32Array;
}

/** The retained inputs, handles and sizes. Values and handles are immutable. */
export interface CorrectionFields {
  readonly candidates: Value;
  readonly roles: Value;
  /** The constant fallback, or the declared fallback of the bound rule. */
  readonly fallback: Fallback;
  /** The bound rule of correctByRule, even with no decisions; null for a constant call. */
  readonly rule: BoundRule | null;
  /** The component names in slot order. */
  readonly names: string[];
  /** The checked strict demands in visit order: follow a demand with demandAt. */
  readonly demands: Demands;
  /** The standing step with its three relations and links: inspect it with ./standing.ts. */
  readonly standing: Standing;
  readonly visits: number;
  readonly roleCount: number;
  readonly components: number;
  /** Decided pairs: the decisions rows. */
  readonly pairs: number;
  /** Matching occurrences: distinct (pair, authored position). */
  readonly occurrences: number;
  /** (demand, local row) links: every received row exactly once. */
  readonly links: number;
}

/** One matching occurrence of a decisions row: its authored position and every link in demand order. */
export interface CorrectionOccurrence {
  readonly position: number;
  readonly links: Contribution[];
}

/** Where one received row leads: its decisions row, its occurrence within that group and its position. */
export interface CorrectionRowLink {
  readonly decision: number;
  readonly occurrence: number;
  readonly position: number;
}

/** What one demand asked: its visit, role and component, and the size of its own response. */
export interface CorrectionDemandFields {
  readonly visit: number;
  readonly role: number;
  readonly component: number;
  readonly rows: number;
}

export type CorrectionResult =
  | { readonly ok: true; readonly run: Correction }
  | { readonly ok: false; readonly reason: "identity-conflict" | "incomplete" | "cycle" };

const sealed = Symbol("correction");
let construct: (state: State) => Correction;
let open: (run: unknown) => State;

/** One passed correction with its inputs, visits, demands, decisions, occurrences and links. */
export class Correction {
  readonly #state: State;
  private constructor(token: typeof sealed, state: State) {
    if (token !== sealed) throw new TypeError("only correct produces a Correction");
    this.#state = state;
    Object.freeze(this);
  }
  static {
    construct = (state) => new Correction(sealed, state);
    open = (run) => {
      if (typeof run !== "object" || run === null || !(#state in run)) throw new TypeError("expected a Correction from correct");
      return (run as Correction).#state;
    };
  }
}

export function isCorrection(x: unknown): x is Correction {
  try {
    open(x);
    return true;
  } catch {
    return false;
  }
}

const latin1 = (b: Uint8Array) => Buffer.from(b.buffer, b.byteOffset, b.length).toString("latin1");

/** Corrects D under a constant fallback (see the module comment). */
export function correct(
  candidates: Value,
  roles: Value,
  fallback: Fallback,
  at: bigint | null,
  slot: readonly Column[],
  meter: DemandsWork = new DemandsWork(),
): CorrectionResult {
  return finish(compareCorrection(candidates, roles, fallback, at, slot, meter), meter);
}

/**
 * Corrects D under a bound 3.30 rule (docs/alg2/3-31-follow.md): the same arguments as correct with
 * the rule in place of the fallback. The handle is checked before the slot is read, even with empty
 * D or roles. The same queue, demands, checks and passes as correct. At each target the rows of the
 * individually valid responses form one group per source in first encounter order, one Pointer per
 * distinct authored position in numeric order. If any test has a matching form, a single failed
 * request at the target blocks the visit: no judgment and no new edge there, and the run refuses
 * later. Otherwise each pair is judged once, in encounter order, with the same rule at every depth;
 * dispute and suppress offer the source to the queue. Standing uses each selected disposition. One
 * allowance of steps, comparison components and arithmetic units covers every judgment of the call.
 * A passed run also keeps the rule and, by decisions row, the exact judgment, whose group index is
 * the occurrence index of correctionOccurrences and correctionRow.
 */
export function correctByRule(
  candidates: Value,
  roles: Value,
  rule: BoundRule,
  at: bigint | null,
  slot: readonly Column[],
  meter: DemandsWork = new DemandsWork(),
): CorrectionResult {
  return finish(compareFollow(candidates, roles, rule, at, slot, meter), meter);
}

/** Links, standing and the sealed run of a passed traversal, shared by both entry points. */
function finish(compared: CorrectionComparison, meter: DemandsWork): CorrectionResult {
  if (!compared.ok) return compared;
  const k = compared.correction;
  const cw = DemandsWork.correctMeter(meter);
  const r = setSize(k.roles);
  const c = k.names.length;
  const count = demandCount(k.demands);

  // Response sizes, misses and the row bounds of each demand.
  const sizes = new Uint32Array(count);
  const rowStart = new Uint32Array(count + 1);
  let missCount = 0;
  for (let p = 0; p < count; p += 1) {
    const entry = demandAt(k.demands, p);
    if (entry.mode !== "strict") throw new Error("checked strict demands");
    sizes[p] = setSize(responseValue(entry.response).value);
    rowStart[p + 1] = rowStart[p]! + sizes[p]!;
    if (sizes[p] === 0) missCount += 1;
  }
  const misses = new Uint32Array(missCount);
  for (let p = 0, t = 0; p < count; p += 1) if (sizes[p] === 0) misses[t++] = p;

  // Occurrences and links, pair by pair, and the reverse link of every received row.
  const pairs = k.pairs;
  const P = pairs.length;
  const occStart = new Uint32Array(P + 1);
  for (let e = 0; e < P; e += 1) occStart[e + 1] = occStart[e]! + pairs[e]!.positions.length;
  const O = occStart[P]!;
  const occPos = new Float64Array(O);
  const occPair = new Uint32Array(O);
  const linkStart = new Uint32Array(O + 1);
  for (let e = 0, o = 0; e < P; e += 1) {
    const pair = pairs[e]!;
    for (let x = 0; x < pair.positions.length; x += 1, o += 1) {
      occPos[o] = pair.positions[x]!;
      occPair[o] = e;
      linkStart[o + 1] = linkStart[o]! + pair.links[x]!.length / 2;
    }
  }
  const L = linkStart[O]!;
  if (L !== rowStart[count]) throw new Error("every received row joins exactly one occurrence");
  const linkDemand = new Uint32Array(L);
  const linkRow = new Uint32Array(L);
  const rowOcc = new Uint32Array(L);
  for (let e = 0, o = 0, w = 0; e < P; e += 1) {
    const pair = pairs[e]!;
    for (let x = 0; x < pair.positions.length; x += 1, o += 1) {
      const g = pair.links[x]!;
      for (let t = 0; t < g.length; t += 2, w += 1) {
        linkDemand[w] = g[t]!;
        linkRow[w] = g[t + 1]!;
        rowOcc[rowStart[g[t]!]! + g[t + 1]!] = o;
      }
    }
  }

  // One local group per reached target, empty at leaves; the source of each pair in encounter order.
  const groups = new Map<string, DecidedPair[]>();
  for (const ref of k.visits) groups.set(latin1(ref), []);
  for (let e = 0; e < P; e += 1) {
    const pair = pairs[e]!;
    const disposition = k.dispositions === null ? k.fallback : k.dispositions[e]!;
    groups.get(latin1(k.visits[pair.visit]!))!.push({ source: pair.source, disposition });
  }
  const lookup = (target: Uint8Array): readonly DecidedPair[] => {
    CorrectWork.groups(cw, 1);
    const g = groups.get(latin1(target));
    if (g !== undefined) return g;
    // Without roles nothing is visited and every reached target is a member of D with no pairs.
    if (r === 0) return [];
    throw new Error("standing reached a Ref that the traversal never visited");
  };
  const judged = standing(k.seeds, lookup, CorrectWork.standingMeter(cw));
  if (!judged.ok) {
    if (judged.reason !== "cycle") throw new Error("complete local groups cannot be missing");
    CorrectWork.refuse(cw);
    return judged;
  }
  const run = judged.run;

  // One indexed pass connects the ordered decisions to the pairs.
  if (inspectStanding(run).pairs !== P) throw new Error("one decisions row per decided pair");
  const byKey = new Map<string, number>();
  for (let e = 0; e < P; e += 1) byKey.set(latin1(k.visits[pairs[e]!.visit]!) + latin1(pairs[e]!.source), e);
  const pairRow = new Uint32Array(P);
  const rowPair = new Uint32Array(P);
  for (let row = 0; row < P; row += 1) {
    const d = standingDecision(run, row);
    const e = byKey.get(latin1(d.target) + latin1(d.source));
    if (e === undefined) throw new Error("a decisions row without its pair");
    pairRow[e] = row;
    rowPair[row] = e;
  }
  CorrectWork.joined(cw, P);

  const v = k.visits.length;
  // Per visit a Ref; per component a name reference; per demand a size; misses; row bounds; per pair its row,
  // its bounds and per row its pair; per occurrence its position, pair and bounds; two per link and
  // one occurrence per received row.
  // Under a bound rule also the rule and one judgment per pair.
  const ruled = k.rule === null ? 0 : 1 + P;
  CorrectWork.retain(cw, v + c + count + missCount + (count + 1) + P + (P + 1) + P + O + O + (O + 1) + 2 * L + L + ruled);
  return {
    ok: true,
    run: construct(Object.freeze({
      candidates: k.seeds, roles: k.roles, fallback: k.fallback, rule: k.rule, judgments: k.judgments,
      names: k.names, visits: k.visits, roleCount: r, components: c,
      demands: k.demands, standing: run, sizes, misses, rowStart, rowOcc, pairRow, rowPair, occStart, occPos, occPair, linkStart,
      linkDemand, linkRow,
    })),
  };
}

function position(x: unknown, length: number, what: string): number {
  if (typeof x !== "number" || !Number.isInteger(x) || x < 0 || x >= length) {
    throw new RangeError(`${what} must be an integer within the run`);
  }
  return x === 0 ? 0 : x;
}

/** The retained inputs and handles. No returned array changes the run. */
export function inspectCorrection(run: Correction): CorrectionFields {
  const s = open(run);
  return {
    candidates: s.candidates,
    roles: s.roles,
    fallback: s.fallback,
    rule: s.rule,
    names: s.names.slice(),
    demands: s.demands,
    standing: s.standing,
    visits: s.visits.length,
    roleCount: s.roleCount,
    components: s.components,
    pairs: s.pairRow.length,
    occurrences: s.occPos.length,
    links: s.linkDemand.length,
  };
}

/** The standing step of the run: its three relations and links. */
export function correctionStanding(run: Correction): Standing {
  return open(run).standing;
}

/** A fresh copy of the Ref of the visit at a zero-based position, in visit order. */
export function correctionVisit(run: Correction, visit: number): Uint8Array {
  const s = open(run);
  return new Uint8Array(s.visits[position(visit, s.visits.length, "a visit")]!);
}

/** The demand of visit i, role j and component k, (i × r + j) × c + k, with its response size. */
export function correctionDemand(run: Correction, visit: number, role: number, component: number): { readonly demand: number; readonly rows: number } {
  const s = open(run);
  const i = position(visit, s.visits.length, "a visit");
  const j = position(role, s.roleCount, "a role position");
  const k = position(component, s.components, "a component position");
  const d = (i * s.roleCount + j) * s.components + k;
  return Object.freeze({ demand: d, rows: s.sizes[d]! });
}

/** The visit, role and component of a demand, with the size of its own response. */
export function correctionDemandOf(run: Correction, demand: number): CorrectionDemandFields {
  const s = open(run);
  const d = position(demand, s.sizes.length, "a demand");
  const c = s.components;
  return Object.freeze({
    visit: Math.floor(d / (s.roleCount * c)), role: Math.floor(d / c) % s.roleCount, component: d % c, rows: s.sizes[d]!,
  });
}

/** The completed misses: every demand with an explicit empty response, ascending. */
export function correctionMisses(run: Correction): number[] {
  return Array.from(open(run).misses);
}

/**
 * The matching occurrences of a decisions row in increasing authored position, each with all its
 * (demand, local row) links in demand order. Copying is proportional to the group.
 */
export function correctionOccurrences(run: Correction, decision: number): CorrectionOccurrence[] {
  const s = open(run);
  const e = s.rowPair[position(decision, s.rowPair.length, "a decisions row")]!;
  const out: CorrectionOccurrence[] = [];
  for (let o = s.occStart[e]!; o < s.occStart[e + 1]!; o += 1) {
    const links: Contribution[] = [];
    for (let w = s.linkStart[o]!; w < s.linkStart[o + 1]!; w += 1) links.push(Object.freeze({ demand: s.linkDemand[w]!, row: s.linkRow[w]! }));
    out.push({ position: s.occPos[o]!, links });
  }
  return out;
}

/** Where the received row at a local position of a demand leads: its decisions row and occurrence. */
export function correctionRow(run: Correction, demand: number, row: number): CorrectionRowLink {
  const s = open(run);
  const d = position(demand, s.sizes.length, "a demand");
  const x = position(row, s.sizes[d]!, "a local row");
  const o = s.rowOcc[s.rowStart[d]! + x]!;
  const e = s.occPair[o]!;
  return Object.freeze({ decision: s.pairRow[e]!, occurrence: o - s.occStart[e]!, position: s.occPos[o]! });
}

/**
 * The retained 3.30 judgment of a decisions row under a bound rule, with its pair, group, test
 * Bools, winner and witnesses: inspect it with ./value.ts. Group index x is occurrence x of the
 * same row. Null at every valid row of a constant call. A bad position throws RangeError.
 */
export function correctionJudgment(run: Correction, decision: number): RuleJudgment | null {
  const s = open(run);
  const e = s.rowPair[position(decision, s.rowPair.length, "a decisions row")]!;
  return s.judgments === null ? null : s.judgments[e]!;
}
