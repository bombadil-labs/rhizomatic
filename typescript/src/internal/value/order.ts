// The one value order and type equality: spec/alg2/01-values.md §1.

import { ExecutionLimit } from "../../restricted.ts";
import { MAX_OPERATION_COMPONENTS } from "../limits.ts";
import {
  type Byt, type Int, KINDS, LIST, NONE, type Num, type Occ, OPTION, type P, RECORD, SET, type Some,
  TARGET, type Tgt, TUPLE, type Ty,
} from "./rep.ts";
import { ExpressionWork, ValueWork } from "./work.ts";
import { type Comparisons, MAX_CHECK_VISITS, MAX_SET_COMPONENTS } from "./budget.ts";

/** Each numerator by opposite denominator width product of one Number comparison. */
export const MAX_COMPARISON_WIDTH = 1_048_576;

/** Width of a Unicode scalar in UTF-8. */
export function utf8Width(cp: number): number {
  return cp < 0x80 ? 1 : cp < 0x800 ? 2 : cp < 0x10000 ? 3 : 4;
}

/** Search the checked schema in the same order used to sort its fields. */
export function findName(m: ValueWork, names: readonly string[], name: string, xm?: ExpressionWork): number {
  let lo = 0;
  let hi = names.length;
  while (lo < hi) {
    const mid = lo + ((hi - lo) >> 1);
    if (xm !== undefined) ExpressionWork.lookup(xm);
    const c = compareText(m, name, names[mid]!);
    if (c === 0) return mid;
    if (c < 0) hi = mid;
    else lo = mid + 1;
  }
  return -1;
}

// ---------------------------------------------------------------------------------------------
// The one order

export function element(m: ValueWork, ty: Ty, a: P, b: P, budget?: Comparisons): number {
  ValueWork.comparison(m);
  return order(m, ty, a, b, budget);
}

function sign(x: number | bigint): number {
  return x < 0 ? -1 : x > 0 ? 1 : 0;
}

/** -1, 0 or 1 for two payloads of one type. Records compare in name order, tuples by position. */
export function order(m: ValueWork, ty: Ty, a: P, b: P, budget?: Comparisons): number {
  spendComponent(m, budget);
  const k = ty.k;
  if (k < TARGET) return scalarOrder(m, k, a, b);
  switch (k) {
    case TARGET: {
      const x = a as Tgt;
      const y = b as Tgt;
      if (x.v !== y.v) return sign(x.v - y.v);
      return scalarOrder(m, x.v, x.p, y.p);
    }
    case OPTION: {
      if (a === NONE || b === NONE) return a === b ? 0 : a === NONE ? -1 : 1;
      return order(m, (ty as { of: Ty }).of, (a as Some).some, (b as Some).some, budget);
    }
    case LIST:
    case SET: {
      const of = (ty as { of: Ty }).of;
      const x = a as readonly P[];
      const y = b as readonly P[];
      const n = Math.min(x.length, y.length);
      for (let i = 0; i < n; i += 1) {
        const c = order(m, of, x[i]!, y[i]!, budget);
        if (c !== 0) return c;
      }
      return sign(x.length - y.length);
    }
    case RECORD:
    case TUPLE: {
      const types = (ty as { types: readonly Ty[] }).types;
      const x = a as readonly P[];
      const y = b as readonly P[];
      for (let i = 0; i < types.length; i += 1) {
        const c = order(m, types[i]!, x[i]!, y[i]!, budget);
        if (c !== 0) return c;
      }
      return 0;
    }
    default:
      throw new Error("unreachable type code");
  }
}

/** One component visit: from the shared allowance first, stopping before an excess visit, then counted. */
export function spendComponent(m: ValueWork, budget?: Comparisons): void {
  if (budget !== undefined) {
    if (budget.components === 0) {
      throw new ExecutionLimit(budget.sets === true
        ? `a Set construction exceeds ${MAX_SET_COMPONENTS} component visits`
        : `an operation run exceeds ${MAX_OPERATION_COMPONENTS} component visits`);
    }
    budget.components--;
  }
  ValueWork.component(m);
}

/**
 * Whether f's scalar sequence is an initial segment of e's (07 §1), equality and the empty f
 * included. No normalization or case folding. The walk stops at the first unequal pair of scalars,
 * charging both UTF-8 widths through it, or where either side ends, charging twice the common
 * width. Equal scalars occupy the same UTF-16 units, so both strings advance together. Constant
 * additional space; no encoding, slicing or early length test.
 */
export function hasPrefix(m: ValueWork, e: string, f: string): boolean {
  const end = Math.min(e.length, f.length);
  let common = 0;
  for (let i = 0; i < end;) {
    const x = e.codePointAt(i)!;
    const y = f.codePointAt(i)!;
    if (x !== y) {
      ValueWork.octets(m, 2 * common + utf8Width(x) + utf8Width(y));
      return false;
    }
    common += utf8Width(x);
    i += x > 0xffff ? 2 : 1;
  }
  ValueWork.octets(m, 2 * common);
  return f.length <= e.length;
}

