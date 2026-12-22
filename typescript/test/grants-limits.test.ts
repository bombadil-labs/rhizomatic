import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { describe, test } from "node:test";
import { checkProgram, programInstruction, type ProgramGraph, type RunProgramResult } from "../src/program.ts";
import { lowered, PROGRAM_LIMITS, runContextWith, type ProgramLimits } from "../src/internal/program.ts";
import { DEFAULT_SEQUENCE_LIMITS, type SequenceLimits } from "../src/internal/sequence.ts";
import { LIMITS } from "../src/internal/totals.ts";
import { RULE_LIMITS, bindRule, ruleOperands, type Value } from "../src/value.ts";
import { bindProgramRule } from "../src/internal/value/rule.ts";
import { calculateLowered, inputsOf } from "./calculation-fixture.ts";
import { graphOf } from "./restrictions-helpers.ts";
import { labOf, tableOf } from "./handoff-fixture.ts";
import { calculationExists, calculationPair } from "../src/calculation.ts";
import { selectionOf } from "./root-fixture.ts";
import { retain, valueOf } from "./retain-fixture.ts";
import { decl, opd, program, X } from "./policy-fixture.ts";
import { HEADER_T as HEADER_T_HEX } from "./hand.ts";
import {
  argHexes, ar, claimOfItems, EXISTS, G_T, GRANT_EXISTS, grantsHex, JUDGE, TWICE, I_T, itemsOf, K, keyHex, PARAM_NAMES, PERMIT, permitInputs, R_T,
  refsHex, ROLES_HEX, b, tx, unhex, verifyOn, type Items6,
} from "./grants-fixture.ts";
import { fits, stops } from "./helpers/programs.ts";

interface Limited {
  program?: Partial<ProgramLimits>;
  sequence?: Partial<Omit<SequenceLimits, "joint">>;
  rule?: Partial<typeof RULE_LIMITS>;
}
const PERMIT_GRAPH = (() => {
  let g: ProgramGraph | undefined;
  return () => (g ??= graphOf(PERMIT, []));
})();
const argsOf = (): [string, Value][] => PARAM_NAMES.map((nm, i) => [nm, valueOf(argHexes()[i]!)]);
function run(o: Limited, graph: ProgramGraph = PERMIT_GRAPH(), args = argsOf(), selection = ["keep"]): RunProgramResult {
  return runContextWith(graph, args, selection, null, tableOf(labOf("withdraw"), [], { order: ["M", "A"] }), [["u", [0, 1]]], [], () => true,
    lowered({ ...PROGRAM_LIMITS, ...o.program }), { ...DEFAULT_SEQUENCE_LIMITS, ...o.sequence, joint: { ...LIMITS } } as SequenceLimits,
    { ...RULE_LIMITS, ...o.rule });
}

let FULL: Items6 | undefined;
const full = () => (FULL ??= itemsOf(retain(permitInputs())));

