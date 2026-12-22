// Checks and runs summaries over requested groups: spec/alg2/07-relations.md §§1, 4 and 6.

import { width } from "../../assertion.ts";
import { ExecutionLimit, Unimplemented } from "../../restricted.ts";
import { MAX_NODES, MAX_TYPE_LEVELS } from "../limits.ts";
import {
  construct, LIST, NONE, type Num, type P, payloadCounts, payloadNodes, RECORD, SET, type Some,
  type Ty, typeLevels, typeNodes, type Value, type ValueType,
} from "./rep.ts";
import { ExpressionWork, type ValueWork } from "./work.ts";
import {
  freshBudget, nodeCeiling, type ProgramOccurrences, type RunBudget, sizeLimit,
} from "./budget.ts";
import { compareText, element, typeEqual } from "./order.ts";
import { Build, Invalid } from "./construct.ts";
import { at, isPosition, showType } from "./inspect.ts";
import { EMPTY_LIST, EMPTY_SET, NUMBER, optionOf } from "./types.ts";
import {
  type Binding, type CheckedSummary, makeSummary, type Node, openContext, openSummary,
  type OrderTerm, type ParameterDeclaration, type ProgramContext, type ProgramDeclaration,
  type ProgramState, ProgramType, type ReducerTag, type Summ, X_PARAM,
} from "./plan.ts";
import { Compile, compile, declarations, relationOperand } from "./expression.ts";
import {
  evaluate, placeBindings, presentBindings, quotient, readBindings, rowEnv, sum,
} from "./evaluate.ts";
import { groupPositions, mergeSort, resultSet } from "./group.ts";
import { INSTRUCTIONS } from "./operation.ts";

// ---------------------------------------------------------------------------------------------
// Count, sum, mean, collect, list and first over requested groups (spec/alg2/07-relations.md §§1, 4
// and 6, docs/alg2/3-11-count.md, 3-14-means.md, 3-15-collect.md and 3-50-ordered-choices.md).
//
// K supplies the requested keys. Only A supplies the current row for the grouping expression
// and reducer operands. The run retains the checked item, bindings, K, A and the result.
// After ordering the result by whole row, each row still points back to its request in K
// and the complete group of positions in A, including an empty group. For each collect field
// of a nonempty request it also retains, per distinct element in Set order, the ascending
// positions in A of every group row whose term produced that element (07 §6, 10 §2). For each list
// or first field of a nonempty request with a written order it retains the ordered A positions; an
// empty order already has the group's own order, ascending A position, which is whole-row order.

export type CheckSummaryResult =
  | { readonly ok: true; readonly summary: CheckedSummary }
  | { readonly ok: false; readonly reason: "invalid-program" };
export type RunSummaryResult =
  | { readonly ok: true; readonly run: SummaryRun }
  | { readonly ok: false; readonly reason: "invalid-binding" };

/**
 * The links of one summarize run, fresh on every call, indexed by result position.
 * `requests[j]` is the position in K of the request behind result row j. `groups[j]` lists, in
 * ascending order, the positions in A of every row whose key equals that request, empty when none
 * does. One group serves every reducer of its row. `reducers` holds the names in declaration order.
 */
export interface SummaryLinks {
  readonly kind: "summarize";
  readonly reducers: string[];
  readonly requests: number[];
  readonly groups: number[][];
}

/** The retained element links of the collect fields of one summarize run (docs/alg2/3-15-collect.md,
 * "Work and local limits"). */
export interface ElementStorage {
  /** Producer positions in A: one per participating row per collect reducer, c × s for c collect
   * reducers and s rows in requested groups, however few elements survive. */
  readonly producers: number;
  /** Element boundaries: one per distinct element plus one per collect field of a nonempty request. */
  readonly boundaries: number;
  /** Entries of the index into each field: one per request per collect reducer, m × c. */
  readonly fields: number;
}

/** The retained requests and grouping index of one summarize run. */
export interface SummaryStorage {
  /** Requested keys: one per row of K and per result row. */
  readonly requests: number;
  /** Requests whose group is nonempty. */
  readonly references: number;
  /** Distinct keys among the rows of A, requested or not. */
  readonly groups: number;
  /** A positions stored across every group, requested or not: one per row of A. */
  readonly positions: number;
}

/** The retained order links and order work of the list and first fields of one summarize run
 * (docs/alg2/3-50-ordered-choices.md, "Work and stops"). */
export interface OrderStorage {
  /** Descriptors: one per request per list or first reducer, m × o. */
  readonly descriptors: number;
  /** Ordered A positions retained: one per participating row per list or first field with a written
   * nonempty order. An empty order retains none, since the group already has its order. */
  readonly positions: number;
  /** Group rows visited to evaluate a list value or written order terms, once per row and field. */
  readonly rowVisits: number;
  /** Comparisons of decorated rows across all ordered fields of the run: at most g⌈log₂ g⌉ for each
   * nonempty written order over a group of g rows, none for an empty order or a singleton. */
  readonly comparisons: number;
}

/** A fresh copy of the inferred result type: Set of key T, a Number per count, an Option(Number)
 * per sum or mean, a Set(U) per collect and a List(U) per list of a U, and an Option(R) per first
 * over rows of R, fields in name order. */
export function summaryType(summary: CheckedSummary): ValueType {
  return showType(openSummary(summary).result);
}

/**
 * Checks `["summarize", [K], [A], E, reducers]` (docs/alg2/3-11-count.md, "Check one summary").
 * Every declaration is checked first, under the shared allowance of expanded type nodes. Then the
 * tag and exact arity, K and A in order, each a relation parameter, then K's row: a named record
 * of exactly one field, key, compared by charged Text comparison. E is checked once with A's
 * declared row, under the allowances of checkOperation, and its type is compared with T under the
 * same structural visits. For r reducers the result type costs at least K's type plus r nodes,
 * checked against MAX_NODES before any entry is read or any array of that length exists. Each
 * entry is `[name, ["count"]]`, `[name, ["sum", V]]`, `[name, ["mean", V]]` or
 * `[name, ["collect", V]]`, name any Text, empty included, read in declaration order: its shape,
 * name, tag and arity first, then for sum or mean one more type node for the Option, checked
 * against MAX_NODES, and only then V, checked with A's row current under the same compiler, so the
 * occurrences, supplied type nodes and structural visits of E and every V share one allowance each
 * (docs/alg2/3-14-means.md, "Extend the checked summary"). A sum or mean V must have type Number:
 * its tag alone decides, with no structural visit. A collect V may have any type U; its node
 * reserved with the others is the Set, and once V is checked the full type of U is added, per
 * appearance, and the result type checked against MAX_NODES and MAX_TYPE_LEVELS, including the
 * outer Set and record, before the next entry is read (docs/alg2/3-15-collect.md, "Check one
 * summary"). `[name, ["list", V, order]]` and `[name, ["first", order]]` reserve the List or Option
 * the same way: list checks V after its arity, then the full type of U, or for first of A's row R,
 * is added per appearance and both limits checked before the order, an array of [E, "asc" or
 * "desc"] pairs, is read (docs/alg2/3-50-ordered-choices.md). The names are then sorted with a stable merge sort of charged Text comparisons, at
 * most r⌈log2 r⌉, a repeat is found among r − 1 neighbours and "key" by binary search, so
 * O(r log(r + 1)) comparisons, never a hash of caller Text. A fault gives invalid-program with no
 * plan. Another instruction tag or an earlier-instruction operand throws Unimplemented, at the
 * first one read. No expression form is deferred (docs/alg2/3-58-bytes.md). Local limits throw ExecutionLimit.
 * Host errors propagate.
 */
