import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { lowered, PROGRAM_LIMITS, runContextWith } from "../src/internal/program.ts";
import { runCall, runInstanceInstruction, runInstruction, type ProgramRun } from "../src/program.ts";
import { ExecutionLimit } from "../src/restricted.ts";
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

type Lower = { operandRows?: number; occurrences?: number; resultNodes?: number };
const limitsOf = (o: Lower) => lowered({ ...PROGRAM_LIMITS, ...o });
const UNIQUE_GRAPH = graphOf(UNIQUE, []);
const CITE_GRAPH = graphOf(UNIQUE_CITE, [CITE, POINTED, UNIQUE]);

function runUnique(o: Lower, left: number, right: number) {
  const i = uniqueInputs({ left, right });
  return runContextWith(UNIQUE_GRAPH, i.args(), ["support"], null, [], [], [], () => true, limitsOf(o));
}
function runUniqueCite(o: Lower, x: number, y: number) {
  const i = uniqueCiteInputs({ left: 31, x, y });
  return runContextWith(CITE_GRAPH, i.args(), ["support"], null, i.table([]), i.assignments, [], () => true, limitsOf(o));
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

describe("Unique (31,13): 13 operand rows, 61 occurrences and 85 shared result nodes", () => {
  test("execution: fits each total and stops one below", () => {
    const r = runUnique({ operandRows: 13, occurrences: 61, resultNodes: 85 }, 31, 13);
    fits(r);
    const run = (r as { run: ProgramRun }).run;
    const found = runInstruction(run, 0);
    assert.ok(found.executed && found.operation);
    assert.equal(found.operation.resultNodes, 85, "17 type, 1 Set, 5 × 6, 9 + 9 + 10 + 9");
    assert.equal(found.operation.storage().groups, 3);
    // Below each total.
    for (const lower of [{ operandRows: 12 }, { occurrences: 60 }, { resultNodes: 84 }, { resultNodes: 17 }] as Lower[]) {
      assert.throws(() => runUnique(lower, 31, 13), ExecutionLimit, JSON.stringify(lower));
    }
  });

  test("calculation from the transported Basis: the same fits and stops", () => {
    const basis = itemsOf(uniqueRun({ left: 31, right: 13 })).basis;
    const inputs = inputsOf(basis, UNIQUE_GRAPH);
    assert.ok(calculateLowered(inputs, { operandRows: 13, occurrences: 61, resultNodes: 85 }).ok);
    for (const lower of [{ operandRows: 12 }, { occurrences: 60 }, { resultNodes: 84 }, { resultNodes: 17 }] as Lower[]) {
      assert.throws(() => calculateLowered(inputs, lower), ExecutionLimit, JSON.stringify(lower));
    }
  });
});

describe("Unique with an empty side: every key of the other side still runs", () => {
  test("(0,15) and (31,0) result node counts", () => {
    for (const [left, right, nodes] of [[0, 15, 18], [31, 0, 18 + 5 * 6]] as const) {
      const r = runUnique({}, left, right);
      fits(r);
      const found = runInstruction((r as { run: ProgramRun }).run, 0);
      assert.ok(found.executed && found.operation);
      assert.equal(found.operation.resultNodes, nodes, "17 type nodes, the Set and 6 per miss");
    }
  });
});

describe("Unique (31,15): 53 key occurrences finish before the ambiguity", () => {
  test("execution: stops at 52 occurrences or 17 nodes; at 53 with just 18 nodes the semantic outcome", () => {
    for (const lower of [{ occurrences: 52 }, { resultNodes: 17 }]) {
      assert.throws(() => runUnique(lower, 31, 15), ExecutionLimit, JSON.stringify(lower));
    }
    const r = runUnique({ occurrences: 53, resultNodes: 18 }, 31, 15);
    assert.equal(refusal(r), `ambiguous [["instructions",0]]`);
  });

  test("calculation: the published (31,13) Basis with available edited to mask 15 fails during calculation, not before", () => {
    const basis = itemsOf(uniqueRun({ left: 31, right: 13 })).basis;
    const edited = withArgument(basis, 1, availableHex(availableAt(15)));
    const inputs = inputsOf(edited, UNIQUE_GRAPH);
    for (const lower of [{ occurrences: 52 }, { resultNodes: 17 }]) {
      assert.throws(() => calculateLowered(inputs, lower), ExecutionLimit, JSON.stringify(lower));
    }
    assert.equal(calculateLowered(inputs, { occurrences: 53, resultNodes: 18 }).ok, false);
  });
});

describe("UniqueCite (31,0,0) and (31,0,1)", () => {
  test("execution: 32 operand rows, 142 occurrences and 66 shared result nodes; fit and cross each by one", () => {
    fits(runUniqueCite({ operandRows: 32, occurrences: 142, resultNodes: 66 }, 0, 0));
    for (const lower of [{ operandRows: 31 }, { occurrences: 141 }, { resultNodes: 65 }] as Lower[]) {
      assert.throws(() => runUniqueCite(lower, 0, 0), ExecutionLimit, JSON.stringify(lower));
    }
  });

  test("execution at (31,0,1): the second right key takes the total to 134; at 133 a stop before ambiguity", () => {
    assert.equal(refusal(runUniqueCite({ occurrences: 134 }, 0, 1)), `ambiguous [["instructions",1],["instructions",0]]`);
    assert.throws(() => runUniqueCite({ occurrences: 133 }, 0, 1), ExecutionLimit);
  });

  test("calculation: the same fits from (31,0,0)'s Basis; y edited to 1 meets the ambiguity at 134, stops at 133", () => {
    const basis = itemsOf(uniqueCiteRun({ left: 31, x: 0, y: 0 })).basis;
    const inputs = inputsOf(basis, CITE_GRAPH);
    assert.ok(calculateLowered(inputs, { operandRows: 32, occurrences: 142, resultNodes: 66 }).ok);
    for (const lower of [{ operandRows: 31 }, { occurrences: 141 }, { resultNodes: 65 }]) {
      assert.throws(() => calculateLowered(inputs, lower), ExecutionLimit, JSON.stringify(lower));
    }
    const edited = inputsOf(withArgument(basis, 3, ar("01", ar(int(1), int(1)))), CITE_GRAPH);
    assert.equal(calculateLowered(edited, { occurrences: 134 }).ok, false);
    assert.throws(() => calculateLowered(edited, { occurrences: 133 }), ExecutionLimit);
  });
});

describe("Unique called twice on (31,13): one shared result allowance across instances", () => {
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
  const go = (o: Lower) => runContextWith(graph, args(), ["first", "second"], null, [], [], [], () => true, limitsOf(o));

  test("fits at 170 nodes; stops at 169", () => {
    const r = go({ resultNodes: 170 });
    fits(r);
    const run = (r as { run: ProgramRun }).run;
    for (const k of [0, 1]) {
      const c = runCall(run, 0, k);
      assert.ok(c.executed);
      assert.deepEqual([0, 1].map((j) => runInstanceInstruction(run, c.child, j).executed), [true, true], "each call runs found and shown");
    }
    assert.throws(() => go({ resultNodes: 169 }), ExecutionLimit);
  });

  test("fresh allowances: each run fits at 170 again", () => {
    fits(go({ resultNodes: 170 }));
    fits(go({ resultNodes: 170 }));
    assert.throws(() => go({ resultNodes: 169 }), ExecutionLimit);
  });

  test("calculation shares 170 nodes across the two calls and stops at 169", () => {
    const report = retain({
      selection: () => selectionOf(TWICE, [UNIQUE]), args, answers: ["first", "second"], table: () => [],
    });
    const inputs = inputsOf(itemsOf(report).basis, graph);
    assert.ok(calculateLowered(inputs, { resultNodes: 170 }).ok);
    assert.throws(() => calculateLowered(inputs, { resultNodes: 169 }), ExecutionLimit);
    assert.ok(calculateLowered(inputs, { resultNodes: 170 }).ok);
  });
});
