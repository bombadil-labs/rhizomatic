// Standalone sub-language test wrappers composed from live internal checkers, evaluators and rule internals.

import { Unimplemented, type Limits } from "../../src/limits.ts";
import type { ItemInspection, OperationRun, SummaryRun, Value, ValuesRun, ValueType } from "../../src/value.ts";
import { Budget, freshBudget } from "../../src/internal/budget.ts";
import { construct, open } from "../../src/internal/value/rep.ts";
import { checkType, Invalid } from "../../src/internal/value/construct.ts";
import { at, showType } from "../../src/internal/value/inspect.ts";
import { POINTER_TY, recordTy, SEED_TY } from "../../src/internal/value/types.ts";
import {
  type Binding, type CheckedExpression, type CheckedOperation, type CheckedSummary, type CheckedValues,
  CORRELATE_SITE, type Declarations, EXISTS_SITE, makeExpression, makeProgramContext, openExpression,
  openOperation, openSummary, openValues, type ParameterDeclaration, SITE_KINDS, type SiteKind,
} from "../../src/internal/value/plan.ts";
import {
  checkSyntax, Compile, compile, declared, isRowType, type RunExpressionResult,
} from "../../src/internal/value/expression.ts";
import { runProgramExpression } from "../../src/internal/value/evaluate.ts";
import { checkProgramOperation } from "../../src/internal/value/operation.ts";
import { runProgramOperation } from "../../src/internal/value/operation-run.ts";
import { checkProgramValues, runProgramValues } from "../../src/internal/value/relation.ts";
import { checkProgramSummary, runProgramSummary } from "../../src/internal/value/summary.ts";
import {
  bindProgramRule, type Bound, type BoundRule, type CheckedRule, openBound, openRule,
  type RuleDisposition, siteRelation,
} from "../../src/internal/value/rule.ts";
import {
  type CorrelateFound, type ExistsFound, judgeResolved, judgmentDisposition,
  newSession, openJudgment, type RuleJudgment,
} from "../../src/internal/value/judgment.ts";
type Judged = ReturnType<typeof openJudgment>;
import { type RuleRoot, ruleSiteRoot, ruleTestRoot, type RuleView } from "../../src/internal/value/rule-item.ts";
import { openSource, type SourcePointers } from "../../src/internal/value/source.ts";

const STANDALONE_CONTEXT = makeProgramContext(
  [],
  () => null,
  (x) => (x === null ? ({} as ValueType) : x as ValueType),
);

function standaloneDecls(parameters: unknown, budget: Budget): Declarations | null {
  let totalNodes = 0;
  const r = checkSyntax((b) => {
    const d = declared(b, parameters, false);
    totalNodes = b.used;
    return d;
  }, budget);
  if ("ok" in r) return null;
  return Object.freeze({ names: r.names, kinds: r.kinds, types: r.types, valueTypeNodes: totalNodes });
}

export type CheckExpressionResult =
  | { readonly ok: true; readonly expression: CheckedExpression }
  | { readonly ok: false; readonly reason: "invalid-program" };

export function expressionType(expression: CheckedExpression): ValueType {
  return showType(openExpression(expression).root.ty);
}

export function checkExpression(
  syntax: unknown,
  row: ValueType | undefined,
  parameters: readonly ParameterDeclaration[],
  limits?: Limits,
): CheckExpressionResult {
  const budget = freshBudget(limits);
  return checkSyntax((b) => {
    const rowTy = row === undefined ? undefined : checkType(b, row, 1);
    if (rowTy !== undefined && !isRowType(rowTy)) throw new Invalid();
    const decls = declared(b, parameters, false);
    const root = compile(new Compile(b, rowTy, decls), syntax, 1);
    return { ok: true, expression: makeExpression(root, rowTy, decls) };
  }, budget);
}

export function runExpression(
  expression: CheckedExpression,
  row: Value | undefined,
  bindings: readonly Binding[],
  limits?: Limits,
): RunExpressionResult {
  return runProgramExpression(expression, row, bindings, freshBudget(limits));
}

