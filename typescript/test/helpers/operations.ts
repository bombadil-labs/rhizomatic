// Relational operations and summaries: check, run and the ticket and tool rows (07).

import assert from "node:assert/strict";
import type { TestContext } from "node:test";
import type { Target } from "../../src/assertion.ts";
import {
  CheckedOperation, checkOperation, CheckedSummary, checkSummary, ExpressionWork, inspectValue, OperationRun, runOperation, runSummary, SummaryRun,
  Value, type Binding, type ParameterDeclaration,
} from "../../src/value.ts";
import { type X } from "./expressions.ts";
import { B, none, option, record, set, some, T, target, text, time, Tm, tuple } from "./types.ts";
import { json, make } from "./values.ts";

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

export function opRan(op: CheckedOperation, bindings: readonly Binding[], m?: ExpressionWork): OperationRun {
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

export function invalidOperation(item: unknown, params: readonly ParameterDeclaration[], message?: string) {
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

export function invalidOperationBinding(op: CheckedOperation, bindings: readonly Binding[], message?: string, m?: ExpressionWork) {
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

// Summaries.

export function checkedSummary(item: unknown, params: readonly ParameterDeclaration[], m?: ExpressionWork): CheckedSummary {
  const r = checkSummary(item, params, m);
  assert.ok(r.ok, "expected the summary to check");
  return r.summary;
}

export function summaryRan(s: CheckedSummary, bindings: readonly Binding[], m?: ExpressionWork): SummaryRun {
  const r = runSummary(s, bindings, m);
  assert.ok(r.ok, "expected the run to succeed");
  return r.run;
}

/** A field of a record Value by inspection, rebuilt as its own Value. */
export function fieldOf(v: Value, name: string): Value {
  const { type, value } = inspectValue(v);
  assert.ok(type.kind === "record");
  const i = type.fields.findIndex(([n]) => n === name);
  assert.ok(i >= 0, name);
  return make(type.fields[i]![1], (value as [string, unknown][])[i]![1]);
}

export function invalidSummary(item: unknown, params: readonly ParameterDeclaration[], message?: string) {
  assert.deepEqual(checkSummary(item, params), { ok: false, reason: "invalid-program" }, message);
}

export function invalidSummaryBinding(s: CheckedSummary, bindings: readonly Binding[], message?: string, m?: ExpressionWork) {
  assert.deepEqual(runSummary(s, bindings, m), { ok: false, reason: "invalid-binding" }, message);
}

export function reportSummary(t: TestContext, name: string, m: ExpressionWork, r?: SummaryRun) {
  const sizes = r === undefined
    ? ""
    : ` domain ${r.domainSize} inputs ${r.inputSize} rows ${r.resultSize} result nodes ${r.resultNodes} storage ${json(r.storage())}`;
  t.diagnostic(`${name}:${sizes} ${json(m.toJSON())}`);
}
