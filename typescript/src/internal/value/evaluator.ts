// Shared-budget evaluators for program runs and Basis calculations: spec/alg2/07-relations.md and 14-basis.md.

import { RULE_LIMITS } from "../limits.ts";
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
    rules: (limits: unknown = RULE_LIMITS) => {
      const shared: RunBudget = { ...ruleBudget(limits), program: budget };
      return (rule: BoundRule) => endpointSession(openBound(rule), rule, shared);
    },
  };
}

export function calculationEvaluator(meter: ExpressionWork, limit: number, nodeLimit: number) {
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
    rules: (limits: RuleLimits) => calculationRules(budget, limits),
  };
}
