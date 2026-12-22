// Typed values, one order and set membership: spec/alg2/01-values.md §1 under the local policy of
// docs/alg2/3-1-typed-keys.md. Canonical typed bytes and response digests:
// spec/alg2/05-typed-bytes.md under the local policy of docs/alg2/3-2-typed-bytes.md.
//
// makeValue checks a fully expanded type and one input of it, then builds an immutable checked
// value. Sets are sorted once by the value order and keep one of each equal group. sameType,
// compareValues and memberOf work on checked values only. A semantic refusal is a returned
// reason. A local limit throws ExecutionLimit with no value or answer. Host errors propagate.
//
// encodeValue and decodeValue handle the standalone five-item array and its SHA-256.
// encodeValuePair and decodeValuePair handle the embedded [type, payload] pair under an assumed
// preview.1 binding, with no digest. The decoders never sort or collapse a received
// representation: they check received order and build the checked value directly. The codec
// lives in this module because it reads and builds the private checked representation.

import { isUint8Array } from "node:util/types";
import { MAX_POINTERS, width } from "./assertion.ts";
import { MAX_REPORTS, ProbeWork } from "./internal/probe.ts";
import { DiscoverWork } from "./internal/discover-work.ts";
import { StrictWork } from "./internal/strict.ts";
import { LIMITS as DEMAND_LIMITS } from "./internal/totals.ts";
import { ExecutionLimit, Unimplemented, Work } from "./restricted.ts";
import {
  MAX_ARITHMETIC_UNITS, MAX_NODES, MAX_OPERATION_COMPONENTS, MAX_OPERATION_STEPS, MAX_TYPE_LEVELS,
  RULE_LIMITS,
} from "./internal/limits.ts";
import { requireCalculationKey } from "./internal/calculation.ts";
import {
  construct, isChecked, KINDS, LIST, NONE, type Num, type Occ, open, OPTION, type P, payloadNodes,
  RECORD, SCALARS, SET, type Some, TARGET, type Tgt, TUPLE, type Ty, typeLevels, typeNodes, Value,
  type ValueType,
} from "./internal/value/rep.ts";
import { ExpressionWork, ValueWork } from "./internal/value/work.ts";
import {
  MAX_CONVERSION_OCTETS, type ProgramOccurrences, resultLimit, type RunBudget,
} from "./internal/value/budget.ts";
import { compareText, element, scalarOrder, typeEqual } from "./internal/value/order.ts";
import { Build, checkType, Invalid } from "./internal/value/construct.ts";
import { at, isPosition, showType } from "./internal/value/inspect.ts";
import {
  BOOL, D_REF, HEADER_REF, HEADER_TY, INCOMING_REF_KEY_TY, KEYS_TY, OCCURRENCE_VARIANT, optionOf,
  PAIR_TY, POINTER_TY, recordTy, REF_VARIANT, ROLE_TY, SEED_TY,
} from "./internal/value/types.ts";
import {
  type Binding, type CheckedExpression, type CheckedOperation, type CheckedSummary,
  type CheckedValues, CORRELATE_SITE, type Declarations, EXISTS_SITE, MATCHING_SITE, type Node,
  openContext, openProgramType, type ParameterDeclaration, POINTER_SITE, type ProgramContext,
  type ProgramDeclaration, type ProgramState, type ProgramType, type Site, SITE_KINDS,
  type SiteKind, X_PARAM,
} from "./internal/value/plan.ts";
import {
  CheckedTypeInput, Compile, compile, declarations, ENDPOINTS, isRowType, MAX_EXPRESSION_LEVELS,
  MAX_EXPRESSION_OCCURRENCES, type Snap,
} from "./internal/value/expression.ts";
import {
  type Env, evaluate, placeBindings, presentBindings, readBindings, runProgramExpression,
  type Traced,
} from "./internal/value/evaluate.ts";
import { findGroup, groupPositions, mergeSort, resultSet } from "./internal/value/group.ts";
import { runProgramOperation } from "./internal/value/operation-run.ts";
import { runProgramValues } from "./internal/value/relation.ts";
import { runProgramSummary } from "./internal/value/summary.ts";
import { inspectionOf, type ItemInspection } from "./internal/value/item.ts";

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
  type ArgumentBounds, type DecodePairResult, decodeValue, decodeValuePair, type DecodeValueResult,
  type EncodedPair, type EncodedValue, encodeValue, encodeValuePair, labelOrder,
  MAX_AGGREGATE_NODES, MAX_ITEM_OCTETS, MAX_RESULT_FIELDS, type PairDecodeRefusal, pairOctets,
  readEmbeddedPair, readResultRecord, readTypeItem, type RecordField, type RecordRead, type Segment,
  type SegmentBounds, sizeArgumentPairs, type SizedArguments, type SizedSegments, sizeSegments,
  type ValueDecodeRefusal, writeResultRecords,
} from "./internal/value/bytes.ts";
export {
  computeSupportDelta, readSupportChanges, type SupportComputed, SupportDelta, supportDeltaSet,
  supportDeltaTypes,
} from "./internal/value/support.ts";
export {
  type Binding, CheckedExpression, CheckedOperation, CheckedSummary, CheckedValues,
  type ExpansionKind, makeProgramContext, type MatchMode, type OperationKind, type OrderDirection,
  type ParameterDeclaration, type ParameterKind, ProgramContext, type ProgramDeclaration,
  ProgramType, type ReducerTag, type SiteKind,
} from "./internal/value/plan.ts";
export {
  checkExpression, type CheckExpressionResult, checkProgramExpression, expressionHasType,
  expressionParameters, expressionType, MAX_DECLARATION_NODES, MAX_EXPRESSION_LEVELS,
  MAX_EXPRESSION_OCCURRENCES, type RunExpressionResult,
} from "./internal/value/expression.ts";
export {
  MAX_ARITHMETIC_UNITS, MAX_PRODUCT_UNITS, runExpression,
} from "./internal/value/evaluate.ts";
export {
  checkOperation, type CheckOperationResult, checkProgramOperation, MAX_OPERATION_COMPONENTS,
  MAX_OPERATION_STEPS, operationParameters, operationType,
} from "./internal/value/operation.ts";
export {
  type MatchStorage, type OperationLinks, OperationRun, runOperation, type RunOperationResult,
  type UnionSource, type WalkSources, type WalkStorage,
} from "./internal/value/operation-run.ts";
export {
  checkProgramValues, checkValues, type CheckValuesResult, runValues, type RunValuesResult,
  type ValuesLinks, valuesParameters, ValuesRun, valuesType,
} from "./internal/value/relation.ts";
export {
  checkProgramSummary, checkSummary, type CheckSummaryResult, type ElementStorage,
  type OrderStorage, runSummary, type RunSummaryResult, type SummaryLinks, summaryParameters,
  summaryProgramType, SummaryRun, type SummaryStorage, summaryType,
} from "./internal/value/summary.ts";
export {
  type InspectedKind, inspectGrouping, inspectItems, inspectKey, inspectOrder, inspectPredicate,
  inspectReducer, inspectValues, ItemInspection, type ItemRoot, type ItemSiteFields,
  prepareArgumentItems,
} from "./internal/value/item.ts";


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

// ---------------------------------------------------------------------------------------------
// Probe report relations (spec/alg2/04-coverage.md §4, docs/alg2/3-22-probe.md)
//
// Three checked pieces for the private assembly in ./probe.ts. TextNames reads one
// caller sequence of component names, checks each as Text and proves them distinct by one sort.
// sameElement compares a checked value with one element of a checked Set. buildReports forms the
// report Set from a checked key Set, sealed TextNames and one small code per demand. Each returns
// only checked values: whatever codes a caller supplies, the result is a valid Set of its type.

const REPORT_FIELDS: readonly string[] = Object.freeze(["component", "disposition", "key", "qualification"]);
const DISPOSITIONS: readonly string[] = Object.freeze(["complete", "unavailable"]);
const QUALIFICATIONS: readonly string[] = Object.freeze(["other-profiles-observed", "none-observed", "unknown"]);

const sealedNames = Symbol("checked names");
let openNames: (names: unknown) => { readonly names: readonly string[]; readonly order: readonly number[] };
let createNames: (names: readonly string[], order: readonly number[]) => TextNames;

