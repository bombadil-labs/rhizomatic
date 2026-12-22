// Comparison, membership and inspection of checked values: spec/alg2/01-values.md §1.

import type { Target } from "../../assertion.ts";
import {
  type Byt, type Int, isChecked, KINDS, LIST, NONE, type Num, type Occ, open, OPTION, type P,
  RECORD, SET, type Some, TARGET, type Tgt, type Ty, type Value, type ValueInput, type ValueType,
} from "./rep.ts";
import { ValueWork } from "./work.ts";
import type { RunBudget } from "./budget.ts";
import { element, typeEqual } from "./order.ts";
import { expectedType } from "./construct.ts";

export type Ordering = "less" | "equal" | "greater";
export type CompareResult =
  | { readonly ok: true; readonly order: Ordering }
  | { readonly ok: false; readonly reason: "ill-typed" };
export type MemberResult =
  | { readonly ok: true; readonly member: boolean }
  | { readonly ok: false; readonly reason: "ill-typed" };

// ---------------------------------------------------------------------------------------------
// Operations on checked values

const ORDER: readonly Ordering[] = ["less", "equal", "greater"];

/** Exact type equality, inspecting the full types even of empty sets and None. */
export function sameType(a: Value, b: Value, meter: ValueWork = new ValueWork()): boolean {
  return typeEqual(meter, open(a).type, open(b).type);
}

/** Whether x is a checked Value from this module. Reads no caller-defined property. */
export function isValue(x: unknown): x is Value {
  return typeof x === "object" && x !== null && isChecked(x);
}

/**
 * Whether a checked Value is a named record, empty or not: its type constructor only, with no
 * copy, walk or comparison (docs/alg2/4-17-retain-replay.md). A forged value throws TypeError.
 */
export function isRecordValue(value: Value): boolean {
  return open(value).type.k === RECORD;
}

/**
 * Exact type equality between a checked value and a fully expanded type (docs/alg2/3-16-requests.md).
 * A forged value throws TypeError first. The expected type is then checked and built once, under
 * the 3.1 limits and charging its nodes; an invalid one throws TypeError. The comparison stops at
 * the first difference, so its work is bounded by the expected type.
 */
export function hasType(value: Value, type: ValueType, meter: ValueWork = new ValueWork()): boolean {
  const x = open(value);
  if (!(meter instanceof ValueWork)) throw new TypeError("the meter must be a ValueWork");
  const want = expectedType(meter, type);
  if (want === undefined) throw new TypeError("hasType needs a ValueType");
  return typeEqual(meter, x.type, want);
}

/** One element comparison at a shared type. Different types are ill-typed. */
export function compareValues(a: Value, b: Value, meter: ValueWork = new ValueWork()): CompareResult {
  const x = open(a);
  const y = open(b);
  if (!typeEqual(meter, x.type, y.type)) return { ok: false, reason: "ill-typed" };
  return { ok: true, order: ORDER[element(meter, x.type, x.payload, y.payload) + 1]! };
}

/**
 * Whether x of T belongs to s of Set(T): one type check, then a binary search of the checked set
 * in at most ⌈log2(n+1)⌉ element comparisons. Any other type combination is ill-typed.
 */
export function memberOf(x: Value, s: Value, meter: ValueWork = new ValueWork()): MemberResult {
  const e = open(x);
  const set = open(s);
  if (set.type.k !== SET) return { ok: false, reason: "ill-typed" };
  const of = (set.type as { of: Ty }).of;
  if (!typeEqual(meter, e.type, of)) return { ok: false, reason: "ill-typed" };
  return { ok: true, member: contains(meter, of, e.payload, set.payload as readonly P[]) };
}

/** The argument and the set elements already have the same checked type. */
export function contains(meter: ValueWork, of: Ty, needle: P, items: readonly P[], budget?: RunBudget): boolean {
  let lo = 0;
  let hi = items.length;
  while (lo < hi) {
    const mid = lo + ((hi - lo) >> 1);
    const c = element(meter, of, needle, items[mid]!, budget);
    if (c === 0) return true;
    if (c < 0) hi = mid;
    else lo = mid + 1;
  }
  return false;
}

