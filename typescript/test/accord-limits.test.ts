import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { describe, test } from "node:test";
import { checkProgram, programInstruction, type ProgramGraph, type RunProgramResult } from "../src/program.ts";
import { lowered, PROGRAM_LIMITS, runContextWith, type ProgramLimits } from "../src/internal/program.ts";
import { DEFAULT_SEQUENCE_LIMITS, type SequenceLimits } from "../src/internal/sequence.ts";
import { LIMITS } from "../src/internal/totals.ts";
import { ExecutionLimit } from "../src/restricted.ts";
import { bindRule, RULE_LIMITS, ruleOperands, type Value } from "../src/value.ts";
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

interface Limited {
  program?: Partial<ProgramLimits>;
  sequence?: Partial<Omit<SequenceLimits, "joint">>;
  rule?: Partial<typeof RULE_LIMITS>;
}
const ACCORD_GRAPH = (() => {
  let g: ProgramGraph | undefined;
  return () => (g ??= graphOf(ACCORD, []));
})();
const argsOf = (o: AccordRun = {}): [string, Value][] => PARAM_NAMES.map((nm, i) => [nm, valueOf(argHexes(o)[i]!)]);
function run(o: Limited, graph: ProgramGraph = ACCORD_GRAPH(), args = argsOf(), selection = ["keep"]): RunProgramResult {
  return runContextWith(graph, args, selection, null, accordTable(storesOf(), []), [["u", [0, 1]]], [], () => true,
    lowered({ ...PROGRAM_LIMITS, ...o.program }), { ...DEFAULT_SEQUENCE_LIMITS, ...o.sequence, joint: { ...LIMITS } } as SequenceLimits,
    { ...RULE_LIMITS, ...o.rule });
}
const stops = (g: () => unknown) => assert.throws(g, ExecutionLimit);
const cache = new Map<string, Items6>();
const items = (o: AccordRun = {}) => {
  const k = JSON.stringify(o);
  if (!cache.has(k)) cache.set(k, itemsOf(retain(accordInputs(o))));
  return cache.get(k)!;
};
const FIGURES = { uses: { steps: 450, components: 139, hits: 5, positions: 12 }, quotes: { steps: 430, components: 135, hits: 2, positions: 9 } } as const;

describe("full Accord: fit at the hand totals and cross by one", () => {
  for (const role of ["uses", "quotes"] as const) {
    test(`${role}, run path: one step, six slot positions, 28 uses, ten operand rows, ${FIGURES[role].steps} rule steps, ${FIGURES[role].components} components`, () => {
      const args = argsOf({ role });
      const F = FIGURES[role];
      fits(run({ sequence: { steps: 1, widths: 6, uses: 28 }, program: { operandRows: 10, occurrences: F.steps }, rule: { steps: F.steps, components: F.components } },
        ACCORD_GRAPH(), args));
      stops(() => run({ sequence: { widths: 5 } }, ACCORD_GRAPH(), args));
      stops(() => run({ sequence: { uses: 27 } }, ACCORD_GRAPH(), args));
      stops(() => run({ program: { operandRows: 9 } }, ACCORD_GRAPH(), args));
      stops(() => run({ program: { occurrences: F.steps - 1 } }, ACCORD_GRAPH(), args));
      stops(() => run({ rule: { steps: F.steps - 1 } }, ACCORD_GRAPH(), args));
      stops(() => run({ rule: { components: F.components - 1 } }, ACCORD_GRAPH(), args));
      stops(() => run({ sequence: { steps: 0 } }, ACCORD_GRAPH(), args));
    });

    test(`${role}, calculation: one read, six slot positions, 28 uses, 1,620 key octets, ten operand rows, ${FIGURES[role].steps} steps, ${FIGURES[role].components} components`, () => {
      const F = FIGURES[role];
      const inputs = inputsOf(items({ role }).basis, ACCORD_GRAPH());
      const base = { reads: 1, widths: 6, uses: 28, keyOctets: 1620, operandRows: 10, ruleSteps: F.steps, ruleComponents: F.components };
      assert.ok(calculateLowered(inputs, base).ok);
      for (const k of Object.keys(base) as (keyof typeof base)[]) stops(() => calculateLowered(inputs, { ...base, [k]: base[k] - 1 }));
    });
  }

  test("repeated operands are charged at each appearance: or(form, form) needs 17 operand rows; 16 stop", () => {
    // D and roles cost 1 + 2. Each appearance adds all seven grants, even when
    // the outer or skips its second leaf and both sites borrow the same Value.
    const program = accord({ rule: ACCORD_RULE(X.bin("or", ACCORD_FORM(), ACCORD_FORM())) });
    const twice = graphOf(program, []);
    fits(run({ program: { operandRows: 17 } }, twice));
    stops(() => run({ program: { operandRows: 16 } }, twice));
    const inputs = inputsOf(items({ program }).basis, twice);
    assert.ok(calculateLowered(inputs, { operandRows: 17 }).ok);
    stops(() => calculateLowered(inputs, { operandRows: 16 }));
  });

  test("a comparison crosses while indexing", () => {
    stops(() => run({ rule: { components: 3 } }));
    stops(() => calculateLowered(inputsOf(items().basis, ACCORD_GRAPH()), { ruleComponents: 3 }));
  });

  test("a predicate crosses at lowered rule steps", () => {
    stops(() => run({ rule: { steps: 113 } }));
    stops(() => run({ rule: { steps: 86 } }));
    stops(() => calculateLowered(inputsOf(items().basis, ACCORD_GRAPH()), { ruleSteps: 113 }));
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

describe("a later child crosses the shared rule allowance", () => {
  // one: Accord's 450 steps. two, without grant 6: F 6 × 3 = 18, E 40, leaves 5, and the predicates of
  // uses less c → a row 0 (27) and c → b row 0 (16), whose key a now has an empty group: 341. 404 in all.
  const args = (): [string, Value][] => [...argsOf(), ["some", valueOf(grantsHex([0, 1, 2, 3, 4, 5]))]];
  test("run path: 854 steps fit; 853 stop in the second child", () => {
    const graph = graphOf(TWICE, [JUDGE]);
    fits(run({ rule: { steps: 854 } }, graph, args(), ["one", "two"]));
    stops(() => run({ rule: { steps: 853 } }, graph, args(), ["one", "two"]));
  });
  test("calculation: the transported Basis verifies; 853 stop, 854 fit with each child's own decisions", () => {
    const graph = graphOf(TWICE, [JUDGE]);
    const recipient = {
      ...accordInputs(), selection: () => selectionOf(TWICE, [JUDGE]), args: () => args(), answers: ["one", "two"], candidates: [],
    };
    const x = itemsOf(retain(recipient));
    assert.ok(verifyAccord(claimOfItems(x), {}, recipient as never).r.ok);
    const inputs = inputsOf(x.basis, graph);
    stops(() => calculateLowered(inputs, { ruleSteps: 853 }));
    const fit = calculateLowered(inputs, { ruleSteps: 854 });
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