export type CheckOperationResult =
  | { readonly ok: true; readonly operation: CheckedOperation }
  | { readonly ok: false; readonly reason: "invalid-program" };

export type RunOperationResult =
  | { readonly ok: true; readonly run: OperationRun }
  | { readonly ok: false; readonly reason: "invalid-binding" }
  | { readonly ok: false; readonly reason: "ambiguous" };

export function operationType(operation: CheckedOperation): ValueType {
  return showType(openOperation(operation).result);
}

export function checkOperation(
  item: unknown,
  parameters: readonly ParameterDeclaration[],
  limits?: Limits,
): CheckOperationResult {
  const budget = freshBudget(limits);
  const decls = standaloneDecls(parameters, budget);
  if (decls === null) return { ok: false, reason: "invalid-program" };
  return checkProgramOperation(item, decls, STANDALONE_CONTEXT, budget);
}

export function runOperation(
  operation: CheckedOperation,
  bindings: readonly Binding[],
  limits?: Limits,
): RunOperationResult {
  return runProgramOperation(operation, bindings, freshBudget(limits));
}

export type CheckValuesResult =
  | { readonly ok: true; readonly values: CheckedValues }
  | { readonly ok: false; readonly reason: "invalid-program" };

export type RunValuesResult =
  | { readonly ok: true; readonly run: ValuesRun }
  | { readonly ok: false; readonly reason: "invalid-binding" };

export function valuesType(values: CheckedValues): ValueType {
  return showType(openValues(values).result);
}

export function checkValues(
  item: unknown,
  parameters: readonly ParameterDeclaration[],
  limits?: Limits,
): CheckValuesResult {
  const budget = freshBudget(limits);
  const decls = standaloneDecls(parameters, budget);
  if (decls === null) return { ok: false, reason: "invalid-program" };
  return checkProgramValues(item, decls, STANDALONE_CONTEXT, budget);
}

export function runValues(
  values: CheckedValues,
  bindings: readonly Binding[],
  limits?: Limits,
): RunValuesResult {
  return runProgramValues(values, bindings, freshBudget(limits));
}

export type CheckSummaryResult =
  | { readonly ok: true; readonly summary: CheckedSummary }
  | { readonly ok: false; readonly reason: "invalid-program" };

export type RunSummaryResult =
  | { readonly ok: true; readonly run: SummaryRun }
  | { readonly ok: false; readonly reason: "invalid-binding" };

export function summaryType(summary: CheckedSummary): ValueType {
  return showType(openSummary(summary).result);
}

export function checkSummary(
  item: unknown,
  parameters: readonly ParameterDeclaration[],
  limits?: Limits,
): CheckSummaryResult {
  const budget = freshBudget(limits);
  const decls = standaloneDecls(parameters, budget);
  if (decls === null) return { ok: false, reason: "invalid-program" };
  return checkProgramSummary(item, decls, STANDALONE_CONTEXT, budget);
}

export function runSummary(
  summary: CheckedSummary,
  bindings: readonly Binding[],
  limits?: Limits,
): RunSummaryResult {
  return runProgramSummary(summary, bindings, freshBudget(limits));
}

export type BindRuleResult =
  | { readonly ok: true; readonly rule: BoundRule }
  | { readonly ok: false; readonly reason: "invalid-binding" };

export function bindRule(plan: CheckedRule, bindings: readonly Binding[]): BindRuleResult {
  const p = openRule(plan);
  if (p.operands.length > 0) return { ok: false, reason: "invalid-binding" };
  return bindProgramRule(plan, bindings, []);
}

export function ruleParameter(rule: BoundRule, position: number): Value {
  return at(openBound(rule).values, position);
}

export interface JudgmentFields {
  readonly disposition: RuleDisposition;
  readonly winner: number | null;
  readonly tests: boolean[];
  readonly entries: number;
}

export interface SiteFields {
  readonly matched: boolean;
  readonly witnesses: number[];
}

export interface ExistsFields {
  readonly relation: string;
  readonly position: number;
  readonly rows: Value;
  readonly key: Value;
  readonly group: number[];
  readonly hits: number[];
}

