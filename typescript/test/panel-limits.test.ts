// Slice 3.53 (docs/alg2/3-53-panel-items.md), evidence 4: work and stops for Panel at mask 7 on the
// run path and on the calculation of a Basis, the inspection cost of one complete visit, the large
// summary case, fresh allowances on repeated preparations and membership without a scan.
//
// Hand figures for Panel variant 0 at mask 7.
//   Operand rows: cross reads offers in both roles (3 + 3), pairs reads cross (9), panels reads no
//   relation (0), board reads panels (3) and pairs (3): 6 + 9 + 0 + 6 = 21.
//   Shared result nodes: the join's type is Set, {left, right} and two offer rows of eight
//   (record, key record, two Entities, mapping, source, value, writer): 18; the Set's payload
//   node 1; nine pairs of 1 + 2 × 8: 153. 172 in all. board's type is Set, record, count, Set(Key)
//   (2), List(Set(Text)) (3) and Set(Set(Text)) (3): 11; its payload the Set node 1, {L}
//   1 + 1 + 2 + 1 + 1 = 6, {K} 1 + 1 + 2 + 3 + 3 = 10, {K,L} 1 + 1 + 3 + 7 + 4 = 16 (both D in line):
//   33. 44 in all. 216 shared. panels does not draw on it: its result has type 4 (Set, record,
//   Set, Key) and payload 1 + 3 + 4 + 3 = 11: 15.
//   Executed occurrences: the left key Set(T, [row.key, row.key]) is 1 + 2 × 2 = 5 on three rows,
//   the right key 1 + 2 = 3 on three rows: 24. The predicate member(true, Set(Bool, [lt(f(f(row)),
//   f(f(row)))])) is 1 + 1 + 1 + 1 + 3 + 3 = 10 on nine rows: 90. panels 4 + 4 + 4 + 3 = 15. The
//   grouping key Set(Key, [U, V]) is 7 on three pairs: 21. unique's value, line's value and line's
//   order term are 7 each on the three requested pairs: 63. 213 in all. Variant 1 keeps [K,K] and
//   [L]: panels 7, and only pair 1 is requested: 21 for the reducers, so 24 + 90 + 7 + 21 + 21 =
//   163. Variant 2 keeps [L,K]: 4, and pairs 0 and 2: 42, so 181. Variant 3: 24 + 90 + 21 = 135.
//   Inspection repeats each root once per preparation on the same figures: 213 in one complete
//   visit of variant 0, with no run or calculation charge.
//
// The large case. A holds one row, key true; E = row.key (2 occurrences). collect takes
// List(List(Bool), [p, p]) with p a List(Bool) of 32,768. The type is 3 nodes; each copy of p
// 32,769; with the List node the whole is 3 + 1 + 2 × 32,769 = 65,542 > 65,536. An empty domain
// requests nothing: the run evaluates E alone, 2 occurrences. Requesting true runs E (2), then the
// List (1), p (1) and p again (1): the second item's payload crosses, after five occurrences.
//
// Fresh allowances. A where predicate member(p, Set(List(Bool), [p, p])) on a 32,768-element p:
// the Set's one merge compares p with p, 1 + 32,768 components; member compares p with the single
// element, 32,769 more: 65,538 per row. Fifteen rows spend 983,070 of the run's 1,048,576.
// Twenty preparations on one meter spend 20 × 65,538 = 1,310,760, more than one allowance.
//
// Bounds on paper (brief, "Work and storage"). A preparation costs the declarations once (one
// parameter slot each), the selected tree once (one site record per constructor, a path step per
// node) and its own evaluation, which the fresh allowances bound at 1,048,576 occurrences, as many
// components and as many arithmetic units, with each constructed value at 65,536 nodes. The
// membership marks cost |A| octets and at most |A| visits once per run; for |A| = 1,048,576 that is
// one MiB and one pass. A query after preparation reads one mark and returns its data.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { ExecutionLimit } from "../src/restricted.ts";
import { ProgramWork, runInstruction, type ProgramGraph, type RunProgramResult } from "../src/program.ts";
import { checkProgramWith, lowered, PROGRAM_LIMITS, runContextWith, type ProgramLimits } from "../src/internal/program.ts";
import { CalculationWork } from "../src/calculation.ts";
import {
  checkOperation, checkSummary, ExpressionWork, inspectGrouping, inspectKey, inspectOrder, inspectPredicate, inspectReducer, inspectValues, makeValue,
  runOperation, runSummary, setElement, ValueWork, type ParameterDeclaration, type SummaryRun, type Value, type ValueType,
} from "../src/value.ts";
import { calculated, calculateLowered, inputsOf } from "./calculation-fixture.ts";
import { graphOf, refusal } from "./restrictions-helpers.ts";
import { retain } from "./retain-fixture.ts";
import { selectionOf } from "./root-fixture.ts";
import { itemsOf } from "./prefer-fixture.ts";
import { argsOf, calcSites, execSites, panel, PANEL, unhex, type Sites, type Variant } from "./panel-fixture.ts";

