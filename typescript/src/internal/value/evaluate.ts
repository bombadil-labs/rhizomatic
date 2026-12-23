// Parameter binding and row expression evaluation: spec/alg2/07-relations.md §1.

import { width } from "../assertion.ts";
import { Budget, freshBudget, type Limits } from "../budget.ts";
import {
  type Byt, construct, type Int, NONE, type Num, type Occ, open, type P, payloadNodes, sized,
  type Some, type Tgt, type Ty, type Value,
} from "./rep.ts";
import { element, findName, hasPrefix, typeEqual } from "./order.ts";
import { contains } from "./inspect.ts";
import {
  type Binding, type CheckedExpression, type Declarations, type Node, openExpression, X_ADD,
  X_ADDRESS, X_AND, X_CASE, X_COMPARE, X_DIV, X_ELAPSED, X_EXTRACT, X_FIELD, X_IF, X_INJECT, X_IS,
  X_LIST, X_LITERAL, X_LOCAL, X_MEDIA, X_MEMBER, X_MUL, X_NONE, X_NOT, X_OCCURRENCE, X_OCTETS, X_OR,
  X_PARAM, X_PREFIX, X_RECORD, X_ROW, X_RULE_SITE, X_SET, X_SOME, X_SUB,
} from "./plan.ts";
import { OCTET_NUMBERS, type RunExpressionResult } from "./expression.ts";

export function runExpression(
  expression: CheckedExpression,
  row: Value | undefined,
  bindings: readonly Binding[],
  limits?: Limits,
): RunExpressionResult {
  return runProgramExpression(expression, row, bindings, freshBudget(limits));
}

export function runProgramExpression(
  expression: CheckedExpression,
  row: Value | undefined,
  bindings: readonly Binding[],
  budget: Budget,
  sparse = false,
): RunExpressionResult {
  const { root, row: rowTy, decls } = openExpression(expression);
  const current = row === undefined ? undefined : open(row);
  const refused = { ok: false, reason: "invalid-binding" } as const;
  const supplied = readBindings(bindings, decls);
  if (supplied === undefined) return refused;
  if ((rowTy === undefined) !== (current === undefined)) return refused;
  if (rowTy !== undefined && !typeEqual(rowTy, current!.type, budget)) return refused;
  const params = placeBindings(decls, supplied, undefined, sparse ? [root] : undefined);
  if (params === undefined) return refused;
  const env: Env = { row: current?.payload, params, locals: [], budget };
  return { ok: true, value: construct(root.ty, evaluate(env, root)) };
}

/** One supplied binding, opened: its name, the caller's immutable Value, its type and payload. */
interface Supplied { readonly name: string; readonly value: Value; readonly type: Ty; readonly payload: P }

export function readBindings(bindings: unknown, decls: Declarations): readonly Supplied[] | undefined {
  if (!Array.isArray(bindings)) throw new TypeError("bindings must be a sequence of [name, Value]");
  const count: number = bindings.length;
  if (!Number.isSafeInteger(count) || count < 0 || count > decls.names.length) return undefined;
  let malformed = false;
  const supplied: Supplied[] = [];
  for (let i = 0; i < count; i += 1) {
    const entry: unknown = bindings[i];
    if (!Array.isArray(entry) || entry.length !== 2) {
      malformed = true;
      continue;
    }
    const name: unknown = entry[0];
    const value: unknown = entry[1];
    const opened = open(value);
    if (typeof name !== "string") malformed = true;
    else supplied.push({ name, value: value as Value, ...opened });
  }
  return malformed ? undefined : supplied;
}

/** Places bindings by declaration position; with `reads` (sparse root calculation), unreferenced declarations stay unbound as holes. */
export function placeBindings(
  decls: Declarations,
  supplied: readonly Supplied[],
  values?: Value[],
  reads?: readonly Node[],
): readonly P[] | undefined {
  const params: (P | undefined)[] = new Array(decls.names.length).fill(undefined);
  const placed = new Uint8Array(decls.names.length);
  for (const s of supplied) {
    const at = findName(decls.names, s.name);
    if (at < 0 || placed[at] === 1) return undefined;
    if (!typeEqual(decls.types[at]!, s.type)) return undefined;
    params[at] = s.payload;
    placed[at] = 1;
    if (values !== undefined) values[at] = s.value;
  }
  if (supplied.length === decls.names.length) return params as readonly P[];
  if (reads === undefined) return undefined;
  // Every parameter reference of the item, wherever it sits, must be bound.
  const stack: Node[] = [...reads];
  while (stack.length > 0) {
    const n = stack.pop()!;
    if (n.op === X_PARAM && placed[n.at] !== 1) return undefined;
    for (const k of n.kids) stack.push(k);
  }
  return params as readonly P[];
}