export interface CorrelateFields {
  readonly relation: string;
  readonly position: number;
  readonly rows: Value;
  readonly source: SourcePointers;
  readonly sources: number;
  readonly size: number;
  readonly combinations: [number, number][];
}

export interface CorrelatePointerFields {
  readonly key: Value;
  readonly group: number[];
  readonly hits: number[];
}

export function judgeRule(
  rule: BoundRule,
  pair: Value,
  group: readonly Value[],
  limits?: Limits,
): RuleJudgment {
  const bound = openBound(rule);
  if (bound.plan.pointers) {
    throw new Unimplemented("a rule with a pointer or correlate form needs a prepared source input: use judgeWithSource");
  }
  return judgeResolved(bound, rule, pair, group, freshBudget(limits), null, newSession(bound.plan));
}

export function judgeWithSource(
  rule: BoundRule,
  pair: Value,
  group: readonly Value[],
  source: SourcePointers | null,
  limits?: Limits,
): RuleJudgment {
  const bound = openBound(rule);
  return judgeResolved(bound, rule, pair, group, freshBudget(limits), source, newSession(bound.plan));
}

export function inspectJudgment(judgment: RuleJudgment): JudgmentFields {
  const j = openJudgment(judgment);
  return {
    disposition: judgmentDisposition(judgment),
    winner: j.winner < 0 ? null : j.winner,
    tests: [...j.outcomes],
    entries: j.group.length,
  };
}

export function judgmentTest(judgment: RuleJudgment, test: number): boolean {
  return at(openJudgment(judgment).outcomes, test);
}

function judgedSite(judgment: RuleJudgment, test: number, site: number) {
  const j = openJudgment(judgment);
  const plan = j.bound.plan;
  const x = at(at(plan.sites, test), site);
  const flat = plan.base[test]! + site;
  return { j, plan, x, found: j.exists[flat]!, hits: j.hits[flat]! };
}

function boundRelation(b: Bound, relation: number): Value {
  const n = b.plan.decls.names.length;
  return relation < n ? b.values[relation]! : b.relations[relation - n]!;
}

function groupRows(index: ExistsFound["index"], group: number): number[] {
  return group < 0 ? [] : index.sorted.slice(index.starts[group]!, index.starts[group + 1]!);
}

export function judgmentSite(judgment: RuleJudgment, test: number, site: number): SiteFields {
  const { hits } = judgedSite(judgment, test, site);
  return { matched: hits.length > 0, witnesses: [...hits] };
}

export function judgmentExists(judgment: RuleJudgment, test: number, site: number): ExistsFields | null {
  const { j, plan, x, found, hits } = judgedSite(judgment, test, site);
  if (x.kind !== EXISTS_SITE) return null;
  const { index, key, group } = found as ExistsFound;
  const g = siteRelation(plan, x.relation);
  return {
    relation: g.name,
    position: g.position,
    rows: boundRelation(j.bound, x.relation),
    key: construct(x.left!.ty, key),
    group: groupRows(index, group),
    hits: [...hits],
  };
}

function relationRow(
  judgment: RuleJudgment, test: number, site: number, position: number, kind: number,
): { readonly row: Value; readonly key: Value } {
  const { plan, x, found } = judgedSite(judgment, test, site);
  if (x.kind !== kind) throw new TypeError(`that site is not ${kind === EXISTS_SITE ? "an exists" : "a correlate"} site`);
  const { index } = found;
  const row = at(index.rows, position);
  const rowTy = siteRelation(plan, x.relation).row;
  return { row: construct(rowTy, row), key: construct(x.left!.ty, index.keys[position]!) };
}

export function judgmentExistsRow(
  judgment: RuleJudgment, test: number, site: number, position: number,
): { readonly row: Value; readonly key: Value } {
  return relationRow(judgment, test, site, position, EXISTS_SITE);
}

