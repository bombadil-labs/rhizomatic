import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { ExecutionLimit } from "../src/restricted.ts";
import type { ProgramGraph, RunProgramResult } from "../src/program.ts";
import { checkProgramWith, lowered, PROGRAM_LIMITS, runContextWith, type ProgramLimits } from "../src/internal/program.ts";
import {
  checkOperation, checkSummary, inspectGrouping, inspectOrder, inspectPredicate, inspectReducer,
  runOperation, runSummary, setElement, type ParameterDeclaration, type SummaryRun,
} from "../src/value.ts";
import { calculated, calculateLowered, inputsOf } from "./calculation-fixture.ts";
import { graphOf } from "./restrictions-helpers.ts";
import { retain } from "./retain-fixture.ts";
import { selectionOf } from "./root-fixture.ts";
import { itemsOf } from "./prefer-fixture.ts";
import { argsOf, calcSites, execSites, panel, PANEL, unhex, type Variant } from "./panel-fixture.ts";
import { fits } from "./helpers/programs.ts";
import { B, bool, list, num, type Ty } from "./helpers/types.ts";
import { make } from "./helpers/values.ts";

const stops = (f: () => unknown, pattern?: RegExp) => assert.throws(f, pattern === undefined ? ExecutionLimit : pattern);
const graphs = new Map<string, ProgramGraph>();
const G = (h: string) => {
  let g = graphs.get(h);
  if (g === undefined) graphs.set(h, (g = graphOf(h, [])));
  return g;
};
const run = (h: string, limits: Partial<ProgramLimits>, mask = 7): RunProgramResult =>
  runContextWith(G(h), argsOf(mask), ["board"], null, [], [], [], () => true, lowered({ ...PROGRAM_LIMITS, ...limits }));
const retained = (h: string) => retain({ selection: () => selectionOf(h, []), args: () => argsOf(7), answers: ["board"], candidates: ["eligible"], table: () => [] });
const inputsFor = (h: string) => inputsOf(itemsOf(retained(h)).basis, G(h));

describe("Panel at mask 7: exact fits and one below on both paths", () => {
  const BASE = { operandRows: 21, occurrences: 213, resultNodes: 216 };
  test("run path: 4 instructions, 21 operand rows, 216 shared result nodes (172 join, 44 board: 11 type and 33 payload), 213 occurrences; one below each stops; panels 15 on its own", () => {
    const r = run(PANEL, BASE);
    fits(r);
    for (const k of Object.keys(BASE) as (keyof typeof BASE)[]) stops(() => run(PANEL, { [k]: BASE[k] - 1 }));
    assert.ok(checkProgramWith(unhex(PANEL), lowered({ ...PROGRAM_LIMITS, instructions: 4 })).ok);
    stops(() => checkProgramWith(unhex(PANEL), lowered({ ...PROGRAM_LIMITS, instructions: 3 })));
    assert.ok(r.ok);
    const s = execSites(r.run);
    assert.deepEqual([s.op(0).resultNodes, s.sum(3).resultNodes, s.vals(2).resultNodes], [172, 44, 15]);
  });
  test("calculation: the same figures from the Basis alone", () => {
    const inputs = inputsFor(PANEL);
    assert.ok(calculateLowered(inputs, BASE).ok);
    for (const k of Object.keys(BASE) as (keyof typeof BASE)[]) stops(() => calculateLowered(inputs, { ...BASE, [k]: BASE[k] - 1 }));
  });
  test("variants 1, 2 and 3 take 163, 181 and 135 occurrences on both paths; one below stops", () => {
    for (const [v, n] of [[1, 163], [2, 181], [3, 135]] as [Variant, number][]) {
      const h = panel({ variant: v });
      fits(run(h, { occurrences: n }));
      stops(() => run(h, { occurrences: n - 1 }));
      assert.ok(calculateLowered(inputsFor(h), { occurrences: n }).ok, `variant ${v}`);
      stops(() => calculateLowered(inputsFor(h), { occurrences: n - 1 }));
    }
  });
});

