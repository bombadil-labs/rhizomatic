// Binds parameters and evaluates checked row expressions: spec/alg2/07-relations.md §1.

import { width } from "../../assertion.ts";
import { ExecutionLimit } from "../../restricted.ts";
import { MAX_ARITHMETIC_UNITS, MAX_OPERATION_STEPS } from "../limits.ts";
import {
  type Byt, construct, type Int, NONE, type Num, type Occ, open, type P, payloadNodes, sized,
  type Some, type Tgt, type Ty, type Value,
} from "./rep.ts";
import { ExpressionWork, ValueWork } from "./work.ts";
import {
  type ArithmeticBudget, checkedSize, type Comparisons, freshArithmetic, MAX_CONVERSION_OCTETS,
  MAX_SET_COMPONENTS, type ProgramOccurrences, type RunBudget,
} from "./budget.ts";
import { element, findName, hasPrefix, spendComponent, typeEqual } from "./order.ts";
import { contains } from "./inspect.ts";
import {
  type Binding, type CheckedExpression, type Declarations, type Node, openExpression, X_ADD,
  X_ADDRESS, X_AND, X_CASE, X_COMPARE, X_DIV, X_ELAPSED, X_EXTRACT, X_FIELD, X_IF, X_INJECT, X_IS,
  X_LIST, X_LITERAL, X_LOCAL, X_MEDIA, X_MEMBER, X_MUL, X_NONE, X_NOT, X_OCCURRENCE, X_OCTETS, X_OR,
  X_PARAM, X_PREFIX, X_RECORD, X_ROW, X_RULE_SITE, X_SET, X_SOME, X_SUB,
} from "./plan.ts";
import { OCTET_NUMBERS, type RunExpressionResult } from "./expression.ts";

/**
 * Runs a checked expression (docs/alg2/3-3-row-keys.md, "Check, then run"). Refuse an excessive
 * binding count before reading entries. A forged handle encountered during binding throws TypeError.
 * Check the current row and every binding against the whole declared type. A missing, extra, duplicate, malformed
 * or mistyped binding, or a missing or extra current row, gives invalid-binding before any
 * evaluation. Evaluation is left to right. `and`, `or` and `if` evaluate only what they need. A List
 * or Set constructor runs each reached item once, left to right, and a Set then merges the results
 * (docs/alg2/3-52-collection-items.md, "Local costs") under one MAX_SET_COMPONENTS allowance shared by
 * every Set of the call.
 * `add`, `sub`, `mul` and `div` evaluate both operands, left then right, a zero included, under one
 * fresh allowance of MAX_ARITHMETIC_UNITS for this call shared by all four tags. Only Set
 * construction has a component allowance here.
 * A local limit throws ExecutionLimit without a value. Host errors propagate.
 */
export function runExpression(
  expression: CheckedExpression,
  row: Value | undefined,
  bindings: readonly Binding[],
  meter: ExpressionWork = new ExpressionWork(),
): RunExpressionResult {
  return runProgramExpression(expression, row, bindings, meter, undefined);
}

export function runProgramExpression(
  expression: CheckedExpression,
  row: Value | undefined,
  bindings: readonly Binding[],
  meter: ExpressionWork,
  program: ProgramOccurrences | undefined,
  sparse = false,
): RunExpressionResult {
  const { root, row: rowTy, decls } = openExpression(expression);
  if (!(meter instanceof ExpressionWork)) throw new TypeError("the meter must be an ExpressionWork");
  const vm = ExpressionWork.valueMeter(meter);
  const current = row === undefined ? undefined : open(row);
  const refused = { ok: false, reason: "invalid-binding" } as const;
  const supplied = readBindings(bindings, decls);
  if (supplied === undefined) return refused;
  if ((rowTy === undefined) !== (current === undefined)) return refused;
  if (rowTy !== undefined && !typeEqual(vm, rowTy, current!.type)) return refused;
  const params = placeBindings(vm, meter, decls, supplied, undefined, sparse ? [root] : undefined);
  if (params === undefined) return refused;
  // A root expression has separate allowances for arithmetic and Set construction.
  const env: Env = {
    row: current?.payload, params, locals: [], xm: meter, budget: undefined, arithmetic: freshArithmetic(program),
    sets: { components: MAX_SET_COMPONENTS, sets: true },
  };
  return { ok: true, value: construct(root.ty, evaluate(env, root)) };
}

/** One supplied binding, opened: its name, the caller's immutable Value, its type and payload. */
interface Supplied { readonly name: string; readonly value: Value; readonly type: Ty; readonly payload: P }

