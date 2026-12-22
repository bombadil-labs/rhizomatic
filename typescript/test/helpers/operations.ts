// Relational operations: check, run and the ticket and tool rows (07).

import assert from "node:assert/strict";
import type { Target } from "../../src/assertion.ts";
import {
  CheckedOperation, checkOperation, encodeValue, ExpressionWork, OperationRun, runOperation, Value, type Binding,
  type ParameterDeclaration,
} from "../../src/value.ts";
import { hex } from "../hand.ts";
import { field, rec, row, type X } from "./expressions.ts";
import { B, none, some, T, Tm } from "./targets.ts";
import { option, record, set, target, text, time, tuple } from "./types.ts";
import { make } from "./values.ts";

// The seven §10 rows. "e again" is e2 here.
export const ROWS: Record<string, [unknown, string, string, Target]> = {
  e: [some(T("build")), "subject", "status", T("ship")],
  s: [some(T("desk")), "subject", "verdict", B(false)],
  b: [some(T("build")), "subject", "verdict", T("ship")],
  t: [none, "subject", "verdict", T("")],
  r: [some(T("build")), "reviewer", "status", T("ship")],
  u: [some(T("")), "subject", "verdict", T("review")],
  e2: [some(T("build")), "subject", "status", T("unmapped")],
};

export function ran(op: CheckedOperation, bindings: readonly Binding[], m?: ExpressionWork): OperationRun {
  const r = runOperation(op, bindings, m);
  assert.ok(r.ok, "expected the run to succeed");
  return r.run;
}

export function checkedOp(item: unknown, params: readonly ParameterDeclaration[], m?: ExpressionWork): CheckedOperation {
  const r = checkOperation(item, params, m);
  assert.ok(r.ok, "expected the operation to check");
  return r.operation;
}
// The §12 mapping rows by id. m and q share a key.
export const MAPS: Record<string, [unknown, string, string]> = {
  m: [some(T("build")), "subject", "status"],
  n: [some(T("desk")), "subject", "verdict"],
  p: [none, "subject", "verdict"],
  q: [some(T("build")), "subject", "status"],
};

export function expectDigest(v: Value, octets: number, digest: string, message?: string) {
  const encoded = encodeValue(v);
  assert.equal(encoded.bytes.length, octets, message);
  assert.equal(hex(encoded.digest), digest, message);
}

export function invalidProgram(item: unknown, params: readonly ParameterDeclaration[], message?: string) {
  assert.deepEqual(checkOperation(item, params), { ok: false, reason: "invalid-program" }, message);
}
export const toolInput = (label: string) => {
  const [area, kind, role, answer] = ROWS[label]!;
  return [["result", [T(role), answer]], ["ticket", [["kind", T(kind)], ["area", area]]]];
};

export function contributors(r: OperationRun): number[][] {
  const l = r.links();
  assert.ok(l.kind === "project");
  return l.contributors;
}
// Left: the §9 record, ten occurrences. Right: row.mapping, two occurrences.
export const E = rec(
  ["context", field(field(row, "ticket"), "area")],
  ["filing", field(field(row, "ticket"), "kind")],
  ["role", field(field(row, "result"), 0)],
);

export function invalidBinding(op: CheckedOperation, bindings: readonly Binding[], message?: string, m?: ExpressionWork) {
  assert.deepEqual(runOperation(op, bindings, m), { ok: false, reason: "invalid-binding" }, message);
}
export const mapInput = (label: string) => {
  const [context, filing, role] = MAPS[label]!;
  return [["mapping", [["role", T(role)], ["filing", T(filing)], ["context", context]]], ["id", T(label)]];
};
export const project = (name: string, e: unknown): X => ["project", [name], e];
// Fields in name order: result precedes ticket.
export const ticketRow = record(["result", tuple(text, target)], ["ticket", record(["area", option(text)], ["kind", text])]);
export const tools = set(ticketRow);
export const idRow = record(["id", time]);
export const ids = (n: number) => make(set(idRow), Array.from({ length: n }, (_, i) => [["id", Tm(i)]]));