export function judgmentCorrelate(judgment: RuleJudgment, test: number, site: number): CorrelateFields | null {
  const { j, plan, x, found: kept, hits } = judgedSite(judgment, test, site);
  if (x.kind !== CORRELATE_SITE) return null;
  const found = kept as CorrelateFound;
  const combinations: [number, number][] = [];
  for (const i of hits) {
    for (let y = found.starts[i]!; y < found.starts[i + 1]!; y += 1) combinations.push([i, found.positions[y]!]);
  }
  const g = siteRelation(plan, x.relation);
  return {
    relation: g.name,
    position: g.position,
    rows: boundRelation(j.bound, x.relation),
    source: j.source!,
    sources: found.keys.length,
    size: found.index.rows.length,
    combinations,
  };
}

export function judgmentCorrelatePointer(judgment: RuleJudgment, test: number, site: number, index: number): CorrelatePointerFields {
  const { x, found: kept } = judgedSite(judgment, test, site);
  if (x.kind !== CORRELATE_SITE) throw new TypeError("that site is not a correlate site");
  const found = kept as CorrelateFound;
  const key = at(found.keys, index);
  return {
    key: construct(x.left!.ty, key),
    group: groupRows(found.index, found.groups[index]!),
    hits: Array.from(found.positions.subarray(found.starts[index]!, found.starts[index + 1]!)),
  };
}

export function judgmentCorrelateRow(
  judgment: RuleJudgment, test: number, site: number, position: number,
): { readonly row: Value; readonly key: Value } {
  return relationRow(judgment, test, site, position, CORRELATE_SITE);
}

export function judgmentEntry(judgment: RuleJudgment, index: number): Value {
  return at(openJudgment(judgment).group, index);
}

export function judgmentSiteKind(judgment: RuleJudgment, test: number, site: number): SiteKind {
  const p = openJudgment(judgment).bound.plan;
  at(at(p.sites, test), site);
  return SITE_KINDS[p.kinds[p.base[test]! + site]!]!;
}

export function judgmentSource(judgment: RuleJudgment): SourcePointers | null {
  return openJudgment(judgment).source;
}

export function judgmentPair(judgment: RuleJudgment): Value {
  return openJudgment(judgment).pair;
}

export function judgmentRule(judgment: RuleJudgment): BoundRule {
  return openJudgment(judgment).rule;
}

function judgmentView(j: Judged): RuleView {
  const group = j.group;
  return {
    plan: j.bound.plan, params: j.bound.params, pair: open(j.pair).payload, members: group.length, member: (m) => open(group[m]).payload,
    sources: j.source === null ? null : openSource(j.source).pointers, hits: j.hits, exists: j.exists,
    correction: null, pairPosition: null, instance: null, instruction: null,
  };
}

export function judgmentTestItems(judgment: RuleJudgment, test: number, limits?: Limits): ItemInspection<"rule"> {
  const j = openJudgment(judgment);
  return ruleTestRoot(judgmentView(j), test, freshBudget(limits).limits);
}

export function judgmentSiteItems(
  judgment: RuleJudgment, test: number, site: number, root: RuleRoot, coordinates: readonly number[],
  limits?: Limits,
): ItemInspection<"rule"> | null {
  const j = openJudgment(judgment);
  return ruleSiteRoot(judgmentView(j), test, site, root, coordinates, freshBudget(limits).limits);
}

const POINTERS_ROW_TY = recordTy(["key", "value"], [SEED_TY, POINTER_TY]);

export interface SourceFields {
  readonly ref: Value;
  readonly rows: Value;
  readonly count: number;
}

export function isSourcePointers(x: unknown): x is SourcePointers {
  try {
    openSource(x);
    return true;
  } catch {
    return false;
  }
}

export function inspectSource(source: SourcePointers): SourceFields {
  const s = openSource(source);
  return { ref: s.ref, rows: s.rows, count: s.payloads.length };
}

export function sourcePointer(source: SourcePointers, index: number): Value {
  return construct(POINTER_TY, at(openSource(source).pointers, index));
}

export function sourceRow(source: SourcePointers, index: number): Value {
  return construct(POINTERS_ROW_TY, at(openSource(source).payloads, index));
}
