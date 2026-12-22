// Inspection of the corrections of a calculation, with their endpoint fields and source pointers:
// spec/alg2/08-discovery.md §§3–6.

import {
  calculationCorrelatePointer as calculationCorrelatePointer0,
  calculationCorrelateRow as calculationCorrelateRow0, calculationCorrelateSite,
  calculationExistsRow as calculationExistsRow0, calculationExistsSite, calculationRuleBudget,
  calculationRuleSite, calculationRuleTest, type CheckedRule, ExpressionWork, type ItemInspection,
  RULE_LIMITS, type RuleDisposition, type RuleLimits, type RuleRoot, ruleSite, type SiteKind,
  type Value,
} from "../../value.ts";
import type { CheckedLink } from "../program.ts";
import { calculationKey } from "../keys.ts";
import {
  type BasisCalculation, copy, type CorrectionRun, type EndpointReadRun, position,
  type SourceReadRun, stateOf,
} from "./state.ts";

// ---------------------------------------------------------------------------------------------
// Inspection of corrections (docs/alg2/4-13-incoming.md, "Links and work")

export interface CalculationIncomingUseFields {
  readonly correction: number;
  readonly instance: number;
  readonly instruction: number;
  /** The local slot S. */
  readonly slot: number;
  /** The target's visit, the generating role row, the slot position and its projected component. */
  readonly visit: number;
  readonly role: number;
  readonly member: number;
  readonly component: number;
  /** The table position answering it and the size of that response. */
  readonly entry: number;
  readonly rows: number;
}
/** An incoming use of a correction. An ordinary read's use throws TypeError (use calculationUse). */
export function calculationIncomingUse(x: BasisCalculation, u: number): CalculationIncomingUseFields {
  const s = stateOf(x);
  const at = position(u, s.useEntry.length);
  if (s.useKind[at] !== 1) throw new TypeError("not an incoming use: use calculationUse, calculationEndpointUse or calculationSourceUse");
  const k = s.corrections[s.useRead[at]!]!;
  const member = s.useMember[at]!;
  return {
    correction: s.useRead[at]!, instance: k.instance, instruction: k.instruction, slot: k.S, visit: s.useKey[at]!, role: s.useRole[at]!,
    member, component: k.components[0]![member]!, entry: s.useEntry[at]!, rows: k.sizes[at - k.first]!,
  };
}

/** The corrections executed, in execution order. */
export function calculationCorrections(x: BasisCalculation): number { return stateOf(x).corrections.length; }

function correctionOf(x: BasisCalculation, c: number): CorrectionRun {
  const s = stateOf(x).corrections;
  return s[position(c, s.length)]!;
}

export interface CalculationCorrectionFields {
  readonly instance: number;
  readonly instruction: number;
  /** The operand links of D and roles, then of each exists or correlate operand in appearance order, as checked. */
  readonly operands: CheckedLink[];
  /** Local slot ordinals and projected components of S, H and P. */
  readonly slots: { readonly S: number; readonly H: number; readonly P: number };
  readonly components: { readonly S: number[]; readonly H: number[]; readonly P: number[] };
  /** The actual D and roles. */
  readonly seeds: Value;
  readonly roles: Value;
  /** The checked rule, and the parameters actually bound in name order: an absent root parameter is left out. */
  readonly rule: CheckedRule;
  readonly parameters: (readonly [name: string, value: Value])[];
  /** The endpoint weights of the rule (sourceHeader 1, sourceSigners 2, targetHeader 4, targetSigners 8) and its endpoint reads. */
  readonly mask: number;
  readonly endpointReads: number;
  /** Whether the rule has a pointer site, and its source reads. */
  readonly pointers: boolean;
  readonly sourceReads: number;
  /** Reached Refs (seeds first), visits made, pairs judged, the first component use and the number
   * of component uses, incoming, endpoint and source ones together. */
  readonly reached: number;
  readonly seedCount: number;
  readonly visits: number;
  readonly pairs: number;
  readonly first: number;
  readonly uses: number;
  /** survivors, causes and decisions. */
  readonly ports: Value[];
}
export function calculationCorrection(x: BasisCalculation, c: number): CalculationCorrectionFields {
  const k = correctionOf(x, c);
  return {
    instance: k.instance, instruction: k.instruction, operands: k.operands.slice(), slots: { S: k.S, H: k.H, P: k.P },
    components: { S: k.components[0]!.slice(), H: k.components[1]!.slice(), P: k.components[2]!.slice() },
    seeds: k.seeds, roles: k.roles, rule: k.rule, parameters: k.parameters.map(([n, v]) => [n, v] as const),
    mask: k.mask, endpointReads: k.endpointReads.length, pointers: k.pointers, sourceReads: k.sourceReads.length, reached: k.reached.length, seedCount: k.seedCount, visits: k.visits, pairs: k.pairs.length, first: k.first, uses: k.sizes.length,
    ports: k.ports.slice(),
  };
}

