// The public surface of typed values, row expressions, relation operations and correction rules:
// spec/alg2/01-values.md, 05-typed-bytes.md, 07-relations.md and 08-discovery.md. The code lives in
// ./internal/value/. The checked representation (rep.ts there) is not exported here.
//
// makeValue checks a fully expanded type and one input of it, then builds an immutable checked
// value. Sets are sorted once by the value order and keep one of each equal group. sameType,
// compareValues and memberOf work on checked values only. A semantic refusal is a returned
// reason. A local limit throws ExecutionLimit with no value or answer. Host errors propagate.
//
// encodeValue and decodeValue handle the standalone five-item array and its SHA-256.
// encodeValuePair and decodeValuePair handle the embedded [type, payload] pair under an assumed
// preview.1 binding, with no digest. The decoders never sort or collapse a received
// representation: they check received order and build the checked value directly.

export { type ScalarKind, Value, type ValueInput, type ValueType } from "./internal/value/rep.ts";
export { ExpressionWork, ValueWork } from "./internal/value/work.ts";
export { MAX_CHECK_VISITS, MAX_SET_COMPONENTS } from "./internal/value/budget.ts";
export { MAX_COMPARISON_WIDTH } from "./internal/value/order.ts";
export {
  type MakeResult, makeValue, MAX_NODES, MAX_TYPE_LEVELS,
} from "./internal/value/construct.ts";
export {
  type CompareResult, compareValues, hasType, inspectValue, isRecordValue, isValue, memberOf,
  type MemberResult, type Ordering, sameType,
} from "./internal/value/inspect.ts";
export {
  type DecodePairResult, decodeValue, decodeValuePair, type DecodeValueResult, type EncodedPair,
  type EncodedValue, encodeValue, encodeValuePair, MAX_ITEM_OCTETS, type PairDecodeRefusal,
  type ValueDecodeRefusal,
} from "./internal/value/bytes.ts";
export {
  type Binding, CheckedExpression, CheckedOperation, CheckedSummary, CheckedValues,
  type ExpansionKind, type MatchMode, type OperationKind, type OrderDirection,
  type ParameterDeclaration, type ParameterKind, type ReducerTag, type SiteKind,
} from "./internal/value/plan.ts";
export {
  checkExpression, type CheckExpressionResult, expressionType, MAX_DECLARATION_NODES,
  MAX_EXPRESSION_LEVELS, MAX_EXPRESSION_OCCURRENCES, type RunExpressionResult,
} from "./internal/value/expression.ts";
export {
  MAX_ARITHMETIC_UNITS, MAX_PRODUCT_UNITS, runExpression,
} from "./internal/value/evaluate.ts";
export {
  checkOperation, type CheckOperationResult, MAX_OPERATION_COMPONENTS, MAX_OPERATION_STEPS,
  operationType,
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
  type ExistsSiteFields, inspectRule, MAX_GROUP_ENTRIES, MAX_GROUP_POSITION, MAX_RULE_TESTS,
  RULE_LIMITS, ruleCorrelate, ruleCorrelateOperand, type RuleDisposition, ruleExists,
  type RuleFields, type RuleLimits, ruleOperand, ruleOperands, rulePair, type RulePairFields,
  ruleParameter, ruleSite, ruleTest, RuleWork,
} from "./internal/value/rule.ts";
export {
  inspectSource, isSourcePointers, prepareSource, type SourceFields, sourcePointer, SourcePointers,
  sourceRow, SourceWork,
} from "./internal/value/source.ts";
export {
  type CorrelateFields, type CorrelatePointerFields, type ExistsFields, inspectJudgment, judgeRule,
  judgeWithSource, judgmentCorrelate, judgmentCorrelatePointer, judgmentCorrelateRow, judgmentEntry,
  judgmentExists, judgmentExistsRow, type JudgmentFields, judgmentPair, judgmentRule, judgmentSite,
  judgmentSiteKind, judgmentSource, judgmentTest, RuleJudgment, type SiteFields,
} from "./internal/value/judgment.ts";
export { EndpointWork } from "./internal/value/endpoint.ts";
export { judgmentSiteItems, judgmentTestItems, type RuleRoot } from "./internal/value/rule-item.ts";
