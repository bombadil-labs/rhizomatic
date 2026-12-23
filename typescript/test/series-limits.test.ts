import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { calculationSiteItems } from "../src/replay.ts";
import type { Limits } from "../src/limits.ts";
import { runCorrection, runInstruction, runProgramContext } from "../src/internal/program.ts";
import { type ProgramRun } from "../src/program.ts";
import { ExecutionLimit } from "../src/limits.ts";
import { makeValue, type Value, type ValueType } from "../src/value.ts";
import { checkOperation } from "../src/internal/value/operation.ts";
import { judgmentPair, type RuleJudgment } from "../src/internal/value/judgment.ts";
import { judgmentSiteItems } from "../src/internal/value/rule-item.ts";
import { runOperation } from "../src/internal/value/operation-run.ts";
import { correctionJudgment } from "../src/internal/correct-api.ts";
import { calculated, calculateLowered, inputsOf } from "./calculation-fixture.ts";
import { graphOf, refusal } from "./restrictions-helpers.ts";
import { accordTable, PARAM_NAMES, storesOf } from "./accord-fixture.ts";
import { valueOf } from "./retain-fixture.ts";
import { argsOf, itemsOf, SERIES, seriesRun } from "./series-fixture.ts";
import { roleArgHexes, roleRun, ROLE_SERIES } from "./role-series-fixture.ts";
import { pairLetters } from "./reasons-sides.ts";

const SERIES_GRAPH = graphOf(SERIES, []);
const ROLE_GRAPH = graphOf(ROLE_SERIES, []);

function runSeries(limits?: Limits) {
  return runProgramContext(SERIES_GRAPH, argsOf(), ["locators", "versions"], null, [], [], [], () => true, limits);
}
const fits = (r: { ok: boolean }) => assert.ok(r.ok, `fits: ${refusal(r as never)}`);

describe("Series: defaults pass and lowered steps stop", () => {
  test("execution and calculation: defaults pass with exact instruction counts; lowered steps stop", () => {
    const r = runSeries();
    fits(r);
    assert.ok(r.ok);
    const run = r.run as ProgramRun;
    const ins = [0, 1, 2].map((k) => runInstruction(run, k));
    assert.deepEqual(ins.map((x) => (x.executed ? x.operation!.resultNodes : -1)), [38, 14, 6]);
    assert.deepEqual(ins.map((x) => (x.executed ? x.operation!.inputSize : -1)), [8, 8, 2]);
    assert.throws(() => runSeries({ steps: 50 }), ExecutionLimit);
    const inputs = inputsOf(itemsOf(seriesRun()).basis, SERIES_GRAPH);
    assert.ok(calculateLowered(inputs, {}).ok);
    assert.throws(() => calculateLowered(inputs, { steps: 50 }), ExecutionLimit);
  });
});

function runRole(stem: string, limits?: Limits) {
  const hexes = roleArgHexes({ stem, version: "v1" });
  const args = PARAM_NAMES.map((nm, i) => [nm, valueOf(hexes[i]!)] as const);
  return runProgramContext(ROLE_GRAPH, args, ["keep"], null, accordTable(storesOf(), []), [["u", [0, 1]]], [], () => true, limits);
}
const judgmentOf = (run: ProgramRun, s: string, t: string): RuleJudgment => {
  const step = runCorrection(run, 0, 0);
  assert.ok(step.executed);
  for (let row = 0; row < 5; row += 1) {
    const j = correctionJudgment(step.correction, row)!;
    if (pairLetters(judgmentPair(j)).join("") === s + t) return j;
  }
  throw new Error("no such pair");
};

describe("RoleSeries: defaults pass and lowered steps stop", () => {
  for (const stem of ["use", "quo"]) {
    test(`${stem}: run and calculation pass defaults and stop under lowered steps`, () => {
      fits(runRole(stem));
      assert.throws(() => runRole(stem, { steps: 500 }), ExecutionLimit);
      const inputs = inputsOf(itemsOf(roleRun({ stem, version: "v1" })).basis, ROLE_GRAPH);
      assert.ok(calculateLowered(inputs, {}).ok);
      assert.throws(() => calculateLowered(inputs, { steps: 500 }), ExecutionLimit);
    });
  }

  test("each predicate opened alone: passes defaults with fresh allowances and stops under lowered steps", () => {
    const p = roleRun({ stem: "use", version: "v1" });
    assert.ok(p.r.outcome.ok);
    const j = judgmentOf(p.r.outcome.run, "a", "f");
    const calc = calculated(itemsOf(p).basis, ROLE_GRAPH);
    for (const [t, s, at] of [[0, 0, [1, 3]], [1, 0, [0]], [1, 1, [0]]] as const) {
      for (let k = 0; k < 3; k += 1) {
        assert.ok(judgmentSiteItems(j, t, s, "predicate", at));
        assert.ok(calculationSiteItems(calc, 0, 0, t, s, "predicate", at));
      }
      assert.throws(() => judgmentSiteItems(j, t, s, "predicate", at, { steps: 5 }), ExecutionLimit);
      assert.throws(() => calculationSiteItems(calc, 0, 0, t, s, "predicate", at, { steps: 5 }), ExecutionLimit);
    }
  });
});

describe("prefix after List equalities under lowered steps", () => {
  const boolT: ValueType = { kind: "bool" };
  const listT: ValueType = { kind: "list", of: boolT };
  const textT: ValueType = { kind: "text" };
  const list = (n: number): Value => {
    const r = makeValue(listT, Array.from({ length: n }, (_, i) => ({ kind: "bool", value: i % 3 === 0 })));
    assert.ok(r.ok);
    return r.value;
  };
  const text = (value: string): Value => {
    const r = makeValue(textT, { kind: "text", value });
    assert.ok(r.ok);
    return r.value;
  };
  const conjunction = (): unknown => {
    const leaves: unknown[] = Array.from({ length: 8 }, (_, i) => (i === 7 ? ["eq", ["param", "u"], ["param", "v"]] : ["eq", ["param", "x"], ["param", "y"]]));
    let level = leaves;
    while (level.length > 1) level = Array.from({ length: level.length / 2 }, (_, i) => ["and", level[2 * i], level[2 * i + 1]]);
    return level[0];
  };
  const params = [["A", "relation", { kind: "set", of: { kind: "record", fields: [] } }], ["x", "value", listT], ["y", "value", listT],
    ["u", "value", listT], ["v", "value", listT]] as const;
  const no = makeValue(boolT, { kind: "bool", value: false });
  assert.ok(no.ok);
  const oneRow = (): Value => {
    const r = makeValue({ kind: "set", of: { kind: "record", fields: [] } }, [[]]);
    assert.ok(r.ok);
    return r.value;
  };
  const run = (n: number, e = "", f = "", limits?: Limits) => {
    const predicate = ["if", conjunction(), ["prefix", ["literal", text(e)], ["literal", text(f)]], ["literal", no.value]];
    const op = checkOperation(["where", ["A"], predicate], params as never);
    assert.ok(op.ok);
    return () => runOperation(op.operation, [["A", oneRow()], ["x", list(n)], ["y", list(n)], ["u", list(n)], ["v", list(n)]], limits);
  };
  test("passes under default limits and stops under lowered steps", () => {
    const r = run(200, "abcdef", "abc")();
    assert.ok(r.ok);
    assert.equal(r.run.resultSize, 1);
    assert.throws(run(200, "abcdef", "abc", { steps: 500 }), ExecutionLimit);
  });
});