describe("full Permit: fit at the hand totals and cross by one", () => {
  test("run path: two steps, eight slot positions, six uses, nine operand rows, 73 rule steps", () => {
    fits(run({ sequence: { steps: 2, widths: 8, uses: 6 }, program: { operandRows: 9 }, rule: { steps: 73 } }));
    stops(() => run({ sequence: { steps: 1 } }));
    stops(() => run({ sequence: { widths: 7 } }));
    stops(() => run({ sequence: { uses: 5 } }));
    stops(() => run({ program: { operandRows: 8 } }));
    stops(() => run({ rule: { steps: 72 } }));
  });

  test("repeated operands are charged at each appearance: or(g, g) needs 14 operand rows; 13 stops", () => {
    // The read's key 1, D 1, roles 1, grants 5 twice, headers 1.
    const twice = graphOf(permitTwice(), []);
    fits(run({ program: { operandRows: 14 } }, twice));
    stops(() => run({ program: { operandRows: 13 } }, twice));
  });

  test("program work counts each executed rule step once: 73 occurrences fit, 72 stop", () => {
    fits(run({ program: { occurrences: 73 } }));
    stops(() => run({ program: { occurrences: 72 } }));
  });

  test("a lookup in a one-row index costs one whole-key comparison and no build: components 0 stop at the lookup", () => {
    const only = ar(tx("correct"), opd("D"), tx("u"), opd("roles"), tx("u"), tx("u"),
      ar(ar(ar(X.bin("and", X.literal("00", "f4"), HEADER_ONLY), tx("dispute"))), tx("ignore")));
    const t1 = graphOf(programWith(only), []);
    fits(run({}, t1));
    stops(() => run({ rule: { components: 0 } }, t1));
  });

  test("calculation: two reads, eight slot positions, six uses, 350 key octets, nine operand rows, 73 rule steps", () => {
    const inputs = inputsOf(full().basis, PERMIT_GRAPH());
    const base = { reads: 2, widths: 8, uses: 6, keyOctets: 350, operandRows: 9, ruleSteps: 73 };
    assert.ok(calculateLowered(inputs, base).ok);
    for (const k of Object.keys(base) as (keyof typeof base)[]) {
      stops(() => calculateLowered(inputs, { ...base, [k]: base[k] - 1 }));
    }
  });

  test("19 comparison components cover both indexes, both lookups and all predicate comparisons", () => {
    fits(run({ rule: { components: 19 } }));
    stops(() => run({ rule: { components: 18 } }));
    const inputs = inputsOf(full().basis, PERMIT_GRAPH());
    assert.ok(calculateLowered(inputs, { ruleComponents: 19 }).ok);
    stops(() => calculateLowered(inputs, { ruleComponents: 18 }));
  });

  test("test 0 alone costs 60 steps and test 1 alone 13; a predicate after the hit at row 2 crosses at 50", () => {
    const only = (tests: string) => ar(tx("correct"), opd("D"), tx("u"), opd("roles"), tx("u"), tx("u"), ar(ar(tests), tx("ignore")));
    const t0 = graphOf(programWith(only(ar(GRANT_EXISTS(), tx("suppress")))), []);
    const t1 = graphOf(programWith(only(ar(X.bin("and", X.literal("00", "f4"), HEADER_ONLY), tx("dispute")))), []);
    fits(run({ rule: { steps: 60 } }, t0));
    stops(() => run({ rule: { steps: 59 } }, t0));
    fits(run({ rule: { steps: 13 } }, t1));
    stops(() => run({ rule: { steps: 12 } }, t1));
    stops(() => run({ rule: { steps: 50 } }, t0));
  });

  test("a comparison crosses while indexing; a later instance crosses the shared allowance", () => {
    stops(() => run({ rule: { components: 3 } }));
    // Two calls of one judge: 60 steps with all grants, then E 2 + F 4 + 13 + 8 + 1 = 28 with grants 1 and 4.
    const graph = graphOf(TWICE, [JUDGE]);
    const args = [["D", refsHex(b)], ["roles", ROLES_HEX], ["all", grantsHex()], ["some", grantsHex([1, 4])], ["wanted", keyHex(K)]] as const;
    const go = (steps: number) => run({ rule: { steps } }, graph, args.map(([nm, h]) => [nm, valueOf(h)]), ["one", "two"]);
    fits(go(88));
    stops(() => go(87));

    const recipient = {
      ...permitInputs(), selection: () => selectionOf(TWICE, [JUDGE]),
      args: () => args.map(([name, h]) => [name, valueOf(h)] as const), answers: ["one", "two"], candidates: [],
    };
    const x = itemsOf(retain(recipient));
    assert.ok(verifyOn(claimOfItems(x), recipient).r.ok);
    const inputs = inputsOf(x.basis, graph);
    stops(() => calculateLowered(inputs, { ruleSteps: 87 }));
    const fit = calculateLowered(inputs, { ruleSteps: 88 });
    assert.ok(fit.ok);
    assert.deepEqual([0, 1].map((c) => {
      const e = calculationExists(fit.calculation, c, 0, 0, 0)!;
      return [calculationPair(fit.calculation, c, 0).disposition, e.group, e.hits];
    }), [["suppress", [1, 2, 3, 4], [2, 3]], ["ignore", [0, 1], []]]);
  });
});

