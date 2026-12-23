// Public surface for typed values, row expressions, relation operations and correction rules: spec/alg2/01-values.md, 05-typed-bytes.md, 07-relations.md and 08-discovery.md.

export { type ScalarKind, Value, type ValueInput, type ValueType } from "./internal/value/rep.ts";
export { type MakeResult, makeValue } from "./internal/value/construct.ts";
export {
  type CompareResult, compareValues, hasType, inspectValue, isRecordValue, isValue, memberOf,
  type MemberResult, type Ordering, sameType,
} from "./internal/value/inspect.ts";
export {
  type DecodePairResult, decodeValue, decodeValuePair, type DecodeValueResult, type EncodedPair,
  type EncodedValue, encodeValue, encodeValuePair, type PairDecodeRefusal,
  type ValueDecodeRefusal,
} from "./internal/value/bytes.ts";
export {
  type Binding, CheckedExpression, CheckedOperation, CheckedSummary, CheckedValues,
  type ExpansionKind, type MatchMode, type OperationKind, type OrderDirection,
  type ParameterDeclaration, type ParameterKind, type ReducerTag, type SiteKind,
} from "./internal/value/plan.ts";
export {
  checkExpression, type CheckExpressionResult, expressionType, type RunExpressionResult,
} from "./internal/value/expression.ts";
export { runExpression } from "./internal/value/evaluate.ts";
export {
  checkOperation, type CheckOperationResult, operationType,
} from "./internal/value/operation.ts";
export {
  type MatchStorage, type OperationLinks, OperationRun, runOperation, type RunOperationResult,
  type UnionSource, type WalkSources, type WalkStorage,
} from "./internal/value/operation-run.ts";
export {
  checkValues, type CheckValuesResult, runValues, type RunValuesResult, type ValuesLinks, ValuesRun,
  valuesType,
} from "./internal/value/relation.ts";
export {
  checkSummary, type CheckSummaryResult, type ElementStorage, type OrderStorage, runSummary,
  type RunSummaryResult, type SummaryLinks, SummaryRun, type SummaryStorage, summaryType,
} from "./internal/value/summary.ts";
export {
  type InspectedKind, inspectGrouping, inspectItems, inspectKey, inspectOrder, inspectPredicate,
  inspectReducer, inspectValues, ItemInspection, type ItemRoot, type ItemSiteFields,
} from "./internal/value/item.ts";
export { setElement, setSize } from "./internal/value/probe-report.ts";
export {
  bindRule, type BindRuleResult, BoundRule, CheckedRule, checkRule, type CheckRuleResult,
  type ExistsSiteFields, inspectRule, ruleCorrelate, ruleCorrelateOperand, type RuleDisposition,
  ruleExists, type RuleFields, ruleOperand, ruleOperands, rulePair, type RulePairFields,
  ruleParameter, ruleSite, ruleTest,
} from "./internal/value/rule.ts";
export {
  inspectSource, isSourcePointers, prepareSource, type SourceFields, sourcePointer, SourcePointers,
  sourceRow,
} from "./internal/value/source.ts";
export {
  type CorrelateFields, type CorrelatePointerFields, type ExistsFields, inspectJudgment, judgeRule,
  judgeWithSource, judgmentCorrelate, judgmentCorrelatePointer, judgmentCorrelateRow, judgmentEntry,
  judgmentExists, judgmentExistsRow, type JudgmentFields, judgmentPair, judgmentRule, judgmentSite,
  judgmentSiteKind, judgmentSource, judgmentTest, RuleJudgment, type SiteFields,
} from "./internal/value/judgment.ts";
export { judgmentSiteItems, judgmentTestItems, type RuleRoot } from "./internal/value/rule-item.ts";