describe("variant 1 unrequested pairs", () => {
  test("variant 1: an unrequested pair's value and order are null; grouping and requested value open", () => {
    const p = retained(panel({ variant: 1 }));
    assert.ok(p.r.outcome.ok);
    const board = execSites(p.r.outcome.run).sum(3);
    for (const k of [0, 2]) {
      assert.equal(inspectReducer(board, k, 0), null);
      assert.equal(inspectReducer(board, k, 1), null);
      assert.equal(inspectOrder(board, k, 1, 0), null);
    }
    inspectGrouping(board, 0);
    inspectReducer(board, 1, 1);
  });
});

const rel = (...fields: [string, Ty][]): Ty => ({ kind: "set", of: { kind: "record", fields } });
const N = (n: number) => ({ kind: "number", numerator: BigInt(n), denominator: 1n });
const bools = (n: number) => make(list(bool), Array.from({ length: n }, () => B(false)));

describe("the large case: a List of two copies of a 32,768-element List(Bool)", () => {
  const decls: ParameterDeclaration[] = [["A", "relation", rel(["key", bool])], ["K", "relation", rel(["key", bool])], ["p", "value", list(bool)]];
  const P = ["param", "p"];
  const item = ["summarize", ["K"], ["A"], ["field", ["row"], "key"], [["c", ["collect", ["list", list(bool), [P, P]]]]]];
  const A = make(decls[0]![2], [[["key", B(true)]]]);
  const p = bools(32_768);
  const runWith = (requests: boolean[]) => {
    const c = checkSummary(item, decls);
    assert.ok(c.ok);
    return runSummary(c.summary, [["A", A], ["K", make(decls[1]![2], requests.map((b) => [["key", B(b)]]))], ["p", p]]);
  };
  test("an empty domain runs; grouping inspection has count 0; the value is null", () => {
    const r = runWith([]);
    assert.ok(r.ok);
    assert.equal(inspectGrouping(r.run, 0).count, 0);
    assert.equal(inspectReducer(r.run, 0, 0), null);
  });
  test("requesting true needs 65,542 nodes for the List and stops; requesting false skips it", () => {
    stops(() => runWith([true]), /65536/);
    // A request of false only: the group of true is unrequested, so nothing beyond E runs.
    const r = runWith([false]);
    assert.ok(r.ok);
    assert.equal(inspectReducer(r.run, 0, 0), null);
  });
});

describe("fresh allowances on repeated preparations after a full operation", () => {
  test("15 rows fit; 20 repeated preparations each succeed; 16 rows stop", () => {
    const decls: ParameterDeclaration[] = [["A", "relation", rel(["i", num])], ["p", "value", list(bool)]];
    const P = ["param", "p"];
    const c = checkOperation(["where", ["A"], ["member", P, ["set", list(bool), [P, P]]]], decls);
    assert.ok(c.ok);
    const r = runOperation(c.operation, [["A", make(decls[0]![2], Array.from({ length: 15 }, (_, i) => [["i", N(i)]]))], ["p", bools(32_768)]]);
    assert.ok(r.ok);
    for (let k = 0; k < 20; k += 1) {
      const ins = inspectPredicate(r.run, k % 15);
      assert.deepEqual(ins.elements(0), [0, 0]);
    }
    stops(() => runOperation(c.operation, [["A", make(decls[0]![2], Array.from({ length: 16 }, (_, k) => [["i", N(k)]]))], ["p", bools(32_768)]]));
  });
});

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
    const before = run.inspectionStorage();
    assert.equal(before.marks, n, "the first query must have an index already");
    let opened = 0;
    for (let i = 0; i < n; i += 1) {
      const ins = inspectReducer(run, i, 0);
      assert.equal(ins !== null, requested(i), `row ${i}`);
      if (ins !== null) opened += 1;
    }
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
      assert.deepEqual(board.inspectionStorage(), { marks: 3, visits: 2 });
      assert.equal(inspectOrder(board, 1, 1, 0), null);
      assert.ok(inspectReducer(board, 2, 0));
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
