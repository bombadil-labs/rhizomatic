// The evaluators that share one budget across a program run or a Basis calculation:
// spec/alg2/07-relations.md and 14-basis.md.

import { RULE_LIMITS } from "../limits.ts";
import { requireCalculationKey } from "../calculation.ts";
import type { ExpressionWork } from "./work.ts";
import { MAX_CONVERSION_OCTETS, type ProgramOccurrences, type RunBudget } from "./budget.ts";
import type {
  Binding, CheckedExpression, CheckedOperation, CheckedSummary, CheckedValues,
} from "./plan.ts";
import { runProgramExpression } from "./evaluate.ts";
import { runProgramOperation } from "./operation-run.ts";
import { runProgramValues } from "./relation.ts";
import { runProgramSummary } from "./summary.ts";
import { type BoundRule, openBound, ruleBudget, type RuleLimits } from "./rule.ts";
import { endpointSession } from "./rule-session.ts";
import { calculationRules } from "./basis-rule.ts";

/** Keep the shared step count private. No caller-supplied object is read while evaluating a node. */
export function programEvaluator(meter: ExpressionWork, limit: number, nodeLimit: number) {
  if (!Number.isSafeInteger(limit) || limit < 0) throw new TypeError("invalid program occurrence limit");
  if (!Number.isSafeInteger(nodeLimit) || nodeLimit < 0) throw new TypeError("invalid program result node limit");
  const budget: ProgramOccurrences = { limit, remaining: limit, nodeLimit, nodes: nodeLimit, octets: MAX_CONVERSION_OCTETS };
  return {
    get remaining() { return budget.remaining; },
    /** The result nodes left for expand, join, attach and summarize in this run. */
    get nodes() { return budget.nodes; },
    argument: (x: CheckedExpression, bindings: readonly Binding[]) =>
      runProgramExpression(x, undefined, bindings, meter, budget),
    operation: (op: CheckedOperation, bindings: readonly Binding[]) =>
      runProgramOperation(op, bindings, meter, budget),
    values: (v: CheckedValues, bindings: readonly Binding[]) =>
      runProgramValues(v, bindings, meter, budget),
    summary: (s: CheckedSummary, bindings: readonly Binding[]) =>
      runProgramSummary(s, bindings, meter, budget),
    /**
     * The rule sessions of one run (docs/alg2/3-46-handoff.md, "Work"): one private allowance of rule
     * steps, comparison components and arithmetic units for every correction of the run, across
     * calls, as startSharedRules gives. Each executed rule step also spends one of the run's executed
     * expression occurrences, so the remaining run allowance is the ceiling of every judgment.
     */
    rules: (limits: unknown = RULE_LIMITS) => {
      const shared: RunBudget = { ...ruleBudget(limits), program: budget };
      return (rule: BoundRule) => endpointSession(openBound(rule), rule, shared);
    },
  };
}

/**
 * The evaluator of one Basis calculation (docs/alg2/4-12-calculation.md): programEvaluator's one
 * shared budget of executed occurrences and result nodes, plus `sparse` entries for the root of
 * a calculation, whose value parameters absent from the Basis stay unbound. A sparse entry checks
 * every supplied binding exactly as the ordinary one does (unknown, duplicate or mistyped entries
 * refuse invalid-binding) and refuses unless every parameter reference of the checked item, in
 * every arm, is bound: nothing is filled in, and a run's bindings() lists only what was bound.
 * Only the calculation holds the key.
 */
export function calculationEvaluator(key: unknown, meter: ExpressionWork, limit: number, nodeLimit: number) {
  requireCalculationKey(key);
  if (!Number.isSafeInteger(limit) || limit < 0) throw new TypeError("invalid program occurrence limit");
  if (!Number.isSafeInteger(nodeLimit) || nodeLimit < 0) throw new TypeError("invalid program result node limit");
  const budget: ProgramOccurrences = { limit, remaining: limit, nodeLimit, nodes: nodeLimit, octets: MAX_CONVERSION_OCTETS };
  return {
    get remaining() { return budget.remaining; },
    get nodes() { return budget.nodes; },
    argument: (x: CheckedExpression, bindings: readonly Binding[], sparse: boolean) =>
      runProgramExpression(x, undefined, bindings, meter, budget, sparse),
    operation: (op: CheckedOperation, bindings: readonly Binding[], sparse: boolean) =>
      runProgramOperation(op, bindings, meter, budget, sparse),
    values: (v: CheckedValues, bindings: readonly Binding[], sparse: boolean) =>
      runProgramValues(v, bindings, meter, budget, sparse),
    summary: (s: CheckedSummary, bindings: readonly Binding[], sparse: boolean) =>
      runProgramSummary(s, bindings, meter, budget, sparse),
    /**
     * The correction rules of the calculation (docs/alg2/4-13-incoming.md): one private allowance
     * of rule steps, comparison components and arithmetic units across every pair and correction,
     * each rule step also spending one of the calculation's executed occurrences. See
     * calculationRules. Call once per calculation.
     */
    rules: (limits: RuleLimits) => calculationRules(budget, limits),
  };
}
