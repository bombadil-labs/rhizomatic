import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { describe, test } from "node:test";
import { checkProgram, programInstruction, runProgramContext, type ProgramGraph, type RunProgramResult } from "../src/program.ts";
import type { Limits } from "../src/limits.ts";
import { ExecutionLimit } from "../src/restricted.ts";
import { bindRule, ruleOperands, type Value } from "../src/value.ts";
import { bindProgramRule } from "../src/internal/value/rule.ts";
import { calculationCorrelate, calculationPair } from "../src/calculation.ts";
import { calculateLowered, inputsOf } from "./calculation-fixture.ts";
import { graphOf } from "./restrictions-helpers.ts";
import { retain, valueOf } from "./retain-fixture.ts";
import { selectionOf } from "./root-fixture.ts";
import { arg, call, iface, imp, port, src } from "./calls-fixture.ts";
import { decl, opd, program, X } from "./policy-fixture.ts";
import {
  ACCORD, ACCORD_FORM, ACCORD_RULE, accord, accordInputs, accordTable, ar, argHexes, bs, claimOfItems, G_T, grantsHex, I_T, itemsOf, K, PARAM_NAMES,
  PARAMS, sha, storesOf, tx, unhex, verifyAccord, type AccordRun, type Items6,
} from "./accord-fixture.ts";
import { fits } from "./helpers/programs.ts";

const ACCORD_GRAPH = (() => {
  let g: ProgramGraph | undefined;
  return () => (g ??= graphOf(ACCORD, []));
})();
const argsOf = (o: AccordRun = {}): [string, Value][] => PARAM_NAMES.map((nm, i) => [nm, valueOf(argHexes(o)[i]!)]);
function run(limits?: Limits, graph: ProgramGraph = ACCORD_GRAPH(), args = argsOf(), selection = ["keep"]): RunProgramResult {
  return runProgramContext(graph, args, selection, null, accordTable(storesOf(), []), [["u", [0, 1]]], [], () => true, limits);
}
const stops = (g: () => unknown) => assert.throws(g, ExecutionLimit);
const cache = new Map<string, Items6>();
const items = (o: AccordRun = {}) => {
  const k = JSON.stringify(o);
  if (!cache.has(k)) cache.set(k, itemsOf(retain(accordInputs(o))));
  return cache.get(k)!;
};

describe("full Accord: defaults pass and lowered limits stop", () => {
  for (const role of ["uses", "quotes"] as const) {
    test(`${role}, run and calculation: defaults pass; lowered keyColumns and steps stop`, () => {
      const args = argsOf({ role });
      fits(run(undefined, ACCORD_GRAPH(), args));
      stops(() => run({ keyColumns: 27 }, ACCORD_GRAPH(), args));
      stops(() => run({ steps: 100 }, ACCORD_GRAPH(), args));
      const inputs = inputsOf(items({ role }).basis, ACCORD_GRAPH());
      assert.ok(calculateLowered(inputs, {}).ok);
      stops(() => calculateLowered(inputs, { keyColumns: 27 }));
      stops(() => calculateLowered(inputs, { steps: 100 }));
    });
  }

  test("repeated operands pass under defaults and stop under lowered steps", () => {
    const program = accord({ rule: ACCORD_RULE(X.bin("or", ACCORD_FORM(), ACCORD_FORM())) });
    const twice = graphOf(program, []);
    fits(run(undefined, twice));
    stops(() => run({ steps: 10 }, twice));
    const inputs = inputsOf(items({ program }).basis, twice);
    assert.ok(calculateLowered(inputs, {}).ok);
    stops(() => calculateLowered(inputs, { steps: 10 }));
  });
});

const JUDGE = program({
  params: PARAMS(), slots: [decl.slot("v")],
  instructions: [decl.ins("fix", ar(tx("correct"), opd("D"), tx("v"), opd("roles"), tx("v"), tx("v"), ACCORD_RULE()))],
  outputs: [decl.out("survivors", I_T, opd("fix", "survivors"))],
});
const judgeCall = (grants: string) => call("judge",
  [arg("D", "relation", opd("D")), arg("roles", "relation", opd("roles")), arg("grants", "relation", opd(grants)), arg("K", "value", X.param("K")),
    arg("role", "value", X.param("role"))], [src("v", "u")], ["survivors"]);
const TWICE = program({
  params: [...PARAMS(), decl.param("some", "relation", G_T)], slots: [decl.slot("u")],
  imports: [imp("judge", sha(JUDGE), iface(PARAMS(), [decl.slot("v")], [port("survivors", I_T)]))],
  instructions: [decl.ins("one", judgeCall("grants")), decl.ins("two", judgeCall("some"))],
  outputs: [decl.out("one", I_T, opd("one", "survivors")), decl.out("two", I_T, opd("two", "survivors"))],
});