export interface CalculationVertexFields {
  /** A fresh copy of the reached Ref. */
  readonly ref: Uint8Array;
  readonly seed: boolean;
  /** The pair that first reached it, or null for a seed. */
  readonly reachedBy: number | null;
  /** Whether it was visited, its incoming uses first .. first + uses (an unvisited Ref has the
   * correction's first use and none) and its pairs [pairsStart, pairsEnd). */
  readonly visited: boolean;
  readonly first: number;
  readonly uses: number;
  readonly pairsStart: number;
  readonly pairsEnd: number;
  /** Its causes row and whether it stands. */
  readonly cause: number;
  readonly standing: boolean;
}
/** Reached vertex v of correction c, in traversal order. */
export function calculationVertex(x: BasisCalculation, c: number, v: number): CalculationVertexFields {
  const k = correctionOf(x, c);
  const at = position(v, k.reached.length);
  const visited = at < k.visits;
  const per = k.roleCount * k.components[0]!.length;
  const by = k.reachedBy[at]!;
  return {
    ref: copy(k.reached[at]!), seed: at < k.seedCount, reachedBy: by < 0 ? null : by, visited,
    first: visited ? k.visitFirst[at]! : k.first, uses: visited ? per : 0,
    pairsStart: visited ? k.visitPairs[at]! : 0, pairsEnd: visited ? k.visitPairs[at + 1]! : 0,
    cause: k.vertexCause[at]!, standing: k.standing[at] === 1,
  };
}

export interface CalculationPairFields {
  /** The visit of its target and the reached vertex of its source, or null if never reached. */
  readonly visit: number;
  readonly sourceVertex: number | null;
  /** Fresh copies of both Refs and the checked resolved pair record of the rule's pair type. */
  readonly source: Uint8Array;
  readonly target: Uint8Array;
  readonly pair: Value;
  /** The endpoint read answering each field in field order (sourceHeader, sourceSigners,
   * targetHeader, targetSigners), null for a field the rule does not select. */
  readonly reads: (number | null)[];
  /** The source read behind its pointer sites, or null for a rule without one: no source question. */
  readonly sourceRead: number | null;
  /** Distinct members of its incoming group. */
  readonly members: number;
  /** Every test's outcome, the first true test or null for the fallback, and the disposition. */
  readonly tests: boolean[];
  readonly winner: number | null;
  readonly disposition: RuleDisposition;
  /** Admitted (dispute or suppress), effective, whether it first reached its source, and its decisions row. */
  readonly admitted: boolean;
  readonly effective: boolean;
  readonly reaches: boolean;
  readonly decision: number;
}
/** Pair p of correction c, in encounter order. */
export function calculationPair(x: BasisCalculation, c: number, p: number): CalculationPairFields {
  const k = correctionOf(x, c);
  const at = position(p, k.pairs.length);
  const r = k.pairs[at]!;
  const sv = k.pairSource[at]!;
  return {
    visit: r.visit, sourceVertex: sv < 0 ? null : sv, source: copy(r.judged.source), target: copy(k.reached[r.visit]!), pair: r.judged.pair,
    reads: Array.from(k.pairFields.subarray(4 * at, 4 * at + 4), (e) => (e < 0 ? null : e)),
    sourceRead: k.pairSources[at]! < 0 ? null : k.pairSources[at]!,
    members: r.judged.members.length, tests: r.judged.outcomes.slice(), winner: r.judged.winner < 0 ? null : r.judged.winner,
    disposition: r.judged.disposition, admitted: r.judged.disposition !== "ignore", effective: k.pairEffective[at] === 1, reaches: r.reaches,
    decision: k.pairDecision[at]!,
  };
}

