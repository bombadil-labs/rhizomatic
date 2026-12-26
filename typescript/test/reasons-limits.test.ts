import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { BasisCalculation } from "../src/replay.ts";

import type { Limits } from "../src/limits.ts";

import { type ProgramGraph, type ProgramRun } from "../src/program.ts";
import { ExecutionLimit } from "../src/limits.ts";
import { isValue, setElement, type Value } from "../src/value.ts";
import { type RuleJudgment } from "../src/internal/value/judgment.ts";

import { calculated, calculateLowered, inputsOf } from "./calculation-fixture.ts";
import { graphOf } from "./restrictions-helpers.ts";
import { valueOf } from "./retain-fixture.ts";
import { accordRun, accordTable, argHexes, itemsOf, PARAM_NAMES, storesOf, type AccordRun } from "./accord-fixture.ts";
import { EDITED, REASONS, reasonsModel } from "./reasons-fixture.ts";
import { calculationRuleSide, inModelOrder, runRuleSide } from "./reasons-sides.ts";
import { fits } from "./helpers/programs.ts";
import { judgmentEntry, judgmentSite, judgmentSiteItems, judgmentTestItems } from "./helpers/value-runners.ts";
import { correctionJudgment } from "./helpers/correct.ts";
import { runCorrelateOperand, runCorrection, runProgramContext, type RunProgramResult } from "./helpers/program-run.ts";

const PROGRAMS = { original: REASONS, edited: EDITED } as const;
const graphs = new Map<string, ProgramGraph>();
const graphFor = (p: string) => {
  if (!graphs.has(p)) graphs.set(p, graphOf(p, []));
  return graphs.get(p)!;
};
const argsOf = (o: AccordRun = {}): [string, Value][] => PARAM_NAMES.map((nm, i) => [nm, valueOf(argHexes(o)[i]!)]);
function run(program: string, limits?: Limits, args = argsOf()): RunProgramResult {
  return runProgramContext(graphFor(program), args, ["keep"], null, accordTable(storesOf(), []), [["u", [0, 1]]], [], () => true, limits);
}
/** The judgment of decisions row `row` of the run's correction at instruction 0. */
const judgmentAt = (r: ProgramRun, row: number): RuleJudgment => {
  const step = runCorrection(r, 0, 0);
  assert.ok(step.executed);
  return correctionJudgment(step.correction, row)!;
};

describe("the full case passes defaults and stops under lowered steps", () => {
  for (const order of ["original", "edited"] as const) {
    for (const role of ["uses", "quotes"] as const) {
      test(`${order}, ${role}: run and calculation pass defaults and stop under lowered steps`, () => {
        const program = PROGRAMS[order];
        const args = argsOf({ role });
        fits(run(program, undefined, args));
        assert.throws(() => run(program, { steps: 500 }, args), ExecutionLimit);
        const x = itemsOf(accordRun({ program, role }));
        const inputs = inputsOf(x.basis, graphFor(program));
        assert.ok(calculateLowered(inputs, {}).ok);
        assert.throws(() => calculateLowered(inputs, { steps: 500 }), ExecutionLimit);
      });
    }
  }
});

describe("nonmembers and fresh allowances for each preparation", () => {
  test("a null nonmember returns null and an out-of-range coordinate throws RangeError", () => {
    const p = accordRun({ program: REASONS });
    assert.ok(p.r.outcome.ok);
    const j = judgmentAt(p.r.outcome.run, 2);
    assert.equal(judgmentSiteItems(j, 0, 0, "predicate", [0, 5]), null);
    assert.throws(() => judgmentSiteItems(j, 0, 0, "predicate", [0, 7]), RangeError);
  });
  const judgment = (): RuleJudgment => {
    const p = accordRun({ program: REASONS });
    assert.ok(p.r.outcome.ok);
    return judgmentAt(p.r.outcome.run, 3);
  };
  test("C's predicate and test root pass defaults repeatedly and stop under lowered steps", () => {
    const j = judgment();
    const at = [1, 3];
    for (let k = 0; k < 4; k += 1) assert.ok(judgmentSiteItems(j, 0, 0, "predicate", at));
    assert.throws(() => judgmentSiteItems(j, 0, 0, "predicate", at, { steps: 5 }), ExecutionLimit);
    assert.ok(judgmentTestItems(j, 0));
    assert.throws(() => judgmentTestItems(j, 0, { steps: 2 }), ExecutionLimit);
  });
});

describe("site and test item inspection across run and calculation paths", () => {
  test("hits and nonmembers agree on both paths", () => {
    const p = accordRun({ program: REASONS });
    assert.ok(p.r.outcome.ok);
    const runv = p.r.outcome.run;
    const calc = calculated(itemsOf(p).basis, graphFor(REASONS));
    const m = reasonsModel();
    const sides = [runRuleSide(runv), calculationRuleSide(calc)].map((s) => inModelOrder(s, m));
    for (const s of sides) {
      const x = s[0]!; // a → f: union rows 0, 1, 3, 2 by position; grants 0–6; members 0, 1, 2.
      assert.deepEqual(x.site(0, 0, "predicate", [1, 3])!.elements(0), [0, 0, 0, 0]);
      assert.equal(x.site(0, 0, "predicate", [1, 6]), null);
      assert.equal(x.site(0, 0, "predicate", [2, 3]), null, "the Occurrence row misses");
      assert.equal(x.site(0, 0, "E", [2])!.site(0).elements, 1);
      assert.equal(x.site(0, 0, "F", [5])!.site(0).elements, 1);
      assert.equal(x.site(1, 2, "F", [5])!.site(0).elements, 1);
      assert.deepEqual(x.site(1, 1, "predicate", [3])!.elements(0), [0, 1], "quotes: role fails, same holds");
      assert.deepEqual(x.site(1, 2, "predicate", [4])!.elements(0), [0, 0]);
      assert.equal(x.site(1, 2, "predicate", [6]), null);
      assert.deepEqual(x.site(1, 0, "predicate", [2])!.elements(0), [0, 1]);
      assert.equal(x.test(1).site(1).reached, true);
      assert.equal(x.test(0).site(0).elements, 2);
    }
  });
});