describe("a later child crosses the shared step allowance", () => {
  const args = (): [string, Value][] => [...argsOf(), ["some", valueOf(grantsHex([0, 1, 2, 3, 4, 5]))]];
  test("run path: defaults pass and lowered steps stop", () => {
    const graph = graphOf(TWICE, [JUDGE]);
    fits(run(undefined, graph, args(), ["one", "two"]));
    stops(() => run({ steps: 500 }, graph, args(), ["one", "two"]));
  });
  test("calculation: the transported Basis verifies; defaults pass with each child's own decisions and lowered steps stop", () => {
    const graph = graphOf(TWICE, [JUDGE]);
    const recipient = {
      ...accordInputs(), selection: () => selectionOf(TWICE, [JUDGE]), args: () => args(), answers: ["one", "two"], candidates: [],
    };
    const x = itemsOf(retain(recipient));
    assert.ok(verifyAccord(claimOfItems(x), {}, recipient as never).r.ok);
    const inputs = inputsOf(x.basis, graph);
    stops(() => calculateLowered(inputs, { steps: 500 }));
    const fit = calculateLowered(inputs, {});
    assert.ok(fit.ok);
    // c → a (pair 2) suppresses in one (grant 6) and disputes in two.
    assert.deepEqual([0, 1].map((c) => [calculationPair(fit.calculation, c, 2).disposition, calculationCorrelate(fit.calculation, c, 2, 0, 0)!.combinations]),
      [["suppress", [[0, 6]]], ["dispute", []]]);
  });
});

describe("handles, copies and boundaries", () => {
  test("a program correlate rule binds only through bindProgramRule; wrong relations refuse; forged handles throw", () => {
    const r = checkProgram(unhex(ACCORD));
    assert.ok(r.ok);
    const rule = programInstruction(r.plan, 0).correct!.rule;
    assert.equal(ruleOperands(rule), 1);
    const values: [string, Value][] = [["K", valueOf(ar("07", bs(K)))], ["role", valueOf(ar("02", tx("uses")))]];
    assert.deepEqual(bindRule(rule, values), { ok: false, reason: "invalid-binding" });
    const grants = valueOf(grantsHex());
    assert.equal(bindProgramRule(rule, values, [grants]).ok, true);
    assert.deepEqual(bindProgramRule(rule, values, []), { ok: false, reason: "invalid-binding" });
    assert.deepEqual(bindProgramRule(rule, values, [grants, grants]), { ok: false, reason: "invalid-binding" });
    assert.deepEqual(bindProgramRule(rule, values, [valueOf(ar(I_T, ar()))]), { ok: false, reason: "invalid-binding" });
    assert.throws(() => bindProgramRule(rule, values, [{} as Value]), TypeError);
  });

  test("each changed source module loaded first keeps the program, calculation and value boundaries", () => {
    for (const first of ["value", "internal/program", "internal/calculation", "program", "calculation"]) {
      const probe = spawnSync(process.execPath, ["--max-old-space-size=1500", "--input-type=module", "-e", `
        import assert from "node:assert/strict";
        const load = name => import(new URL(name + ".ts", ${JSON.stringify(new URL("../src/", import.meta.url))}));
        await load(${JSON.stringify(first)});
        const { checkProgram, programInstruction, runCorrelateOperand } = await load("program");
        const { calculationCorrelate, calculationCorrelatePointer, calculationCorrelateRow } = await load("calculation");
        const { ruleCorrelateOperand, judgmentCorrelate } = await load("value");
        const { calculationCorrelateSite } = await load("internal/value/basis-rule");
        for (const g of [runCorrelateOperand, calculationCorrelate, ruleCorrelateOperand, judgmentCorrelate]) assert.throws(() => g({}, 0, 0, 0, 0), TypeError);
        for (const g of [calculationCorrelatePointer, calculationCorrelateRow]) assert.throws(() => g({}, 0, 0, 0, 0, 0), TypeError);
        assert.throws(() => calculationCorrelateSite({}, {}, 0, 0), TypeError);
        const bytes = Uint8Array.from(Buffer.from(${JSON.stringify(ACCORD)}, "hex"));
        const r = checkProgram(bytes);
        assert.equal(r.ok, true);
        assert.equal(ruleCorrelateOperand(programInstruction(r.plan, 0).correct.rule, 0, 0), 0);
        assert.throws(() => calculationCorrelateSite(programInstruction(r.plan, 0).correct.rule, {}, 0, 0), TypeError);
      `], { timeout: 60_000, encoding: "utf8" });
      assert.equal(probe.status, 0, first + ": " + probe.stderr);
    }
  });
});