export function scalarOrder(m: ValueWork, k: number, a: P, b: P): number {
  switch (KINDS[k]) {
    case "bool":
      return a === b ? 0 : a === false ? -1 : 1;
    case "number":
      return numberOrder(m, a as Num, b as Num);
    case "text":
      return compareText(m, a as string, b as string);
    case "bytes": {
      const x = a as Byt;
      const y = b as Byt;
      return compareText(m, x.media, y.media) || compareOctets(m, x.contents, y.contents);
    }
    case "time":
      return intOrder(m, a as Int, b as Int);
    case "entity":
    case "ref":
    case "key":
      return compareOctets(m, a as Uint8Array, b as Uint8Array);
    case "external": {
      const x = a as readonly string[];
      const y = b as readonly string[];
      for (let i = 0; i < 3; i += 1) {
        const c = compareText(m, x[i]!, y[i]!);
        if (c !== 0) return c;
      }
      return 0;
    }
    case "occurrence": {
      const x = a as Occ;
      const y = b as Occ;
      return compareOctets(m, x.address, y.address) || intOrder(m, x.position, y.position);
    }
    default:
      throw new Error("unreachable scalar code");
  }
}

function intOrder(m: ValueWork, a: Int, b: Int): number {
  ValueWork.widths(m, Math.max(a.w, b.w));
  return a.z < b.z ? -1 : a.z > b.z ? 1 : 0;
}

/** Bounded per comparison before either cross product. Denominators are positive. */
function numberOrder(m: ValueWork, a: Num, b: Num): number {
  const left = crossWidth(a.wn, b.wd);
  const right = crossWidth(b.wn, a.wd);
  ValueWork.widths(m, left + right);
  const x = a.n * b.d;
  const y = b.n * a.d;
  return x < y ? -1 : x > y ? 1 : 0;
}

function crossWidth(p: number, q: number): number {
  if (p > MAX_COMPARISON_WIDTH || q > MAX_COMPARISON_WIDTH || p * q > MAX_COMPARISON_WIDTH) {
    throw new ExecutionLimit(`a Number comparison exceeds ${MAX_COMPARISON_WIDTH} width units`);
  }
  return p * q;
}

/**
 * UTF-8 preserves Unicode scalar order. Equal scalars occupy the same number of
 * UTF-16 units, so both strings advance together until the first difference.
 */
export function compareText(m: ValueWork, a: string, b: string): number {
  const end = Math.min(a.length, b.length);
  let prefix = 0;
  for (let i = 0; i < end;) {
    const x = a.codePointAt(i)!;
    const y = b.codePointAt(i)!;
    if (x !== y) {
      ValueWork.octets(m, 2 * prefix + utf8Width(x) + utf8Width(y));
      return sign(x - y);
    }
    prefix += utf8Width(x);
    i += x > 0xffff ? 2 : 1;
  }
  ValueWork.octets(m, 2 * prefix);
  return sign(a.length - b.length);
}

/** Unsigned octet order, proper prefix first. */
function compareOctets(m: ValueWork, a: Uint8Array, b: Uint8Array): number {
  const n = Math.min(a.length, b.length);
  let i = 0;
  while (i < n && a[i] === b[i]) i += 1;
  ValueWork.octets(m, i < n ? i + 1 : i);
  if (i < n) return a[i]! < b[i]! ? -1 : 1;
  return sign(a.length - b.length);
}

/** The remaining structural visits of one check (docs/alg2/3-4-target-options.md, "Bound checking"). */
export interface Visits { left: number }

/**
 * Exact type equality. Each visited node, the root included even on identity, is one type check.
 * Under a check's allowance, stop before the visit that would exceed it. With `full`, as a union
 * or a walk checks its operands (07 §§1 and 5), one shared tree is still visited node by node.
 */
export function typeEqual(m: ValueWork, a: Ty, b: Ty, visits?: Visits, full = false): boolean {
  if (visits !== undefined) {
    if (visits.left === 0) throw new ExecutionLimit(`a check exceeds ${MAX_CHECK_VISITS} type-node visits`);
    visits.left--;
  }
  ValueWork.typeCheck(m);
  if (a === b && !full) return true;
  if (a.k !== b.k) return false;
  switch (a.k) {
    case OPTION:
    case LIST:
    case SET:
      return typeEqual(m, (a as { of: Ty }).of, (b as { of: Ty }).of, visits, full);
    case RECORD: {
      const x = a as Extract<Ty, { k: typeof RECORD }>;
      const y = b as Extract<Ty, { k: typeof RECORD }>;
      if (x.names.length !== y.names.length) return false;
      for (let i = 0; i < x.names.length; i += 1) {
        if (compareText(m, x.names[i]!, y.names[i]!) !== 0) return false;
        if (!typeEqual(m, x.types[i]!, y.types[i]!, visits, full)) return false;
      }
      return true;
    }
    case TUPLE: {
      const x = (a as { types: readonly Ty[] }).types;
      const y = (b as { types: readonly Ty[] }).types;
      if (x.length !== y.length) return false;
      for (let i = 0; i < x.length; i += 1) if (!typeEqual(m, x[i]!, y[i]!, visits, full)) return false;
      return true;
    }
    default:
      return true; // equal scalar or Target codes
  }
}
