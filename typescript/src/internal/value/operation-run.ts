// Runs checked relation operations and keeps their row links: spec/alg2/07-relations.md §§1–6.

import { width } from "../../assertion.ts";
import {
  construct, LIST, NONE, OPTION, type P, payloadCounts, payloadNodes, type Some, type Ty, typeNodes,
  type Value,
} from "./rep.ts";
import { ExpressionWork } from "./work.ts";
import {
  freshBudget, nodeCeiling, type ProgramOccurrences, resultLimit, type RunBudget, sizeLimit,
} from "./budget.ts";
import { element } from "./order.ts";
import { at } from "./inspect.ts";
import {
  type Binding, type CheckedOperation, type ExpansionKind, type MatchMode, type Op, openOperation,
  opens, type OperationKind, type Right, rootOf,
} from "./plan.ts";
import { evaluate, placeBindings, presentBindings, readBindings, rowEnv } from "./evaluate.ts";
import { findGroup, groupPositions, type KeyGroups, mergeSort, resultSet } from "./group.ts";

/** One immediate contributor of a union row: the operand role and the zero-based position in that
 * role's own bound input (docs/alg2/3-59-union.md, "Follow each role"). */
export type UnionSource = [role: "left" | "right", position: number];
/** What one reached vertex of a walk rests on (docs/alg2/3-61-reach.md, "What a reader can follow"):
 * its seed position or null, and every supplied edge into it whose source was reached, in
 * increasing edge position. Positions are local to the seed and edge relations. */
export interface WalkSources { readonly seed: number | null; readonly edges: number[] }
/** The storage a walk keeps beside its result, outside the meters. `reads` counts every read of the
 * per-edge endpoint id table, while the walk ran and by later queries on this run. */
export interface WalkStorage {
  /** Indexed vertex positions: m + 2n. */
  readonly positions: number;
  /** Distinct vertices among them. */
  readonly vertices: number;
  /** Reached vertices: the result size. */
  readonly reached: number;
  /** Stored incoming links: the edges whose source was reached. */
  readonly incoming: number;
  /** Reads of an edge's source or destination id. */
  readonly reads: number;
}
/** `ambiguous` comes only from attach. It carries no run, rows, key or links: in a program the
 * enclosing instruction supplies the site and every call prefix (docs/alg2/3-60-unique.md), and a
 * Basis calculation that meets it is negative. */
export type RunOperationResult =
  | { readonly ok: true; readonly run: OperationRun }
  | { readonly ok: false; readonly reason: "invalid-binding" }
  | { readonly ok: false; readonly reason: "ambiguous" };

/**
 * The immediate row links of one run, fresh on every call. For where, `decisions[i]` is the
 * outcome at input position i and `kept[j]` the input position of result position j. For
 * project, `contributors[j]` lists the input positions that produced result position j in
 * ascending order. For match, `groups[i]` names the group of right rows that left position i
 * requested, or is null when no right row has its key. A group is shared by every left row with
 * the same key: read its right positions with `OperationRun.group`. `decisions` and `kept` are
 * as for where, so a left row's decision is false whenever the mode drops it. For join, `groups`
 * is as for match and `pairs[j]` holds the left and right input positions of result position j.
 * For attach, `groups` is as for match and `attached[j]` holds the left input position of result
 * position j, which is j, and the right input position of its single matching row, or null for
 * a miss. A right position is a position of the bound right operand, never a group id.
 * For expand, `ranges[i]` holds the start and end of the result positions that input position i
 * produced, empty for None or an empty collection, and `sources[j]` holds the input position of
 * result position j and its zero-based position in that input's list, or null when the
 * expression returned an Option or a Set. Read each selection with `OperationRun.selection`.
 * For union, `sources[j]` lists the immediate contributors of result position j, left before
 * right: one entry for a row of one side, two for a row both sides supplied, even when one
 * operand fills both roles. m + n entries in all.
 * For walk, `seeds[i]` is the result position of seed position i, `sources[j]` the seed position
 * of result position j or null and every incoming edge whose source was reached, in increasing
 * edge position, and `edges[e]` the source and destination result positions of edge position e,
 * or null when its source was not reached, even if its destination was.
 */
export type OperationLinks =
  | { readonly kind: "where"; readonly decisions: boolean[]; readonly kept: number[] }
  | { readonly kind: "project"; readonly contributors: number[][] }
  | {
    readonly kind: "match";
    readonly mode: MatchMode;
    readonly decisions: boolean[];
    readonly kept: number[];
    readonly groups: (number | null)[];
  }
  | {
    readonly kind: "join";
    readonly groups: (number | null)[];
    readonly pairs: [left: number, right: number][];
  }
  | {
    readonly kind: "attach";
    readonly groups: (number | null)[];
    readonly attached: [left: number, right: number | null][];
  }
  | {
    readonly kind: "expand";
    readonly opens: ExpansionKind;
    readonly ranges: [start: number, end: number][];
    readonly sources: [input: number, position: number | null][];
  }
  | { readonly kind: "union"; readonly sources: UnionSource[][] }
  | {
    readonly kind: "walk";
    readonly seeds: number[];
    readonly sources: { seed: number | null; edges: number[] }[];
    readonly edges: ([source: number, destination: number] | null)[];
  };

/** The retained key index and requests for match, join or attach. Pair links are counted
 * separately. */
export interface MatchStorage {
  /** Left rows, one request each, hit or miss. */
  readonly requests: number;
  /** Requests that name a group: the left rows with at least one matching right row. */
  readonly references: number;
  /** Distinct right keys, requested or not. */
  readonly groups: number;
  /** Right positions stored across every group, requested or not: one per right row. */
  readonly positions: number;
}