const fits = (r: RunProgramResult) => assert.ok(r.ok, `fits: ${refusal(r as never)}`);
const stops = (f: () => unknown, pattern?: RegExp) => assert.throws(f, pattern === undefined ? ExecutionLimit : pattern);
const graphs = new Map<string, ProgramGraph>();
const G = (h: string) => {
  let g = graphs.get(h);
  if (g === undefined) graphs.set(h, (g = graphOf(h, [])));
  return g;
};
const run = (h: string, limits: Partial<ProgramLimits>, meter = new ProgramWork(), mask = 7): RunProgramResult =>
  runContextWith(G(h), argsOf(mask), ["board"], null, [], [], [], () => true, meter, lowered({ ...PROGRAM_LIMITS, ...limits }));
const retained = (h: string) => retain({ selection: () => selectionOf(h, []), args: () => argsOf(7), answers: ["board"], candidates: ["eligible"], table: () => [] });
const inputsFor = (h: string) => inputsOf(itemsOf(retained(h)).basis, G(h));

describe("Panel at mask 7: exact fits and one below on both paths", () => {
  const BASE = { operandRows: 21, occurrences: 213, resultNodes: 216 };
  test("run path: 4 instructions, 21 operand rows, 216 shared result nodes (172 join, 44 board: 11 type and 33 payload), 213 occurrences; one below each stops; panels 15 on its own", () => {
    const m = new ProgramWork();
    const r = run(PANEL, BASE, m);
    fits(r);
    assert.deepEqual([m.executed, m.expressions.executed], [4, 213]);
    for (const k of Object.keys(BASE) as (keyof typeof BASE)[]) stops(() => run(PANEL, { [k]: BASE[k] - 1 }));
    assert.ok(checkProgramWith(unhex(PANEL), new ProgramWork(), lowered({ ...PROGRAM_LIMITS, instructions: 4 })).ok);
    stops(() => checkProgramWith(unhex(PANEL), new ProgramWork(), lowered({ ...PROGRAM_LIMITS, instructions: 3 })));
    assert.ok(r.ok);
    const s = execSites(r.run);
    assert.deepEqual([s.op(0).resultNodes, s.sum(3).resultNodes, s.vals(2).resultNodes], [172, 44, 15]);
  });
  test("calculation: the same figures from the Basis alone", () => {
    const inputs = inputsFor(PANEL);
    const meter = new CalculationWork();
    assert.ok(calculateLowered(inputs, BASE, meter).ok);
    assert.deepEqual([meter.instructions, meter.expression.executed], [4, 213]);
    for (const k of Object.keys(BASE) as (keyof typeof BASE)[]) stops(() => calculateLowered(inputs, { ...BASE, [k]: BASE[k] - 1 }));
  });
  test("variants 1, 2 and 3 take 163, 181 and 135 occurrences on both paths; one below stops", () => {
    for (const [v, n] of [[1, 163], [2, 181], [3, 135]] as [Variant, number][]) {
      const h = panel({ variant: v });
      const m = new ProgramWork();
      fits(run(h, { occurrences: n }, m));
      assert.equal(m.expressions.executed, n, `variant ${v}`);
      stops(() => run(h, { occurrences: n - 1 }));
      const c = new CalculationWork();
      assert.ok(calculateLowered(inputsFor(h), { occurrences: n }, c).ok, `variant ${v}`);
      assert.equal(c.expression.executed, n, `variant ${v}`);
      stops(() => calculateLowered(inputsFor(h), { occurrences: n - 1 }));
    }
  });
});

