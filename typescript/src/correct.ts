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
// judgment of one call. Nested calls get fresh allowances. Group validation counts on ValueWork
// outside the expression allowance. Both paths use temporary position maps, open link lists and
// sort arrays. Each judgment keeps a checked pair and one Pointer wrapper per distinct position.
// The wrappers share payloads with the checked responses.
//
// Work: the traversal and its checks are discover's, counted on a separate DiscoverWork; pairs,
// occurrences, links, the join to the decisions rows and retained positions on the CorrectWork;
// standing on its own StandingWork over the shared ValueWork. Apart from those checks and standing,
// work and storage are linear in the inputs, reached Refs, demands and received rows with expected
// constant-time keyed lookups, plus one counted merge sort of the p distinct positions of each
// pair. Temporary copies outside the counters: one 32-octet source per pair, the fixed-width keys
// of the per-visit pair index and of the join, the groups supplied to standing and the two Refs
// that standingDecision copies for each decisions row during the join.
//
// correctEndpoints (docs/alg2/3-34-acquire-endpoints.md) takes D, the roles, any bound rule, the
// clock, an array of 3.24 columns and three slots S, H and P of column positions, and asks for the
// selected endpoint fields of every witnessed pair during exploration. The incoming queue,
// numbering, grouping and refusals are 3.31's, except that the rows of a visit blocked by matching
// are still grouped. For each witnessed pair in encounter order, each selected field in name order
// finds or reserves the one strict read of its exact (index, Ref): body in H, proof in P. Reads are
// numbered on first use; read i owns its slot width of endpoint demands, numbered separately from
// the incoming ones and concatenated read by read. Each visit asks one further batch of only its
// new reads, built and charged before its first callback, after its incoming batch. A read is
// complete when every component response passed individually; its one-key union (buildUnion) and
// projection (projectEndpoints) are formed once. A failed read stays failed for every later use,
// never retried. A pair is judged on its exact resolved pair unless one of its reads failed or,
// under a rule with matching, an incoming request at its target failed. Neither an inventory
// disagreement nor a provable omission blocks a pair; one comparison across S, H, P and all visits
// refuses them at the end, then one implied-row check runs over every incoming and endpoint demand
// together, then standing. A passed run also keeps, by read, its index, Ref, demand range, union
// and projection; by endpoint demand its read, size and the union row of each received row; the
// completed endpoint misses; by decisions row the read of each selected field; and by read every
// use as (decisions row, field) in encounter then field order.
//
// Work of correctEndpoints, beyond 3.31's: the endpoint batches on CorrectWork.endpoints, the
// unions on CorrectWork.unions, projections and resolved pairs on CorrectWork.fields, and reads,
// uses, reuse, failed reads and blocked pairs on CorrectWork. Outside the counters: one fixed-width
// 33-character key per use for the read index; one Int32Array of four entries per witnessed pair;
// per new read a temporary slice of its positions and an array of its response Values; one
// boundary array of two entries per projection; the temporary list of all positions handed to the
// implied-row check; per pair a four-entry field array, two 32-octet Ref copies and field type checks;
// and, while sealing, linear passes over reads, endpoint demands, received rows and uses. Retained
// beyond 3.31: per read its index, Ref, union and projection, R + 1 demand bounds, per endpoint
// demand its read, size and row bound, the misses, one union row per received endpoint row, four
// entries per pair, R + 1 use bounds and two entries per use, and the column names and slots.
//
// correctEndpoints also takes rules with pointer sites (docs/alg2/3-36-acquire-pointers.md). Under
// such a rule, hidden sites included, every witnessed pair (n, t) finds or reserves the one strict
// pointers(n) read in S of its exact source n, one use per pair whatever its sites, roles or
// prospects, after its endpoint fields. Source reads are numbered on first use; read i owns |S|
// source demands, numbered separately from zero, concatenated read by read. The new source demands
// of a visit follow its new endpoint demands in the same further batch. A complete source read is
// merged once as a one-key union (sourceUnion) and prepared once (prepareSourceRead), the empty Set
// included; a failed one blocks every pair using it and is never retried. Its judgment takes the
// prepared input exactly as kept here. A passed run also keeps, by source read, its Ref, prepared
// input, union and demand range; by source demand its read, size and the union row of each received
// row; the completed source misses; by decisions row its source read or null; and by source read
// every use as a decisions row in pair encounter order. Earlier calls and rules without pointer
// have no source reads or uses.
//
// Work of source reads, beyond 3.34's: the source batches on CorrectWork.sources, the unions on
// CorrectWork.sourceUnions, preparations on CorrectWork.preparations, and source demands, reads,
// uses, reuse and failed reads on CorrectWork. Outside the counters: one 32-character key per use
// for the source index; per new read a temporary slice of its positions, an array of its response
// Values and a 32-octet Ref copy for its prepared input; and, while sealing, linear passes over
// source reads, source demands, received rows and uses. Retained beyond 3.34: per source read its
// Ref, union and prepared input, R' + 1 demand bounds, per source demand its read, size and row
// bound, the source misses, one union row per received source row, one entry per pair, R' + 1 use
// bounds and one entry per use.

