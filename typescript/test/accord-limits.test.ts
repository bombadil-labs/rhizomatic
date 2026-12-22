// Slice 3.49 (docs/alg2/3-49-program-correlate.md), evidence 5: work on the full Accord of Replay §22 on
// both the run path and the calculation of its Basis, with private lowerings; a shared rule allowance
// crossed in a later child, a comparison crossed while indexing and a predicate crossed after a hit;
// growth on modest shared groups, all hits and all misses; handles, copies, direct imports, meter reuse
// and the module load order.
//
// Hand figures (the brief's work table, derived again here). One correction: one step. S, H and P are
// all u = (L,R): six slot positions. Uses: 20 incoming (two roles at five Refs in two stores) and 8
// source (pointers(a..d) in two stores): 28. Embedded key octets: an incoming key pair {role, target
// Ref} is 64 octets for quotes and 62 for uses, and a {ref Ref} key pair 45: 10 × (64 + 62) + 8 × 45 =
// 1,620. Operand rows: D 1, roles 2, grants 7: 10.
// Rule steps: one outer leaf per pair (5), four per E (field, field, row, extract) on ten source rows
// (40), three per F (some, field, row) on seven grants (21), and per predicate run 8, 16, 22 or 27 by
// the first failed comparison or a completed membership. Under uses, a → f: rows 0 and 1 give 8 + 3 ×
// 27 each and row 3 (quotes) 8 + 3 × 22: 252; b → f: 22 + 3 × 8 = 46; c → a: 27 + 16 = 43; c → b: 16 +
// 27 = 43; d → c: nothing. 384 in all, 450 with the rest. Under quotes: 74 + 74 + 89 = 237, 27 + 24 =
// 51, 22 + 16 = 38, 16 + 22 = 38: 364, so 430. Predicate comparison components: one per equality
// reached and one for the membership of K in a one- or two-key set: uses 6 × 1 + 2 × 2 + 4 × 3 + 8 × 4
// = 54; quotes 6 + 4 + 8 × 3 + 4 × 4 = 50. The 3.38 index and lookups add 85 (the brief's private
// figure for this witness; not rederived by hand here): 139 and 135.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { describe, test } from "node:test";
import { checkProgram, programInstruction, ProgramWork, type ProgramGraph, type RunProgramResult } from "../src/program.ts";
import { lowered, PROGRAM_LIMITS, runContextWith, type ProgramLimits } from "../src/internal/program.ts";
import { DEFAULT_SEQUENCE_LIMITS, type SequenceLimits } from "../src/internal/sequence.ts";
import { LIMITS } from "../src/internal/totals.ts";
import { ExecutionLimit } from "../src/restricted.ts";
import { bindRule, RULE_LIMITS, RuleWork, ruleOperands, type Value } from "../src/value.ts";
import { bindProgramRule } from "../src/internal/value/rule.ts";
import { CalculationWork, calculationCorrelate, calculationPair } from "../src/calculation.ts";
import { calculateLowered, inputsOf } from "./calculation-fixture.ts";
import { graphOf } from "./restrictions-helpers.ts";
import { retain, valueOf } from "./retain-fixture.ts";
import { selectionOf } from "./root-fixture.ts";
import { arg, call, iface, imp, port, src } from "./calls-fixture.ts";
import { decl, opd, program, X } from "./policy-fixture.ts";
import {
  a, ACCORD, ACCORD_FORM, ACCORD_RULE, accord, accordInputs, accordTable, ar, argHexes, bs, claimOfItems, f, G_T, grantsHex, I_T, itemsOf, K, PARAM_NAMES,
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
function run(o: Limited, meter = new ProgramWork(), graph: ProgramGraph = ACCORD_GRAPH(), args = argsOf(), selection = ["keep"]): RunProgramResult {
  return runContextWith(graph, args, selection, null, accordTable(storesOf(), []), [["u", [0, 1]]], [], () => true, meter,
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
        new ProgramWork(), ACCORD_GRAPH(), args));
      stops(() => run({ sequence: { widths: 5 } }, new ProgramWork(), ACCORD_GRAPH(), args));
      stops(() => run({ sequence: { uses: 27 } }, new ProgramWork(), ACCORD_GRAPH(), args));
      stops(() => run({ program: { operandRows: 9 } }, new ProgramWork(), ACCORD_GRAPH(), args));
      stops(() => run({ program: { occurrences: F.steps - 1 } }, new ProgramWork(), ACCORD_GRAPH(), args));
      stops(() => run({ rule: { steps: F.steps - 1 } }, new ProgramWork(), ACCORD_GRAPH(), args));
      stops(() => run({ rule: { components: F.components - 1 } }, new ProgramWork(), ACCORD_GRAPH(), args));
      stops(() => run({ sequence: { steps: 0 } }, new ProgramWork(), ACCORD_GRAPH(), args));
      // The meters: five visits, seven F keys, ten lookups (one per source row, so ten E keys), one
      // index of four groups, twenty predicate runs, the hits and positions (seven index rows + hits).
      const m = new ProgramWork();
      fits(run({}, m, ACCORD_GRAPH(), args));
      assert.equal(m.operandRows, 10);
      const r = m.demands.correct.rules;
      assert.deepEqual([r.visits, r.keys, r.lookups, r.indexes, r.groups, r.predicateRuns, r.hits, r.positions],
        [5, 7, 10, 1, 4, 20, F.hits, F.positions]);
      assert.equal(r.expressions.executed, F.steps);
    });

    test(`${role}, calculation: one read, six slot positions, 28 uses, 1,620 key octets, ten operand rows, ${FIGURES[role].steps} steps, ${FIGURES[role].components} components`, () => {
      const F = FIGURES[role];
      const inputs = inputsOf(items({ role }).basis, ACCORD_GRAPH());
      const base = { reads: 1, widths: 6, uses: 28, keyOctets: 1620, operandRows: 10, ruleSteps: F.steps, ruleComponents: F.components };
      const meter = new CalculationWork();
      assert.ok(calculateLowered(inputs, base, meter).ok);
      assert.deepEqual([meter.rule.visits, meter.rule.indexes, meter.rule.predicateRuns, meter.rule.hits], [5, 1, 20, F.hits]);
      for (const k of Object.keys(base) as (keyof typeof base)[]) stops(() => calculateLowered(inputs, { ...base, [k]: base[k] - 1 }));
    });
  }

  test("repeated operands are charged at each appearance: or(form, form) needs 17 operand rows; 16 stop", () => {
    // D and roles cost 1 + 2. Each appearance adds all seven grants, even when
    // the outer or skips its second leaf and both sites borrow the same Value.
    const program = accord({ rule: ACCORD_RULE(X.bin("or", ACCORD_FORM(), ACCORD_FORM())) });
    const twice = graphOf(program, []);
    const m = new ProgramWork();
    fits(run({ program: { operandRows: 17 } }, m, twice));
    stops(() => run({ program: { operandRows: 16 } }, new ProgramWork(), twice));
    const inputs = inputsOf(items({ program }).basis, twice);
    const calc = new CalculationWork();
    assert.ok(calculateLowered(inputs, { operandRows: 17 }, calc).ok);
    stops(() => calculateLowered(inputs, { operandRows: 16 }));

    // Both paths build two independent indexes and visit the ten source rows twice.
    assert.deepEqual([m.operandRows, calc.operandRows], [17, 17]);
    for (const rule of [m.demands.correct.rules, calc.rule]) {
      assert.deepEqual([rule.indexes, rule.keys, rule.lookups], [2, 14, 20]);
    }
  });

  test("a comparison crosses while indexing: seven F keys, no predicate run, no index", () => {
    const m = new ProgramWork();
    stops(() => run({ rule: { components: 3 } }, m));
    const r = m.demands.correct.rules;
    assert.deepEqual([r.keys, r.predicateRuns, r.indexes], [7, 0, 0]);
    const meter = new CalculationWork();
    stops(() => calculateLowered(inputsOf(items().basis, ACCORD_GRAPH()), { ruleComponents: 3 }, meter));
    assert.deepEqual([meter.rule.predicateRuns, meter.rule.indexes], [0, 0]);
  });

  test("a predicate crosses after a hit: at 113 steps the fourth run at a → f crosses after the hit at grant 3; at 86 the third crosses before it", () => {
    // a → f row 0: E (4), the index (21), j = 1 (b's grant, 8), j = 2 ((a,{J},f): reaches membership, 27, no K: no hit),
    // j = 3 ((a,{J,K},f), 27, a hit) ends at 87; j = 4 would end at 114. At 86 run 3 crosses with no hit yet; at 113 run 4
    // crosses after the first hit.
    const m = new ProgramWork();
    stops(() => run({ rule: { steps: 113 } }, m));
    assert.deepEqual([m.demands.correct.rules.predicateRuns, m.demands.correct.rules.hits], [4, 1]);
    const m2 = new ProgramWork();
    stops(() => run({ rule: { steps: 86 } }, m2));
    assert.deepEqual([m2.demands.correct.rules.predicateRuns, m2.demands.correct.rules.hits], [3, 0]);
    const meter = new CalculationWork();
    stops(() => calculateLowered(inputsOf(items().basis, ACCORD_GRAPH()), { ruleSteps: 113 }, meter));
    assert.deepEqual([meter.rule.predicateRuns, meter.rule.hits], [4, 1]);
  });
});

