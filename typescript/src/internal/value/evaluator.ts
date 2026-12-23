// Shared-budget evaluators for program runs and Basis calculations: spec/alg2/07-relations.md and 14-basis.md.

import { Budget } from "../budget.ts";
import type {
  Binding, CheckedExpression, CheckedOperation, CheckedSummary, CheckedValues,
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
    argument: (x: CheckedExpression, bindings: readonly Binding[]) =>
      runProgramExpression(x, undefined, bindings, budget),
    operation: (op: CheckedOperation, bindings: readonly Binding[]) =>
      runProgramOperation(op, bindings, budget),
    values: (v: CheckedValues, bindings: readonly Binding[]) =>
      runProgramValues(v, bindings, budget),
    summary: (s: CheckedSummary, bindings: readonly Binding[]) =>
      runProgramSummary(s, bindings, budget),
    rules: () => (rule: BoundRule) => endpointSession(openBound(rule), rule, budget),
  };
}

export function calculationEvaluator(budget: Budget) {
  return {
    budget,
    argument: (x: CheckedExpression, bindings: readonly Binding[], sparse: boolean) =>
      runProgramExpression(x, undefined, bindings, budget, sparse),
    operation: (op: CheckedOperation, bindings: readonly Binding[], sparse: boolean) =>
      runProgramOperation(op, bindings, budget, sparse),
    values: (v: CheckedValues, bindings: readonly Binding[], sparse: boolean) =>
      runProgramValues(v, bindings, budget, sparse),
    summary: (s: CheckedSummary, bindings: readonly Binding[], sparse: boolean) =>
      runProgramSummary(s, bindings, budget, sparse),
    rules: () => calculationRules(budget),
  };
}