export function checkSummary(
  item: unknown,
  parameters: readonly ParameterDeclaration[],
  meter: ExpressionWork = new ExpressionWork(),
): CheckSummaryResult {
  if (!(meter instanceof ExpressionWork)) throw new TypeError("the meter must be an ExpressionWork");
  return checkSummaryIn(item, parameters, meter, undefined);
}

/**
 * checkSummary for one summarize instruction of a program (docs/alg2/3-44-threshold.md, "Check the
 * whole program"). As for checkProgramOperation, the caller has replaced K and A by declared
 * relations of its own, the program's resolvers and whole namespace apply, and a binder must avoid
 * every local name. All six reducers run here: count, collect (docs/alg2/3-47-two-tools.md), list
 * and first (docs/alg2/3-50-ordered-choices.md), sum and mean (docs/alg2/3-51-program-means.md).
 * Each V and order term is checked with A's row current in program context, under the same literal
 * and type resolvers and namespace, in declaration order. A sum or mean checks its tag and arity,
 * then room for the Option node, then V, which must have type Number exactly.
 */
export function checkProgramSummary(
  item: unknown,
  parameters: readonly ProgramDeclaration[],
  context: ProgramContext,
  meter: ExpressionWork,
): CheckSummaryResult {
  if (!(meter instanceof ExpressionWork)) throw new TypeError("the meter must be an ExpressionWork");
  return checkSummaryIn(item, parameters, meter, openContext(context));
}

/** A checked summary's result type as a shared program type: the result Set needs its payload node even when empty. */
export function summaryProgramType(summary: CheckedSummary): ProgramType {
  return ProgramType.ofSummary(summary);
}

/** The distinct value parameter names a checked summary reads, in Text order: E's, each term's and
 * each order term's, even one in a later term that may never break a tie. */
export function summaryParameters(summary: CheckedSummary, meter: ExpressionWork): string[] {
  const summ = openSummary(summary);
  const seen = new Uint8Array(summ.decls.names.length);
  const stack: Node[] = [summ.root];
  for (const t of summ.terms) if (t !== undefined) stack.push(t);
  for (const o of summ.orders) if (o !== undefined) for (const t of o) stack.push(t.node);
  while (stack.length > 0) {
    const n = stack.pop()!;
    ExpressionWork.lookup(meter);
    if (n.op === X_PARAM) seen[n.at] = 1;
    for (const k of n.kids) stack.push(k);
  }
  const out: string[] = [];
  for (let i = 0; i < seen.length; i += 1) if (seen[i] === 1) out.push(summ.decls.names[i]!);
  return out;
}

function checkSummaryIn(
  item: unknown,
  parameters: readonly (ParameterDeclaration | ProgramDeclaration)[],
  meter: ExpressionWork,
  context: ProgramState | undefined,
): CheckSummaryResult {
  const b = new Build(ExpressionWork.valueMeter(meter));
  try {
    const decls = declarations(b, meter, parameters, context !== undefined);
    ExpressionWork.declarationNodes(meter, MAX_NODES - b.remaining);
    if (!Array.isArray(item)) throw new Invalid();
    const length: number = item.length;
    if (!Number.isSafeInteger(length) || length < 1) throw new Invalid();
    const tag: unknown = item[0];
    if (tag !== "summarize") {
      if (typeof tag === "string" && INSTRUCTIONS.includes(tag)) {
        throw new Unimplemented(`checkSummary does not take ${tag}`);
      }
      throw new Invalid();
    }
    if (length !== 5) throw new Invalid();
    const domainAt = relationOperand(b, meter, decls, item[1]);
    const inputAt = relationOperand(b, meter, decls, item[2]);
    // K: named records with exactly the field key. A tuple, a missing or an extra field is invalid.
    const domainRow = (decls.types[domainAt] as { of: Ty }).of;
    if (domainRow.k !== RECORD) throw new Invalid();
    const kr = domainRow as Extract<Ty, { k: typeof RECORD }>;
    if (kr.names.length !== 1) throw new Invalid();
    ExpressionWork.lookup(meter);
    if (compareText(b.m, kr.names[0]!, "key") !== 0) throw new Invalid();
    const key = kr.types[0]!;
    const c = new Compile(b, meter, (decls.types[inputAt] as { of: Ty }).of, decls);
    c.context = context;
    const root = compile(c, item[3], 1);
    if (!typeEqual(b.m, root.ty, key, c.visits)) throw new Invalid();
    const { names: reducers, tags, terms, orders, numeric, collects, ordinals, ordered, orderOrdinals } =
      reducerEntries(c, typeNodes(decls.types[domainAt]!), item[4]);
    const inputRow = (decls.types[inputAt] as { of: Ty }).of;
    const { names, keyAt, slots } = resultNames(c, reducers);
    const types: Ty[] = new Array(names.length);
    types[keyAt] = key;
    for (let i = 0; i < tags.length; i += 1) {
      const tag = tags[i];
      types[slots[i]!] = tag === "count"
        ? NUMBER
        : tag === "collect"
          ? Object.freeze({ k: SET, of: terms[i]!.ty })
          : tag === "list"
            ? Object.freeze({ k: LIST, of: terms[i]!.ty })
            : tag === "first"
              ? optionOf(inputRow)
              : OPTION_NUMBER;
    }
    const result: Ty = Object.freeze({
      k: SET,
      of: Object.freeze({ k: RECORD, names: Object.freeze(names), types: Object.freeze(types) }),
    });
    if (typeLevels(result) > MAX_TYPE_LEVELS) throw new ExecutionLimit(`a result type exceeds ${MAX_TYPE_LEVELS} levels`);
    if (typeNodes(result) > MAX_NODES) throw new ExecutionLimit(`a result type exceeds ${MAX_NODES} expanded nodes`);
    return {
      ok: true,
      summary: makeSummary(Object.freeze({
        decls, domainAt, inputAt, key, root, reducers, tags, terms, orders, ordered, orderOrdinals, slots, numeric, collects, ordinals,
        keyAt, result,
      })),
    };
  } catch (error) {
    if (error instanceof Invalid) return { ok: false, reason: "invalid-program" };
    throw error;
  }
}