/** One exists site of pair p (docs/alg2/3-48-program-grants.md, "Follow demand in both directions"). */
export interface CalculationExistsFields {
  /** The operand position in the correction (2 + appearance), its checked link and its actual Value. */
  readonly operand: number;
  readonly link: CheckedLink;
  readonly rows: Value;
  /** The typed key E of the pair, kept on a miss. */
  readonly key: Value;
  /** Zero-based positions in the operand relation: the complete equal group and the hits among it. */
  readonly group: number[];
  readonly hits: number[];
}
/**
 * Exists site `site` of test `test` at pair p of correction c, or null for a site of another kind.
 * Direct reads of what the calculation retained: the operand link and Value of this instance, the
 * key, the group and the hits. Bad positions throw RangeError and a forged handle TypeError.
 */
export function calculationExists(x: BasisCalculation, c: number, p: number, test: number, site: number): CalculationExistsFields | null {
  const k = correctionOf(x, c);
  const r = k.pairs[position(p, k.pairs.length)]!;
  const found = calculationExistsSite(k.rule, r.judged, test, site);
  if (found === null) return null;
  return {
    operand: 2 + found.operand, link: k.operands[2 + found.operand]!, rows: k.relations[found.operand]!, key: found.key, group: found.group,
    hits: found.hits,
  };
}
/** Row `row` of the operand of exists site `site` at pair p, hit, miss or never requested: the row and
 * its typed key F as the calculation computed it. A row outside the relation throws RangeError, a site
 * of another kind TypeError. */
export function calculationExistsRow(x: BasisCalculation, c: number, p: number, test: number, site: number, row: number): { readonly row: Value; readonly key: Value } {
  const k = correctionOf(x, c);
  const r = k.pairs[position(p, k.pairs.length)]!;
  return calculationExistsRow0(k.rule, r.judged, test, site, row);
}

/** One correlate site of pair p (docs/alg2/3-49-program-correlate.md, "One read can give different witnesses"). */
export interface CalculationCorrelateFields {
  /** The operand position in the correction (2 + appearance), its checked link and its actual Value. */
  readonly operand: number;
  readonly link: CheckedLink;
  readonly rows: Value;
  /** The pair's source read in this correction (calculationSourceRead), whose union rows i address. */
  readonly read: number;
  /** Rows of that union and of the operand. */
  readonly sources: number;
  readonly size: number;
  /** Every satisfying combination [i, j] in i then j order: i a union row of the read, j a zero-based
   * position in the operand. Copies of one row in several stores give one i. */
  readonly combinations: [number, number][];
  /** Each union row with at least one combination, once, ascending. */
  readonly pointers: number[];
}
/**
 * Correlate site `site` of test `test` at pair p of correction c, or null for a site of another kind.
 * Direct reads of what the calculation retained: the operand link and Value of this instance, the
 * pair's source read and every hit. calculationCorrelatePointer gives each union row's key, group and
 * hits; calculationSourceRow its copies. Bad positions throw RangeError and a forged handle TypeError.
 */
export function calculationCorrelate(x: BasisCalculation, c: number, p: number, test: number, site: number): CalculationCorrelateFields | null {
  const k = correctionOf(x, c);
  const at = position(p, k.pairs.length);
  const r = k.pairs[at]!;
  const found = calculationCorrelateSite(k.rule, r.judged, test, site);
  if (found === null) return null;
  return {
    operand: 2 + found.operand, link: k.operands[2 + found.operand]!, rows: k.relations[found.operand]!, read: k.pairSources[at]!,
    sources: found.sources, size: found.size, combinations: found.combinations, pointers: found.witnesses,
  };
}
/** Union row i of the source read of pair p at correlate site `site`, hit or miss: its typed key E, the
 * complete equal group and the hits, as positions in the operand. A row outside the union throws
 * RangeError, a site of another kind TypeError. */
export function calculationCorrelatePointer(x: BasisCalculation, c: number, p: number, test: number, site: number, i: number):
  { readonly key: Value; readonly group: number[]; readonly hits: number[] } {
  const k = correctionOf(x, c);
  const r = k.pairs[position(p, k.pairs.length)]!;
  return calculationCorrelatePointer0(k.rule, r.judged, test, site, i);
}
/** Row j of the operand of correlate site `site` at pair p, hit, miss or never requested: the row and
 * its typed key F as the calculation computed it. A row outside the relation throws RangeError, a site
 * of another kind TypeError. */