const operationRun = Symbol("operation run");
let makeRun: (ran: Ran) => OperationRun;
export let openRun: (value: unknown) => Ran;
interface Ran {
  readonly op: Op;
  readonly operation: CheckedOperation;
  /** The caller's immutable Values in name order. */
  readonly values: readonly Value[];
  readonly input: readonly P[];
  readonly result: Value;
  readonly output: readonly P[];
  /** where and match: one outcome per (left) input position. */
  readonly decisions: readonly boolean[];
  /** where and match: the (left) input position of each result position. */
  readonly kept: readonly number[];
  /** project: the ascending input positions behind each result position. */
  readonly contributors: readonly (readonly number[])[];
  readonly resultNodes: number;
  /** match, join, attach, union and walk: the right input rows. */
  readonly right: readonly P[];
  /** match, join and attach: the key of each left position. */
  readonly leftKeys: readonly P[];
  /** match, join and attach: the key of each group, ascending. */
  readonly groupKeys: readonly P[];
  /** match, join and attach: every right position, ordered by key, then by position. Group g is
   * the slice from starts[g] to starts[g + 1]. */
  readonly sorted: readonly number[];
  readonly starts: readonly number[];
  /** match, join and attach: the group each left position requested, or -1 for a miss. For
   * a successful attach each hit names a group with exactly one right position. */
  readonly requests: readonly number[];
  /** join: the left and right input positions of each result position. */
  readonly pairLeft: readonly number[];
  readonly pairRight: readonly number[];
  /** expand: what the expression returned for each input position, None and empty included. */
  readonly selected: readonly P[];
  /** expand: m + 1 nondecreasing boundaries. Input position i produced the result positions from
   * bounds[i] up to but excluding bounds[i + 1]. */
  readonly bounds: readonly number[];
  /** expand: the input position of each result position. */
  readonly origins: readonly number[];
  /** union: the left and right input position behind each result position, or -1 for a side
   * that did not supply it. */
  readonly fromLeft: readonly number[];
  readonly fromRight: readonly number[];
  /** walk: its index and link tables. */
  readonly walk?: WalkTables;
}

/** The retained tables of one walk (docs/alg2/3-61-reach.md). Ids number the distinct vertices in
 * typed order. Position p < m is seed p's vertex; m + 2e and m + 2e + 1 are edge e's from and to. */
interface WalkTables {
  readonly m: number;
  readonly n: number;
  /** The id of each of the m + 2n vertex positions. */
  readonly ids: Int32Array;
  /** Per id its result position, or -1 when not reached. */
  readonly results: Int32Array;
  /** Per result position its seed position, or -1. */
  readonly seeds: Int32Array;
  /** Per result position j, its incoming edges are edges[starts[j]] up to edges[starts[j + 1]]. */
  readonly starts: Int32Array;
  readonly incoming: Int32Array;
  readonly vertices: number;
  /** Reads of the edge endpoint ids, by the run and by every later query. */
  readonly reads: { n: number };
}

