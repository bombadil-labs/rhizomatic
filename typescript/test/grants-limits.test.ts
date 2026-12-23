import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { describe, test } from "node:test";
import type { Limits } from "../src/limits.ts";
import { checkProgram, programInstruction, runProgramContext, type ProgramGraph, type RunProgramResult } from "../src/program.ts";
import { bindRule, ruleOperands, type Value } from "../src/value.ts";
import { bindProgramRule } from "../src/internal/value/rule.ts";
import { calculateLowered, inputsOf } from "./calculation-fixture.ts";
import { graphOf } from "./restrictions-helpers.ts";
import { labOf, tableOf } from "./handoff-fixture.ts";
import { calculationExists, calculationPair } from "../src/calculation.ts";
import { selectionOf } from "./root-fixture.ts";
import { retain, valueOf } from "./retain-fixture.ts";
import { HEADER_T as HEADER_T_HEX, tx } from "./hand.ts";
import {
  argHexes, ar, claimOfItems, grantsHex, JUDGE, TWICE, itemsOf, K, keyHex, PARAM_NAMES, PERMIT, permitInputs,
  refsHex, ROLES_HEX, b, unhex, verifyOn, type Items6,
} from "./grants-fixture.ts";
import { fits, stops } from "./helpers/programs.ts";

const PERMIT_GRAPH = (() => {
  let g: ProgramGraph | undefined;
  return () => (g ??= graphOf(PERMIT, []));
})();
const argsOf = (): [string, Value][] => PARAM_NAMES.map((nm, i) => [nm, valueOf(argHexes()[i]!)]);
function run(limits?: Limits, graph: ProgramGraph = PERMIT_GRAPH(), args = argsOf(), selection = ["keep"]): RunProgramResult {
  return runProgramContext(graph, args, selection, null, tableOf(labOf("withdraw"), [], { order: ["M", "A"] }), [["u", [0, 1]]], [], () => true, limits);
}

let FULL: Items6 | undefined;
const full = () => (FULL ??= itemsOf(retain(permitInputs())));

describe("full Permit: defaults pass and lowered limits stop", () => {
  test("run and calculation pass defaults and stop under lowered keyColumns, outputOctets and steps", () => {
    fits(run({ keyColumns: 6 }));
    stops(() => run({ keyColumns: 5 }));
    stops(() => run({ steps: 50 }));
    const inputs = inputsOf(full().basis, PERMIT_GRAPH());
    assert.ok(calculateLowered(inputs, { keyColumns: 6, outputOctets: 350 }).ok);
    stops(() => calculateLowered(inputs, { keyColumns: 5 }));
    stops(() => calculateLowered(inputs, { outputOctets: 349 }));
    stops(() => calculateLowered(inputs, { steps: 50 }));
  });

  test("a later instance shares the step allowance on both run and calculation", () => {
    const graph = graphOf(TWICE, [JUDGE]);
    const args = [["D", refsHex(b)], ["roles", ROLES_HEX], ["all", grantsHex()], ["some", grantsHex([1, 4])], ["wanted", keyHex(K)]] as const;
    const go = (limits?: Limits) => run(limits, graph, args.map(([nm, h]) => [nm, valueOf(h)]), ["one", "two"]);
    fits(go());
    stops(() => go({ steps: 50 }));

    const recipient = {
      ...permitInputs(), selection: () => selectionOf(TWICE, [JUDGE]),
      args: () => args.map(([name, h]) => [name, valueOf(h)] as const), answers: ["one", "two"], candidates: [],
    };
    const x = itemsOf(retain(recipient));
    assert.ok(verifyOn(claimOfItems(x), recipient).r.ok);
    const inputs = inputsOf(x.basis, graph);
    stops(() => calculateLowered(inputs, { steps: 50 }));
    const fit = calculateLowered(inputs, {});
    assert.ok(fit.ok);
    assert.deepEqual([0, 1].map((c) => {
      const e = calculationExists(fit.calculation, c, 0, 0, 0)!;
      return [calculationPair(fit.calculation, c, 0).disposition, e.group, e.hits];
    }), [["suppress", [1, 2, 3, 4], [2, 3]], ["ignore", [0, 1], []]]);
  });
});

describe("handles, copies and boundaries", () => {
  test("a program rule binds only through bindProgramRule: bindRule refuses; wrong relations refuse; forged handles throw", () => {
    const r = checkProgram(unhex(PERMIT));
    assert.ok(r.ok);
    const rule = programInstruction(r.plan, 1).correct!.rule;
    assert.equal(ruleOperands(rule), 2);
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
