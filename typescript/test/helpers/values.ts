// Checked values: construction, encoding and comparison.

import assert from "node:assert/strict";
import {
  checkExpression, compareValues, decodeValue, encodeValue, encodeValuePair, ExpressionWork, makeValue, runExpression, Value, ValueWork,
} from "../../src/value.ts";
import { readEmbeddedPair } from "../../src/internal/value/bytes.ts";
import { hex, sha, unhex } from "../hand.ts";
import { B, bool, key, type Ty } from "./types.ts";

export function make(type: Ty, input: unknown): Value {
  const r = makeValue(type, input);
  assert.ok(r.ok, "makeValue refused a test input");
  return r.value;
}

export function same(a: Value, b: Value, message?: string) {
  assert.deepEqual(compareValues(a, b), { ok: true, order: "equal" }, message);
}
export const enc = (v: Value) => hex(encodeValue(v).bytes);
export const value = (h: string): Value => {
  const d = decodeValue(unhex(h));
  assert.ok(d.ok, "a hand value decodes");
  return d.value;
};

export function expectDigest(v: Value, octets: number, digest: string, message?: string) {
  const encoded = encodeValue(v);
  assert.equal(encoded.bytes.length, octets, message);
  assert.equal(hex(encoded.digest), digest, message);
  assert.equal(sha(encoded.bytes), digest, message);
}
export const bytesOf = enc;
export const TRUE = make(bool, B(true));
export const json = (x: unknown) => JSON.stringify(x, (_, v) => (typeof v === "bigint" ? String(v) : v));

export function gcd(a: bigint, b: bigint): bigint {
  a = a < 0n ? -a : a;
  while (b !== 0n) [a, b] = [b, a % b];
  return a;
}
export const keyValue = (h: string) => make(key, { kind: "key", key: unhex(h) });
export const FALSE = make(bool, { kind: "bool", value: false });

/** The nodes a run constructs to wrap v in a one-field record. */
export const wrapped = (v: Value) => {
  const meter = new ExpressionWork();
  const e = checkExpression(["record", [["r", ["literal", v]]]], undefined, [], meter);
  assert.ok(e.ok);
  const before = meter.constructedNodes;
  assert.ok(runExpression(e.expression, undefined, [], meter).ok);
  return meter.constructedNodes - before;
};
/** The expanded nodes of one checked Value, by the strict pair reader. */
export const valueNodeCount = (v: Value) => readEmbeddedPair(encodeValuePair(v).bytes, 0, new ValueWork())!.nodes;