export function calculationCorrelateRow(x: BasisCalculation, c: number, p: number, test: number, site: number, j: number):
  { readonly row: Value; readonly key: Value } {
  const k = correctionOf(x, c);
  const r = k.pairs[position(p, k.pairs.length)]!;
  return calculationCorrelateRow0(k.rule, r.judged, test, site, j);
}

/**
 * The item links of the outer expression of test `test` at pair p of correction c
 * (docs/alg2/3-55-rule-items.md), in the numbering of calculationPair, on the received inputs. Checked
 * in order: the calculation, the meter and the limits (TypeError), the correction, the pair and the
 * test (RangeError). See judgmentTestItems of ../../value.ts.
 */
export function calculationTestItems(
  x: BasisCalculation, c: number, p: number, test: number, meter: ExpressionWork = new ExpressionWork(), limits: RuleLimits = RULE_LIMITS,
): ItemInspection<"rule"> {
  const cs = stateOf(x).corrections;
  const budget = calculationRuleBudget(calculationKey, meter, limits);
  const ci = position(c, cs.length);
  const k = cs[ci]!;
  const at = position(p, k.pairs.length);
  return calculationRuleTest(calculationKey, k.rule, k.pairs[at]!.judged, { correction: ci, pair: at, instance: k.instance, instruction: k.instruction }, budget, test);
}

/**
 * The item links of one root of site `site` of test `test` at pair p of correction c
 * (docs/alg2/3-55-rule-items.md) on the row its form saw in this calculation, or null for a
 * predicate coordinate in range but outside the equal group. Checked in order: the calculation, the
 * meter and the limits (TypeError), the correction and the pair (RangeError), then as
 * judgmentSiteItems of ../../value.ts: test and site (RangeError), root (TypeError), the coordinates'
 * arity (TypeError) and each coordinate (RangeError).
 */
export function calculationSiteItems(
  x: BasisCalculation, c: number, p: number, test: number, site: number, root: RuleRoot, coordinates: readonly number[],
  meter: ExpressionWork = new ExpressionWork(), limits: RuleLimits = RULE_LIMITS,
): ItemInspection<"rule"> | null {
  const cs = stateOf(x).corrections;
  const budget = calculationRuleBudget(calculationKey, meter, limits);
  const ci = position(c, cs.length);
  const k = cs[ci]!;
  const at = position(p, k.pairs.length);
  return calculationRuleSite(
    calculationKey, k.rule, k.pairs[at]!.judged, { correction: ci, pair: at, instance: k.instance, instruction: k.instruction }, budget,
    test, site, root, coordinates,
  );
}

/** Member m of pair p: its Pointer and every contributor (use, local row) in encounter order. */
export function calculationMember(x: BasisCalculation, c: number, p: number, m: number): { readonly pointer: Value; readonly contributors: { readonly use: number; readonly row: number }[] } {
  const k = correctionOf(x, c);
  const r = k.pairs[position(p, k.pairs.length)]!;
  const at = position(m, r.judged.members.length);
  const out: { use: number; row: number }[] = [];
  for (let i = r.judged.starts[at]!; i < r.judged.starts[at + 1]!; i += 1) out.push({ use: r.uses[i]!, row: r.judged.rows[i]! });
  return { pointer: r.judged.members[at]!, contributors: out };
}

/** The positions satisfying site `site` of test `test` at pair p, ascending, in the site's own domain:
 * members of the pair's group at a matching site, union rows of its source read at a pointer site. */
export function calculationHits(x: BasisCalculation, c: number, p: number, test: number, site: number): number[] {
  const k = correctionOf(x, c);
  const r = k.pairs[position(p, k.pairs.length)]!;
  const t = position(test, k.base.length - 1);
  const at = position(site, k.base[t + 1]! - k.base[t]!);
  return r.judged.hits[k.base[t]! + at]!.slice();
}

/** Row `row` of the response of incoming use u: its correction, pair and member. */
export function calculationIncomingRow(x: BasisCalculation, u: number, row: number): { readonly correction: number; readonly pair: number; readonly member: number } {
  const s = stateOf(x);
  const at = position(u, s.useEntry.length);
  if (s.useKind[at] !== 1) throw new TypeError("not an incoming use: use calculationContributors or calculationEndpointRow");
  const k = s.corrections[s.useRead[at]!]!;
  const local = at - k.first;
  const start = k.rowStarts[local]!;
  const i = start + position(row, k.rowStarts[local + 1]! - start);
  return { correction: s.useRead[at]!, pair: k.rowPair[i]!, member: k.rowMember[i]! };
}

