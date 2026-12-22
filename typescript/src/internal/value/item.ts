// Provenance links from collection results to contributing items: spec/alg2/07-relations.md §§2 and 4.

import { construct, NONE, open, type P, RECORD, type Value } from "./rep.ts";
import { ExpressionWork } from "./work.ts";
import { freshArithmetic, freshBudget, MAX_COMPARISON_OCTETS, MAX_SET_COMPONENTS } from "./budget.ts";
import { at, isPosition, position } from "./inspect.ts";
import {
  type CheckedExpression, type Node, openExpression, rootOf, type SiteKind, X_CASE, X_EXTRACT,
  X_INJECT, X_IS, X_LIST, X_RECORD, X_SET,
} from "./plan.ts";
import { evaluate, type Traced } from "./evaluate.ts";
import { openRun, type OperationRun } from "./operation-run.ts";
import { openValuesRun, type ValuesRun } from "./relation.ts";
import { openSummaryRun, type SummaryRun } from "./summary.ts";

/** One constructor site of the checked expression, in preorder. */
export interface ItemSiteFields {
  /** The array path from the expression root, a fresh array. */
  readonly path: number[];
  readonly kind: "list" | "set";
  /** Written items. */
  readonly items: number;
  /** Whether the inspected evaluation ran this constructor. */
  readonly reached: boolean;
  /** Result elements, or null when unreached. A List has one per item. */
  readonly elements: number | null;
}

/** One step of a site's path: the steps from its parent's node, and that parent. */
interface PathStep {
  readonly up: PathStep | null;
  readonly steps: readonly number[];
}
interface ItemSite {
  readonly node: Node;
  readonly at: PathStep;
  readonly traced: Traced | undefined;
}
export type ItemRoot =
  | "expression" | "values" | "predicate" | "left" | "right" | "grouping" | "value" | "order" | "argument" | "test" | "E" | "F";
export type InspectedKind = "project" | "expand" | "values" | "where" | "match" | "join" | "attach" | "summarize" | "call" | "rule";
interface RulePlace {
  readonly test: number;
  /** The site among all four kinds of the test in tree order and its kind, or null for the outer test. */
  readonly site: number | null;
  readonly form: SiteKind | null;
  readonly coordinates: readonly number[];
  /** On a calculation, the correction and pair in the numbering of calculationPair; null on a judgment. */
  readonly correction: number | null;
  readonly pair: number | null;
}
interface Inspected<K extends InspectedKind> {
  readonly kind: K;
  readonly root: ItemRoot;
  readonly position: number;
  readonly reducer: number | null;
  readonly term: number | null;
  /** A call argument's parent instance, call instruction and formal name; otherwise null. A rule
   * inspection of a calculation names its correction's instance and instruction here. */
  readonly instance: number | null;
  readonly instruction: number | null;
  readonly name: string | null;
  readonly rule: RulePlace | null;
  readonly sites: readonly ItemSite[];
}

const itemInspection = Symbol("item inspection");
let makeInspection: <K extends InspectedKind>(state: Inspected<K>) => ItemInspection<K>;