// ---------------------------------------------------------------------------------------------
// A shared allowance crossed in a later child, on both paths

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
  test("run path: 854 steps fit; 853 stop in the second child, after both indexes exist", () => {
    const graph = graphOf(TWICE, [JUDGE]);
    fits(run({ rule: { steps: 854 } }, new ProgramWork(), graph, args(), ["one", "two"]));
    const m = new ProgramWork();
    stops(() => run({ rule: { steps: 853 } }, m, graph, args(), ["one", "two"]));
    assert.equal(m.demands.correct.rules.indexes, 2);
  });
  test("calculation: the transported Basis verifies; 853 stop with two indexes, 854 fit with each child's own decisions", () => {
    const graph = graphOf(TWICE, [JUDGE]);
    const recipient = {
      ...accordInputs(), selection: () => selectionOf(TWICE, [JUDGE]), args: () => args(), answers: ["one", "two"], candidates: [],
    };
    const x = itemsOf(retain(recipient));
    assert.ok(verifyAccord(claimOfItems(x), {}, recipient as never).r.ok);
    const inputs = inputsOf(x.basis, graph);
    const meter = new CalculationWork();
    stops(() => calculateLowered(inputs, { ruleSteps: 853 }, meter));
    assert.equal(meter.rule.indexes, 2);
    const fit = calculateLowered(inputs, { ruleSteps: 854 });
    assert.ok(fit.ok);
    // c → a (pair 2) suppresses in one (grant 6) and disputes in two.
    assert.deepEqual([0, 1].map((c) => [calculationPair(fit.calculation, c, 2).disposition, calculationCorrelate(fit.calculation, c, 2, 0, 0)!.combinations]),
      [["suppress", [[0, 6]]], ["dispute", []]]);
  });
});

