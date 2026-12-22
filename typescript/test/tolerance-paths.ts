// Shared by the slice 4.28 tests (docs/alg2/4-28-tolerance.md): the six operations of one Tolerance run
// or of one calculation, and their complete links compared with the hand model of
// ./tolerance-fixture.ts, values included at every hop.

import assert from "node:assert/strict";
import { calculationInstruction, type BasisCalculation } from "../src/calculation.ts";
import { runInstruction, type ProgramRun } from "../src/program.ts";
import type { OperationRun } from "../src/value.ts";
import { arrayItems } from "./retain-fixture.ts";
import { enc } from "./restrictions-helpers.ts";
import type { Model } from "./tolerance-fixture.ts";

export const STEPS = ["numeric", "opened", "readings", "diff", "kept", "shown"] as const;
const KINDS = ["where", "expand", "project", "project", "where", "project"] as const;
export interface Path { readonly name: string; readonly ops: readonly OperationRun[] }

export const executed = (run: ProgramRun): Path => ({
  name: "execution",
  ops: STEPS.map((what, k) => {
    const x = runInstruction(run, k);
    assert.ok(x.executed && x.operation !== null, what);
    assert.equal(enc(x.value), enc(x.operation.result), what);
    return x.operation;
  }),
});
export const recalculated = (calc: BasisCalculation): Path => ({
  name: "calculation",
  ops: STEPS.map((what, k) => {
    const x = calculationInstruction(calc, 0, k);
    assert.ok(x.executed && x.operation === KINDS[k] && "run" in x, what);
    assert.equal(enc(x.value), enc((x.run as OperationRun).result), what);
    return x.run as OperationRun;
  }),
});

/** The payload of a row handle, from its standalone encoding. */
const payload = (v: Parameters<typeof enc>[0]) => arrayItems(enc(v))[4]!;

/** The single input position behind result position j of step k, from that step's links alone. */
function back(op: OperationRun, j: number): number {
  const l = op.links();
  if (l.kind === "where") return l.kept[j]!;
  if (l.kind === "expand") return l.sources[j]![0];
  assert.ok(l.kind === "project");
  assert.equal(l.contributors[j]!.length, 1, "one contributor");
  return l.contributors[j]![0]!;
}
/** Positions from result position j of step `from` back to raw, comparing the actual row with the model at each hop. */
export function trace(p: Path, m: Model, from: number, j: number): number[] {
  const out = [j];
  let at = j;
  for (let k = from; k >= 0; k -= 1) {
    const s = m[STEPS[k]!];
    const what = `${p.name}: ${STEPS[k]} ${at}`;
    assert.equal(payload(p.ops[k]!.resultRow(at)), s.rows[at], what);
    const to = back(p.ops[k]!, at);
    assert.equal(to, s.from[at], what);
    assert.equal(payload(p.ops[k]!.inputRow(to)), (k === 0 ? m.raw : m[STEPS[k - 1]!]).rows[to], `${what} from ${to}`);
    out.push(to);
    at = to;
  }
  return out;
}

/** Every bound input, result, decision, range, selection and contributor of the six operations. */
export function checkLinks(p: Path, m: Model): void {
  p.ops.forEach((op, k) => {
    const name = STEPS[k]!;
    const s = m[name];
    const what = `${p.name}: ${name}`;
    const input = k === 0 ? m.raw : m[STEPS[k - 1]!];
    assert.equal(op.kind, KINDS[k], what);
    assert.equal(enc(op.input), input.hex, `${what} input`);
    assert.equal(enc(op.result), s.hex, `${what} result`);
    assert.deepEqual([op.inputSize, op.resultSize], [input.rows.length, s.rows.length], what);
    const l = op.links();
    if (name === "numeric" || name === "kept") assert.deepEqual(l, { kind: "where", decisions: m[name].decisions, kept: s.from }, what);
    else if (l.kind === "expand") {
      // Option and Set alike have no position within the opened value.
      assert.deepEqual([l.ranges, l.sources], [s.rows.map((_, j) => [j, j + 1]), s.from.map((i) => [i, null])], what);
      s.rows.forEach((_, j) => {
        assert.deepEqual([op.expansionRange(j), op.expansionSource(j)], [[j, j + 1], [j, null]], what);
        // Some(x) and a one-element Set are both the array of the one payload: the opened row's own value.
        assert.equal(payload(op.selection(j)), "81" + arrayItems(s.rows[j]!)[1]!, `${what} selection ${j}`);
      });
    } else assert.deepEqual(l, { kind: "project", contributors: s.from.map((i) => [i]) }, what);
  });
}
