// Expression syntax (11 §2) as plain arrays.

import assert from "node:assert/strict";
import type { TestContext } from "node:test";
import {
  CheckedExpression, checkExpression, decodeValue, ExpressionWork, runExpression, Value, type Binding, type ParameterDeclaration,
} from "../../src/value.ts";
import { option, record, set, text, type Ty } from "./types.ts";

// Syntax builders: chapter 11 §2 arrays, with a checked Value in place of the literal pair.
export type X = unknown[];
export const bin = (tag: string, e: unknown, f: unknown): X => [tag, e, f];

/** and(E,E) n times with shared inputs, starting from e. */
export function doubled(e: unknown, n: number): unknown {
  let out = e;
  for (let i = 0; i < n; i += 1) out = bin("and", out, out);
  return out;
}
export const lit = (v: Value): X => ["literal", v];
export const param = (name: string): X => ["param", name];

export function run(e: CheckedExpression, current: Value | undefined, bindings: readonly Binding[], m?: ExpressionWork): Value {
  const r = runExpression(e, current, bindings, m);
  assert.ok(r.ok, "expected the run to succeed");
  return r.value;
}
export const row: X = ["row"];
export const field = (e: unknown, selector: string | number): X => ["field", e, selector];
export const rec = (...fields: [string, unknown][]): X => ["record", fields];
export const someOf = (e: unknown): X => ["some", e];
export const unhex = (s: string): Uint8Array => Uint8Array.from(Buffer.from(s.replace(/\s+/g, ""), "hex"));
// typed-bytes.md §7, transcribed. The keys are p, m, n in that order.
export const PREFIX = "85 70 7268697a6f6d617469632e76616c7565 02 69 707265766965772e31";
export const SCHEMA = "82 0d 82 0e 83 82 67 636f6e74657874 82 0b 02 82 66 66696c696e67 02 82 64 726f6c65 02";
export const FULL = unhex(`${PREFIX} ${SCHEMA}
  83
  83 80 67 7375626a656374 67 76657264696374
  83 81 65 6275696c64 67 7375626a656374 66 737461747573
  83 81 64 6465736b 67 7375626a656374 67 76657264696374`);
export const mapping = record(["context", option(text)], ["filing", text], ["role", text]);

export function decoded(bytes: Uint8Array): Value {
  const r = decodeValue(bytes, set(mapping));
  assert.ok(r.ok, "the shared keys decode");
  return r.value;
}
export const and = (x: unknown, y: unknown) => ["and", x, y];
/** The key built from one row: context = row.ticket.area, filing = row.ticket.kind, role = row.result[0]. */
export const KEY = rec(
  ["context", field(field(row, "ticket"), "area")],
  ["filing", field(field(row, "ticket"), "kind")],
  ["role", field(field(row, "result"), 0)],
);

export function checked(e: unknown, rowTy: Ty | undefined, params: readonly ParameterDeclaration[], m?: ExpressionWork): CheckedExpression {
  const r = checkExpression(e, rowTy, params, m);
  assert.ok(r.ok, "expected the expression to check");
  return r.expression;
}

export function check(syntax: unknown, rowType: Ty | undefined, params: readonly ParameterDeclaration[], m?: ExpressionWork) {
  return checkExpression(syntax, rowType, params, m);
}

export function invalidProgram(syntax: unknown, rowType: Ty | undefined, params: readonly ParameterDeclaration[], message?: string) {
  assert.deepEqual(check(syntax, rowType, params), { ok: false, reason: "invalid-program" }, message);
}

export function report(t: TestContext, name: string, m: ExpressionWork) {
  t.diagnostic(`${name}: ${JSON.stringify(m.toJSON(), (_, v) => (typeof v === "bigint" ? String(v) : v))}`);
}
