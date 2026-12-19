// Slice 3.56 (docs/alg2/3-56-reference-prefixes.md), evidence 4: work on Series and RoleSeries, fit
// and stop one below each figure on execution and calculation, the inspection charges, a component
// crossing in a rule with fresh allowances on repeated inspections, and a prefix that must stop
// before its first component once 64 List equalities have spent a whole operation allowance.
//
// Hand figures (derived in ./series-fixture.ts and ./role-series-fixture.ts):
// - Series at mask 3 and "é/A": 18 operand rows (8 + 8 + 2) and 152 executed occurrences, parts 80,
//   kept 66 and names 6; results 38, 14 and 6 nodes; no join, expand or summarize node is spent.
//   The eight predicates in parts order execute 6, 9, 9, 9, 9, 6, 9, 9 occurrences, compare 1, 2, 2,
//   2, 2, 1, 2, 2 times and charge 0, 6, 9, 14, 14, 2, 17, 12 octets: 66, 14, 74 (38 scheme: 6 × 6 +
//   2; 36 locator: 0 + 3 + 8 + 8 + 11 + 6).
// - RoleSeries: 17 operand rows and 1,195 rule steps (1,158 + 20 + 7 + 10); C opens at 29 steps, M and
//   P at 19.
// - C's predicate evaluates not, member, no, the Set, then sourceOK (eq + 2 × 3 = 7), targetOK (7) and
//   the role prefix (prefix + field, field, row + field, param = 6) before signerOK: with a component
//   allowance of 2 it stops at the prefix after 24 occurrences, 3 comparisons and 2 components.
// - The where probe. Each equality of two List(Bool) of 16,383 visits the List and its 16,383 items:
//   16,384 components; 64 of them spend 1,048,576 = MAX_OPERATION_COMPONENTS, so the prefix stops
//   before its one component. With the last pair one shorter the equalities spend 1,048,575 and the
//   prefix takes the last component. Unmetered costs, bounded on paper: building the four Lists
//   (65,530 Bools in all), binding them (four type checks of two nodes) and one result row.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { calculationInstruction, CalculationWork, calculationSiteItems } from "../src/calculation.ts";
import { ProgramWork, runInstruction, type ProgramRun } from "../src/program.ts";
import { lowered, PROGRAM_LIMITS, runContextWith } from "../src/internal/program.ts";
import { DEFAULT_SEQUENCE_LIMITS, type SequenceLimits } from "../src/internal/sequence.ts";
import { LIMITS } from "../src/internal/totals.ts";
import { ExecutionLimit } from "../src/restricted.ts";
import {
  checkExpression, checkOperation, ExpressionWork, inspectPredicate, judgmentSiteItems, makeValue, MAX_OPERATION_COMPONENTS, RULE_LIMITS, runOperation, ValueWork,
  type OperationRun, type Value, type ValueType,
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

function runSeries(o: { operandRows?: number; occurrences?: number; resultNodes?: number }, meter = new ProgramWork()) {
  return runContextWith(SERIES_GRAPH, argsOf(), ["locators", "versions"], null, [], [], [], () => true, meter,
    lowered({ ...PROGRAM_LIMITS, ...o }));
}
const fits = (r: { ok: boolean }) => assert.ok(r.ok, `fits: ${refusal(r as never)}`);

describe("Series: three instructions, 18 operand rows, 152 executed occurrences", () => {
  test("execution: fits at 18 rows and 152 occurrences with no shared result nodes; stops one below each", () => {
    const m = new ProgramWork();
    const r = runSeries({ operandRows: 18, occurrences: 152, resultNodes: 0 }, m);
    fits(r);
    assert.deepEqual([m.operandRows, m.resultNodes], [18, 0], "neither project nor where spends the shared node allowance");
    assert.ok(r.ok);
    const run = r.run as ProgramRun;
    const ins = [0, 1, 2].map((k) => runInstruction(run, k));
    assert.deepEqual(ins.map((x) => (x.executed ? x.occurrences : -1)), [80, 66, 6]);
    assert.deepEqual(ins.map((x) => (x.executed ? x.operation!.resultNodes : -1)), [38, 14, 6]);
    assert.deepEqual(ins.map((x) => (x.executed ? x.operation!.inputSize : -1)), [8, 8, 2]);
    for (const lower of [{ operandRows: 17 }, { occurrences: 151 }]) assert.throws(() => runSeries(lower), ExecutionLimit, JSON.stringify(lower));
  });
  test("calculation: fits at 18 rows and 152 occurrences with no result nodes; stops one below each", () => {
    const inputs = inputsOf(itemsOf(seriesRun()).basis, SERIES_GRAPH);
    const meter = new CalculationWork();
    assert.ok(calculateLowered(inputs, { operandRows: 18, occurrences: 152, resultNodes: 0 }, meter).ok);
    assert.equal(meter.operandRows, 18);
    for (const lower of [{ operandRows: 17 }, { occurrences: 151 }]) assert.throws(() => calculateLowered(inputs, lower), ExecutionLimit, JSON.stringify(lower));
  });
  test("all eight predicates inspected on one fresh meter, on the run and on the calculation: 66 occurrences, 14 comparisons and components, 74 octets", () => {
    const p = seriesRun();
    assert.ok(p.r.outcome.ok);
    const fromRun = runInstruction(p.r.outcome.run, 1);
    assert.ok(fromRun.executed && fromRun.operation !== null);
    const c = calculationInstruction(calculated(itemsOf(p).basis, SERIES_GRAPH), 0, 1);
    assert.ok(c.executed && c.operation === "where");
    for (const kept of [fromRun.operation, c.run as OperationRun]) {
      const meter = new ExpressionWork();
      const each: number[][] = [];
      for (let i = 0; i < 8; i += 1) {
        const before = [meter.executed, meter.values.comparisons, meter.values.components, meter.values.octets];
        inspectPredicate(kept, i, meter);
        each.push([meter.executed - before[0]!, meter.values.comparisons - before[1]!, meter.values.components - before[2]!, meter.values.octets - before[3]!]);
      }
      assert.deepEqual(each, [[6, 1, 1, 0], [9, 2, 2, 6], [9, 2, 2, 9], [9, 2, 2, 14], [9, 2, 2, 14], [6, 1, 1, 2], [9, 2, 2, 17], [9, 2, 2, 12]]);
      assert.deepEqual([meter.executed, meter.values.comparisons, meter.values.components, meter.values.octets], [66, 14, 14, 74]);
    }
  });
});

// ---------------------------------------------------------------------------------------------
// RoleSeries

function runRole(stem: string, o: { operandRows?: number; occurrences?: number; steps?: number }, meter = new ProgramWork()) {
  const hexes = roleArgHexes({ stem, version: "v1" });
  const args = PARAM_NAMES.map((nm, i) => [nm, valueOf(hexes[i]!)] as const);
  return runContextWith(ROLE_GRAPH, args, ["keep"], null, accordTable(storesOf(), []), [["u", [0, 1]]], [], () => true, meter,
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
      const m = new ProgramWork();
      fits(runRole(stem, { operandRows: 17, steps: 1195, occurrences: 1195 }, m));
      assert.deepEqual([m.operandRows, m.demands.correct.rules.expressions.executed, m.demands.correct.rules.predicateRuns], [17, 1195, 45]);
      for (const lower of [{ operandRows: 16 }, { steps: 1194 }, { occurrences: 1194 }]) {
        assert.throws(() => runRole(stem, lower), ExecutionLimit, JSON.stringify(lower));
      }
      const inputs = inputsOf(itemsOf(roleRun({ stem, version: "v1" })).basis, ROLE_GRAPH);
      const meter = new CalculationWork();
      assert.ok(calculateLowered(inputs, { operandRows: 17, ruleSteps: 1195 }, meter).ok);
      assert.equal(meter.rule.expressions.executed, 1195);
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
      const probe = new ExpressionWork();
      judgmentSiteItems(j, t, s, "predicate", at, probe);
      assert.equal(probe.executed, steps);
      const limits = { ...RULE_LIMITS, steps };
      const reused = new ExpressionWork();
      for (let k = 0; k < 3; k += 1) {
        assert.ok(judgmentSiteItems(j, t, s, "predicate", at, reused, limits));
        assert.ok(calculationSiteItems(calc, 0, 0, t, s, "predicate", at, reused, limits));
      }
      assert.equal(reused.executed, 6 * steps, "fresh allowances on repeated inspections");
      assert.throws(() => judgmentSiteItems(j, t, s, "predicate", at, new ExpressionWork(), { ...limits, steps: steps - 1 }), ExecutionLimit);
      assert.throws(() => calculationSiteItems(calc, 0, 0, t, s, "predicate", at, new ExpressionWork(), { ...limits, steps: steps - 1 }), ExecutionLimit);
    }
  });

  test("a component crossing in a rule: C at (1,3) with two components stops at the role prefix after 24 occurrences, 3 comparisons and 2 components", () => {
    const p = roleRun({ stem: "use", version: "v1" });
    assert.ok(p.r.outcome.ok);
    const j = judgmentOf(p.r.outcome.run, "a", "f");
    const calc = calculated(itemsOf(p).basis, ROLE_GRAPH);
    for (const open of [(m: ExpressionWork, l: typeof RULE_LIMITS) => judgmentSiteItems(j, 0, 0, "predicate", [1, 3], m, l),
      (m: ExpressionWork, l: typeof RULE_LIMITS) => calculationSiteItems(calc, 0, 0, 0, 0, "predicate", [1, 3], m, l)]) {
      const m = new ExpressionWork();
      assert.throws(() => open(m, { ...RULE_LIMITS, components: 2 }), ExecutionLimit);
      assert.deepEqual([m.executed, m.values.comparisons, m.values.components], [24, 3, 2]);
      // sourceOK and targetOK each compare two equal Refs, one visit per octet.
      assert.equal(m.values.octets, 2 * 32, "the stopped prefix has examined no Text");
      // One more component compares "uses" with "use" before stopping at signerOK.
      const next = new ExpressionWork();
      assert.throws(() => open(next, { ...RULE_LIMITS, components: 3 }), ExecutionLimit);
      assert.equal(next.values.octets, 2 * 32 + 2 * 3);
      const n = new ExpressionWork();
      const all = new ExpressionWork();
      assert.ok(open(all, RULE_LIMITS));
      assert.ok(open(n, { ...RULE_LIMITS, components: all.values.components }), "fits at its own count");
      assert.throws(() => open(new ExpressionWork(), { ...RULE_LIMITS, components: all.values.components - 1 }), ExecutionLimit);
      // Fresh allowances: the same lowered limit fits again on the same meter.
      for (let k = 0; k < 3; k += 1) assert.ok(open(n, { ...RULE_LIMITS, components: all.values.components }));
    }
  });
});