/**
 * Read each binding entry once. More entries than declarations always holds an extra or a
 * duplicate binding, so that count refuses before any entry is read. A forged Value throws
 * TypeError. A malformed entry refuses once every entry has been read.
 */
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

/** Each supplied binding by declaration position, every one checked against its whole declared
 * type, or undefined for an unknown, duplicate, mistyped or missing binding. With `reads` (only
 * the sparse root of a Basis calculation, docs/alg2/4-12-calculation.md) a declaration may stay
 * unbound, but only when no node of `reads` refers to it; its position then stays a hole. */
export function placeBindings(
  vm: ValueWork,
  xm: ExpressionWork,
  decls: Declarations,
  supplied: readonly Supplied[],
  values?: Value[],
  reads?: readonly Node[],
): readonly P[] | undefined {
  const params: (P | undefined)[] = new Array(decls.names.length).fill(undefined);
  const placed = new Uint8Array(decls.names.length);
  for (const s of supplied) {
    const at = findName(vm, decls.names, s.name, xm);
    if (at < 0 || placed[at] === 1) return undefined;
    if (!typeEqual(vm, decls.types[at]!, s.type)) return undefined;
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
    ExpressionWork.lookup(xm);
    if (n.op === X_PARAM && placed[n.at] !== 1) return undefined;
    for (const k of n.kids) stack.push(k);
  }
  return params as readonly P[];
}

/** Both steps for a run: the payloads and the caller's Values, each by declaration position. */
export function bindParameters(
  bindings: unknown, decls: Declarations, xm: ExpressionWork, reads?: readonly Node[],
): { readonly params: readonly P[]; readonly values: readonly Value[] } | undefined {
  // A forged meter throws here, before any binding is read.
  const vm = ExpressionWork.valueMeter(xm);
  const supplied = readBindings(bindings, decls);
  if (supplied === undefined) return undefined;
  const values: Value[] = new Array(decls.names.length);
  const params = placeBindings(vm, xm, decls, supplied, values, reads);
  return params === undefined ? undefined : { params, values: Object.freeze(values) };
}

/** The bound entries of a run in name order, skipping a declaration a sparse binding left unbound. */
export function presentBindings(names: readonly string[], values: readonly Value[]): [string, Value][] {
  const out: [string, Value][] = [];
  for (let i = 0; i < names.length; i += 1) if (Object.hasOwn(values, i)) out.push([names[i]!, values[i]!]);
  return out;
}

/**
 * Arithmetic units per public run of an expression, operation, values item or summary, inclusive
 * (docs/alg2/3-12-product.md, "Local multiplication allowance", extended to all four arithmetic
 * tags by docs/alg2/3-13-sensors.md, "Local allowance"). Every `add`, `sub`, `mul` and `div` of the
 * call draws on it, across nested expressions, rows, both sides of a keyed operation and every
 * root of values. A separate call starts afresh, even on the same meter.
 */
export { MAX_ARITHMETIC_UNITS };
/** The same allowance under its 3.12 name. Products share it with the other three tags. */
export const MAX_PRODUCT_UNITS = MAX_ARITHMETIC_UNITS;

export interface Env {
  readonly row: P | undefined;
  readonly params: readonly P[];
  /** Payloads bound by the enclosing Some arms of this run, outermost first. */
  readonly locals: P[];
  readonly xm: ExpressionWork;
  readonly budget: RunBudget | undefined;
  /** The arithmetic allowance of this public run: the operation budget itself when there is one. */
  readonly arithmetic: ArithmeticBudget;
  /** In a test of a correction rule, whether each of its sites has a witness. */
  readonly matches?: readonly boolean[];
  /** Without an operation or rule budget: the Set allowance of this root evaluation. */
  readonly sets?: Comparisons;
  /** Only while inspecting items (docs/alg2/3-52-collection-items.md): each reached constructor's links. */
  readonly trace?: Map<Node, Traced>;
}

/** Count a new wrapper's type and payload nodes before it exists. Its operand's count is known. */
function wrapped(env: Env, n: Node, operand: number): number {
  const total = checkedSize(n.size + 1 + operand);
  ExpressionWork.constructed(env.xm, total);
  return total;
}

/** Some over a payload whose count is known, counted by wrapped before it exists. */
function someOf(env: Env, n: Node, some: P, operand: number): Some {
  const total = wrapped(env, n, operand);
  return sized({ some }, total - n.size);
}