// ---------------------------------------------------------------------------------------------
// The inspection cost of one complete visit

/** Every root of every position once, on one meter: the brief's table, in its order. */
function visit(s: Sites, m: ExpressionWork): number[] {
  const per: number[] = [];
  const step = (f: () => unknown) => {
    const before = m.executed;
    f();
    per.push(m.executed - before);
  };
  const cross = s.op(0);
  for (let i = 0; i < cross.inputSize; i += 1) step(() => inspectKey(cross, "left", i, m));
  for (let i = 0; i < cross.rightSize; i += 1) step(() => inspectKey(cross, "right", i, m));
  const pairs = s.op(1);
  for (let i = 0; i < pairs.inputSize; i += 1) step(() => inspectPredicate(pairs, i, m));
  const panels = s.vals(2);
  for (let i = 0; i < panels.expressions; i += 1) step(() => inspectValues(panels, i, m));
  const board = s.sum(3);
  for (let i = 0; i < board.inputSize; i += 1) step(() => inspectGrouping(board, i, m));
  for (let i = 0; i < board.inputSize; i += 1) step(() => inspectReducer(board, i, 0, m));
  for (let i = 0; i < board.inputSize; i += 1) step(() => inspectReducer(board, i, 1, m));
  for (let i = 0; i < board.inputSize; i += 1) step(() => inspectOrder(board, i, 1, 0, m));
  return per;
}
const TABLE = [
  ...Array(3).fill(5), ...Array(3).fill(3), ...Array(9).fill(10), 4, 4, 4, 3, ...Array(3).fill(7), ...Array(9).fill(7),
];

describe("the inspection cost: the brief's table on a reused meter, independent of the run and the calculation", () => {
  test("one complete visit: 5 and 3 per key, 10 per predicate, 4, 4, 4, 3 per panel, 7 per grouping, value and order: 213 on execution and on the Basis", () => {
    const p = retained(PANEL);
    assert.ok(p.r.outcome.ok);
    const r = p.r.outcome.run;
    const calc = calculated(itemsOf(p).basis, G(PANEL));
    for (const [label, s] of [["run", execSites(r)], ["Basis", calcSites(calc)]] as const) {
      const m = new ExpressionWork();
      assert.deepEqual(visit(s, m), TABLE, label);
      assert.equal(m.executed, 213, label);
      // A second visit on the same meter doubles it exactly: each preparation is fresh and independent.
      visit(s, m);
      assert.equal(m.executed, 426, label);
    }
    // The run and the calculation keep their own figures: a fresh run still takes 213.
    const again = new ProgramWork();
    fits(run(PANEL, {}, again));
    assert.equal(again.expressions.executed, 213);
  });
  test("variant 1: an unrequested pair's value and order are null and add zero; grouping is still 7", () => {
    const p = retained(panel({ variant: 1 }));
    assert.ok(p.r.outcome.ok);
    const board = execSites(p.r.outcome.run).sum(3);
    const m = new ExpressionWork();
    for (const k of [0, 2]) {
      assert.equal(inspectReducer(board, k, 0, m), null);
      assert.equal(inspectReducer(board, k, 1, m), null);
      assert.equal(inspectOrder(board, k, 1, 0, m), null);
    }
    assert.equal(m.executed, 0);
    inspectGrouping(board, 0, m);
    assert.equal(m.executed, 7);
    inspectReducer(board, 1, 1, m);
    assert.equal(m.executed, 14);
  });
});

// ---------------------------------------------------------------------------------------------
// The large case

type Ty = ValueType;
const bool: Ty = { kind: "bool" };
const num: Ty = { kind: "number" };
const list = (of: Ty): Ty => ({ kind: "list", of });
const rel = (...fields: [string, Ty][]): Ty => ({ kind: "set", of: { kind: "record", fields } });
function make(type: Ty, input: unknown): Value {
  const r = makeValue(type, input, new ValueWork());
  assert.ok(r.ok);
  return r.value;
}
const B = (value: boolean) => ({ kind: "bool", value });
const N = (n: number) => ({ kind: "number", numerator: BigInt(n), denominator: 1n });
const bools = (n: number) => make(list(bool), Array.from({ length: n }, () => B(false)));

