// Provenance links from correction rule checks to items: spec/alg2/08-discovery.md §§3–4.

import { RULE_LIMITS } from "../limits.ts";
import { open, type P } from "./rep.ts";
import { ExpressionWork } from "./work.ts";
import { MAX_CONVERSION_OCTETS, type RunBudget } from "./budget.ts";
import { isPosition } from "./inspect.ts";
import { EXISTS_SITE, MATCHING_SITE, type Node, POINTER_SITE, SITE_KINDS } from "./plan.ts";
import { evaluate, type Traced } from "./evaluate.ts";
import { inspectionOf, type ItemInspection } from "./item.ts";
import { ruleBudget, type RuleLimits, type RulePlan } from "./rule.ts";
import { openSource } from "./source.ts";
import {
  type CorrelateFound, type ExistsFound, type Judged, openJudgment, type RuleJudgment,
} from "./judgment.ts";

export type RuleRoot = "E" | "F" | "predicate";

/** What one judgment, executed or calculated, gives a rule inspection. Everything is borrowed. */
export interface RuleView {
  readonly plan: RulePlan;
  readonly params: readonly P[];
  readonly pair: P;
  /** Distinct incoming members and member m's Pointer payload. */
  readonly members: number;
  member(m: number): P;
  /** The Pointer payloads of the source union, or null for a rule without pointer or correlate site. */
  readonly sources: readonly (readonly P[])[] | null;
  readonly hits: readonly (readonly number[])[];
  readonly exists: readonly (ExistsFound | CorrelateFound | null)[];
  readonly correction: number | null;
  readonly pairPosition: number | null;
  readonly instance: number | null;
  readonly instruction: number | null;
}

export function ruleInspectionBudget(meter: unknown, limits: unknown): { readonly meter: ExpressionWork; readonly limits: RunBudget } {
  if (!(meter instanceof ExpressionWork)) throw new TypeError("the meter must be an ExpressionWork");
  ExpressionWork.valueMeter(meter);
  return { meter, limits: ruleBudget(limits) };
}

/** A fresh copy of a checked allowance for one preparation, with fresh conversion octets. */
const freshRuleBudget = (b: RunBudget): RunBudget => ({
  steps: b.steps, components: b.components, units: b.units, ceiling: b.ceiling, octets: MAX_CONVERSION_OCTETS,
  comparisonOctets: b.comparisonOctets,
});

export function ruleTestRoot(v: RuleView, test: unknown, meter: ExpressionWork, limits: RunBudget): ItemInspection<"rule"> {
  const plan = v.plan;
  if (!isPosition(test) || test >= plan.roots.length) throw new RangeError("no test at that position");
  const matches: boolean[] = [];
  for (let k = plan.base[test]!; k < plan.base[test + 1]!; k += 1) matches.push(v.hits[k]!.length > 0);
  const root = plan.roots[test]!;
  const budget = freshRuleBudget(limits);
  const trace = new Map<Node, Traced>();
  evaluate({ row: v.pair, params: v.params, locals: [], xm: meter, budget, arithmetic: budget, matches, trace }, root);
  return inspectionOf("rule", "test", test, null, null, placeOf(v), root, trace, Object.freeze({
    test, site: null, form: null, coordinates: Object.freeze([]), correction: v.correction, pair: v.pairPosition,
  }));
}

const placeOf = (v: RuleView) => (v.instance === null ? null : { instance: v.instance, instruction: v.instruction!, name: null });

/** The arity of each root of each form, in SITE_KINDS order; -1 where the form has no such root. */
const RULE_ARITY: Readonly<Record<RuleRoot, readonly number[]>> = Object.freeze({
  E: Object.freeze([-1, -1, 0, 1]),
  F: Object.freeze([-1, -1, 1, 1]),
  predicate: Object.freeze([1, 1, 1, 2]),
});

