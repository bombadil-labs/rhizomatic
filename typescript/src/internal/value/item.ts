// Links from one collection result to the items that made it: spec/alg2/07-relations.md §§2 and 4.

import { requireCalculationKey } from "../calculation.ts";
import { isProgramArgumentKey } from "../program.ts";
import { construct, NONE, open, type P, RECORD, type Value } from "./rep.ts";
import { ExpressionWork } from "./work.ts";
import { freshArithmetic, freshBudget, MAX_SET_COMPONENTS } from "./budget.ts";
import { at, isPosition, position } from "./inspect.ts";
import {
  type CheckedExpression, type Node, openExpression, rootOf, type SiteKind, X_CASE, X_EXTRACT,
  X_INJECT, X_IS, X_LIST, X_RECORD, X_SET,
} from "./plan.ts";
import { evaluate, type Traced } from "./evaluate.ts";
import { openRun, type OperationRun } from "./operation-run.ts";
import { openValuesRun, type ValuesRun } from "./relation.ts";
import { openSummaryRun, type SummaryRun } from "./summary.ts";

// ---------------------------------------------------------------------------------------------
// Follow the item: docs/alg2/3-52-collection-items.md, "Follow the item", extended to every root of
// one operation by docs/alg2/3-53-panel-items.md, "One expression on one input".
//
// inspectItems takes one successful project or expand run, landed in a program or a Basis
// calculation or run alone, and one input position. It derives the local links of every List and
// Set constructor that the run's checked expression reached on that input: one bounded evaluation
// of that input alone, under fresh step, component and arithmetic allowances and the caller's meter
// or a fresh one, with the run's own bound arguments. It reads no table, store, original syntax or
// other input, and never reruns the relation or a program. A constructor in an unchosen arm stays
// listed but unreached; an evaluated empty one is reached with no elements. Each site is named by
// its array path from the expression root (11 §2), so equal siblings and nested sites stay apart,
// and its jth item sits at [...path, 2, j]. Positions are zero-based. A List links each item to its
// own position. A Set links each written item to its result element, and each element to its item
// positions in ascending order. Once prepared, each accessor works in constant time plus what it
// returns, in fresh arrays and Values.
//
// Slice 3.53 opens the other roots the same way, each with its own typed accessor, and leaves
// inspectItems as it was, refusal of every other operation kind included:
//
//   inspectValues      a values run, one written expression position, with no current row;
//   inspectPredicate   a where run, one input position, rejected rows included;
//   inspectKey         a match, join or attach run, the left or right role and a position in that
//                      role's own input, misses and right rows nobody looked up included;
//   inspectGrouping    a summarize run, one position in A, unrequested keys included;
//   inspectReducer     a summarize run, a position in A and a reducer ordinal in declaration order:
//                      the value of a collect, list, sum or mean;
//   inspectOrder       the same and an order term position: a written term of a list or first.
//
// Each preparation evaluates the selected expression once on the selected row (or on none for
// values) with that run's own bound arguments, holes of a sparse calculation left as holes, under
// fresh 3.52 allowances: MAX_OPERATION_STEPS occurrences, MAX_OPERATION_COMPONENTS comparison
// components and MAX_ARITHMETIC_UNITS arithmetic units, whatever the meter has counted. The
// meter, fresh or the caller's own ExpressionWork, accumulates the executed occurrences,
// constructed nodes, comparisons and arithmetic of that one evaluation, repeated items included.
// No sibling expression runs, no other row is read and no run or calculation charge changes.
//
// A reducer sees only the rows of a requested group (07 §4). Every coordinate is validated first:
// the position in A, then the reducer ordinal, then its kind, then the order term position. A
// valid value or order coordinate on a row whose key no request names returns null with no
// evaluation and no charge. A summary with reducers other than count marks the input positions
// of each requested group while forming the result, at most |A| visits outside the meters
// (see SummaryRun.inspectionStorage). Even the first query decides membership with one read.
// No query scans a group, sorts, searches by value or forms a matrix of positions by requests,
// reducers or terms.
//
// Storage outside the counters: per preparation the trace of each reached constructor (its
// payload, already counted as constructed nodes, and three Int32Arrays of at most its written
// items plus one), one frozen site record per constructor of the selected tree with its path
// step, which shares the parent's prefix, and a parameter array of one entry per declaration;
// per summary with non-count reducers, one byte per position of A plus the visit count.
//
// Slice 3.54 (docs/alg2/3-54-call-items.md) opens one value argument of one entered call in its
// caller: runArgumentItems of ./program.ts on a run and calculationArgumentItems of
// ./calculation.ts on a calculation, both through prepareArgumentItems below. The inspection names
// the operation "call", the root "argument", the argument's position in the imported parameter
// sequence (relation arguments counted), its formal name, and the parent instance and call
// instruction in the numbering of that run or calculation. The written expression at [2, j, 2] of
// the call operation is evaluated once with no current row on the caller's own bound value
// parameters, under the call argument rules rather than an operation's: no step or comparison
// allowance of an operation, fresh arithmetic and one MAX_SET_COMPONENTS allowance shared by
// all Sets in that argument. Ordinary comparisons draw on no allowance and are reported on
// ExpressionWork.values, exactly as when the call ran; the checked tree (at most 65,536 nodes, no
// loop) bounds the executed occurrences. Nothing else is read: no relation argument, row, sibling
// argument, child, other instance, host or route. A copy (a parameter reference) has no
// constructor site; follow it with the existing instance, port, expression and operand links.
// Storage outside the counters: the 3.53 trace and site records of the argument's own tree, the
// parameter array and one Map entry per value declaration of the caller (its name to its bound
// Value), built per preparation.
//
// Slice 3.55 (docs/alg2/3-55-rule-items.md) opens the evaluations inside a correction rule through
// the same sealed ItemInspection, operation "rule": judgmentTestItems and judgmentSiteItems below
// on a RuleJudgment, calculationTestItems and calculationSiteItems of ./calculation.ts on a
// calculated pair. See "Which check failed?" after judgmentRule for roots, coordinates, errors,
// work and storage.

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
/** The root of an inspection: the selected expression of its operation, or for a correction rule of
 * slice 3.55 its outer "test" or a site's key "E", key "F" or "predicate". */