describe("the large case: a List of two copies of a 32,768-element List(Bool)", () => {
  const decls: ParameterDeclaration[] = [["A", "relation", rel(["key", bool])], ["K", "relation", rel(["key", bool])], ["p", "value", list(bool)]];
  const P = ["param", "p"];
  const item = ["summarize", ["K"], ["A"], ["field", ["row"], "key"], [["c", ["collect", ["list", list(bool), [P, P]]]]]];
  const A = make(decls[0]![2], [[["key", B(true)]]]);
  const p = bools(32_768);
  const runWith = (requests: boolean[], m: ExpressionWork) => {
    const c = checkSummary(item, decls);
    assert.ok(c.ok);
    return runSummary(c.summary, [["A", A], ["K", make(decls[1]![2], requests.map((b) => [["key", B(b)]]))], ["p", p]], m);
  };
  test("an empty domain runs the two grouping occurrences; grouping inspection takes 2; the value is null at no cost", () => {
    const m = new ExpressionWork();
    const r = runWith([], m);
    assert.ok(r.ok);
    assert.equal(m.executed, 2);
    const i = new ExpressionWork();
    assert.equal(inspectGrouping(r.run, 0, i).count, 0);
    assert.equal(i.executed, 2);
    assert.equal(inspectReducer(r.run, 0, 0, i), null);
    assert.equal(i.executed, 2);
  });
  test("requesting true needs 65,542 nodes for the List and stops on the second item after five occurrences in all", () => {
    const m = new ExpressionWork();
    stops(() => runWith([true], m), /65536/);
    assert.equal(m.executed, 5);
    // A request of false only: the group of true is unrequested, so nothing beyond E runs.
    const f = new ExpressionWork();
    const r = runWith([false], f);
    assert.ok(r.ok);
    assert.equal(f.executed, 2);
    assert.equal(inspectReducer(r.run, 0, 0), null);
  });
});

// ---------------------------------------------------------------------------------------------
// Fresh allowances on repeated preparations

describe("fresh allowances on repeated preparations after a full operation", () => {
  test("15 rows spend 983,070 components in the run; 20 preparations on one meter spend 1,310,760 and each succeeds", () => {
    const decls: ParameterDeclaration[] = [["A", "relation", rel(["i", num])], ["p", "value", list(bool)]];
    const P = ["param", "p"];
    const c = checkOperation(["where", ["A"], ["member", P, ["set", list(bool), [P, P]]]], decls);
    assert.ok(c.ok);
    const m = new ExpressionWork();
    const r = runOperation(c.operation, [["A", make(decls[0]![2], Array.from({ length: 15 }, (_, i) => [["i", N(i)]]))], ["p", bools(32_768)]], m);
    assert.ok(r.ok);
    assert.equal(m.values.components, 15 * 65_538);
    const i = new ExpressionWork();
    for (let k = 0; k < 20; k += 1) {
      const ins = inspectPredicate(r.run, k % 15, i);
      assert.deepEqual(ins.elements(0), [0, 0]);
    }
    assert.equal(i.values.components, 20 * 65_538);
    assert.ok(i.values.components > 1_048_576);
    // Sixteen rows cross the run's own allowance.
    stops(() => runOperation(c.operation, [["A", make(decls[0]![2], Array.from({ length: 16 }, (_, k) => [["i", N(k)]]))], ["p", bools(32_768)]]));
  });
});

// ---------------------------------------------------------------------------------------------
// Membership: one mark per position of A, built once; a large group and many small groups