/** Both steps for a run: the payloads and the caller's Values, each by declaration position. */
export function bindParameters(
  bindings: unknown, decls: Declarations, reads?: readonly Node[],
): { readonly params: readonly P[]; readonly values: readonly Value[] } | undefined {
  const supplied = readBindings(bindings, decls);
  if (supplied === undefined) return undefined;
  const values: Value[] = new Array(decls.names.length);
  const params = placeBindings(decls, supplied, values, reads);
  return params === undefined ? undefined : { params, values: Object.freeze(values) };
}

/** The bound entries of a run in name order, skipping a declaration a sparse binding left unbound. */
export function presentBindings(names: readonly string[], values: readonly Value[]): [string, Value][] {
  const out: [string, Value][] = [];
  for (let i = 0; i < names.length; i += 1) if (Object.hasOwn(values, i)) out.push([names[i]!, values[i]!]);
  return out;
}

export interface Env {
  readonly row: P | undefined;
  readonly params: readonly P[];
  /** Payloads bound by the enclosing Some arms of this run, outermost first. */
  readonly locals: P[];
  readonly budget: Budget;
  /** In a test of a correction rule, whether each of its sites has a witness. */
  readonly matches?: readonly boolean[];
  readonly trace?: Map<Node, Traced>;
}

/** Count a new wrapper's type and payload nodes before it exists. Its operand's count is known. */
function wrapped(env: Env, n: Node, operand: number): number {
  const total = n.size + 1 + operand;
  env.budget.checkValueNodes(total, "constructed value");
  return total;
}

/** Some over a payload whose count is known, counted by wrapped before it exists. */
function someOf(env: Env, n: Node, some: P, operand: number): Some {
  const total = wrapped(env, n, operand);
  return sized({ some }, total - n.size);
}

/** A new container of `total` counted nodes, its type nodes included. */
function built(n: Node, payload: P[], total: number): readonly P[] {
  return sized(payload, total - n.size);
}

function octetList(env: Env, n: Node, b: Byt): readonly P[] {
  const contents = b.contents;
  const count = contents.length;
  const total = n.size + 1 + count;
  env.budget.checkValueNodes(total, "constructed value");
  env.budget.step(count);
  const out: P[] = [];
  for (let i = 0; i < count; i += 1) out.push(OCTET_NUMBERS[contents[i]!]!);
  return built(n, out, total);
}