// ---------------------------------------------------------------------------------------------
// Growth: modest shared groups, all hits and all misses

/** A Key of 32 octets for synthetic grants: byte i at the end. */
const keyN = (i: number) => "00".repeat(31) + i.toString(16).padStart(2, "0");
/** n grants (a, {K, keyN(i)}, f): distinct rows, all with target f and ref a, all listing K. */
const hitGrants = (n: number) => ar(G_T, ar(...Array.from({ length: n }, (_, i) => ar(bs(a), ar(...[keyN(i + 1), K].sort().map(bs)), bs(f)))));
/** n grants naming a target no pointer reaches: (a, {K}, keyN(i)) as Refs. */
const missGrants = (n: number) => ar(G_T, ar(...Array.from({ length: n }, (_, i) => ar(bs(a), ar(bs(K)), bs(keyN(i + 1))))));

describe("growth on modest shared groups, all hits and all misses", () => {
  const measure = (grants: string) => {
    const m = new ProgramWork();
    const args = argsOf().map(([nm, v]) => (nm === "grants" ? [nm, valueOf(grants)] : [nm, v]) as [string, Value]);
    fits(run({}, m, ACCORD_GRAPH(), args));
    return m.demands.correct.rules;
  };
  test("all hits: a → f's three Ref rows and b → f's one row each test the whole group; hits only at a's two uses rows", () => {
    for (const n of [1, 2, 4, 8, 16]) {
      const r = measure(hitGrants(n));
      // One shared group of n rows; key f at a's rows 0, 1, 3 and b's row 0: 4n predicate runs, 2n hits.
      assert.deepEqual([r.keys, r.groups, r.lookups, r.predicateRuns, r.hits], [n, 1, 10, 4 * n, 2 * n], `n ${n}`);
      // Whole-key comparisons: the index ≤ n⌈log₂ n⌉ + n − 1, ten lookups ≤ 10⌈log₂ 2⌉.
      const bound = n * Math.ceil(Math.log2(Math.max(n, 1))) + Math.max(n - 1, 0) + 10 * 1;
      assert.ok(r.keyComparisons <= bound, `n ${n}: ${r.keyComparisons} > ${bound}`);
    }
  });
  test("all misses: n F keys and ten lookups, no predicate run, whatever n", () => {
    for (const n of [1, 4, 16, 64]) {
      const r = measure(missGrants(n));
      assert.deepEqual([r.keys, r.lookups, r.predicateRuns, r.hits], [n, 10, 0, 0], `n ${n}`);
      const bound = n * Math.ceil(Math.log2(n + 2)) + n + 10 * Math.ceil(Math.log2(n + 2));
      assert.ok(r.keyComparisons <= bound, `n ${n}: ${r.keyComparisons} > ${bound}`);
    }
  });
});

