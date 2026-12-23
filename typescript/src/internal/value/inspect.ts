// Comparison, membership and inspection of checked values: spec/alg2/01-values.md §1.

import type { Target } from "../../assertion.ts";
import {
  type Byt, type Int, isChecked, KINDS, LIST, NONE, type Num, type Occ, open, OPTION, type P,
  RECORD, SET, type Some, TARGET, type Tgt, type Ty, type Value, type ValueInput, type ValueType,
} from "./rep.ts";
import { Budget, freshBudget, type Limits } from "../budget.ts";
import { element, typeEqual } from "./order.ts";
import { expectedType } from "./construct.ts";

export type Ordering = "less" | "equal" | "greater";
export type CompareResult =
  | { readonly ok: true; readonly order: Ordering }
  | { readonly ok: false; readonly reason: "ill-typed" };
export type MemberResult =
  | { readonly ok: true; readonly member: boolean }
  | { readonly ok: false; readonly reason: "ill-typed" };

const ORDER: readonly Ordering[] = ["less", "equal", "greater"];

/** Exact type equality, inspecting the full types even of empty sets and None. */
export function sameType(a: Value, b: Value, limits?: Limits): boolean {
  const budget = freshBudget(limits);
  return typeEqual(open(a).type, open(b).type, budget);
}

export function isValue(x: unknown): x is Value {
  return typeof x === "object" && x !== null && isChecked(x);
}

export function isRecordValue(value: Value): boolean {
  return open(value).type.k === RECORD;
}

export function hasType(value: Value, type: ValueType, limits?: Limits): boolean {
  const budget = freshBudget(limits);
  const x = open(value);
  const want = expectedType(type, budget);
  if (want === undefined) throw new TypeError("hasType needs a ValueType");
  return typeEqual(x.type, want, budget);
}

/** One element comparison at a shared type. Different types are ill-typed. */
export function compareValues(a: Value, b: Value, limits?: Limits): CompareResult {
  return compareValuesIn(a, b, freshBudget(limits));
}

export function compareValuesIn(a: Value, b: Value, budget: Budget): CompareResult {
  const x = open(a);
  const y = open(b);
  if (!typeEqual(x.type, y.type, budget)) return { ok: false, reason: "ill-typed" };
  return { ok: true, order: ORDER[element(x.type, x.payload, y.payload, budget) + 1]! };
}

export function memberOf(x: Value, s: Value, limits?: Limits): MemberResult {
  const budget = freshBudget(limits);
  const e = open(x);
  const set = open(s);
  if (set.type.k !== SET) return { ok: false, reason: "ill-typed" };
  const of = (set.type as { of: Ty }).of;
  if (!typeEqual(e.type, of, budget)) return { ok: false, reason: "ill-typed" };
  return { ok: true, member: contains(of, e.payload, set.payload as readonly P[], budget) };
}

/** The argument and the set elements already have the same checked type. */
export function contains(of: Ty, needle: P, items: readonly P[], budget?: Budget): boolean {
  let lo = 0;
  let hi = items.length;
  while (lo < hi) {
    const mid = lo + ((hi - lo) >> 1);
    const c = element(of, needle, items[mid]!, budget);
    if (c === 0) return true;
    if (c < 0) hi = mid;
    else lo = mid + 1;
  }
  return false;
}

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