export function evaluate(env: Env, n: Node): P {
  const budget = env.budget;
  budget.step(1);
  switch (n.op) {
    case X_LITERAL:
      return n.p;
    case X_ROW:
      return env.row!;
    case X_PARAM:
      return env.params[n.at]!;
    case X_FIELD:
      return (evaluate(env, n.kids[0]!) as readonly P[])[n.at]!;
    case X_ADDRESS: {
      const o = evaluate(env, n.kids[0]!) as Occ;
      if (n.at === 0) return o.address;
      return Object.freeze({ n: o.position.z, d: 1n, wn: o.position.w, wd: 1 });
    }
    case X_MEDIA:
      return (evaluate(env, n.kids[0]!) as Byt).media;
    case X_OCTETS:
      return octetList(env, n, evaluate(env, n.kids[0]!) as Byt);
    case X_RECORD: {
      // Count the new type and payload before the result exists. Each operand's count is
      // already known, so a repeated subtree is counted per appearance without a walk.
      let total = n.size + 1;
      const out: P[] = [];
      for (const kid of n.kids) {
        const p = evaluate(env, kid);
        total += payloadNodes(kid.ty, p);
        budget.checkValueNodes(total, "constructed value");
        out.push(p);
      }
      return built(n, out, total);
    }
    case X_COMPARE: {
      const [left, right] = n.kids as [Node, Node];
      const a = evaluate(env, left);
      const b = evaluate(env, right);
      const c = element(left.ty, a, b, budget);
      switch (n.at) {
        case 0: return c === 0;
        case 1: return c !== 0;
        case 2: return c < 0;
        case 3: return c <= 0;
        case 4: return c > 0;
        default: return c >= 0;
      }
    }
    case X_MEMBER: {
      const [left, right] = n.kids as [Node, Node];
      const x = evaluate(env, left);
      const items = evaluate(env, right) as readonly P[];
      return contains(left.ty, x, items, budget);
    }
    case X_PREFIX: {
      const e = evaluate(env, n.kids[0]!) as string;
      const f = evaluate(env, n.kids[1]!) as string;
      budget.step(1);
      return hasPrefix(e, f, budget);
    }
    case X_OCCURRENCE: {
      const r = evaluate(env, n.kids[0]!) as Uint8Array;
      const x = evaluate(env, n.kids[1]!) as Num;
      if (x.d !== 1n || x.n < 0n) {
        wrapped(env, n, 0);
        return NONE;
      }
      const total = wrapped(env, n, 1);
      return sized({ some: Object.freeze({ address: r, position: Object.freeze({ z: x.n, w: x.wn }) }) }, total - n.size);
    }
    case X_NOT:
      return !evaluate(env, n.kids[0]!);
    case X_AND:
      return evaluate(env, n.kids[0]!) === true && evaluate(env, n.kids[1]!) === true;
    case X_OR:
      return evaluate(env, n.kids[0]!) === true || evaluate(env, n.kids[1]!) === true;
    case X_IF:
      return evaluate(env, n.kids[0]!) === true ? evaluate(env, n.kids[1]!) : evaluate(env, n.kids[2]!);
    case X_INJECT: {
      const p = evaluate(env, n.kids[0]!);
      wrapped(env, n, 0);
      return Object.freeze({ v: n.at, p });
    }
    case X_IS:
      return (evaluate(env, n.kids[0]!) as Tgt).v === n.at;
    case X_EXTRACT: {
      const t = evaluate(env, n.kids[0]!) as Tgt;
      if (t.v !== n.at) {
        wrapped(env, n, 0);
        return NONE;
      }
      return someOf(env, n, t.p, 1);
    }
    case X_NONE:
      wrapped(env, n, 0);
      return NONE;
    case X_SOME: {
      const kid = n.kids[0]!;
      const p = evaluate(env, kid);
      return someOf(env, n, p, payloadNodes(kid.ty, p));
    }
    case X_CASE: {
      // Evaluate the option once. None is the one absent payload: Some(false) and Some("") are present.
      const option = evaluate(env, n.kids[0]!);
      if (option === NONE) return evaluate(env, n.kids[1]!);
      env.locals.push((option as Some).some);
      const out = evaluate(env, n.kids[2]!);
      env.locals.pop();
      return out;
    }
    case X_LOCAL:
      return env.locals[n.at]!;
    case X_MUL: {
      // Each operand exactly once, left then right, even when the left is zero.
      const a = evaluate(env, n.kids[0]!) as Num;
      const b = evaluate(env, n.kids[1]!) as Num;
      return product(env, a, b);
    }
    case X_ADD:
    case X_SUB: {
      // Each operand exactly once, left then right. Subtract the right from the left.
      const a = evaluate(env, n.kids[0]!) as Num;
      const b = evaluate(env, n.kids[1]!) as Num;
      return sum(env, a, b, n.op === X_SUB);
    }
    case X_DIV: {
      const a = evaluate(env, n.kids[0]!) as Num;
      const b = evaluate(env, n.kids[1]!) as Num;
      const q = quotient(env, a, b);
      if (q === undefined) {
        wrapped(env, n, 0);
        return NONE;
      }
      return someOf(env, n, q, 1);
    }
    case X_ELAPSED: {
      const a = evaluate(env, n.kids[0]!) as Int;
      const b = evaluate(env, n.kids[1]!) as Int;
      return elapsed(env, a, b);
    }
    case X_RULE_SITE:
      // One leaf. Its predicate already ran on every entry of its input before this test.
      return env.matches![n.at]!;
    case X_LIST: {
      // Each item once, left to right. Its payload counts at once, every copy included, and an
      // excess stops before the next item runs.
      const of = (n.ty as { of: Ty }).of;
      let total = n.size + 1;
      budget.checkValueNodes(total, "constructed value");
      const out: P[] = [];
      for (const kid of n.kids) {
        const p = evaluate(env, kid);
        total += payloadNodes(of, p);
        budget.checkValueNodes(total, "constructed value");
        out.push(p);
      }
      const payload = built(n, out, total);
      if (env.trace !== undefined) env.trace.set(n, listLinks(payload, out.length));
      return payload;
    }
    case X_SET: {
      const of = (n.ty as { of: Ty }).of;
      const items: P[] = [];
      for (const kid of n.kids) items.push(evaluate(env, kid));
      const merged = mergeItems(of, items, budget);
      let total = n.size + 1;
      budget.checkValueNodes(total, "constructed value");
      for (const e of merged.elements) {
        total += payloadNodes(of, e);
        budget.checkValueNodes(total, "constructed value");
      }
      const payload = built(n, merged.elements, total);
      if (env.trace !== undefined) env.trace.set(n, setLinks(payload, merged));
      return payload;
    }
    default:
      throw new Error("unreachable expression code");
  }
}

/** One group of equal Set items during a merge: its element and a chain of item positions. */
interface ItemGroup {
  readonly p: P;
  readonly head: number;
  tail: number;
}

/** A merged Set: distinct elements in order, and the item positions of each as a chain. */
interface MergedItems {
  readonly elements: P[];
  readonly groups: readonly ItemGroup[];
  /** The next item position in a chain, or -1. */
  readonly next: Int32Array;
}