import {
  compareCorrection, compareEndpoints, compareFollow, demandAt, demandCount, DemandsWork, type CorrectionComparison, type Demands,
  type SealedCorrection, type SealedSources,
} from "./demands.ts";
import type { Column } from "./internal/acquire.ts";
import { CorrectWork } from "./internal/correct-work.ts";
import type { Fallback } from "./internal/decisions.ts";
import { responseValue } from "./internal/decisions.ts";
import { standingDecision, standing, inspectStanding, type DecidedPair, type Standing } from "./standing.ts";
import {
  setSize, type BoundRule, type BuiltUnion, type EndpointProjection, type RuleJudgment, type SourcePointers, type Value,
} from "./value.ts";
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
  /** The endpoint state of correctEndpoints, null for the other entry points. */
  readonly ends: Ends | null;
}

/** The endpoint state of a passed correctEndpoints run (docs/alg2/3-34-acquire-endpoints.md). */
interface Ends {
  readonly columns: readonly string[];
  readonly S: readonly number[];
  readonly H: readonly number[];
  readonly P: readonly number[];
  readonly demands: Demands;
  readonly index: readonly ("body" | "proof")[];
  readonly refs: readonly Uint8Array[];
  /** Read i owns endpoint demands first[i]..first[i + 1]. */
  readonly first: Uint32Array;
  readonly unions: readonly BuiltUnion[];
  readonly projections: readonly EndpointProjection[];
  /** The read of each endpoint demand. */
  readonly demandRead: Uint32Array;
  /** Endpoint demand d's received rows are rowUnion[rowStart[d]..rowStart[d + 1]], by local row: each its union row. */
  readonly sizes: Uint32Array;
  readonly rowStart: Uint32Array;
  readonly rowUnion: Uint32Array;
  readonly misses: Uint32Array;
  /** By pair in encounter order, four entries: the read of each field in name order, or -1. */
  readonly fieldRead: Int32Array;
  /** Read i's uses are useStart[i]..useStart[i + 1]: each its decisions row and field, in encounter then field order. */
  readonly useStart: Uint32Array;
  readonly useDecision: Uint32Array;
  readonly useField: Uint8Array;
  readonly sources: Sources;
}

/** The source reads of a passed correctEndpoints run (docs/alg2/3-36-acquire-pointers.md). */
interface Sources {
  readonly demands: Demands;
  readonly refs: readonly Uint8Array[];
  /** Read i owns source demands first[i]..first[i + 1]. */
  readonly first: Uint32Array;
  readonly unions: readonly BuiltUnion[];
  readonly prepared: readonly SourcePointers[];
  /** The read of each source demand. */
  readonly demandRead: Uint32Array;
  /** Source demand d's received rows are rowUnion[rowStart[d]..rowStart[d + 1]], by local row: each its union row. */
  readonly sizes: Uint32Array;
  readonly rowStart: Uint32Array;
  readonly rowUnion: Uint32Array;
  readonly misses: Uint32Array;
  /** By pair in encounter order, its source read, or -1 for a rule without pointer. */
  readonly pairRead: Int32Array;
  /** Read i's uses are useDecision[useStart[i]..useStart[i + 1]], in pair encounter order. */
  readonly useStart: Uint32Array;
  readonly useDecision: Uint32Array;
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

/**
 * Corrects D under a bound rule with explicit S, H and P (docs/alg2/3-34-acquire-endpoints.md): the
 * candidates, roles, rule, the common clock, an array of 3.24 columns, the three slots as arrays of
 * distinct zero-based column positions, and an optional DemandsWork. The rule handle is checked
 * first, then the inputs as in correctByRule, then the column count, the slots S, H and P in order,
 * the seed reservation and every column in array order, its answer function only when referenced,
 * then distinct names. Every check finishes before any callback. Each witnessed pair asks for the
 * selected fields of its rule through one strict read per distinct (index, Ref), shared across uses
 * and visits, never retried. A pair is judged unless one of its reads failed or, under a rule with
 * matching, an incoming request at its target failed. Inspect the endpoint reads, demands, unions,
 * fields and uses with the correctionRead family below.
 */
export function correctEndpoints(
  candidates: Value,
  roles: Value,
  rule: BoundRule,
  at: bigint | null,
  columns: readonly Column[],
  S: readonly number[],
  H: readonly number[],
  P: readonly number[],
  meter: DemandsWork = new DemandsWork(),
): CorrectionResult {
  return finish(compareEndpoints(candidates, roles, rule, at, columns, S, H, P, meter), meter);
}

/** Links, standing and the sealed run of a passed traversal, shared by all entry points. */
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

