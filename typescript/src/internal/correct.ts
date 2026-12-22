// The sealed Correction: links, standing and endpoint reads of a passed traversal
// (spec/alg2/08-discovery.md §§3–7). ../correct.ts holds the public entries and documents the counts.

import { demandAt, demandCount } from "../demands.ts";
import { type DecidedPair, inspectStanding, type Standing, standing, standingDecision } from "../standing.ts";
import { type BoundRule, type RuleJudgment, setSize, type SourcePointers, type Value } from "../value.ts";
import type {
  CorrectionComparison, Demands, SealedCorrection, SealedEndpoints, SealedSources,
} from "./comparison.ts";
import { CorrectWork } from "./correct-work.ts";
import { type Fallback, responseValue } from "./decisions.ts";
import { DemandsWork } from "./demands.ts";
import { latin1 } from "./octets.ts";
import type { EndpointProjection } from "./value/endpoint.ts";
import type { BuiltUnion } from "./value/strict-union.ts";

/** What a passed correction holds. */
export interface CorrectionState {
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

/** Local demand and row numbers belong to one sequence, either endpoints or source pointers. */
interface ReadLinks {
  readonly demands: Demands;
  readonly refs: readonly Uint8Array[];
  readonly first: Uint32Array;
  readonly unions: readonly BuiltUnion[];
  readonly demandRead: Uint32Array;
  readonly sizes: Uint32Array;
  /** Demand d's local rows map to union rows starting at rowStart[d]. */
  readonly rowStart: Uint32Array;
  readonly rowUnion: Uint32Array;
  readonly misses: Uint32Array;
  /** Each read's uses in pair encounter order, numbered by decisions row. */
  readonly useStart: Uint32Array;
  readonly useDecision: Uint32Array;
}

export interface Ends extends ReadLinks {
  readonly columns: readonly string[];
  readonly S: readonly number[];
  readonly H: readonly number[];
  readonly P: readonly number[];
  readonly index: readonly ("body" | "proof")[];
  readonly projections: readonly EndpointProjection[];
  /** Four entries per pair in field order, -1 for an unselected field. */
  readonly fieldRead: Int32Array;
  readonly useField: Uint8Array;
  readonly sources: Sources;
}

export interface Sources extends ReadLinks {
  readonly prepared: readonly SourcePointers[];
  /** One read per pair in encounter order, empty when the rule needs no source. */
  readonly pairRead: Int32Array;
}

export type CorrectionResult =
  | { readonly ok: true; readonly run: Correction }
  | { readonly ok: false; readonly reason: "identity-conflict" | "incomplete" | "cycle" };

const sealed = Symbol("correction");
let construct: (state: CorrectionState) => Correction;
export let openCorrection: (run: unknown) => CorrectionState;

/** One passed correction with its inputs, visits, demands, decisions, occurrences and links. */
export class Correction {
  readonly #state: CorrectionState;
  private constructor(token: typeof sealed, state: CorrectionState) {
    if (token !== sealed) throw new TypeError("only correct produces a Correction");
    this.#state = state;
    Object.freeze(this);
  }
  static {
    construct = (state) => new Correction(sealed, state);
    openCorrection = (run) => {
      if (typeof run !== "object" || run === null || !(#state in run)) throw new TypeError("expected a Correction from correct");
      return (run as Correction).#state;
    };
  }
}

/** Links, standing and the sealed run of a passed traversal, for every entry point. */
export function finishCorrection(compared: CorrectionComparison, meter: DemandsWork): CorrectionResult {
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
 * Both kinds of strict read keep the same demand bounds, reverse row links and misses.
 * Uses are grouped by read in a stable counting pass. Each field use also identifies
 * its field. Source pointers have a single use per pair regardless of the site count.
 */
function readLinks(
  e: SealedEndpoints | SealedSources, reads: Int32Array, stride: 1 | 4, pairRow: Uint32Array, cw: CorrectWork,
) {
  const R = e.reads.length;
  const D = demandCount(e.demands);
  const first = new Uint32Array(R + 1);
  const demandRead = new Uint32Array(D);
  for (let i = 0; i < R; i += 1) {
    const read = e.reads[i]!;
    if (read.complete !== true || read.union === null) throw new Error("a passed run holds complete reads");
    if (read.first !== first[i]) throw new Error("reads own consecutive demands");
    first[i + 1] = read.first + read.width;
    for (let d = read.first; d < read.first + read.width; d += 1) demandRead[d] = i;
  }
  if (first[R] !== D) throw new Error("every demand belongs to one read");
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
  if (reads.length !== stride * pairRow.length) throw new Error("one read position per pair input");
  const useStart = new Uint32Array(R + 1);
  for (const i of reads) if (i >= 0) useStart[i + 1] = useStart[i + 1]! + 1;
  for (let i = 0; i < R; i += 1) useStart[i + 1] = useStart[i + 1]! + useStart[i]!;
  const U = useStart[R]!;
  const useDecision = new Uint32Array(U);
  const useField = stride === 4 ? new Uint8Array(U) : null;
  const fill = useStart.slice(0, R);
  for (let x = 0; x < reads.length; x += 1) {
    const i = reads[x]!;
    if (i < 0) continue;
    const at = fill[i]!++;
    useDecision[at] = pairRow[Math.floor(x / stride)]!;
    if (useField !== null) useField[at] = x % stride;
  }
  // Ref, union and projection or prepared input per read, plus the bounds, links and misses.
  // Endpoint index names, field numbers and slots are counted by endpointState.
  CorrectWork.retain(cw, 3 * R + (R + 1) + 2 * D + (D + 1) + missCount + rowStart[D]! + reads.length + (R + 1) + U);
  const links: ReadLinks = {
    demands: e.demands, refs: Object.freeze(e.reads.map((x) => x.ref)), first,
    unions: Object.freeze(e.reads.map((x) => x.union!)), demandRead, sizes, rowStart, rowUnion, misses, useStart, useDecision,
  };
  return { links, useField };
}

// No per-pair entries or boundary arrays for a correction that asked no source questions.
// All positional access checks the read or demand count first. These arrays stay private.
const emptyIndex = new Uint32Array(0);
const noSourceLinks = Object.freeze({
  refs: [], unions: [], prepared: [], first: emptyIndex, demandRead: emptyIndex, sizes: emptyIndex,
  rowStart: emptyIndex, rowUnion: emptyIndex, misses: emptyIndex, useStart: emptyIndex, useDecision: emptyIndex,
});

function sourceState(e: SealedSources, pairRow: Uint32Array, cw: CorrectWork): Sources {
  if (e.reads.length === 0) {
    if (e.uses.length || demandCount(e.demands)) throw new Error("source uses and demands need a read");
    return Object.freeze({ ...noSourceLinks, demands: e.demands, pairRead: e.uses });
  }
  const { links } = readLinks(e, e.uses, 1, pairRow, cw);
  const prepared = e.reads.map((x) => {
    if (x.prepared === null) throw new Error("a passed run holds prepared source inputs");
    return x.prepared;
  });
  return Object.freeze({ ...links, prepared: Object.freeze(prepared), pairRead: e.uses });
}

function endpointState(k: SealedCorrection, pairRow: Uint32Array, cw: CorrectWork): Ends {
  const e = k.endpoints!;
  const { links, useField } = readLinks(e, e.fields, 4, pairRow, cw);
  const projections = e.reads.map((x) => {
    if (x.projection === null) throw new Error("a passed run holds projected endpoint values");
    return x.projection;
  });
  if (useField === null) throw new Error("each endpoint use has a field");
  const sources = sourceState(e.sources, pairRow, cw);
  const { S, H, P } = e.slots;
  CorrectWork.retain(cw, e.reads.length + useField.length + e.columns.length + S.length + H.length + P.length);
  return Object.freeze({
    ...links, columns: e.columns, S, H, P, index: Object.freeze(e.reads.map((x) => x.index)),
    projections: Object.freeze(projections), fieldRead: e.fields, useField, sources,
  });
}
