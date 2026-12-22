// Target and option constructors.

import type { Target } from "../../src/assertion.ts";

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
export const fromHex = (h: string): Uint8Array => Uint8Array.from(Buffer.from(h, "hex"));
export const Rf = (h: string): Target => ({ kind: "ref", address: fromHex(h) });
export const En = (h: string): Target => ({ kind: "entity", name: fromHex(h) });
export const Ky = (h: string): Target => ({ kind: "key", key: fromHex(h) });
// relations.md §15: O is the Ref of O1, B the SHA-256 of E. O begins 74 hex and B e8 hex.
export const O_HEX = "74bff5089cd6d08b85a44b033f031ecbc91aba072f0cb5ad15b854c1290d8827";
export const B_HEX = "e8a4e771cf5e92e5e825b8f85b22a120097713320e198f559994fcda8403bb49";
