// Strict reads over keyed columns.

import assert from "node:assert/strict";
import { makeValue, type Value, type ValueInput, type ValueType } from "../../src/value.ts";
import { ar, ma, mb, n, pointer, POINTER_T, response, row, tg, tx } from "../hand.ts";
import { RT } from "./standing.ts";
import { refT, T_SET } from "./types.ts";

export const recT = (...fields: [string, ValueType][]): ValueType => ({ kind: "record", fields });
export const TEXT: ValueType = { kind: "text" };
export const TARGET: ValueType = { kind: "target" };
export const OPT_TEXT: ValueType = { kind: "option", of: TEXT };
export const SCHEMA = {
  ref: recT(["ref", { kind: "ref" }]),
  author: recT(["author", { kind: "key" }]),
  all: recT(),
  location: recT(["locator", TEXT], ["scheme", TEXT]),
  t: recT(["target", TARGET]),
  rt: recT(["role", TEXT], ["target", TARGET]),
  ct: recT(["context", OPT_TEXT], ["target", TARGET]),
  crt: recT(["context", OPT_TEXT], ["role", TEXT], ["target", TARGET]),
};

export const SIX: Record<number, { readonly c: "M" | "A"; readonly t: string }> = {
  12: { c: "M", t: ma }, 13: { c: "M", t: mb }, 14: { c: "M", t: n },
  15: { c: "A", t: ma }, 16: { c: "A", t: mb }, 17: { c: "A", t: n },
};

export function keys(schema: ValueType, input: readonly ValueInput[]): Value {
  const r = makeValue(T_SET(schema), input);
  assert.ok(r.ok, "fixture keys");
  return r.value;
}

export const neg = (t: string) => ar(tx("negates"), tg.ref(t));
/** N: the row at b from n's pointer 0. D: the row at n from m's pointer 0. */
export const ROW_N = row(neg(mb), pointer(null, 0, n, "negates", tg.ref(mb)));
export const ONLY_N = response(RT, POINTER_T, [ROW_N]);
export const negK = (h: string): ValueInput => [["role", { kind: "text", value: "negates" }], ["target", refT(h)]];
export const refK = (h: string): ValueInput => [["ref", refT(h)]];
