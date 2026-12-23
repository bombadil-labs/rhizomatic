// Shared-budget evaluators for program runs and Basis calculations: spec/alg2/07-relations.md and 14-basis.md.

import { Budget } from "../budget.ts";
import type {
  Binding, CheckedExpression, CheckedOperation, CheckedSummary, CheckedValues, SharedBindings,
} from "./plan.ts";
import { runProgramExpression } from "./evaluate.ts";
import { runProgramOperation } from "./operation-run.ts";
import { runProgramValues } from "./relation.ts";
import { runProgramSummary } from "./summary.ts";
import { type BoundRule, openBound } from "./rule.ts";
import { endpointSession } from "./rule-session.ts";
import { calculationRules } from "./basis-rule.ts";

export function programEvaluator(budget: Budget) {
  return {
    budget,
    argument: (x: CheckedExpression, bindings: readonly Binding[] | SharedBindings) =>
      runProgramExpression(x, undefined, bindings, budget),
    operation: (op: CheckedOperation, bindings: readonly Binding[] | SharedBindings, relations?: readonly Binding[]) =>
      runProgramOperation(op, bindings, budget, false, relations),
    values: (v: CheckedValues, bindings: readonly Binding[] | SharedBindings) =>
      runProgramValues(v, bindings, budget),
    summary: (s: CheckedSummary, bindings: readonly Binding[] | SharedBindings, relations?: readonly Binding[]) =>
      runProgramSummary(s, bindings, budget, false, relations),
    rules: () => (rule: BoundRule) => endpointSession(openBound(rule), rule, budget),
  };
}

export function calculationEvaluator(budget: Budget) {
  return {
    budget,
    argument: (x: CheckedExpression, bindings: readonly Binding[] | SharedBindings, sparse: boolean) =>
      runProgramExpression(x, undefined, bindings, budget, sparse),
    operation: (op: CheckedOperation, bindings: readonly Binding[] | SharedBindings, sparse: boolean, relations?: readonly Binding[]) =>
      runProgramOperation(op, bindings, budget, sparse, relations),
    values: (v: CheckedValues, bindings: readonly Binding[] | SharedBindings, sparse: boolean) =>
      runProgramValues(v, bindings, budget, sparse),
    summary: (s: CheckedSummary, bindings: readonly Binding[] | SharedBindings, sparse: boolean, relations?: readonly Binding[]) =>
      runProgramSummary(s, bindings, budget, sparse, relations),
    rules: () => calculationRules(budget),
  };
}