/** One successful run: the checked operation, its bound inputs, its result and its row links. */
export class OperationRun {
  readonly #ran: Ran;
  private constructor(token: typeof operationRun, ran: Ran) {
    if (token !== operationRun) throw new TypeError("use runOperation to construct an OperationRun");
    this.#ran = ran;
    Object.freeze(this);
  }
  static {
    makeRun = (ran) => new OperationRun(operationRun, ran);
    // A brand check reads no caller-defined property, and a Proxy never carries the brand.
    openRun = (value) => {
      if (typeof value !== "object" || value === null || !(#ran in value)) {
        throw new TypeError("expected an OperationRun from runOperation");
      }
      return (value as OperationRun).#ran;
    };
  }
  get operation(): CheckedOperation { return this.#ran.operation; }
  get kind(): OperationKind { return this.#ran.op.kind; }
  get mode(): MatchMode | undefined { return this.#ran.op.right?.mode; }
  /** The checked result Set, usable unchanged as a relation argument of another run. */
  get result(): Value { return this.#ran.result; }
  /** The bound relation operand: the left operand of a match, join, attach or union. */
  get input(): Value { return this.#ran.values[this.#ran.op.at]!; }
  /** The bound right operand of a match, join, attach or union. On a self operation it is the left operand. */
  get rightInput(): Value | undefined {
    const right = this.#ran.op.right ?? this.#ran.op.second;
    return right === undefined ? undefined : this.#ran.values[right.at]!;
  }
  get inputSize(): number { return this.#ran.input.length; }
  /** Rows of the right operand of a match, join, attach or union, and zero otherwise. */
  get rightSize(): number { return this.#ran.right.length; }
  get resultSize(): number { return this.#ran.output.length; }
  /** Expanded type and payload nodes of the result Set, each distinct row's contents per appearance. */
  get resultNodes(): number { return this.#ran.resultNodes; }
  /** Every bound argument in name order, in a fresh array. */
  bindings(): [string, Value][] {
    const { op, values } = this.#ran;
    return presentBindings(op.decls.names, values);
  }
  /** The input row at a zero-based position of the bound (left) operand. */
  inputRow(position: number): Value {
    const { op, input } = this.#ran;
    return construct((op.input as { of: Ty }).of, at(input, position));
  }
  /** The right row of a match, join, attach or union at a zero-based position of the bound right operand. */
  rightRow(position: number): Value {
    const r = this.#ran;
    const right = r.op.right ?? r.op.second;
    if (right === undefined) throw new TypeError("not a match, join, attach or union run");
    return construct((right.input as { of: Ty }).of, at(r.right, position));
  }
  /** The result row at a zero-based position of the result. */
  resultRow(position: number): Value {
    const { op, output } = this.#ran;
    return construct((op.result as { of: Ty }).of, at(output, position));
  }
  /** The typed key of the left row of a match, join or attach at a zero-based position, hit or miss. */
  leftKey(position: number): Value {
    const r = this.#matched();
    return construct(r.op.right!.root.ty, at(r.leftKeys, position));
  }
  /** The typed key that every right row of a group shares. */
  groupKey(id: number): Value {
    const r = this.#matched();
    return construct(r.op.right!.root.ty, at(r.groupKeys, id));
  }
  /** The right positions of one group, ascending, in a fresh array. Requested or not. */
  group(id: number): number[] {
    const r = this.#matched();
    at(r.groupKeys, id);
    return r.sorted.slice(r.starts[id]!, r.starts[id + 1]!);
  }
  /** The left and right input positions of one joined pair, without reading any other pair. */
  pairSources(position: number): [left: number, right: number] {
    const r = this.#ran;
    if (r.op.kind !== "join") throw new TypeError("not a join run");
    return [at(r.pairLeft, position), r.pairRight[position]!];
  }
  /** The left input position of one attached row, which is its own position, and the right input
   * position of its single match or null for a miss, without reading any other row. */
  attachmentSources(position: number): [left: number, right: number | null] {
    const r = this.#ran;
    if (r.op.kind !== "attach") throw new TypeError("not an attach run");
    at(r.output, position);
    return [position, attachedRight(r, r.requests[position]!)];
  }
  /** What an expand opens: an Option, a Set or a List. */
  get opens(): ExpansionKind | undefined { return opens(this.#ran.op); }
  /** The typed value the expand expression returned for one input position: an Option, a Set or
   * a List, None and empty collections included. The retained value, not a copy of its parts. */
  selection(position: number): Value {
    const r = this.#expanded();
    return construct(rootOf(r.op).ty, at(r.selected, position));
  }
  /** The half-open range [start, end) of result positions produced by this input. Empty for
   * None or an empty collection. Reads no other input's range. */
  expansionRange(position: number): [start: number, end: number] {
    const r = this.#expanded();
    at(r.selected, position);
    return [r.bounds[position]!, r.bounds[position + 1]!];
  }
  /** The input position of one result row and its zero-based position in that input's list, or
   * null for an Option or a Set. Reads no other row's link. */
  expansionSource(position: number): [input: number, position: number | null] {
    const r = this.#expanded();
    const input = at(r.origins, position);
    return [input, rootOf(r.op).ty.k === LIST ? position - r.bounds[input]! : null];
  }
  /**
   * The immediate contributors of one union row, left before right, each with its role and its
   * position in that role's own input: one or two entries, both even when one operand fills both
   * roles. Reads no other row's link and scans neither input. A fresh array.
   */
  unionSources(position: number): UnionSource[] {
    const r = this.#ran;
    if (r.op.kind !== "union") throw new TypeError("not a union run");
    at(r.output, position);
    return unionSourcesAt(r, position);
  }
  /** The result position of one seed position: a seed is always reached. Constant work. */
  walkSeed(position: number): number {
    const w = this.#walked();
    if (!Number.isSafeInteger(position) || position < 0 || position >= w.m) throw new RangeError("no such position");
    return w.results[w.ids[position]!]!;
  }
  /**
   * The seed position of one result position, or null, and every supplied edge into it whose
   * source was reached, in increasing edge position. Constant work plus the incoming count, read
   * from the stored incoming table: no edge is scanned. Fresh arrays.
   */
  walkSources(position: number): WalkSources {
    const w = this.#walked();
    at(this.#ran.output, position);
    return walkSourcesAt(w, position);
  }
  /** The source and destination result positions of one edge position when its source was
   * reached, or null otherwise, even when its destination was reached. Constant work. */
  walkEdge(position: number): [source: number, destination: number] | null {
    const w = this.#walked();
    if (!Number.isSafeInteger(position) || position < 0 || position >= w.n) throw new RangeError("no such position");
    return walkEdgeAt(w, position);
  }
  /** Counts of the storage a walk keeps beside its result. */
  walkStorage(): WalkStorage {
    const w = this.#walked();
    return {
      positions: w.ids.length, vertices: w.vertices, reached: this.#ran.output.length, incoming: w.incoming.length, reads: w.reads.n,
    };
  }
  /** Counts of the retained match, join or attach storage. */
  storage(): MatchStorage {
    const r = this.#matched();
    let references = 0;
    for (const g of r.requests) if (g >= 0) references += 1;
    return { requests: r.requests.length, references, groups: r.groupKeys.length, positions: r.sorted.length };
  }
  links(): OperationLinks {
    const r = this.#ran;
    if (r.op.kind === "where") return { kind: "where", decisions: [...r.decisions], kept: [...r.kept] };
    if (r.op.kind === "project") return { kind: "project", contributors: r.contributors.map((group) => [...group]) };
    if (r.op.kind === "expand") {
      const list = rootOf(r.op).ty.k === LIST;
      return {
        kind: "expand",
        opens: opens(r.op)!,
        ranges: r.selected.map((_, i) => [r.bounds[i]!, r.bounds[i + 1]!]),
        sources: r.origins.map((i, j) => [i, list ? j - r.bounds[i]! : null]),
      };
    }
    if (r.op.kind === "union") return { kind: "union", sources: r.output.map((_, j) => unionSourcesAt(r, j)) };
    if (r.op.kind === "walk") {
      const w = r.walk!;
      const seeds: number[] = [];
      for (let i = 0; i < w.m; i += 1) seeds.push(w.results[w.ids[i]!]!);
      const sources: { seed: number | null; edges: number[] }[] = [];
      for (let j = 0; j < r.output.length; j += 1) sources.push(walkSourcesAt(w, j));
      const edges: ([number, number] | null)[] = [];
      for (let e = 0; e < w.n; e += 1) edges.push(walkEdgeAt(w, e));
      return { kind: "walk", seeds, sources, edges };
    }
    const groups = r.requests.map((g) => (g < 0 ? null : g));
    if (r.op.kind === "join") {
      return { kind: "join", groups, pairs: r.pairLeft.map((i, j) => [i, r.pairRight[j]!] as [number, number]) };
    }
    if (r.op.kind === "attach") {
      return { kind: "attach", groups, attached: r.requests.map((g, j) => [j, attachedRight(r, g)]) };
    }
    return {
      kind: "match",
      mode: r.op.right!.mode!,
      decisions: [...r.decisions],
      kept: [...r.kept],
      groups,
    };
  }
  #matched(): Ran {
    if (this.#ran.op.right === undefined) throw new TypeError("not a match, join or attach run");
    return this.#ran;
  }
  #expanded(): Ran {
    if (this.#ran.op.kind !== "expand") throw new TypeError("not an expand run");
    return this.#ran;
  }
  #walked(): WalkTables {
    if (this.#ran.op.kind !== "walk") throw new TypeError("not a walk run");
    return this.#ran.walk!;
  }
}

/** Result position j's seed and incoming edges, read from the stored tables. */
function walkSourcesAt(w: WalkTables, j: number): WalkSources {
  const s = w.seeds[j]!;
  const edges: number[] = [];
  for (let k = w.starts[j]!; k < w.starts[j + 1]!; k += 1) edges.push(w.incoming[k]!);
  return { seed: s < 0 ? null : s, edges };
}

/** Edge e's two result positions when its source was reached: two reads of the endpoint ids. */
function walkEdgeAt(w: WalkTables, e: number): [number, number] | null {
  w.reads.n += 2;
  const source = w.results[w.ids[w.m + 2 * e]!]!;
  const destination = w.results[w.ids[w.m + 2 * e + 1]!]!;
  return source < 0 ? null : [source, destination];
}

/** The one or two contributors of union row j from its two stored links: constant work. */
function unionSourcesAt(r: Ran, j: number): UnionSource[] {
  const out: UnionSource[] = [];
  const left = r.fromLeft[j]!;
  const right = r.fromRight[j]!;
  if (left >= 0) out.push(["left", left]);
  if (right >= 0) out.push(["right", right]);
  return out;
}

/** Resolve a checked singleton group to its original right position, or a miss to null. */
function attachedRight(index: Keyed, group: number): number | null {
  return group < 0 ? null : index.sorted[index.starts[group]!]!;
}

/**
 * Runs a checked where, project, match, join, attach, expand or union operation
 * (docs/alg2/3-5-filter-project.md, 3-6-match.md, 3-7-join.md, 3-8-attach.md and 3-10-expand.md). Every
 * binding is read once and checked against its whole declared type before any row is
 * evaluated, exactly as for runExpression with no current row: a fault gives invalid-binding.
 * Each expression runs once per distinct row of its operand in the value order. where keeps
 * each true row. project orders the results by the entire record with a stable merge sort and
 * coalesces equal rows, keeping every contributor. match evaluates E on every left row, then F on
 * every right row, even when the other side is empty. It sorts the right positions by key with
 * the same merge sort, groups equal keys and finds each left key's group by binary search. It
 * keeps a left row when its group is nonempty for present, or empty for absent. join groups and
 * finds each group as match does, bounds the size of the whole result from the stored sizes of
 * the left rows and groups before it forms any pair, then emits every pair once. attach looks up
 * each left key in left order and refuses `ambiguous` at the first requested group of two or more
 * right rows; only after every request has passed does it size the whole result and form one row
 * per left position, Some of the single right row or None. expand evaluates E once per input row,
 * retains each selection and adds its contribution to the result size before the next row runs;
 * only once the whole result fits does it form one row per Some, Set element or list position, in
 * input order and then Set order or ascending position. union merges its two inputs as the module
 * comment above checkOperation describes (docs/alg2/3-59-union.md). The run has three
 * fresh allowances, MAX_OPERATION_STEPS executed occurrences, MAX_OPERATION_COMPONENTS
 * comparison components and MAX_ARITHMETIC_UNITS arithmetic units, whatever the meter has
 * already counted, shared by both sides, every row and all grouping and lookup. Each constructed
 * row and the result Set keep the combined 65,536-node limit. A stop throws ExecutionLimit with
 * no partial answer or links. Host errors propagate.
 */
export function runOperation(
  operation: CheckedOperation,
  bindings: readonly Binding[],
  meter: ExpressionWork = new ExpressionWork(),
): RunOperationResult {
  return runProgramOperation(operation, bindings, meter, undefined);
}

export function runProgramOperation(
  operation: CheckedOperation,
  bindings: readonly Binding[],
  meter: ExpressionWork,
  program: ProgramOccurrences | undefined,
  sparse = false,
): RunOperationResult {
  const op = openOperation(operation);
  if (!(meter instanceof ExpressionWork)) throw new TypeError("the meter must be an ExpressionWork");
  const vm = ExpressionWork.valueMeter(meter);
  const refused = { ok: false, reason: "invalid-binding" } as const;
  const supplied = readBindings(bindings, op.decls);
  if (supplied === undefined) return refused;
  const values: Value[] = new Array(op.decls.names.length);
  // Union and walk have no expression roots and read no value parameters.
  const reads = !sparse ? undefined : op.root === null ? [] : op.right === undefined ? [op.root] : [op.root, op.right.root];
  const params = placeBindings(vm, meter, op.decls, supplied, values, reads);
  if (params === undefined) return refused;
  const input = params[op.at] as readonly P[];
  // Only join, attach and expand of a program draw on the run's shared result allowance
  // (docs/alg2/3-60-unique.md, "Work and stops").
  const shared = program !== undefined && (op.kind === "join" || op.kind === "attach" || op.kind === "expand") ? program : undefined;
  const ceiling = nodeCeiling(shared);
  // The Set itself needs a payload node, even when there are no rows to add.
  sizeLimit(typeNodes(op.result) + 1, ceiling, shared);
  const budget = freshBudget(program, ceiling);
  let ran: Produced;
  if (op.kind === "walk") {
    ran = walk(op, input, params[op.second!.at] as readonly P[], meter, budget);
  } else if (op.second !== undefined) {
    ran = union(op, input, params[op.second.at] as readonly P[], meter, budget);
  } else if (op.right !== undefined) {
    const execute = op.kind === "join" ? join : op.kind === "attach" ? attach : match;
    const right = params[op.right.at] as readonly P[];
    const result = execute(op, op.right, params, input, right, meter, budget);
    if (result === AMBIGUOUS) return { ok: false, reason: "ambiguous" };
    ran = result;
  } else {
    const execute = op.kind === "where" ? where : op.kind === "expand" ? expand : project;
    ran = execute(op, params, input, meter, budget);
  }
  // Charged only once the instruction completes; a stop above leaves the allowance unchanged.
  if (shared !== undefined) shared.nodes -= ran.resultNodes;
  return {
    ok: true,
    run: makeRun(Object.freeze({ ...ran, op, operation, values: Object.freeze(values), input })),
  };
}

type Produced = Omit<Ran, "op" | "operation" | "values" | "input">;
type Links = Omit<Produced, "result" | "output" | "resultNodes">;
const NO_MATCH = Object.freeze({
  right: Object.freeze([]),
  leftKeys: Object.freeze([]),
  groupKeys: Object.freeze([]),
  sorted: Object.freeze([]),
  starts: Object.freeze([]),
  requests: Object.freeze([]),
  pairLeft: Object.freeze([]),
  pairRight: Object.freeze([]),
});
const NO_PAIRS = Object.freeze({ pairLeft: Object.freeze([]), pairRight: Object.freeze([]) });
const NO_EXPANSION = Object.freeze({ selected: Object.freeze([]), bounds: Object.freeze([]), origins: Object.freeze([]) });
const NO_UNION = Object.freeze({ fromLeft: Object.freeze([]), fromRight: Object.freeze([]) });

function where(op: Op, params: readonly P[], input: readonly P[], xm: ExpressionWork, budget: RunBudget): Produced {
  const rowTy = (op.input as { of: Ty }).of;
  const decisions: boolean[] = [];
  const kept: number[] = [];
  const output: P[] = [];
  let total = typeNodes(op.result) + 1;
  for (let i = 0; i < input.length; i += 1) {
    const keep = evaluate(rowEnv(params, input[i]!, xm, budget), rootOf(op)) === true;
    decisions.push(keep);
    if (!keep) continue;
    total += payloadNodes(rowTy, input[i]!);
    resultLimit(total);
    kept.push(i);
    output.push(input[i]!);
  }
  return finish(op, output, total, {
    ...NO_MATCH,
    ...NO_EXPANSION,
    ...NO_UNION,
    decisions: Object.freeze(decisions),
    kept: Object.freeze(kept),
    contributors: [],
  });
}

function project(op: Op, params: readonly P[], input: readonly P[], xm: ExpressionWork, budget: RunBudget): Produced {
  const rows: P[] = [];
  for (let i = 0; i < input.length; i += 1) rows.push(evaluate(rowEnv(params, input[i]!, xm, budget), rootOf(op)));
  const { output, contributors, total } = coalesce(rootOf(op).ty, op.result, rows, xm, budget);
  return finish(op, output, total, { ...NO_MATCH, ...NO_EXPANSION,
    ...NO_UNION, decisions: [], kept: [], contributors });
}

/**
 * Order evaluated rows by the whole row with a stable merge sort and coalesce equal rows, keeping
 * every contributing position in ascending order: at most m⌈log2 m⌉ comparisons to sort and
 * m − 1 to coalesce. The result total counts the result type, one Set node and each distinct row
 * once per appearance in the Set. A row equal to an earlier one adds a contributor and no nodes.
 * project and values share it.
 */
export function coalesce(
  rowTy: Ty,
  result: Ty,
  rows: readonly P[],
  xm: ExpressionWork,
  budget: RunBudget,
): { output: P[]; contributors: readonly (readonly number[])[]; total: number } {
  const vm = ExpressionWork.valueMeter(xm);
  const order = mergeSort(rows.map((_, i) => i), (i, j) => element(vm, rowTy, rows[i]!, rows[j]!, budget));
  const output: P[] = [];
  const contributors: number[][] = [];
  let total = typeNodes(result) + 1;
  for (const i of order) {
    const last = output.length - 1;
    if (last >= 0 && element(vm, rowTy, output[last]!, rows[i]!, budget) === 0) {
      contributors[last]!.push(i);
      continue;
    }
    total += payloadNodes(rowTy, rows[i]!);
    resultLimit(total);
    output.push(rows[i]!);
    contributors.push([i]);
  }
  return { output, contributors: Object.freeze(contributors.map((group) => Object.freeze(group))), total };
}

interface Keyed extends KeyGroups {
  readonly leftKeys: readonly P[];
}

/**
 * docs/alg2/3-6-match.md, "Check and run". With m left and n right rows: m + n key evaluations,
 * every left key before any right key; at most n⌈log2 n⌉ comparisons to sort the right keys and
 * n − 1 to group them. Then the caller finds each left key's group, at most ⌈log2(g + 1)⌉
 * comparisons among g. One reference per left row and one stored position per right row.
 */
function keyed(
  op: Op,
  right: Right,
  params: readonly P[],
  left: readonly P[],
  rightRows: readonly P[],
  xm: ExpressionWork,
  budget: RunBudget,
): Keyed {
  const vm = ExpressionWork.valueMeter(xm);
  const keyTy = right.root.ty;
  const leftKeys: P[] = [];
  for (let i = 0; i < left.length; i += 1) leftKeys.push(evaluate(rowEnv(params, left[i]!, xm, budget), rootOf(op)));
  const rightKeys: P[] = [];
  for (let j = 0; j < rightRows.length; j += 1) {
    rightKeys.push(evaluate(rowEnv(params, rightRows[j]!, xm, budget), right.root));
  }
  return { leftKeys: Object.freeze(leftKeys), ...groupPositions(vm, keyTy, rightKeys, budget) };
}

/** docs/alg2/3-6-match.md: keep each left row by its group and the mode. */
function match(
  op: Op,
  right: Right,
  params: readonly P[],
  left: readonly P[],
  rightRows: readonly P[],
  xm: ExpressionWork,
  budget: RunBudget,
): Produced {
  const k = keyed(op, right, params, left, rightRows, xm, budget);
  const vm = ExpressionWork.valueMeter(xm);
  const keyTy = right.root.ty;
  const present = right.mode === "present";
  const rowTy = (op.input as { of: Ty }).of;
  const requests: number[] = [];
  const decisions: boolean[] = [];
  const kept: number[] = [];
  const output: P[] = [];
  let total = typeNodes(op.result) + 1;
  for (let i = 0; i < left.length; i += 1) {
    const g = findGroup(vm, keyTy, k.groupKeys, k.leftKeys[i]!, budget);
    requests.push(g);
    const keep = (g >= 0) === present;
    decisions.push(keep);
    if (!keep) continue;
    total += payloadNodes(rowTy, left[i]!);
    resultLimit(total);
    kept.push(i);
    output.push(left[i]!);
  }
  return finish(op, output, total, {
    ...k,
    ...NO_PAIRS,
    ...NO_EXPANSION,
    ...NO_UNION,
    requests: Object.freeze(requests),
    decisions: Object.freeze(decisions),
    kept: Object.freeze(kept),
    contributors: [],
    right: rightRows,
  });
}

/**
 * docs/alg2/3-7-join.md. Keys, groups and requests as for match. Then the size of the whole
 * result, from stored sizes only: the result type, one Set node, and for a left row of a payload
 * nodes requesting a group of g rows whose payloads sum to w, g × (1 + a) + w. Each group's g and
 * w are derived once, so sizing is O(m + n) after indexing. A shared row counts on every
 * appearance. The run stops as soon as the total exceeds MAX_NODES, before allocating pairs
 * or their links. Only then are the p pairs formed, in ascending left order and, within a
 * group, in right input order: the order of the result Set, since a pair compares by left, then
 * right. Distinct position pairs differ in a whole field, so no sort or coalescing pass follows.
 * O(p) work and space for the output and its links.
 */
function join(
  op: Op,
  right: Right,
  params: readonly P[],
  left: readonly P[],
  rightRows: readonly P[],
  xm: ExpressionWork,
  budget: RunBudget,
): Produced {
  const k = keyed(op, right, params, left, rightRows, xm, budget);
  const vm = ExpressionWork.valueMeter(xm);
  const keyTy = right.root.ty;
  const requests: number[] = [];
  for (let i = 0; i < left.length; i += 1) requests.push(findGroup(vm, keyTy, k.groupKeys, k.leftKeys[i]!, budget));
  const leftTy = (op.input as { of: Ty }).of;
  const rightTy = (right.input as { of: Ty }).of;
  // The payload nodes of each group, summed over every row of the group.
  const weights: number[] = [];
  for (let g = 0; g + 1 < k.starts.length; g += 1) {
    let w = 0;
    for (let s = k.starts[g]!; s < k.starts[g + 1]!; s += 1) w += payloadNodes(rightTy, rightRows[k.sorted[s]!]!);
    weights.push(w);
  }
  let total = typeNodes(op.result) + 1;
  let count = 0;
  // Remember one position per hit so the output pass skips misses even for a sparse join.
  const hits: number[] = [];
  for (let i = 0; i < left.length; i += 1) {
    const g = requests[i]!;
    if (g < 0) continue;
    const size = k.starts[g + 1]! - k.starts[g]!;
    total += size * (1 + payloadNodes(leftTy, left[i]!)) + weights[g]!;
    sizeLimit(total, budget.ceiling, budget.program);
    count += size;
    hits.push(i);
  }
  const output: P[] = new Array(count);
  const pairLeft: number[] = new Array(count);
  const pairRight: number[] = new Array(count);
  let j = 0;
  for (const i of hits) {
    const g = requests[i]!;
    const a = payloadNodes(leftTy, left[i]!);
    for (let s = k.starts[g]!; s < k.starts[g + 1]!; s += 1) {
      const r = k.sorted[s]!;
      const pair: readonly P[] = Object.freeze([left[i]!, rightRows[r]!]);
      payloadCounts.set(pair, 1 + a + payloadNodes(rightTy, rightRows[r]!));
      ExpressionWork.pair(xm);
      output[j] = pair;
      pairLeft[j] = i;
      pairRight[j] = r;
      j += 1;
    }
  }
  return finish(op, output, total, {
    ...k,
    ...NO_EXPANSION,
    ...NO_UNION,
    requests: Object.freeze(requests),
    decisions: [],
    kept: [],
    contributors: [],
    right: rightRows,
    pairLeft: Object.freeze(pairLeft),
    pairRight: Object.freeze(pairRight),
  });
}

const AMBIGUOUS = Symbol("ambiguous");

/**
 * docs/alg2/3-8-attach.md, "Decide uniqueness, then form rows". Keys and groups as for match.
 * Then each left key in left order finds its group and, before the next lookup, the group is
 * checked: two or more right rows refuse the whole operation `ambiguous`, with nothing formed.
 * Right rows are distinct, since the input is a Set, so a group's position count is its count of
 * distinct rows. Unrequested groups are never checked. Only after the last request has passed is
 * the result sized, from stored sizes only: the result type, one Set node, and for a left row of
 * a payload nodes 2 + a for a miss or 2 + a + b for a hit on a right row of b. The run stops as
 * soon as the total exceeds MAX_NODES, or in a program the smaller remaining shared result
 * allowance of the run (docs/alg2/3-60-unique.md), before forming any row. Then one row per left position in
 * left order, which is the order of the result Set since the left rows are distinct and ascending.
 * No join is formed. After lookup the work is linear in the left row count.
 */
function attach(
  op: Op,
  right: Right,
  params: readonly P[],
  left: readonly P[],
  rightRows: readonly P[],
  xm: ExpressionWork,
  budget: RunBudget,
): Produced | typeof AMBIGUOUS {
  const k = keyed(op, right, params, left, rightRows, xm, budget);
  const vm = ExpressionWork.valueMeter(xm);
  const keyTy = right.root.ty;
  const requests: number[] = [];
  for (let i = 0; i < left.length; i += 1) {
    const g = findGroup(vm, keyTy, k.groupKeys, k.leftKeys[i]!, budget);
    if (g >= 0 && k.starts[g + 1]! - k.starts[g]! > 1) return AMBIGUOUS;
    requests.push(g);
  }
  const leftTy = (op.input as { of: Ty }).of;
  const rightTy = (right.input as { of: Ty }).of;
  let total = typeNodes(op.result) + 1;
  for (let i = 0; i < left.length; i += 1) {
    const position = attachedRight(k, requests[i]!);
    total += 2 + payloadNodes(leftTy, left[i]!);
    if (position !== null) total += payloadNodes(rightTy, rightRows[position]!);
    // In a program the smaller of 65,536 and the run's remaining shared result nodes.
    sizeLimit(total, budget.ceiling, budget.program);
  }
  const output: P[] = new Array(left.length);
  for (let i = 0; i < left.length; i += 1) {
    const position = attachedRight(k, requests[i]!);
    const a = payloadNodes(leftTy, left[i]!);
    let attached: P = NONE;
    let size = 2 + a;
    if (position !== null) {
      const b = rightRows[position]!;
      const some: Some = Object.freeze({ some: b });
      const optionSize = 1 + payloadNodes(rightTy, b);
      payloadCounts.set(some, optionSize);
      attached = some;
      size = 1 + a + optionSize;
    }
    const row: readonly P[] = Object.freeze([left[i]!, attached]);
    payloadCounts.set(row, size);
    ExpressionWork.attachment(xm);
    output[i] = row;
  }
  return finish(op, output, total, {
    ...k,
    ...NO_PAIRS,
    ...NO_EXPANSION,
    ...NO_UNION,
    requests: Object.freeze(requests),
    decisions: [],
    kept: [],
    contributors: [],
    right: rightRows,
  });
}

/**
 * docs/alg2/3-10-expand.md, "Check and run one expansion". The expression runs once per input
 * row in input order, and each selection is retained before the next row runs. A row of a
 * payload nodes that selects c elements adds c × (1 + a + d) + (s − 1) nodes to the result,
 * where s is the stored count of the selection with its outer Option, Set or List node and d is
 * one for a List: each emitted row is one record node, the whole input row, a position node for a
 * List and its element. None and an empty collection add nothing. The total starts at the result
 * type and one Set node, and the run stops at the first input that takes it past MAX_NODES,
 * before the next row runs and before any row exists. Only then does it allocate for the output
 * count and form the rows: in input order, then in Set order or ascending list position. That is
 * the order of the result Set, since a row compares by left first, the input rows are distinct
 * and ascending, and within one input the positions, or the Set elements, ascend and differ.
 * No comparison, sort or coalescing follows. Elements and input rows are reused, not copied.
 * One position Number per list position is built once per run and shared across inputs.
 * O(m) sizing work beyond the expression and O(m + p) rows, links and work to emit.
 */
function expand(op: Op, params: readonly P[], input: readonly P[], xm: ExpressionWork, budget: RunBudget): Produced {
  const rowTy = (op.input as { of: Ty }).of;
  const selection = rootOf(op).ty;
  const k = selection.k;
  const of = (selection as { of: Ty }).of;
  const d = k === LIST ? 1 : 0;
  const selected: P[] = [];
  let total = typeNodes(op.result) + 1;
  let count = 0;
  let longest = 0;
  for (let i = 0; i < input.length; i += 1) {
    const s = evaluate(rowEnv(params, input[i]!, xm, budget), rootOf(op));
    selected.push(s);
    const c = k === OPTION ? (s === NONE ? 0 : 1) : (s as readonly P[]).length;
    if (c === 0) continue;
    total += c * (1 + payloadNodes(rowTy, input[i]!) + d) + (payloadNodes(selection, s) - 1);
    sizeLimit(total, budget.ceiling, budget.program);
    count += c;
    if (c > longest) longest = c;
  }
  // The positions of the longest list, each an exact integer with denominator one.
  const positions: P[] = [];
  if (d === 1) {
    for (let j = 0; j < longest; j += 1) {
      const n = BigInt(j);
      positions.push(Object.freeze({ n, d: 1n, wn: width(n), wd: 1 }));
    }
  }
  const output: P[] = new Array(count);
  const origins: number[] = new Array(count);
  const bounds: number[] = [0];
  let j = 0;
  for (let i = 0; i < input.length; i += 1) {
    const left = input[i]!;
    const s = selected[i]!;
    const head = 1 + payloadNodes(rowTy, left) + d;
    const elements: readonly P[] = k === OPTION ? (s === NONE ? [] : [(s as Some).some]) : (s as readonly P[]);
    for (let e = 0; e < elements.length; e += 1) {
      const element = elements[e]!;
      const row: readonly P[] = Object.freeze(d === 1 ? [left, positions[e]!, element] : [left, element]);
      payloadCounts.set(row, head + payloadNodes(of, element));
      ExpressionWork.expansion(xm);
      output[j] = row;
      origins[j] = i;
      j += 1;
    }
    bounds.push(j);
  }
  return finish(op, output, total, {
    ...NO_MATCH,
    decisions: [],
    kept: [],
    contributors: [],
    selected: Object.freeze(selected),
    bounds: Object.freeze(bounds),
    origins: Object.freeze(origins),
    ...NO_UNION,
  });
}

/**
 * docs/alg2/3-59-union.md, "Combine two relations": one merge of the two checked inputs, each
 * already in chapter 01 order. Compare the two current whole rows once, emit the earlier and
 * advance that side; on equality emit the row once and advance both. Then append the remaining
 * tail with no comparison. The same rule holds when one operand fills both roles. Each comparison
 * is one whole-row comparison under the run's component allowance. Each distinct row is sized as
 * it is admitted, tail included, before the next comparison, so an excess stops with no partial
 * result: at most max(0, m + n − 1) comparisons and exactly m + n links. Rows are shared as they
 * are, never copied or re-encoded.
 */
function union(op: Op, left: readonly P[], right: readonly P[], xm: ExpressionWork, budget: RunBudget): Produced {
  const vm = ExpressionWork.valueMeter(xm);
  const rowTy = (op.input as { of: Ty }).of;
  const output: P[] = [];
  const fromLeft: number[] = [];
  const fromRight: number[] = [];
  let total = typeNodes(op.result) + 1;
  const admit = (row: P, l: number, r: number): void => {
    total += payloadNodes(rowTy, row);
    resultLimit(total);
    output.push(row);
    fromLeft.push(l);
    fromRight.push(r);
  };
  let i = 0;
  let j = 0;
  while (i < left.length && j < right.length) {
    const c = element(vm, rowTy, left[i]!, right[j]!, budget);
    if (c < 0) {
      admit(left[i]!, i, -1);
      i += 1;
    } else if (c > 0) {
      admit(right[j]!, -1, j);
      j += 1;
    } else {
      admit(left[i]!, i, j);
      i += 1;
      j += 1;
    }
  }
  for (; i < left.length; i += 1) admit(left[i]!, i, -1);
  for (; j < right.length; j += 1) admit(right[j]!, -1, j);
  return finish(op, output, total, {
    ...NO_MATCH,
    ...NO_EXPANSION,
    decisions: [],
    kept: [],
    contributors: [],
    right,
    fromLeft: Object.freeze(fromLeft),
    fromRight: Object.freeze(fromRight),
  });
}

/**
 * docs/alg2/3-61-reach.md, "Work and limits": the walk of 07 §5 over the checked seed and edge
 * rows, each already a Set. See the module comment above checkOperation for the phases and bounds.
 * Every typed comparison goes through element() under the run's component allowance; nothing
 * compares encoded bytes or object identity. Every loop below is linear in N = m + 2n or in the
 * vertices, except the merge sort.
 */
function walk(op: Op, seeds: readonly P[], edges: readonly P[], xm: ExpressionWork, budget: RunBudget): Produced {
  const vm = ExpressionWork.valueMeter(xm);
  const rowTy = (op.input as { of: Ty }).of;
  const T = (rowTy as { types: readonly Ty[] }).types[0]!;
  const m = seeds.length;
  const n = edges.length;
  const N = m + 2 * n;
  const reads = { n: 0 };
  const vertexAt = (p: number): P =>
    p < m ? (seeds[p] as readonly P[])[0]! : (edges[(p - m) >> 1] as readonly P[])[(p - m) & 1]!;
  // 1. Index: sort the positions by whole vertex, then group adjacent equal vertices.
  const sorted: number[] = new Array<number>(N);
  for (let p = 0; p < N; p += 1) sorted[p] = p;
  mergeSort(sorted, (a, b) => element(vm, T, vertexAt(a), vertexAt(b), budget));
  const ids = new Int32Array(N);
  /** The first position of each id in sorted order: a seed whenever the vertex is one. */
  const firsts: number[] = [];
  for (let k = 0; k < N; k += 1) {
    const p = sorted[k]!;
    if (k === 0 || element(vm, T, vertexAt(sorted[k - 1]!), vertexAt(p), budget) !== 0) firsts.push(p);
    ids[p] = firsts.length - 1;
  }
  const V = firsts.length;
  const sourceId = (e: number): number => {
    reads.n += 1;
    return ids[m + 2 * e]!;
  };
  const destinationId = (e: number): number => {
    reads.n += 1;
    return ids[m + 2 * e + 1]!;
  };
  // 2. Outgoing ranges by source id, each filled in edge order.
  const outStarts = new Int32Array(V + 1);
  for (let e = 0; e < n; e += 1) outStarts[sourceId(e) + 1]! += 1;
  for (let v = 0; v < V; v += 1) outStarts[v + 1]! += outStarts[v]!;
  const outgoing = new Int32Array(n);
  const fill = outStarts.slice(0, V);
  for (let e = 0; e < n; e += 1) outgoing[fill[sourceId(e)]!++] = e;
  // 3. Traverse: mark on enqueue, seeds in seed order, one iterative queue.
  const marked = new Uint8Array(V);
  const queue = new Int32Array(V);
  let tail = 0;
  for (let p = 0; p < m; p += 1) {
    const v = ids[p]!;
    if (marked[v] === 0) {
      marked[v] = 1;
      queue[tail++] = v;
    }
  }
  for (let head = 0; head < tail; head += 1) {
    const v = queue[head]!;
    ExpressionWork.vertexVisit(xm);
    for (let k = outStarts[v]!; k < outStarts[v + 1]!; k += 1) {
      ExpressionWork.edgeVisit(xm);
      const w = destinationId(outgoing[k]!);
      if (marked[w] === 0) {
        marked[w] = 1;
        queue[tail++] = w;
      }
    }
  }
  // 4. Size the whole output from stored sizes before any row exists: the type, the Set payload
  // node and per reached vertex its record and full vertex payload.
  let total = typeNodes(op.result) + 1;
  for (let v = 0; v < V; v += 1) {
    if (marked[v] === 0) continue;
    total += 1 + payloadNodes(T, vertexAt(firsts[v]!));
    resultLimit(total);
  }
  // 5. Rows in id order, which is typed order, and the links.
  const results = new Int32Array(V).fill(-1);
  const seedOf = new Int32Array(tail);
  const output: P[] = [];
  for (let v = 0; v < V; v += 1) {
    if (marked[v] === 0) continue;
    const first = firsts[v]!;
    results[v] = output.length;
    seedOf[output.length] = first < m ? first : -1;
    output.push(first < m ? seeds[first]! : Object.freeze([vertexAt(first)]) as readonly P[]);
  }
  const starts = new Int32Array(tail + 1);
  for (let e = 0; e < n; e += 1) if (marked[sourceId(e)] === 1) starts[results[destinationId(e)]! + 1]! += 1;
  for (let j = 0; j < tail; j += 1) starts[j + 1]! += starts[j]!;
  const incoming = new Int32Array(starts[tail]!);
  const next = starts.slice(0, tail);
  for (let e = 0; e < n; e += 1) if (marked[sourceId(e)] === 1) incoming[next[results[destinationId(e)]!]!++] = e;
  return finish(op, output, total, {
    ...NO_MATCH,
    ...NO_EXPANSION,
    ...NO_UNION,
    decisions: [],
    kept: [],
    contributors: [],
    right: edges,
    walk: Object.freeze({ m, n, ids, results, seeds: seedOf, starts, incoming, vertices: V, reads }),
  });
}

function finish(op: Op, output: P[], total: number, links: Links): Produced {
  const { payload, result } = resultSet(op.result, output, total);
  return { ...links, output: payload, result, resultNodes: total };
}