/** A new container of `total` counted nodes, its type nodes included. */
function built(env: Env, n: Node, payload: P[], total: number): readonly P[] {
  ExpressionWork.constructed(env.xm, total);
  return sized(payload, total - n.size);
}

/**
 * The octets of one reached Bytes appearance as a new List (docs/alg2/3-58-bytes.md, item 2 and
 * "Work and local limits"). After the operand, n + 3 is checked against MAX_NODES, then n is
 * reserved from the conversion allowance in one step; either excess throws before any element is
 * read or anything of size n is allocated, and charges nothing. Then one shared Number per octet in
 * order, repeats and zeros kept, and n + 3 constructed nodes. No reduction, comparison or arithmetic.
 * Storage: one new array of n references to the 256 shared immutable Numbers.
 */
function octetList(env: Env, n: Node, b: Byt): readonly P[] {
  const contents = b.contents;
  const count = contents.length;
  const total = checkedSize(n.size + 1 + count);
  const room = env.arithmetic.program ?? env.arithmetic;
  if (count > room.octets) throw new ExecutionLimit(`a run exceeds ${MAX_CONVERSION_OCTETS} octets of conversion`);
  room.octets -= count;
  const out: P[] = [];
  for (let i = 0; i < count; i += 1) out.push(OCTET_NUMBERS[contents[i]!]!);
  return built(env, n, out, total);
}

