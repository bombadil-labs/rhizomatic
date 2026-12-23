// Public surface for typed values and explanation views: spec/alg2/01-values.md, 05-typed-bytes.md, 07-relations.md and 08-discovery.md.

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
  type ExpansionKind, type MatchMode, type OperationKind, type OrderDirection,
  type ParameterKind, type ReducerTag, type SiteKind,
} from "./internal/value/plan.ts";
export {
  type MatchStorage, type OperationLinks, OperationRun, type UnionSource, type WalkSources,
  type WalkStorage,
} from "./internal/value/operation-run.ts";
export { type ValuesLinks, ValuesRun } from "./internal/value/relation.ts";
export {
  type ElementStorage, type OrderStorage, type SummaryLinks, SummaryRun, type SummaryStorage,
} from "./internal/value/summary.ts";
export {
  type InspectedKind, inspectGrouping, inspectItems, inspectKey, inspectOrder, inspectPredicate,
  inspectReducer, inspectValues, ItemInspection, type ItemRoot, type ItemSiteFields,
} from "./internal/value/item.ts";
export { setElement, setSize } from "./internal/value/probe-report.ts";
export {
  CheckedRule, type ExistsSiteFields, inspectRule, ruleCorrelate, ruleCorrelateOperand,
  type RuleDisposition, ruleExists, type RuleFields, ruleOperand, ruleOperands, rulePair,
  type RulePairFields, ruleSite, ruleTest,
} from "./internal/value/rule.ts";
export { type RuleRoot } from "./internal/value/rule-item.ts";