/** The type of a sum or mean field. */
const OPTION_NUMBER: Ty = optionOf(NUMBER);

/**
 * Read the reducer sequence: its length first, against the room left in the result type, then
 * each entry once in declaration order (docs/alg2/3-14-means.md, "Execution and local cost", and
 * docs/alg2/3-15-collect.md, "Check one summary"). The result type costs K's type plus r + q
 * nodes, one per reducer and one more for the Option of each sum or mean, plus the full type of
 * each collect's V. Room for r is checked before any entry is read. Each entry's shape, name, tag
 * and arity come first; for sum or mean the Option node is then added and checked against
 * MAX_NODES before V is read. For collect, V is checked after its arity, then its type is added
 * and the result type checked against MAX_NODES and MAX_TYPE_LEVELS before the next entry. The
 * result's levels are the outer Set and record, the field's Set and U's own levels; the key and
 * the Option(Number) fields always fit, since K's type holds the key at the same depth. V gets a
 * fresh local scope: no binder of E or of an earlier V is active. Returns the names, tags and
 * checked terms in declaration order, the counts q and c, and each reducer's collect ordinal.
 *
 * list and first (docs/alg2/3-50-ordered-choices.md, "Two ordered reducers"): after shape, name,
 * tag and exact arity, list checks V; then the full type of U (list) or of A's row R (first) is
 * added per appearance, the wrapper node being the List or Option already reserved, and the result
 * type is checked against MAX_NODES and MAX_TYPE_LEVELS, including the outer Set and record, before
 * the order is read. The order is then read by orderTerms. Each order term, like V, gets its own
 * fresh local scope.
 */
function reducerEntries(
  c: Compile,
  domainNodes: number,
  input: unknown,
): {
  names: readonly string[];
  tags: readonly ReducerTag[];
  terms: readonly (Node | undefined)[];
  orders: readonly (readonly OrderTerm[] | undefined)[];
  numeric: number;
  collects: number;
  ordinals: readonly number[];
  ordered: number;
  orderOrdinals: readonly number[];
} {
  if (!Array.isArray(input)) throw new Invalid();
  const count: number = input.length;
  if (!Number.isSafeInteger(count) || count < 0) throw new Invalid();
  // The result type is K's type with at least one node per reducer.
  let nodes = domainNodes + count;
  if (nodes > MAX_NODES) throw new ExecutionLimit(`a result type exceeds ${MAX_NODES} expanded nodes`);
  const names: string[] = new Array(count);
  const tags: ReducerTag[] = new Array(count);
  const terms: (Node | undefined)[] = new Array(count);
  const orders: (readonly OrderTerm[] | undefined)[] = new Array(count);
  const ordinals: number[] = new Array(count);
  const orderOrdinals: number[] = new Array(count);
  let numeric = 0;
  let collects = 0;
  let ordered = 0;
  for (let i = 0; i < count; i += 1) {
    const entry: unknown = input[i];
    if (!Array.isArray(entry) || entry.length !== 2) throw new Invalid();
    const name = c.b.text(entry[0]);
    const reducer: unknown = entry[1];
    if (!Array.isArray(reducer)) throw new Invalid();
    const length: number = reducer.length;
    if (!Number.isSafeInteger(length) || length < 1) throw new Invalid();
    const tag: unknown = reducer[0];
    ordinals[i] = -1;
    orderOrdinals[i] = -1;
    orders[i] = undefined;
    // A program runs all six reducers (docs/alg2/3-44-threshold.md, 3-47-two-tools.md,
    // 3-50-ordered-choices.md and 3-51-program-means.md) under the same checks as a standalone summary.
    if (tag === "count") {
      if (length !== 1) throw new Invalid();
      terms[i] = undefined;
    } else if (tag === "collect") {
      if (length !== 2) throw new Invalid();
      // The Set node is already reserved. Then the full type of V, per appearance.
      const term = compile(c, reducer[1], 1);
      nodes += typeNodes(term.ty);
      if (nodes > MAX_NODES) throw new ExecutionLimit(`a result type exceeds ${MAX_NODES} expanded nodes`);
      // The outer Set, the record and this field's Set above U.
      if (3 + typeLevels(term.ty) > MAX_TYPE_LEVELS) {
        throw new ExecutionLimit(`a result type exceeds ${MAX_TYPE_LEVELS} levels`);
      }
      terms[i] = term;
      ordinals[i] = collects;
      collects += 1;
    } else if (tag === "sum" || tag === "mean") {
      if (length !== 2) throw new Invalid();
      // The Option around the Number, before V is read.
      nodes += 1;
      if (nodes > MAX_NODES) throw new ExecutionLimit(`a result type exceeds ${MAX_NODES} expanded nodes`);
      const term = compile(c, reducer[1], 1);
      if (term.ty.k !== NUMBER.k) throw new Invalid();
      terms[i] = term;
      numeric += 1;
    } else if (tag === "list" || tag === "first") {
      if (length !== (tag === "list" ? 3 : 2)) throw new Invalid();
      // list: V first. The List or Option node is already reserved; then the full type of U or R,
      // per appearance, and both limits before the order is read.
      const term = tag === "list" ? compile(c, reducer[1], 1) : undefined;
      const of = term === undefined ? c.row! : term.ty;
      nodes += typeNodes(of);
      if (nodes > MAX_NODES) throw new ExecutionLimit(`a result type exceeds ${MAX_NODES} expanded nodes`);
      // The outer Set, the record and this field's List or Option above U or R.
      if (3 + typeLevels(of) > MAX_TYPE_LEVELS) {
        throw new ExecutionLimit(`a result type exceeds ${MAX_TYPE_LEVELS} levels`);
      }
      orders[i] = orderTerms(c, reducer[tag === "list" ? 2 : 1]);
      terms[i] = term;
      orderOrdinals[i] = ordered;
      ordered += 1;
    } else {
      throw new Invalid();
    }
    names[i] = name;
    tags[i] = tag;
  }
  return {
    names: Object.freeze(names),
    tags: Object.freeze(tags),
    terms: Object.freeze(terms),
    orders: Object.freeze(orders),
    numeric,
    collects,
    ordinals: Object.freeze(ordinals),
    ordered,
    orderOrdinals: Object.freeze(orderOrdinals),
  };
}