export class ItemInspection<K extends InspectedKind = InspectedKind> {
  readonly #state: Inspected<K>;
  private constructor(token: typeof itemInspection, state: Inspected<K>) {
    if (token !== itemInspection) throw new TypeError("use an item inspection function to construct an ItemInspection");
    this.#state = state;
    Object.freeze(this);
  }
  static {
    makeInspection = (state) => new ItemInspection(itemInspection, state);
  }
  /** The kind of the inspected run. */
  get operation(): K { return this.#state.kind; }
  /** The selected root: "expression" for the project or expand of inspectItems, "values" for one
   * written expression, "predicate" for a where, "left" or "right" for a key, and "grouping",
   * "value" or "order" for a summary, "argument" for a call, or "test", "E", "F" or "predicate" for a rule. */
  get root(): ItemRoot { return this.#state.root; }
  /** The inspected position: the input position, the position in that role's input for a key, the
   * written expression position for values, the position in A for a summary, the formal parameter
   * position for a call or the test position for a rule. */
  get position(): number { return this.#state.position; }
  /** The reducer ordinal in declaration order of a value or order root, otherwise null. */
  get reducer(): number | null { return this.#state.reducer; }
  /** The written order term position of an order root, otherwise null. */
  get term(): number | null { return this.#state.term; }
  /** The caller of an argument or the instance of a calculated correction, otherwise null. */
  get instance(): number | null { return this.#state.instance; }
  /** The call or calculated correction instruction within that instance, otherwise null. */
  get instruction(): number | null { return this.#state.instruction; }
  /** The formal parameter name of an argument root; otherwise null. */
  get name(): string | null { return this.#state.name; }
  get test(): number | null { return this.#state.rule === null ? null : this.#state.rule.test; }
  /** The site of a rule inspection among all four kinds of its test in tree order; null for the outer
   * test and outside a rule. */
  get ruleSite(): number | null { return this.#state.rule === null ? null : this.#state.rule.site; }
  /** The kind of that site; null for the outer test and outside a rule. */
  get form(): SiteKind | null { return this.#state.rule === null ? null : this.#state.rule.form; }
  /** The row coordinates of a rule inspection, a fresh array: [m] for a matching predicate, [i] for
   * a pointer predicate or a correlate E, [] for the outer test or an exists E, [j] for a key F or an
   * exists predicate and [i, j] for a correlate predicate. Empty outside a rule. */
  coordinates(): number[] { return this.#state.rule === null ? [] : [...this.#state.rule.coordinates]; }
  /** The correction and pair of a rule inspection of a calculation; null on a judgment and outside a rule. */
  get correction(): number | null { return this.#state.rule === null ? null : this.#state.rule.correction; }
  get pair(): number | null { return this.#state.rule === null ? null : this.#state.rule.pair; }
  /** Constructor sites of the checked expression, reached or not. */
  get count(): number { return this.#state.sites.length; }
  site(i: number): ItemSiteFields {
    const s = at(this.#state.sites, i);
    const path: number[] = [];
    for (let p: PathStep | null = s.at; p !== null; p = p.up) for (let k = p.steps.length - 1; k >= 0; k -= 1) path.push(p.steps[k]!);
    path.reverse();
    return {
      path, kind: s.node.op === X_LIST ? "list" : "set", items: s.node.kids.length, reached: s.traced !== undefined,
      elements: s.traced === undefined ? null : s.traced.payload.length,
    };
  }
  /** The collection a reached site constructed, or null when unreached. */
  collection(i: number): Value | null {
    const s = at(this.#state.sites, i);
    return s.traced === undefined ? null : construct(s.node.ty, s.traced.payload);
  }
  /** The result element position of one written item of a reached site. */
  element(i: number, item: number): number {
    const { elementOf } = this.#traced(i);
    return elementOf[position(item, elementOf.length)]!;
  }
  /** The result element position of each written item in written order, a fresh array. */
  elements(i: number): number[] {
    return Array.from(this.#traced(i).elementOf);
  }
  /** The ascending written item positions of one result element of a reached site, a fresh array. */
  items(i: number, element: number): number[] {
    const t = this.#traced(i);
    const e = position(element, t.payload.length);
    return Array.from(t.positions.subarray(t.starts[e]!, t.starts[e + 1]!));
  }
  #traced(i: number): Traced {
    const t = at(this.#state.sites, i).traced;
    if (t === undefined) throw new RangeError("that constructor was not reached");
    return t;
  }
}

/** The array steps from a node to each of its operands (11 §2), in operand order. */
function operandSteps(n: Node): readonly (readonly number[])[] {
  const k = n.kids.length;
  switch (n.op) {
    case X_RECORD:
      return n.kids.map((_, i) => (n.ty.k === RECORD ? [1, i, 1] : [1, i]));
    case X_LIST:
    case X_SET:
      return n.kids.map((_, j) => [2, j]);
    case X_INJECT:
    case X_IS:
    case X_EXTRACT:
      return [[2]];
    case X_CASE:
      return [[1], [2], [4]];
    default:
      // field, not and some take [1]; comparisons, member, and, or, arithmetic and elapsed [1], [2];
      // if [1], [2], [3]. Leaves have none.
      return Array.from({ length: k }, (_, i) => [i + 1]);
  }
}

export function inspectItems(run: OperationRun, input: number, meter: ExpressionWork = new ExpressionWork()): ItemInspection<"project" | "expand"> {
  const r = openRun(run);
  const op = r.op;
  if (op.kind !== "project" && op.kind !== "expand") throw new TypeError("item inspection needs a project or expand run");
  inspectionMeter(meter);
  const row = at(r.input, input);
  return prepareItems(op.kind, "expression", input, null, null, rootOf(op), row, r.values, meter);
}

function inspectionMeter(meter: ExpressionWork): void {
  ExpressionWork.valueMeter(meter);
}

function prepareItems<K extends InspectedKind>(
  kind: K, rootKind: ItemRoot, position: number, reducer: number | null, term: number | null,
  root: Node, row: P | undefined, values: readonly Value[], meter: ExpressionWork,
): ItemInspection<K> {
  const params: P[] = new Array(values.length);
  for (let i = 0; i < params.length; i += 1) params[i] = Object.hasOwn(values, i) ? open(values[i]).payload : NONE;
  const budget = freshBudget();
  const trace = new Map<Node, Traced>();
  evaluate({ row, params, locals: [], xm: meter, budget, arithmetic: budget, trace }, root);
  return inspectionOf(kind, rootKind, position, reducer, term, null, root, trace);
}

export function inspectionOf<K extends InspectedKind>(
  kind: K, rootKind: ItemRoot, position: number, reducer: number | null, term: number | null,
  call: { readonly instance: number; readonly instruction: number; readonly name: string | null } | null,
  root: Node, trace: ReadonlyMap<Node, Traced>, rule: RulePlace | null = null,
): ItemInspection<K> {
  const sites: ItemSite[] = [];
  const stack: { node: Node; at: PathStep }[] = [{ node: root, at: { up: null, steps: [] } }];
  while (stack.length > 0) {
    const { node, at: step } = stack.pop()!;
    if (node.op === X_LIST || node.op === X_SET) sites.push(Object.freeze({ node, at: step, traced: trace.get(node) }));
    const steps = operandSteps(node);
    for (let i = node.kids.length - 1; i >= 0; i -= 1) stack.push({ node: node.kids[i]!, at: { up: step, steps: steps[i]! } });
  }
  return makeInspection(Object.freeze({
    kind, root: rootKind, position, reducer, term,
    instance: call === null ? null : call.instance, instruction: call === null ? null : call.instruction, name: call === null ? null : call.name,
    rule, sites: Object.freeze(sites),
  }));
}

export function prepareArgumentItems(
  expression: CheckedExpression, bound: (name: string) => Value | undefined, meter: ExpressionWork,
  call: { readonly instance: number; readonly instruction: number; readonly argument: number; readonly name: string },
): ItemInspection<"call"> {
  const { root, decls } = openExpression(expression);
  // The checked declarations are the caller's value parameters in name order.
  const params: P[] = new Array(decls.names.length);
  for (let i = 0; i < params.length; i += 1) {
    const v = bound(decls.names[i]!);
    params[i] = v === undefined ? NONE : open(v).payload;
  }
  const trace = new Map<Node, Traced>();
  evaluate({
    row: undefined, params, locals: [], xm: meter, budget: undefined, arithmetic: freshArithmetic(),
    compare: { comparisonOctets: MAX_COMPARISON_OCTETS },
    sets: { components: MAX_SET_COMPONENTS, comparisonOctets: MAX_COMPARISON_OCTETS, sets: true }, trace,
  }, root);
  return inspectionOf("call", "argument", call.argument, null, null, call, root, trace);
}

export function inspectValues(run: ValuesRun, expression: number, meter: ExpressionWork = new ExpressionWork()): ItemInspection<"values"> {
  const r = openValuesRun(run);
  inspectionMeter(meter);
  const root = at(r.vals.roots, expression);
  return prepareItems("values", "values", expression, null, null, root, undefined, r.bound, meter);
}

export function inspectPredicate(run: OperationRun, input: number, meter: ExpressionWork = new ExpressionWork()): ItemInspection<"where"> {
  const r = openRun(run);
  if (r.op.kind !== "where") throw new TypeError("predicate inspection needs a where run");
  inspectionMeter(meter);
  const row = at(r.input, input);
  return prepareItems("where", "predicate", input, null, null, rootOf(r.op), row, r.values, meter);
}

export function inspectKey(run: OperationRun, role: "left" | "right", position: number, meter: ExpressionWork = new ExpressionWork()): ItemInspection<"match" | "join" | "attach"> {
  const r = openRun(run);
  const right = r.op.right;
  if (right === undefined || (r.op.kind !== "match" && r.op.kind !== "join" && r.op.kind !== "attach")) {
    throw new TypeError("key inspection needs a match, join or attach run");
  }
  if (role !== "left" && role !== "right") throw new TypeError("the role must be left or right");
  inspectionMeter(meter);
  const row = at(role === "left" ? r.input : r.right, position);
  return prepareItems(r.op.kind, role, position, null, null, role === "left" ? rootOf(r.op) : right.root, row, r.values, meter);
}

export function inspectGrouping(run: SummaryRun, input: number, meter: ExpressionWork = new ExpressionWork()): ItemInspection<"summarize"> {
  const r = openSummaryRun(run);
  inspectionMeter(meter);
  const row = at(r.input, input);
  return prepareItems("summarize", "grouping", input, null, null, r.summ.root, row, r.bound, meter);
}

export function inspectReducer(run: SummaryRun, input: number, reducer: number, meter: ExpressionWork = new ExpressionWork()): ItemInspection<"summarize"> | null {
  const r = openSummaryRun(run);
  inspectionMeter(meter);
  const row = at(r.input, input);
  const tags = r.summ.tags;
  if (!isPosition(reducer) || reducer >= tags.length) throw new RangeError("no reducer at that position");
  const term = r.summ.terms[reducer];
  if (term === undefined) throw new TypeError(`a ${tags[reducer]} reducer has no value expression`);
  if (r.membership[input] !== 1) return null;
  return prepareItems("summarize", "value", input, reducer, null, term, row, r.bound, meter);
}

export function inspectOrder(
  run: SummaryRun, input: number, reducer: number, term: number, meter: ExpressionWork = new ExpressionWork(),
): ItemInspection<"summarize"> | null {
  const r = openSummaryRun(run);
  inspectionMeter(meter);
  const row = at(r.input, input);
  const tags = r.summ.tags;
  if (!isPosition(reducer) || reducer >= tags.length) throw new RangeError("no reducer at that position");
  const order = r.summ.orders[reducer];
  if (order === undefined) throw new TypeError(`a ${tags[reducer]} reducer has no order`);
  if (!isPosition(term) || term >= order.length) throw new RangeError("no order term at that position");
  if (r.membership[input] !== 1) return null;
  return prepareItems("summarize", "order", input, reducer, term, order[term]!.node, row, r.bound, meter);
}