export function evaluate(env: Env, n: Node): P {
  const budget = env.budget;
  if (budget !== undefined) {
    if (budget.steps === 0) throw new ExecutionLimit(`an operation run exceeds ${MAX_OPERATION_STEPS} executed occurrences`);
    budget.steps--;
  }
  const program = env.arithmetic.program;
  if (program !== undefined) {
    if (program.remaining === 0) throw new ExecutionLimit(`a run exceeds ${program.limit} executed expression occurrences`);
    program.remaining--;
  }
  ExpressionWork.executed(env.xm);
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
      // docs/alg2/3-57-occurrences.md, item 2: the stored Ref, or the stored integer as n/1 with its
      // stored magnitude width, one for zero. No measurement, reduction or copy of either.
      const o = evaluate(env, n.kids[0]!) as Occ;
      if (n.at === 0) return o.address;
      return Object.freeze({ n: o.position.z, d: 1n, wn: o.position.w, wd: 1 });
    }
    case X_MEDIA:
      // docs/alg2/3-58-bytes.md, item 2: the checked media itself, even with empty contents.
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
        total = checkedSize(total + payloadNodes(kid.ty, p));
        out.push(p);
      }
      return built(env, n, out, total);
    }
    case X_COMPARE: {
      const [left, right] = n.kids as [Node, Node];
      const a = evaluate(env, left);
      const b = evaluate(env, right);
      const c = element(ExpressionWork.valueMeter(env.xm), left.ty, a, b, budget);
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
      return contains(ExpressionWork.valueMeter(env.xm), left.ty, x, items, budget);
    }
    case X_PREFIX: {
      // E then F, once each. The charges of one Text comparison: one comparison and one component,
      // the component spent from a shared allowance before either string is examined.
      const e = evaluate(env, n.kids[0]!) as string;
      const f = evaluate(env, n.kids[1]!) as string;
      const m = ExpressionWork.valueMeter(env.xm);
      ValueWork.comparison(m);
      spendComponent(m, budget);
      return hasPrefix(m, e, f);
    }
    case X_OCCURRENCE: {
      // docs/alg2/3-57-occurrences.md, item 1: E then F, once each. A checked Number is reduced, so
      // Some exactly for denominator one and a nonnegative numerator, keeping the stored integer and
      // its width; otherwise None. No lookup, range check or arithmetic. None takes three constructed
      // nodes and Some four, the two type nodes included.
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
      // Reuse the checked scalar payload. Neither a copy nor a Number reduction is needed.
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
      // The charge is reserved first. A stop throws, so it never yields None.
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
      let total = checkedSize(n.size + 1);
      const out: P[] = [];
      for (const kid of n.kids) {
        const p = evaluate(env, kid);
        total = checkedSize(total + payloadNodes(of, p));
        out.push(p);
      }
      const payload = built(env, n, out, total);
      if (env.trace !== undefined) env.trace.set(n, listLinks(payload, out.length));
      return payload;
    }
    case X_SET: {
      // Each item once, left to right, then one merge of the results with equal heads combined.
      // Only distinct elements count toward the result.
      const of = (n.ty as { of: Ty }).of;
      const items: P[] = [];
      for (const kid of n.kids) items.push(evaluate(env, kid));
      const merged = mergeItems(ExpressionWork.valueMeter(env.xm), of, items, (env.budget ?? env.sets)!);
      let total = checkedSize(n.size + 1);
      for (const e of merged.elements) {
        total = checkedSize(total + payloadNodes(of, e));
      }
      const payload = built(env, n, merged.elements, total);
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

/**
 * docs/alg2/3-52-collection-items.md, "Local costs": a top-down merge of contiguous halves of
 * sizes ⌊n/2⌋ and ⌈n/2⌉. Equal heads combine in the merge, the left group's positions before the
 * right's, so every group keeps its item positions in written order. Each comparison advances at
 * least one head, so for n > 0 and h = ⌈log₂ n⌉ there are at most n×h − 2ʰ + 1 comparisons, and
 * none for zero or one item. No separate equality pass. Chains join in constant work.
 */
function mergeItems(m: ValueWork, of: Ty, items: readonly P[], budget: Comparisons): MergedItems {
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
      const c = element(m, of, x.p, y.p, budget);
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

/** The local links of one reached constructor (docs/alg2/3-52-collection-items.md, "Follow the
 * item"): its payload, the result element of each written item and, for each element, its item
 * positions in ascending order, flattened with n + 1 starts. */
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

/**
 * Reserve an arithmetic charge from the run's allowance, or stop with nothing spent on this
 * operation. Earlier charges stay. Every width of a checked Number is at most 2^20, since an input
 * passed the fraction budget and a computed result only exists after a charge that bounds its
 * widths fit. Each formula is then exact in binary64. A charge that is not a safe integer can only
 * come from a true charge above 2^53, far above the allowance, so the comparison is exact.
 */
function reserve(env: Env, charge: number): void {
  const allowance = env.arithmetic;
  if (!Number.isSafeInteger(charge) || charge > allowance.units) {
    throw new ExecutionLimit(`a run exceeds ${MAX_ARITHMETIC_UNITS} arithmetic units`);
  }
  allowance.units -= charge;
  ExpressionWork.arithmeticUnits(env.xm, charge);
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

/**
 * The exact reduced product of two checked Numbers (docs/alg2/3-12-product.md). Reserve
 * a·c + b·d + (a + c)·(b + d) units from the stored widths a, b of n/m and c, d of p/q before
 * either integer product, any cancellation or the reduction. If the charge does not fit, spend
 * nothing on this product and stop. Earlier charges stay. The result needs no input validation:
 * it is reduced here with a positive denominator, zero as 0/1, and carries its actual widths.
 */
function product(env: Env, x: Num, y: Num): Num {
  const a = x.wn;
  const b = x.wd;
  const c = y.wn;
  const d = y.wd;
  const charge = a * c + b * d + (a + c) * (b + d);
  reserve(env, charge);
  ExpressionWork.productUnits(env.xm, charge);
  return reduced(x.n * y.n, x.d * y.d);
}

/**
 * The exact reduced sum or difference n/m ± p/q of two checked Numbers, the right subtracted from
 * the left (docs/alg2/3-13-sensors.md). With stored widths a, b, c, d and W = max(a + d, b + c) + 1,
 * reserve a·d + b·c + b·d + W + W·(b + d) before forming n·q ± p·m over m·q: three products, one
 * carry beyond the longer cross product, and the reduction of that pair. The charge is the same
 * for equal denominators and for terms that cancel.
 */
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

/**
 * The exact quotient (n/m)/(p/q), or undefined for None exactly when p is zero
 * (docs/alg2/3-13-sensors.md). A zero divisor reserves one unit. Otherwise reserve
 * a·d + b·c + (a + d)·(b + c) using the input widths before cancellation.
 * Then form n·q over m·p, move the sign to the numerator and reduce.
 */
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

/**
 * Time minus Time: the exact Number of microseconds, left minus right (spec/alg2/01-values.md §1).
 * Reserve max(i, j) + 1 from the stored unsigned magnitude widths, zero taking one: one possible
 * carry and no reduction. A Time has no fraction check, so its widths are bounded only by the
 * stored value. The charge is linear in them, below 2^53, and compared exactly.
 */
function elapsed(env: Env, x: Int, y: Int): Num {
  reserve(env, Math.max(x.w, y.w) + 1);
  const n = x.z - y.z;
  return Object.freeze({ n, d: 1n, wn: width(n), wd: 1 });
}

export function rowEnv(params: readonly P[], row: P, xm: ExpressionWork, budget: RunBudget): Env {
  return { row, params, locals: [], xm, budget, arithmetic: budget };
}