describe("summary membership during construction and inspection", () => {
  const n = 4096;
  const decls: ParameterDeclaration[] = [["A", "relation", rel(["i", num])], ["K", "relation", rel(["key", num])]];
  const A = make(decls[0]![2], Array.from({ length: n }, (_, i) => [["i", N(i)]]));
  const I = ["field", ["row"], "i"];
  const summary = (grouping: unknown, keys: number[]): SummaryRun => {
    const c = checkSummary(["summarize", ["K"], ["A"], grouping, [["c", ["collect", ["set", num, [I]]]]]], decls);
    assert.ok(c.ok);
    const r = runSummary(c.summary, [["A", A], ["K", make(decls[1]![2], keys.map((k) => [["key", N(k)]]))]]);
    assert.ok(r.ok);
    return r.run;
  };
  const queryAll = (run: SummaryRun, requested: (i: number) => boolean) => {
    const m = new ExpressionWork();
    const before = run.inspectionStorage();
    assert.equal(before.marks, n, "the first query must have an index already");
    let opened = 0;
    for (let i = 0; i < n; i += 1) {
      const ins = inspectReducer(run, i, 0, m);
      assert.equal(ins !== null, requested(i), `row ${i}`);
      if (ins !== null) opened += 1;
    }
    // Three occurrences per opened row (Set, field, row); none for a null.
    assert.equal(m.executed, 3 * opened);
    assert.deepEqual(before, { marks: n, visits: opened });
    return run.inspectionStorage();
  };
  const ZERO = ["literal", make(num, N(0))];
  test("value and order queries never read the group tables, even on the first miss", (t) => {
    // The build counter cannot see a later scan. Allow only the expression plan, bindings,
    // selected input and its membership mark. This also excludes scans via reducer links.
    const reducers = [["unique", ["collect", I]], ["line", ["list", I, [[I, "asc"]]]]];
    const c = checkSummary(["summarize", ["K"], ["A"], I, reducers], decls);
    assert.ok(c.ok);
    const program = panel({ variant: 2 }); // Like the supplied case, only 0 and 2 belong.
    const allowed = new Set(["summ", "bound", "input", "membership"]);
    let selected: number | undefined;
    // Install the row guard before the checked Value takes its payload. A and K are also
    // reachable through the bound Values. Name only the tables that the summary actually uses.
    const tables = new WeakMap<object, string>();
    function watch(table: object): object {
      const proxy: object = new Proxy(table, {
        get(target, key) {
          const name = tables.get(proxy);
          if (selected !== undefined && name !== undefined && key !== "length" &&
              (name === "domain" || key !== String(selected))) {
            throw new Error(`read ${name}[${String(key)}] for position ${selected}`);
          }
          return Reflect.get(target, key);
        },
      });
      return proxy;
    }
    // Install the guards during synchronous construction. Arm them only after restoring freeze.
    const freeze = Object.freeze;
    const guard = t.mock.method(Object, "freeze", (value: unknown) => {
      if (Array.isArray(value) && Array.isArray(value[0])) return watch(freeze(value));
      if (typeof value !== "object" || value === null || !("membership" in value) ||
          !(value.membership instanceof Uint8Array) || !("input" in value) || !Array.isArray(value.input) ||
          !("domain" in value) || !Array.isArray(value.domain)) return freeze(value);
      const membership = watch(value.membership);
      tables.set(value.input, "input");
      tables.set(value.domain, "domain");
      tables.set(membership, "membership");
      const state = freeze({ ...value, membership });
      return new Proxy(state, {
        get(target, key) {
          if (selected !== undefined && !allowed.has(String(key))) throw new Error(`read group table ${String(key)}`);
          return Reflect.get(target, key);
        },
      });
    });
    const summaries: SummaryRun[] = [];
    try {
      const rows = make(decls[0]![2], [0, 1, 2].map((i) => [["i", N(i)]]));
      const keys = make(decls[1]![2], [0, 2].map((i) => [["key", N(i)]]));
      const result = runSummary(c.summary, [["A", rows], ["K", keys]]);
      assert.ok(result.ok);
      const p = retained(program);
      assert.ok(p.r.outcome.ok);
      const calc = calculated(itemsOf(p).basis, G(program));
      summaries.push(result.run, execSites(p.r.outcome.run).sum(3), calcSites(calc).sum(3));
    } finally {
      guard.mock.restore();
    }
    for (const s of summaries) {
      selected = 1;
      assert.throws(() => s.group(0), /read group table/, "the guard must intercept a real group lookup");
      assert.throws(() => s.inputRow(0), /read input\[0\]/);
      assert.throws(() => setElement(s.input, 0), /read input\[0\]/);
      assert.throws(() => setElement(s.domain, 0), /read domain\[0\]/);
      for (const i of [1, 2, 0, 1, 2]) {
        selected = i;
        const expected = i === 1 ? undefined : i;
        assert.equal(inspectReducer(s, i, 0)?.position, expected);
        assert.equal(inspectReducer(s, i, 1)?.position, expected);
        assert.equal(inspectOrder(s, i, 1, 0)?.position, expected);
      }
    }
  });
  test("each reducer kind alone uses the original input positions, while count needs no marks", () => {
    // A is 0, 1, 2. Descending groups via 2 - i make the sole requested row last in A, first in sorted order.
    const key = ["sub", ["literal", make(num, N(2))], I];
    const rows = make(decls[0]![2], [0, 1, 2].map((i) => [["i", N(i)]]));
    const domain = make(decls[1]![2], [[["key", N(0)]]]);
    const term = ["list", num, [I]];
    const order = [[term, "asc"]];
    for (const reducer of [["sum", I], ["mean", I], ["collect", term], ["list", term, order], ["first", order], ["count"]]) {
      const c = checkSummary(["summarize", ["K"], ["A"], key, [["x", reducer]]], decls);
      assert.ok(c.ok);
      const r = runSummary(c.summary, [["A", rows], ["K", domain]]);
      assert.ok(r.ok);
      const s = r.run;
      if (reducer[0] === "count") {
        assert.deepEqual(s.inspectionStorage(), { marks: 0, visits: 0 });
        assert.throws(() => inspectReducer(s, 2, 0), TypeError);
        continue;
      }
      assert.deepEqual(s.inspectionStorage(), { marks: 3, visits: 1 });
      const inspect = (i: number) => reducer[0] === "first" ? inspectOrder(s, i, 0, 0) : inspectReducer(s, i, 0);
      assert.equal(inspect(0), null);
      assert.equal(inspect(1), null);
      assert.equal(inspect(2)?.position, 2);
    }
  });
  test("both paths index the mixed group before the first order or value query", () => {
    // Variant 2 requests only the mixed key. Pairs 0 and 2 are members, but pair 1 is not.
    const program = panel({ variant: 2 });
    const p = retained(program);
    assert.ok(p.r.outcome.ok);
    const calc = calculated(itemsOf(p).basis, G(program));
    for (const sites of [execSites(p.r.outcome.run), calcSites(calc)]) {
      const board = sites.sum(3);
      const m = new ExpressionWork();
      assert.deepEqual(board.inspectionStorage(), { marks: 3, visits: 2 });
      assert.equal(inspectOrder(board, 1, 1, 0, m), null);
      assert.equal(m.executed, 0);
      assert.ok(inspectReducer(board, 2, 0, m));
      assert.equal(m.executed, 7);
      assert.deepEqual(board.inspectionStorage(), { marks: 3, visits: 2 });
    }
  });
  test("one group of 4,096: every row opens, the marks visit each position once in all", () => {
    const run = summary(ZERO, [0]);
    assert.deepEqual(queryAll(run, () => true), { marks: n, visits: n });
    // Later queries leave the count of marks set during construction unchanged.
    for (let i = 0; i < n; i += 97) inspectReducer(run, i, 0);
    assert.deepEqual(run.inspectionStorage(), { marks: n, visits: n });
  });
  test("4,096 groups of one, half of them requested: the even rows open, n / 2 visits once", () => {
    const run = summary(I, Array.from({ length: n / 2 }, (_, k) => 2 * k));
    assert.deepEqual(queryAll(run, (i) => i % 2 === 0), { marks: n, visits: n / 2 });
    for (let i = 0; i < n; i += 1) inspectReducer(run, i, 0);
    assert.deepEqual(run.inspectionStorage(), { marks: n, visits: n / 2 });
  });
  test("grouping inspection reads no mark; a requested group with nothing in it costs no visit", () => {
    const run = summary(ZERO, [5]);
    assert.deepEqual(run.inspectionStorage(), { marks: n, visits: 0 });
    inspectGrouping(run, 0);
    assert.equal(inspectReducer(run, 0, 0), null);
    assert.deepEqual(run.inspectionStorage(), { marks: n, visits: 0 });
  });
});