export type ItemRoot =
  | "expression" | "values" | "predicate" | "left" | "right" | "grouping" | "value" | "order" | "argument" | "test" | "E" | "F";
/** The run kinds an inspection names: an operation, a call of slice 3.54 or a correction rule of slice 3.55. */
export type InspectedKind = "project" | "expand" | "values" | "where" | "match" | "join" | "attach" | "summarize" | "call" | "rule";
/** Where a rule inspection was opened (docs/alg2/3-55-rule-items.md). */
interface RulePlace {
  readonly test: number;
  /** The site among all four kinds of the test in tree order and its kind, or null for the outer test. */
  readonly site: number | null;
  readonly form: SiteKind | null;
  /** The row coordinates in the order of the brief's table: [m], [i], [], [j] or [i, j]. */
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

/** The local item links of one selected expression at one position. Sealed and immutable. */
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
  /** The test of a rule inspection (docs/alg2/3-55-rule-items.md); otherwise null. */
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

/**
 * The item links of one input position of a project or expand run (see above). A forged or
 * proxied run, another operation kind or a meter that is not an ExpressionWork throws TypeError;
 * a position outside the run's input throws RangeError. A local limit throws ExecutionLimit.
 */
export function inspectItems(run: OperationRun, input: number, meter: ExpressionWork = new ExpressionWork()): ItemInspection<"project" | "expand"> {
  const r = openRun(run);
  const op = r.op;
  if (op.kind !== "project" && op.kind !== "expand") throw new TypeError("item inspection needs a project or expand run");
  inspectionMeter(meter);
  const row = at(r.input, input);
  return prepareItems(op.kind, "expression", input, null, null, rootOf(op), row, r.values, meter);
}

/** The meter of an inspection: a TypeError for anything but an ExpressionWork. */
function inspectionMeter(meter: ExpressionWork): void {
  // Check the private field even on a miss, where no evaluation will touch the meter.
  ExpressionWork.valueMeter(meter);
}

/**
 * One preparation (see the comment above ItemSiteFields): one evaluation of root on row, or with
 * no current row for values, under fresh allowances and the given meter, with the run's own
 * bound arguments. A sparse calculation's unbound declaration stays a hole: evaluation never
 * reads it. Then one preorder walk of root's own tree lists its constructor sites.
 */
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

/** One preorder walk of root's own tree: its constructor sites, reached or not, sealed. */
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

/**
 * One value argument of one entered call (docs/alg2/3-54-call-items.md, "One argument in its
 * caller"), for ./internal/program.ts and ./internal/calculation.ts alone: its checked expression,
 * evaluated once with no current row on the caller's own bound value parameters, by name, under the
 * call argument rules: no operation allowance, fresh arithmetic and one fresh allowance of
 * MAX_SET_COMPONENTS comparison components shared by every Set constructor of this argument.
 * Ordinary comparisons draw on no allowance, as in the call itself. A parameter the caller left
 * unbound (a sparse calculation root) stays a hole: the checked argument never reads it. The meter
 * counts the evaluation; nothing else changes. `bound` gives the caller's Value of a parameter name,
 * or undefined for a hole.
 */
export function prepareArgumentItems(
  key: unknown, expression: CheckedExpression, bound: (name: string) => Value | undefined, meter: ExpressionWork,
  call: { readonly instance: number; readonly instruction: number; readonly argument: number; readonly name: string },
): ItemInspection<"call"> {
  if (!isProgramArgumentKey(key)) requireCalculationKey(key);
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
    sets: { components: MAX_SET_COMPONENTS, sets: true }, trace,
  }, root);
  return inspectionOf("call", "argument", call.argument, null, null, call, root, trace);
}