/** Permit with test 0 or(g, g): the grants operand twice. */
function permitTwice(): string {
  return programWith(ar(tx("correct"), opd("D"), tx("u"), opd("roles"), tx("u"), tx("u"),
    ar(ar(ar(X.bin("or", GRANT_EXISTS(), GRANT_EXISTS()), tx("suppress")), ar(X.bin("and", X.literal("00", "f4"), HEADER_ONLY), tx("dispute"))), tx("ignore"))));
}

/** Permit's declarations around one correction operation. */
function programWith(fix: string): string {
  return program({
    params: [decl.param("D", "relation", I_T), decl.param("roles", "relation", R_T), decl.param("keys", "relation", I_T),
      decl.param("grants", "relation", G_T), decl.param("wanted", "value", "07"), decl.param("inspect", "value", "07"), decl.param("idle", "value", "00")],
    slots: [decl.slot("u")],
    instructions: [decl.ins("headers", ar(tx("read"), tx("u"), tx("body"), opd("keys"))), decl.ins("fix", fix)],
    outputs: [decl.out("keep", I_T, opd("fix", "survivors"))],
  });
}
const HEADER_ONLY = EXISTS(opd("headers", "rows"), X.field(X.row, "source"), X.field(X.field(X.row, "key"), "ref"),
  X.bin("eq", X.field(X.field(X.field(X.row, "g"), "value"), "author"), X.param("inspect")));

describe("handles, copies and boundaries", () => {
  test("a program rule binds only through bindProgramRule: bindRule refuses; wrong relations refuse; forged handles throw", () => {
    const r = checkProgram(unhex(PERMIT));
    assert.ok(r.ok);
    const rule = programInstruction(r.plan, 1).correct!.rule;
    assert.equal(ruleOperands(rule), 2);
    // The rule declares every value parameter of the program: wanted, inspect and idle.
    const values: [string, Value][] = [["idle", valueOf(ar("00", "f4"))], ["inspect", valueOf(keyHex(K))], ["wanted", valueOf(keyHex(K))]];
    assert.deepEqual(bindRule(rule, values), { ok: false, reason: "invalid-binding" });
    const grants = valueOf(grantsHex());
    const header = valueOf(ar(ar("0d", ar("0e", ar())), ar()));
    const headers = valueOf(ar(ar("0d", ar("0e", ar(ar(tx("key"), ar("0e", ar(ar(tx("ref"), "06")))), ar(tx("value"), HEADER_T_HEX)))), ar()));
    assert.equal(bindProgramRule(rule, values, [grants, headers]).ok, true);
    assert.deepEqual(bindProgramRule(rule, values, [grants]), { ok: false, reason: "invalid-binding" });
    assert.deepEqual(bindProgramRule(rule, values, [grants, grants]), { ok: false, reason: "invalid-binding" });
    assert.deepEqual(bindProgramRule(rule, values, [grants, header]), { ok: false, reason: "invalid-binding" });
    assert.throws(() => bindProgramRule(rule, values, [grants, {} as Value]), TypeError);
    assert.throws(() => bindProgramRule({} as never, values, []), TypeError);
  });

  test("each changed source module loaded first keeps the program, calculation and value boundaries", () => {
    for (const first of ["value", "internal/program", "internal/calculation", "program", "calculation"]) {
      const probe = spawnSync(process.execPath, ["--input-type=module", "-e", `
        import assert from "node:assert/strict";
        const load = name => import(new URL(name + ".ts", ${JSON.stringify(new URL("../src/", import.meta.url))}));
        await load(${JSON.stringify(first)});
        const { checkProgram, runExistsOperand } = await load("program");
        const { calculationExists, calculationExistsRow } = await load("calculation");
        const { ruleOperand } = await load("value");
        const { bindProgramRule } = await load("internal/value/rule");
        for (const f of [runExistsOperand, calculationExists, calculationExistsRow, ruleOperand]) assert.throws(() => f({}, 0, 0, 0, 0), TypeError);
        assert.throws(() => bindProgramRule({}, [], []), TypeError);
        const bytes = Uint8Array.from(Buffer.from(${JSON.stringify(PERMIT)}, "hex"));
        assert.equal(checkProgram(bytes).ok, true);
      `], { timeout: 30_000, encoding: "utf8" });
      assert.equal(probe.status, 0, first + ": " + probe.stderr);
    }
  });
});
