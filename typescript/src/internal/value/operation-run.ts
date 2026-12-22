// Relation operation execution and row links: spec/alg2/07-relations.md §§1–6.

import { width } from "../../assertion.ts";
import {
  construct, LIST, NONE, OPTION, type P, payloadCounts, payloadNodes, sized, type Some, type Ty,
  typeNodes, type Value,
} from "./rep.ts";
import { ExpressionWork } from "./work.ts";
import {
  freshBudget, grow, nodeCeiling, type ProgramOccurrences, type RunBudget, sizeLimit,
} from "./budget.ts";
import { element } from "./order.ts";
import { at } from "./inspect.ts";
import {
  type Binding, type CheckedOperation, type ExpansionKind, type MatchMode, type Node, type Op,
  openOperation, opens, type OperationKind, operationNodes, type Right, rootOf,
} from "./plan.ts";
import { bindParameters, evaluate, presentBindings, rowEnv } from "./evaluate.ts";
import { findGroup, groupPositions, type KeyGroups, mergeSort, resultSet } from "./group.ts";

export type UnionSource = [role: "left" | "right", position: number];
export interface WalkSources { readonly seed: number | null; readonly edges: number[] }
export interface WalkStorage {
  readonly positions: number;
  readonly vertices: number;
  readonly reached: number;
  readonly incoming: number;
  readonly reads: number;
}
export type RunOperationResult =
  | { readonly ok: true; readonly run: OperationRun }
  | { readonly ok: false; readonly reason: "invalid-binding" }
  | { readonly ok: false; readonly reason: "ambiguous" };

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

export interface MatchStorage {
  readonly requests: number;
  readonly references: number;
  readonly groups: number;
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
  /** Right positions sorted by key then position; group g is starts[g]..starts[g + 1]. */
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

/** Vertex ids are assigned in typed order. Position p < m is seed p; m + 2e and m + 2e + 1 are edge e's from and to. */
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
  unionSources(position: number): UnionSource[] {
    const r = this.#ran;
    if (r.op.kind !== "union") throw new TypeError("not a union run");
    at(r.output, position);
    return unionSourcesAt(r, position);
  }
  walkSeed(position: number): number {
    const w = this.#walked();
    if (!Number.isSafeInteger(position) || position < 0 || position >= w.m) throw new RangeError("no such position");
    return w.results[w.ids[position]!]!;
  }
  walkSources(position: number): WalkSources {
    const w = this.#walked();
    at(this.#ran.output, position);
    return walkSourcesAt(w, position);
  }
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
  const bound = bindParameters(bindings, op.decls, meter, sparse ? operationNodes(op) : undefined);
  if (bound === undefined) return { ok: false, reason: "invalid-binding" };
  const { params, values } = bound;
  const input = params[op.at] as readonly P[];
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
    const result = execute(op, keyed(op, op.right, params, input, right, meter, budget), budget, meter);
    if (result === AMBIGUOUS) return { ok: false, reason: "ambiguous" };
    ran = result;
  } else {
    const execute = op.kind === "where" ? where : op.kind === "expand" ? expand : project;
    ran = execute(op, params, input, meter, budget);
  }
  if (shared !== undefined) shared.nodes -= ran.resultNodes;
  return {
    ok: true,
    run: makeRun(Object.freeze({ ...ran, op, operation, values, input })),
  };
}

type Produced = Omit<Ran, "op" | "operation" | "values" | "input">;
type Links = Omit<Produced, "result" | "output" | "resultNodes">;
/** The link fields of a run that keeps none. Each kind replaces the ones it keeps. */
const NONE_KEPT: readonly never[] = Object.freeze([]);
const NO_LINKS: Links = Object.freeze({
  decisions: NONE_KEPT, kept: NONE_KEPT, contributors: NONE_KEPT,
  right: NONE_KEPT, leftKeys: NONE_KEPT, groupKeys: NONE_KEPT, sorted: NONE_KEPT, starts: NONE_KEPT, requests: NONE_KEPT,
  pairLeft: NONE_KEPT, pairRight: NONE_KEPT,
  selected: NONE_KEPT, bounds: NONE_KEPT, origins: NONE_KEPT,
  fromLeft: NONE_KEPT, fromRight: NONE_KEPT,
});