export interface CalculationCauseFields {
  /** Its reached vertex, a fresh copy of the target and whether it stands. */
  readonly vertex: number;
  readonly target: Uint8Array;
  readonly standing: boolean;
  /** The decisions row behind each suppressors element and each disputes element, in element order. */
  readonly suppressors: number[];
  readonly disputes: number[];
  /** Every decisions row at this target, ascending, ignored and ineffective ones included. */
  readonly decisions: number[];
}
/** Causes row `row` of correction c, in typed result order. */
export function calculationCause(x: BasisCalculation, c: number, row: number): CalculationCauseFields {
  const k = correctionOf(x, c);
  const at = position(row, k.causeVertex.length);
  const v = k.causeVertex[at]!;
  const lo = k.effStarts[v]!;
  const mid = lo + k.split[v]!;
  const hi = k.effStarts[v + 1]!;
  const rows = (from: number, to: number) => Array.from(k.effective.subarray(from, to), (pair) => k.pairDecision[pair]!);
  const decisions = v < k.visits ? Array.from(k.visitDecisions.subarray(k.visitPairs[v], k.visitPairs[v + 1])) : [];
  return { vertex: v, target: copy(k.reached[v]!), standing: k.standing[v] === 1, suppressors: rows(lo, mid), disputes: rows(mid, hi), decisions };
}

/** Decisions row `row` of correction c, in typed result order: its pair. */
export function calculationDecision(x: BasisCalculation, c: number, row: number): number {
  const k = correctionOf(x, c);
  return k.decisionPair[position(row, k.decisionPair.length)]!;
}

// ---------------------------------------------------------------------------------------------
// Inspection of endpoint fields (docs/alg2/4-14-endpoints.md, "Inspection")

const FIELDS = Object.freeze(["sourceHeader", "sourceSigners", "targetHeader", "targetSigners"] as const);
export type EndpointField = (typeof FIELDS)[number];

function endpointReadOf(k: CorrectionRun, r: unknown): EndpointReadRun {
  return k.endpointReads[position(r, k.endpointReads.length)]!;
}

/**
 * Field f (0 sourceHeader, 1 sourceSigners, 2 targetHeader, 3 targetSigners) of pair p of
 * correction c: unselected, or the endpoint read answering it and the shared Value it supplied,
 * None and the empty Set included.
 */
export function calculationPairField(x: BasisCalculation, c: number, p: number, f: number):
  { readonly selected: false; readonly field: EndpointField } | { readonly selected: true; readonly field: EndpointField; readonly read: number; readonly value: Value } {
  const k = correctionOf(x, c);
  const at = position(p, k.pairs.length);
  const e = position(f, 4);
  const r = k.pairFields[4 * at + e]!;
  if (r < 0) return { selected: false, field: FIELDS[e]! };
  return { selected: true, field: FIELDS[e]!, read: r, value: k.endpointReads[r]!.projection.value };
}

export interface CalculationEndpointUseFields {
  readonly correction: number;
  readonly instance: number;
  readonly instruction: number;
  /** Its endpoint read within the correction, that read's index and local slot (H or P). */
  readonly read: number;
  readonly index: "body" | "proof";
  readonly slot: number;
  /** The slot position and its projected component. */
  readonly member: number;
  readonly component: number;
  /** The table position answering it and the size of that response. */
  readonly entry: number;
  readonly rows: number;
}
/** An endpoint use of a correction. Any other use throws TypeError. */
export function calculationEndpointUse(x: BasisCalculation, u: number): CalculationEndpointUseFields {
  const s = stateOf(x);
  const at = position(u, s.useEntry.length);
  if (s.useKind[at] !== 2) throw new TypeError("not an endpoint use: use calculationUse or calculationIncomingUse");
  const k = s.corrections[s.useRead[at]!]!;
  const r = k.endpointReads[s.useKey[at]!]!;
  const member = s.useMember[at]!;
  return {
    correction: s.useRead[at]!, instance: k.instance, instruction: k.instruction, read: s.useKey[at]!, index: r.index, slot: r.slot,
    member, component: r.components[member]!, entry: s.useEntry[at]!, rows: k.sizes[at - k.first]!,
  };
}

