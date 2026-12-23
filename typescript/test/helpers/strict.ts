// Strict reads over keyed columns and inspection helpers over plain StrictRead records.

import assert from "node:assert/strict";
import { makeValue, type Value, type ValueInput, type ValueType } from "../../src/value.ts";
import type { DemandEntry, Demands } from "../../src/internal/comparison.ts";
import { namedPosition } from "../../src/internal/host.ts";
import type { IndexName } from "../../src/internal/request.ts";
import type { StrictRead } from "../../src/internal/strict.ts";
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

export interface StrictFields {
  readonly index: IndexName;
  readonly keys: Value;
  readonly names: string[];
  readonly demands: Demands;
  readonly value: Value;
  readonly rows: number;
  readonly contributions: number;
}

export interface StrictRange {
  readonly start: number;
  readonly end: number;
}

export interface StrictDemandLink {
  readonly demand: number;
  readonly rows: number;
}

export function demandAt(demands: Demands, position: number): DemandEntry {
  const entries = demands.entries;
  if (typeof position !== "number" || !Number.isInteger(position) || position < 0 || position >= entries.length) {
    throw new RangeError("a demand position must be an integer within the sequence");
  }
  return entries[position]!;
}

export function inspectStrict(s: StrictRead): StrictFields {
  return {
    index: s.index,
    keys: s.keys,
    names: s.names.slice(),
    demands: s.demands,
    value: s.value,
    rows: s.starts.length - 1,
    contributions: s.pairDemands.length,
  };
}

export function strictRange(s: StrictRead, key: number): StrictRange {
  const i = namedPosition(key, s.ranges.length - 1, "a key position");
  return Object.freeze({ start: s.ranges[i]!, end: s.ranges[i + 1]! });
}

export function strictDemand(s: StrictRead, key: number, component: number): StrictDemandLink {
  const i = namedPosition(key, s.ranges.length - 1, "a key position");
  const j = namedPosition(component, s.components, "a component position");
  const d = i * s.components + j;
  return Object.freeze({ demand: d, rows: s.sizes[d]! });
}

export function strictMisses(s: StrictRead): number[] {
  return Array.from(s.misses);
}

export function contributorsAt(s: StrictRead, row: number): { readonly demand: number; readonly row: number }[] {
  const r = namedPosition(row, s.starts.length - 1, "a result position");
  const out: { readonly demand: number; readonly row: number }[] = [];
  for (let p = s.starts[r]!; p < s.starts[r + 1]!; p += 1) {
    out.push(Object.freeze({ demand: s.pairDemands[p]!, row: s.pairRows[p]! }));
  }
  return out;
}