/** Top-down merge combining equal heads with left positions before right, preserving written item order in at most n⌈log₂ n⌉ - 2^h + 1 comparisons. */
function mergeItems(of: Ty, items: readonly P[], budget: Budget): MergedItems {
  const next = new Int32Array(items.length).fill(-1);
  const merge = (lo: number, hi: number): ItemGroup[] => {
    if (hi - lo === 0) return [];
    if (hi - lo === 1) return [{ p: items[lo]!, head: lo, tail: lo }];
    const mid = lo + Math.floor((hi - lo) / 2);
    const left = merge(lo, mid);
    const right = merge(mid, hi);
    const out: ItemGroup[] = [];
    let i = 0;
    let j = 0;
    while (i < left.length && j < right.length) {
      const x = left[i]!;
      const y = right[j]!;
      const c = element(of, x.p, y.p, budget);
      if (c < 0) {
        out.push(x);
        i += 1;
      } else if (c > 0) {
        out.push(y);
        j += 1;
      } else {
        next[x.tail] = y.head;
        x.tail = y.tail;
        out.push(x);
        i += 1;
        j += 1;
      }
    }
    while (i < left.length) out.push(left[i++]!);
    while (j < right.length) out.push(right[j++]!);
    return out;
  };
  const groups = merge(0, items.length);
  return { elements: groups.map((g) => g.p), groups, next };
}

export interface Traced {
  readonly payload: readonly P[];
  readonly elementOf: Int32Array;
  readonly starts: Int32Array;
  readonly positions: Int32Array;
}

function listLinks(payload: readonly P[], n: number): Traced {
  const elementOf = new Int32Array(n);
  const starts = new Int32Array(n + 1);
  const positions = new Int32Array(n);
  for (let i = 0; i < n; i += 1) {
    elementOf[i] = i;
    starts[i + 1] = i + 1;
    positions[i] = i;
  }
  return { payload, elementOf, starts, positions };
}

function setLinks(payload: readonly P[], merged: MergedItems): Traced {
  const n = merged.next.length;
  const elementOf = new Int32Array(n);
  const starts = new Int32Array(merged.groups.length + 1);
  const positions = new Int32Array(n);
  let k = 0;
  for (let e = 0; e < merged.groups.length; e += 1) {
    starts[e] = k;
    for (let i = merged.groups[e]!.head; i >= 0; i = merged.next[i]!) {
      elementOf[i] = e;
      positions[k++] = i;
    }
  }
  starts[merged.groups.length] = k;
  return { payload, elementOf, starts, positions };
}

/** Checked Number widths are <= 2^20 so charge formulas stay exact in binary64; non-safe results exceed 2^53 and exceed any allowance. */
function reserve(env: Env, charge: number): void {
  env.budget.spendArithmetic(charge);
}

/** n/d reduced, with d positive and nonzero on entry: zero becomes 0/1. Stores actual widths. */
function reduced(n: bigint, d: bigint): Num {
  let g = n < 0n ? -n : n;
  let h = d;
  while (h !== 0n) [g, h] = [h, g % h];
  // g > 0, since d is positive. For a zero numerator g is d: 0/1.
  n /= g;
  d /= g;
  return Object.freeze({ n, d, wn: width(n), wd: width(d) });
}

function product(env: Env, x: Num, y: Num): Num {
  const a = x.wn;
  const b = x.wd;
  const c = y.wn;
  const d = y.wd;
  const charge = a * c + b * d + (a + c) * (b + d);
  reserve(env, charge);
  return reduced(x.n * y.n, x.d * y.d);
}

export function sum(env: Env, x: Num, y: Num, subtract: boolean): Num {
  const a = x.wn;
  const b = x.wd;
  const c = y.wn;
  const d = y.wd;
  const w = Math.max(a + d, b + c) + 1;
  reserve(env, a * d + b * c + b * d + w + w * (b + d));
  const left = x.n * y.d;
  const right = y.n * x.d;
  return reduced(subtract ? left - right : left + right, x.d * y.d);
}

export function quotient(env: Env, x: Num, y: Num): Num | undefined {
  if (y.n === 0n) {
    reserve(env, 1);
    return undefined;
  }
  const a = x.wn;
  const b = x.wd;
  const c = y.wn;
  const d = y.wd;
  reserve(env, a * d + b * c + (a + d) * (b + c));
  let n = x.n * y.d;
  let m = x.d * y.n;
  if (m < 0n) {
    n = -n;
    m = -m;
  }
  return reduced(n, m);
}

/** Time minus Time yields exact microseconds as a Number (spec/alg2/01-values.md §1). */
function elapsed(env: Env, x: Int, y: Int): Num {
  reserve(env, Math.max(x.w, y.w) + 1);
  const n = x.z - y.z;
  return Object.freeze({ n, d: 1n, wn: width(n), wd: 1 });
}

export function rowEnv(params: readonly P[], row: P, budget: Budget): Env {
  return { row, params, locals: [], budget };
}
