// Test inspection helpers over live Correction handles via openCorrection.

import type { Value } from "../../src/value.ts";
import type { Demands } from "../../src/internal/demands.ts";
import type { Standing } from "../../src/internal/standing-handle.ts";
import type { BoundRule } from "../../src/internal/value/rule.ts";
import type { RuleJudgment } from "../../src/internal/value/judgment.ts";
import type { SourcePointers } from "../../src/internal/value/source.ts";
import { type Correction, openCorrection } from "../../src/internal/correct.ts";
type Ends = NonNullable<ReturnType<typeof openCorrection>["ends"]>;
type Sources = Ends["sources"];
import type { Fallback } from "../../src/internal/decisions.ts";
import { namedPosition } from "../../src/internal/host.ts";

export interface Contribution {
  readonly demand: number;
  readonly row: number;
}

function contributionsOf(
  starts: Uint32Array | Int32Array,
  demands: ArrayLike<number>,
  rows: ArrayLike<number>,
  r: number,
  first = 0,
): Contribution[] {
  const out: Contribution[] = [];
  for (let p = starts[r]!; p < starts[r + 1]!; p += 1) {
    out.push(Object.freeze({ demand: first + demands[p]!, row: rows[p]! }));
  }
  return out;
}

export interface CorrectionFields {
  readonly candidates: Value;
  readonly roles: Value;
  readonly fallback: Fallback;
  readonly rule: BoundRule | null;
  readonly names: string[];
  readonly demands: Demands;
  readonly standing: Standing;
  readonly visits: number;
  readonly roleCount: number;
  readonly components: number;
  readonly pairs: number;
  readonly occurrences: number;
  readonly links: number;
}

export interface CorrectionOccurrence {
  readonly position: number;
  readonly links: Contribution[];
}

export interface CorrectionRowLink {
  readonly decision: number;
  readonly occurrence: number;
  readonly position: number;
}

export interface CorrectionDemandFields {
  readonly visit: number;
  readonly role: number;
  readonly component: number;
  readonly rows: number;
}

const position = (x: unknown, length: number, what: string): number => namedPosition(x, length, what) + 0;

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

export function correctionVisit(run: Correction, visit: number): Uint8Array {
  const s = openCorrection(run);
  return new Uint8Array(s.visits[position(visit, s.visits.length, "a visit")]!);
}

export function correctionDemand(run: Correction, visit: number, role: number, component: number): { readonly demand: number; readonly rows: number } {
  const s = openCorrection(run);
  const i = position(visit, s.visits.length, "a visit");
  const j = position(role, s.roleCount, "a role position");
  const k = position(component, s.components, "a component position");
  const d = (i * s.roleCount + j) * s.components + k;
  return Object.freeze({ demand: d, rows: s.sizes[d]! });
}

export function correctionDemandOf(run: Correction, demand: number): CorrectionDemandFields {
  const s = openCorrection(run);
  const d = position(demand, s.sizes.length, "a demand");
  const c = s.components;
  return Object.freeze({
    visit: Math.floor(d / (s.roleCount * c)), role: Math.floor(d / c) % s.roleCount, component: d % c, rows: s.sizes[d]!,
  });
}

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

export interface CorrectionEndpointFields {
  readonly columns: string[];
  readonly S: number[];
  readonly H: number[];
  readonly P: number[];
  readonly demands: Demands;
  readonly reads: number;
  readonly uses: number;
}

export interface CorrectionReadFields {
  readonly index: "body" | "proof";
  readonly ref: Uint8Array;
  readonly value: Value;
  readonly union: Value;
  readonly first: number;
  readonly count: number;
  readonly rows: number;
  readonly elements: number;
}

export interface CorrectionReadDemand {
  readonly read: number;
  readonly component: number;
  readonly rows: number;
}

export interface CorrectionFieldUse {
  readonly name: EndpointFieldName;
  readonly read: number;
}

export interface CorrectionReadUse {
  readonly decision: number;
  readonly name: EndpointFieldName;
}

function ends(run: Correction): Ends {
  const e = openCorrection(run).ends;
  if (e === null) throw new TypeError("expected a Correction from correctEndpoints");
  return e;
}

export function correctionEndpoints(run: Correction): CorrectionEndpointFields | null {
  const s = openCorrection(run);
  const e = s.ends;
  if (e === null) return null;
  return {
    columns: e.columns.slice(), S: e.S.slice(), H: e.H.slice(), P: e.P.slice(), demands: e.demands,
    reads: e.refs.length, uses: e.useDecision.length,
  };
}