/**
 * One written order (11 §3, docs/alg2/3-50-ordered-choices.md, "Two ordered reducers", step 3): an
 * array of zero or more [E, direction] pairs. Room for one occurrence per pair is checked against the
 * remaining occurrences before anything is allocated by the length or any entry is read. Each pair
 * then in order: its shape, exactly two items; E, checked with A's row current in a fresh local
 * scope under the shared allowances; then the direction, exactly the Text "asc" or "desc". E may have
 * any supported type. No implicit term is added: chapter 07's whole-row comparison happens only
 * during evaluation.
 */
function orderTerms(c: Compile, input: unknown): readonly OrderTerm[] {
  if (!Array.isArray(input)) throw new Invalid();
  const count: number = input.length;
  c.requireOccurrences(count);
  const out: OrderTerm[] = [];
  for (let j = 0; j < count; j += 1) {
    const pair: unknown = input[j];
    if (!Array.isArray(pair) || pair.length !== 2) throw new Invalid();
    const node = compile(c, pair[0], 1);
    const direction: unknown = pair[1];
    if (direction !== "asc" && direction !== "desc") throw new Invalid();
    out.push(Object.freeze({ node, desc: direction === "desc" }));
  }
  return Object.freeze(out);
}

/** The result field names in name order, "key" included, the position of "key" among them and the
 * payload position of each reducer in declaration order. A repeated name or a reducer called "key"
 * is invalid. */
function resultNames(c: Compile, reducers: readonly string[]): { names: string[]; keyAt: number; slots: readonly number[] } {
  const compare = (x: string, y: string): number => {
    ExpressionWork.lookup(c.xm);
    return compareText(c.b.m, x, y);
  };
  const order = mergeSort(reducers.map((_, i) => i), (i, j) => compare(reducers[i]!, reducers[j]!));
  for (let s = 1; s < order.length; s += 1) {
    if (compare(reducers[order[s - 1]!]!, reducers[order[s]!]!) === 0) throw new Invalid();
  }
  // The insertion point of "key", by binary search.
  let lo = 0;
  let hi = order.length;
  while (lo < hi) {
    const mid = lo + ((hi - lo) >> 1);
    const k = compare("key", reducers[order[mid]!]!);
    if (k === 0) throw new Invalid();
    if (k < 0) hi = mid;
    else lo = mid + 1;
  }
  const names: string[] = new Array(order.length + 1);
  const slots: number[] = new Array(order.length);
  for (let s = 0; s < order.length; s += 1) {
    const at = s < lo ? s : s + 1;
    names[at] = reducers[order[s]!]!;
    slots[order[s]!] = at;
  }
  names[lo] = "key";
  return { names, keyAt: lo, slots: Object.freeze(slots) };
}

const summaryRun = Symbol("summary run");
interface SummRan {
  readonly summ: Summ;
  readonly summary: CheckedSummary;
  /** The caller's immutable Values in name order. */
  readonly bound: readonly Value[];
  /** The rows of K and of A, in their own order. */
  readonly domain: readonly P[];
  readonly input: readonly P[];
  readonly result: Value;
  readonly output: readonly P[];
  readonly resultNodes: number;
  /** The grouping key of each A position. */
  readonly inputKeys: readonly P[];
  /** Every A position, ordered by key, then by position. Group g is the slice from starts[g] to
   * starts[g + 1]. */
  readonly sorted: readonly number[];
  readonly starts: readonly number[];
  /** The group each K position requested, or -1 for an empty group. */
  readonly requested: readonly number[];
  /** Input positions that belong to a requested group, indexed by A position. */
  readonly membership: Uint8Array;
  readonly membershipVisits: number;
  /** The K position behind each result position. */
  readonly requests: readonly number[];
  /** The element links of each collect field, at K position i and collect ordinal o in entry
   * i × c + o. Undefined for an empty group, whose Set has no elements. */
  readonly fields: readonly (ElementLinks | undefined)[];
  /** The order descriptor of each list or first field, at K position i and order ordinal o in entry
   * i × o_count + o. Undefined for an empty group. */
  readonly orderings: readonly (OrderLinks | undefined)[];
  readonly rowVisits: number;
  /** Comparisons of decorated rows across every ordered field of the run. */
  readonly comparisons: number;
  /** Group rows visited by the sum and mean fields after grouping (docs/alg2/3-51-program-means.md). */
  readonly numericVisits: number;
}
let makeSummaryRun: (ran: SummRan) => SummaryRun;
export let openSummaryRun: (value: unknown) => SummRan;

/** The order of one list or first field of a nonempty group: the group's A positions in written
 * order, ties broken by whole row. Null for an empty written order, whose order is the group's own. */
interface OrderLinks {
  readonly positions: readonly number[] | null;
}

/** The producers of one collect field: the group's A positions ordered by the element each
 * produced, then by position. Element e occupies producers[starts[e]..starts[e + 1]). */
interface ElementLinks {
  readonly producers: readonly number[];
  readonly starts: readonly number[];
}

/** One successful summarize run: the checked item, its bound arguments, K, A, its result and, for
 * each result row, its request in K and its complete group in A. */