/** Sizes each kept row before deciding the next so a node-limit stop leaves later rows undecided (spec/alg2/07-relations.md §6). */
function keepRows(op: Op, rows: readonly P[], budget: RunBudget, decide: (i: number) => boolean) {
  const rowTy = (op.input as { of: Ty }).of;
  const decisions: boolean[] = [];
  const kept: number[] = [];
  const output: P[] = [];
  let total = typeNodes(op.result) + 1;
  for (let i = 0; i < rows.length; i += 1) {
    const keep = decide(i);
    decisions.push(keep);
    if (!keep) continue;
    total = grow(total, payloadNodes(rowTy, rows[i]!), budget);
    kept.push(i);
    output.push(rows[i]!);
  }
  return { output, total, links: { decisions: Object.freeze(decisions), kept: Object.freeze(kept) } };
}

/** One expression on every row in order, each result retained before the next row runs. */
export function evaluateRows(root: Node, params: readonly P[], rows: readonly P[], xm: ExpressionWork, budget: RunBudget): P[] {
  const out: P[] = [];
  for (const row of rows) out.push(evaluate(rowEnv(params, row, xm, budget), root));
  return out;
}

function where(op: Op, params: readonly P[], input: readonly P[], xm: ExpressionWork, budget: RunBudget): Produced {
  const { output, total, links } = keepRows(op, input, budget, (i) => evaluate(rowEnv(params, input[i]!, xm, budget), rootOf(op)) === true);
  return finish(op, output, total, links);
}

function project(op: Op, params: readonly P[], input: readonly P[], xm: ExpressionWork, budget: RunBudget): Produced {
  const rows = evaluateRows(rootOf(op), params, input, xm, budget);
  const { output, contributors, total } = coalesce(rootOf(op).ty, op.result, rows, xm, budget);
  return finish(op, output, total, { contributors });
}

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
    total = grow(total, payloadNodes(rowTy, rows[i]!), budget);
    output.push(rows[i]!);
    contributors.push([i]);
  }
  return { output, contributors: Object.freeze(contributors.map((group) => Object.freeze(group))), total };
}

interface Keyed extends KeyGroups {
  readonly leftKeys: readonly P[];
}
/** The two sides of a match, join or attach after grouping, and the lookup of one left row's group. */
interface Sides {
  readonly left: readonly P[];
  readonly right: readonly P[];
  readonly leftTy: Ty;
  readonly rightTy: Ty;
  readonly index: Keyed;
  /** The group of left row i, or -1. */
  readonly find: (i: number) => number;
}

function keyed(
  op: Op,
  { root, input }: Right,
  params: readonly P[],
  left: readonly P[],
  right: readonly P[],
  xm: ExpressionWork,
  budget: RunBudget,
): Sides {
  const vm = ExpressionWork.valueMeter(xm);
  const leftKeys = evaluateRows(rootOf(op), params, left, xm, budget);
  const groups = groupPositions(vm, root.ty, evaluateRows(root, params, right, xm, budget), budget);
  return {
    left, right, leftTy: (op.input as { of: Ty }).of, rightTy: (input as { of: Ty }).of,
    index: { leftKeys: Object.freeze(leftKeys), ...groups },
    find: (i) => findGroup(vm, root.ty, groups.groupKeys, leftKeys[i]!, budget),
  };
}

function match(op: Op, { left, right, index, find }: Sides, budget: RunBudget): Produced {
  const present = op.right!.mode === "present";
  const requests: number[] = [];
  const { output, total, links } = keepRows(op, left, budget, (i) => {
    const g = find(i);
    requests.push(g);
    return (g >= 0) === present;
  });
  return finish(op, output, total, { ...index, ...links, right, requests: Object.freeze(requests) });
}