/** Distinct Text names in slot order and their ordinals in chapter 01 Text order. */
export class TextNames {
  readonly #names: readonly string[];
  readonly #order: readonly number[];
  readonly length: number;
  private constructor(token: typeof sealedNames, names: readonly string[], order: readonly number[]) {
    if (token !== sealedNames) throw new TypeError("use readTextNames to obtain TextNames");
    this.#names = names;
    this.#order = order;
    this.length = names.length;
    Object.freeze(this);
  }
  static {
    createNames = (names, order) => new TextNames(sealedNames, names, order);
    openNames = (x) => {
      if (typeof x !== "object" || x === null || !(#names in x)) throw new TypeError("expected TextNames from readTextNames");
      return { names: (x as TextNames).#names, order: (x as TextNames).#order };
    };
  }
}

/** A fresh copy of the names in slot order. */
export function textNames(names: TextNames): string[] {
  return [...openNames(names).names];
}

/**
 * Reads one caller sequence of component names (docs/alg2/3-22-probe.md, 3-23-strict.md). The
 * names count on the meter of the reading operation, a ProbeWork or a StrictWork. The length is read
 * once: anything but an array, an invalid length or zero names throws TypeError, and more than
 * MAX_REPORTS throws ExecutionLimit before any entry is read. Then each entry once, in sequence: a
 * hole, a non-string or an unpaired surrogate throws TypeError. Each name charges its UTF-8
 * octets. After reading, one merge sort of the ordinals in Text order and one pass over adjacent
 * pairs; an equal pair throws TypeError.
 */
export function readTextNames(input: unknown, meter: ValueWork, work: ProbeWork | StrictWork): TextNames {
  if (!(meter instanceof ValueWork)) throw new TypeError("the meter must be a ValueWork");
  // Name counts go to the meter of the operation that reads them: a probe or a strict read.
  const strict = StrictWork.is(work);
  const readName = strict ? () => StrictWork.readName(work) : () => ProbeWork.readName(work as ProbeWork);
  const counted = strict ? () => StrictWork.compare(work) : () => ProbeWork.compare(work as ProbeWork);
  if (!Array.isArray(input)) throw new TypeError("the component names must be an array");
  const count: unknown = input.length;
  if (typeof count !== "number" || !Number.isInteger(count) || count < 0 || count > 0xffff_ffff) {
    throw new TypeError("invalid array length");
  }
  if (count === 0) throw new TypeError("a slot names at least one component");
  if (count > MAX_REPORTS) throw new ExecutionLimit(`a slot has more than ${MAX_REPORTS} components`);
  const b = new Build(meter);
  const names: string[] = [];
  for (let i = 0; i < count; i += 1) {
    if (!Object.hasOwn(input, i)) throw new TypeError("a component name is missing");
    const name: unknown = input[i];
    try {
      names.push(b.text(name));
      readName();
    } catch (error) {
      if (error instanceof Invalid) throw new TypeError("a component name must be well-formed Text");
      throw error;
    }
  }
  const compare = (x: number, y: number) => {
    counted();
    ValueWork.comparison(meter);
    return compareText(meter, names[x]!, names[y]!);
  };
  const order = mergeSort(names.map((_, i) => i), compare);
  for (let t = 1; t < count; t += 1) {
    if (compare(order[t - 1]!, order[t]!) === 0) throw new TypeError("component names must be distinct");
  }
  return createNames(Object.freeze(names), Object.freeze(order));
}

/** The number of elements of a checked Set. Anything else throws TypeError. */
export function setSize(set: Value): number {
  const s = open(set);
  if (s.type.k !== SET) throw new TypeError("expected a checked Set");
  return (s.payload as readonly P[]).length;
}

/**
 * The element at position i of a checked Set in chapter 01 order, as an immutable checked Value of
 * the Set's element type (docs/alg2/3-24-acquire.md). The type and contents are taken directly
 * from the checked Set: no copy, encoding round trip, validation or fraction work. A position
 * outside the Set throws RangeError, and anything but a checked Set throws TypeError.
 */
export function setElement(set: Value, position: number): Value {
  const s = open(set);
  if (s.type.k !== SET) throw new TypeError("expected a checked Set");
  const items = s.payload as readonly P[];
  if (!Number.isInteger(position) || position < 0 || position >= items.length) throw new RangeError("no such element");
  return construct((s.type as { of: Ty }).of, items[position]!);
}

/**
 * Whether x has exactly the element type of the checked Set and equals its element at position i
 * in chapter 01 order: one type check, then one element comparison. A position outside the Set
 * throws RangeError.
 */
export function sameElement(set: Value, position: number, x: Value, meter: ValueWork): boolean {
  const s = open(set);
  const e = open(x);
  if (!(meter instanceof ValueWork)) throw new TypeError("the meter must be a ValueWork");
  if (s.type.k !== SET) throw new TypeError("expected a checked Set");
  const items = s.payload as readonly P[];
  if (!Number.isInteger(position) || position < 0 || position >= items.length) throw new RangeError("no such element");
  const of = (s.type as { of: Ty }).of;
  if (!typeEqual(meter, e.type, of)) return false;
  return element(meter, of, e.payload, items[position]!) === 0;
}

// ---------------------------------------------------------------------------------------------
// Row matching before calculation (docs/alg2/4-11-basis-inputs.md)

/**
 * The field of a checked record by exact name, as an immutable checked Value sharing the record's
 * contents: no copy or validation. Records have at most a few fields here, compared by name in
 * order. Anything but a checked record, or an absent name, throws TypeError.
 */
export function recordField(record: Value, name: string, meter: ValueWork): Value {
  const r = open(record);
  if (!(meter instanceof ValueWork)) throw new TypeError("the meter must be a ValueWork");
  if (typeof name !== "string") throw new TypeError("expected a field name");
  if (r.type.k !== RECORD) throw new TypeError("expected a checked record");
  const t = r.type as Extract<Ty, { k: typeof RECORD }>;
  for (let i = 0; i < t.names.length; i += 1) {
    if (compareText(meter, t.names[i]!, name) === 0) return construct(t.types[i]!, (r.payload as readonly P[])[i]!);
  }
  throw new TypeError("no such field");
}

/** Whether a checked record has a field of exactly this name. Anything but a record throws TypeError. */
export function hasField(record: Value, name: string, meter: ValueWork): boolean {
  const r = open(record);
  if (!(meter instanceof ValueWork)) throw new TypeError("the meter must be a ValueWork");
  if (typeof name !== "string") throw new TypeError("expected a field name");
  if (r.type.k !== RECORD) throw new TypeError("expected a checked record");
  for (const n of (r.type as Extract<Ty, { k: typeof RECORD }>).names) if (compareText(meter, n, name) === 0) return true;
  return false;
}

/**
 * Canonical equality: exact type equality, then the payloads component by component. Numbers are
 * stored reduced with a positive denominator, so two are equal exactly when their numerators and
 * denominators are: no cross product, whatever their widths. Stops at the first difference.
 * Charges type checks, components, Text and byte octets and integer widths as comparisons do.
 */
export function sameCanonical(a: Value, b: Value, meter: ValueWork): boolean {
  const x = open(a);
  const y = open(b);
  if (!(meter instanceof ValueWork)) throw new TypeError("the meter must be a ValueWork");
  if (!typeEqual(meter, x.type, y.type)) return false;
  return equalPayload(meter, x.type, x.payload, y.payload);
}

function equalPayload(m: ValueWork, ty: Ty, a: P, b: P): boolean {
  ValueWork.component(m);
  const k = ty.k;
  if (k < TARGET) return equalScalar(m, k, a, b);
  switch (k) {
    case TARGET: {
      const x = a as Tgt;
      const y = b as Tgt;
      return x.v === y.v && equalScalar(m, x.v, x.p, y.p);
    }
    case OPTION:
      if (a === NONE || b === NONE) return a === b;
      return equalPayload(m, (ty as { of: Ty }).of, (a as Some).some, (b as Some).some);
    case LIST:
    case SET: {
      const of = (ty as { of: Ty }).of;
      const x = a as readonly P[];
      const y = b as readonly P[];
      if (x.length !== y.length) return false;
      for (let i = 0; i < x.length; i += 1) if (!equalPayload(m, of, x[i]!, y[i]!)) return false;
      return true;
    }
    case RECORD:
    case TUPLE: {
      const types = (ty as { types: readonly Ty[] }).types;
      const x = a as readonly P[];
      const y = b as readonly P[];
      for (let i = 0; i < types.length; i += 1) if (!equalPayload(m, types[i]!, x[i]!, y[i]!)) return false;
      return true;
    }
    default:
      throw new Error("unreachable type code");
  }
}

function equalScalar(m: ValueWork, k: number, a: P, b: P): boolean {
  if (KINDS[k] === "number") {
    const x = a as Num;
    const y = b as Num;
    ValueWork.widths(m, Math.min(x.wn, y.wn) + Math.min(x.wd, y.wd));
    return x.n === y.n && x.d === y.d;
  }
  return scalarOrder(m, k, a, b) === 0;
}

/** A location key matches an External target at any version. Compare only the two key fields. */
export function matchesLocation(target: Value, scheme: Value, locator: Value, meter: ValueWork): boolean {
  const t = open(target);
  const s = open(scheme);
  const l = open(locator);
  if (!(meter instanceof ValueWork)) throw new TypeError("the meter must be a ValueWork");
  if (t.type.k !== TARGET || KINDS[s.type.k] !== "text" || KINDS[l.type.k] !== "text") {
    throw new TypeError("expected a Target and two Text values");
  }
  const tagged = t.payload as Tgt;
  if (KINDS[tagged.v] !== "external") return false;
  const [a, b] = tagged.p as readonly string[];
  return compareText(meter, a!, s.payload as string) === 0 && compareText(meter, b!, l.payload as string) === 0;
}

/** A fresh copy of the octets of a checked Ref, Key or Entity. Anything else throws TypeError. */
export function scalarOctets(v: Value): Uint8Array {
  const t = open(v);
  const kind = t.type.k < TARGET ? KINDS[t.type.k] : undefined;
  if (kind !== "ref" && kind !== "key" && kind !== "entity") throw new TypeError("expected a checked Ref, Key or Entity");
  return new Uint8Array(t.payload as Uint8Array);
}

/** The report type: Set of {component Text, disposition Text, key R, qualification Text}. */
function reportType(key: Ty): Ty {
  const text = SCALARS[2]!;
  return Object.freeze({
    k: SET,
    of: Object.freeze({ k: RECORD, names: REPORT_FIELDS, types: Object.freeze([text, text, key, text]) }),
  });
}

/**
 * The report relation of a probe over a checked key Set of k keys and c checked names. `codes`
 * holds one code per demand at position i × c + j for key i and component j: disposition × 4 +
 * qualification, with disposition 0 complete or 1 unavailable and qualification 0, 1 or 2. Any
 * other length or code throws TypeError. The size d + 6 + c × Σ(4 + p(i)) is checked against
 * MAX_NODES before any row exists. Then, for each name in Text order, the complete keys in
 * increasing position and then the unavailable ones: whole-row order with no sort of rows.
 * `demands[r]` is the demand position of result position r.
 */
export function buildReports(
  keys: Value,
  names: TextNames,
  supplied: Uint8Array,
  meter: ValueWork,
): { readonly value: Value; readonly demands: Uint32Array; readonly nodes: number } {
  const s = open(keys);
  const n = openNames(names);
  if (!(meter instanceof ValueWork)) throw new TypeError("the meter must be a ValueWork");
  if (s.type.k !== SET) throw new TypeError("the keys must be a checked Set");
  const keyTy = (s.type as { of: Ty }).of;
  const items = s.payload as readonly P[];
  const k = items.length;
  const c = n.names.length;
  // This helper is callable on its own. Bound the copy by the real view length and
  // check the extra type level even for Sets outside the seven index schemas.
  if (k * c > MAX_REPORTS) throw new ExecutionLimit(`a probe reports more than ${MAX_REPORTS} demands`);
  if (!isUint8Array(supplied) || Reflect.get(Uint8Array.prototype, "length", supplied) !== k * c) {
    throw new TypeError("one code per demand");
  }
  const codes = new Uint8Array(k * c);
  codes.set(supplied);
  for (let d = 0; d < codes.length; d += 1) {
    if ((codes[d]! & 3) > 2 || codes[d]! > 6) throw new TypeError("an invalid report code");
  }
  const ty = reportType(keyTy);
  if (typeLevels(ty) > MAX_TYPE_LEVELS) throw new ExecutionLimit(`a result type exceeds ${MAX_TYPE_LEVELS} levels`);
  let perComponent = 0;
  for (const key of items) perComponent += 4 + payloadNodes(keyTy, key);
  const nodes = typeNodes(ty) + 1 + c * perComponent;
  resultLimit(nodes);

  const rows: P[] = new Array(k * c);
  const demands = new Uint32Array(k * c);
  let r = 0;
  for (const j of n.order) {
    const name = n.names[j]!;
    for (const disposition of [0, 1]) {
      for (let i = 0; i < k; i += 1) {
        const d = i * c + j;
        const code = codes[d]!;
        if (code >> 2 !== disposition) continue;
        rows[r] = Object.freeze<P[]>([name, DISPOSITIONS[disposition]!, items[i]!, QUALIFICATIONS[code & 3]!]);
        demands[r] = d;
        r += 1;
      }
    }
  }
  if (r !== k * c) throw new Error("every demand gives exactly one report");
  const payload = Object.freeze(rows);
  if (typeNodes(ty) + payloadNodes(ty, payload) !== nodes) throw new Error("report size disagrees with its rows");
  return { value: construct(ty, payload), demands, nodes };
}

// ---------------------------------------------------------------------------------------------
// Strict unions (spec/alg2/04-coverage.md §4 "Strict read", docs/alg2/3-23-strict.md)
//
// buildUnion forms the union of the responses of one strict read from checked Sets alone. It is
// callable on its own, so it checks every Value invariant it relies on and every limit itself:
// the result is a valid Set of its type whatever checked inputs a caller supplies.

/** The checked union and its links. Every array is fresh and owned by the caller. */
export interface BuiltUnion {
  readonly value: Value;
  /** ranges[i]..ranges[i + 1] is the half-open result range of key i; length k + 1. */
  readonly ranges: Uint32Array;
  /** starts[r]..starts[r + 1] are the contributor pairs of result row r; length u + 1. */
  readonly starts: Uint32Array;
  /** The demand position of each contributor pair, ascending within each group; length s. */
  readonly demands: Uint32Array;
  /** The row position within that demand's own response; length s. */
  readonly rows: Uint32Array;
  /** The number of rows of each response, at its demand position; length k × c. */
  readonly sizes: Uint32Array;
  /** Expanded type and payload nodes of the result. */
  readonly nodes: number;
}

/**
 * The union of k × c checked responses for a checked key Set of k keys and c components. The
 * response at position i × c + j belongs to key i and component j. `empty` is a checked empty Set
 * whose element type is a record {key, value} with exactly the key Set's element type for key;
 * every response must have exactly that type.
 *
 * Checks in order: the handles and meters, `empty` and its key type, c, then k × c against
 * MAX_REPORTS (ExecutionLimit) before reading `responses`, then its length once and each entry
 * once. For each key, a balanced merge of adjacent runs in slot order compares whole rows by
 * chapter 01 and links equal rows as it goes, so each group lists its contributors in ascending
 * demand position. The last row of the previous nonempty range must precede the first row of the
 * next one (one boundary comparison each; TypeError otherwise). Each distinct row is sized once,
 * a shared key per emitted appearance, and the result must stay within MAX_NODES before each row
 * is admitted (ExecutionLimit). Row payloads are used as they are: nothing is copied, decoded or
 * revalidated.
 */
export function buildUnion(
  keys: Value,
  empty: Value,
  responses: readonly Value[],
  components: number,
  meter: ValueWork,
  work: StrictWork,
): BuiltUnion {
  const ks = open(keys);
  const es = open(empty);
  if (!(meter instanceof ValueWork)) throw new TypeError("the meter must be a ValueWork");
  StrictWork.check(work);
  if (ks.type.k !== SET) throw new TypeError("the keys must be a checked Set");
  if (es.type.k !== SET || (es.payload as readonly P[]).length !== 0) throw new TypeError("the result type must be an empty checked Set");
  const ty = es.type;
  const rowTy = (ty as { of: Ty }).of;
  if (rowTy.k !== RECORD) throw new TypeError("a union row is a record {key, value}");
  const row = rowTy as { readonly names: readonly string[]; readonly types: readonly Ty[] };
  if (row.names.length !== 2 || row.names[0] !== "key" || row.names[1] !== "value") {
    throw new TypeError("a union row is a record {key, value}");
  }
  if (!typeEqual(meter, row.types[0]!, (ks.type as { of: Ty }).of)) throw new TypeError("the key field must have the key type");
  if (typeof components !== "number" || !Number.isInteger(components) || components < 1) {
    throw new TypeError("a union has at least one component");
  }
  const items = ks.payload as readonly P[];
  const k = items.length;
  const c = components;
  if (c > MAX_REPORTS || k * c > MAX_REPORTS) throw new ExecutionLimit(`a strict read has more than ${MAX_REPORTS} demands`);

  // The responses: the length once, then each entry once.
  if (!Array.isArray(responses)) throw new TypeError("the responses must be an array");
  const count: unknown = responses.length;
  if (count !== k * c) throw new TypeError("one response per key and component");
  const sets: (readonly P[])[] = new Array(k * c);
  const sizes = new Uint32Array(k * c);
  let s = 0;
  for (let d = 0; d < k * c; d += 1) {
    if (!Object.hasOwn(responses, d)) throw new TypeError("a response is missing");
    const x: unknown = responses[d];
    if (typeof x !== "object" || x === null || !isChecked(x)) throw new TypeError("each response must be a checked Value");
    const r = open(x);
    if (r.type !== ty && !typeEqual(meter, r.type, ty)) throw new TypeError("a response has another type");
    const rows = r.payload as readonly P[];
    sets[d] = rows;
    sizes[d] = rows.length;
    s += rows.length;
    // Each real response row contains at least its 34-octet Ref. Direct callers can
    // repeat a checked Set without going through the joint input budget. Bound the
    // contributor arrays by the same necessary condition before allocating them.
    if (s * 34 > DEMAND_LIMITS.octets) throw new ExecutionLimit("too many received rows for a strict read");
  }
  StrictWork.receive(work, s);

  // One pair per received row, numbered in demand order then row order. A group is named by
  // its head pair, the lowest contributor; next links its pairs and tail[head] is its last.
  const pairDemand = new Uint32Array(s);
  const pairRow = new Uint32Array(s);
  const base = new Uint32Array(k * c + 1);
  for (let d = 0, p = 0; d < k * c; d += 1) {
    base[d] = p;
    for (let r = 0; r < sizes[d]!; r += 1, p += 1) {
      pairDemand[p] = d;
      pairRow[p] = r;
    }
    base[d + 1] = p;
  }
  const next = new Int32Array(s).fill(-1);
  const tail = new Int32Array(s);
  for (let p = 0; p < s; p += 1) tail[p] = p;
  const payloadOf = (g: number): P => sets[pairDemand[g]!]![pairRow[g]!]!;

  // Merge two adjacent runs: every contributor on the left has a lower slot than any on the right.
  const merge = (left: Int32Array, right: Int32Array): Int32Array => {
    if (left.length === 0) return right;
    if (right.length === 0) return left;
    const out = new Int32Array(left.length + right.length);
    let x = 0;
    let y = 0;
    let o = 0;
    while (x < left.length && y < right.length) {
      const a = left[x]!;
      const b = right[y]!;
      StrictWork.comparison(work);
      const cmp = element(meter, rowTy, payloadOf(a), payloadOf(b));
      if (cmp < 0) {
        out[o++] = a;
        x += 1;
      } else if (cmp > 0) {
        out[o++] = b;
        y += 1;
      } else {
        next[tail[a]!] = b;
        tail[a] = tail[b]!;
        out[o++] = a;
        x += 1;
        y += 1;
      }
    }
    while (x < left.length) out[o++] = left[x++]!;
    while (y < right.length) out[o++] = right[y++]!;
    return out.subarray(0, o);
  };

  let total = typeNodes(ty) + 1;
  resultLimit(total);
  const output: P[] = [];
  const heads: number[] = [];
  const ranges = new Uint32Array(k + 1);
  let last: P | undefined;
  for (let i = 0; i < k; i += 1) {
    let runs: Int32Array[] = [];
    for (let j = 0; j < c; j += 1) {
      const d = i * c + j;
      const run = new Int32Array(sizes[d]!);
      for (let t = 0; t < run.length; t += 1) run[t] = base[d]! + t;
      runs.push(run);
    }
    while (runs.length > 1) {
      const merged: Int32Array[] = [];
      for (let t = 0; t < runs.length; t += 2) merged.push(t + 1 < runs.length ? merge(runs[t]!, runs[t + 1]!) : runs[t]!);
      runs = merged;
    }
    const groups = runs[0]!;
    if (groups.length > 0) {
      if (last !== undefined) {
        StrictWork.boundary(work);
        if (element(meter, rowTy, last, payloadOf(groups[0]!)) >= 0) {
          throw new TypeError("the rows of a later key must follow those of an earlier key");
        }
      }
      for (const g of groups) {
        const payload = payloadOf(g);
        total += payloadNodes(rowTy, payload);
        resultLimit(total);
        output.push(payload);
        heads.push(g);
      }
      last = output[output.length - 1];
    }
    ranges[i + 1] = output.length;
  }

  // Each range is sorted by key first. Equal endpoint keys therefore prove the
  // whole range belongs to this key, even for a direct call with no slot check.
  for (let i = 0; i < k; i += 1) {
    const start = ranges[i]!;
    const end = ranges[i + 1]!;
    if (start === end) continue;
    const matches = (at: number) => element(meter, row.types[0]!, items[i]!, (output[at] as readonly P[])[0]!) === 0;
    if (!matches(start) || (end > start + 1 && !matches(end - 1))) throw new TypeError("response rows belong to another key");
  }

  // The contributor pairs of each result row, following its links once.
  const u = output.length;
  const starts = new Uint32Array(u + 1);
  const demands = new Uint32Array(s);
  const rows = new Uint32Array(s);
  let w = 0;
  for (let r = 0; r < u; r += 1) {
    starts[r] = w;
    for (let p = heads[r]!; p !== -1; p = next[p]!) {
      demands[w] = pairDemand[p]!;
      rows[w] = pairRow[p]!;
      w += 1;
    }
  }
  starts[u] = w;
  if (w !== s) throw new Error("every received row belongs to exactly one group");
  const { result } = resultSet(ty, output, total);
  StrictWork.result(work, u, total, s);
  return { value: result, ranges, starts, demands, rows, sizes, nodes: total };
}

// ---------------------------------------------------------------------------------------------
// Whole discovery (spec/alg2/08-discovery.md §2, docs/alg2/3-26-whole.md)
//
// These helpers are callable on their own, so each checks the exact types it relies on. They read
// checked payloads directly: nothing is decoded, revalidated or reduced again.

function setOf(m: ValueWork, value: { readonly type: Ty }, of: Ty): boolean {
  return value.type.k === SET && typeEqual(m, (value.type as { of: Ty }).of, of);
}

/** Fresh copies of the Refs of a checked Set({ref Ref}), in Set order. Anything else throws TypeError. */
export function seedRefs(seeds: Value, meter: ValueWork): Uint8Array[] {
  const s = open(seeds);
  if (!(meter instanceof ValueWork)) throw new TypeError("the meter must be a ValueWork");
  if (!setOf(meter, s, SEED_TY)) throw new TypeError("the seeds must be a Set({ref Ref})");
  return (s.payload as readonly (readonly P[])[]).map((row) => new Uint8Array(row[0] as Uint8Array));
}

/**
 * The incoming keys at one Ref: {role, target = Ref(address)} for each role of a checked
 * Set({role Text}), in role order. With the target fixed, role order is the key order, so the
 * Set is built directly from the checked roles with no sort or validation.
 */
export function incomingRefKeys(roles: Value, address: Uint8Array, meter: ValueWork): Value {
  return incomingTargetKeys(roles, address, null, meter);
}

/**
 * The incoming keys at one target of a reached Ref (docs/alg2/3-27-parts.md): {role, target} for
 * each role of a checked Set({role Text}), in role order, with the tagged target Ref(address) for
 * a null position or Occurrence(address, position) for a nonnegative safe integer or bigint.
 * The target is fixed, so role order is the key order and no sort or validation is needed.
 */
export function incomingTargetKeys(roles: Value, address: Uint8Array, position: number | bigint | null, meter: ValueWork): Value {
  const s = open(roles);
  if (!(meter instanceof ValueWork)) throw new TypeError("the meter must be a ValueWork");
  if (!setOf(meter, s, ROLE_TY)) throw new TypeError("the roles must be a Set({role Text})");
  if (!isUint8Array(address) || Reflect.get(Uint8Array.prototype, "length", address) !== 32) {
    throw new TypeError("a Ref address is 32 octets");
  }
  // A claimed position of a calculation (docs/alg2/3-63-inside.md) can be any nonnegative integer: a bigint.
  if (typeof position === "bigint" ? position < 0n
    : position !== null && (typeof position !== "number" || !Number.isSafeInteger(position) || position < 0)) {
    throw new TypeError("a position is a nonnegative safe integer or bigint");
  }
  const input = s.payload as readonly (readonly P[])[];
  // A direct call can exceed the Set limit even though discovery reserves at most 1,024 demands.
  const total = typeNodes(KEYS_TY) + 1 + 3 * input.length;
  resultLimit(total);
  let target: Tgt;
  if (position === null) {
    target = Object.freeze({ v: REF_VARIANT, p: new Uint8Array(address) });
  } else {
    const z = BigInt(position);
    const w = width(z);
    ValueWork.widths(meter, w);
    const occ: Occ = Object.freeze({ address: new Uint8Array(address), position: Object.freeze({ z, w }) });
    target = Object.freeze({ v: OCCURRENCE_VARIANT, p: occ });
  }
  const rows = input.map((row) => Object.freeze<P[]>([row[0]!, target]));
  return resultSet(KEYS_TY, rows, total).result;
}

/**
 * The position of each row of a checked pointers response, a Set of {key {ref Ref}, value Pointer},
 * in row order (docs/alg2/3-63-inside.md, "What an offline reader can recover"): the exact integer
 * as a bigint, or null for a negative or fractional Number, which can form no Occurrence (01 §3).
 * Nothing is rounded; nothing else in a row is read.
 */
export function pointerPositions(response: Value, meter: ValueWork): Iterable<bigint | null> {
  const s = open(response);
  if (!(meter instanceof ValueWork)) throw new TypeError("the meter must be a ValueWork");
  if (!isPointersResponse(meter, s.type)) throw new TypeError("expected a Set of {key {ref Ref}, value Pointer}");
  // Let calculation stop at the first impossible position without touching subsequent rows.
  function* positions() {
    for (const row of s.payload as readonly (readonly P[])[]) {
      const n = (row[1] as readonly P[])[1] as Num;
      yield n.d === 1n && n.n >= 0n ? n.n : null;
    }
  }
  return positions();
}

function isPointersResponse(m: ValueWork, ty: Ty): boolean {
  if (ty.k !== SET) return false;
  const row = (ty as { of: Ty }).of;
  if (row.k !== RECORD) return false;
  const r = row as { readonly names: readonly string[]; readonly types: readonly Ty[] };
  return r.names.length === 2 && r.names[0] === "key" && r.names[1] === "value"
    && typeEqual(m, r.types[0]!, SEED_TY) && typeEqual(m, r.types[1]!, POINTER_TY);
}

/** The single key {ref = Ref(address)} of a pointers request, as a checked Set({ref Ref}). */
export function pointersKeys(address: Uint8Array, meter: ValueWork): Value {
  ValueWork.budget(meter); // Check the private brand even though the fixed schema needs no type comparison.
  if (!isUint8Array(address) || Reflect.get(Uint8Array.prototype, "length", address) !== 32) {
    throw new TypeError("a Ref address is 32 octets");
  }
  const ty: Ty = Object.freeze({ k: SET, of: SEED_TY });
  const rows = [Object.freeze<P[]>([new Uint8Array(address)])];
  return resultSet(ty, rows, reachedNodes(1)).result;
}

/**
 * Fresh copies of the citing Ref (Pointer.ref) of each row of a checked incoming response, a
 * Set of {key {role Text, target Target}, value Pointer}, in row order. Nothing else in a row is read.
 */
export function citingRefs(response: Value, meter: ValueWork): Uint8Array[] {
  const s = open(response);
  if (!(meter instanceof ValueWork)) throw new TypeError("the meter must be a ValueWork");
  if (!isIncomingResponse(meter, s.type)) throw new TypeError("expected a Set of {key, value Pointer}");
  return (s.payload as readonly (readonly P[])[]).map((row) => new Uint8Array((row[1] as readonly P[])[2] as Uint8Array));
}

function isIncomingResponse(m: ValueWork, ty: Ty): boolean {
  if (ty.k !== SET) return false;
  const row = (ty as { of: Ty }).of;
  if (row.k !== RECORD) return false;
  const r = row as { readonly names: readonly string[]; readonly types: readonly Ty[] };
  return r.names.length === 2 && r.names[0] === "key" && r.names[1] === "value"
    && typeEqual(m, r.types[0]!, INCOMING_REF_KEY_TY) && typeEqual(m, r.types[1]!, POINTER_TY);
}

/** The expanded nodes of Set({ref Ref}) with n elements: three type nodes, the Set and two per element. */
export const reachedNodes = (n: number): number => 4 + 2 * n;

/**
 * The reached Set({ref Ref}): the checked seeds and further distinct Refs, none among the seeds.
 * The further Refs are sorted by one merge sort and merged with the seeds. An equal pair throws
 * TypeError; a result above MAX_NODES throws ExecutionLimit.
 */
export function reachedRefs(seeds: Value, found: readonly Uint8Array[], meter: ValueWork, work: DiscoverWork): Value {
  const s = open(seeds);
  if (!(meter instanceof ValueWork)) throw new TypeError("the meter must be a ValueWork");
  DiscoverWork.check(work);
  if (!setOf(meter, s, SEED_TY)) throw new TypeError("the seeds must be a Set({ref Ref})");
  if (!Array.isArray(found)) throw new TypeError("the further Refs must be an array");
  const n: unknown = found.length;
  if (typeof n !== "number" || !Number.isInteger(n) || n < 0) throw new TypeError("invalid array length");
  const old = s.payload as readonly (readonly P[])[];
  resultLimit(reachedNodes(old.length + n));
  if (n === 0) return seeds;
  const refs: Uint8Array[] = [];
  for (let i = 0; i < n; i += 1) {
    if (!Object.hasOwn(found, i)) throw new TypeError("a reached Ref is missing");
    const x: unknown = found[i];
    if (!isUint8Array(x) || Reflect.get(Uint8Array.prototype, "length", x) !== 32) throw new TypeError("a Ref address is 32 octets");
    refs.push(new Uint8Array(x));
  }
  const compare = (a: Uint8Array, b: Uint8Array) => {
    DiscoverWork.sortComparison(work);
    return element(meter, D_REF, a, b);
  };
  const order = mergeSort(refs.map((_, i) => i), (x, y) => compare(refs[x]!, refs[y]!));
  const rows: P[] = [];
  let i = 0;
  let last: Uint8Array | null = null;
  const push = (r: readonly P[]) => {
    const ref = r[0] as Uint8Array;
    if (last !== null && compare(last, ref) >= 0) throw new TypeError("the reached Refs must be distinct");
    last = ref;
    rows.push(r);
  };
  for (const t of order) {
    const ref = refs[t]!;
    while (i < old.length && compare(old[i]![0] as Uint8Array, ref) < 0) push(old[i++]!);
    push(Object.freeze<P[]>([ref]));
  }
  while (i < old.length) push(old[i++]!);
  return resultSet(s.type, rows, reachedNodes(rows.length)).result;
}

/** The checked union of the incoming responses of one discovery and its links. Fresh arrays. */
export interface BuiltPointers {
  readonly value: Value;
  /** starts[r]..starts[r + 1] are the contributor pairs of result row r; length u + 1. */
  readonly starts: Uint32Array;
  /** The response position of each contributor pair, ascending within each group; length s. */
  readonly demands: Uint32Array;
  /** The row position within that response; length s. */
  readonly rows: Uint32Array;
  /** The number of rows of each response; length of the responses. */
  readonly sizes: Uint32Array;
  /** Expanded type and payload nodes of the result. */
  readonly nodes: number;
}

/**
 * The Set(Pointer) of the value fields of checked incoming responses, ordered and distinct by the
 * five Pointer fields, with no attached key. `empty` is a checked empty Set(Pointer). Each
 * response must be a checked Set of {key {role Text, target Target}, value Pointer} holding one key throughout (one key
 * comparison per further row), so its value fields are already in Pointer order. A balanced merge
 * of adjacent runs in response order compares whole Pointers and links equal ones, so each group
 * lists its contributors in ascending response position. The result is sized before each
 * distinct row is admitted: 9 + 6u + h nodes for u Pointers, h of them with context Some.
 */
export function buildPointerUnion(empty: Value, responses: readonly Value[], meter: ValueWork, work: DiscoverWork): BuiltPointers {
  const es = open(empty);
  if (!(meter instanceof ValueWork)) throw new TypeError("the meter must be a ValueWork");
  DiscoverWork.check(work);
  if (es.type.k !== SET || (es.payload as readonly P[]).length !== 0) throw new TypeError("the result type must be an empty checked Set");
  const ty = es.type;
  if (!typeEqual(meter, (ty as { of: Ty }).of, POINTER_TY)) throw new TypeError("the result type must be Set(Pointer)");
  const ptr = (ty as { of: Ty }).of;
  if (!Array.isArray(responses)) throw new TypeError("the responses must be an array");
  const count: unknown = responses.length;
  if (typeof count !== "number" || !Number.isInteger(count) || count < 0) throw new TypeError("invalid array length");
  if (count > DEMAND_LIMITS.demands) throw new ExecutionLimit(`a discovery has more than ${DEMAND_LIMITS.demands} demands`);
  const sets: (readonly (readonly P[])[])[] = new Array(count);
  const sizes = new Uint32Array(count);
  let s = 0;
  for (let d = 0; d < count; d += 1) {
    if (!Object.hasOwn(responses, d)) throw new TypeError("a response is missing");
    const x: unknown = responses[d];
    if (typeof x !== "object" || x === null || !isChecked(x)) throw new TypeError("each response must be a checked Value");
    const r = open(x);
    if (!isIncomingResponse(meter, r.type)) throw new TypeError("each response is a Set of {key, value Pointer}");
    const keyTy = ((r.type as { of: Ty }).of as { types: readonly Ty[] }).types[0]!;
    const rows = r.payload as readonly (readonly P[])[];
    for (let t = 1; t < rows.length; t += 1) {
      DiscoverWork.keyCheck(work);
      if (element(meter, keyTy, rows[0]![0]!, rows[t]![0]!) !== 0) throw new TypeError("a response holds one key");
    }
    sets[d] = rows;
    sizes[d] = rows.length;
    s += rows.length;
    // Each real response row contains at least its 34-octet Ref: bound the links before allocating them.
    if (s * 34 > DEMAND_LIMITS.octets) throw new ExecutionLimit("too many received rows for a discovery");
  }

  const pairDemand = new Uint32Array(s);
  const pairRow = new Uint32Array(s);
  const runs0: Int32Array[] = [];
  for (let d = 0, p = 0; d < count; d += 1) {
    const run = new Int32Array(sizes[d]!);
    for (let r = 0; r < sizes[d]!; r += 1, p += 1) {
      pairDemand[p] = d;
      pairRow[p] = r;
      run[r] = p;
    }
    runs0.push(run);
  }
  const next = new Int32Array(s).fill(-1);
  const tail = new Int32Array(s);
  for (let p = 0; p < s; p += 1) tail[p] = p;
  const valueOf = (g: number): P => sets[pairDemand[g]!]![pairRow[g]!]![1]!;

  // Merge two adjacent runs: every contributor on the left has a lower response position.
  const merge = (left: Int32Array, right: Int32Array): Int32Array => {
    if (left.length === 0) return right;
    if (right.length === 0) return left;
    const out = new Int32Array(left.length + right.length);
    let x = 0;
    let y = 0;
    let o = 0;
    while (x < left.length && y < right.length) {
      const a = left[x]!;
      const b = right[y]!;
      DiscoverWork.comparison(work);
      const cmp = element(meter, ptr, valueOf(a), valueOf(b));
      if (cmp < 0) {
        out[o++] = a;
        x += 1;
      } else if (cmp > 0) {
        out[o++] = b;
        y += 1;
      } else {
        next[tail[a]!] = b;
        tail[a] = tail[b]!;
        out[o++] = a;
        x += 1;
        y += 1;
      }
    }
    while (x < left.length) out[o++] = left[x++]!;
    while (y < right.length) out[o++] = right[y++]!;
    return out.subarray(0, o);
  };
  let runs = runs0;
  while (runs.length > 1) {
    const merged: Int32Array[] = [];
    for (let t = 0; t < runs.length; t += 2) merged.push(t + 1 < runs.length ? merge(runs[t]!, runs[t + 1]!) : runs[t]!);
    runs = merged;
  }
  const groups = runs.length === 0 ? new Int32Array(0) : runs[0]!;

  let total = typeNodes(ty) + 1;
  resultLimit(total);
  const output: P[] = [];
  for (const g of groups) {
    const payload = valueOf(g);
    total += payloadNodes(ptr, payload);
    resultLimit(total);
    output.push(payload);
  }
  const u = output.length;
  const starts = new Uint32Array(u + 1);
  const demands = new Uint32Array(s);
  const rows = new Uint32Array(s);
  let w = 0;
  for (let r = 0; r < u; r += 1) {
    starts[r] = w;
    for (let p = groups[r]!; p !== -1; p = next[p]!) {
      demands[w] = pairDemand[p]!;
      rows[w] = pairRow[p]!;
      w += 1;
    }
  }
  starts[u] = w;
  if (w !== s) throw new Error("every received row belongs to exactly one group");
  const { result } = resultSet(ty, output, total);
  DiscoverWork.result(work, u, total, s);
  return { value: result, starts, demands, rows, sizes, nodes: total };
}

// ---------------------------------------------------------------------------------------------
// One correction rule on a supplied matching group: spec/alg2/08-discovery.md §§3–4, 11 §4 and
// 10 §2 under docs/alg2/3-30-matching.md, and on supplied headers and signer sets under
// docs/alg2/3-32-endpoints.md.
//
// checkRule checks [tests, fallback] once against parameter declarations, with no data. It first
// resolves the pair type of the whole rule from explicit endpoint selections: source and target,
// plus each of sourceHeader, sourceSigners, targetHeader and targetSigners that some test or
// predicate selects directly on the pair. Each test E is a Bool on that pair record, and may use
// ["matching", predicate] wherever a Bool can occur. A predicate is a Bool on {p Pointer, pair}.
// ["pointer", predicate] has the same environment and runs on the rows of a prepared pointers(source)
// input (docs/alg2/3-35-source-pointers.md). bindRule binds the checked plan to checked Values
// once. Both judgment calls check the whole incoming group. judgeWithSource also takes the
// prepared input when needed. judgeRule and the traversals refuse rules that require it.
// Before each test, run every predicate on its own input and retain all satisfying indices.
// Each reached site reads whether its list is nonempty. Run every test, even after a winner.
// Retain the bound rule, pair, inputs, test outcomes, winner or fallback and witnesses.

/** The three dispositions of a correction rule (08 §3). */
export type RuleDisposition = "ignore" | "dispute" | "suppress";
const RULE_DISPOSITIONS: readonly RuleDisposition[] = Object.freeze(["ignore", "dispute", "suppress"]);
/** Tests of one rule and entries of one supplied group, inclusive. */
export const MAX_RULE_TESTS = MAX_EXPRESSION_OCCURRENCES;
export const MAX_GROUP_ENTRIES = MAX_POINTERS;
/** The largest authored position: one below the local body ceiling of 65,536 pointers. */
export const MAX_GROUP_POSITION = MAX_POINTERS - 1;
const ENDPOINT_TYPES: readonly Ty[] = Object.freeze([
  optionOf(HEADER_TY), Object.freeze({ k: SET, of: SCALARS[7]! }), optionOf(HEADER_TY), Object.freeze({ k: SET, of: SCALARS[7]! }),
]);

/** The fixed shape of one of the sixteen pair types (11 §4): its record, the rule predicate's
 * current row {p Pointer, pair}, the selected endpoint names in field order and payload positions. */
interface PairShape {
  /** Endpoint weights summed: sourceHeader 1, sourceSigners 2, targetHeader 4, targetSigners 8. */
  readonly mask: number;
  readonly ty: Ty;
  readonly env: Ty;
  readonly endpoints: readonly string[];
  /** Payload positions of target, sourceHeader and targetHeader, or -1 for an absent header. */
  readonly target: number;
  readonly sourceHeader: number;
  readonly targetHeader: number;
}

/** The sixteen pair shapes, each built once. Field order is Text order: source, sourceHeader,
 * sourceSigners, target, targetHeader, targetSigners. Internal: no declaration allowance. */
const PAIR_SHAPES: readonly PairShape[] = Object.freeze(Array.from({ length: 16 }, (_, mask): PairShape => {
  const names: string[] = ["source"];
  const types: Ty[] = [D_REF];
  const endpoints: string[] = [];
  let target = -1;
  let sourceHeader = -1;
  let targetHeader = -1;
  for (let e = 0; e < 4; e += 1) {
    if (e === 2) {
      target = names.length;
      names.push("target");
      types.push(D_REF);
    }
    if ((mask & (1 << e)) === 0) continue;
    if (e === 0) sourceHeader = names.length;
    if (e === 2) targetHeader = names.length;
    names.push(ENDPOINTS[e]!);
    types.push(ENDPOINT_TYPES[e]!);
    endpoints.push(ENDPOINTS[e]!);
  }
  const ty = mask === 0 ? PAIR_TY : recordTy(names, types);
  return Object.freeze({
    mask, ty, env: recordTy(["p", "pair"], [POINTER_TY, ty]), endpoints: Object.freeze(endpoints), target, sourceHeader, targetHeader,
  });
}));

/**
 * Counts for one phase of rule work, alongside the expression counts of `expressions`, which a
 * caller may share with other operations. Pass a fresh meter to each phase to see that phase alone.
 * The meter only accumulates: allowances are fresh in every call.
 */
export class RuleWork {
  readonly #expressions: ExpressionWork;
  #tests = 0;
  #sites = 0;
  #entries = 0;
  #runs = 0;
  #hits = 0;
  #resolved = 0;
  #headers = 0;
  #visits = 0;
  #keys = 0;
  #indexes = 0;
  #groups = 0;
  #lookups = 0;
  #keyComparisons = 0;
  #positions = 0;

  constructor(expressions: ExpressionWork = new ExpressionWork()) {
    // Check each private field now, even if a later bind refuses before doing any metered work.
    if (!(expressions instanceof ExpressionWork) || !Work.isWork(ValueWork.budget(ExpressionWork.valueMeter(expressions)))) {
      throw new TypeError("a RuleWork needs an ExpressionWork with genuine nested meters");
    }
    this.#expressions = expressions;
  }

  /** Expression occurrences checked and executed, lookups, nodes and arithmetic units. */
  get expressions() { return this.#expressions; }
  /** Tests read while checking, or tests whose expression ran while judging. */
  get tests() { return this.#tests; }
  /** Matching, pointer, exists and correlate forms checked, or sites whose predicate ran over its whole
   * input while judging: the group for matching, the source rows for pointer, the equal group for
   * exists and the equal group of every source row for correlate. */
  get sites() { return this.#sites; }
  /** Group entries read and validated. */
  get entries() { return this.#entries; }
  /** Predicate runs: one per matching site and group entry, one per pointer site and source row, one
   * per exists site and member of the group its key E found, and one per correlate combination tested:
   * a source row and a member of the group its key E found. */
  get predicateRuns() { return this.#runs; }
  /** Satisfying group, source or relation indices retained, summed over every site: one per
   * satisfying combination (i, j) at a correlate site. */
  get hits() { return this.#hits; }
  /** Syntax occurrences read by the resolution pass before typing, each shared input per
   * appearance (docs/alg2/3-32-endpoints.md). Typing counts its own checked occurrences. */
  get resolved() { return this.#resolved; }
  /** Present headers of a supplied pair checked against their own endpoint while validating. */
  get headers() { return this.#headers; }
  /** Visits of exists and correlate sites: one per site and judgment, hidden sites included
   * (docs/alg2/3-37-earlier-rows.md, 3-38-correlate.md). An exists visit evaluates its key E once, a
   * correlate visit once per source row. */
  get visits() { return this.#visits; }
  /** Evaluations of a key F: one per row of G when a session first visits the site. */
  get keys() { return this.#keys; }
  /** Indexes built: one per exists or correlate site per rule session that visits it. */
  get indexes() { return this.#indexes; }
  /** Groups of equal F keys formed in those indexes. */
  get groups() { return this.#groups; }
  /** Lookups of a key E in an index, hit or miss: one per exists visit, one per correlate source row. */
  get lookups() { return this.#lookups; }
  /** Whole-key comparisons outside expressions: the sort and grouping of each index and each lookup. */
  get keyComparisons() { return this.#keyComparisons; }
  /** G positions retained: one per row of each index built and one per hit of an exists or correlate
   * site. */
  get positions() { return this.#positions; }

  toJSON() {
    return {
      tests: this.#tests,
      sites: this.#sites,
      entries: this.#entries,
      predicateRuns: this.#runs,
      hits: this.#hits,
      resolved: this.#resolved,
      headers: this.#headers,
      visits: this.#visits,
      keys: this.#keys,
      indexes: this.#indexes,
      groups: this.#groups,
      lookups: this.#lookups,
      keyComparisons: this.#keyComparisons,
      positions: this.#positions,
      expressions: this.#expressions.toJSON(),
    };
  }

  static expressionMeter(m: RuleWork): ExpressionWork { return m.#expressions; }
  static test(m: RuleWork): void { m.#tests++; }
  static sites(m: RuleWork, n: number): void { m.#sites += n; }
  static entry(m: RuleWork): void { m.#entries++; }
  static run(m: RuleWork): void { m.#runs++; }
  static hit(m: RuleWork): void { m.#hits++; }
  static resolved(m: RuleWork): void { m.#resolved++; }
  static header(m: RuleWork): void { m.#headers++; }
  static visit(m: RuleWork): void { m.#visits++; }
  static key(m: RuleWork): void { m.#keys++; }
  static index(m: RuleWork, groups: number, positions: number): void {
    m.#indexes++;
    m.#groups += groups;
    m.#positions += positions;
  }
  static lookup(m: RuleWork): void { m.#lookups++; }
  static keyComparison(m: RuleWork): void { m.#keyComparisons++; }
  static positions(m: RuleWork, n: number): void { m.#positions += n; }
}

export type CheckRuleResult =
  | { readonly ok: true; readonly plan: CheckedRule }
  | { readonly ok: false; readonly reason: "invalid-program" };
export type BindRuleResult =
  | { readonly ok: true; readonly rule: BoundRule }
  | { readonly ok: false; readonly reason: "invalid-binding" };

/** What a checked rule shows before any binding. Fresh on every call. */
export interface RuleFields {
  readonly tests: number;
  readonly dispositions: RuleDisposition[];
  readonly fallback: RuleDisposition;
  /** Matching, pointer, exists and correlate forms of each test, unreachable ones included. */
  readonly sites: number[];
  /** Whether any test has a matching form. A pointer form never sets it: see ruleNeeds. */
  readonly matching: boolean;
  /** The declared parameter names in name order: the positions of ruleParameter. */
  readonly parameters: string[];
}

interface RulePlan {
  readonly decls: Declarations;
  /** Each test's E in test order. */
  readonly roots: readonly Node[];
  readonly dispositions: readonly RuleDisposition[];
  /** Each test's matching, pointer, exists and correlate sites in tree order. */
  readonly sites: readonly (readonly Site[])[];
  /** The first site of each test in the judgment's flat site array, then the total. */
  readonly base: readonly number[];
  /** The kind of each site in that flat order: MATCHING_SITE, POINTER_SITE, EXISTS_SITE or
   * CORRELATE_SITE. */
  readonly kinds: Uint8Array;
  /** Whether any site, reachable or not, is a matching form: the rule needs the incoming group. */
  readonly matching: boolean;
  /** Whether any site, reachable or not, is a pointer or correlate form: the rule needs
   * pointers(source). */
  readonly pointers: boolean;
  readonly fallback: RuleDisposition;
  /** The pair type resolved from the whole rule before typing. */
  readonly shape: PairShape;
  /** In a program rule (docs/alg2/3-48-program-grants.md, 3-49-program-correlate.md), the Set type of
   * each exists or correlate operand in one shared appearance order: test order, then tree order
   * within a test, repeats included. Appearance j is
   * bound after the declarations, at site relation decls.names.length + j, by bindProgramRule
   * alone, and has no name. Empty for a standalone rule. */
  readonly operands: readonly Ty[];
}

const checkedRule = Symbol("checked rule");
let makeRule: (plan: RulePlan) => CheckedRule;
let openRule: (value: unknown) => RulePlan;

/** One checked correction rule with its declarations. Immutable and reusable across bindings. */
export class CheckedRule {
  readonly #plan: RulePlan;
  private constructor(token: typeof checkedRule, plan: RulePlan) {
    if (token !== checkedRule) throw new TypeError("use checkRule to construct a CheckedRule");
    this.#plan = plan;
    Object.freeze(this);
  }
  static {
    makeRule = (plan) => new CheckedRule(checkedRule, plan);
    openRule = (value) => {
      if (typeof value !== "object" || value === null || !(#plan in value)) {
        throw new TypeError("expected a CheckedRule from checkRule");
      }
      return (value as CheckedRule).#plan;
    };
  }
}

/** A primitive Text ignore, dispute or suppress. */
function ruleDisposition(b: Build, x: unknown): RuleDisposition {
  if (typeof x !== "string") throw new Invalid();
  const at = RULE_DISPOSITIONS.indexOf(b.text(x) as RuleDisposition);
  if (at < 0) throw new Invalid();
  return RULE_DISPOSITIONS[at]!;
}

/**
 * Checks one rule [tests, fallback] (docs/alg2/3-30-matching.md, "Check once, bind, then judge", and
 * docs/alg2/3-32-endpoints.md, "One pair type before checking expressions"). The declarations come
 * first, as for checkExpression. Then one resolution pass reads the rule once per appearance into a
 * private snapshot: each test [E, disposition] left to right, E before its disposition, then the
 * fallback. It inspects every test, arm and predicate, checks shapes, levels and occurrence counts,
 * reads and checks each type supplied to `none`, and throws Unimplemented at an earlier-instruction
 * operand of exists or correlate; no expression form is deferred (docs/alg2/3-58-bytes.md). It collects every explicit
 * endpoint selection: field(row, name) in a test or in the key E of an exists form, and
 * field(field(row, "pair"), name) inside any predicate and in the key E of a correlate form. The key
 * F of either form selects none. Those fields join source and target in the pair type of the whole
 * rule (11 §4). Then typing checks each test's E from the snapshot in test order: Bool on that pair,
 * each matching or pointer predicate Bool on {p Pointer, pair}; for exists, E on the pair, F on a
 * row of its relation with exactly E's type, and the predicate Bool on {g, pair}
 * (docs/alg2/3-37-earlier-rows.md); for correlate, E on {p, pair}, F the same and the predicate Bool
 * on {g, p, pair} (docs/alg2/3-38-correlate.md). No syntax is read twice.
 * One allowance per rule of MAX_EXPRESSION_OCCURRENCES occurrences,
 * MAX_DECLARATION_NODES declaration nodes and MAX_CHECK_VISITS structural visits. Internal row types
 * draw on none. Each form counts one level and each of its expressions begins at the next level,
 * under MAX_EXPRESSION_LEVELS from each E at one. The relation operand of exists or correlate is no
 * occurrence.
 * More than MAX_RULE_TESTS tests stop before any is read. A fault gives invalid-program. Local
 * limits throw ExecutionLimit. Host errors propagate. Nothing executes.
 */
export function checkRule(
  rule: unknown,
  parameters: readonly ParameterDeclaration[],
  meter: RuleWork = new RuleWork(),
): CheckRuleResult {
  if (!(meter instanceof RuleWork)) throw new TypeError("the meter must be a RuleWork");
  return checkRuleIn(rule, parameters, meter, undefined);
}

/**
 * checkRule for the rule item of one correct instruction of a program (docs/alg2/3-46-handoff.md,
 * "Check the instruction from bytes", items 2 and 3). The caller declares only the program's value
 * parameters, as checked program types. The same two passes read the decoded tree: the resolution
 * pass decodes each embedded literal pair and reads each `none` type item when it reaches them,
 * once, through the program's resolvers; typing then works from that snapshot. A binder also
 * avoids the program's whole namespace, later declarations included. At an exists or correlate form
 * in a test (docs/alg2/3-48-program-grants.md, 3-49-program-correlate.md) the pass checks its arity,
 * then resolves A once through
 * `operand`, the program's resolver of a relation parameter or an earlier result by exact label,
 * then reads E, F and the predicate; the resolved Set type occupies its expanded size in the
 * declaration allowance, and the appearance is bound later by bindProgramRule after the value
 * parameters, under no name. Without a resolver either form stops locally with Unimplemented
 * before reading its operands. A fault the pass already
 * found wins; a type error that only typing could find is not yet checked. The four forms nested
 * inside a correction form, and every other fault, give invalid-program.
 */
export function checkProgramRule(
  rule: unknown,
  parameters: readonly ProgramDeclaration[],
  context: ProgramContext,
  meter: RuleWork,
  operand?: (A: unknown) => ProgramType | null,
): CheckRuleResult {
  if (!(meter instanceof RuleWork)) throw new TypeError("the meter must be a RuleWork");
  if (operand !== undefined && typeof operand !== "function") throw new TypeError("the operand resolver must be a function");
  return checkRuleIn(rule, parameters, meter, openContext(context), operand);
}

function checkRuleIn(
  rule: unknown, parameters: unknown, meter: RuleWork, context: ProgramState | undefined,
  operand?: (A: unknown) => ProgramType | null,
): CheckRuleResult {
  const xm = RuleWork.expressionMeter(meter);
  const b = new Build(ExpressionWork.valueMeter(xm));
  try {
    const decls = declarations(b, xm, parameters, context !== undefined);
    ExpressionWork.declarationNodes(xm, MAX_NODES - b.remaining);
    if (!Array.isArray(rule)) throw new Invalid();
    const length: number = rule.length;
    if (length !== 2) throw new Invalid();
    const tests: unknown = rule[0];
    if (!Array.isArray(tests)) throw new Invalid();
    const count: number = tests.length;
    if (!Number.isSafeInteger(count) || count < 0) throw new Invalid();
    if (count > MAX_RULE_TESTS) throw new ExecutionLimit(`a rule exceeds ${MAX_RULE_TESTS} tests`);
    // Resolution: one read of every appearance, before any type is checked.
    const r = new Resolve(b, xm, meter, context, operand);
    // Each test has at least one occurrence.
    r.requireOccurrences(count);
    const snapshots: Snap[] = [];
    const dispositions: RuleDisposition[] = [];
    for (let i = 0; i < count; i += 1) {
      const test: unknown = tests[i];
      if (!Array.isArray(test)) throw new Invalid();
      const arity: number = test.length;
      if (arity !== 2) throw new Invalid();
      RuleWork.test(meter);
      snapshots.push(resolve(r, test[0], 1, IN_TEST));
      dispositions.push(ruleDisposition(b, test[1]));
    }
    const fallback = ruleDisposition(b, rule[1]);
    const shape = PAIR_SHAPES[r.mask]!;
    // Typing, in test order, from the snapshot alone.
    const c = new Compile(b, xm, shape.ty, decls);
    c.env = shape.env;
    c.pair = shape.ty;
    c.context = context;
    if (context !== undefined) c.operands = r.operands;
    c.requireOccurrences(count);
    const roots: Node[] = [];
    const sites: (readonly Site[])[] = [];
    const base: number[] = [0];
    for (let i = 0; i < count; i += 1) {
      c.sites = [];
      const root = compile(c, snapshots[i], 1);
      if (root.ty.k !== BOOL.k) throw new Invalid();
      const own = Object.freeze(c.sites);
      c.sites = undefined;
      RuleWork.sites(meter, own.length);
      roots.push(root);
      sites.push(own);
      base.push(base[i]! + own.length);
    }
    // Both requirements are fixed here, by direct flags, so no later reader walks a tree again.
    const flat = Uint8Array.from(c.kinds);
    return {
      ok: true,
      plan: makeRule(Object.freeze({
        decls,
        roots: Object.freeze(roots),
        dispositions: Object.freeze(dispositions),
        sites: Object.freeze(sites),
        base: Object.freeze(base),
        kinds: flat,
        matching: flat.includes(MATCHING_SITE),
        // A correlate site needs pointers(source) too, even with an empty relation, and never the group.
        pointers: flat.includes(POINTER_SITE) || flat.includes(CORRELATE_SITE),
        fallback,
        shape,
        operands: Object.freeze(r.operands.slice()),
      })),
    };
  } catch (error) {
    if (error instanceof Invalid) return { ok: false, reason: "invalid-program" };
    throw error;
  }
}

/** State of one resolution pass over a rule: the remaining occurrences shared by every test, the
 * arrays on the active path and the endpoint selections found so far. */
class Resolve {
  remaining = MAX_EXPRESSION_OCCURRENCES;
  mask = 0;
  readonly path = new Set<object>();
  readonly b: Build;
  readonly xm: ExpressionWork;
  readonly meter: RuleWork;
  /** In a program (docs/alg2/3-46-handoff.md), its resolvers of literal pairs and type items. */
  readonly context: ProgramState | undefined;
  /** In a program (docs/alg2/3-48-program-grants.md, 3-49-program-correlate.md), the resolver of an
   * exists or correlate operand A against the program's relation parameters and earlier results,
   * null for any fault. */
  readonly operand: ((A: unknown) => ProgramType | null) | undefined;
  /** The checked Set type of each exists or correlate operand resolved so far, in appearance order. */
  readonly operands: Ty[] = [];
  constructor(
    b: Build, xm: ExpressionWork, meter: RuleWork, context: ProgramState | undefined = undefined,
    operand: ((A: unknown) => ProgramType | null) | undefined = undefined,
  ) {
    this.b = b;
    this.xm = xm;
    this.meter = meter;
    this.context = context;
    this.operand = operand;
  }
  /** A supplied count of operands, each at least one occurrence, checked before any is read. */
  requireOccurrences(count: number): void {
    if (!Number.isSafeInteger(count) || count < 0) throw new Invalid();
    if (count > this.remaining) {
      throw new ExecutionLimit(`an expression exceeds ${MAX_EXPRESSION_OCCURRENCES} occurrences`);
    }
  }
}

/** A name, selector or variant code: copied only when primitive. Typing checks its value. */
function primitive(x: unknown): unknown {
  if ((typeof x === "object" && x !== null) || typeof x === "function") throw new Invalid();
  return x;
}

/** The endpoint weight of a selector, or 0. */
function endpointWeight(selector: unknown): number {
  if (typeof selector !== "string") return 0;
  const e = ENDPOINTS.indexOf(selector);
  return e < 0 ? 0 : 1 << e;
}

/** Where an appearance of rule syntax sits: in a test, inside a predicate of any correction form or the
 * key E of a correlate form, in the key E of an exists form or in the key F of either
 * (docs/alg2/3-37-earlier-rows.md, item 3, and docs/alg2/3-38-correlate.md, item 2). */
const IN_TEST = 0;
const IN_PREDICATE = 1;
const IN_PAIR_KEY = 2;
const IN_ROW_KEY = 3;

/**
 * Read one appearance of rule syntax into a snapshot (docs/alg2/3-32-endpoints.md, items 2 and 5,
 * and docs/alg2/3-37-earlier-rows.md, items 2 and 3). The same level, cycle, occurrence and arity
 * checks as typing, in the same order per node. Each index is read once, the relation operand of
 * exists and correlate included. No expression tag is deferred here (docs/alg2/3-57-occurrences.md).
 * Only the program path resolves earlier instruction operands. Records an explicit endpoint
 * selection on the pair: field(row, name) in a test or in an exists key E,
 * field(field(row, "pair"), name) inside any predicate or correlate key E, and none in a key F.
 */
function resolve(r: Resolve, syntax: unknown, level: number, mode: number): Snap {
  if (level > MAX_EXPRESSION_LEVELS) throw new ExecutionLimit(`an expression exceeds ${MAX_EXPRESSION_LEVELS} levels`);
  if (!Array.isArray(syntax)) throw new Invalid();
  if (r.path.has(syntax)) throw new Invalid(); // a cycle
  r.requireOccurrences(1);
  r.remaining--;
  RuleWork.resolved(r.meter);
  r.path.add(syntax);
  const length: number = syntax.length;
  if (!Number.isSafeInteger(length) || length < 1) throw new Invalid();
  const tag: unknown = syntax[0];
  const arity = (n: number) => {
    if (length !== n) throw new Invalid();
  };
  const next = (x: unknown) => resolve(r, x, level + 1, mode);
  let out: unknown[];
  switch (tag) {
    case "literal": {
      arity(2);
      let literal: unknown = syntax[1];
      // A program supplies the embedded [type, payload] item, decoded once, here.
      if (r.context !== undefined && Array.isArray(literal)) literal = r.context.literal(literal);
      if (typeof literal !== "object" || literal === null) throw new Invalid();
      if (!isChecked(literal)) {
        if (literal instanceof Value) throw new TypeError("expected a checked Value from makeValue");
        throw new Invalid();
      }
      out = [tag, literal];
      break;
    }
    case "row":
      arity(1);
      out = [tag];
      break;
    case "param":
    case "local":
      arity(2);
      out = [tag, primitive(syntax[1])];
      break;
    case "record": {
      arity(2);
      const fields: unknown = syntax[1];
      if (!Array.isArray(fields)) throw new Invalid();
      const count: number = fields.length;
      r.requireOccurrences(count);
      const copy: Snap[] = [];
      for (let i = 0; i < count; i += 1) {
        const pair: unknown = fields[i];
        if (!Array.isArray(pair) || pair.length !== 2) throw new Invalid();
        const name = primitive(pair[0]);
        copy.push(Object.freeze([name, next(pair[1])]));
      }
      out = [tag, Object.freeze(copy)];
      break;
    }
    case "tuple": {
      arity(2);
      const items: unknown = syntax[1];
      if (!Array.isArray(items)) throw new Invalid();
      const count: number = items.length;
      if (count === 0) throw new Invalid();
      r.requireOccurrences(count);
      const copy: Snap[] = [];
      for (let i = 0; i < count; i += 1) copy.push(next(items[i]));
      out = [tag, Object.freeze(copy)];
      break;
    }
    case "field": {
      arity(3);
      const of = next(syntax[1]);
      const selector = primitive(syntax[2]);
      // Only the two literal shapes of 11 §4 select an endpoint. Aliases, parameters, constructed
      // records and other rows never do, nor any selection in the key F of a relation row.
      const onPair = mode === IN_PREDICATE
        ? of[0] === "field" && of[2] === "pair" && (of[1] as Snap)[0] === "row"
        : mode !== IN_ROW_KEY && of[0] === "row";
      if (onPair) r.mask |= endpointWeight(selector);
      out = [tag, of, selector];
      break;
    }
    case "eq":
    case "ne":
    case "lt":
    case "le":
    case "gt":
    case "ge":
    case "member":
    case "prefix":
    case "occurrence":
    case "and":
    case "or":
    case "mul":
    case "add":
    case "sub":
    case "div": {
      arity(3);
      const left = next(syntax[1]);
      out = [tag, left, next(syntax[2])];
      break;
    }
    case "not":
    case "some":
      arity(2);
      out = [tag, next(syntax[1])];
      break;
    case "if": {
      arity(4);
      const condition = next(syntax[1]);
      const then = next(syntax[2]);
      out = [tag, condition, then, next(syntax[3])];
      break;
    }
    case "inject":
    case "is":
    case "extract": {
      arity(3);
      const v = primitive(syntax[1]);
      out = [tag, v, next(syntax[2])];
      break;
    }
    case "none": {
      arity(2);
      out = [tag, resolvedType(r, syntax[1])];
      break;
    }
    case "list":
    case "set": {
      // docs/alg2/3-52-collection-items.md, item 2: T is read here once, as for `none`, then the
      // items array, with room for its length before any entry is read. Each item keeps this
      // pass's mode, so a direct endpoint selection inside an item, chosen or not, is collected.
      arity(3);
      const of = resolvedType(r, syntax[1]);
      const items: unknown = syntax[2];
      if (!Array.isArray(items)) throw new Invalid();
      const count: number = items.length;
      r.requireOccurrences(count);
      const copy: Snap[] = [];
      for (let i = 0; i < count; i += 1) copy.push(next(items[i]));
      out = [tag, of, Object.freeze(copy)];
      break;
    }
    case "case": {
      arity(5);
      const option = next(syntax[1]);
      const absent = next(syntax[2]);
      const name = primitive(syntax[3]);
      out = [tag, option, absent, name, next(syntax[4])];
      break;
    }
    case "matching":
    case "pointer":
      // Only in a test, never inside an argument of a correction form (11 §4). Both predicates see
      // the same pair.
      if (mode !== IN_TEST) throw new Invalid();
      arity(2);
      out = [tag, resolve(r, syntax[1], level + 1, IN_PREDICATE)];
      break;
    case "exists":
    case "correlate": {
      if (mode !== IN_TEST) throw new Invalid();
      // In a program both forms resolve A through the program's operand resolver
      // (docs/alg2/3-48-program-grants.md and docs/alg2/3-49-program-correlate.md, item 1). Without
      // one, either form stops locally before its operands are read.
      if (r.context !== undefined && r.operand === undefined) {
        throw new Unimplemented(`the ${tag} form of a program rule is not implemented`);
      }
      arity(5);
      const operand: unknown = syntax[1];
      let A: Snap;
      if (r.context !== undefined) {
        // docs/alg2/3-48-program-grants.md, item 2, and docs/alg2/3-49-program-correlate.md, item 1: for
        // exists and correlate alike, A names a relation parameter or one earlier result,
        // resolved once per appearance against the program before E, F and the predicate. Its
        // checked Set type occupies its full expanded size in the rule's declaration allowance, as a
        // declared relation does. The snapshot keeps only the appearance number.
        const checked = r.operand!(operand);
        if (checked === null) throw new Invalid();
        const ty = openProgramType(checked);
        if (!(ty.k === SET && isRowType((ty as { of: Ty }).of))) throw new Invalid();
        const before = r.b.remaining;
        const size = typeNodes(ty);
        r.b.requireNodes(size);
        r.b.remaining -= size;
        ExpressionWork.declarationNodes(r.xm, before - r.b.remaining);
        A = Object.freeze([r.operands.length]);
        r.operands.push(ty);
      } else {
        // The relation operand, read once: [name], or a deferred [instructionName, resultLabel] with
        // two valid nonempty names. Typing looks the name up among the declarations.
        if (!Array.isArray(operand)) throw new Invalid();
        const width: number = operand.length;
        if (width === 2) {
          if (r.b.text(operand[0]) === "" || r.b.text(operand[1]) === "") throw new Invalid();
          throw new Unimplemented("an earlier-instruction operand is not implemented");
        }
        if (width !== 1) throw new Invalid();
        A = Object.freeze([primitive(operand[0])]);
      }
      // The key E of exists sees the pair itself; the key E of correlate sees {p, pair}, so only a
      // direct selection on row.pair is an endpoint there, as in a predicate.
      const E = resolve(r, syntax[2], level + 1, tag === "exists" ? IN_PAIR_KEY : IN_PREDICATE);
      const F = resolve(r, syntax[3], level + 1, IN_ROW_KEY);
      out = [tag, A, E, F, resolve(r, syntax[4], level + 1, IN_PREDICATE)];
      break;
    }
    default:
      throw new Invalid();
  }
  r.path.delete(syntax);
  return Object.freeze(out);
}

/**
 * The type supplied to `none`, `list` or `set` in a rule, read and checked once by the resolution
 * pass. It shares the allowance of the declarations. Typing reads the checked copy. A program
 * supplies the type item itself, read under the strict wire rules once, here.
 */
function resolvedType(r: Resolve, supplied: unknown): CheckedTypeInput {
  let input = supplied;
  if (r.context !== undefined) {
    input = r.context.type(input);
    if (input === null) throw new Invalid();
  }
  const before = r.b.remaining;
  const of = checkType(r.b, input, 1);
  ExpressionWork.declarationNodes(r.xm, before - r.b.remaining);
  return new CheckedTypeInput(of);
}

/** The resolved pair of a checked rule: its exact record type and the selected endpoint names in
 * field order. Read from the plan; no syntax or test is walked again. Fresh on every call. */
export interface RulePairFields {
  readonly type: ValueType;
  readonly endpoints: string[];
}

export function rulePair(plan: CheckedRule): RulePairFields {
  const shape = openRule(plan).shape;
  return { type: showType(shape.ty), endpoints: [...shape.endpoints] };
}

/** The plan's shape, read from what checking kept. No tree is walked again. */
export function inspectRule(plan: CheckedRule): RuleFields {
  const p = openRule(plan);
  return {
    tests: p.roots.length,
    dispositions: [...p.dispositions],
    fallback: p.fallback,
    sites: p.sites.map((s) => s.length),
    matching: p.matching,
    parameters: [...p.decls.names],
  };
}

/**
 * The distinct value parameter names a checked rule reads, in Text order: every test and every
 * site's predicate and keys, reachable or not. One lookup per node visited.
 */
export function ruleParameters(plan: CheckedRule, meter: ExpressionWork): string[] {
  if (!(meter instanceof ExpressionWork)) throw new TypeError("the meter must be an ExpressionWork");
  const p = openRule(plan);
  const seen = new Uint8Array(p.decls.names.length);
  const stack: Node[] = [...p.roots];
  for (const test of p.sites) {
    for (const site of test) {
      stack.push(site.predicate);
      if (site.left !== null) stack.push(site.left);
      if (site.right !== null) stack.push(site.right);
    }
  }
  while (stack.length > 0) {
    const n = stack.pop()!;
    ExpressionWork.lookup(meter);
    if (n.op === X_PARAM) seen[n.at] = 1;
    for (const k of n.kids) stack.push(k);
  }
  const out: string[] = [];
  for (let i = 0; i < seen.length; i += 1) if (seen[i] === 1) out.push(p.decls.names[i]!);
  return out;
}

/** The two independent inputs a checked rule needs beyond its pair. Fresh on every call. */
export interface RuleNeeds {
  /** A matching site anywhere, hidden ones included: the complete incoming group. */
  readonly matching: boolean;
  /** A pointer or correlate site anywhere, hidden ones included: one prepared pointers(source) input,
   * even when the relation of a correlate site is empty. */
  readonly pointers: boolean;
}

/** Both requirements, read from two flags fixed while checking. No tree or test is walked. */
export function ruleNeeds(plan: CheckedRule): RuleNeeds {
  const p = openRule(plan);
  return { matching: p.matching, pointers: p.pointers };
}

/** The kind of one site by test and zero-based site in tree order. Bad positions throw RangeError. */
export function ruleSite(plan: CheckedRule, test: number, site: number): SiteKind {
  const p = openRule(plan);
  return siteKind(p, test, site);
}

function siteKind(p: RulePlan, test: number, site: number): SiteKind {
  at(at(p.sites, test), site);
  return SITE_KINDS[p.kinds[p.base[test]! + site]!]!;
}

/** What a checked plan shows of one exists or correlate site. Fresh on every call. */
export interface ExistsSiteFields {
  /** The declared relation G by name, and its position among the declarations in name order. A
   * program operand has the empty name and position -1. Its appearance is available through
   * ruleOperand for exists or ruleCorrelateOperand for correlate. */
  readonly relation: string;
  readonly position: number;
  /** The common type of the keys E and F. */
  readonly key: ValueType;
}

/**
 * One exists site by test and zero-based site of any kind in tree order, read from the plan
 * (docs/alg2/3-37-earlier-rows.md, item 4), or null for a site of another kind. Bad positions
 * throw RangeError. No tree is walked.
 */
export function ruleExists(plan: CheckedRule, test: number, site: number): ExistsSiteFields | null {
  return relationSite(plan, test, site, EXISTS_SITE);
}

/**
 * One correlate site by test and zero-based site of any kind in tree order, read from the plan
 * (docs/alg2/3-38-correlate.md, item 3): its relation by name and checked position and the key type,
 * or null for a site of another kind. Bad positions throw RangeError. No tree is walked.
 */
export function ruleCorrelate(plan: CheckedRule, test: number, site: number): ExistsSiteFields | null {
  return relationSite(plan, test, site, CORRELATE_SITE);
}

function relationSite(plan: CheckedRule, test: number, site: number, kind: number): ExistsSiteFields | null {
  const p = openRule(plan);
  const x = at(at(p.sites, test), site);
  if (x.kind !== kind) return null;
  const g = siteRelation(p, x.relation);
  return { relation: g.name, position: g.position, key: showType(x.left!.ty) };
}

/** One test's disposition and site count of every kind, without reading any other test. */
export function ruleTest(plan: CheckedRule, test: number): { readonly disposition: RuleDisposition; readonly sites: number } {
  const p = openRule(plan);
  const disposition = at(p.dispositions, test);
  return { disposition, sites: p.sites[test]!.length };
}

interface Bound {
  readonly plan: RulePlan;
  readonly handle: CheckedRule;
  /** The declarations' payloads in name order, then the payloads of the program's relation operands. */
  readonly params: readonly P[];
  /** The caller's immutable Values in declaration (name) order. */
  readonly values: readonly Value[];
  /** A program rule's relation operands in appearance order, borrowed; empty otherwise. */
  readonly relations: readonly Value[];
}

const boundRule = Symbol("bound rule");
let makeBound: (bound: Bound) => BoundRule;
let openBound: (value: unknown) => Bound;

/** A checked rule bound to checked Values. Immutable and reusable across judgments. */
export class BoundRule {
  readonly #bound: Bound;
  private constructor(token: typeof boundRule, bound: Bound) {
    if (token !== boundRule) throw new TypeError("use bindRule to construct a BoundRule");
    this.#bound = bound;
    Object.freeze(this);
  }
  static {
    makeBound = (bound) => new BoundRule(boundRule, bound);
    openBound = (value) => {
      if (typeof value !== "object" || value === null || !(#bound in value)) {
        throw new TypeError("expected a BoundRule from bindRule");
      }
      return (value as BoundRule).#bound;
    };
  }
  /** The checked plan this binding used. */
  get plan(): CheckedRule { return this.#bound.handle; }
}

/**
 * Binds a checked rule by name, as runExpression binds (docs/alg2/3-3-row-keys.md). Every declared
 * parameter needs exactly one binding of its whole type, even when no test uses it. A missing,
 * extra, repeated, malformed or mistyped binding gives invalid-binding. More bindings than
 * declarations refuse before any entry is read. A forged Value throws TypeError. Nothing executes.
 */
export function bindRule(plan: CheckedRule, bindings: readonly Binding[], meter: RuleWork = new RuleWork()): BindRuleResult {
  const p = openRule(plan);
  if (!(meter instanceof RuleWork)) throw new TypeError("the meter must be a RuleWork");
  const xm = RuleWork.expressionMeter(meter);
  const refused = { ok: false, reason: "invalid-binding" } as const;
  // A program rule's relation operands have no name: only bindProgramRule supplies them.
  if (p.operands.length > 0) return refused;
  const supplied = readBindings(bindings, p.decls);
  if (supplied === undefined) return refused;
  const values: Value[] = new Array(p.decls.names.length);
  const params = placeBindings(ExpressionWork.valueMeter(xm), xm, p.decls, supplied, values);
  if (params === undefined) return refused;
  return { ok: true, rule: makeBound(Object.freeze({ plan: p, handle: plan, params, values: Object.freeze(values), relations: Object.freeze([]) })) };
}

/**
 * Binds a program rule (docs/alg2/3-48-program-grants.md, "Follow demand in both directions"): its
 * value parameters by name as bindRule binds them, then the actual Value of each exists or correlate operand in
 * appearance order, each borrowed and checked once against its checked Set type. A missing, extra
 * or mistyped relation gives invalid-binding. No relation is copied and nothing executes.
 */
export function bindProgramRule(
  plan: CheckedRule, bindings: readonly Binding[], relations: readonly Value[], meter: RuleWork,
): BindRuleResult {
  const p = openRule(plan);
  if (!(meter instanceof RuleWork)) throw new TypeError("the meter must be a RuleWork");
  if (!Array.isArray(relations)) throw new TypeError("the relations must be an array of Values");
  const xm = RuleWork.expressionMeter(meter);
  const vm = ExpressionWork.valueMeter(xm);
  const refused = { ok: false, reason: "invalid-binding" } as const;
  const supplied = readBindings(bindings, p.decls);
  if (supplied === undefined) return refused;
  const values: Value[] = new Array(p.decls.names.length);
  const params = placeBindings(vm, xm, p.decls, supplied, values);
  if (params === undefined) return refused;
  const own = relationPayloads(vm, p, relations);
  if (own === undefined) return refused;
  return {
    ok: true,
    rule: makeBound(Object.freeze({
      plan: p, handle: plan, params: Object.freeze([...params, ...own.payloads]), values: Object.freeze(values), relations: own.values,
    })),
  };
}

/** Each supplied relation operand of a program rule, read once and checked against its Set type. */
function relationPayloads(
  vm: ValueWork, p: RulePlan, relations: readonly unknown[],
): { readonly values: readonly Value[]; readonly payloads: readonly P[] } | undefined {
  const count: number = relations.length;
  if (count !== p.operands.length) return undefined;
  const values: Value[] = [];
  const payloads: P[] = [];
  for (let j = 0; j < count; j += 1) {
    const x: unknown = relations[j];
    const opened = open(x);
    if (!typeEqual(vm, p.operands[j]!, opened.type)) return undefined;
    values.push(x as Value);
    payloads.push(opened.payload);
  }
  return { values: Object.freeze(values), payloads: Object.freeze(payloads) };
}

/** The bound Value of a site's relation: a declaration, or a program rule's relation operand. */
function boundRelation(b: Bound, relation: number): Value {
  const n = b.plan.decls.names.length;
  return relation < n ? b.values[relation]! : b.relations[relation - n]!;
}

/** The declared name and row type of a site's relation. A program rule's relation operand has the
 * empty name, which no declaration can carry, and position -1. */
function siteRelation(p: RulePlan, relation: number): { readonly name: string; readonly position: number; readonly row: Ty } {
  const n = p.decls.names.length;
  if (relation < n) return { name: p.decls.names[relation]!, position: relation, row: (p.decls.types[relation] as { of: Ty }).of };
  return { name: "", position: -1, row: (p.operands[relation - n] as { of: Ty }).of };
}

/**
 * The exists operand of one site of a program rule (docs/alg2/3-48-program-grants.md, item 4): its
 * appearance number in test then tree order, so operand 2 + j of its correct instruction, or null
 * for a site of another kind or a standalone rule. Bad positions throw RangeError.
 */
export function ruleOperand(plan: CheckedRule, test: number, site: number): number | null {
  return siteOperand(plan, test, site, EXISTS_SITE);
}

/**
 * The operand of one correlate site of a program rule (docs/alg2/3-49-program-correlate.md, item 3):
 * its appearance number in the same order as the exists operands, so operand 2 + j of its correct
 * instruction, or null for a site of another kind or a standalone rule. Bad positions throw RangeError.
 */
export function ruleCorrelateOperand(plan: CheckedRule, test: number, site: number): number | null {
  return siteOperand(plan, test, site, CORRELATE_SITE);
}

function siteOperand(plan: CheckedRule, test: number, site: number, kind: number): number | null {
  const p = openRule(plan);
  const x = at(at(p.sites, test), site);
  if (x.kind !== kind || x.relation < p.decls.names.length) return null;
  return x.relation - p.decls.names.length;
}

/** The number of exists and correlate operands of a program rule: 0 for a standalone rule. */
export function ruleOperands(plan: CheckedRule): number {
  return openRule(plan).operands.length;
}

/** The bound Value at one position of the checked declarations, which are in name order. */
export function ruleParameter(rule: BoundRule, position: number): Value {
  return at(openBound(rule).values, position);
}

/** The allowances of one judgment. Only tests lower them; none can be raised. */
export interface RuleLimits {
  readonly steps: number;
  readonly components: number;
  readonly units: number;
}
export { RULE_LIMITS };

function ruleBudget(limits: unknown): RunBudget {
  if (typeof limits !== "object" || limits === null) throw new TypeError("the limits must be RuleLimits");
  const lowered = (n: unknown, max: number): number => {
    if (typeof n !== "number" || !Number.isSafeInteger(n) || n < 0 || n > max) {
      throw new TypeError("a private limit can only be lowered");
    }
    return n;
  };
  const l = limits as Record<string, unknown>;
  return {
    steps: lowered(l.steps, MAX_OPERATION_STEPS),
    components: lowered(l.components, MAX_OPERATION_COMPONENTS),
    units: lowered(l.units, MAX_ARITHMETIC_UNITS),
    ceiling: MAX_NODES,
    octets: MAX_CONVERSION_OCTETS,
  };
}

interface Judged {
  readonly bound: Bound;
  readonly rule: BoundRule;
  readonly pair: Value;
  readonly group: readonly Value[];
  /** The prepared pointers(source) input exactly when the rule has a pointer or correlate site, else
   * null. */
  readonly source: SourcePointers | null;
  readonly outcomes: readonly boolean[];
  /** The first true test, or -1 for the fallback. */
  readonly winner: number;
  /** The satisfying indices of each site, flat in test then tree order: group entries, source rows,
   * for an exists site zero-based positions in its relation G and for a correlate site each source
   * row with at least one satisfying combination, once in ascending order. */
  readonly hits: readonly (readonly number[])[];
  /** What each exists or correlate site found, flat in the same order, or null at a matching or
   * pointer site. The plan's site kind tells which. */
  readonly exists: readonly (ExistsFound | CorrelateFound | null)[];
}

/**
 * The index of one exists or correlate site in one rule session
 * (docs/alg2/3-37-earlier-rows.md, "Run and explain", items 2 and 3) holds the borrowed rows of its bound relation G in typed order, the key F of
 * each row in the same order, and the stable grouping of 3.6 over those keys. Group i holds the G
 * positions sorted[starts[i]..starts[i + 1]) in ascending order. Built once, on the site's first
 * visit in the session, and shared by every later pair and visit of that session. A standalone
 * judgment and each new correction start a fresh session.
 */
interface ExistsIndex {
  readonly rows: readonly P[];
  readonly keys: readonly P[];
  readonly groupKeys: readonly P[];
  readonly sorted: readonly number[];
  readonly starts: readonly number[];
  /** The group of each G position, recorded once while the index is built (docs/alg2/3-55-rule-items.md,
   * "Work and storage"): a rule inspection decides membership in one read. One integer per row. */
  readonly groupOf: Int32Array;
}

/** What one judgment found at one exists site: the shared index, its own key E and the group of
 * equal F keys, or -1 for a miss. Its hits are in Judged.hits. */
interface ExistsFound {
  readonly index: ExistsIndex;
  readonly key: P;
  readonly group: number;
}

/**
 * What one judgment found at one correlate site (docs/alg2/3-38-correlate.md): the shared index and,
 * for each source row i of the judgment's prepared input in typed order, its typed key E and its
 * equal group, or -1 for a miss. The hits of row i are the G positions
 * positions[starts[i]..starts[i + 1]), ascending. One record per site and judgment, q keys and
 * groups, q + 1 starts and one position per hit: O(q + h) beyond the shared index.
 */
interface CorrelateFound {
  readonly index: ExistsIndex;
  readonly keys: readonly P[];
  readonly groups: Int32Array;
  readonly starts: Int32Array;
  readonly positions: Int32Array;
}

/** One rule session: one slot per site in the plan's flat order for the index of an exists or
 * correlate site. Keyed by session and site alone, never by plan, meter or syntax object. */
interface RuleSession {
  readonly indexes: (ExistsIndex | undefined)[];
}

function newSession(plan: RulePlan): RuleSession {
  return { indexes: new Array<ExistsIndex | undefined>(plan.base[plan.base.length - 1]!) };
}

const ruleJudgment = Symbol("rule judgment");
let makeJudgment: (judged: Judged) => RuleJudgment;
let openJudgment: (value: unknown) => Judged;

/** One judgment: the bound rule, its inputs, every test outcome and every site's witnesses. */
export class RuleJudgment {
  readonly #judged: Judged;
  private constructor(token: typeof ruleJudgment, judged: Judged) {
    if (token !== ruleJudgment) throw new TypeError("use judgeRule to construct a RuleJudgment");
    this.#judged = judged;
    Object.freeze(this);
  }
  static {
    makeJudgment = (judged) => new RuleJudgment(ruleJudgment, judged);
    openJudgment = (value) => {
      if (typeof value !== "object" || value === null || !(#judged in value)) {
        throw new TypeError("expected a RuleJudgment from judgeRule");
      }
      return (value as RuleJudgment).#judged;
    };
  }
}

/** The outcome of one judgment, fresh on every call. */
export interface JudgmentFields {
  readonly disposition: RuleDisposition;
  /** The first true test, or null when the fallback acts. */
  readonly winner: number | null;
  /** Every test's Bool in test order. */
  readonly tests: boolean[];
  /** Group entries supplied. */
  readonly entries: number;
}

/** One site of one test: its Bool and its satisfying indices in input order, group entries for a
 * matching site, typed source rows for a pointer site, zero-based positions in G for an exists site
 * and source rows with a satisfying combination for a correlate site (judgmentSiteKind tells which;
 * judgmentExists and judgmentCorrelate add the keys, complete groups and combinations). */
export interface SiteFields {
  readonly matched: boolean;
  readonly witnesses: number[];
}

/**
 * Judges one ordered pair under a bound rule (docs/alg2/3-30-matching.md, items 5 and 6, and
 * docs/alg2/3-32-endpoints.md, "Judge a supplied pair"). The pair must be a checked Value of exactly
 * the rule's resolved pair type, even for fields no test evaluates. Each present header's ref must
 * be its own endpoint; source and target are never compared with each other. None and an empty
 * signer set are ordinary values. The caller supplies complete, verified evidence: no body or
 * proof is checked here. The group is a nonempty array of checked Pointer
 * Values, one per matching authored position across all stores, in strictly increasing position
 * order. Each entry's ref is the source, its target is Ref(target), its role is nonempty, its
 * context is None or nonempty Text, and its position is an integer from 0 to MAX_GROUP_POSITION.
 * More than MAX_GROUP_ENTRIES entries stop before any is read. The whole group is checked before
 * anything runs; a fault throws TypeError. Then for each test in order, each matching predicate
 * runs once on every entry and each exists site runs as existsSite describes, in tree order, then E
 * runs once. Every test runs. The first true test selects its disposition, or the fallback acts.
 * Each call is a fresh rule session: an exists index is built on the site's first visit and kept
 * only by this judgment (docs/alg2/3-37-earlier-rows.md). One fresh allowance per call of steps,
 * comparison components and arithmetic units, shared by every key, sort, lookup, predicate run and
 * every E. A stop throws ExecutionLimit with no judgment. Host errors propagate. A rule with a
 * pointer or correlate form throws Unimplemented right after the handle check: use judgeWithSource.
 */
export function judgeRule(
  rule: BoundRule,
  pair: Value,
  group: readonly Value[],
  meter: RuleWork = new RuleWork(),
  limits: RuleLimits = RULE_LIMITS,
): RuleJudgment {
  const bound = openBound(rule);
  // This call has no source input. A rule with a pointer or correlate site stops before the meter, the limits,
  // the pair or the group is read (docs/alg2/3-35-source-pointers.md).
  refusePointers(bound);
  if (!(meter instanceof RuleWork)) throw new TypeError("the meter must be a RuleWork");
  return judgeResolved(bound, rule, pair, group, meter, ruleBudget(limits), null, newSession(bound.plan));
}

/** The older entry points have no source input: a rule needing one stops with Unimplemented. */
function refusePointers(bound: Bound): void {
  if (bound.plan.pointers) {
    throw new Unimplemented("a rule with a pointer or correlate form needs a prepared source input: use judgeWithSource");
  }
}

/**
 * Judges one ordered pair as judgeRule does, with a prepared pointers(source) input
 * (docs/alg2/3-35-source-pointers.md, items 4 to 6). Pass the input exactly when the rule has a
 * pointer or correlate site, hidden ones included, and null otherwise: a missing or extra input is
 * TypeError.
 * Checks, in order: the rule handle, the meter, the limits, the input handle, the pair with its
 * headers, the input's Ref against pair.source (even for an empty input), then the whole nonempty
 * incoming group in increasing authored position order, even with no matching site. Nothing runs
 * before every check passes. Neither input is filled from the other or compared with it.
 *
 * Then for each test in order, every site of the four kinds runs in tree order. A matching site runs
 * its predicate on {p, pair} for every group entry, a pointer site for every source row in typed row
 * order, p bound to the row's Pointer. An exists site runs as existsSite describes. A correlate site
 * runs as correlateSite describes: for every source row its key E on {p, pair}, a lookup in the
 * site's index of G, and its predicate on {g, p, pair} for every member of the equal group. Every
 * satisfying index or combination is kept. An empty input or relation gives false and no hits. Then
 * E runs, reading only whether each site has a hit. Every test runs. Each call is a fresh rule
 * session. One fresh allowance per call of steps, comparison components and arithmetic units covers
 * every key, sort, lookup, predicate run of every kind and every E. A stop throws ExecutionLimit with
 * no judgment. Host errors propagate.
 */
export function judgeWithSource(
  rule: BoundRule,
  pair: Value,
  group: readonly Value[],
  source: SourcePointers | null,
  meter: RuleWork = new RuleWork(),
  limits: RuleLimits = RULE_LIMITS,
): RuleJudgment {
  const bound = openBound(rule);
  if (!(meter instanceof RuleWork)) throw new TypeError("the meter must be a RuleWork");
  return judgeResolved(bound, rule, pair, group, meter, ruleBudget(limits), source, newSession(bound.plan));
}

// Both supplied pairs and pairs built during traversal must pass the same header and group checks.
function judgeResolved(
  bound: Bound, rule: BoundRule, pair: Value, group: readonly Value[], meter: RuleWork, budget: RunBudget,
  source: SourcePointers | null, session: RuleSession,
): RuleJudgment {
  const xm = RuleWork.expressionMeter(meter);
  const vm = ExpressionWork.valueMeter(xm);
  if (bound.plan.pointers !== (source !== null)) {
    throw new TypeError("supply a prepared source input exactly when the rule has a pointer or correlate form");
  }
  const s = source === null ? null : openSource(source);
  const p = open(pair);
  const shape = bound.plan.shape;
  if (!typeEqual(vm, shape.ty, p.type)) throw new TypeError("the pair must have exactly the rule's resolved pair type");
  // Each present header names its own endpoint. Source and target are never compared here.
  const fields = p.payload as readonly P[];
  for (const [at, end] of [[shape.sourceHeader, 0], [shape.targetHeader, shape.target]] as const) {
    if (at < 0 || fields[at] === NONE) continue;
    RuleWork.header(meter);
    const header = (fields[at] as Some).some as readonly P[];
    if (element(vm, D_REF, header[HEADER_REF]!, fields[end]!) !== 0) {
      throw new TypeError(`the ${ENDPOINTS[end === 0 ? 0 : 2]} ref is not the pair's ${end === 0 ? "source" : "target"}`);
    }
  }
  // The prepared input answers pointers(n) for exactly n = pair.source, even when it is empty.
  if (s !== null && element(vm, D_REF, s.address, fields[0]!) !== 0) {
    throw new TypeError("the source input is for another Ref than the pair's source");
  }
  return judgeGroup(bound, rule, pair, group, meter, budget, session, source, s);
}

// An incoming group determines its own pair. Standalone callers supply a pair to check against.
// Both paths check every entry before running a test. Validation never spends the expression budget.
function judgeGroup(
  bound: Bound, rule: BoundRule, supplied: Value | null, group: unknown, meter: RuleWork, budget: RunBudget,
  session: RuleSession, source: SourcePointers | null = null, s: SourceState | null = null,
): RuleJudgment {
  const vm = ExpressionWork.valueMeter(RuleWork.expressionMeter(meter));
  const { pair, values, payloads } = readGroup(vm, meter, supplied, bound.plan.shape, group);
  const rows = s === null ? null : s.pointers;
  const { outcomes, winner, hits, exists } = judge(bound.plan, bound.params, open(pair).payload, payloads, rows, meter, budget, session);
  return makeJudgment(Object.freeze({ bound, rule, pair, group: values, source, outcomes, winner, hits, exists }));
}

/** Read and check the whole group once. Each entry is read once and kept as the caller's Value. */
function readGroup(
  vm: ValueWork,
  meter: RuleWork,
  pair: Value | null,
  shape: PairShape,
  group: unknown,
): { pair: Value; values: readonly Value[]; payloads: readonly (readonly P[])[] } {
  if (!Array.isArray(group)) throw new TypeError("the group must be an array of Pointer Values");
  const count: unknown = group.length;
  if (typeof count !== "number" || !Number.isSafeInteger(count) || count < 0) throw new TypeError("invalid array length");
  if (count > MAX_GROUP_ENTRIES) throw new ExecutionLimit(`a group exceeds ${MAX_GROUP_ENTRIES} entries`);
  if (count === 0) throw new TypeError("a matching group has at least one entry");
  // Source and target by their actual payload positions in the resolved pair.
  let endpoints: readonly P[] | null = null;
  if (pair !== null) {
    const fields = open(pair).payload as readonly P[];
    const target = fields[shape.target];
    // A wrong offset could send an Option or a signer set to the octet comparator.
    if (!isUint8Array(target)) throw new Error("the resolved target position must hold a Ref");
    endpoints = Object.freeze([fields[0]!, target]);
  }
  const values: Value[] = [];
  const payloads: (readonly P[])[] = [];
  let last = -1;
  for (let i = 0; i < count; i += 1) {
    if (!Object.hasOwn(group, i)) throw new TypeError("a group entry is missing");
    const entry: unknown = group[i];
    RuleWork.entry(meter);
    const e = open(entry);
    if (!typeEqual(vm, POINTER_TY, e.type)) throw new TypeError("a group entry must be a Pointer");
    const [context, position, ref, role, at] = e.payload as readonly P[];
    const t = at as Tgt;
    if (endpoints === null) {
      if (t.v !== REF_VARIANT) throw new TypeError("a correction must target a Ref");
      // Only an endpoint-free rule reaches here: startRule refuses any other.
      endpoints = Object.freeze([ref!, t.p]);
      pair = construct(shape.ty, endpoints);
    }
    if (element(vm, D_REF, ref!, endpoints[0]!) !== 0) throw new TypeError("a group entry is not from the pair's source");
    if (t.v !== REF_VARIANT || element(vm, D_REF, t.p, endpoints[1]!) !== 0) {
      throw new TypeError("a group entry does not target Ref(target)");
    }
    if (role === "") throw new TypeError("a group entry has an empty role");
    if (context !== NONE && (context as Some).some === "") throw new TypeError("a group entry has Some empty context");
    const n = position as Num;
    if (n.d !== 1n || n.n < 0n || n.n > BigInt(MAX_GROUP_POSITION)) {
      throw new TypeError(`a group position is not an integer from 0 to ${MAX_GROUP_POSITION}`);
    }
    const z = Number(n.n);
    if (z <= last) throw new TypeError("group positions must strictly increase");
    last = z;
    values.push(entry as Value);
    payloads.push(e.payload as readonly P[]);
  }
  return { pair: pair!, values: Object.freeze(values), payloads };
}

/**
 * The tests of one judgment under the caller's allowances. Each environment borrows the entry's
 * and the pair's checked payloads. Only actual hits are stored. A later instruction can pass its
 * own shared budget here, and its session, whose relation indexes outlive this judgment.
 */
function judge(
  plan: RulePlan,
  params: readonly P[],
  pair: P,
  entries: readonly (readonly P[])[],
  sources: readonly (readonly P[])[] | null,
  meter: RuleWork,
  budget: RunBudget,
  session: RuleSession,
  counts?: CalculationVisitHooks["counts"],
): {
  outcomes: readonly boolean[]; winner: number; hits: readonly (readonly number[])[];
  exists: readonly (ExistsFound | CorrelateFound | null)[];
} {
  const xm = RuleWork.expressionMeter(meter);
  // One environment per group entry and one per source row, each built once per judgment and
  // shared by every site of its kind. A pointer site never sees the group, nor a matching site
  // the source rows. An exists site builds its own environment for each member of its group. A
  // correlate site evaluates E on the shared source row environments and builds one {g, p, pair}
  // for each combination it tests.
  const envs: P[] = entries.map((p): P => Object.freeze<P[]>([p, pair]));
  const rows: P[] | null = sources === null ? null : sources.map((p): P => Object.freeze<P[]>([p, pair]));
  const outcomes: boolean[] = [];
  const hits: (readonly number[])[] = [];
  const exists: (ExistsFound | CorrelateFound | null)[] = [];
  let winner = -1;
  for (let t = 0; t < plan.roots.length; t += 1) {
    const matches: boolean[] = [];
    let flat = plan.base[t]!;
    for (const site of plan.sites[t]!) {
      const k = flat++;
      if (site.kind === EXISTS_SITE) {
        const found = existsSite(site, k, params, pair, meter, budget, session);
        RuleWork.sites(meter, 1);
        hits.push(found.hits);
        exists.push(found.found);
        matches.push(found.hits.length > 0);
        continue;
      }
      if (site.kind === CORRELATE_SITE) {
        if (rows === null) throw new Error("a correlate site runs only with a checked source input");
        const found = correlateSite(site, k, params, pair, rows, meter, budget, session);
        RuleWork.sites(meter, 1);
        hits.push(found.witnesses);
        exists.push(found.found);
        matches.push(found.witnesses.length > 0);
        continue;
      }
      const pointer = site.kind === POINTER_SITE;
      if (pointer && rows === null) throw new Error("a pointer site runs only with a checked source input");
      const domain = pointer ? rows! : envs;
      const found: number[] = [];
      for (let i = 0; i < domain.length; i += 1) {
        RuleWork.run(meter);
        if (pointer && counts) counts.pointerRuns++;
        const env: Env = { row: domain[i], params, locals: [], xm, budget, arithmetic: budget };
        if (evaluate(env, site.predicate) === true) {
          found.push(i);
          RuleWork.hit(meter);
          if (pointer && counts) counts.pointerHits++;
        }
      }
      RuleWork.sites(meter, 1);
      hits.push(Object.freeze(found));
      exists.push(null);
      matches.push(found.length > 0);
    }
    RuleWork.test(meter);
    const env: Env = { row: pair, params, locals: [], xm, budget, arithmetic: budget, matches };
    const outcome = evaluate(env, plan.roots[t]!) === true;
    outcomes.push(outcome);
    if (outcome && winner < 0) winner = t;
  }
  return { outcomes: Object.freeze(outcomes), winner, hits: Object.freeze(hits), exists: Object.freeze(exists) };
}

/**
 * One visit of one exists site (docs/alg2/3-37-earlier-rows.md, "Run and explain", items 2 and 3).
 * E runs once on the pair. On the site's first visit in this session F runs once on every row of G
 * in typed order and the rows are grouped by key with the stable merge sort and grouping of 3.6.
 * Then E's key is looked up by binary search under full typed equality. The predicate runs once on
 * every member of the equal group in G order, after a hit too, and on no other row, each on a fresh
 * record {g, pair}. Every expression, sort, grouping and lookup draws on the caller's allowances.
 */
function existsSite(
  site: Site, k: number, params: readonly P[], pair: P, meter: RuleWork, budget: RunBudget, session: RuleSession,
): { hits: readonly number[]; found: ExistsFound } {
  const xm = RuleWork.expressionMeter(meter);
  const vm = ExpressionWork.valueMeter(xm);
  const keyTy = site.left!.ty;
  const compared = () => RuleWork.keyComparison(meter);
  RuleWork.visit(meter);
  const key = evaluate({ row: pair, params, locals: [], xm, budget, arithmetic: budget }, site.left!);
  const index = session.indexes[k] ?? buildIndex(site, k, params, meter, budget, session);
  const group = findGroup(vm, keyTy, index.groupKeys, key, budget, compared);
  RuleWork.lookup(meter);
  const hits: number[] = [];
  if (group >= 0) {
    for (let s = index.starts[group]!; s < index.starts[group + 1]!; s += 1) {
      const position = index.sorted[s]!;
      RuleWork.run(meter);
      const env: Env = { row: Object.freeze<P[]>([index.rows[position]!, pair]), params, locals: [], xm, budget, arithmetic: budget };
      if (evaluate(env, site.predicate) === true) {
        hits.push(position);
        RuleWork.hit(meter);
        RuleWork.positions(meter, 1);
      }
    }
  }
  return { hits: Object.freeze(hits), found: Object.freeze({ index, key, group }) };
}

/**
 * The index of one exists or correlate site, built once per session: F runs once on every row of G
 * in typed order, then the stable merge sort and grouping of 3.6 order the keys. Every expression
 * and comparison draws on the caller's allowances. An empty G gives an empty index with no work.
 */
function buildIndex(site: Site, k: number, params: readonly P[], meter: RuleWork, budget: RunBudget, session: RuleSession): ExistsIndex {
  const xm = RuleWork.expressionMeter(meter);
  const vm = ExpressionWork.valueMeter(xm);
  const rows = params[site.relation] as readonly P[];
  const keys: P[] = [];
  for (let i = 0; i < rows.length; i += 1) {
    RuleWork.key(meter);
    keys.push(evaluate({ row: rows[i]!, params, locals: [], xm, budget, arithmetic: budget }, site.right!));
  }
  const groups = groupPositions(vm, site.left!.ty, keys, budget, () => RuleWork.keyComparison(meter));
  // One write per row, outside the counters: the group number of each G position.
  const groupOf = new Int32Array(rows.length);
  for (let g = 0; g + 1 < groups.starts.length; g += 1) {
    for (let s = groups.starts[g]!; s < groups.starts[g + 1]!; s += 1) groupOf[groups.sorted[s]!] = g;
  }
  const index: ExistsIndex = Object.freeze({ rows, keys: Object.freeze(keys), ...groups, groupOf });
  session.indexes[k] = index;
  RuleWork.index(meter, groups.groupKeys.length, rows.length);
  return index;
}

/**
 * One visit of one correlate site (docs/alg2/3-38-correlate.md, "One decision over all
 * combinations", items 2 and 3). For each source row i in the prepared input's typed order, E runs
 * once on {p, pair}. If the session has no index for this site yet, it is built right after the
 * first E, or after the loop when the input is empty. Then E's key is looked up by binary search
 * under full typed equality, and the predicate runs on {g, p, pair} for every member j of the equal
 * group in G order, after a hit too, and on no other combination. Each three-field environment is
 * built for one test and dropped. Storage grows only with charged work: one key, one group and one
 * start per source row and one position per hit. Every expression, sort, grouping and lookup draws
 * on the caller's allowances.
 */
function correlateSite(
  site: Site, k: number, params: readonly P[], pair: P, sources: readonly P[], meter: RuleWork, budget: RunBudget,
  session: RuleSession,
): { witnesses: readonly number[]; found: CorrelateFound } {
  const xm = RuleWork.expressionMeter(meter);
  const vm = ExpressionWork.valueMeter(xm);
  const keyTy = site.left!.ty;
  const compared = () => RuleWork.keyComparison(meter);
  RuleWork.visit(meter);
  let index = session.indexes[k];
  const q = sources.length;
  const keys: P[] = [];
  const groups = new Int32Array(q);
  const starts = new Int32Array(q + 1);
  const positions: number[] = [];
  const witnesses: number[] = [];
  for (let i = 0; i < q; i += 1) {
    const env = sources[i]! as readonly P[];
    const key = evaluate({ row: env, params, locals: [], xm, budget, arithmetic: budget }, site.left!);
    keys.push(key);
    if (index === undefined) index = buildIndex(site, k, params, meter, budget, session);
    const group = findGroup(vm, keyTy, index.groupKeys, key, budget, compared);
    RuleWork.lookup(meter);
    groups[i] = group;
    const before = positions.length;
    if (group >= 0) {
      for (let s = index.starts[group]!; s < index.starts[group + 1]!; s += 1) {
        const position = index.sorted[s]!;
        RuleWork.run(meter);
        const row: P = Object.freeze<P[]>([index.rows[position]!, env[0]!, pair]);
        if (evaluate({ row, params, locals: [], xm, budget, arithmetic: budget }, site.predicate) === true) {
          positions.push(position);
          RuleWork.hit(meter);
          RuleWork.positions(meter, 1);
        }
      }
    }
    starts[i + 1] = positions.length;
    if (positions.length > before) witnesses.push(i);
  }
  if (index === undefined) index = buildIndex(site, k, params, meter, budget, session);
  return {
    witnesses: Object.freeze(witnesses),
    found: Object.freeze({ index, keys: Object.freeze(keys), groups, starts, positions: Int32Array.from(positions) }),
  };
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

/** One test's Bool, without reading any other test. */
export function judgmentTest(judgment: RuleJudgment, test: number): boolean {
  return at(openJudgment(judgment).outcomes, test);
}

/**
 * One site's Bool and witnesses, by test and zero-based site of any of the four kinds in tree order:
 * satisfying group entries for a matching site, satisfying source rows for a pointer site, satisfying
 * G positions for an exists site and, for a correlate site, each source row with at least one
 * satisfying combination, once in ascending order (judgmentCorrelate lists every combination).
 */
export function judgmentSite(judgment: RuleJudgment, test: number, site: number): SiteFields {
  const j = openJudgment(judgment);
  const plan = j.bound.plan;
  const own = at(plan.sites, test);
  at(own, site);
  const found = j.hits[plan.base[test]! + site]!;
  return { matched: found.length > 0, witnesses: [...found] };
}

/** What one exists site of a judgment found. Fresh on every call: the lists are copies. */
export interface ExistsFields {
  /** The declared relation by name and by position among the declarations in name order. A program
   * rule's exists operand has the empty name and position -1 (ruleOperand). */
  readonly relation: string;
  readonly position: number;
  /** The caller's bound Value of that relation, unchanged. */
  readonly rows: Value;
  /** The typed key E of this judgment's pair, kept on a miss. */
  readonly key: Value;
  /** The zero-based positions in G of the complete group of rows whose key F equals key, in G
   * order, and the positions among them whose predicate held, in the same order. */
  readonly group: number[];
  readonly hits: number[];
}

/**
 * One exists site of a judgment by test and zero-based site of any kind in tree order
 * (docs/alg2/3-37-earlier-rows.md, "Run and explain", item 4), or null for a site of another kind.
 * Reads what the judgment retained by direct index: no rescan, evaluation or callback. Bad positions
 * throw RangeError and a forged judgment TypeError.
 */
export function judgmentExists(judgment: RuleJudgment, test: number, site: number): ExistsFields | null {
  const j = openJudgment(judgment);
  const plan = j.bound.plan;
  const x = at(at(plan.sites, test), site);
  if (x.kind !== EXISTS_SITE) return null;
  const flat = plan.base[test]! + site;
  const found = j.exists[flat] as ExistsFound;
  const { index, group } = found;
  const g = siteRelation(plan, x.relation);
  return {
    relation: g.name,
    position: g.position,
    rows: boundRelation(j.bound, x.relation),
    key: construct(x.left!.ty, found.key),
    group: group < 0 ? [] : index.sorted.slice(index.starts[group]!, index.starts[group + 1]!),
    hits: [...j.hits[flat]!],
  };
}

/**
 * One row of an exists site's relation by zero-based position in G, hit, miss or never requested:
 * the original row and its typed key F as this judgment's session computed it. A position outside G
 * throws RangeError; a site of another kind TypeError.
 */
export function judgmentExistsRow(
  judgment: RuleJudgment, test: number, site: number, position: number,
): { readonly row: Value; readonly key: Value } {
  return relationRow(judgment, test, site, position, EXISTS_SITE);
}

function relationRow(
  judgment: RuleJudgment, test: number, site: number, position: number, kind: number,
): { readonly row: Value; readonly key: Value } {
  const j = openJudgment(judgment);
  const plan = j.bound.plan;
  const x = at(at(plan.sites, test), site);
  if (x.kind !== kind) throw new TypeError(`that site is not ${kind === EXISTS_SITE ? "an exists" : "a correlate"} site`);
  const index = j.exists[plan.base[test]! + site]!.index;
  const row = at(index.rows, position);
  const rowTy = siteRelation(plan, x.relation).row;
  return { row: construct(rowTy, row), key: construct(x.left!.ty, index.keys[position]!) };
}

/** What one correlate site of a judgment found. Fresh on every call: the list is a copy. */
export interface CorrelateFields {
  /** The declared relation G by name and by position among the declarations in name order. A program
   * rule's correlate operand has the empty name and position -1 (ruleCorrelateOperand). */
  readonly relation: string;
  readonly position: number;
  /** The caller's bound Value of G, unchanged. */
  readonly rows: Value;
  /** The prepared pointers(source) input whose typed rows the source indices address. */
  readonly source: SourcePointers;
  /** Input sizes: source rows and rows of G. */
  readonly sources: number;
  readonly size: number;
  /** Every satisfying combination [i, j] in i then j order: i a source row, j a zero-based position
   * in G. Neither counts copies in stores or offsets within a group. */
  readonly combinations: [number, number][];
}

/**
 * One correlate site of a judgment by test and zero-based site of any kind in tree order
 * (docs/alg2/3-38-correlate.md, "Evidence a reader can inspect"), or null for a site of another kind.
 * Reads what the judgment retained by direct index: no rescan, evaluation or callback. Bad positions
 * throw RangeError and a forged judgment TypeError.
 */
export function judgmentCorrelate(judgment: RuleJudgment, test: number, site: number): CorrelateFields | null {
  const j = openJudgment(judgment);
  const plan = j.bound.plan;
  const x = at(at(plan.sites, test), site);
  if (x.kind !== CORRELATE_SITE) return null;
  const flat = plan.base[test]! + site;
  const found = j.exists[flat] as CorrelateFound;
  const combinations: [number, number][] = [];
  // The stored witnesses skip every miss and every group with no hits.
  for (const i of j.hits[flat]!) {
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

/** What one source row of a correlate site found. Fresh on every call: the lists are copies. */
export interface CorrelatePointerFields {
  /** The typed key E of this source row and pair, kept on a miss. */
  readonly key: Value;
  /** The zero-based G positions of the complete group whose key F equals key, in G order, and the
   * positions among them whose predicate held on this row, in the same order. */
  readonly group: number[];
  readonly hits: number[];
}

/**
 * One source row i of one correlate site of a judgment, by zero-based typed row index of the
 * judgment's prepared input, hit or miss. Copies only this row's lists. A row outside the input
 * throws RangeError; a site of another kind TypeError.
 */
export function judgmentCorrelatePointer(judgment: RuleJudgment, test: number, site: number, index: number): CorrelatePointerFields {
  const j = openJudgment(judgment);
  const plan = j.bound.plan;
  const x = at(at(plan.sites, test), site);
  if (x.kind !== CORRELATE_SITE) throw new TypeError("that site is not a correlate site");
  const found = j.exists[plan.base[test]! + site] as CorrelateFound;
  const key = at(found.keys, index);
  const group = found.groups[index]!;
  const ix = found.index;
  return {
    key: construct(x.left!.ty, key),
    group: group < 0 ? [] : ix.sorted.slice(ix.starts[group]!, ix.starts[group + 1]!),
    hits: Array.from(found.positions.subarray(found.starts[index]!, found.starts[index + 1]!)),
  };
}

/**
 * One row of a correlate site's relation by zero-based position in G, hit, miss or never requested:
 * the original row and its typed key F as this judgment's session computed it. A position outside G
 * throws RangeError; a site of another kind TypeError.
 */
export function judgmentCorrelateRow(
  judgment: RuleJudgment, test: number, site: number, position: number,
): { readonly row: Value; readonly key: Value } {
  return relationRow(judgment, test, site, position, CORRELATE_SITE);
}

/** The supplied Pointer Value at one group index, hit or miss. */
export function judgmentEntry(judgment: RuleJudgment, index: number): Value {
  return at(openJudgment(judgment).group, index);
}

/** The kind of one site by test and zero-based site in tree order, read from the plan. */
export function judgmentSiteKind(judgment: RuleJudgment, test: number, site: number): SiteKind {
  return siteKind(openJudgment(judgment).bound.plan, test, site);
}

/** The prepared source input this judgment used, or null when its rule has no pointer or correlate site. */
export function judgmentSource(judgment: RuleJudgment): SourcePointers | null {
  return openJudgment(judgment).source;
}

/** The supplied pair Value. */
export function judgmentPair(judgment: RuleJudgment): Value {
  return openJudgment(judgment).pair;
}

/** The bound rule this judgment used: its plan and, through ruleParameter, its Values. */
export function judgmentRule(judgment: RuleJudgment): BoundRule {
  return openJudgment(judgment).rule;
}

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
interface RuleView {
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
function ruleInspectionBudget(meter: unknown, limits: unknown): { readonly meter: ExpressionWork; readonly limits: RunBudget } {
  if (!(meter instanceof ExpressionWork)) throw new TypeError("the meter must be an ExpressionWork");
  ExpressionWork.valueMeter(meter);
  return { meter, limits: ruleBudget(limits) };
}

/** A fresh copy of a checked allowance for one preparation, with fresh conversion octets. */
const freshRuleBudget = (b: RunBudget): RunBudget => ({
  steps: b.steps, components: b.components, units: b.units, ceiling: b.ceiling, octets: MAX_CONVERSION_OCTETS,
});

function ruleTestRoot(v: RuleView, test: unknown, meter: ExpressionWork, limits: RunBudget): ItemInspection<"rule"> {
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

function ruleSiteRoot(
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

// ---------------------------------------------------------------------------------------------
// A prepared pointers(source) input (docs/alg2/3-35-source-pointers.md, item 3). The caller supplies
// the actual pointers(n) rows as one checked Value of the 04 §2 response type. Coverage, evidence
// and the later joint consistency check belong to the caller. One preparation checks every row
// once and keeps the caller's Values for all judgments with pair.source = n.

/** The pointers response row of 04 §2: {key {ref Ref}, value Pointer}. */
const POINTERS_ROW_TY = recordTy(["key", "value"], [SEED_TY, POINTER_TY]);
const POINTERS_RESPONSE_TY: Ty = Object.freeze({ k: SET, of: POINTERS_ROW_TY });
/** Target variants that may carry a Some context (01 §2): Entity, Ref and Occurrence. */
const CONTEXT_VARIANTS: readonly number[] = Object.freeze([5, REF_VARIANT, OCCURRENCE_VARIANT]);

/**
 * Counts for source preparation, kept apart from rule checking and judgment. Ref comparisons also
 * reach the nested ValueWork as ordinary element comparisons. The meter only accumulates.
 */
export class SourceWork {
  readonly #values: ValueWork;
  #preparations = 0;
  #rows = 0;

  constructor(values: ValueWork = new ValueWork()) {
    if (!(values instanceof ValueWork) || !Work.isWork(ValueWork.budget(values))) {
      throw new TypeError("a SourceWork needs a genuine ValueWork");
    }
    this.#values = values;
  }

  /** Element comparisons, components and octets of the Ref comparisons. */
  get values() { return this.#values; }
  /** Preparations whose Ref and Set passed their type checks, counted before any row is read. */
  get preparations() { return this.#preparations; }
  /** Source rows read and checked, each exactly once per preparation. */
  get rows() { return this.#rows; }

  toJSON() {
    return { preparations: this.#preparations, rows: this.#rows, values: this.#values.toJSON() };
  }

  static valueMeter(m: SourceWork): ValueWork { return m.#values; }
  static prepare(m: SourceWork): void { m.#preparations++; }
  static row(m: SourceWork): void { m.#rows++; }
  /** Whether x carries this class's private fields. Reads no caller-defined property. */
  static is(x: unknown): x is SourceWork {
    return typeof x === "object" && x !== null && #preparations in x;
  }
}

interface SourceState {
  /** The caller's checked Ref n. */
  readonly ref: Value;
  /** n's borrowed payload. */
  readonly address: Uint8Array;
  /** The caller's checked Set, kept as supplied. */
  readonly rows: Value;
  /** The Set's row payloads {key, value} in typed row order, borrowed. */
  readonly payloads: readonly (readonly P[])[];
  /** Each row's borrowed Pointer payload, in the same order. */
  readonly pointers: readonly (readonly P[])[];
}

const sourceToken = Symbol("prepared source input");
let makeSource: (state: SourceState) => SourcePointers;
let openSource: (x: unknown) => SourceState;

/** One checked pointers(n) answer, reusable by every judgment of a pair with source n. */
export class SourcePointers {
  readonly #state: SourceState;
  private constructor(token: typeof sourceToken, state: SourceState) {
    if (token !== sourceToken) throw new TypeError("use prepareSource to construct a SourcePointers");
    this.#state = state;
    Object.freeze(this);
  }
  static {
    makeSource = (state) => new SourcePointers(sourceToken, state);
    openSource = (x) => {
      if (typeof x !== "object" || x === null || !(#state in x)) {
        throw new TypeError("expected a SourcePointers from prepareSource");
      }
      return (x as SourcePointers).#state;
    };
  }
}

/**
 * Prepares one source input from a checked Ref n and a checked Value of exactly the pointers
 * response type Set({key {ref Ref}, value Pointer}) (04 §2). The empty Set is an ordinary input and
 * keeps its Ref. In one pass over the rows in typed row order: each key.ref and value.ref is n, the
 * role is nonempty, the position is an integer from 0 to MAX_GROUP_POSITION and appears once in
 * the input, whatever its context, and a Some context is nonempty Text on an Entity, Ref or
 * Occurrence target (01 §2). Every valid role and target is accepted, and gaps between positions.
 * Rows are never sorted by position. Any fault throws TypeError and returns nothing.
 *
 * Outside the counts: two exact type checks, one temporary bitmap of 65,536 bits (8,192 octets) for
 * the position check, and one retained Pointer reference per row. The row array itself belongs to
 * the supplied Set.
 */
export function prepareSource(ref: Value, rows: Value, meter: SourceWork = new SourceWork()): SourcePointers {
  if (!SourceWork.is(meter)) throw new TypeError("the meter must be a SourceWork");
  const vm = SourceWork.valueMeter(meter);
  const r = open(ref);
  if (!typeEqual(vm, D_REF, r.type)) throw new TypeError("the source must be a checked Ref");
  const set = open(rows);
  if (!typeEqual(vm, POINTERS_RESPONSE_TY, set.type)) {
    throw new TypeError("the rows must be a Set({key {ref Ref}, value Pointer})");
  }
  SourceWork.prepare(meter);
  const address = r.payload as Uint8Array;
  const payloads = set.payload as readonly (readonly P[])[];
  const pointers: (readonly P[])[] = [];
  const seen = new Uint8Array((MAX_GROUP_POSITION + 1) >>> 3);
  for (const row of payloads) {
    SourceWork.row(meter);
    const key = row[0] as readonly P[];
    const value = row[1] as readonly P[];
    if (element(vm, D_REF, key[0]!, address) !== 0) throw new TypeError("a source row's key is not {ref n}");
    const [context, position, owner, role, target] = value;
    if (element(vm, D_REF, owner!, address) !== 0) throw new TypeError("a source Pointer is not at n");
    if (role === "") throw new TypeError("a source Pointer has an empty role");
    const n = position as Num;
    if (n.d !== 1n || n.n < 0n || n.n > BigInt(MAX_GROUP_POSITION)) {
      throw new TypeError(`a source position is not an integer from 0 to ${MAX_GROUP_POSITION}`);
    }
    const z = Number(n.n);
    const bit = 1 << (z & 7);
    if ((seen[z >>> 3]! & bit) !== 0) throw new TypeError("a source position appears twice");
    seen[z >>> 3] = seen[z >>> 3]! | bit;
    if (context !== NONE) {
      if ((context as Some).some === "") throw new TypeError("a source Pointer has Some empty context");
      if (!CONTEXT_VARIANTS.includes((target as Tgt).v)) {
        throw new TypeError("a context needs an Entity, Ref or Occurrence target");
      }
    }
    pointers.push(value);
  }
  return makeSource(Object.freeze({ ref, address, rows, payloads, pointers: Object.freeze(pointers) }));
}

export function isSourcePointers(x: unknown): x is SourcePointers {
  try {
    openSource(x);
    return true;
  } catch {
    return false;
  }
}

/** What a prepared input shows: the caller's Ref and Set, and the row count. */
export interface SourceFields {
  readonly ref: Value;
  readonly rows: Value;
  readonly count: number;
}

export function inspectSource(source: SourcePointers): SourceFields {
  const s = openSource(source);
  return { ref: s.ref, rows: s.rows, count: s.payloads.length };
}

/** The Pointer of one source row by zero-based typed row index, hit or miss. */
export function sourcePointer(source: SourcePointers, index: number): Value {
  return construct(POINTER_TY, at(openSource(source).pointers, index));
}

/** One whole row {key, value} of the supplied Set by zero-based typed row index. */
export function sourceRow(source: SourcePointers, index: number): Value {
  return construct(POINTERS_ROW_TY, at(openSource(source).payloads, index));
}

// ---------------------------------------------------------------------------------------------

// One rule throughout exploration (docs/alg2/3-31-follow.md).

/** Borrow one Pointer through a checked Value. No mutable Ref or other payload escapes. */
export function incomingPointer(response: Value, row: number, meter: ValueWork): Value {
  const s = open(response);
  if (!isIncomingResponse(meter, s.type)) throw new TypeError("expected a Set of {key, value Pointer}");
  return construct(POINTER_TY, at(s.payload as readonly (readonly P[])[], row)[1]!);
}

/** One instruction shares one private allowance across all groups, including later visits. */
export function startRule(rule: unknown, limits: unknown = RULE_LIMITS) {
  const bound = openBound(rule);
  // 3.31 has no route to H or P. A rule that needs an endpoint stops before any slot is read and
  // before any judgment from the group alone (docs/alg2/3-32-endpoints.md).
  if (bound.plan.shape.mask !== 0) {
    throw new Unimplemented(`a rule selecting ${bound.plan.shape.endpoints.join(", ")} needs endpoint evidence, which is not implemented`);
  }
  // This path also lacks a pointers(n) read (docs/alg2/3-35-source-pointers.md).
  refusePointers(bound);
  const handle = rule as BoundRule;
  const budget = ruleBudget(limits);
  // One session per call: each site's relation index is built once and shared by every pair and visit.
  const session = newSession(bound.plan);
  return Object.freeze({
    rule: handle,
    matching: bound.plan.matching,
    fallback: bound.plan.fallback,
    judge(group: readonly Value[], meter: RuleWork): RuleJudgment {
      return judgeGroup(bound, handle, null, group, meter, budget, session);
    },
  });
}

/** Read the winning disposition without copying the test results. */
export function judgmentDisposition(judgment: RuleJudgment): RuleDisposition {
  const j = openJudgment(judgment);
  return j.winner < 0 ? j.bound.plan.fallback : j.bound.plan.dispositions[j.winner]!;
}

// ---------------------------------------------------------------------------------------------
// Endpoint fields from strict reads (spec/alg2/08-discovery.md §4 with 03 §4 and 04 §4, under
// docs/alg2/3-33-endpoint-rows.md). ./fields.ts owns the sealed handles and their links. These
// two helpers are callable on their own, so each checks the exact types it relies on and preserves
// type, order, uniqueness, depth and size on any input. They read checked payloads directly and
// borrow them: nothing is copied, decoded, validated, reduced, hashed or verified again.

/**
 * Counts for endpoint fields, kept apart for preparation and pair assembly so that one meter shows
 * each phase on its own even when a caller shares it. Ref and signer comparisons also reach the
 * nested ValueWork as ordinary element comparisons. The meter only accumulates.
 */
export class EndpointWork {
  readonly #values: ValueWork;
  #prepareCalls = 0;
  #prepareKeys = 0;
  #prepareRows = 0;
  #prepareElements = 0;
  #prepareComparisons = 0;
  #prepareNodes = 0;
  #prepareRetained = 0;
  #pairCalls = 0;
  #pairLookups = 0;
  #pairComparisons = 0;
  #pairUses = 0;
  #pairNodes = 0;
  #pairRetained = 0;

  constructor(values: ValueWork = new ValueWork()) {
    if (!(values instanceof ValueWork) || !Work.isWork(ValueWork.budget(values))) {
      throw new TypeError("an EndpointWork needs a genuine ValueWork");
    }
    this.#values = values;
  }

  /** Element comparisons, components and octets of the signer and Ref comparisons below. */
  get values() { return this.#values; }
  /** Preparations with a genuine strict read and meter. */
  get prepareCalls() { return this.#prepareCalls; }
  /** Key positions of K given one field Value each, a key with an empty range included. */
  get prepareKeys() { return this.#prepareKeys; }
  /** Union rows read by projections, each exactly once. */
  get prepareRows() { return this.#prepareRows; }
  /** Projected elements: one per present Header and one per distinct signer. */
  get prepareElements() { return this.#prepareElements; }
  /** Adjacent signer comparisons within one key's range: one per proof row after the first. */
  get prepareComparisons() { return this.#prepareComparisons; }
  /** Expanded type and payload nodes of the prepared field Values, each Value counted once. */
  get prepareNodes() { return this.#prepareNodes; }
  /**
   * Positions retained by preparations: k + 1 element bounds, one key per element, E + 1 row
   * bounds for E elements and one element per union row.
   */
  get prepareRetained() { return this.#prepareRetained; }
  /** Pair attempts after the plan, slots and meter pass, before checking the narrow pair. */
  get pairCalls() { return this.#pairCalls; }
  /** Key lookups: one per selected field, by Ref in the read's K. */
  get pairLookups() { return this.#pairLookups; }
  /** Ref comparisons of those lookups: binary search, at most ⌈log2(k + 1)⌉ each. */
  get pairComparisons() { return this.#pairComparisons; }
  /** Field uses recorded: one per selected field, both kept on a self-pair. */
  get pairUses() { return this.#pairUses; }
  /** Expanded type and payload nodes of the resolved pairs, a shared projection per appearance. */
  get pairNodes() { return this.#pairNodes; }
  /** Positions retained by assemblies: two per use, its endpoint and its key position. */
  get pairRetained() { return this.#pairRetained; }

  toJSON() {
    return {
      prepareCalls: this.#prepareCalls,
      prepareKeys: this.#prepareKeys,
      prepareRows: this.#prepareRows,
      prepareElements: this.#prepareElements,
      prepareComparisons: this.#prepareComparisons,
      prepareNodes: this.#prepareNodes,
      prepareRetained: this.#prepareRetained,
      pairCalls: this.#pairCalls,
      pairLookups: this.#pairLookups,
      pairComparisons: this.#pairComparisons,
      pairUses: this.#pairUses,
      pairNodes: this.#pairNodes,
      pairRetained: this.#pairRetained,
      values: this.#values.toJSON(),
    };
  }

  // Private fields throughout: a caller can shadow the public getters. Each static method throws
  // TypeError for anything but an EndpointWork.
  static valueMeter(m: EndpointWork): ValueWork { return m.#values; }
  static prepare(m: EndpointWork): void { m.#prepareCalls++; }
  static key(m: EndpointWork): void { m.#prepareKeys++; }
  static row(m: EndpointWork): void { m.#prepareRows++; }
  static element(m: EndpointWork): void { m.#prepareElements++; }
  static adjacent(m: EndpointWork): void { m.#prepareComparisons++; }
  static prepared(m: EndpointWork, nodes: number, retained: number): void {
    m.#prepareNodes += nodes;
    m.#prepareRetained += retained;
  }
  static pair(m: EndpointWork): void { m.#pairCalls++; }
  static lookup(m: EndpointWork): void { m.#pairLookups++; }
  static comparison(m: EndpointWork): void { m.#pairComparisons++; }
  static use(m: EndpointWork): void { m.#pairUses++; }
  static assembled(m: EndpointWork, nodes: number, retained: number): void {
    m.#pairNodes += nodes;
    m.#pairRetained += retained;
  }
  /** Whether x carries this class's private fields. Reads no caller-defined property. */
  static is(x: unknown): x is EndpointWork {
    return typeof x === "object" && x !== null && #prepareCalls in x;
  }
}

/** Proof of 04 §2, fields in Text order: proof, ref, signer. */
const PROOF_TY = recordTy(["proof", "ref", "signer"], [SCALARS[3]!, D_REF, SCALARS[7]!]);
/** The body and proof response types for the key {ref Ref}: Set({key, value}). */
const BODY_RESPONSE_TY: Ty = Object.freeze({ k: SET, of: recordTy(["key", "value"], [SEED_TY, HEADER_TY]) });
const PROOF_RESPONSE_TY: Ty = Object.freeze({ k: SET, of: recordTy(["key", "value"], [SEED_TY, PROOF_TY]) });
/** Payload position of signer in a Proof row. */
const PROOF_SIGNER = 2;

/** The projection of one strict body or proof union to one field Value per key. */
export interface EndpointProjection {
  /** One Option(Header) or Set(Key) per key, in key order. */
  readonly values: readonly Value[];
  /** Key i's elements are keyElements[i]..keyElements[i + 1]. */
  readonly keyElements: Uint32Array;
  /** The key position of each element. */
  readonly elementKeys: Uint32Array;
  /** Element g's union rows are elementRows[g]..elementRows[g + 1]; the last bound is the union size. */
  readonly elementRows: Uint32Array;
  /** The element of each union row. */
  readonly rowElements: Uint32Array;
}

/**
 * Projects a checked body or proof union to one field per key (docs/alg2/3-33-endpoint-rows.md,
 * "From an existing read to fields"). bounds has k + 1 nondecreasing integers from 0 to the union
 * size: key i's rows are bounds[i]..bounds[i + 1]. A body range gives None when empty and Some of the
 * borrowed Header of its one row otherwise. A proof range gives the Set(Key) of the distinct
 * borrowed signer payloads, the empty Set when empty.
 *
 * One pass over the rows, with one adjacent signer comparison per proof row after the first in its
 * range and no scan of contributors. It relies on the order of a genuine strict proof union: rows
 * sort by whole row, so by key and then by the proof's Bytes value. In preview.1 a verified proof
 * row has media application/cbor and contents of the fixed-length chapter 03 §1 item, whose fixed
 * prefix precedes the 32-octet signer, then the Ref and the signature. 3.19 accepted each row only
 * after its proof verified against the body at its key and its signer field equalled the proof's
 * key, so within a key the rows of one signer are consecutive and in signer order. An arbitrary
 * typed Bytes value carries no such guarantee: a decrease of signer within a range throws TypeError
 * rather than give a Set out of order. A body range of more than one row, which identity and the
 * row checks of 3.19 exclude, also throws TypeError. A wrong index, union type or bounds throws
 * TypeError. More keys than the strict demand limit throw ExecutionLimit before any boundary is
 * read. A signer set fits because each signer has a proof row. An Option(Header) takes at most
 * 12 type and 12 payload nodes, including the case of an empty body union.
 *
 * Outside the counts: one exact type check of the union, a bounds check per key, two temporary
 * Uint32Arrays of u and u + 1 entries trimmed to E and E + 1, and a cached node count per Value.
 * Retained: k Values whose signer arrays hold E borrowed Keys, and the four position arrays.
 */
export function projectEndpoints(index: unknown, union: Value, bounds: readonly number[], meter: EndpointWork): EndpointProjection {
  if (!EndpointWork.is(meter)) throw new TypeError("the meter must be an EndpointWork");
  if (index !== "body" && index !== "proof") throw new TypeError("only a body or proof read supplies endpoint fields");
  const vm = EndpointWork.valueMeter(meter);
  const u = open(union);
  if (!typeEqual(vm, index === "body" ? BODY_RESPONSE_TY : PROOF_RESPONSE_TY, u.type)) {
    throw new TypeError(`expected the ${index} response type for the key {ref Ref}`);
  }
  const rows = u.payload as readonly (readonly P[])[];
  if (!Array.isArray(bounds)) throw new TypeError("the bounds must be an array");
  const count: unknown = bounds.length;
  if (typeof count !== "number" || !Number.isSafeInteger(count) || count < 1) {
    throw new TypeError("the bounds need at least one entry");
  }
  const k = count - 1;
  // Even a one-component strict read needs one demand per key. Bound direct calls too.
  if (k > DEMAND_LIMITS.demands) throw new ExecutionLimit("too many endpoint keys for a strict read");
  if (bounds[0] !== 0) throw new TypeError("the bounds must begin at zero");
  let end = 0;
  const values: Value[] = new Array(k);
  const keyElements = new Uint32Array(k + 1);
  const rowElements = new Uint32Array(rows.length);
  // At most one element per row: temporary bounds sized by the union, trimmed below.
  const keysTmp = new Uint32Array(rows.length);
  const rowsTmp = new Uint32Array(rows.length + 1);
  let g = 0;
  let nodes = 0;
  for (let i = 0; i < k; i += 1) {
    EndpointWork.key(meter);
    keyElements[i] = g;
    // Carry the checked boundary forward. A getter must never supply it twice.
    const start = end;
    end = bounds[i + 1]!;
    if (!Number.isSafeInteger(end) || end < start || end > rows.length) {
      throw new TypeError("the bounds must be nondecreasing positions within the union");
    }
    let value: Value;
    if (index === "body") {
      if (end - start > 1) throw new TypeError("a body range holds at most one Header");
      if (end === start) {
        value = construct(ENDPOINT_TYPES[0]!, NONE);
      } else {
        EndpointWork.row(meter);
        EndpointWork.element(meter);
        keysTmp[g] = i;
        rowsTmp[g] = start;
        rowElements[start] = g;
        g += 1;
        value = construct(ENDPOINT_TYPES[0]!, Object.freeze({ some: rows[start]![1]! }));
      }
    } else {
      const signers: P[] = [];
      for (let r = start; r < end; r += 1) {
        EndpointWork.row(meter);
        const signer = (rows[r]![1] as readonly P[])[PROOF_SIGNER]!;
        let fresh = r === start;
        if (!fresh) {
          EndpointWork.adjacent(meter);
          const c = element(vm, SCALARS[7]!, signers[signers.length - 1]!, signer);
          if (c > 0) throw new TypeError("proof rows within a key are not in signer order");
          fresh = c < 0;
        }
        if (fresh) {
          EndpointWork.element(meter);
          keysTmp[g] = i;
          rowsTmp[g] = r;
          signers.push(signer);
          g += 1;
        }
        rowElements[r] = g - 1;
      }
      value = construct(ENDPOINT_TYPES[1]!, Object.freeze(signers));
    }
    const o = open(value);
    nodes += typeNodes(o.type) + payloadNodes(o.type, o.payload);
    values[i] = value;
  }
  if (end !== rows.length) throw new TypeError("the bounds must cover the whole union");
  keyElements[k] = g;
  rowsTmp[g] = rows.length;
  const elementKeys = keysTmp.slice(0, g);
  const elementRows = rowsTmp.slice(0, g + 1);
  EndpointWork.prepared(meter, nodes, (k + 1) + g + (g + 1) + rows.length);
  return { values: Object.freeze(values), keyElements, elementKeys, elementRows, rowElements };
}

/** The endpoints a checked rule selects, by weight: sourceHeader 1, sourceSigners 2, targetHeader 4,
 * targetSigners 8. Read from the plan; no syntax is walked again. A forged plan throws TypeError. */
export function ruleEndpointMask(plan: CheckedRule): number {
  return openRule(plan).shape.mask;
}

/** Key i's field Values of one prepared read: the read's K and one Value per key. */
export interface EndpointInputs {
  readonly keys: Value;
  readonly values: readonly Value[];
}

/** The position of the Ref payload in a checked Set({ref Ref}) by binary search, or -1. */
function refKeyPosition(vm: ValueWork, keys: readonly P[], ref: P, meter: EndpointWork): number {
  EndpointWork.lookup(meter);
  let lo = 0;
  let hi = keys.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    EndpointWork.comparison(meter);
    const c = element(vm, D_REF, (keys[mid] as readonly P[])[0]!, ref);
    if (c === 0) return mid;
    if (c < 0) lo = mid + 1;
    else hi = mid;
  }
  return -1;
}

/**
 * The resolved pair of a checked rule from a narrow {source Ref, target Ref} pair and the prepared
 * fields of the header and signer reads (docs/alg2/3-33-endpoint-rows.md, "From fields to a pair").
 * For each selected endpoint in field order it looks up the named Ref once in the K of its own read
 * and borrows that key's Value: sourceHeader and targetHeader from header, sourceSigners and
 * targetSigners from signers. Four lookups at most, no scan of rows or signer sets. Both uses of a
 * self-pair share one projection, counted per appearance. The result is a checked Value of exactly
 * the plan's pair type. keys[e] is the key position used for endpoint e, or -1 when unselected.
 *
 * Misuse throws TypeError: a forged plan, meter or narrow pair, a narrow pair of another type, a
 * missing input for a selected field, keys that are not a Set({ref Ref}), a values array that is
 * not one Value per key, a Ref outside K, or a Value of the wrong type. A genuine resolved pair has
 * at most 31 type nodes, two Headers of at most 12 payload nodes each and two signer sets. A strict
 * proof union fits 65,536 nodes and gives each distinct signer a row of seven payload nodes, so the
 * two sets hold fewer than 2 × 65,536 / 7 + 2 nodes together. A larger result throws ExecutionLimit.
 */
export function endpointPair(
  plan: CheckedRule,
  narrow: Value,
  header: EndpointInputs | null,
  signers: EndpointInputs | null,
  meter: EndpointWork,
): { readonly pair: Value; readonly keys: readonly number[] } {
  const shape = openRule(plan).shape;
  if (!EndpointWork.is(meter)) throw new TypeError("the meter must be an EndpointWork");
  const vm = EndpointWork.valueMeter(meter);
  const n = open(narrow);
  if (!typeEqual(vm, PAIR_TY, n.type)) throw new TypeError("expected a narrow {source Ref, target Ref} pair");
  const ends = n.payload as readonly P[];
  const inputs: [(readonly P[]) | null, readonly Value[] | null][] = [];
  for (const input of [header, signers]) {
    if (input === null) {
      inputs.push([null, null]);
      continue;
    }
    const s = open(input.keys);
    if (!setOf(vm, s, SEED_TY)) throw new TypeError("the keys must be a Set({ref Ref})");
    const values = input.values;
    if (!Array.isArray(values) || values.length !== (s.payload as readonly P[]).length) {
      throw new TypeError("expected one field Value per key");
    }
    inputs.push([s.payload as readonly P[], values]);
  }
  const keys = [-1, -1, -1, -1];
  // Header and signer projections already read for the source, if selected.
  const source: (P | undefined)[] = [];
  const payload: P[] = [ends[0]!];
  for (let e = 0; e < 4; e += 1) {
    if (e === 2) payload.push(ends[1]!);
    if ((shape.mask & (1 << e)) === 0) continue;
    const [k, values] = inputs[e & 1]!;
    if (k === null) throw new TypeError(`${ENDPOINTS[e]} needs the ${e & 1 ? "proof" : "body"} read`);
    const at = refKeyPosition(vm, k, ends[e < 2 ? 0 : 1]!, meter);
    if (at < 0) throw new TypeError(`the ${e < 2 ? "source" : "target"} Ref of ${ENDPOINTS[e]} is outside K`);
    // Two uses of the same key in the same slot share one value, even on a direct call.
    const shared = e >= 2 && keys[e - 2] === at;
    if (shared) {
      payload.push(source[e - 2]!);
    } else {
      const v = open(values![at]);
      if (!typeEqual(vm, ENDPOINT_TYPES[e]!, v.type)) throw new TypeError(`${ENDPOINTS[e]} needs a Value of its field type`);
      if (e < 2) source[e] = v.payload;
      payload.push(v.payload);
    }
    keys[e] = at;
    EndpointWork.use(meter);
  }
  Object.freeze(payload);
  const nodes = typeNodes(shape.ty) + payloadNodes(shape.ty, payload);
  if (nodes > MAX_NODES) throw new ExecutionLimit(`a resolved pair exceeds ${MAX_NODES} expanded nodes`);
  const uses = keys.filter((x) => x >= 0).length;
  EndpointWork.assembled(meter, nodes, 2 * uses);
  return { pair: construct(shape.ty, payload), keys: Object.freeze(keys) };
}

// ---------------------------------------------------------------------------------------------
// Endpoint fields during correction discovery (docs/alg2/3-34-acquire-endpoints.md). The traversal
// in ./internal/decisions.ts reads each distinct (index, Ref) once in H or P, forms its one-key union
// and projection with the helpers above and judges each eligible pair on its exact resolved pair.

/** The body or proof response type for the key {ref Ref}, with no rows. */
function endpointEmpty(index: "body" | "proof"): Value {
  return construct(index === "body" ? BODY_RESPONSE_TY : PROOF_RESPONSE_TY, Object.freeze([]));
}

/**
 * The one-key union of the c individually valid component responses of one endpoint read, by
 * buildUnion over the single key {ref = Ref(address)}: the same merge, links, row order and node
 * limit as a strict read, without the implied-row test, which the instruction runs once over all
 * of its demands. Each response must be a checked Set of the index's response type for that key.
 */
export function endpointUnion(
  index: "body" | "proof", address: Uint8Array, responses: readonly Value[], width: number, meter: ValueWork, work: StrictWork,
): BuiltUnion {
  if (index !== "body" && index !== "proof") throw new TypeError("only a body or proof read supplies endpoint fields");
  return buildUnion(pointersKeys(address, meter), endpointEmpty(index), responses, width, meter, work);
}

function copyEndpointRef(ref: Uint8Array): Uint8Array {
  if (!isUint8Array(ref) || Reflect.get(Uint8Array.prototype, "length", ref) !== 32) {
    throw new TypeError("a Ref address is 32 octets");
  }
  return new Uint8Array(ref);
}

/**
 * One correction instruction with routes to H and P (docs/alg2/3-34-acquire-endpoints.md): any
 * genuine bound rule, endpoints selected or not. One private allowance of steps, comparison
 * components and arithmetic units covers every judgment of the call, as in startRule. The plan's
 * mask and endpoint names are read once from the checked plan.
 */
export function startEndpointRule(rule: unknown, limits: unknown = RULE_LIMITS) {
  const bound = openBound(rule);
  // This direct session cannot take a prepared source input: a rule with a pointer or correlate site stops
  // before any slot or limit is read (docs/alg2/3-35-source-pointers.md). The traversal of 3.36
  // uses startSourceRule instead.
  refusePointers(bound);
  const session = endpointSession(bound, rule as BoundRule, ruleBudget(limits));
  return Object.freeze({
    rule: session.rule, mask: session.mask, matching: session.matching, fallback: session.fallback, pair: session.pair,
    /**
     * Judges one pair as judgeRule does, on the shared allowance: each present header names its
     * own endpoint, then the whole group is checked against the pair, then every test runs.
     */
    judge(pair: Value, group: readonly Value[], meter: RuleWork): RuleJudgment {
      return session.judge(pair, group, null, meter);
    },
  });
}

/**
 * One correction instruction that acquires source pointers during discovery
 * (docs/alg2/3-36-acquire-pointers.md) accepts any bound rule, including correlate sites.
 * The rule handle is checked first, then the limits. `pointers` and `matching` are the two
 * independent requirement flags of the checked plan, hidden sites included. One private allowance
 * of steps, comparison components and arithmetic units covers every judgment of the call. Supply
 * a prepared pointers(pair.source) input to `judge` exactly when `pointers` holds.
 */
export function startSourceRule(rule: unknown, limits: unknown = RULE_LIMITS) {
  const bound = openBound(rule);
  return endpointSession(bound, rule as BoundRule, ruleBudget(limits));
}

/** Throws TypeError unless the handle is a genuine BoundRule. Reads nothing else. */
export function requireBoundRule(rule: unknown): void {
  openBound(rule);
}

/**
 * One allowance of executed rule steps, comparison components and arithmetic units shared by every
 * correction of one run of supplied reads and corrections (docs/alg2/3-45-shared-evidence.md). Each
 * correction still starts its own rule session, relation indexes and grouping. Fresh for each run;
 * only tests lower the limits, which can never be raised.
 */
export function startSharedRules(limits: unknown = RULE_LIMITS) {
  const budget = ruleBudget(limits);
  return (rule: BoundRule) => endpointSession(openBound(rule), rule, budget);
}

function endpointSession(bound: Bound, handle: BoundRule, budget: RunBudget) {
  const shape = bound.plan.shape;
  // One session per call: each site's relation index is built once and shared by every pair and visit.
  const session = newSession(bound.plan);
  return Object.freeze({
    rule: handle,
    /** Whether any test has a pointer or correlate site, hidden ones included: each pair then needs
     * pointers(n), even under an empty relation. */
    pointers: bound.plan.pointers,
    /** Endpoint weights: sourceHeader 1, sourceSigners 2, targetHeader 4, targetSigners 8. */
    mask: shape.mask,
    matching: bound.plan.matching,
    fallback: bound.plan.fallback,
    /**
     * The resolved pair of exactly the plan's type from the source and target Ref payloads and
     * one projected field Value per selected endpoint, null for the others. The Values are borrowed
     * as they are; two uses of one read share its payload. Each must have its field type. A result
     * above `limit` expanded nodes, MAX_NODES at most, throws ExecutionLimit.
     */
    pair(source: Uint8Array, target: Uint8Array, fields: readonly (Value | null)[], meter: EndpointWork, limit: number = MAX_NODES): Value {
      if (!EndpointWork.is(meter)) throw new TypeError("the meter must be an EndpointWork");
      if (!Number.isSafeInteger(limit) || limit < 0 || limit > MAX_NODES) throw new TypeError("a private limit can only be lowered");
      // A direct caller can change either buffer, even from a field getter. A judgment retains
      // the pair as a checked Value, so it cannot share mutable Refs with the traversal either.
      if (!Array.isArray(fields)) throw new TypeError("expected projected fields");
      const from = copyEndpointRef(source);
      const to = copyEndpointRef(target);
      const vm = EndpointWork.valueMeter(meter);
      const payload: P[] = [from];
      for (let e = 0; e < 4; e += 1) {
        if (e === 2) payload.push(to);
        if ((shape.mask & (1 << e)) === 0) continue;
        const x = Object.hasOwn(fields, e) ? fields[e] : null;
        if (x === null || x === undefined) throw new TypeError(`${ENDPOINTS[e]} needs its field Value`);
        const v = open(x);
        if (!typeEqual(vm, ENDPOINT_TYPES[e]!, v.type)) throw new TypeError(`${ENDPOINTS[e]} needs a Value of its field type`);
        payload.push(v.payload);
        EndpointWork.use(meter);
      }
      Object.freeze(payload);
      const nodes = typeNodes(shape.ty) + payloadNodes(shape.ty, payload);
      if (nodes > limit) throw new ExecutionLimit(`a resolved pair exceeds ${limit} expanded nodes`);
      EndpointWork.assembled(meter, nodes, 0);
      return construct(shape.ty, payload);
    },
    /**
     * Judges one pair as judgeWithSource does, on the shared allowance: the source input is checked
     * against the plan and the pair, each present header names its own endpoint, then the whole
     * group is checked against the pair, then every test runs.
     */
    judge(pair: Value, group: readonly Value[], source: SourcePointers | null, meter: RuleWork): RuleJudgment {
      return judgeResolved(bound, handle, pair, group, meter, budget, source, session);
    },
  });
}

/** One judged pair of a calculation visit: its group, judgment and decision. */
export interface CalculationPair {
  /** The citing Ref n, borrowed from a response payload. Never handed to a caller. */
  readonly source: Uint8Array;
  /** The pair record {source Ref, target Ref}. */
  readonly pair: Value;
  /** The distinct Pointers under full typed equality, in chapter 01 Pointer order. */
  readonly members: readonly Value[];
  /** Member m's contributors are (responses[i], rows[i]) for starts[m] <= i < starts[m + 1], in
   * encounter order: the visit's response order, then the local row order. */
  readonly starts: Int32Array;
  readonly responses: Int32Array;
  readonly rows: Int32Array;
  /** Every test's Bool in test order. */
  readonly outcomes: readonly boolean[];
  /** The first true test, or -1 for the fallback. */
  readonly winner: number;
  readonly disposition: RuleDisposition;
  /** The member positions satisfying each site, flat in test then tree order; for an exists site the
   * positions of its hits in the operand relation, for a correlate site each source union row with a
   * hit, once and ascending. */
  readonly hits: readonly (readonly number[])[];
}

// ---------------------------------------------------------------------------------------------
// Correction rules on supplied incoming rows (docs/alg2/4-13-incoming.md), endpoint fields
// (docs/alg2/4-14-endpoints.md) and source pointers (docs/alg2/4-15-source-pointers.md), for the
// Basis calculation alone: calculationEvaluator checks its key before handing out this factory.
// Nothing here checks a group, a Header or a source row as judgeRule or prepareSource does: a
// calculation keeps every supplied row the 4.11 row check admitted, positions and contexts as they
// are, takes each selected field and each source union from the caller's reads.

/** What a calculation judgment found at each exists or correlate site, flat in test then tree order,
 * null at a site of another kind. Private to this module; ./internal/calculation.ts reads it through
 * calculationExistsSite, calculationCorrelateSite and their row accessors. */
const calculationFound = new WeakMap<CalculationPair, readonly (ExistsFound | CorrelateFound | null)[]>();
/** The bound parameters of a calculated pair's correction instance and the rows of its source read,
 * by reference, for the rule inspections of docs/alg2/3-55-rule-items.md. */
const calculationJudged = new WeakMap<CalculationPair, { readonly params: readonly P[]; readonly sources: readonly (readonly P[])[] | null }>();

/** Where a calculated pair sits: its correction and pair numbers and the correction's instance and instruction. */
export interface CalculationRulePlace {
  readonly correction: number;
  readonly pair: number;
  readonly instance: number;
  readonly instruction: number;
}

function calculationView(plan: CheckedRule, pair: CalculationPair, place: CalculationRulePlace): RuleView {
  const p = openRule(plan);
  const found = calculationFound.get(pair);
  const judged = calculationJudged.get(pair);
  if (found === undefined || judged === undefined) throw new TypeError("expected a calculated pair");
  const members = pair.members;
  return {
    plan: p, params: judged.params, pair: open(pair.pair).payload, members: members.length, member: (m) => open(members[m]).payload,
    sources: judged.sources, hits: pair.hits, exists: found,
    correction: place.correction, pairPosition: place.pair, instance: place.instance, instruction: place.instruction,
  };
}

/** The meter and limits of one calculation rule inspection, checked in that order before any coordinate. */
export function calculationRuleBudget(key: unknown, meter: unknown, limits: unknown): unknown {
  requireCalculationKey(key);
  return ruleInspectionBudget(meter, limits);
}

/**
 * The outer test of a calculated pair (docs/alg2/3-55-rule-items.md), for ./internal/calculation.ts
 * alone: `budget` comes from calculationRuleBudget after the handle check, the correction and pair
 * from its numbering. See judgmentTestItems.
 */
export function calculationRuleTest(
  key: unknown, plan: CheckedRule, pair: CalculationPair, place: CalculationRulePlace, budget: unknown, test: unknown,
): ItemInspection<"rule"> {
  requireCalculationKey(key);
  const b = budget as ReturnType<typeof ruleInspectionBudget>;
  return ruleTestRoot(calculationView(plan, pair, place), test, b.meter, b.limits);
}

/** One site root of a calculated pair, for ./internal/calculation.ts alone. See judgmentSiteItems. */
export function calculationRuleSite(
  key: unknown, plan: CheckedRule, pair: CalculationPair, place: CalculationRulePlace, budget: unknown,
  test: unknown, site: unknown, root: unknown, coordinates: unknown,
): ItemInspection<"rule"> | null {
  requireCalculationKey(key);
  const b = budget as ReturnType<typeof ruleInspectionBudget>;
  return ruleSiteRoot(calculationView(plan, pair, place), test, site, root, coordinates, b.meter, b.limits);
}

/**
 * One exists site of a calculated pair (docs/alg2/3-48-program-grants.md, "Follow demand in both
 * directions"): the typed key E, kept on a miss, the complete equal group and the hits, each as
 * zero-based positions in the operand relation, or null at a site of another kind. Direct
 * positional reads of what the judgment retained. Bad positions throw RangeError and a pair this
 * module did not produce TypeError.
 */
export function calculationExistsSite(
  plan: CheckedRule, pair: CalculationPair, test: number, site: number,
): { readonly operand: number; readonly key: Value; readonly group: number[]; readonly hits: number[] } | null {
  const p = openRule(plan);
  const found = calculationFound.get(pair);
  if (found === undefined) throw new TypeError("expected a calculated pair");
  const x = at(at(p.sites, test), site);
  if (x.kind !== EXISTS_SITE) return null;
  const flat = p.base[test]! + site;
  const f = found[flat] as ExistsFound;
  return {
    operand: x.relation - p.decls.names.length,
    key: construct(x.left!.ty, f.key),
    group: f.group < 0 ? [] : f.index.sorted.slice(f.index.starts[f.group]!, f.index.starts[f.group + 1]!),
    hits: [...pair.hits[flat]!],
  };
}

/** One row of an exists site's operand by position, hit, miss or never requested: the row and its
 * typed key F as the calculation computed it. A position outside the relation throws RangeError. */
export function calculationExistsRow(
  plan: CheckedRule, pair: CalculationPair, test: number, site: number, position: number,
): { readonly row: Value; readonly key: Value } {
  const p = openRule(plan);
  const found = calculationFound.get(pair);
  if (found === undefined) throw new TypeError("expected a calculated pair");
  const x = at(at(p.sites, test), site);
  if (x.kind !== EXISTS_SITE) throw new TypeError("that site is not an exists site");
  const index = (found[p.base[test]! + site] as ExistsFound).index;
  const row = at(index.rows, position);
  return { row: construct(siteRelation(p, x.relation).row, row), key: construct(x.left!.ty, index.keys[position]!) };
}

/**
 * One correlate site of a calculated pair (docs/alg2/3-49-program-correlate.md, "One read can give
 * different witnesses"): its operand appearance, the sizes of the pair's source union and of the
 * operand, every satisfying combination [i, j] in i then j order (i a union row of the pair's source
 * read, j a zero-based position in the operand) and each source row with a hit once, ascending; or
 * null at a site of another kind. Direct reads of what the judgment retained. Bad positions throw
 * RangeError and a pair this module did not produce TypeError.
 */
export function calculationCorrelateSite(
  plan: CheckedRule, pair: CalculationPair, test: number, site: number,
): { readonly operand: number; readonly sources: number; readonly size: number; readonly combinations: [number, number][]; readonly witnesses: number[] } | null {
  const p = openRule(plan);
  const found = calculationFound.get(pair);
  if (found === undefined) throw new TypeError("expected a calculated pair");
  const x = at(at(p.sites, test), site);
  if (x.kind !== CORRELATE_SITE) return null;
  const flat = p.base[test]! + site;
  const f = found[flat] as CorrelateFound;
  const combinations: [number, number][] = [];
  for (const i of pair.hits[flat]!) {
    for (let y = f.starts[i]!; y < f.starts[i + 1]!; y += 1) combinations.push([i, f.positions[y]!]);
  }
  return {
    operand: x.relation - p.decls.names.length, sources: f.keys.length, size: f.index.rows.length, combinations,
    witnesses: [...pair.hits[flat]!],
  };
}

/** Source row i of a correlate site of a calculated pair, hit or miss: its typed key E, the complete
 * equal group and the hits among it, as positions in the operand. Copies only this row's lists. A row
 * outside the union throws RangeError; a site of another kind TypeError. */
export function calculationCorrelatePointer(
  plan: CheckedRule, pair: CalculationPair, test: number, site: number, index: number,
): { readonly key: Value; readonly group: number[]; readonly hits: number[] } {
  const p = openRule(plan);
  const found = calculationFound.get(pair);
  if (found === undefined) throw new TypeError("expected a calculated pair");
  const x = at(at(p.sites, test), site);
  if (x.kind !== CORRELATE_SITE) throw new TypeError("that site is not a correlate site");
  const f = found[p.base[test]! + site] as CorrelateFound;
  const key = at(f.keys, index);
  const group = f.groups[index]!;
  const ix = f.index;
  return {
    key: construct(x.left!.ty, key),
    group: group < 0 ? [] : ix.sorted.slice(ix.starts[group]!, ix.starts[group + 1]!),
    hits: Array.from(f.positions.subarray(f.starts[index]!, f.starts[index + 1]!)),
  };
}

/** One row of a correlate site's operand by position, hit, miss or never requested: the row and its
 * typed key F as the calculation computed it. A position outside the relation throws RangeError, a
 * site of another kind TypeError. */
export function calculationCorrelateRow(
  plan: CheckedRule, pair: CalculationPair, test: number, site: number, position: number,
): { readonly row: Value; readonly key: Value } {
  const p = openRule(plan);
  const found = calculationFound.get(pair);
  if (found === undefined) throw new TypeError("expected a calculated pair");
  const x = at(at(p.sites, test), site);
  if (x.kind !== CORRELATE_SITE) throw new TypeError("that site is not a correlate site");
  const index = (found[p.base[test]! + site] as CorrelateFound).index;
  const row = at(index.rows, position);
  return { row: construct(siteRelation(p, x.relation).row, row), key: construct(x.left!.ty, index.keys[position]!) };
}

/** What a calculation visit asks of its caller while grouping and judging. */
export interface CalculationVisitHooks {
  /** Charge grouping as it happens, even when insertion or a later judgment stops; pairNodes sums
   * the expanded nodes of every assembled pair, a shared field counted at each appearance. */
  readonly counts: {
    members: number; contributors: number; groupComparisons: number; pairNodes: number;
    pointerRuns: number; pointerHits: number;
  };
  /** The distinct members one group may hold, checked before each insertion. */
  readonly members: number;
  /** The expanded nodes one resolved pair may have, checked after assembly and before judgment. */
  readonly pairNodes: number;
  /** Called before each new pair is inserted, in first source encounter order. */
  pair(): void;
  /**
   * Called once per pair in encounter order, before its assembly, only for a rule selecting an
   * endpoint field (docs/alg2/4-14-endpoints.md): one Value per selected field in field order
   * (sourceHeader, sourceSigners, targetHeader, targetSigners), null for an unselected one.
   */
  fields(index: number, source: Uint8Array): readonly (Value | null)[];
  /**
   * Called once per pair in encounter order, after its assembly and size check and before its
   * judgment, for a rule with a pointer or correlate site. Returns the rows of the caller's
   * one pointers(source) read, from projectCalculationSource.
   */
  source(index: number, source: Uint8Array): CalculationSource;
  /** Called after each judgment, in encounter order, before the next pair is judged. */
  decided(pair: CalculationPair, index: number): void;
}

/** The pairs of one visit and the place of every received row. */
export interface CalculationVisit {
  readonly pairs: readonly CalculationPair[];
  /** Row r of response k belongs to pair rowPair[rowStarts[k] + r] as its member rowMember[rowStarts[k] + r]. */
  readonly rowStarts: Int32Array;
  readonly rowPair: Int32Array;
  readonly rowMember: Int32Array;
}

/** A fixed-width index key: one UTF-16 unit per octet, so equal Refs give equal strings. */
const refIndexKey = (ref: Uint8Array): string => Buffer.from(ref.buffer, ref.byteOffset, ref.length).toString("latin1");

/**
 * The correction rules of one Basis calculation. `bind` binds a checked rule once in its own
 * instance: completely, as bindRule binds, or sparsely at the root, where a declaration may stay
 * unbound only when no node of any test or site refers to it. Nothing is filled in. It gives null
 * for a binding that fails those checks and never a BoundRule. `visit` groups the responses of one
 * target, then takes each pair in encounter order: its selected fields from the caller (a rule with
 * endpoint fields), its resolved pair of the plan's exact type within the caller's node limit, the
 * rows of its source read from the caller (a pointer or correlate site), and its judgment under the
 * bound rule on the shared allowance.
 */
function calculationRules(program: ProgramOccurrences, limits: RuleLimits) {
  const shared: RunBudget = { ...ruleBudget(limits), program };
  return Object.freeze({
    bind(plan: CheckedRule, bindings: readonly Binding[], sparse: boolean, meter: RuleWork, relations: readonly Value[] = []) {
      const p = openRule(plan);
      if (!(meter instanceof RuleWork)) throw new TypeError("the meter must be a RuleWork");
      // Its exists and correlate sites read the actual operands of this instance
      // (docs/alg2/3-48-program-grants.md, 3-49-program-correlate.md).
      const xm = RuleWork.expressionMeter(meter);
      const supplied = readBindings(bindings, p.decls);
      if (supplied === undefined) return null;
      const values: Value[] = new Array(p.decls.names.length);
      let reads: Node[] | undefined;
      if (sparse) {
        // Every reference: each test, each site's predicate and keys, reachable or not.
        reads = [...p.roots];
        for (const test of p.sites) {
          for (const site of test) {
            reads.push(site.predicate);
            if (site.left !== null) reads.push(site.left);
            if (site.right !== null) reads.push(site.right);
          }
        }
      }
      const placed = placeBindings(ExpressionWork.valueMeter(xm), xm, p.decls, supplied, values, reads);
      if (placed === undefined) return null;
      const own = relationPayloads(ExpressionWork.valueMeter(xm), p, relations);
      if (own === undefined) return null;
      const params: readonly P[] = own.payloads.length === 0 ? placed : Object.freeze([...placed, ...own.payloads]);
      // One fresh session per bound correction instance: each site's relation index is built on the site's
      // first visit and shared by every later pair of this correction alone.
      const session = newSession(p);
      return Object.freeze({
        /** The bound parameters in name order, absent ones left out. */
        parameters: Object.freeze(presentBindings(p.decls.names, values).map((b) => Object.freeze(b) as Binding)),
        /** The first flat site of each test, then the total. */
        base: p.base,
        /**
         * Group the responses of one visit at Ref(target), then judge each pair once in encounter
         * order. Pairs follow first source encounter over the responses in order and their rows
         * in local order. Each group keeps every distinct Pointer under full typed equality,
         * ordered by one stable counted merge sort and deduplicated by adjacent comparison, with
         * every contributor in encounter order. Every test runs; a matching site evaluates every
         * member of the pair's group and a pointer site every row of its source read, p bound to
         * the row's Pointer; all hits are kept, each in its own domain.
         */
        visit(target: Uint8Array, responses: readonly Value[], hooks: CalculationVisitHooks, vm: ValueWork): CalculationVisit {
          const index = new Map<string, number>();
          const sources: Uint8Array[] = [];
          const found: number[][] = [];
          const payloads: (readonly (readonly P[])[])[] = [];
          const rowStarts = new Int32Array(responses.length + 1);
          for (let k = 0; k < responses.length; k += 1) {
            const rows = open(responses[k]!).payload as readonly (readonly P[])[];
            payloads.push(rows);
            rowStarts[k + 1] = rowStarts[k]! + rows.length;
            for (let r = 0; r < rows.length; r += 1) {
              const source = (rows[r]![1] as readonly P[])[2] as Uint8Array;
              const key = refIndexKey(source);
              let g = index.get(key);
              if (g === undefined) {
                hooks.pair();
                g = sources.length;
                index.set(key, g);
                sources.push(source);
                found.push([]);
              }
              found[g]!.push(k, r);
            }
          }
          const total = rowStarts[responses.length]!;
          const rowPair = new Int32Array(total);
          const rowMember = new Int32Array(total);
          const groups: { members: Value[]; payloads: P[]; starts: Int32Array; responses: Int32Array; rows: Int32Array }[] = [];
          for (let g = 0; g < sources.length; g += 1) {
            const f = found[g]!;
            const n = f.length >> 1;
            const pointerOf = (i: number): P => payloads[f[2 * i]!]![f[2 * i + 1]!]![1]!;
            const compare = (x: number, y: number): number => {
              hooks.counts.groupComparisons++;
              return element(vm, POINTER_TY, pointerOf(x), pointerOf(y));
            };
            const order = mergeSort(Array.from({ length: n }, (_, i) => i), compare);
            const members: Value[] = [];
            const memberPayloads: P[] = [];
            const starts: number[] = [0];
            const contributors = new Int32Array(n);
            const rows = new Int32Array(n);
            for (let t = 0; t < n; t += 1) {
              const i = order[t]!;
              if (t === 0 || compare(order[t - 1]!, i) !== 0) {
                hooks.counts.members++;
                if (members.length + 1 > hooks.members) throw new ExecutionLimit(`a matching group exceeds ${hooks.members} members`);
                members.push(construct(POINTER_TY, pointerOf(i)));
                memberPayloads.push(pointerOf(i));
                starts.push(t);
              }
              starts[members.length] = t + 1;
              const k = f[2 * i]!;
              const r = f[2 * i + 1]!;
              hooks.counts.contributors++;
              contributors[t] = k;
              rows[t] = r;
              rowPair[rowStarts[k]! + r] = g;
              rowMember[rowStarts[k]! + r] = members.length - 1;
            }
            groups.push({ members, payloads: memberPayloads, starts: Int32Array.from(starts), responses: contributors, rows });
          }
          const pairs: CalculationPair[] = [];
          const shape = p.shape;
          for (let g = 0; g < sources.length; g += 1) {
            const group = groups[g]!;
            // The resolved pair of exactly the plan's type (11 §4): the selected fields come from
            // the caller's reads of this pair, each Value borrowed as it is, in field order.
            let payload: readonly P[];
            if (shape.mask === 0) {
              payload = Object.freeze<P[]>([sources[g]!, target]);
            } else {
              const fields = hooks.fields(g, sources[g]!);
              const out: P[] = [sources[g]!];
              for (let e = 0; e < 4; e += 1) {
                if (e === 2) out.push(target);
                if ((shape.mask & (1 << e)) === 0) continue;
                const x = fields[e];
                if (x === null || x === undefined) throw new Error(`${ENDPOINTS[e]} has its Value`);
                const v = open(x);
                if (v.type !== ENDPOINT_TYPES[e] && !typeEqual(vm, ENDPOINT_TYPES[e]!, v.type)) throw new Error(`${ENDPOINTS[e]} has its field type`);
                out.push(v.payload);
              }
              payload = Object.freeze(out);
            }
            const nodes = typeNodes(shape.ty) + payloadNodes(shape.ty, payload);
            hooks.counts.pairNodes += nodes;
            if (nodes > hooks.pairNodes) throw new ExecutionLimit(`a resolved pair exceeds ${hooks.pairNodes} expanded nodes`);
            // Every source row of the pair's one read, the empty union included; never filtered.
            let rows: readonly (readonly P[])[] | null = null;
            if (p.pointers) {
              rows = sourcePayloads.get(hooks.source(g, sources[g]!)) ?? null;
              if (rows === null) throw new Error("a pointer site has its calculation source");
            }
            const judged = judge(p, params, payload, group.payloads.map((x) => x as readonly P[]), rows, meter, shared, session, hooks.counts);
            const pair: CalculationPair = Object.freeze({
              source: sources[g]!, pair: construct(shape.ty, payload), members: Object.freeze(group.members),
              starts: group.starts, responses: group.responses, rows: group.rows,
              outcomes: judged.outcomes, winner: judged.winner,
              disposition: judged.winner >= 0 ? p.dispositions[judged.winner]! : p.fallback, hits: judged.hits,
            });
            calculationFound.set(pair, judged.exists);
            calculationJudged.set(pair, Object.freeze({ params, sources: rows }));
            pairs.push(pair);
            hooks.decided(pair, g);
          }
          return Object.freeze({ pairs: Object.freeze(pairs), rowStarts, rowPair, rowMember });
        },
      });
    },
  });
}

/** The projection of one endpoint read of a calculation to its field Value, with direct links. */
export interface CalculationProjection {
  /** Option(Header) for a body read, Set(Key) of the distinct signers for a proof read. */
  readonly value: Value;
  /** Expanded type and payload nodes of value. */
  readonly nodes: number;
  /** Element g's union rows are rows[starts[g]] .. rows[starts[g + 1]], ascending; E + 1 bounds. */
  readonly starts: Uint32Array;
  readonly rows: Uint32Array;
  /** The element of each union row. */
  readonly rowElements: Uint32Array;
}

/**
 * The field Value of one complete endpoint read of a Basis calculation (docs/alg2/4-14-endpoints.md,
 * "At a visit", item 4), from its checked one-key union. A body union gives None when empty and Some
 * of the borrowed Header of its single row otherwise: 4.11 already admitted a single Header per Ref
 * across the table, so a second row is an internal fault. A proof union gives the Set(Key) of the
 * distinct signer fields in unsigned key octet order, the empty Set when empty. The rows of a typed
 * proof union follow the opaque Bytes of each proof, so their signers come in any order: one stable
 * merge sort of the row positions by signer (a logarithmic number of rounds, each comparison
 * counted), then one adjacent comparison per row after the first. Every row keeps its element and
 * every element its rows in union order. Nothing is decoded, verified or copied; the signers and the
 * Header are borrowed. Only the calculation holds the key.
 */
export function projectCalculationRead(
  key: unknown, index: "body" | "proof", union: Value, vm: ValueWork, counts: { elements: number; signerComparisons: number },
): CalculationProjection {
  requireCalculationKey(key);
  const u = open(union);
  if (!typeEqual(vm, index === "body" ? BODY_RESPONSE_TY : PROOF_RESPONSE_TY, u.type)) throw new Error("an endpoint read has its response type");
  const rows = u.payload as readonly (readonly P[])[];
  const n = rows.length;
  const rowElements = new Uint32Array(n);
  let value: Value;
  let starts: Uint32Array;
  let order: Uint32Array;
  if (index === "body") {
    if (n > 1) throw new Error("4.11 admits a single Header per Ref");
    if (n === 0) {
      value = construct(ENDPOINT_TYPES[0]!, NONE);
      starts = Uint32Array.of(0);
      order = new Uint32Array(0);
    } else {
      counts.elements++;
      value = construct(ENDPOINT_TYPES[0]!, Object.freeze({ some: rows[0]![1]! }));
      starts = Uint32Array.of(0, 1);
      order = Uint32Array.of(0);
    }
  } else {
    const signerOf = (r: number): P => (rows[r]![1] as readonly P[])[PROOF_SIGNER]!;
    const compare = (a: number, b: number): number => {
      counts.signerComparisons++;
      return element(vm, SCALARS[7]!, signerOf(a), signerOf(b));
    };
    const sorted = mergeSort(Array.from({ length: n }, (_, i) => i), compare);
    const signers: P[] = [];
    const bounds: number[] = [];
    for (let t = 0; t < n; t += 1) {
      const r = sorted[t]!;
      if (t === 0 || compare(sorted[t - 1]!, r) !== 0) {
        counts.elements++;
        bounds.push(t);
        signers.push(signerOf(r));
      }
      rowElements[r] = signers.length - 1;
    }
    bounds.push(n);
    value = construct(ENDPOINT_TYPES[1]!, Object.freeze(signers));
    starts = Uint32Array.from(bounds);
    order = Uint32Array.from(sorted);
  }
  const o = open(value);
  return { value, nodes: typeNodes(o.type) + payloadNodes(o.type, o.payload), starts, rows: order, rowElements };
}

/** The pointers response type for the key {ref Ref}, with no rows. */
const POINTERS_EMPTY: Value = construct(POINTERS_RESPONSE_TY, Object.freeze([]));

/**
 * The one-key union of the c individually valid component responses of one pointers(n) read
 * (docs/alg2/3-36-acquire-pointers.md), by buildUnion over the single key {ref = Ref(address)}: the
 * same merge, links, typed row order and node limit as a strict read, without the implied-row
 * test, which the instruction runs once over all of its demands. Each response must be a checked
 * Set({key {ref Ref}, value Pointer}).
 */
export function sourceUnion(address: Uint8Array, responses: readonly Value[], width: number, meter: ValueWork, work: StrictWork): BuiltUnion {
  return buildUnion(pointersKeys(address, meter), POINTERS_EMPTY, responses, width, meter, work);
}

/**
 * The prepared input of one complete pointers(n) read: prepareSource on Ref(address) and the
 * read's checked union, the empty Set included. Each read is prepared once and shared by all its uses.
 */
export function prepareSourceRead(address: Uint8Array, union: Value, meter: SourceWork): SourcePointers {
  return prepareSource(construct(D_REF, copyEndpointRef(address)), union, meter);
}

/**
 * The rows of one pointers(n) read of a Basis calculation (docs/alg2/4-15-source-pointers.md): the
 * Pointer of every union row as a sealed Value, in union row order. Projected once per read and
 * shared by every pair using that read; the payloads the rule sees stay private to this module.
 */
export interface CalculationSource {
  readonly pointers: readonly Value[];
}
const sourcePayloads = new WeakMap<CalculationSource, readonly (readonly P[])[]>();

/**
 * The calculation source of one checked keyed pointers(n) union: one Pointer Value per row and the
 * borrowed payloads a pointer site runs on. Nothing is checked beyond the response type: a position
 * no body could carry, a role outside the request or a row the incoming answers do not imply is
 * kept as supplied (prepareSource keeps its own checks for its own callers). Only the calculation
 * holds the key.
 */
export function projectCalculationSource(key: unknown, union: Value, vm: ValueWork): CalculationSource {
  requireCalculationKey(key);
  const u = open(union);
  if (!typeEqual(vm, POINTERS_RESPONSE_TY, u.type)) throw new Error("a source read has the pointers response type");
  const rows = u.payload as readonly (readonly P[])[];
  const payloads = Object.freeze(rows.map((r) => r[1] as readonly P[]));
  const out: CalculationSource = Object.freeze({ pointers: Object.freeze(payloads.map((p) => construct(POINTER_TY, p))) });
  sourcePayloads.set(out, payloads);
  return out;
}