/** The endpoint reads of correction c, in first-use order. */
export function calculationEndpointReads(x: BasisCalculation, c: number): number {
  return correctionOf(x, c).endpointReads.length;
}

export interface CalculationEndpointReadFields {
  readonly index: "body" | "proof";
  /** A fresh copy of the Ref asked about. */
  readonly ref: Uint8Array;
  /** The local slot, its projected components, and the read's global uses first .. first + width. */
  readonly slot: number;
  readonly components: number[];
  readonly first: number;
  readonly width: number;
  /** The global uses whose component answered with no row, in slot order. */
  readonly misses: number[];
  /** The one-key response union, its distinct rows and its contributor pairs. */
  readonly union: Value;
  readonly rows: number;
  readonly contributions: number;
  /** The projected field Value and its elements (0 or 1 for a Header, one per signer). */
  readonly value: Value;
  readonly elements: number;
  /** Every (pair, field) it answers, in encounter then field order, both uses of a self-pair included. */
  readonly answers: { readonly pair: number; readonly field: EndpointField }[];
}
/** Endpoint read r of correction c. */
export function calculationEndpointRead(x: BasisCalculation, c: number, r: number): CalculationEndpointReadFields {
  const k = correctionOf(x, c);
  const read = endpointReadOf(k, r);
  const w = read.components.length;
  return {
    index: read.index, ref: copy(read.ref), slot: read.slot, components: read.components.slice(), first: read.first, width: w, misses: read.misses.slice(),
    union: read.union.value, rows: read.union.starts.length - 1, contributions: read.union.demands.length,
    value: read.projection.value, elements: read.projection.starts.length - 1,
    answers: Array.from(read.answers, (a) => ({ pair: a >> 2, field: FIELDS[a & 3]! })),
  };
}

/** Follow a local response row of global endpoint use u back to its union row and projected element. */
export function calculationEndpointContributor(x: BasisCalculation, u: number, row: number):
  { readonly correction: number; readonly read: number; readonly unionRow: number; readonly element: number } {
  const s = stateOf(x);
  const at = position(u, s.useEntry.length);
  if (s.useKind[at] !== 2) throw new TypeError("expected an endpoint use");
  const correction = s.useRead[at]!;
  const read = s.useKey[at]!;
  const r = s.corrections[correction]!.endpointReads[read]!;
  const rows = r.unionRows[s.useMember[at]!]!;
  const unionRow = rows[position(row, rows.length)]!;
  return { correction, read, unionRow, element: r.projection.rowElements[unionRow]! };
}

/** The union rows behind element el of endpoint read r (Some at 0, or a signer in Set order), ascending. */
export function calculationEndpointElement(x: BasisCalculation, c: number, r: number, el: number): number[] {
  const read = endpointReadOf(correctionOf(x, c), r);
  const p = read.projection;
  const at = position(el, p.starts.length - 1);
  return Array.from(p.rows.subarray(p.starts[at]!, p.starts[at + 1]!));
}

/** Union row `row` of endpoint read r: its element and every contributor (global use, local row), by use then row. */
export function calculationEndpointRow(x: BasisCalculation, c: number, r: number, row: number):
  { readonly element: number; readonly contributors: { readonly use: number; readonly row: number }[] } {
  const read = endpointReadOf(correctionOf(x, c), r);
  const u = read.union;
  const at = position(row, u.starts.length - 1);
  const out: { use: number; row: number }[] = [];
  for (let q = u.starts[at]!; q < u.starts[at + 1]!; q += 1) out.push({ use: read.first + u.demands[q]!, row: u.rows[q]! });
  return { element: read.projection.rowElements[at]!, contributors: out };
}

// ---------------------------------------------------------------------------------------------
// Inspection of source pointers (docs/alg2/4-15-source-pointers.md, "What a recipient can follow")

function sourceReadOf(k: CorrectionRun, r: unknown): SourceReadRun {
  return k.sourceReads[position(r, k.sourceReads.length)]!;
}

/**
 * Site `site` of test `test` at pair p of correction c: its kind, read from the checked plan, and
 * its hits in ascending order in its own domain, the empty list included. A matching hit is a
 * member of the pair's group (calculationMember); a pointer hit is a union row of the pair's source
 * read (calculationSourceRow).
 */