  const ends = k.endpoints === null ? null : endpointState(k, pairRow, cw);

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
      linkDemand, linkRow, ends,
    })),
  };
}

/**
 * The retained endpoint state: per read its index, Ref, demand bounds, union and projection; per
 * endpoint demand its read, size and the union row of each received row; the completed misses; by
 * pair the read of each field; and per read its uses by decisions row and field, in encounter then
 * field order. Linear in reads, endpoint demands, received rows, pairs and uses.
 */
function endpointState(k: SealedCorrection, pairRow: Uint32Array, cw: CorrectWork): Ends {
  const e = k.endpoints!;
  const R = e.reads.length;
  const D = demandCount(e.demands);
  const first = new Uint32Array(R + 1);
  const demandRead = new Uint32Array(D);
  for (let i = 0; i < R; i += 1) {
    const read = e.reads[i]!;
    if (read.complete !== true || read.union === null || read.projection === null) throw new Error("a passed run holds complete reads");
    if (read.first !== first[i]) throw new Error("reads own consecutive demands");
    first[i + 1] = read.first + read.width;
    for (let d = read.first; d < read.first + read.width; d += 1) demandRead[d] = i;
  }
  if (first[R] !== D) throw new Error("every endpoint demand belongs to one read");
  const sizes = new Uint32Array(D);
  const rowStart = new Uint32Array(D + 1);
  let missCount = 0;
  for (let i = 0; i < R; i += 1) {
    const u = e.reads[i]!.union!;
    for (let j = 0; j < e.reads[i]!.width; j += 1) {
      const d = first[i]! + j;
      sizes[d] = u.sizes[j]!;
      if (sizes[d] === 0) missCount += 1;
    }
  }
  for (let d = 0; d < D; d += 1) rowStart[d + 1] = rowStart[d]! + sizes[d]!;
  const misses = new Uint32Array(missCount);
  for (let d = 0, t = 0; d < D; d += 1) if (sizes[d] === 0) misses[t++] = d;
  // The reverse link of every received row: the contributor pairs of the read's union.
  const rowUnion = new Uint32Array(rowStart[D]!);
  for (let i = 0; i < R; i += 1) {
    const u = e.reads[i]!.union!;
    for (let row = 0; row + 1 < u.starts.length; row += 1) {
      for (let x = u.starts[row]!; x < u.starts[row + 1]!; x += 1) rowUnion[rowStart[first[i]! + u.demands[x]!]! + u.rows[x]!] = row;
    }
  }
  // Uses per read in encounter then field order, by counting.
  const fieldRead = e.fields;
  const P = pairRow.length;
  if (fieldRead.length !== 4 * P) throw new Error("four field entries per decided pair");
  const useStart = new Uint32Array(R + 1);
  for (let x = 0; x < fieldRead.length; x += 1) {
    const i = fieldRead[x]!;
    if (i >= 0) useStart[i + 1] = useStart[i + 1]! + 1;
  }
  for (let i = 0; i < R; i += 1) useStart[i + 1] = useStart[i + 1]! + useStart[i]!;
  const U = useStart[R]!;
  const useDecision = new Uint32Array(U);
  const useField = new Uint8Array(U);
  const fill = useStart.slice(0, R);
  for (let x = 0; x < fieldRead.length; x += 1) {
    const i = fieldRead[x]!;
    if (i < 0) continue;
    const at = fill[i]!++;
    useDecision[at] = pairRow[x >> 2]!;
    useField[at] = x & 3;
  }
  const sources = sourceState(e.sources, pairRow, cw);
  const S = e.slots.S;
  const H = e.slots.H;
  const Pp = e.slots.P;
  // Per read an index, a Ref and its union and projection; R + 1 bounds; per demand its read, size and row bound; the
  // misses; per received row its union row; four per pair; R + 1 use bounds and two per use; the column names and slots.
  CorrectWork.retain(cw, 4 * R + (R + 1) + 2 * D + (D + 1) + missCount + rowStart[D]! + 4 * P + (R + 1) + 2 * U
    + e.columns.length + S.length + H.length + Pp.length);
  return Object.freeze({
    columns: e.columns, S, H, P: Pp, demands: e.demands,
    index: Object.freeze(e.reads.map((x) => x.index)), refs: Object.freeze(e.reads.map((x) => x.ref)), first,
    unions: Object.freeze(e.reads.map((x) => x.union!)), projections: Object.freeze(e.reads.map((x) => x.projection!)),
    demandRead, sizes, rowStart, rowUnion, misses, fieldRead, useStart, useDecision, useField, sources,
  });
}

