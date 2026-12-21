// Slice 3.60 (docs/alg2/3-60-unique.md), evidence 5: work. Exact fits and one below on execution and
// calculation with the existing private lower limits: Unique at (31,13), the ambiguity at (31,15) on
// execution and from the published Basis with the argument edit that causes it, UniqueCite at
// (31,0,0) and (31,0,1), and a wrapper that calls Unique twice on one shared result allowance, once
// and then again on one meter with fresh allowances. Every figure is derived on paper next to its
// assertion (see also the derivations in ./unique-fixture.ts).

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { CalculationWork } from "../src/calculation.ts";
import { lowered, PROGRAM_LIMITS, runContextWith } from "../src/internal/program.ts";
import { ProgramWork, runCall, runInstanceInstruction, runInstruction, type ProgramRun } from "../src/program.ts";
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

function runUnique(o: Lower, left: number, right: number, meter = new ProgramWork()) {
  const i = uniqueInputs({ left, right });
  return runContextWith(UNIQUE_GRAPH, i.args(), ["support"], null, [], [], [], () => true, meter, limitsOf(o));
}
function runUniqueCite(o: Lower, x: number, y: number, meter = new ProgramWork()) {
  const i = uniqueCiteInputs({ left: 31, x, y });
  return runContextWith(CITE_GRAPH, i.args(), ["support"], null, i.table([]), i.assignments, [], () => true, meter, limitsOf(o));
}
const counts = (m: ProgramWork) => [m.operandRows, m.expressions.executed, m.expressions.attachments, m.resultNodes];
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
  test("execution: fits each total and stops one below with the prefix derived", () => {
    const m = new ProgramWork();
    const r = runUnique({ operandRows: 13, occurrences: 61, resultNodes: 85 }, 31, 13, m);
    fits(r);
    // attach: 5 + 3 operand rows, E 5 × 5 and F 7 × 3 occurrences; shown: 5 rows, 3 × 5.
    assert.deepEqual(counts(m), [13, 61, 5, 85]);
    const run = (r as { run: ProgramRun }).run;
    const found = runInstruction(run, 0);
    assert.ok(found.executed && found.operation);
    assert.equal(found.operation.resultNodes, 85, "17 type, 1 Set, 5 × 6, 9 + 9 + 10 + 9");
    assert.equal(found.occurrences, 46);
    assert.equal(found.operation.storage().groups, 3);
    // Below each total.
    const below: [Lower, number[]][] = [
      // shown's 5 rows are refused after attach charged its 8: the attachment is complete.
      [{ operandRows: 12 }, [13, 46, 5, 85]],
      // shown's 15th occurrence is the 61st: all five attachments formed.
      [{ occurrences: 60 }, [13, 60, 5, 85]],
      // All 46 key occurrences run; the size check after the last request forms nothing.
      [{ resultNodes: 84 }, [8, 46, 0, 0]],
      // Room for the 17 type nodes but not the Set node: no key runs.
      [{ resultNodes: 17 }, [8, 0, 0, 0]],
    ];
    for (const [lower, want] of below) {
      const s = new ProgramWork();
      assert.throws(() => runUnique(lower, 31, 13, s), ExecutionLimit, JSON.stringify(lower));
      assert.deepEqual(counts(s), want, JSON.stringify(lower));
    }
  });

  test("calculation from the transported Basis: the same fits and stops", () => {
    const basis = itemsOf(uniqueRun({ left: 31, right: 13 })).basis;
    const inputs = inputsOf(basis, UNIQUE_GRAPH);
    const m = new CalculationWork();
    assert.ok(calculateLowered(inputs, { operandRows: 13, occurrences: 61, resultNodes: 85 }, m).ok);
    assert.deepEqual([m.operandRows, m.expression.executed, m.expression.attachments], [13, 61, 5]);
    for (const [lower, want] of [
      [{ operandRows: 12 }, [13, 46, 5]], [{ occurrences: 60 }, [13, 60, 5]], [{ resultNodes: 84 }, [8, 46, 0]], [{ resultNodes: 17 }, [8, 0, 0]],
    ] as const) {
      const s = new CalculationWork();
      assert.throws(() => calculateLowered(inputs, lower, s), ExecutionLimit, JSON.stringify(lower));
      assert.deepEqual([s.operandRows, s.expression.executed, s.expression.attachments], want, JSON.stringify(lower));
    }
  });
});

