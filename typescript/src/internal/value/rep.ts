// The checked representation of typed values: spec/alg2/01-values.md §1. It is exported only to
// src/internal/ and never handed out: ../../value.ts must not re-export construct, open, isChecked,
// Ty or P. The token and private field of each checked class still refuse a forged object.

import type { Target } from "../../assertion.ts";

/** The ten scalar types take the Target tags, in ascending variant order. */
export type ScalarKind = Target["kind"];

/** A fully expanded type. Named fields and tuple items are sequences, so duplicates can be seen. */
export type ValueType =
  | { readonly kind: ScalarKind }
  | { readonly kind: "target" }
  | { readonly kind: "option"; readonly of: ValueType }
  | { readonly kind: "list"; readonly of: ValueType }
  | { readonly kind: "set"; readonly of: ValueType }
  | { readonly kind: "record"; readonly fields: readonly (readonly [string, ValueType])[] }
  | { readonly kind: "tuple"; readonly items: readonly ValueType[] };

/**
 * One input of a type. A scalar takes its own Target shape and Target takes any of the ten.
 * An Option takes None or Some. A list, a set and a tuple take sequences. A named record takes a
 * sequence of name/value pairs in any order.
 */
export type ValueInput =
  | Target
  | { readonly kind: "none" }
  | { readonly kind: "some"; readonly value: ValueInput }
  | readonly ValueInput[]
  | readonly (readonly [string, ValueInput])[];

// ---------------------------------------------------------------------------------------------
// The checked representation.

export const KINDS = [
  "bool",
  "number",
  "text",
  "bytes",
  "time",
  "entity",
  "ref",
  "key",
  "external",
  "occurrence",
] as const satisfies readonly ScalarKind[];
export const TARGET = 10;
export const OPTION = 11;
export const LIST = 12;
export const SET = 13;
export const RECORD = 14;
export const TUPLE = 15;

export type Ty =
  | { readonly k: number } // 0–9 scalars, 10 Target
  | { readonly k: typeof OPTION | typeof LIST | typeof SET; readonly of: Ty }
  | {
      readonly k: typeof RECORD;
      /** Names in ascending unsigned UTF-8 order and their corresponding types. */
      readonly names: readonly string[];
      readonly types: readonly Ty[];
    }
  | { readonly k: typeof TUPLE; readonly types: readonly Ty[] };

export interface Num { readonly n: bigint; readonly d: bigint; readonly wn: number; readonly wd: number }
export interface Int { readonly z: bigint; readonly w: number }
export interface Byt { readonly media: string; readonly contents: Uint8Array }
export interface Occ { readonly address: Uint8Array; readonly position: Int }
export interface Tgt { readonly v: number; readonly p: P }
export interface Some { readonly some: P }
export const NONE: unique symbol = Symbol("None");
export type P = boolean | Num | string | Byt | Int | Uint8Array | readonly string[] | Occ | Tgt | typeof NONE | Some | readonly P[];

export const SCALARS: readonly Ty[] = Array.from({ length: 11 }, (_, k) => Object.freeze({ k }));

// TypeScript enforces private constructors only at compile time. Only the checker holds this token.
const checked = Symbol("checked value");
export let construct: (type: Ty, payload: P) => Value;
export let open: (value: unknown) => { type: Ty; payload: P };
export let isChecked: (value: object) => boolean;

/** One checked value: its full type and canonical contents. Immutable from outside this module. */
export class Value {
  readonly #type: Ty;
  readonly #payload: P;
  private constructor(token: typeof checked, type: Ty, payload: P) {
    if (token !== checked) throw new TypeError("use makeValue to construct a Value");
    this.#type = type;
    this.#payload = payload;
    Object.freeze(this);
  }
  static {
    construct = (type, payload) => new Value(checked, type, payload);
    isChecked = (value) => #payload in value;
    open = (value) => {
      if (typeof value !== "object" || value === null || !(#payload in value)) {
        throw new TypeError("expected a checked Value from makeValue");
      }
      const v = value as Value;
      return { type: v.#type, payload: v.#payload };
    };
  }
}

// ---------------------------------------------------------------------------------------------
// Expanded sizes of checked parts, by object identity

// Each count is computed once per object and never from caller storage. A checked set counts
// its canonical elements. A shared part counts per appearance, but its count is looked up, not
// recomputed, so a container adds one step per child.
export const payloadCounts = new WeakMap<object, number>();
const typeCounts = new WeakMap<Ty, number>();
const typeLevelCounts = new WeakMap<Ty, number>();

/** Expanded payload nodes of a checked payload: one per scalar, None or container, per appearance. */
export function payloadNodes(ty: Ty, p: P): number {
  const k = ty.k;
  if (k <= TARGET || p === NONE) return 1;
  const known = payloadCounts.get(p as object);
  if (known !== undefined) return known;
  let n = 1;
  if (k === OPTION) {
    n += payloadNodes((ty as { of: Ty }).of, (p as Some).some);
  } else if (k === LIST || k === SET) {
    const of = (ty as { of: Ty }).of;
    for (const e of p as readonly P[]) n += payloadNodes(of, e);
  } else {
    const types = (ty as { types: readonly Ty[] }).types;
    const items = p as readonly P[];
    for (let i = 0; i < types.length; i += 1) n += payloadNodes(types[i]!, items[i]!);
  }
  payloadCounts.set(p as object, n);
  return n;
}

/** Freezes a new container payload and records its already counted nodes, so no later walk counts it. */
export function sized<T extends P & object>(payload: T, nodes: number): T {
  const frozen = Object.freeze(payload);
  payloadCounts.set(frozen, nodes);
  return frozen;
}

export function counted<T extends P>(ty: Ty, p: T): T {
  payloadNodes(ty, p);
  return p;
}

/** Expanded type nodes, one per type occurrence. */
export function typeNodes(ty: Ty): number {
  const k = ty.k;
  if (k <= TARGET) return 1;
  const known = typeCounts.get(ty);
  if (known !== undefined) return known;
  let n = 1;
  if (k === OPTION || k === LIST || k === SET) n += typeNodes((ty as { of: Ty }).of);
  else for (const t of (ty as { types: readonly Ty[] }).types) n += typeNodes(t);
  typeCounts.set(ty, n);
  return n;
}

/** Type levels: a scalar, Target or empty record is one, a container one above its deepest child. */
export function typeLevels(ty: Ty): number {
  const k = ty.k;
  if (k <= TARGET) return 1;
  const known = typeLevelCounts.get(ty);
  if (known !== undefined) return known;
  let n = 0;
  if (k === OPTION || k === LIST || k === SET) n = typeLevels((ty as { of: Ty }).of);
  else for (const t of (ty as { types: readonly Ty[] }).types) n = Math.max(n, typeLevels(t));
  typeLevelCounts.set(ty, n + 1);
  return n + 1;
}
