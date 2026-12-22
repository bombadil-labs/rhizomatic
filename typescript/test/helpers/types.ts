// Value type constructors and type measures.

import type { ValueType } from "../../src/value.ts";

export type Ty = ValueType;

/** Expanded type nodes of a ValueType, counted independently of the witness. */
export function nodesOf(t: Ty): number {
  switch (t.kind) {
    case "option":
    case "list":
    case "set":
      return 1 + nodesOf(t.of);
    case "record":
      return 1 + t.fields.reduce((n, [, f]) => n + nodesOf(f), 0);
    case "tuple":
      return 1 + t.items.reduce((n, f) => n + nodesOf(f), 0);
    default:
      return 1;
  }
}
export const record = (...fields: [string, Ty][]): Ty => ({ kind: "record", fields });
export const num: Ty = { kind: "number" };
export const bool: Ty = { kind: "bool" };
export const text: Ty = { kind: "text" };
export const set = (of: Ty): Ty => ({ kind: "set", of });
export const T_SET = set;
export const option = (of: Ty): Ty => ({ kind: "option", of });
export const recordT = record;
export const key: Ty = { kind: "key" };
export const list = (of: Ty): Ty => ({ kind: "list", of });
export const target: Ty = { kind: "target" };
export const ref: Ty = { kind: "ref" };
export const time: Ty = { kind: "time" };

export const typeNodeCount = nodesOf;

export function typeLevelCount(ty: Ty): number {
  switch (ty.kind) {
    case "option":
    case "list":
    case "set":
      return 1 + typeLevelCount(ty.of);
    case "record":
      return 1 + ty.fields.reduce((n, [, t]) => Math.max(n, typeLevelCount(t)), 0);
    case "tuple":
      return 1 + ty.items.reduce((n, t) => Math.max(n, typeLevelCount(t)), 0);
    default:
      return 1;
  }
}
export const tuple = (...items: Ty[]): Ty => ({ kind: "tuple", items });
export const entity: Ty = { kind: "entity" };

/** A record type nested to depth d: the empty record has depth 1. */
export function nested(d: number): Ty {
  let out = record();
  for (let i = 1; i < d; i += 1) out = record(["a", out]);
  return out;
}