export class SummaryRun {
  readonly #ran: SummRan;
  private constructor(token: typeof summaryRun, ran: SummRan) {
    if (token !== summaryRun) throw new TypeError("use runSummary to construct a SummaryRun");
    this.#ran = ran;
    Object.freeze(this);
  }
  static {
    makeSummaryRun = (ran) => new SummaryRun(summaryRun, ran);
    // A brand check reads no caller-defined property, and a Proxy never carries the brand.
    openSummaryRun = (value) => {
      if (typeof value !== "object" || value === null || !(#ran in value)) {
        throw new TypeError("expected a SummaryRun from runSummary");
      }
      return (value as SummaryRun).#ran;
    };
  }
  get operation(): CheckedSummary { return this.#ran.summary; }
  get kind(): "summarize" { return "summarize"; }
  /** The checked result Set, usable unchanged as a relation argument of another run. */
  get result(): Value { return this.#ran.result; }
  /** The bound domain K. */
  get domain(): Value { return this.#ran.bound[this.#ran.summ.domainAt]!; }
  /** The bound grouped relation A. On a self summary it is K. */
  get input(): Value { return this.#ran.bound[this.#ran.summ.inputAt]!; }
  get domainSize(): number { return this.#ran.domain.length; }
  get inputSize(): number { return this.#ran.input.length; }
  get resultSize(): number { return this.#ran.output.length; }
  /** Expanded type and payload nodes of the result Set, each count field per appearance and each
   * Some with its Number. */
  get resultNodes(): number { return this.#ran.resultNodes; }
  /** Every bound argument in name order, in a fresh array. */
  bindings(): [string, Value][] {
    const { summ, bound } = this.#ran;
    return presentBindings(summ.decls.names, bound);
  }
  /** The reducer names in declaration order, in a fresh array. */
  reducers(): string[] { return [...this.#ran.summ.reducers]; }
  /** The reducer tags in declaration order, in a fresh array: one per name of reducers(). */
  reducerTags(): ReducerTag[] { return [...this.#ran.summ.tags]; }
  /** The result row at a zero-based position of the result. */
  resultRow(position: number): Value {
    const { summ, output } = this.#ran;
    return construct((summ.result as { of: Ty }).of, at(output, position));
  }
  /** The row of K at a zero-based position of K. */
  domainRow(position: number): Value {
    const { summ, domain } = this.#ran;
    return construct((summ.decls.types[summ.domainAt] as { of: Ty }).of, at(domain, position));
  }
  /** The row of A at a zero-based position of A. */
  inputRow(position: number): Value {
    const { summ, input } = this.#ran;
    return construct((summ.decls.types[summ.inputAt] as { of: Ty }).of, at(input, position));
  }
  /** The typed key of one result row: its request, the key field of K. */
  key(position: number): Value {
    const r = this.#ran;
    return construct(r.summ.key, (r.domain[at(r.requests, position)] as readonly P[])[0]!);
  }
  /** The typed key that E gave one row of A, requested or not. */
  inputKey(position: number): Value {
    const r = this.#ran;
    return construct(r.summ.key, at(r.inputKeys, position));
  }
  /** The position in K of the request behind one result row. Reads no other row's link. */
  request(position: number): number {
    return at(this.#ran.requests, position);
  }
  /** The positions in A of the group of one result row, ascending, in a fresh array. Empty when
   * no row of A has its key. Reads no other group. */
  group(position: number): number[] {
    const r = this.#ran;
    return groupOf(r, r.requested[at(r.requests, position)]!);
  }
  links(): SummaryLinks {
    const r = this.#ran;
    return {
      kind: "summarize",
      reducers: [...r.summ.reducers],
      requests: [...r.requests],
      groups: r.requests.map((k) => groupOf(r, r.requested[k]!)),
    };
  }
  /**
   * The positions in A, ascending, of every row of one result row's group whose collect term
   * produced one element (docs/alg2/3-15-collect.md, "Run and follow each element"), in a fresh
   * array. The result position is checked first, then the reducer position in declaration order
   * and its tag, then the element position in Set order. A bad position throws RangeError and a
   * reducer other than collect TypeError. Reads no other group or field and runs no term.
   */
  producers(position: number, reducer: number, element: number): number[] {
    const r = this.#ran;
    if (!isPosition(position) || position >= r.requests.length) throw new RangeError("no result row at that position");
    const k = r.requests[position]!;
    if (!isPosition(reducer) || reducer >= r.summ.tags.length) throw new RangeError("no reducer at that position");
    if (r.summ.tags[reducer] !== "collect") throw new TypeError("not a collect reducer");
    const field = r.fields[k * r.summ.collects + r.summ.ordinals[reducer]!];
    if (field === undefined || !isPosition(element) || element >= field.starts.length - 1) {
      throw new RangeError("no element at that position");
    }
    return field.producers.slice(field.starts[element]!, field.starts[element + 1]!);
  }
  /**
   * The positions in A of one result row's group in the order of one list or first field
   * (docs/alg2/3-50-ordered-choices.md, "Run and explain each choice"), in a fresh array: the written
   * order, every remaining tie broken by the entire A row ascending. Position i of a list came from
   * the i-th of them; the first is the winner of a first and the rest are the alternatives that lost.
   * Empty for an empty group. The result position is checked first, then the reducer position in
   * declaration order, then its tag. A bad position throws RangeError and a reducer other than list
   * or first TypeError. Costs the group's length; reads no other group or field and runs no term.
   */
  ordering(position: number, reducer: number): number[] {
    const r = this.#ran;
    const { k, links } = orderedField(r, position, reducer, "list", "first");
    if (links === undefined) return [];
    if (links.positions !== null) return links.positions.slice();
    return groupOf(r, r.requested[k]!);
  }
  /**
   * The position in A of the winning row of one first field, or null when the group is empty. The
   * result position is checked first, then the reducer position, then its tag: a bad position
   * throws RangeError and a reducer other than first TypeError. Constant work.
   */
  winner(position: number, reducer: number): number | null {
    const r = this.#ran;
    const { k, links } = orderedField(r, position, reducer, "first", "first");
    if (links === undefined) return null;
    if (links.positions !== null) return links.positions[0]!;
    return r.sorted[r.starts[r.requested[k]!]!]!;
  }
  /**
   * The single position in A whose V produced one position of a list field, by the result position,
   * the reducer position in declaration order and the list position. Checked in that order: a bad
   * position throws RangeError, a reducer other than list TypeError. Constant work: no group scan,
   * no other field and no term runs.
   */
  listProducer(position: number, reducer: number, index: number): number {
    const r = this.#ran;
    const { k, links } = orderedField(r, position, reducer, "list", "list");
    const g = r.requested[k]!;
    const length = links === undefined ? 0 : r.starts[g + 1]! - r.starts[g]!;
    if (!isPosition(index) || index >= length) throw new RangeError("no list position at that position");
    if (links!.positions !== null) return links!.positions[index]!;
    return r.sorted[r.starts[g]! + index]!;
  }
  /** Counts of the retained order links and the order work of the list and first fields. */
  orderStorage(): OrderStorage {
    const r = this.#ran;
    let positions = 0;
    for (const o of r.orderings) if (o !== undefined && o.positions !== null) positions += o.positions.length;
    return { descriptors: r.orderings.length, positions, rowVisits: r.rowVisits, comparisons: r.comparisons };
  }
  /**
   * The group rows visited by the sum and mean fields after grouping, every row the numeric loop
   * reads counted once per field (docs/alg2/3-51-program-means.md, "Local work and stops"). With s
   * participating rows and q numeric fields this is exactly s × q; an empty requested group and an
   * unrequested row add nothing. Constant work.
   */
  numericVisits(): number { return this.#ran.numericVisits; }
  /** Counts of the retained requests and grouping index. */
  storage(): SummaryStorage {
    const r = this.#ran;
    let references = 0;
    for (const g of r.requested) if (g >= 0) references += 1;
    return { requests: r.requested.length, references, groups: r.starts.length - 1, positions: r.sorted.length };
  }
  /** Marks retained for value and order inspection and positions visited to set them. */
  inspectionStorage(): { readonly marks: number; readonly visits: number } {
    return { marks: this.#ran.membership.length, visits: this.#ran.membershipVisits };
  }
  /** Counts of the retained element links of the collect fields. */
  elementStorage(): ElementStorage {
    const r = this.#ran;
    let producers = 0;
    let boundaries = 0;
    for (const f of r.fields) {
      if (f === undefined) continue;
      producers += f.producers.length;
      boundaries += f.starts.length;
    }
    return { producers, boundaries, fields: r.fields.length };
  }
}

/** One list or first field of a result row, after the position, reducer and tag checks in that order. */
function orderedField(r: SummRan, position: number, reducer: number, a: ReducerTag, b: ReducerTag): { k: number; links: OrderLinks | undefined } {
  if (!isPosition(position) || position >= r.requests.length) throw new RangeError("no result row at that position");
  const k = r.requests[position]!;
  if (!isPosition(reducer) || reducer >= r.summ.tags.length) throw new RangeError("no reducer at that position");
  const tag = r.summ.tags[reducer];
  if (tag !== a && tag !== b) throw new TypeError(a === b ? `not a ${a} reducer` : `not a ${a} or ${b} reducer`);
  return { k, links: r.orderings[k * r.summ.ordered + r.summ.orderOrdinals[reducer]!] };
}

function groupOf(r: SummRan, g: number): number[] {
  return g < 0 ? [] : r.sorted.slice(r.starts[g]!, r.starts[g + 1]!);
}

/**
 * Runs a checked summary. See docs/alg2/3-11-count.md, 3-14-means.md and 3-15-collect.md.
 *
 * Check every binding once, including unused arguments. A fault gives invalid-binding.
 * Before grouping, reserve the result type, K's payload and one payload node per field
 * added to each request. After grouping, add one Number per sum or mean of a nonempty
 * group. Charge distinct collected elements as each field admits them.
 *
 * Evaluate E on every row of A in input order, even with no requests or reducers. A stable
 * sort and scan group the n positions in at most n⌈log₂ n⌉ + n − 1 comparisons for n > 0.
 * One merge walk matches m requests to g groups in at most m + g comparisons.
 *
 * Visit requests in K order and reducers in declaration order. Count gives the exact group
 * size. Each other reducer evaluates its own term once per group row in ascending A position.
 * Seed sums with the first term and add each later term immediately. Divide means by the
 * group size even for a singleton. Empty groups give None for both and an empty Set for
 * collect. With no reducers the rows are K's own rows.
 *
 * When key is the first field, K already gives the result order. Otherwise sort whole rows
 * in at most m⌈log₂ m⌉ comparisons, carrying their request positions along. All stages
 * share fresh step, component and arithmetic allowances. A stop keeps earlier charges
 * on the meter and throws ExecutionLimit without returning rows or links.
 */
export function runSummary(
  summary: CheckedSummary,
  bindings: readonly Binding[],
  meter: ExpressionWork = new ExpressionWork(),
): RunSummaryResult {
  return runProgramSummary(summary, bindings, meter, undefined);
}

/**
 * runSummary in a program: every evaluated expression counts against the run's occurrences and the
 * result against the run's shared result nodes of expand, join, attach and summarize, checked at the same
 * points as the operation's own 65,536 nodes. The allowance is charged only on completion.
 *
 * Sum and mean (docs/alg2/3-51-program-means.md, "Local work and stops") run the same evaluator on
 * supplied rows, in an authorized run and in the calculation of a Basis. Each summary takes one
 * fresh arithmetic allowance of 1,048,576 units, shared by E, every V, the implicit additions and
 * the mean divisions, and charged at the actual reduced widths; additions and divisions spend units
 * only, never executed occurrences. Before grouping the minimum payload is checked, after grouping
 * one Number per nonempty requested group per numeric field, before any reducer runs. With s
 * participating rows, h nonempty requested groups and q numeric fields the fields evaluate s × q
 * terms, perform (s − h) × q additions and h divisions per mean field, and visit exactly s × q group
 * rows (numericVisits): an empty or unrequested group visits none, and no work is proportional to
 * all groups times all rows. Outside the meters: one running accumulator per current field, one
 * frozen Some per nonempty numeric field (its size cached), the visit counter, and the integers of
 * each intermediate sum, whose octets the arithmetic charges bound. A stop keeps every charge made.
 */
export function runProgramSummary(
  summary: CheckedSummary,
  bindings: readonly Binding[],
  meter: ExpressionWork,
  program: ProgramOccurrences | undefined,
  sparse = false,
): RunSummaryResult {
  const summ = openSummary(summary);
  if (!(meter instanceof ExpressionWork)) throw new TypeError("the meter must be an ExpressionWork");
  const vm = ExpressionWork.valueMeter(meter);
  const refused = { ok: false, reason: "invalid-binding" } as const;
  const supplied = readBindings(bindings, summ.decls);
  if (supplied === undefined) return refused;
  const bound: Value[] = new Array(summ.decls.names.length);
  const reads: Node[] | undefined = sparse ? [summ.root] : undefined;
  if (reads !== undefined) {
    for (const t of summ.terms) if (t !== undefined) reads.push(t);
    for (const o of summ.orders) if (o !== undefined) for (const t of o) reads.push(t.node);
  }
  const params = placeBindings(vm, meter, summ.decls, supplied, bound, reads);
  if (params === undefined) return refused;
  const domainTy = summ.decls.types[summ.domainAt]!;
  const domain = params[summ.domainAt] as readonly P[];
  const input = params[summ.inputAt] as readonly P[];
  const r = summ.reducers.length;
  const q = summ.numeric;
  const m = domain.length;
  // The full result type, K's stored payload and r payload nodes per row. Before E runs.
  const ceiling = nodeCeiling(program);
  let total = typeNodes(summ.result) + payloadNodes(domainTy, domain) + m * r;
  sizeLimit(total, ceiling, program);
  const budget = freshBudget(program, ceiling);
  const keyTy = summ.key;
  const inputKeys: P[] = [];
  for (let i = 0; i < input.length; i += 1) inputKeys.push(evaluate(rowEnv(params, input[i]!, meter, budget), summ.root));
  const { sorted, starts, groupKeys } = groupPositions(vm, keyTy, inputKeys, budget);
  // K's rows are distinct records of one field, so their keys ascend strictly. Walk both orders.
  const requested: number[] = new Array(m);
  let nonempty = 0;
  let g = 0;
  for (let i = 0; i < m; i += 1) {
    const k = (domain[i] as readonly P[])[0]!;
    requested[i] = -1;
    while (g < groupKeys.length) {
      const order = element(vm, keyTy, groupKeys[g]!, k, budget);
      if (order > 0) break;
      if (order === 0) {
        requested[i] = g;
        nonempty += 1;
        g += 1;
        break;
      }
      g += 1;
    }
  }
  // Every sum and mean of a nonempty request is a Some holding one Number. Before any V runs.
  total += nonempty * q;
  sizeLimit(total, ceiling, program);
  // The index into each collect field, after the minimum size has bounded m × r.
  const c = summ.collects;
  const fields: (ElementLinks | undefined)[] = new Array(m * c).fill(undefined);
  // One order descriptor per request per list or first field, also bounded by m × r.
  const o = summ.ordered;
  const orderings: (OrderLinks | undefined)[] = new Array(m * o).fill(undefined);
  const inputRow = (summ.decls.types[summ.inputAt] as { of: Ty }).of;
  const work = { rowVisits: 0, comparisons: 0, numericVisits: 0 };
  // A count has no expression to inspect. Other reducers share one index across all fields.
  const membership = new Uint8Array(c + o + q === 0 ? 0 : input.length);
  let membershipVisits = 0;
  // One row per request, requests in K order and reducers in declaration order. No reducers: the
  // K row itself.
  const rows: P[] = new Array(m);
  for (let i = 0; i < m; i += 1) {
    if (r === 0) {
      rows[i] = domain[i]!;
      continue;
    }
    const k = (domain[i] as readonly P[])[0]!;
    const h = requested[i]!;
    const from = h < 0 ? 0 : starts[h]!;
    const to = h < 0 ? 0 : starts[h + 1]!;
    // K has distinct keys, so these ranges are disjoint. Mark the original A positions.
    if (membership.length !== 0) {
      for (let j = from; j < to; j += 1) {
        membership[sorted[j]!] = 1;
        membershipVisits += 1;
      }
    }
    const size = BigInt(to - from);
    const count: Num = Object.freeze({ n: size, d: 1n, wn: width(size), wd: 1 });
    const row: P[] = new Array(r + 1);
    row[summ.keyAt] = k;
    let nodes = 1 + payloadNodes(keyTy, k);
    for (let d = 0; d < r; d += 1) {
      const term = summ.terms[d];
      const tag = summ.tags[d];
      if (tag === "list" || tag === "first") {
        if (h < 0) {
          // A miss: an empty List or None, its one node already in the minimum.
          row[summ.slots[d]!] = tag === "list" ? EMPTY_LIST : NONE;
          nodes += 1;
          continue;
        }
        const chosen = choose(vm, params, input, inputRow, sorted, from, to, term, summ.orders[d]!, meter, budget, total, ceiling, program, work);
        total = chosen.total;
        row[summ.slots[d]!] = chosen.payload;
        nodes += chosen.size;
        orderings[i * o + summ.orderOrdinals[d]!] = chosen.links;
        continue;
      }
      if (term === undefined) {
        row[summ.slots[d]!] = count;
        nodes += 1;
        continue;
      }
      if (summ.tags[d] === "collect") {
        if (h < 0) {
          row[summ.slots[d]!] = EMPTY_SET;
          nodes += 1;
          continue;
        }
        // The minimum size already holds this field's Set node.
        const collected = collect(vm, params, input, sorted, from, to, term, meter, budget, total, ceiling, program);
        total = collected.total;
        row[summ.slots[d]!] = collected.set;
        nodes += collected.size;
        fields[i * c + summ.ordinals[d]!] = collected.links;
        continue;
      }
      if (h < 0) {
        row[summ.slots[d]!] = NONE;
        nodes += 1;
        continue;
      }
      // The first term is the running sum; each later term is added at once. Every group row is
      // visited once per numeric field, in ascending A position.
      work.numericVisits += 1;
      const env = rowEnv(params, input[sorted[from]!]!, meter, budget);
      let acc = evaluate(env, term) as Num;
      for (let s = from + 1; s < to; s += 1) {
        work.numericVisits += 1;
        const next = evaluate(rowEnv(params, input[sorted[s]!]!, meter, budget), term) as Num;
        acc = sum(env, acc, next, false);
      }
      if (summ.tags[d] === "mean") acc = quotient(env, acc, count)!;
      const some: Some = Object.freeze({ some: acc });
      payloadCounts.set(some, 2);
      row[summ.slots[d]!] = some;
      nodes += 2;
    }
    Object.freeze(row);
    payloadCounts.set(row, nodes);
    rows[i] = row;
  }
  const rowTy = (summ.result as { of: Ty }).of;
  const requests = summ.keyAt === 0
    ? rows.map((_, i) => i)
    : mergeSort(rows.map((_, i) => i), (i, j) => element(vm, rowTy, rows[i]!, rows[j]!, budget));
  const output: P[] = new Array(m);
  for (let j = 0; j < m; j += 1) {
    output[j] = rows[requests[j]!]!;
    ExpressionWork.summary(meter);
  }
  const { payload, result } = resultSet(summ.result, output, total);
  if (program !== undefined) program.nodes -= total;
  return {
    ok: true,
    run: makeSummaryRun(Object.freeze({
      summ,
      summary,
      bound: Object.freeze(bound),
      domain,
      input,
      result,
      output: payload,
      resultNodes: total,
      inputKeys: Object.freeze(inputKeys),
      sorted,
      starts,
      requested: Object.freeze(requested),
      membership,
      membershipVisits,
      requests: Object.freeze(requests),
      fields: Object.freeze(fields),
      orderings: Object.freeze(orderings),
      rowVisits: work.rowVisits, comparisons: work.comparisons, numericVisits: work.numericVisits,
    })),
  };
}
payloadCounts.set(EMPTY_SET, 1);
payloadCounts.set(EMPTY_LIST, 1);

/**
 * One list or first field of a nonempty group (docs/alg2/3-50-ordered-choices.md, "Run and explain
 * each choice" and "Work and stops"). The group's rows sorted[from] to sorted[to − 1] are visited in
 * ascending A position unless first has no terms. On each row a list evaluates V and charges its
 * full stored size before the order terms. Then every written order
 * term runs left to right, once per appearance, even on a singleton or where it never breaks a tie.
 * The keys are saved as they are evaluated, g × t for t terms, with no unchecked reservation.
 *
 * A nonempty order sorts the g decorated rows with at most g⌈log₂ g⌉ comparisons by merge sort,
 * comparing saved keys in written order by chapter 01, reversing only a descending term, and then
 * the entire A rows ascending. Every comparison charges its component visits. An empty order needs
 * no sort: ascending A position is whole-row order. A list keeps every value in its own position,
 * equal ones included. A first takes the least row whole and adds its full stored size after the
 * ordering. Sizes are cached on the payloads. Returns the payload, its size, the order links and the
 * new total.
 *
 * Costs outside the meters (docs/alg2/3-50-ordered-choices.md, "Work and stops"): per field the
 * saved values (g, list only) and keys (g × t), the offsets, merge scratch and ordered positions (g
 * each, only for a nonempty order), the list payload (g) and one frozen descriptor; the descriptor
 * index of the run is m × o. A nonempty order retains its g ordered positions; an empty order
 * retains none and reads the group's own slice. Inspection: winner and listProducer are constant
 * work, ordering costs the group's length; serialization charges the result's expanded bytes.
 */
function choose(
  vm: ValueWork,
  params: readonly P[],
  input: readonly P[],
  rowTy: Ty,
  sorted: readonly number[],
  from: number,
  to: number,
  value: Node | undefined,
  terms: readonly OrderTerm[],
  meter: ExpressionWork,
  budget: RunBudget,
  total: number,
  ceiling: number,
  program: ProgramOccurrences | undefined,
  work: { rowVisits: number; comparisons: number },
): { payload: P; size: number; links: OrderLinks; total: number } {
  const g = to - from;
  const t = terms.length;
  const values: P[] = [];
  const keys: P[] = [];
  let size = 1;
  // first([]) needs only the first position of the existing group. An unordered list still runs V.
  const visits = value === undefined && t === 0 ? 0 : g;
  for (let s = 0; s < visits; s += 1) {
    work.rowVisits += 1;
    const env = rowEnv(params, input[sorted[from + s]!]!, meter, budget);
    if (value !== undefined) {
      const v = evaluate(env, value);
      const n = payloadNodes(value.ty, v);
      total += n;
      sizeLimit(total, ceiling, program);
      size += n;
      values.push(v);
    }
    for (let j = 0; j < t; j += 1) keys.push(evaluate(env, terms[j]!.node));
  }
  let order: number[] | null = null;
  if (t > 0) {
    const ids: number[] = [];
    for (let s = 0; s < g; s += 1) ids.push(s);
    order = mergeSort(ids, (x, y) => {
      work.comparisons += 1;
      for (let j = 0; j < t; j += 1) {
        const term = terms[j]!;
        const k = element(vm, term.node.ty, keys[x * t + j]!, keys[y * t + j]!, budget);
        if (k !== 0) return term.desc ? -k : k;
      }
      return element(vm, rowTy, input[sorted[from + x]!]!, input[sorted[from + y]!]!, budget);
    });
  }
  const positions = order === null ? null : Object.freeze(order.map((s) => sorted[from + s]!));
  const links: OrderLinks = Object.freeze({ positions });
  if (value !== undefined) {
    const list = Object.freeze(order === null ? values : order.map((s) => values[s]!));
    payloadCounts.set(list, size);
    return { payload: list, size, links, total };
  }
  const winner = input[positions === null ? sorted[from]! : positions[0]!]!;
  const n = payloadNodes(rowTy, winner);
  total += n;
  sizeLimit(total, ceiling, program);
  size += n;
  const some: Some = Object.freeze({ some: winner });
  payloadCounts.set(some, size);
  return { payload: some, size, links, total };
}

/**
 * One collect field of a nonempty group (docs/alg2/3-15-collect.md, "Run and follow each
 * element"). V runs once per group row in ascending A position, sorted[from] to sorted[to − 1].
 * A stable merge sort orders those g values by chapter 01 in at most g⌈log2 g⌉ comparisons and at
 * most g − 1 more merge equal neighbours, so each element keeps its producers in ascending A
 * position. Each distinct element adds its stored expanded size to the running result total,
 * checked as it is admitted: an equal element adds nothing here, while the same element in another
 * field or request is charged there again. Scratch beyond the values is linear in g. Returns the
 * Set payload and its size, also cached, the element links and the new total.
 */
function collect(
  vm: ValueWork,
  params: readonly P[],
  input: readonly P[],
  sorted: readonly number[],
  from: number,
  to: number,
  term: Node,
  meter: ExpressionWork,
  budget: RunBudget,
  total: number,
  ceiling: number,
  program: ProgramOccurrences | undefined,
): { set: readonly P[]; size: number; links: ElementLinks; total: number } {
  const of = term.ty;
  const g = to - from;
  const values: P[] = new Array(g);
  for (let s = 0; s < g; s += 1) values[s] = evaluate(rowEnv(params, input[sorted[from + s]!]!, meter, budget), term);
  const order = mergeSort(values.map((_, s) => s), (x, y) => element(vm, of, values[x]!, values[y]!, budget));
  const elements: P[] = [];
  const producers: number[] = new Array(g);
  const starts: number[] = [];
  let size = 1;
  for (let t = 0; t < g; t += 1) {
    const v = values[order[t]!]!;
    producers[t] = sorted[from + order[t]!]!;
    if (elements.length > 0 && element(vm, of, elements[elements.length - 1]!, v, budget) === 0) continue;
    const n = payloadNodes(of, v);
    total += n;
    sizeLimit(total, ceiling, program);
    size += n;
    elements.push(v);
    starts.push(t);
  }
  starts.push(g);
  const set = Object.freeze(elements);
  payloadCounts.set(set, size);
  return { set, size, links: Object.freeze({ producers: Object.freeze(producers), starts: Object.freeze(starts) }), total };
}
