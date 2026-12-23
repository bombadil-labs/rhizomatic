import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { Limits } from "../src/limits.ts";
import { runCall, runInstanceInstruction, runInstruction, runProgramContext } from "../src/internal/program.ts";
import { type ProgramRun } from "../src/program.ts";
import { ExecutionLimit } from "../src/limits.ts";
import { calculateLowered, inputsOf } from "./calculation-fixture.ts";
import { graphOf, refusal } from "./restrictions-helpers.ts";
import { arrayItems, retain } from "./retain-fixture.ts";
import { selectionOf } from "./root-fixture.ts";
import { itemsOf } from "./pointed-fixture.ts";
import { decl, opd, program } from "./policy-fixture.ts";
import { arg, call, imp } from "./calls-fixture.ts";
import {
  ar, availableAt, availableHex, CITE, clean, int, POINTED, sha, SUPPORT_T, UNIQUE, UNIQUE_CITE, UNIQUE_IFACE, UNIQUE_PARAMS, uniqueCiteInputs,
  uniqueCiteRun, uniqueInputs, uniqueRun,
} from "./unique-fixture.ts";

const UNIQUE_GRAPH = graphOf(UNIQUE, []);
const CITE_GRAPH = graphOf(UNIQUE_CITE, [CITE, POINTED, UNIQUE]);

function runUnique(limits: Limits | undefined, left: number, right: number) {
  const i = uniqueInputs({ left, right });
  return runProgramContext(UNIQUE_GRAPH, i.args(), ["support"], null, [], [], [], () => true, limits);
}
function runUniqueCite(limits: Limits | undefined, x: number, y: number) {
  const i = uniqueCiteInputs({ left: 31, x, y });
  return runProgramContext(CITE_GRAPH, i.args(), ["support"], null, i.table([]) as never, i.assignments ?? [], [], () => true, limits);
}
const fits = (r: { ok: boolean }) => assert.ok(r.ok, refusal(r as never));
/** Replace one root argument of a Basis, by ordinal, with another pair. */
function withArgument(basis: string, ordinal: number, pair: string): string {
  const top = arrayItems(basis);
  const args = arrayItems(top[6]!);
  const at = args.findIndex((g) => arrayItems(g)[0] === int(ordinal));
  assert.ok(at >= 0);
  args[at] = ar(int(ordinal), pair);
  top[6] = ar(...args);
  return ar(...top);
}

describe("Unique (31,13): defaults pass and lowered limits stop", () => {
  test("execution and calculation: exact result counts under defaults; lowered steps and runNodes stop", () => {
    const r = runUnique(undefined, 31, 13);
    fits(r);
    const run = (r as { run: ProgramRun }).run;
    const found = runInstruction(run, 0);
    assert.ok(found.executed && found.operation);
    assert.equal(found.operation.resultNodes, 85, "17 type, 1 Set, 5 × 6, 9 + 9 + 10 + 9");
    assert.equal(found.operation.storage().groups, 3);
    for (const lower of [{ steps: 30 }, { runNodes: 80 }] as Limits[]) {
      assert.throws(() => runUnique(lower, 31, 13), ExecutionLimit, JSON.stringify(lower));
    }
    const basis = itemsOf(uniqueRun({ left: 31, right: 13 })).basis;
    const inputs = inputsOf(basis, UNIQUE_GRAPH);
    assert.ok(calculateLowered(inputs, {}).ok);
    for (const lower of [{ steps: 30 }, { runNodes: 80 }] as Limits[]) {
      assert.throws(() => calculateLowered(inputs, lower), ExecutionLimit, JSON.stringify(lower));
    }
  });
});

describe("Unique with an empty side: every key of the other side still runs", () => {
  test("(0,15) and (31,0) result node counts", () => {
    for (const [left, right, nodes] of [[0, 15, 18], [31, 0, 18 + 5 * 6]] as const) {
      const r = runUnique(undefined, left, right);
      fits(r);
      const found = runInstruction((r as { run: ProgramRun }).run, 0);
      assert.ok(found.executed && found.operation);
      assert.equal(found.operation.resultNodes, nodes, "17 type nodes, the Set and 6 per miss");
    }
  });
});

