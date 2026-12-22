import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { calculationSiteItems } from "../src/calculation.ts";
import { runInstruction, type ProgramRun } from "../src/program.ts";
import { lowered, PROGRAM_LIMITS, runContextWith } from "../src/internal/program.ts";
import { DEFAULT_SEQUENCE_LIMITS, type SequenceLimits } from "../src/internal/sequence.ts";
import { LIMITS } from "../src/internal/totals.ts";
import { ExecutionLimit } from "../src/restricted.ts";
import {
  checkOperation, judgmentSiteItems, makeValue, MAX_OPERATION_COMPONENTS, RULE_LIMITS, runOperation,
  type Value, type ValueType,
} from "../src/value.ts";
import { correctionJudgment } from "../src/correct.ts";
import { runCorrection } from "../src/program.ts";
import { calculated, calculateLowered, inputsOf } from "./calculation-fixture.ts";
import { graphOf, refusal } from "./restrictions-helpers.ts";
import { accordTable, PARAM_NAMES, storesOf } from "./accord-fixture.ts";
import { valueOf } from "./retain-fixture.ts";
import { argsOf, itemsOf, SERIES, seriesRun } from "./series-fixture.ts";
import { roleArgHexes, roleRun, ROLE_SERIES } from "./role-series-fixture.ts";
import { pairLetters } from "./reasons-sides.ts";
import { judgmentPair, type RuleJudgment } from "../src/value.ts";

const SERIES_GRAPH = graphOf(SERIES, []);
const ROLE_GRAPH = graphOf(ROLE_SERIES, []);

function runSeries(o: { operandRows?: number; occurrences?: number; resultNodes?: number }) {
  return runContextWith(SERIES_GRAPH, argsOf(), ["locators", "versions"], null, [], [], [], () => true,
    lowered({ ...PROGRAM_LIMITS, ...o }));
}
const fits = (r: { ok: boolean }) => assert.ok(r.ok, `fits: ${refusal(r as never)}`);

describe("Series: three instructions, 18 operand rows, 152 executed occurrences", () => {
  test("execution: fits at 18 rows and 152 occurrences with no shared result nodes; stops one below each", () => {
    const r = runSeries({ operandRows: 18, occurrences: 152, resultNodes: 0 });
    fits(r);
    assert.ok(r.ok);
    const run = r.run as ProgramRun;
    const ins = [0, 1, 2].map((k) => runInstruction(run, k));
    assert.deepEqual(ins.map((x) => (x.executed ? x.operation!.resultNodes : -1)), [38, 14, 6]);
    assert.deepEqual(ins.map((x) => (x.executed ? x.operation!.inputSize : -1)), [8, 8, 2]);
    for (const lower of [{ operandRows: 17 }, { occurrences: 151 }]) assert.throws(() => runSeries(lower), ExecutionLimit, JSON.stringify(lower));
  });
  test("calculation: fits at 18 rows and 152 occurrences with no result nodes; stops one below each", () => {
    const inputs = inputsOf(itemsOf(seriesRun()).basis, SERIES_GRAPH);
    assert.ok(calculateLowered(inputs, { operandRows: 18, occurrences: 152, resultNodes: 0 }).ok);
    for (const lower of [{ operandRows: 17 }, { occurrences: 151 }]) assert.throws(() => calculateLowered(inputs, lower), ExecutionLimit, JSON.stringify(lower));
  });
});

