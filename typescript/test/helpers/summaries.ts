// Summaries: check, run and refusal reports.

import assert from "node:assert/strict";
import type { TestContext } from "node:test";
import {
  CheckedSummary, checkOperation, checkSummary, ExpressionWork, inspectValue, runOperation, runSummary, SummaryRun, Value,
  type Binding, type CheckedOperation, type OperationRun, type ParameterDeclaration,
} from "../../src/value.ts";
import { json, make } from "./values.ts";

export function checked(item: unknown, params: readonly ParameterDeclaration[], m?: ExpressionWork): CheckedSummary {
  const r = checkSummary(item, params, m);
  assert.ok(r.ok, "expected the summary to check");
  return r.summary;
}

export function ran(s: CheckedSummary, bindings: readonly Binding[], m?: ExpressionWork): SummaryRun {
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

export function invalidProgram(item: unknown, params: readonly ParameterDeclaration[], message?: string) {
  assert.deepEqual(checkSummary(item, params), { ok: false, reason: "invalid-program" }, message);
}

export function invalidBinding(s: CheckedSummary, bindings: readonly Binding[], message?: string, m?: ExpressionWork) {
  assert.deepEqual(runSummary(s, bindings, m), { ok: false, reason: "invalid-binding" }, message);
}

export function report(t: TestContext, name: string, m: ExpressionWork, r?: SummaryRun) {
  const sizes = r === undefined
    ? ""
    : ` domain ${r.domainSize} inputs ${r.inputSize} rows ${r.resultSize} result nodes ${r.resultNodes} storage ${json(r.storage())}`;
  t.diagnostic(`${name}:${sizes} ${json(m.toJSON())}`);
}

export function checkedOp(item: unknown, params: readonly ParameterDeclaration[]): CheckedOperation {
  const r = checkOperation(item, params);
  assert.ok(r.ok, "expected the operation to check");
  return r.operation;
}

export function opRan(op: CheckedOperation, bindings: readonly Binding[]): OperationRun {
  const r = runOperation(op, bindings);
  assert.ok(r.ok, "expected the operation to run");
  return r.run;
}