describe("Unique with an empty side: every key of the other side still runs", () => {
  test("(0,15): no left row, F on all four right rows (28); (31,0): E on all five left rows (25) and shown (15), 5 misses formed", () => {
    for (const [left, right, executed, attachments, nodes] of [[0, 15, 28, 0, 18], [31, 0, 25 + 15, 5, 18 + 5 * 6]] as const) {
      const m = new ProgramWork();
      fits(runUnique({}, left, right, m));
      assert.deepEqual([m.expressions.executed, m.expressions.attachments], [executed, attachments]);
      const found = runInstruction((runUnique({}, left, right) as { run: ProgramRun }).run, 0);
      assert.ok(found.executed && found.operation);
      assert.equal(found.operation.resultNodes, nodes, "17 type nodes, the Set and 6 per miss");
    }
  });
});

describe("Unique (31,15): 53 key occurrences finish before the ambiguity", () => {
  test("execution: stops at 52 occurrences or 17 nodes; at 53 with just 18 nodes the semantic outcome; the earlier miss forms no row", () => {
    for (const lower of [{ occurrences: 52 }, { resultNodes: 17 }]) {
      const s = new ProgramWork();
      assert.throws(() => runUnique(lower, 31, 15, s), ExecutionLimit, JSON.stringify(lower));
      assert.equal(s.expressions.attachments, 0);
    }
    const m = new ProgramWork();
    const r = runUnique({ occurrences: 53, resultNodes: 18 }, 31, 15, m);
    assert.equal(refusal(r), `ambiguous [["instructions",0]]`);
    // 5 × 5 + 4 × 7; a missed first and still nothing formed; nothing charged to the shared nodes.
    assert.deepEqual(counts(m), [9, 53, 0, 0]);
  });

  test("calculation: the published (31,13) Basis with available edited to mask 15 fails during calculation, not before", () => {
    const basis = itemsOf(uniqueRun({ left: 31, right: 13 })).basis;
    const edited = withArgument(basis, 1, availableHex(availableAt(15)));
    const inputs = inputsOf(edited, UNIQUE_GRAPH);
    for (const lower of [{ occurrences: 52 }, { resultNodes: 17 }]) {
      const s = new CalculationWork();
      assert.throws(() => calculateLowered(inputs, lower, s), ExecutionLimit, JSON.stringify(lower));
      assert.equal(s.ambiguities, 0);
    }
    const m = new CalculationWork();
    assert.equal(calculateLowered(inputs, { occurrences: 53, resultNodes: 18 }, m).ok, false);
    assert.deepEqual([m.ambiguities, m.negatives, m.expression.executed, m.expression.attachments, m.operandRows], [1, 1, 53, 0, 9]);
  });
});