/** Emits pairs in ascending left then right input order, which is already Set order so no sort or deduplication follows. */
function join(op: Op, { left, right, leftTy, rightTy, index: k, find }: Sides, budget: RunBudget, xm: ExpressionWork): Produced {
  const requests = left.map((_, i) => find(i));
  // The payload nodes of each group, summed over every row of the group.
  const weights: number[] = [];
  for (let g = 0; g + 1 < k.starts.length; g += 1) {
    let w = 0;
    for (let s = k.starts[g]!; s < k.starts[g + 1]!; s += 1) w += payloadNodes(rightTy, right[k.sorted[s]!]!);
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
    total = grow(total, size * (1 + payloadNodes(leftTy, left[i]!)) + weights[g]!, budget);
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
      output[j] = sized([left[i]!, right[r]!], 1 + a + payloadNodes(rightTy, right[r]!));
      ExpressionWork.pair(xm);
      pairLeft[j] = i;
      pairRight[j] = r;
      j += 1;
    }
  }
  return finish(op, output, total, {
    ...k, right, requests: Object.freeze(requests), pairLeft: Object.freeze(pairLeft), pairRight: Object.freeze(pairRight),
  });
}

const AMBIGUOUS = Symbol("ambiguous");

/** Right rows are distinct (Set), so a group of size >= 2 is ambiguous. Emits in left order, which is already Set order. */
function attach(
  op: Op,
  { left, right, leftTy, rightTy, index: k, find }: Sides,
  budget: RunBudget,
  xm: ExpressionWork,
): Produced | typeof AMBIGUOUS {
  const requests: number[] = [];
  for (let i = 0; i < left.length; i += 1) {
    const g = find(i);
    if (g >= 0 && k.starts[g + 1]! - k.starts[g]! > 1) return AMBIGUOUS;
    requests.push(g);
  }
  let total = typeNodes(op.result) + 1;
  for (let i = 0; i < left.length; i += 1) {
    const position = attachedRight(k, requests[i]!);
    const b = position === null ? 0 : payloadNodes(rightTy, right[position]!);
    total = grow(total, 2 + payloadNodes(leftTy, left[i]!) + b, budget);
  }
  const output: P[] = new Array(left.length);
  for (let i = 0; i < left.length; i += 1) {
    const position = attachedRight(k, requests[i]!);
    const a = payloadNodes(leftTy, left[i]!);
    if (position === null) {
      output[i] = sized([left[i]!, NONE], 2 + a);
    } else {
      const some = sized({ some: right[position]! }, 1 + payloadNodes(rightTy, right[position]!));
      output[i] = sized([left[i]!, some], 1 + a + payloadCounts.get(some)!);
    }
    ExpressionWork.attachment(xm);
  }
  return finish(op, output, total, { ...k, right, requests: Object.freeze(requests) });
}

/** Emits in input order then Set order or ascending list position, which is already Set order so no sort or coalescing follows. */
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
    total = grow(total, c * (1 + payloadNodes(rowTy, input[i]!) + d) + (payloadNodes(selection, s) - 1), budget);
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
      output[j] = sized(d === 1 ? [left, positions[e]!, element] : [left, element], head + payloadNodes(of, element));
      ExpressionWork.expansion(xm);
      origins[j] = i;
      j += 1;
    }
    bounds.push(j);
  }
  return finish(op, output, total, {
    selected: Object.freeze(selected), bounds: Object.freeze(bounds), origins: Object.freeze(origins),
  });
}

function union(op: Op, left: readonly P[], right: readonly P[], xm: ExpressionWork, budget: RunBudget): Produced {
  const vm = ExpressionWork.valueMeter(xm);
  const rowTy = (op.input as { of: Ty }).of;
  const output: P[] = [];
  const fromLeft: number[] = [];
  const fromRight: number[] = [];
  let total = typeNodes(op.result) + 1;
  const admit = (row: P, l: number, r: number): void => {
    total = grow(total, payloadNodes(rowTy, row), budget);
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
  return finish(op, output, total, { right, fromLeft: Object.freeze(fromLeft), fromRight: Object.freeze(fromRight) });
}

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
    total = grow(total, 1 + payloadNodes(T, vertexAt(firsts[v]!)), budget);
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
    right: edges,
    walk: Object.freeze({ m, n, ids, results, seeds: seedOf, starts, incoming, vertices: V, reads }),
  });
}

function finish(op: Op, output: P[], total: number, links: Partial<Links>): Produced {
  const { payload, result } = resultSet(op.result, output, total);
  return { ...NO_LINKS, ...links, output: payload, result, resultNodes: total };
}
