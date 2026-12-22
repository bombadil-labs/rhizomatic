// Summaries over requested groups: spec/alg2/07-relations.md §§1, 4 and 6.

import { width } from "../../assertion.ts";
import { Unimplemented } from "../../restricted.ts";
import {
  construct, LIST, NONE, type Num, type P, payloadNodes, RECORD, SET, sized, type Ty, typeLevels,
  typeNodes, type Value, type ValueType,
} from "./rep.ts";
import { ExpressionWork, type ValueWork } from "./work.ts";
import {
  freshBudget, grow, nodeCeiling, type ProgramOccurrences, type RunBudget, sizeLimit, typeFits,
  typeLevelsFit, typeNodesFit,
} from "./budget.ts";
import { compareText, element, typeEqual } from "./order.ts";
import { Invalid } from "./construct.ts";
import { at, isPosition, showType } from "./inspect.ts";
import { EMPTY_LIST, EMPTY_SET, NUMBER, optionOf } from "./types.ts";
import {
  type Binding, type CheckedSummary, makeSummary, type Node, openContext, openSummary,
  type OrderTerm, type ParameterDeclaration, type ProgramContext, type ProgramDeclaration,
  type ProgramState, ProgramType, type ReducerTag, type Summ,
} from "./plan.ts";
import {
  checkSyntax, Compile, compile, declared, instruction, operandPair, parametersRead,
  relationOperand,
} from "./expression.ts";
import {
  bindParameters, type Env, evaluate, presentBindings, quotient, rowEnv, sum,
} from "./evaluate.ts";
import { groupPositions, mergeSort, resultSet } from "./group.ts";
import { INSTRUCTIONS } from "./operation.ts";
import { evaluateRows } from "./operation-run.ts";

export type CheckSummaryResult =
  | { readonly ok: true; readonly summary: CheckedSummary }
  | { readonly ok: false; readonly reason: "invalid-program" };
export type RunSummaryResult =
  | { readonly ok: true; readonly run: SummaryRun }
  | { readonly ok: false; readonly reason: "invalid-binding" };

export interface SummaryLinks {
  readonly kind: "summarize";
  readonly reducers: string[];
  readonly requests: number[];
  readonly groups: number[][];
}

export interface ElementStorage {
  readonly producers: number;
  readonly boundaries: number;
  readonly fields: number;
}

export interface SummaryStorage {
  readonly requests: number;
  readonly references: number;
  readonly groups: number;
  readonly positions: number;
}

export interface OrderStorage {
  readonly descriptors: number;
  readonly positions: number;
  readonly rowVisits: number;
  readonly comparisons: number;
}

/** A fresh copy of the inferred result type: Set of key T, a Number per count, an Option(Number)
 * per sum or mean, a Set(U) per collect and a List(U) per list of a U, and an Option(R) per first
 * over rows of R, fields in name order. */
export function summaryType(summary: CheckedSummary): ValueType {
  return showType(openSummary(summary).result);
}

export function checkSummary(
  item: unknown,
  parameters: readonly ParameterDeclaration[],
  meter: ExpressionWork = new ExpressionWork(),
): CheckSummaryResult {
  if (!(meter instanceof ExpressionWork)) throw new TypeError("the meter must be an ExpressionWork");
  return checkSummaryIn(item, parameters, meter, undefined);
}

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
  return parametersRead(summ.decls, summaryNodes(summ), meter);
}

/** Every checked tree of a summary: E, each term, then each order term. */
function summaryNodes(summ: Summ): Node[] {
  const nodes = [summ.root];
  for (const t of summ.terms) if (t !== undefined) nodes.push(t);
  for (const o of summ.orders) if (o !== undefined) for (const t of o) nodes.push(t.node);
  return nodes;
}