export function calculationSite(x: BasisCalculation, c: number, p: number, test: number, site: number): { readonly kind: SiteKind; readonly hits: number[] } {
  const k = correctionOf(x, c);
  const r = k.pairs[position(p, k.pairs.length)]!;
  const t = position(test, k.base.length - 1);
  const at = position(site, k.base[t + 1]! - k.base[t]!);
  return { kind: ruleSite(k.rule, t, at), hits: r.judged.hits[k.base[t]! + at]!.slice() };
}

export interface CalculationSourceUseFields {
  readonly correction: number;
  readonly instance: number;
  readonly instruction: number;
  /** Its source read within the correction and the local slot S. */
  readonly read: number;
  readonly slot: number;
  /** The slot position and its projected component. */
  readonly member: number;
  readonly component: number;
  /** The table position answering it and the size of that response. */
  readonly entry: number;
  readonly rows: number;
}
/** A source use of a correction. Any other use throws TypeError. */
export function calculationSourceUse(x: BasisCalculation, u: number): CalculationSourceUseFields {
  const s = stateOf(x);
  const at = position(u, s.useEntry.length);
  if (s.useKind[at] !== 3) throw new TypeError("not a source use: use calculationUse, calculationIncomingUse or calculationEndpointUse");
  const k = s.corrections[s.useRead[at]!]!;
  const member = s.useMember[at]!;
  return {
    correction: s.useRead[at]!, instance: k.instance, instruction: k.instruction, read: s.useKey[at]!, slot: k.S,
    member, component: k.components[0]![member]!, entry: s.useEntry[at]!, rows: k.sizes[at - k.first]!,
  };
}

/** The source reads of correction c, in first-need order. */
export function calculationSourceReads(x: BasisCalculation, c: number): number {
  return correctionOf(x, c).sourceReads.length;
}

export interface CalculationSourceReadFields {
  /** A fresh copy of the Ref n asked about. */
  readonly ref: Uint8Array;
  /** The local slot S, its projected components, and the read's global uses first .. first + width. */
  readonly slot: number;
  readonly components: number[];
  readonly first: number;
  readonly width: number;
  /** The global uses whose component answered with no row, in slot order. */
  readonly misses: number[];
  /** The keyed response union, its distinct rows and its contributor pairs. */
  readonly union: Value;
  readonly rows: number;
  readonly contributions: number;
  /** Every pair using it, in encounter order. */
  readonly pairs: number[];
}
/** Source read r of correction c. */
export function calculationSourceRead(x: BasisCalculation, c: number, r: number): CalculationSourceReadFields {
  const k = correctionOf(x, c);
  const read = sourceReadOf(k, r);
  const S = k.components[0]!;
  return {
    ref: copy(read.ref), slot: k.S, components: S.slice(), first: read.first, width: S.length, misses: read.misses.slice(),
    union: read.union.value, rows: read.union.starts.length - 1, contributions: read.union.demands.length, pairs: Array.from(read.pairs),
  };
}

/** Union row `row` of source read r: its Pointer and every contributor (global use, local row), by use then row. */
export function calculationSourceRow(x: BasisCalculation, c: number, r: number, row: number):
  { readonly pointer: Value; readonly contributors: { readonly use: number; readonly row: number }[] } {
  const read = sourceReadOf(correctionOf(x, c), r);
  const u = read.union;
  const at = position(row, u.starts.length - 1);
  const out: { use: number; row: number }[] = [];
  for (let q = u.starts[at]!; q < u.starts[at + 1]!; q += 1) out.push({ use: read.first + u.demands[q]!, row: u.rows[q]! });
  return { pointer: read.source.pointers[at]!, contributors: out };
}

/** Follow a local response row of global source use u back to its correction, source read and union row. */
export function calculationSourceContributor(x: BasisCalculation, u: number, row: number):
  { readonly correction: number; readonly read: number; readonly unionRow: number } {
  const s = stateOf(x);
  const at = position(u, s.useEntry.length);
  if (s.useKind[at] !== 3) throw new TypeError("expected a source use");
  const correction = s.useRead[at]!;
  const read = s.useKey[at]!;
  const rows = s.corrections[correction]!.sourceReads[read]!.unionRows[s.useMember[at]!]!;
  return { correction, read, unionRow: rows[position(row, rows.length)]! };
}
