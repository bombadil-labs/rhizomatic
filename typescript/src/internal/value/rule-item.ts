// Links from one check inside a correction rule to its items: spec/alg2/08-discovery.md §§3–4.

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

// ---------------------------------------------------------------------------------------------
// Which check failed? docs/alg2/3-55-rule-items.md: the List and Set item links of one evaluation
// inside a correction rule, started from a decision.
//
// On execution the handle is the decision's RuleJudgment (correctionJudgment of ./correct.ts, or a
// supplied judgment of judgeRule or judgeWithSource); on a successful Basis calculation it is the
// correction and pair in the numbering of calculationPair (calculationTestItems and
// calculationSiteItems of ./calculation.ts). Both paths share the two preparations below.
//
//   judgmentTestItems(judgment, test, meter?, limits?)
//     The outer expression of test `test`. Its matching, pointer, exists and correlate forms are Bool
//     leaves that read the stored outcome of their site (whether it has any hit); no site row is
//     revisited. The expression still follows its usual choice of arms, also for a test after the
//     winner.
//   judgmentSiteItems(judgment, test, site, root, coordinates, meter?, limits?)
//     One root of site `site`, numbered among all four kinds of that test in tree order, on the row
//     its form actually saw. Coordinates count from zero, in this order:
//       matching   "predicate"  [m]     incoming member m of the pair's group, in its Pointer order;
//       pointer    "predicate"  [i]     row i of the source union (the prepared input's typed order);
//       exists     "E"          []      the pair; "F" [j] grant j; "predicate" [j] grant j in the
//                                       pair's group;
//       correlate  "E"          [i]     source union row i; "F" [j] grant j; "predicate" [i, j]
//                                       grant j in the group of row i.
//     A grant is any row of the site's earlier operand relation, by its full relation position j. E
//     and F are separate roots. E opens on a miss too. F belongs to the site's one index in this
//     rule session or correction instance, so any judgment using that index opens it, for a row no
//     key requested and for an empty source alike.
//
// Checks, in order: the handle (TypeError), the meter (an ExpressionWork, TypeError), the limits
// (a lowering of RULE_LIMITS, TypeError), on a calculation the correction and pair (RangeError),
// then the test and site (RangeError), the root ("E", "F" or "predicate", and one the form has:
// TypeError), the coordinates (an array of the form's arity: TypeError) and each coordinate in the
// order above (RangeError). Both i and j are checked before membership is decided. A predicate
// coordinate j in range but outside the equal group returns null with no evaluation and no charge:
// the predicate never ran there. A predicate that ran and rejected its input opens normally;
// matching and pointer predicates ran on every row of their own domain.
//
// Each preparation is one bounded evaluation of the selected root under fresh rule allowances of
// steps, comparison components (Set constructors draw on the same allowance as ordinary
// comparisons) and arithmetic units, whatever any meter or earlier preparation used. The meter,
// fresh or the caller's own, counts only the work of that evaluation; the run, judgment and
// calculation charges stay as they were. The environment is the one the judgment used: the pair
// (resolved endpoint fields included), the member, source row or grant, and the value bindings of
// this instance, holes of a sparse calculation root left as holes. Nothing else runs: no host call,
// decoding, standing, other judgment, index construction or sibling site. Membership is one read of
// the index's group number for j against the group the judgment stored for the pair or row i; no
// group, hit list, operand or other pair is scanned.
//
// The result is a sealed ItemInspection of operation "rule": its root ("test", "E", "F" or
// "predicate"), position (the test), test, ruleSite, form and coordinates(), and on a calculation
// its correction, pair and the correction's instance and instruction. Its sites are every List and
// Set constructor of the selected root's own tree in preorder, reached or not, with paths relative
// to that root; equal siblings and nested sites stay apart. An unchosen arm leaves its constructors
// unreached; an evaluated empty one is reached with no elements; a root without constructors has
// count 0; a predicate outside the group gives null.
//
// Storage outside the counters: one Int32Array of group numbers per index (one integer per indexed
// row, written once while building it), per calculated pair one record holding its bound parameters
// and source rows by reference, and per preparation the 3.52 trace and site records of the selected
// root's tree and one environment of at most three fields.

/** A site's root of slice 3.55. */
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

/** The meter and the fresh allowances of one preparation, checked in that order. */
export function ruleInspectionBudget(meter: unknown, limits: unknown): { readonly meter: ExpressionWork; readonly limits: RunBudget } {
  if (!(meter instanceof ExpressionWork)) throw new TypeError("the meter must be an ExpressionWork");
  ExpressionWork.valueMeter(meter);
  return { meter, limits: ruleBudget(limits) };
}

/** A fresh copy of a checked allowance for one preparation, with fresh conversion octets. */
const freshRuleBudget = (b: RunBudget): RunBudget => ({
  steps: b.steps, components: b.components, units: b.units, ceiling: b.ceiling, octets: MAX_CONVERSION_OCTETS,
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

/**
 * The item links of the outer expression of one test of a judgment (see the comment above). A
 * forged or proxied judgment, a meter that is not an ExpressionWork or limits that are not a
 * lowering throw TypeError; a test outside the rule throws RangeError. A local limit throws
 * ExecutionLimit.
 */
export function judgmentTestItems(
  judgment: RuleJudgment, test: number, meter: ExpressionWork = new ExpressionWork(), limits: RuleLimits = RULE_LIMITS,
): ItemInspection<"rule"> {
  const j = openJudgment(judgment);
  const b = ruleInspectionBudget(meter, limits);
  return ruleTestRoot(judgmentView(j), test, b.meter, b.limits);
}

/**
 * The item links of one root of one site of a judgment on the row its form saw (see the comment
 * above), or null for a predicate coordinate outside the equal group. Errors as judgmentTestItems,
 * then the site (RangeError), the root (TypeError), the coordinates' arity (TypeError) and each
 * coordinate (RangeError).
 */
export function judgmentSiteItems(
  judgment: RuleJudgment, test: number, site: number, root: RuleRoot, coordinates: readonly number[],
  meter: ExpressionWork = new ExpressionWork(), limits: RuleLimits = RULE_LIMITS,
): ItemInspection<"rule"> | null {
  const j = openJudgment(judgment);
  const b = ruleInspectionBudget(meter, limits);
  return ruleSiteRoot(judgmentView(j), test, site, root, coordinates, b.meter, b.limits);
}