function checkSummaryIn(
  syntax: unknown,
  parameters: readonly (ParameterDeclaration | ProgramDeclaration)[],
  meter: ExpressionWork,
  context: ProgramState | undefined,
): CheckSummaryResult {
  return checkSyntax<CheckSummaryResult>(meter, (b) => {
    const decls = declared(b, meter, parameters, context !== undefined);
    const { item, tag, length } = instruction(syntax);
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
    const c = new Compile(b, meter, (decls.types[inputAt] as { of: Ty }).of, decls, context);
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
    typeFits(result);
    return {
      ok: true,
      summary: makeSummary(Object.freeze({
        decls, domainAt, inputAt, key, root, reducers, tags, terms, orders, ordered, orderOrdinals, slots, numeric, collects, ordinals,
        keyAt, result,
      })),
    };
  });
}

/** The type of a sum or mean field. */
const OPTION_NUMBER: Ty = optionOf(NUMBER);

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
  typeNodesFit(nodes);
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
    const entry = operandPair(input[i]);
    const name = c.b.text(entry[0]);
    const { item: reducer, tag, length } = instruction(entry[1]);
    ordinals[i] = -1;
    orderOrdinals[i] = -1;
    orders[i] = undefined;
    if (tag === "count") {
      if (length !== 1) throw new Invalid();
      terms[i] = undefined;
    } else if (tag === "collect") {
      if (length !== 2) throw new Invalid();
      // The Set node is already reserved. Then the full type of V, per appearance.
      const term = compile(c, reducer[1], 1);
      nodes += typeNodes(term.ty);
      typeNodesFit(nodes);
      // The outer Set, the record and this field's Set above U.
      typeLevelsFit(3 + typeLevels(term.ty));
      terms[i] = term;
      ordinals[i] = collects;
      collects += 1;
    } else if (tag === "sum" || tag === "mean") {
      if (length !== 2) throw new Invalid();
      // The Option around the Number, before V is read.
      nodes += 1;
      typeNodesFit(nodes);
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
      typeNodesFit(nodes);
      // The outer Set, the record and this field's List or Option above U or R.
      typeLevelsFit(3 + typeLevels(of));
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

function orderTerms(c: Compile, input: unknown): readonly OrderTerm[] {
  return Object.freeze(c.items(input, (x) => {
    const pair = operandPair(x);
    const node = compile(c, pair[0], 1);
    const direction: unknown = pair[1];
    if (direction !== "asc" && direction !== "desc") throw new Invalid();
    return Object.freeze({ node, desc: direction === "desc" });
  }));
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
  /** Positions in A sorted by key then position; group g is starts[g]..starts[g + 1]. */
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
  ordering(position: number, reducer: number): number[] {
    const r = this.#ran;
    const { k, links } = orderedField(r, position, reducer, "list", "first");
    if (links === undefined) return [];
    if (links.positions !== null) return links.positions.slice();
    return groupOf(r, r.requested[k]!);
  }
  winner(position: number, reducer: number): number | null {
    const r = this.#ran;
    const { k, links } = orderedField(r, position, reducer, "first", "first");
    if (links === undefined) return null;
    if (links.positions !== null) return links.positions[0]!;
    return r.sorted[r.starts[r.requested[k]!]!]!;
  }
  listProducer(position: number, reducer: number, index: number): number {
    const r = this.#ran;
    const { k, links } = orderedField(r, position, reducer, "list", "list");
    const g = r.requested[k]!;
    const length = links === undefined ? 0 : r.starts[g + 1]! - r.starts[g]!;
    if (!isPosition(index) || index >= length) throw new RangeError("no list position at that position");
    if (links!.positions !== null) return links!.positions[index]!;
    return r.sorted[r.starts[g]! + index]!;
  }
  orderStorage(): OrderStorage {
    const r = this.#ran;
    let positions = 0;
    for (const o of r.orderings) if (o !== undefined && o.positions !== null) positions += o.positions.length;
    return { descriptors: r.orderings.length, positions, rowVisits: r.rowVisits, comparisons: r.comparisons };
  }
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

/** Runs a checked summary. When "key" is the first field in name order, K order already matches result order; otherwise whole rows are sorted. */
export function runSummary(
  summary: CheckedSummary,
  bindings: readonly Binding[],
  meter: ExpressionWork = new ExpressionWork(),
): RunSummaryResult {
  return runProgramSummary(summary, bindings, meter, undefined);
}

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
  const bound = bindParameters(bindings, summ.decls, meter, sparse ? summaryNodes(summ) : undefined);
  if (bound === undefined) return { ok: false, reason: "invalid-binding" };
  const { params } = bound;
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
  const inputKeys = evaluateRows(summ.root, params, input, meter, budget);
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
  total = grow(total, nonempty * q, budget);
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
    const group: Group = {
      size: to - from,
      position: (s) => sorted[from + s]!,
      env: (s) => rowEnv(params, input[sorted[from + s]!]!, meter, budget),
    };
    const size = BigInt(group.size);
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
        const chosen = choose(vm, input, inputRow, group, term, summ.orders[d]!, budget, total, work);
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
        const collected = collect(vm, group, term, budget, total);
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
      const env = group.env(0);
      let acc = evaluate(env, term) as Num;
      for (let s = 1; s < group.size; s += 1) {
        work.numericVisits += 1;
        const next = evaluate(group.env(s), term) as Num;
        acc = sum(env, acc, next, false);
      }
      if (summ.tags[d] === "mean") acc = quotient(env, acc, count)!;
      row[summ.slots[d]!] = sized({ some: acc }, 2);
      nodes += 2;
    }
    rows[i] = sized(row, nodes);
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
      bound: bound.values,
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

/** The rows of one requested group in ascending A position, s from 0 to size − 1. */
interface Group {
  readonly size: number;
  readonly position: (s: number) => number;
  readonly env: (s: number) => Env;
}

/** Orders a nonempty group for list/first; an empty written order skips sorting since ascending A position is already whole-row order. */
function choose(
  vm: ValueWork,
  input: readonly P[],
  rowTy: Ty,
  { size: g, position, env: envOf }: Group,
  value: Node | undefined,
  terms: readonly OrderTerm[],
  budget: RunBudget,
  total: number,
  work: { rowVisits: number; comparisons: number },
): { payload: P; size: number; links: OrderLinks; total: number } {
  const t = terms.length;
  const values: P[] = [];
  const keys: P[] = [];
  let size = 1;
  // first([]) needs only the first position of the existing group. An unordered list still runs V.
  const visits = value === undefined && t === 0 ? 0 : g;
  for (let s = 0; s < visits; s += 1) {
    work.rowVisits += 1;
    const env = envOf(s);
    if (value !== undefined) {
      const v = evaluate(env, value);
      const n = payloadNodes(value.ty, v);
      total = grow(total, n, budget);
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
      return element(vm, rowTy, input[position(x)]!, input[position(y)]!, budget);
    });
  }
  const positions = order === null ? null : Object.freeze(order.map(position));
  const links: OrderLinks = Object.freeze({ positions });
  if (value !== undefined) {
    return { payload: sized(order === null ? values : order.map((s) => values[s]!), size), size, links, total };
  }
  const winner = input[positions === null ? position(0) : positions[0]!]!;
  const n = payloadNodes(rowTy, winner);
  total = grow(total, n, budget);
  size += n;
  return { payload: sized({ some: winner }, size), size, links, total };
}

function collect(
  vm: ValueWork,
  { size: g, position, env }: Group,
  term: Node,
  budget: RunBudget,
  total: number,
): { set: readonly P[]; size: number; links: ElementLinks; total: number } {
  const of = term.ty;
  const values: P[] = new Array(g);
  for (let s = 0; s < g; s += 1) values[s] = evaluate(env(s), term);
  const order = mergeSort(values.map((_, s) => s), (x, y) => element(vm, of, values[x]!, values[y]!, budget));
  const elements: P[] = [];
  const producers: number[] = new Array(g);
  const starts: number[] = [];
  let size = 1;
  for (let t = 0; t < g; t += 1) {
    const v = values[order[t]!]!;
    producers[t] = position(order[t]!);
    if (elements.length > 0 && element(vm, of, elements[elements.length - 1]!, v, budget) === 0) continue;
    const n = payloadNodes(of, v);
    total = grow(total, n, budget);
    size += n;
    elements.push(v);
    starts.push(t);
  }
  starts.push(g);
  return { set: sized(elements, size), size, links: Object.freeze({ producers: Object.freeze(producers), starts: Object.freeze(starts) }), total };
}