/**
 * The item links of one written expression of a values run (docs/alg2/3-53-panel-items.md), by
 * its zero-based position in the sequence: each copy behind a coalesced row is its own
 * expression. No current row. A forged or proxied run, another run or a meter that is not an
 * ExpressionWork throws TypeError; a position outside the sequence throws RangeError. A local
 * limit throws ExecutionLimit.
 */
export function inspectValues(run: ValuesRun, expression: number, meter: ExpressionWork = new ExpressionWork()): ItemInspection<"values"> {
  const r = openValuesRun(run);
  inspectionMeter(meter);
  const root = at(r.vals.roots, expression);
  return prepareItems("values", "values", expression, null, null, root, undefined, r.bound, meter);
}

/**
 * The item links of the predicate of a where run on one input position, a rejected row included
 * (docs/alg2/3-53-panel-items.md). A forged or proxied run, another operation kind or a bad meter
 * throws TypeError; a position outside the input throws RangeError.
 */
export function inspectPredicate(run: OperationRun, input: number, meter: ExpressionWork = new ExpressionWork()): ItemInspection<"where"> {
  const r = openRun(run);
  if (r.op.kind !== "where") throw new TypeError("predicate inspection needs a where run");
  inspectionMeter(meter);
  const row = at(r.input, input);
  return prepareItems("where", "predicate", input, null, null, rootOf(r.op), row, r.values, meter);
}

/**
 * The item links of one key of a match, join or attach run (docs/alg2/3-53-panel-items.md): the
 * left key E on a position of the left input, or the right key F on a position of the right
 * input, hit, miss or a right row nobody looked up. On a self operation both roles read the same
 * relation; the role still selects the expression. A forged or proxied run, another operation
 * kind, a role other than "left" or "right" or a bad meter throws TypeError, in that order; a
 * position outside that role's input throws RangeError.
 */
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

/**
 * The item links of the grouping expression of a summarize run on one position in A, requested
 * or not (docs/alg2/3-53-panel-items.md). A forged or proxied run or a bad meter throws TypeError;
 * a position outside A throws RangeError.
 */
export function inspectGrouping(run: SummaryRun, input: number, meter: ExpressionWork = new ExpressionWork()): ItemInspection<"summarize"> {
  const r = openSummaryRun(run);
  inspectionMeter(meter);
  const row = at(r.input, input);
  return prepareItems("summarize", "grouping", input, null, null, r.summ.root, row, r.bound, meter);
}

/**
 * The item links of the value V of one collect, list, sum or mean on one position in A
 * (docs/alg2/3-53-panel-items.md). Checked in order: the run and the meter (TypeError), the
 * position in A (RangeError), the reducer ordinal in declaration order (RangeError), its kind
 * (TypeError for count or first). On a row of A whose key no request names, null, with no
 * evaluation: no reducer saw that row.
 */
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

/**
 * The item links of one written order term of a list or first on one position in A
 * (docs/alg2/3-53-panel-items.md). Checked in order: the run and the meter (TypeError), the
 * position in A (RangeError), the reducer ordinal (RangeError), its kind (TypeError for count,
 * sum, mean or collect), the term position in written order (RangeError, every term of an empty
 * order included). Then, on a row of A whose key no request names, null with no evaluation.
 */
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