/**
 * The retained source state: per read its Ref, demand bounds, union and prepared input; per source
 * demand its read, size and the union row of each received row; the completed misses; by pair its
 * read; and per read its uses by decisions row in pair encounter order. Linear in reads, source
 * demands, received rows and pairs.
 */
function sourceState(e: SealedSources, pairRow: Uint32Array, cw: CorrectWork): Sources {
  const R = e.reads.length;
  const D = demandCount(e.demands);
  const first = new Uint32Array(R + 1);
  const demandRead = new Uint32Array(D);
  for (let i = 0; i < R; i += 1) {
    const read = e.reads[i]!;
    if (read.complete !== true || read.union === null || read.prepared === null) throw new Error("a passed run holds complete source reads");
    if (read.first !== first[i]) throw new Error("source reads own consecutive demands");
    first[i + 1] = read.first + read.width;
    for (let d = read.first; d < read.first + read.width; d += 1) demandRead[d] = i;
  }
  if (first[R] !== D) throw new Error("every source demand belongs to one read");
  const sizes = new Uint32Array(D);
  const rowStart = new Uint32Array(D + 1);
  let missCount = 0;
  for (let i = 0; i < R; i += 1) {
    const u = e.reads[i]!.union!;
    for (let j = 0; j < e.reads[i]!.width; j += 1) {
      const d = first[i]! + j;
      sizes[d] = u.sizes[j]!;
      if (sizes[d] === 0) missCount += 1;
    }
  }
  for (let d = 0; d < D; d += 1) rowStart[d + 1] = rowStart[d]! + sizes[d]!;
  const misses = new Uint32Array(missCount);
  for (let d = 0, t = 0; d < D; d += 1) if (sizes[d] === 0) misses[t++] = d;
  // The reverse link of every received row: the contributor pairs of the read's union.
  const rowUnion = new Uint32Array(rowStart[D]!);
  for (let i = 0; i < R; i += 1) {
    const u = e.reads[i]!.union!;
    for (let row = 0; row + 1 < u.starts.length; row += 1) {
      for (let x = u.starts[row]!; x < u.starts[row + 1]!; x += 1) rowUnion[rowStart[first[i]! + u.demands[x]!]! + u.rows[x]!] = row;
    }
  }
  // Uses per read in pair encounter order, by counting.
  const pairRead = e.uses;
  const P = pairRow.length;
  if (pairRead.length !== P) throw new Error("one source entry per decided pair");
  const useStart = new Uint32Array(R + 1);
  for (let x = 0; x < P; x += 1) {
    const i = pairRead[x]!;
    if (i >= 0) useStart[i + 1] = useStart[i + 1]! + 1;
  }
  for (let i = 0; i < R; i += 1) useStart[i + 1] = useStart[i + 1]! + useStart[i]!;
  const U = useStart[R]!;
  const useDecision = new Uint32Array(U);
  const fill = useStart.slice(0, R);
  for (let x = 0; x < P; x += 1) {
    const i = pairRead[x]!;
    if (i >= 0) useDecision[fill[i]!++] = pairRow[x]!;
  }
  // Per read a Ref, its union and its prepared input; R + 1 bounds; per demand its read, size and row bound; the
  // misses; per received row its union row; one per pair; R + 1 use bounds and one per use.
  CorrectWork.retain(cw, 3 * R + (R + 1) + 2 * D + (D + 1) + missCount + rowStart[D]! + P + (R + 1) + U);
  return Object.freeze({
    demands: e.demands, refs: Object.freeze(e.reads.map((x) => x.ref)), first,
    unions: Object.freeze(e.reads.map((x) => x.union!)), prepared: Object.freeze(e.reads.map((x) => x.prepared!)),
    demandRead, sizes, rowStart, rowUnion, misses, pairRead, useStart, useDecision,
  });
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

// ---------------------------------------------------------------------------------------------
// Endpoint reads of correctEndpoints (docs/alg2/3-34-acquire-endpoints.md). Every lookup is by
// index into the retained arrays: no graph search, evaluation, sort or verification.

const FIELD_NAMES = Object.freeze(["sourceHeader", "sourceSigners", "targetHeader", "targetSigners"] as const);
export type EndpointFieldName = (typeof FIELD_NAMES)[number];

/** The endpoint inputs and handles of a correctEndpoints run. Arrays are fresh. */
export interface CorrectionEndpointFields {
  /** Every column name in array order. */
  readonly columns: string[];
  /** The column positions of each slot, in slot order. */
  readonly S: number[];
  readonly H: number[];
  readonly P: number[];
  /** The endpoint demands, numbered separately from the incoming ones: follow one with demandAt. */
  readonly demands: Demands;
  /** Distinct endpoint reads, numbered on first use. */
  readonly reads: number;
  /** Field uses of decided pairs. */
  readonly uses: number;
}

/** What one endpoint read shows: its index and Ref, its projected field, its union and its demands. */
export interface CorrectionReadFields {
  readonly index: "body" | "proof";
  /** A fresh copy of the Ref asked about. */
  readonly ref: Uint8Array;
  /** Option(Header) for body, Set(Key) of the distinct signers for proof. */
  readonly value: Value;
  /** The checked one-key union of the read's component responses. */
  readonly union: Value;
  /** The read's endpoint demands are first..first + count, in its slot order. */
  readonly first: number;
  readonly count: number;
  /** Union rows and projected elements: one per present Header, one per distinct signer. */
  readonly rows: number;
  readonly elements: number;
}

/** What one endpoint demand asked: its read, its component within that read's slot and its response size. */
export interface CorrectionReadDemand {
  readonly read: number;
  readonly component: number;
  readonly rows: number;
}

/** Where a received endpoint row leads: its read, the union row and that row's element. */
export interface CorrectionReadRow {
  readonly read: number;
  readonly row: number;
  readonly element: number;
}

/** One selected field of a decisions row: its name and its read. */
export interface CorrectionFieldUse {
  readonly name: EndpointFieldName;
  readonly read: number;
}

/** One use of a read: its decisions row and field name. */
export interface CorrectionReadUse {
  readonly decision: number;
  readonly name: EndpointFieldName;
}

function ends(run: Correction): Ends {
  const e = open(run).ends;
  if (e === null) throw new TypeError("expected a Correction from correctEndpoints");
  return e;
}

/** The endpoint inputs of a correctEndpoints run, or null for a run of correct or correctByRule. */
export function correctionEndpoints(run: Correction): CorrectionEndpointFields | null {
  const s = open(run);
  const e = s.ends;
  if (e === null) return null;
  return {
    columns: e.columns.slice(), S: e.S.slice(), H: e.H.slice(), P: e.P.slice(), demands: e.demands,
    reads: e.refs.length, uses: e.useDecision.length,
  };
}

/** One read by its number. */
export function correctionRead(run: Correction, read: number): CorrectionReadFields {
  const e = ends(run);
  const i = position(read, e.refs.length, "a read");
  const pr = e.projections[i]!;
  return Object.freeze({
    index: e.index[i]!, ref: new Uint8Array(e.refs[i]!), value: pr.values[0]!, union: e.unions[i]!.value,
    first: e.first[i]!, count: e.first[i + 1]! - e.first[i]!, rows: e.unions[i]!.starts.length - 1, elements: pr.elementKeys.length,
  });
}

/** The read and component of an endpoint demand, with the size of its own response. */
export function correctionReadOf(run: Correction, demand: number): CorrectionReadDemand {
  const e = ends(run);
  const d = position(demand, e.sizes.length, "an endpoint demand");
  const i = e.demandRead[d]!;
  return Object.freeze({ read: i, component: d - e.first[i]!, rows: e.sizes[d]! });
}

/** The completed endpoint misses: every endpoint demand with an explicit empty response, ascending. */
export function correctionReadMisses(run: Correction): number[] {
  return Array.from(ends(run).misses);
}

/** The contributors of one union row of a read, as (endpoint demand, local row) in demand order. */
export function correctionReadContributors(run: Correction, read: number, row: number): Contribution[] {
  const e = ends(run);
  const i = position(read, e.refs.length, "a read");
  const u = e.unions[i]!;
  const r = position(row, u.starts.length - 1, "a union row");
  const out: Contribution[] = [];
  for (let x = u.starts[r]!; x < u.starts[r + 1]!; x += 1) out.push(Object.freeze({ demand: e.first[i]! + u.demands[x]!, row: u.rows[x]! }));
  return out;
}

/** The union rows behind one element of a read's field, in increasing order. */
export function correctionElementRows(run: Correction, read: number, element: number): number[] {
  const e = ends(run);
  const pr = e.projections[position(read, e.refs.length, "a read")]!;
  const g = position(element, pr.elementKeys.length, "an element");
  const out: number[] = [];
  for (let r = pr.elementRows[g]!; r < pr.elementRows[g + 1]!; r += 1) out.push(r);
  return out;
}

/** The element of one union row of a read. */
export function correctionRowElement(run: Correction, read: number, row: number): number {
  const e = ends(run);
  const pr = e.projections[position(read, e.refs.length, "a read")]!;
  return pr.rowElements[position(row, pr.rowElements.length, "a union row")]!;
}

/** Where the received row at a local position of an endpoint demand leads: its read, union row and element. */
export function correctionReadRow(run: Correction, demand: number, row: number): CorrectionReadRow {
  const e = ends(run);
  const d = position(demand, e.sizes.length, "an endpoint demand");
  const x = position(row, e.sizes[d]!, "a local row");
  const i = e.demandRead[d]!;
  const u = e.rowUnion[e.rowStart[d]! + x]!;
  return Object.freeze({ read: i, row: u, element: e.projections[i]!.rowElements[u]! });
}

/** The selected fields of a decisions row in name order, each with its read. Empty for an endpoint-free rule. */
export function correctionFields(run: Correction, decision: number): CorrectionFieldUse[] {
  const s = open(run);
  const p = s.rowPair[position(decision, s.rowPair.length, "a decisions row")]!;
  if (s.ends === null) return [];
  const out: CorrectionFieldUse[] = [];
  for (let f = 0; f < 4; f += 1) {
    const i = s.ends.fieldRead[4 * p + f]!;
    if (i >= 0) out.push(Object.freeze({ name: FIELD_NAMES[f]!, read: i }));
  }
  return out;
}

/** Every use of a read as (decisions row, field), in pair encounter then field order. */
export function correctionReadUses(run: Correction, read: number): CorrectionReadUse[] {
  const e = ends(run);
  const i = position(read, e.refs.length, "a read");
  const out: CorrectionReadUse[] = [];
  for (let x = e.useStart[i]!; x < e.useStart[i + 1]!; x += 1) out.push(Object.freeze({ decision: e.useDecision[x]!, name: FIELD_NAMES[e.useField[x]!]! }));
  return out;
}

// ---------------------------------------------------------------------------------------------
// Source reads of correctEndpoints (docs/alg2/3-36-acquire-pointers.md). Every lookup is by index
// into the retained arrays: no graph search, callback, judgment, decoding or verification.

/** The source inputs of a correctEndpoints run. */
export interface CorrectionSourceFields {
  /** The source demands, numbered separately from the incoming and endpoint ones: follow one with demandAt. */
  readonly demands: Demands;
  /** Distinct pointers(n) reads in S, numbered on first use; none for a rule without pointer. */
  readonly reads: number;
  /** Source uses of decided pairs: one per decisions row under a rule with a pointer site. */
  readonly uses: number;
}

/** What one source read shows: its Ref, prepared input, union and demands. */
export interface CorrectionSourceReadFields {
  /** A fresh copy of the Ref n asked about. */
  readonly ref: Uint8Array;
  /** The prepared pointers(n) input that every judgment using this read retains. */
  readonly source: SourcePointers;
  /** The checked one-key union of the read's component responses, in typed row order. */
  readonly union: Value;
  /** The read's source demands are first..first + count, in S order. */
  readonly first: number;
  readonly count: number;
  /** Union rows: the source rows that a pointer site indexes. */
  readonly rows: number;
}

/** What one source demand asked: its read, its position in S, the component name and its response size. */
export interface CorrectionSourceDemand {
  readonly read: number;
  readonly component: number;
  readonly name: string;
  readonly rows: number;
}

/** Where a received source row leads: its read and union row. */
export interface CorrectionSourceRow {
  readonly read: number;
  readonly row: number;
}

function sources(run: Correction): Sources {
  return ends(run).sources;
}

/** The source inputs of a correctEndpoints run, or null for a run of correct or correctByRule. */
export function correctionSources(run: Correction): CorrectionSourceFields | null {
  const e = open(run).ends;
  if (e === null) return null;
  return { demands: e.sources.demands, reads: e.sources.refs.length, uses: e.sources.useDecision.length };
}

/** One source read by its number. */
export function correctionSourceRead(run: Correction, read: number): CorrectionSourceReadFields {
  const x = sources(run);
  const i = position(read, x.refs.length, "a source read");
  return Object.freeze({
    ref: new Uint8Array(x.refs[i]!), source: x.prepared[i]!, union: x.unions[i]!.value,
    first: x.first[i]!, count: x.first[i + 1]! - x.first[i]!, rows: x.unions[i]!.starts.length - 1,
  });
}

/** The read, S position and component name of a source demand, with the size of its own response. */
export function correctionSourceReadOf(run: Correction, demand: number): CorrectionSourceDemand {
  const e = ends(run);
  const x = e.sources;
  const d = position(demand, x.sizes.length, "a source demand");
  const i = x.demandRead[d]!;
  const k = d - x.first[i]!;
  return Object.freeze({ read: i, component: k, name: e.columns[e.S[k]!]!, rows: x.sizes[d]! });
}

/** The completed source misses: every source demand with an explicit empty response, ascending. */
export function correctionSourceMisses(run: Correction): number[] {
  return Array.from(sources(run).misses);
}

/** The contributors of one union row of a source read, as (source demand, local row) in S order. */
export function correctionSourceContributors(run: Correction, read: number, row: number): Contribution[] {
  const x = sources(run);
  const i = position(read, x.refs.length, "a source read");
  const u = x.unions[i]!;
  const r = position(row, u.starts.length - 1, "a union row");
  const out: Contribution[] = [];
  for (let y = u.starts[r]!; y < u.starts[r + 1]!; y += 1) out.push(Object.freeze({ demand: x.first[i]! + u.demands[y]!, row: u.rows[y]! }));
  return out;
}

/** Where the received row at a local position of a source demand leads: its read and union row. */
export function correctionSourceRow(run: Correction, demand: number, row: number): CorrectionSourceRow {
  const x = sources(run);
  const d = position(demand, x.sizes.length, "a source demand");
  const j = position(row, x.sizes[d]!, "a local row");
  return Object.freeze({ read: x.demandRead[d]!, row: x.rowUnion[x.rowStart[d]! + j]! });
}

/** Every use of a source read as a decisions row, in pair encounter order, ignored and ineffective ones included. */
export function correctionSourceUses(run: Correction, read: number): number[] {
  const x = sources(run);
  const i = position(read, x.refs.length, "a source read");
  return Array.from(x.useDecision.subarray(x.useStart[i]!, x.useStart[i + 1]!));
}

/**
 * The source read of a decisions row, or null when unused: a rule without pointer or an earlier
 * entry point. Its judgment retains that read's prepared input.
 */
export function correctionSource(run: Correction, decision: number): number | null {
  const s = open(run);
  const p = s.rowPair[position(decision, s.rowPair.length, "a decisions row")]!;
  if (s.ends === null) return null;
  const i = s.ends.sources.pairRead[p]!;
  return i < 0 ? null : i;
}