function runRole(stem: string, o: { operandRows?: number; occurrences?: number; steps?: number }) {
  const hexes = roleArgHexes({ stem, version: "v1" });
  const args = PARAM_NAMES.map((nm, i) => [nm, valueOf(hexes[i]!)] as const);
  return runContextWith(ROLE_GRAPH, args, ["keep"], null, accordTable(storesOf(), []), [["u", [0, 1]]], [], () => true,
    lowered({ ...PROGRAM_LIMITS, ...(o.operandRows === undefined ? {} : { operandRows: o.operandRows }), ...(o.occurrences === undefined ? {} : { occurrences: o.occurrences }) }),
    { ...DEFAULT_SEQUENCE_LIMITS, joint: { ...LIMITS } } as SequenceLimits, { ...RULE_LIMITS, ...(o.steps === undefined ? {} : { steps: o.steps }) });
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

describe("RoleSeries: 17 operand rows and 1,195 rule steps", () => {
  // The stem changes which pairs win. Every pair still evaluates all three role predicates.
  for (const stem of ["use", "quo"]) {
    test(`${stem}: run and calculation fit at 17 rows and 1,195 steps and stop one below each`, () => {
      fits(runRole(stem, { operandRows: 17, steps: 1195, occurrences: 1195 }));
      for (const lower of [{ operandRows: 16 }, { steps: 1194 }, { occurrences: 1194 }]) {
        assert.throws(() => runRole(stem, lower), ExecutionLimit, JSON.stringify(lower));
      }
      const inputs = inputsOf(itemsOf(roleRun({ stem, version: "v1" })).basis, ROLE_GRAPH);
      assert.ok(calculateLowered(inputs, { operandRows: 17, ruleSteps: 1195 }).ok);
      for (const lower of [{ operandRows: 16 }, { ruleSteps: 1194 }]) {
        assert.throws(() => calculateLowered(inputs, lower), ExecutionLimit, JSON.stringify(lower));
      }
    });
  }

  test("each predicate opened alone: C 29, M 19 and P 19 steps; fits at its figure and stops one below; fresh allowances each time", () => {
    const p = roleRun({ stem: "use", version: "v1" });
    assert.ok(p.r.outcome.ok);
    const j = judgmentOf(p.r.outcome.run, "a", "f");
    const calc = calculated(itemsOf(p).basis, ROLE_GRAPH);
    for (const [t, s, at, steps] of [[0, 0, [1, 3], 29], [1, 0, [0], 19], [1, 1, [0], 19]] as const) {
      const limits = { ...RULE_LIMITS, steps };
      for (let k = 0; k < 3; k += 1) {
        assert.ok(judgmentSiteItems(j, t, s, "predicate", at, limits));
        assert.ok(calculationSiteItems(calc, 0, 0, t, s, "predicate", at, limits));
      }
      assert.throws(() => judgmentSiteItems(j, t, s, "predicate", at, { ...limits, steps: steps - 1 }), ExecutionLimit);
      assert.throws(() => calculationSiteItems(calc, 0, 0, t, s, "predicate", at, { ...limits, steps: steps - 1 }), ExecutionLimit);
    }
  });

  test("a component crossing in a rule: C at (1,3) stops when components are too low and fits at full limits", () => {
    const p = roleRun({ stem: "use", version: "v1" });
    assert.ok(p.r.outcome.ok);
    const j = judgmentOf(p.r.outcome.run, "a", "f");
    const calc = calculated(itemsOf(p).basis, ROLE_GRAPH);
    for (const open of [(l: typeof RULE_LIMITS) => judgmentSiteItems(j, 0, 0, "predicate", [1, 3], l),
      (l: typeof RULE_LIMITS) => calculationSiteItems(calc, 0, 0, 0, 0, "predicate", [1, 3], l)]) {
      assert.throws(() => open({ ...RULE_LIMITS, components: 2 }), ExecutionLimit);
      assert.throws(() => open({ ...RULE_LIMITS, components: 3 }), ExecutionLimit);
      assert.ok(open(RULE_LIMITS));
    }
  });
});

describe("a prefix after 64 List equalities on a supplied where over one row", () => {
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
  /** A balanced and-tree of the 64 equalities; the last compares u and v. */
  const conjunction = (): unknown => {
    const leaves: unknown[] = Array.from({ length: 64 }, (_, i) => (i === 63 ? ["eq", ["param", "u"], ["param", "v"]] : ["eq", ["param", "x"], ["param", "y"]]));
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
  const run = (last: number, e = "", f = "") => {
    const predicate = ["if", conjunction(), ["prefix", ["literal", text(e)], ["literal", text(f)]], ["literal", no.value]];
    const op = checkOperation(["where", ["A"], predicate], params as never);
    assert.ok(op.ok);
    return () => runOperation(op.operation, [["A", oneRow()], ["x", list(16383)], ["y", list(16383)], ["u", list(last)], ["v", list(last)]]);
  };
  test("equal Lists of 16,383 everywhere: the equalities spend 64 × 16,384 components and the prefix stops", () => {
    assert.equal(64 * 16384, MAX_OPERATION_COMPONENTS);
    assert.throws(run(16383), ExecutionLimit);
  });
  test("a nonempty prefix stops when insufficient budget remains and fits when enough remains", () => {
    assert.throws(run(16383, "abcdef", "abc"), ExecutionLimit);
    const r = run(16380, "abcdef", "abc")();
    assert.ok(r.ok);
    assert.equal(r.run.resultSize, 1);
  });
  test("the last pair one shorter: the whole predicate fits with empty texts and keeps the row", () => {
    const r = run(16382)();
    assert.ok(r.ok);
    assert.equal(r.run.resultSize, 1);
  });
});