// ---------------------------------------------------------------------------------------------
// Handles, copies, meter reuse, imports and load order

describe("handles, copies and boundaries", () => {
  test("a program correlate rule binds only through bindProgramRule; wrong relations refuse; forged handles throw", () => {
    const r = checkProgram(unhex(ACCORD));
    assert.ok(r.ok);
    const rule = programInstruction(r.plan, 0).correct!.rule;
    assert.equal(ruleOperands(rule), 1);
    const values: [string, Value][] = [["K", valueOf(ar("07", bs(K)))], ["role", valueOf(ar("02", tx("uses")))]];
    assert.deepEqual(bindRule(rule, values), { ok: false, reason: "invalid-binding" });
    const grants = valueOf(grantsHex());
    assert.equal(bindProgramRule(rule, values, [grants], new RuleWork()).ok, true);
    assert.deepEqual(bindProgramRule(rule, values, [], new RuleWork()), { ok: false, reason: "invalid-binding" });
    assert.deepEqual(bindProgramRule(rule, values, [grants, grants], new RuleWork()), { ok: false, reason: "invalid-binding" });
    assert.deepEqual(bindProgramRule(rule, values, [valueOf(ar(I_T, ar()))], new RuleWork()), { ok: false, reason: "invalid-binding" });
    assert.throws(() => bindProgramRule(rule, values, [{} as Value], new RuleWork()), TypeError);
  });

  test("meter reuse carries only counts: two runs on one meter give equal results and doubled counts", () => {
    const m = new ProgramWork();
    const first = run({}, m);
    fits(first);
    const once = { ...m.demands.correct.rules.toJSON() } as Record<string, unknown>;
    const second = run({}, m);
    fits(second);
    const twice = m.demands.correct.rules.toJSON() as Record<string, unknown>;
    for (const k of ["visits", "keys", "lookups", "predicateRuns", "hits", "indexes"]) assert.equal(twice[k], 2 * (once[k] as number), k);
    // A lowered allowance on a reused meter is per run: the second run fits 450 steps again.
    fits(run({ rule: { steps: 450 } }, m));
    const meter = new CalculationWork();
    const inputs = inputsOf(items().basis, ACCORD_GRAPH());
    assert.ok(calculateLowered(inputs, { ruleSteps: 450 }, meter).ok);
    assert.ok(calculateLowered(inputs, { ruleSteps: 450 }, meter).ok);
    assert.equal(meter.rule.predicateRuns, 40);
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
