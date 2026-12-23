// Authorized correction traversal and decision links: spec/alg2/08-discovery.md §§1 and 3–7.

import type { Demands } from "./demands.ts";
import type { Contribution } from "./discover.ts";
import type { Standing } from "./standing.ts";
import type { BoundRule, RuleJudgment, SourcePointers, Value } from "./value.ts";
import type { Column } from "./internal/acquire.ts";
import { freshBudget, type Limits } from "./internal/budget.ts";
import { compareCorrection, compareEndpoints, compareFollow } from "./internal/comparison.ts";
import {
  type Correction, type CorrectionResult, type Ends, finishCorrection, openCorrection, type Sources,
} from "./internal/correct.ts";
import type { Fallback } from "./internal/decisions.ts";
import { namedPosition } from "./internal/host.ts";
import { contributionsOf } from "./internal/links.ts";

export { Correction, type CorrectionResult } from "./internal/correct.ts";
export type { Fallback } from "./internal/decisions.ts";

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

export function isCorrection(x: unknown): x is Correction {
  try {
    openCorrection(x);
    return true;
  } catch {
    return false;
  }
}

export function correct(
  candidates: Value,
  roles: Value,
  fallback: Fallback,
  at: bigint | null,
  slot: readonly Column[],
  limits?: Limits,
): CorrectionResult {
  const budget = freshBudget(limits);
  return finishCorrection(compareCorrection(candidates, roles, fallback, at, slot, budget), budget);
}

export function correctByRule(
  candidates: Value,
  roles: Value,
  rule: BoundRule,
  at: bigint | null,
  slot: readonly Column[],
  limits?: Limits,
): CorrectionResult {
  const budget = freshBudget(limits);
  return finishCorrection(compareFollow(candidates, roles, rule, at, slot, budget), budget);
}

export function correctEndpoints(
  candidates: Value,
  roles: Value,
  rule: BoundRule,
  at: bigint | null,
  columns: readonly Column[],
  S: readonly number[],
  H: readonly number[],
  P: readonly number[],
  limits?: Limits,
): CorrectionResult {
  const budget = freshBudget(limits);
  return finishCorrection(compareEndpoints(candidates, roles, rule, at, columns, S, H, P, budget), budget);
}

/** Adding zero gives the position 0 for the integer -0. */
const position = (x: unknown, length: number, what: string): number => namedPosition(x, length, what) + 0;

/** The retained inputs and handles. No returned array changes the run. */
export function inspectCorrection(run: Correction): CorrectionFields {
  const s = openCorrection(run);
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
  return openCorrection(run).standing;
}

/** A fresh copy of the Ref of the visit at a zero-based position, in visit order. */
export function correctionVisit(run: Correction, visit: number): Uint8Array {
  const s = openCorrection(run);
  return new Uint8Array(s.visits[position(visit, s.visits.length, "a visit")]!);
}

/** The demand of visit i, role j and component k, (i × r + j) × c + k, with its response size. */
export function correctionDemand(run: Correction, visit: number, role: number, component: number): { readonly demand: number; readonly rows: number } {
  const s = openCorrection(run);
  const i = position(visit, s.visits.length, "a visit");
  const j = position(role, s.roleCount, "a role position");
  const k = position(component, s.components, "a component position");
  const d = (i * s.roleCount + j) * s.components + k;
  return Object.freeze({ demand: d, rows: s.sizes[d]! });
}

/** The visit, role and component of a demand, with the size of its own response. */
export function correctionDemandOf(run: Correction, demand: number): CorrectionDemandFields {
  const s = openCorrection(run);
  const d = position(demand, s.sizes.length, "a demand");
  const c = s.components;
  return Object.freeze({
    visit: Math.floor(d / (s.roleCount * c)), role: Math.floor(d / c) % s.roleCount, component: d % c, rows: s.sizes[d]!,
  });
}

/** The completed misses: every demand with an explicit empty response, ascending. */
export function correctionMisses(run: Correction): number[] {
  return Array.from(openCorrection(run).misses);
}

export function correctionOccurrences(run: Correction, decision: number): CorrectionOccurrence[] {
  const s = openCorrection(run);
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
  const s = openCorrection(run);
  const d = position(demand, s.sizes.length, "a demand");
  const x = position(row, s.sizes[d]!, "a local row");
  const o = s.rowOcc[s.rowStart[d]! + x]!;
  const e = s.occPair[o]!;
  return Object.freeze({ decision: s.pairRow[e]!, occurrence: o - s.occStart[e]!, position: s.occPos[o]! });
}

export function correctionJudgment(run: Correction, decision: number): RuleJudgment | null {
  const s = openCorrection(run);
  const e = s.rowPair[position(decision, s.rowPair.length, "a decisions row")]!;
  return s.judgments === null ? null : s.judgments[e]!;
}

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
  const e = openCorrection(run).ends;
  if (e === null) throw new TypeError("expected a Correction from correctEndpoints");
  return e;
}

/** The endpoint inputs of a correctEndpoints run, or null for a run of correct or correctByRule. */
export function correctionEndpoints(run: Correction): CorrectionEndpointFields | null {
  const s = openCorrection(run);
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
  return contributionsOf(u.starts, u.demands, u.rows, r, e.first[i]!);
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
  const s = openCorrection(run);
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

/** The source inputs of a correctEndpoints run. */
export interface CorrectionSourceFields {
  /** The source demands, numbered separately from the incoming and endpoint ones: follow one with demandAt. */
  readonly demands: Demands;
  /** Distinct pointers(n) reads in S, numbered on first use; none unless a site needs source rows. */
  readonly reads: number;
  /** Source uses of decided pairs: one per decisions row under a rule with a pointer or correlate site. */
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
  /** Union rows: the source rows that a pointer or correlate site indexes. */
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
  const e = openCorrection(run).ends;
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
  return contributionsOf(u.starts, u.demands, u.rows, r, x.first[i]!);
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

export function correctionSource(run: Correction, decision: number): number | null {
  const s = openCorrection(run);
  const p = s.rowPair[position(decision, s.rowPair.length, "a decisions row")]!;
  return s.ends?.sources.pairRead[p] ?? null;
}