export function ruleSiteRoot(
  v: RuleView, test: unknown, site: unknown, root: unknown, coordinates: unknown, meter: ExpressionWork, limits: RunBudget,
): ItemInspection<"rule"> | null {
  const plan = v.plan;
  if (!isPosition(test) || test >= plan.roots.length) throw new RangeError("no test at that position");
  const own = plan.sites[test]!;
  if (!isPosition(site) || site >= own.length) throw new RangeError("no site at that position");
  const x = own[site]!;
  const flat = plan.base[test]! + site;
  if (root !== "E" && root !== "F" && root !== "predicate") throw new TypeError("the root must be E, F or predicate");
  const arity = RULE_ARITY[root][x.kind]!;
  if (arity < 0) throw new TypeError(`a ${SITE_KINDS[x.kind]} site has no key ${root}`);
  if (!Array.isArray(coordinates)) throw new TypeError("the coordinates must be an array");
  const count: unknown = coordinates.length;
  if (count !== arity) throw new TypeError(`${SITE_KINDS[x.kind]} ${root} takes ${arity} coordinate${arity === 1 ? "" : "s"}`);
  // Read and validate each coordinate once, before touching the next one.
  const c: readonly unknown[] = coordinates;
  const found = v.exists[flat];
  const sourceRow = (i: unknown): number => {
    const n = v.sources === null ? 0 : v.sources.length;
    if (!isPosition(i) || i >= n) throw new RangeError("no source union row at that position");
    return i;
  };
  const grant = (j: unknown): number => {
    if (!isPosition(j) || j >= found!.index.rows.length) throw new RangeError("no grant at that position");
    return j;
  };
  let row: P;
  let node: Node;
  let coords: number[];
  if (x.kind === MATCHING_SITE) {
    const m = c[0];
    if (!isPosition(m) || m >= v.members) throw new RangeError("no incoming member at that position");
    coords = [m];
    row = Object.freeze<P[]>([v.member(m), v.pair]);
    node = x.predicate;
  } else if (x.kind === POINTER_SITE) {
    const i = sourceRow(c[0]);
    coords = [i];
    row = Object.freeze<P[]>([v.sources![i]!, v.pair]);
    node = x.predicate;
  } else if (root === "F") {
    const j = grant(c[0]);
    coords = [j];
    row = found!.index.rows[j]!;
    node = x.right!;
  } else if (x.kind === EXISTS_SITE) {
    if (root === "E") {
      coords = [];
      row = v.pair;
      node = x.left!;
    } else {
      const j = grant(c[0]);
      const g = (found as ExistsFound).group;
      if (g < 0 || found!.index.groupOf[j] !== g) return null;
      coords = [j];
      row = Object.freeze<P[]>([found!.index.rows[j]!, v.pair]);
      node = x.predicate;
    }
  } else if (root === "E") {
    const i = sourceRow(c[0]);
    coords = [i];
    row = Object.freeze<P[]>([v.sources![i]!, v.pair]);
    node = x.left!;
  } else {
    const i = sourceRow(c[0]);
    const j = grant(c[1]);
    const g = (found as CorrelateFound).groups[i]!;
    if (g < 0 || found!.index.groupOf[j] !== g) return null;
    coords = [i, j];
    row = Object.freeze<P[]>([found!.index.rows[j]!, v.sources![i]!, v.pair]);
    node = x.predicate;
  }
  const budget = freshRuleBudget(limits);
  const trace = new Map<Node, Traced>();
  evaluate({ row, params: v.params, locals: [], xm: meter, budget, arithmetic: budget, trace }, node);
  return inspectionOf("rule", root, test, null, null, placeOf(v), node, trace, Object.freeze({
    test, site, form: SITE_KINDS[x.kind]!, coordinates: Object.freeze(coords), correction: v.correction, pair: v.pairPosition,
  }));
}

/** The view of an executed or supplied judgment: its bound parameters, pair, group and prepared source. */
function judgmentView(j: Judged): RuleView {
  const group = j.group;
  return {
    plan: j.bound.plan, params: j.bound.params, pair: open(j.pair).payload, members: group.length, member: (m) => open(group[m]).payload,
    sources: j.source === null ? null : openSource(j.source).pointers, hits: j.hits, exists: j.exists,
    correction: null, pairPosition: null, instance: null, instruction: null,
  };
}

export function judgmentTestItems(
  judgment: RuleJudgment, test: number, meter: ExpressionWork = new ExpressionWork(), limits: RuleLimits = RULE_LIMITS,
): ItemInspection<"rule"> {
  const j = openJudgment(judgment);
  const b = ruleInspectionBudget(meter, limits);
  return ruleTestRoot(judgmentView(j), test, b.meter, b.limits);
}

export function judgmentSiteItems(
  judgment: RuleJudgment, test: number, site: number, root: RuleRoot, coordinates: readonly number[],
  meter: ExpressionWork = new ExpressionWork(), limits: RuleLimits = RULE_LIMITS,
): ItemInspection<"rule"> | null {
  const j = openJudgment(judgment);
  const b = ruleInspectionBudget(meter, limits);
  return ruleSiteRoot(judgmentView(j), test, site, root, coordinates, b.meter, b.limits);
}