/**
 * A fresh copy of the full checked type and its contents in input shape: record fields in name
 * order and set elements in value order. Repeated byte arrays share one copy within this
 * inspection. No copy aliases the checked value or another inspection.
 */
export function inspectValue(value: Value): { readonly type: ValueType; readonly value: ValueInput } {
  const { type, payload } = open(value);
  const copies = new Map<Uint8Array, Uint8Array>();
  function copy(bytes: Uint8Array): Uint8Array {
    const cached = copies.get(bytes);
    if (cached) return cached;
    const result = new Uint8Array(bytes);
    copies.set(bytes, result);
    return result;
  }
  return { type: showType(type), value: show(type, payload, copy) };
}

export function showType(ty: Ty): ValueType {
  const k = ty.k;
  if (k < TARGET) return { kind: KINDS[k]! };
  switch (k) {
    case TARGET:
      return { kind: "target" };
    case OPTION:
    case LIST:
    case SET:
      return {
        kind: k === OPTION ? "option" : k === LIST ? "list" : "set",
        of: showType((ty as { of: Ty }).of),
      };
    case RECORD: {
      const r = ty as Extract<Ty, { k: typeof RECORD }>;
      return { kind: "record", fields: r.names.map((name, i) => [name, showType(r.types[i]!)] as const) };
    }
    default:
      return { kind: "tuple", items: (ty as { types: readonly Ty[] }).types.map(showType) };
  }
}

type CopyBytes = (bytes: Uint8Array) => Uint8Array;

function show(ty: Ty, p: P, copy: CopyBytes): ValueInput {
  const k = ty.k;
  if (k < TARGET) return showScalar(k, p, copy);
  switch (k) {
    case TARGET:
      return showScalar((p as Tgt).v, (p as Tgt).p, copy);
    case OPTION:
      return p === NONE
        ? { kind: "none" }
        : { kind: "some", value: show((ty as { of: Ty }).of, (p as Some).some, copy) };
    case LIST:
    case SET:
      return (p as readonly P[]).map((e) => show((ty as { of: Ty }).of, e, copy));
    case RECORD: {
      const r = ty as Extract<Ty, { k: typeof RECORD }>;
      return (p as readonly P[]).map((e, i) => [r.names[i]!, show(r.types[i]!, e, copy)] as const);
    }
    default: {
      const types = (ty as { types: readonly Ty[] }).types;
      return (p as readonly P[]).map((e, i) => show(types[i]!, e, copy));
    }
  }
}

function showScalar(k: number, p: P, copy: CopyBytes): Target {
  switch (KINDS[k]) {
    case "bool":
      return { kind: "bool", value: p as boolean };
    case "number":
      return { kind: "number", numerator: (p as Num).n, denominator: (p as Num).d };
    case "text":
      return { kind: "text", value: p as string };
    case "bytes":
      return { kind: "bytes", media: (p as Byt).media, contents: copy((p as Byt).contents) };
    case "time":
      return { kind: "time", microseconds: (p as Int).z };
    case "entity":
      return { kind: "entity", name: copy(p as Uint8Array) };
    case "ref":
      return { kind: "ref", address: copy(p as Uint8Array) };
    case "key":
      return { kind: "key", key: copy(p as Uint8Array) };
    case "external": {
      const [scheme, locator, version] = p as readonly string[];
      return { kind: "external", scheme: scheme!, locator: locator!, version: version! };
    }
    case "occurrence":
      return {
        kind: "occurrence",
        address: copy((p as Occ).address),
        position: (p as Occ).position.z,
      };
    default:
      throw new Error("unreachable scalar code");
  }
}

/** A nonnegative safe integer tuple position. Text "0" and negative zero are not positions. */
export function isPosition(selector: unknown): selector is number {
  return typeof selector === "number" && Number.isSafeInteger(selector) && selector >= 0 && !Object.is(selector, -0);
}

export function position(x: unknown, length: number): number {
  if (!isPosition(x) || x >= length) throw new RangeError("no item or element at that position");
  return x;
}
export function at<T>(rows: readonly T[], position: unknown): T {
  if (!isPosition(position) || position >= rows.length) throw new RangeError("no row at that position");
  return rows[position]!;
}