// ---------------------------------------------------------------------------------------------
// The where probe

describe("a prefix after 64 List equalities on a supplied where over one row", () => {
  const boolT: ValueType = { kind: "bool" };
  const listT: ValueType = { kind: "list", of: boolT };
  const textT: ValueType = { kind: "text" };
  const list = (n: number): Value => {
    const r = makeValue(listT, Array.from({ length: n }, (_, i) => ({ kind: "bool", value: i % 3 === 0 })), new ValueWork());
    assert.ok(r.ok);
    return r.value;
  };
  const text = (value: string): Value => {
    const r = makeValue(textT, { kind: "text", value }, new ValueWork());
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
  const no = makeValue(boolT, { kind: "bool", value: false }, new ValueWork());
  assert.ok(no.ok);
  test("prefix checks two Text tags without a structural type comparison", () => {
    // As in 3.4, a fixed scalar kind needs no type walk. Equality compares the two inferred types.
    const t = ["literal", text("abc")];
    for (const [tag, visits] of [["prefix", 0], ["eq", 1]] as const) {
      const meter = new ExpressionWork();
      assert.ok(checkExpression([tag, t, t], undefined, [], meter).ok);
      assert.deepEqual([meter.checked, meter.values.typeChecks], [3, visits], tag);
    }
  });
  const oneRow = (): Value => {
    const r = makeValue({ kind: "set", of: { kind: "record", fields: [] } }, [[]], new ValueWork());
    assert.ok(r.ok);
    return r.value;
  };
  const run = (last: number, e = "", f = "") => {
    const predicate = ["if", conjunction(), ["prefix", ["literal", text(e)], ["literal", text(f)]], ["literal", no.value]];
    const op = checkOperation(["where", ["A"], predicate], params as never);
    assert.ok(op.ok);
    const meter = new ExpressionWork();
    const go = () => runOperation(op.operation, [["A", oneRow()], ["x", list(16383)], ["y", list(16383)], ["u", list(last)], ["v", list(last)]], meter);
    return { go, meter };
  };
  /** The octets of binding alone: the same bindings under the predicate false. Name lookups charge Text octets. */
  const bindingOctets = () => {
    const base = checkOperation(["where", ["A"], ["literal", no.value]], params as never);
    assert.ok(base.ok);
    const meter = new ExpressionWork();
    assert.ok(runOperation(base.operation, [["A", oneRow()], ["x", list(1)], ["y", list(1)], ["u", list(1)], ["v", list(1)]], meter).ok);
    assert.deepEqual([meter.values.comparisons, meter.values.components], [0, 0]);
    return meter.values.octets;
  };
  test("equal Lists of 16,383 everywhere: the equalities spend 64 × 16,384 components and the prefix stops before its first", () => {
    const { go, meter } = run(16383);
    assert.equal(64 * 16384, MAX_OPERATION_COMPONENTS);
    assert.throws(go, ExecutionLimit);
    assert.equal(meter.values.components, MAX_OPERATION_COMPONENTS, "no component past the allowance");
    assert.equal(meter.values.comparisons, 65, "the prefix counts its comparison, then stops at its component");
    assert.equal(meter.values.octets, bindingOctets(), "the prefix charged no octet");
  });
  test("a nonempty prefix examines its operands only when one component remains", () => {
    const binding = bindingOctets();
    const stopped = run(16383, "abcdef", "abc");
    assert.throws(stopped.go, ExecutionLimit);
    assert.equal(stopped.meter.values.octets, binding);
    const fit = run(16382, "abcdef", "abc");
    const r = fit.go();
    assert.ok(r.ok);
    assert.equal(r.run.resultSize, 1);
    assert.equal(fit.meter.values.octets, binding + 2 * 3);
  });
  test("the last pair one shorter: the whole predicate fits exactly and keeps the row", () => {
    const { go, meter } = run(16382);
    const r = go();
    assert.ok(r.ok);
    assert.equal(r.run.resultSize, 1);
    assert.equal(meter.values.components, MAX_OPERATION_COMPONENTS);
    assert.deepEqual([meter.values.comparisons, meter.values.octets], [65, bindingOctets()], "two empty operands: no octet");
  });
});