export function correctionRead(run: Correction, read: number): CorrectionReadFields {
  const e = ends(run);
  const i = position(read, e.refs.length, "a read");
  const pr = e.projections[i]!;
  return Object.freeze({
    index: e.index[i]!, ref: new Uint8Array(e.refs[i]!), value: pr.values[0]!, union: e.unions[i]!.value,
    first: e.first[i]!, count: e.first[i + 1]! - e.first[i]!, rows: e.unions[i]!.starts.length - 1, elements: pr.elementKeys.length,
  });
}

export function correctionReadOf(run: Correction, demand: number): CorrectionReadDemand {
  const e = ends(run);
  const d = position(demand, e.sizes.length, "an endpoint demand");
  const i = e.demandRead[d]!;
  return Object.freeze({ read: i, component: d - e.first[i]!, rows: e.sizes[d]! });
}

export function correctionReadMisses(run: Correction): number[] {
  return Array.from(ends(run).misses);
}

export function correctionReadContributors(run: Correction, read: number, row: number): Contribution[] {
  const e = ends(run);
  const i = position(read, e.refs.length, "a read");
  const u = e.unions[i]!;
  const r = position(row, u.starts.length - 1, "a union row");
  return contributionsOf(u.starts, u.demands, u.rows, r, e.first[i]!);
}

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

export function correctionReadUses(run: Correction, read: number): CorrectionReadUse[] {
  const e = ends(run);
  const i = position(read, e.refs.length, "a read");
  const out: CorrectionReadUse[] = [];
  for (let x = e.useStart[i]!; x < e.useStart[i + 1]!; x += 1) {
    out.push(Object.freeze({ decision: e.useDecision[x]!, name: FIELD_NAMES[e.useField[x]!]! }));
  }
  return out;
}

export interface CorrectionSourceFields {
  readonly demands: Demands;
  readonly reads: number;
  readonly uses: number;
}

export interface CorrectionSourceReadFields {
  readonly ref: Uint8Array;
  readonly source: SourcePointers;
  readonly union: Value;
  readonly first: number;
  readonly count: number;
  readonly rows: number;
}

export interface CorrectionSourceDemand {
  readonly read: number;
  readonly component: number;
  readonly name: string;
  readonly rows: number;
}

export interface CorrectionSourceRow {
  readonly read: number;
  readonly row: number;
}

function sources(run: Correction): Sources {
  return ends(run).sources;
}

export function correctionSources(run: Correction): CorrectionSourceFields | null {
  const e = openCorrection(run).ends;
  if (e === null) return null;
  return { demands: e.sources.demands, reads: e.sources.refs.length, uses: e.sources.useDecision.length };
}

export function correctionSourceRead(run: Correction, read: number): CorrectionSourceReadFields {
  const x = sources(run);
  const i = position(read, x.refs.length, "a source read");
  return Object.freeze({
    ref: new Uint8Array(x.refs[i]!), source: x.prepared[i]!, union: x.unions[i]!.value,
    first: x.first[i]!, count: x.first[i + 1]! - x.first[i]!, rows: x.unions[i]!.starts.length - 1,
  });
}

export function correctionSourceReadOf(run: Correction, demand: number): CorrectionSourceDemand {
  const e = ends(run);
  const x = e.sources;
  const d = position(demand, x.sizes.length, "a source demand");
  const i = x.demandRead[d]!;
  const k = d - x.first[i]!;
  return Object.freeze({ read: i, component: k, name: e.columns[e.S[k]!]!, rows: x.sizes[d]! });
}

export function correctionSourceMisses(run: Correction): number[] {
  return Array.from(sources(run).misses);
}

export function correctionSourceContributors(run: Correction, read: number, row: number): Contribution[] {
  const x = sources(run);
  const i = position(read, x.refs.length, "a source read");
  const u = x.unions[i]!;
  const r = position(row, u.starts.length - 1, "a union row");
  return contributionsOf(u.starts, u.demands, u.rows, r, x.first[i]!);
}

export function correctionSourceRow(run: Correction, demand: number, row: number): CorrectionSourceRow {
  const x = sources(run);
  const d = position(demand, x.sizes.length, "a source demand");
  const j = position(row, x.sizes[d]!, "a local row");
  return Object.freeze({ read: x.demandRead[d]!, row: x.rowUnion[x.rowStart[d]! + j]! });
}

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