describe("Unique (31,15): ambiguity under defaults and stop under lowered limits", () => {
  test("execution and calculation refuse ambiguous under defaults and stop under lowered steps or runNodes", () => {
    assert.equal(refusal(runUnique(undefined, 31, 15)), `ambiguous [["instructions",0]]`);
    for (const lower of [{ steps: 20 }, { runNodes: 17 }] as Limits[]) {
      assert.throws(() => runUnique(lower, 31, 15), ExecutionLimit, JSON.stringify(lower));
    }
    const basis = itemsOf(uniqueRun({ left: 31, right: 13 })).basis;
    const edited = withArgument(basis, 1, availableHex(availableAt(15)));
    const inputs = inputsOf(edited, UNIQUE_GRAPH);
    assert.equal(calculateLowered(inputs, {}).ok, false);
    for (const lower of [{ steps: 20 }, { runNodes: 17 }] as Limits[]) {
      assert.throws(() => calculateLowered(inputs, lower), ExecutionLimit, JSON.stringify(lower));
    }
  });
});

describe("UniqueCite (31,0,0) and (31,0,1)", () => {
  test("execution and calculation: defaults pass and lowered limits stop; y = 1 refuses ambiguous", () => {
    fits(runUniqueCite(undefined, 0, 0));
    for (const lower of [{ steps: 50 }, { runNodes: 60 }] as Limits[]) {
      assert.throws(() => runUniqueCite(lower, 0, 0), ExecutionLimit, JSON.stringify(lower));
    }
    assert.equal(refusal(runUniqueCite(undefined, 0, 1)), `ambiguous [["instructions",1],["instructions",0]]`);
    assert.throws(() => runUniqueCite({ steps: 50 }, 0, 1), ExecutionLimit);
    const basis = itemsOf(uniqueCiteRun({ left: 31, x: 0, y: 0 })).basis;
    const inputs = inputsOf(basis, CITE_GRAPH);
    assert.ok(calculateLowered(inputs, {}).ok);
    for (const lower of [{ steps: 50 }, { runNodes: 60 }] as Limits[]) {
      assert.throws(() => calculateLowered(inputs, lower), ExecutionLimit, JSON.stringify(lower));
    }
    const edited = inputsOf(withArgument(basis, 3, ar("01", ar(int(1), int(1)))), CITE_GRAPH);
    assert.equal(calculateLowered(edited, {}).ok, false);
    assert.throws(() => calculateLowered(edited, { steps: 50 }), ExecutionLimit);
  });
});

describe("Unique called twice on (31,13): one shared runNodes allowance across instances", () => {
  const TWICE = clean(program({
    params: UNIQUE_PARAMS,
    imports: [imp("unique", sha(UNIQUE), UNIQUE_IFACE)],
    instructions: [
      decl.ins("one", call("unique", [arg("asked", "relation", opd("asked")), arg("available", "relation", opd("available"))], [], ["support", "details"])),
      decl.ins("two", call("unique", [arg("asked", "relation", opd("asked")), arg("available", "relation", opd("available"))], [], ["support", "details"])),
    ],
    outputs: [decl.out("first", SUPPORT_T, opd("one", "support")), decl.out("second", SUPPORT_T, opd("two", "support"))],
  }));
  const graph = graphOf(TWICE, [UNIQUE]);
  const args = () => uniqueInputs({ left: 31, right: 13 }).args();
  const go = (limits?: Limits) => runProgramContext(graph, args(), ["first", "second"], null, [], [], [], () => true, limits);

  test("defaults pass with both calls executed; lowered runNodes stops on both paths", () => {
    const r = go();
    fits(r);
    const run = (r as { run: ProgramRun }).run;
    for (const k of [0, 1]) {
      const c = runCall(run, 0, k);
      assert.ok(c.executed);
      assert.deepEqual([0, 1].map((j) => runInstanceInstruction(run, c.child, j).executed), [true, true], "each call runs found and shown");
    }
    assert.throws(() => go({ runNodes: 150 }), ExecutionLimit);
    fits(go());
    const report = retain({
      selection: () => selectionOf(TWICE, [UNIQUE]), args, answers: ["first", "second"], table: () => [],
    });
    const inputs = inputsOf(itemsOf(report).basis, graph);
    assert.ok(calculateLowered(inputs, {}).ok);
    assert.throws(() => calculateLowered(inputs, { runNodes: 150 }), ExecutionLimit);
    assert.ok(calculateLowered(inputs, {}).ok);
  });
});