describe("UniqueCite (31,0,0) and (31,0,1)", () => {
  test("execution: 32 operand rows, 142 occurrences and 66 shared result nodes; fit and cross each by one", () => {
    const m = new ProgramWork();
    fits(runUniqueCite({ operandRows: 32, occurrences: 142, resultNodes: 66 }, 0, 0, m));
    assert.deepEqual(counts(m), [32, 142, 5, 66]);
    for (const [lower, want] of [
      // shown's 5 rows are the last charge: 27 before it.
      [{ operandRows: 31 }, [32, 127, 5, 66]],
      [{ occurrences: 141 }, [32, 141, 5, 66]],
      // 18 + 30 + 9 + 9 = 66: at 65 the attachment sizes after every key and forms nothing.
      [{ resultNodes: 65 }, [27, 127, 0, 0]],
    ] as const) {
      const s = new ProgramWork();
      assert.throws(() => runUniqueCite(lower, 0, 0, s), ExecutionLimit, JSON.stringify(lower));
      assert.deepEqual(counts(s), want, JSON.stringify(lower));
    }
  });

  test("execution at (31,0,1): the second right key takes the total to 134; at 133 a stop before ambiguity", () => {
    const m = new ProgramWork();
    assert.equal(refusal(runUniqueCite({ occurrences: 134 }, 0, 1, m)), `ambiguous [["instructions",1],["instructions",0]]`);
    // 3 + 92 + 25 + 2 × 7.
    assert.deepEqual([m.expressions.executed, m.expressions.attachments, m.resultNodes], [134, 0, 0]);
    const s = new ProgramWork();
    assert.throws(() => runUniqueCite({ occurrences: 133 }, 0, 1, s), ExecutionLimit);
    assert.equal(s.expressions.executed, 133);
  });

  test("calculation: the same fits from (31,0,0)'s Basis; y edited to 1 meets the ambiguity at 134, stops at 133", () => {
    const basis = itemsOf(uniqueCiteRun({ left: 31, x: 0, y: 0 })).basis;
    const inputs = inputsOf(basis, CITE_GRAPH);
    const m = new CalculationWork();
    assert.ok(calculateLowered(inputs, { operandRows: 32, occurrences: 142, resultNodes: 66 }, m).ok);
    assert.deepEqual([m.operandRows, m.expression.executed, m.expression.attachments], [32, 142, 5]);
    for (const lower of [{ operandRows: 31 }, { occurrences: 141 }, { resultNodes: 65 }]) {
      assert.throws(() => calculateLowered(inputs, lower), ExecutionLimit, JSON.stringify(lower));
    }
    const edited = inputsOf(withArgument(basis, 3, ar("01", ar(int(1), int(1)))), CITE_GRAPH);
    const a = new CalculationWork();
    assert.equal(calculateLowered(edited, { occurrences: 134 }, a).ok, false);
    assert.deepEqual([a.ambiguities, a.expression.executed, a.expression.attachments], [1, 134, 0]);
    const b = new CalculationWork();
    assert.throws(() => calculateLowered(edited, { occurrences: 133 }, b), ExecutionLimit);
    assert.equal(b.ambiguities, 0);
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
  const go = (o: Lower, m = new ProgramWork()) => runContextWith(graph, args(), ["first", "second"], null, [], [], [], () => true, m, limitsOf(o));

  test("fits at 170 nodes; at 169 the first attachment and its projection finish, then both sets of keys in the second, five attachments in all", () => {
    const m = new ProgramWork();
    const r = go({ resultNodes: 170 }, m);
    fits(r);
    // Each call charges its two relation arguments (5 + 3) before its child runs, then the child's 13.
    assert.deepEqual(counts(m), [2 * (5 + 3) + 2 * 13, 122, 10, 170]);
    const run = (r as { run: ProgramRun }).run;
    for (const k of [0, 1]) {
      const c = runCall(run, 0, k);
      assert.ok(c.executed);
      assert.deepEqual([0, 1].map((j) => runInstanceInstruction(run, c.child, j).executed), [true, true], "each call runs found and shown");
    }
    const s = new ProgramWork();
    assert.throws(() => go({ resultNodes: 169 }, s), ExecutionLimit);
    // 61 in the first call, then 46 keys in the second; 5 attachments; 85 charged.
    assert.deepEqual([s.expressions.executed, s.expressions.attachments, s.resultNodes], [107, 5, 85]);
  });

  test("on one meter twice with fresh allowances: each run fits at 170 again", () => {
    const m = new ProgramWork();
    fits(go({ resultNodes: 170 }, m));
    fits(go({ resultNodes: 170 }, m));
    assert.deepEqual([m.expressions.executed, m.expressions.attachments, m.resultNodes], [244, 20, 340]);
    assert.throws(() => go({ resultNodes: 169 }, m), ExecutionLimit);
    assert.deepEqual([m.expressions.executed, m.expressions.attachments, m.resultNodes], [351, 25, 425]);
  });

  test("calculation shares 170 nodes across the two calls and stops before forming the second result at 169", () => {
    const report = retain({
      selection: () => selectionOf(TWICE, [UNIQUE]), args, answers: ["first", "second"], table: () => [],
    });
    const inputs = inputsOf(itemsOf(report).basis, graph);
    const m = new CalculationWork();
    const work = () => [m.operandRows, m.expression.executed, m.expression.attachments];
    // Each child spends 85 nodes. Each call passes 8 rows, attaches over 8 and projects 5.
    // The keys cost 46 occurrences per child and each completed projection adds 15.
    assert.ok(calculateLowered(inputs, { resultNodes: 170 }, m).ok);
    assert.deepEqual(work(), [42, 122, 10]);

    // Both sets of keys ran in the second child. Its projection never saw the five rows.
    assert.throws(() => calculateLowered(inputs, { resultNodes: 169 }, m), ExecutionLimit);
    assert.deepEqual(work(), [42 + 37, 122 + 107, 10 + 5]);

    // A stopped calculation leaves the counters on the meter and gets fresh room on retry.
    assert.ok(calculateLowered(inputs, { resultNodes: 170 }, m).ok);
    assert.deepEqual(work(), [42 + 37 + 42, 122 + 107 + 122, 10 + 5 + 10]);
  });
});
