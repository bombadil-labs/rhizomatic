// Value types, targets and options: constructors and measures.

import type { Target } from "../../src/assertion.ts";
import type { ValueType } from "../../src/value.ts";
import { unhex } from "../hand.ts";

export type Ty = ValueType;

/** Expanded type nodes of a ValueType, counted independently of the witness. */
export function typeNodeCount(t: Ty): number {
  switch (t.kind) {
    case "option":
    case "list":
    case "set":
      return 1 + typeNodeCount(t.of);
    case "record":
      return 1 + t.fields.reduce((n, [, f]) => n + typeNodeCount(f), 0);
    case "tuple":
      return 1 + t.items.reduce((n, f) => n + typeNodeCount(f), 0);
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

// Targets and options as value inputs.
export const N = (numerator: bigint | number, denominator: bigint | number = 1n): Target => ({
  kind: "number",
  numerator: BigInt(numerator),
  denominator: BigInt(denominator),
});
export const some = (value: unknown) => ({ kind: "some", value });
export const T = (value: string): Target => ({ kind: "text", value });
export const B = (value: boolean): Target => ({ kind: "bool", value });
export const none = { kind: "none" } as const;
export const Tm = (microseconds: number | bigint): Target => ({ kind: "time", microseconds: BigInt(microseconds) });
export const refT = (h: string) => ({ kind: "ref", address: unhex(h) }) as const;
export const En = (h: string): Target => ({ kind: "entity", name: unhex(h) });
export const Ky = (h: string): Target => ({ kind: "key", key: unhex(h) });
// relations.md §15: O is the Ref of O1, B the SHA-256 of E. O begins 74 hex and B e8 hex.
export const O_HEX = "74bff5089cd6d08b85a44b033f031ecbc91aba072f0cb5ad15b854c1290d8827";
export const B_HEX = "e8a4e771cf5e92e5e825b8f85b22a120097713320e198f559994fcda8403bb49";
