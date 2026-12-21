// Slice 3.59 (docs/alg2/3-59-union.md), evidence 4: work. Exact fits and one below on execution and
// calculation with the existing lowered limits, and the prefix completed before each stop: Pool at
// (11,22), west 31 twice, Cite at (0,0) and (0,1) with the occurrence limit crossed inside the second
// call; the union's own size limit on supplied rows; the comparison bound, the link count and a
// single-position query with unrelated rows guarded; and the #374 reviewer's 33 preparations at a
// rule site's own predicate. Every figure is derived on paper next to its assertion.

import assert from "node:assert/strict";
import { describe, test, type TestContext } from "node:test";
import { CalculationWork } from "../src/calculation.ts";
import { lowered, PROGRAM_LIMITS, runContextWith } from "../src/internal/program.ts";
import { ProgramWork, runInstruction, type ProgramRun } from "../src/program.ts";
import {
  bindRule, checkOperation, checkRule, ExpressionWork, judgeRule, judgmentSiteItems, makeValue, RULE_LIMITS, runOperation, RuleWork,
  type OperationRun, type ParameterDeclaration, type Value, type ValueType,
} from "../src/value.ts";
import { ExecutionLimit } from "../src/restricted.ts";
import { calculateLowered, inputsOf } from "./calculation-fixture.ts";
import { graphOf, refusal } from "./restrictions-helpers.ts";
import { itemsOf } from "./addresses-fixture.ts";
import { argsOf, clipsAt, clipsHex, POOL, poolRun, WEST_TWICE } from "./pool-fixture.ts";
import { CITE, citeInputs, citeRun, POINTED } from "./cite-fixture.ts";
import { valueOf } from "./retain-fixture.ts";

type Ty = ValueType;
const num: Ty = { kind: "number" };
const bool: Ty = { kind: "bool" };
const list = (of: Ty): Ty => ({ kind: "list", of });
const set = (of: Ty): Ty => ({ kind: "set", of });
const record = (...fields: [string, Ty][]): Ty => ({ kind: "record", fields });
const N = (n: number) => ({ kind: "number", numerator: BigInt(n), denominator: 1n });
const B = (value: boolean) => ({ kind: "bool", value });
function make(type: Ty, input: unknown): Value {
  const r = makeValue(type, input);
  assert.ok(r.ok, "makeValue refused a test input");
  return r.value;
}
const SIZE = /exceeds 65536 expanded nodes/;
const unionOf = (type: Ty) => {
  const c = checkOperation(["union", ["A"], ["B"]], [["A", "relation", type], ["B", "relation", type]]);
  assert.ok(c.ok);
  return c.operation;
};
const fits = (r: { ok: boolean }) => assert.ok(r.ok, refusal(r as never));

// ---------------------------------------------------------------------------------------------
// Pool

const POOL_GRAPH = graphOf(POOL, []);
const TWICE_GRAPH = graphOf(WEST_TWICE, []);
type Lower = { operandRows?: number; occurrences?: number; resultNodes?: number };
function runPool(o: Lower, meter = new ProgramWork(), graph = POOL_GRAPH, west = 11, east = 22) {
  return runContextWith(graph, argsOf({ west, east }), ["alphabet", "sites"], null, [], [], [], () => true, meter, lowered({ ...PROGRAM_LIMITS, ...o }));
}
const op = (run: ProgramRun, k: number): OperationRun => {
  const x = runInstruction(run, k);
  assert.ok(x.executed && x.operation !== null && x.operation !== undefined);
  return x.operation;
};

describe("Pool at (11,22): 23 operand rows, 99 occurrences, 80 shared result nodes; the union's own 20", () => {
  test("execution: fits at 23, 99 and 80; stops one below each with the earlier instructions complete", () => {
    const m = new ProgramWork();
    const r = runPool({ operandRows: 23, occurrences: 99, resultNodes: 80 }, m);
    fits(r);
    assert.ok(r.ok);
    // 3 + 3 union rows, 5 clips rows for expand, 12 opened rows for project.
    assert.deepEqual([m.operandRows, m.resultNodes, m.expressions.executed], [23, 80, 99]);
    const run = r.run as ProgramRun;
    const ins = [0, 1, 2].map((k) => runInstruction(run, k));
    assert.deepEqual(ins.map((x) => (x.executed ? x.occurrences : -1)), [0, 15, 84], "a union executes no occurrence");
    // The union: 4 type nodes (Set, record, Bytes, Text), the Set payload and 5 rows of 3 nodes.
    assert.deepEqual([0, 1, 2].map((k) => op(run, k).resultNodes), [4 + 1 + 5 * 3, 80, 17]);
    assert.deepEqual([op(run, 0).inputSize, op(run, 0).rightSize, op(run, 0).resultSize], [3, 3, 5]);
    // One below: operand rows stop at project (17 charged before), occurrences inside project, result nodes at expand.
    for (const [lower, executed, nodes] of [[{ operandRows: 22 }, 15, 80], [{ occurrences: 98 }, 98, 80], [{ resultNodes: 79 }, 15, 0]] as const) {
      const s = new ProgramWork();
      assert.throws(() => runPool(lower, s), ExecutionLimit, JSON.stringify(lower));
      assert.deepEqual([s.expressions.executed, s.resultNodes], [executed, nodes], JSON.stringify(lower));
    }
  });

  test("calculation: the same fits and stops from the transported Basis", () => {
    const inputs = inputsOf(itemsOf(poolRun({})).basis, POOL_GRAPH);
    const meter = new CalculationWork();
    assert.ok(calculateLowered(inputs, { operandRows: 23, occurrences: 99, resultNodes: 80 }, meter).ok);
    assert.deepEqual([meter.operandRows, meter.expression.executed], [23, 99]);
    for (const lower of [{ operandRows: 22 }, { occurrences: 98 }, { resultNodes: 79 }]) {
      assert.throws(() => calculateLowered(inputs, lower), ExecutionLimit, JSON.stringify(lower));
    }
  });

  test("the union in isolation: comparisons e/a, a/a, c/b and c/d visit 9 components with the four row roots; the tail d needs none", () => {
    const clips = (mask: number) => valueOf(clipsHex(clipsAt(mask)));
    const c = checkOperation(["union", ["west"], ["east"]], [["west", "relation", CLIPS_TY], ["east", "relation", CLIPS_TY]]);
    assert.ok(c.ok);
    const m = new ExpressionWork();
    const r = runOperation(c.operation, [["west", clips(11)], ["east", clips(22)]], m);
    assert.ok(r.ok);
    // e/a: root, data (contents differ) = 2; a/a: root, data, id = 3; c/b: 2; c/d: root, data (media) = 2.
    assert.deepEqual([m.values.comparisons, m.values.components, m.executed], [4, 9, 0]);
    assert.equal(r.run.resultNodes, 20);
  });

  test("west 31 twice: 10 operand rows, five comparisons and ten links; nine rows of room stop before the merge, 10 to 14 after it before expand", () => {
    const m = new ProgramWork();
    const r = runPool({ operandRows: 10 + 5 + 12 }, m, TWICE_GRAPH, 31, 0);
    fits(r);
    const u = op(r.ok ? r.run as ProgramRun : assert.fail(), 0);
    assert.deepEqual([u.inputSize, u.rightSize, u.resultSize], [5, 5, 5]);
    const links = u.links();
    assert.ok(links.kind === "union");
    assert.equal(links.sources.flat().length, 10);
    // Nine rows of room: the repeated operand is charged twice, before the merge compares anything.
    const before = new ProgramWork();
    assert.throws(() => runPool({ operandRows: 9 }, before, TWICE_GRAPH, 31, 0), ExecutionLimit);
    assert.deepEqual([before.expressions.values.comparisons, before.expressions.executed, before.operandRows], [0, 0, 10]);
    for (const room of [10, 14]) {
      const after = new ProgramWork();
      assert.throws(() => runPool({ operandRows: room }, after, TWICE_GRAPH, 31, 0), ExecutionLimit, `${room}`);
      // Equal rows: one comparison per pair and no tail.
      assert.deepEqual([after.expressions.values.comparisons, after.expressions.executed], [5, 0], `${room}: the merge ran, expand did not`);
    }
    // On calculation, the same: nine rows stop before the merge, ten after it.
    const inputs = inputsOf(itemsOf(poolRun({ program: WEST_TWICE, west: 31, east: 0 })).basis, TWICE_GRAPH);
    const c9 = new CalculationWork();
    assert.throws(() => calculateLowered(inputs, { operandRows: 9 }, c9), ExecutionLimit);
    assert.deepEqual([c9.expression.values.comparisons, c9.operandRows], [0, 10]);
    const c10 = new CalculationWork();
    assert.throws(() => calculateLowered(inputs, { operandRows: 10 }, c10), ExecutionLimit);
    assert.equal(c10.expression.values.comparisons, 5);
    assert.ok(calculateLowered(inputs, { operandRows: 27 }).ok);
    assert.throws(() => calculateLowered(inputs, { operandRows: 26 }), ExecutionLimit);
  });
});
const CLIPS_TY: Ty = set(record(["data", { kind: "bytes" }], ["id", { kind: "text" }]));

// ---------------------------------------------------------------------------------------------
// Cite

const CITE_GRAPH = graphOf(CITE, [POINTED]);
function runCite(x: number, y: number, o: Lower, meter = new ProgramWork()) {
  const i = citeInputs({ x, y });
  return runContextWith(CITE_GRAPH, i.args(), ["claims", "witnesses"], null, i.table([]) as never, i.assignments as never, [], () => true, meter,
    lowered({ ...PROGRAM_LIMITS, ...o }));
}

describe("Cite: 15 and 16 operand rows, 99 and 106 occurrences; the occurrence limit crossed inside the second call", () => {
  // Per child: one relation argument row (keys), one key row read and four seen rows filtered: 6; two
  // children 12. Then the union's two operands of size one each (2) and shown's input: one row at
  // (0,0), two at (0,1). Occurrences: per child two argument occurrences (param who, param x or y)
  // and 4 × 11 predicate occurrences; shown 7 per row.
  const FIGURES = [[0, 0, 15, 99], [0, 1, 16, 106]] as const;
  test("execution and calculation: exact fits and one below", () => {
    for (const [x, y, rows, occ] of FIGURES) {
      const m = new ProgramWork();
      fits(runCite(x, y, { operandRows: rows, occurrences: occ }, m));
      assert.deepEqual([m.operandRows, m.expressions.executed], [rows, occ], `(${x},${y})`);
      for (const lower of [{ operandRows: rows - 1 }, { occurrences: occ - 1 }]) {
        assert.throws(() => runCite(x, y, lower), ExecutionLimit, JSON.stringify(lower));
      }
      const inputs = inputsOf(itemsOf(citeRun({ x, y })).basis, CITE_GRAPH);
      const c = new CalculationWork();
      assert.ok(calculateLowered(inputs, { operandRows: rows, occurrences: occ }, c).ok);
      assert.deepEqual([c.operandRows, c.expression.executed], [rows, occ], `calculation (${x},${y})`);
      for (const lower of [{ operandRows: rows - 1 }, { occurrences: occ - 1 }]) {
        assert.throws(() => calculateLowered(inputs, lower), ExecutionLimit, `calculation ${JSON.stringify(lower)}`);
      }
    }
  });

  test("at 91 the last predicate of the second call's where lacks its final step; at 92 both calls finish and shown stops", () => {
    // First call 46; second call 2 arguments (48) and 43 of its 44 predicate occurrences: 91.
    const m91 = new ProgramWork();
    assert.throws(() => runCite(0, 0, { occurrences: 91 }, m91), ExecutionLimit);
    assert.equal(m91.expressions.executed, 91);
    const m92 = new ProgramWork();
    assert.throws(() => runCite(0, 0, { occurrences: 92 }, m92), ExecutionLimit);
    assert.equal(m92.expressions.executed, 92);
    // On calculation the same crossing.
    const inputs = inputsOf(itemsOf(citeRun({ x: 0, y: 0 })).basis, CITE_GRAPH);
    const c91 = new CalculationWork();
    assert.throws(() => calculateLowered(inputs, { occurrences: 91 }, c91), ExecutionLimit);
    assert.equal(c91.expression.executed, 91);
  });
});

// ---------------------------------------------------------------------------------------------
// The union's own result size

describe("the union's own 65,536 nodes on supplied rows", () => {
  const L = set(record(["l", list(bool)]));
  const rowOf = (n: number) => [["l", Array.from({ length: n }, () => B(true))]];
  test("an empty List row and a row of n trues: 4 + 1 + 2 + 2 + n nodes; 65,527 fits, 65,528 stops, both orders; two copies fit as one row", () => {
    const u = unionOf(L);
    const empty = make(L, [rowOf(0)]);
    for (const [n, ok] of [[65_527, true], [65_528, false]] as const) {
      const long = make(L, [rowOf(n)]);
      for (const [a, b] of [[empty, long], [long, empty]] as [Value, Value][]) {
        if (ok) {
          const r = runOperation(u, [["A", a], ["B", b]]);
          assert.ok(r.ok);
          assert.equal(r.run.resultNodes, 65_536);
        } else {
          assert.throws(() => runOperation(u, [["A", a], ["B", b]]), SIZE);
        }
      }
      if (ok) {
        const both = make(L, [rowOf(0), rowOf(n)]);
        const r = runOperation(u, [["A", both], ["B", long]]);
        assert.ok(r.ok, "the duplicate is admitted once");
        assert.equal(r.run.resultNodes, 65_536);
        assert.deepEqual(r.run.unionSources(1), [["left", 1], ["right", 0]]);
      }
    }
  });

  test("a reused meter counts every comparison but each union gets fresh room", () => {
    // The record, List and 65,527 Bools cost 65,529 components per comparison.
    // Sixteen fit in 1,048,576. A seventeenth crosses only if the runs share an allowance.
    const u = unionOf(L);
    const long = make(L, [rowOf(65_527)]);
    const m = new ExpressionWork();
    for (let i = 1; i <= 17; i++) {
      const r = runOperation(u, [["A", long], ["B", long]], m);
      assert.ok(r.ok);
      assert.deepEqual([m.values.comparisons, m.values.components], [i, i * 65_529]);
      assert.deepEqual(r.run.unionSources(0), [["left", 0], ["right", 0]]);
    }
  });

  test("(i, l) with 0 and 1 long: stop after comparisons 0/1 and 2/1; 2/3 is never compared", () => {
    const R = set(record(["i", num], ["l", list(bool)]));
    const row = (i: number, n: number) => [["i", N(i)], ["l", Array.from({ length: n }, () => B(true))]];
    const left = make(R, [row(0, 32_763), row(2, 0)]);
    const right = make(R, [row(1, 32_763), row(3, 0)]);
    const m = new ExpressionWork();
    assert.throws(() => runOperation(unionOf(R), [["A", left], ["B", right]], m), SIZE);
    // 5 type nodes and the Set: 6; each long row 3 + 32,763: 6 + 2 × 32,766 = 65,538.
    assert.equal(m.values.comparisons, 2);
    assert.equal(m.values.components, 4, "each comparison stops at i: the row root and i");
    // Control: with 32,759 trues each, 6 + 2 × 32,762 + 2 × 3 = 65,536 fits and the merge compares 0/1, 2/1 and 2/3.
    const fm = new ExpressionWork();
    const fit = runOperation(unionOf(R), [["A", make(R, [row(0, 32_759), row(2, 0)])], ["B", make(R, [row(1, 32_759), row(3, 0)])]], fm);
    assert.ok(fit.ok);
    assert.equal(fit.run.resultNodes, 65_536);
    assert.equal(fm.values.comparisons, 3);
  });
});

// ---------------------------------------------------------------------------------------------
// The comparison bound, the link count and one guarded query

describe("comparisons, links and one query at modest scale", () => {
  const R = set(record(["i", num]));
  const rows = (xs: number[]) => make(R, xs.map((i) => [["i", N(i)]]));
  const n = 1_000;
  test("alternating disjoint rows: m + n − 1 comparisons and m + n links; completely overlapping rows: m comparisons, 2m links", () => {
    const evens = rows(Array.from({ length: n }, (_, k) => 2 * k));
    const odds = rows(Array.from({ length: n }, (_, k) => 2 * k + 1));
    const m = new ExpressionWork();
    const r = runOperation(unionOf(R), [["A", evens], ["B", odds]], m);
    assert.ok(r.ok);
    assert.equal(m.values.comparisons, 2 * n - 1);
    const links = r.run.links();
    assert.ok(links.kind === "union");
    assert.equal(links.sources.flat().length, 2 * n);
    assert.deepEqual([links.sources[0], links.sources[1], links.sources[2 * n - 1]], [[["left", 0]], [["right", 0]], [["right", n - 1]]]);
    const o = new ExpressionWork();
    const same = runOperation(unionOf(R), [["A", evens], ["B", rows(Array.from({ length: n }, (_, k) => 2 * k))]], o);
    assert.ok(same.ok);
    assert.equal(o.values.comparisons, n);
    assert.equal(same.run.resultSize, n);
    const sl = same.run.links();
    assert.ok(sl.kind === "union");
    assert.equal(sl.sources.flat().length, 2 * n);
    // Empty sides: no comparison, the other side's rows as they are.
    const e = new ExpressionWork();
    const tail = runOperation(unionOf(R), [["A", rows([])], ["B", odds]], e);
    assert.ok(tail.ok);
    assert.deepEqual([e.values.comparisons, tail.run.resultSize], [0, n]);
  });

  test("one position's contributors read only that position's two links", (t: TestContext) => {
    // Guard both operands and the result at their origin, including the bound Values.
    // Arm only for a single query. The result row can be read to check the position.
    let selected: number | undefined;
    const freeze = Object.freeze;
    const touched: string[] = [];
    const guard = t.mock.method(Object, "freeze", (v: unknown) => {
      if (!Array.isArray(v) || (v.length !== n && v.length !== 2 * n)) return freeze(v);
      if (Array.isArray(v[0])) {
        return new Proxy(freeze(v), {
          get(target, key) {
            if (selected !== undefined && key !== "length" && (target.length === n || key !== String(selected))) {
              throw new Error("read unrelated row " + String(key));
            }
            return Reflect.get(target, key);
          },
        });
      }
      if (v.length !== 2 * n || !v.every((x) => typeof x === "number")) return freeze(v);
      return new Proxy(freeze(v), {
        get(target, key) {
          if (typeof key === "string" && /^\d+$/.test(key)) touched.push(key);
          return Reflect.get(target, key);
        },
      });
    });
    let r: OperationRun;
    try {
      const evens = rows(Array.from({ length: n }, (_, k) => 2 * k));
      const odds = rows(Array.from({ length: n }, (_, k) => 2 * k + 1));
      const out = runOperation(unionOf(R), [["A", evens], ["B", odds]]);
      assert.ok(out.ok);
      r = out.run;
    } finally {
      guard.mock.restore();
    }
    selected = 1_234;
    assert.throws(() => r.inputRow(0), /read unrelated row/);
    assert.throws(() => r.rightRow(0), /read unrelated row/);
    assert.throws(() => r.resultRow(0), /read unrelated row/);
    touched.length = 0;
    // Position 1,234 holds 2 × 617, the left row at 617.
    assert.deepEqual(r.unionSources(1_234), [["left", 617]]);
    assert.deepEqual(touched, ["1234", "1234"], "the left and the right link of 1,234 alone");
    selected = undefined;
    touched.length = 0;
    r.links();
    assert.equal(touched.length, 2 * 2 * n, "the bulk convention reads every link");
  });
});

// ---------------------------------------------------------------------------------------------
// #374: a rule site's own predicate, prepared 33 times on one meter

describe("#374: one matching predicate of a supplied judgment inspected 33 times on one meter", () => {
  test("each preparation: four occurrences and 32,771 constructed nodes, under its own conversion allowance", () => {
    const bytes: Ty = { kind: "bytes" };
    const decls: ParameterDeclaration[] = [["b", "value", bytes]];
    const emptyList = make(list(num), []);
    const predicate = ["lt", ["literal", emptyList], ["field", ["param", "b"], "octets"]];
    const c = checkRule([[[["matching", predicate], "suppress"]], "dispute"], decls);
    assert.ok(c.ok);
    const b = bindRule(c.plan, [["b", make(bytes, { kind: "bytes", media: "m", contents: new Uint8Array(32_768) })]]);
    assert.ok(b.ok);
    const ref = (o: number) => ({ kind: "ref", address: new Uint8Array(32).fill(o) });
    const pair = make(record(["source", { kind: "ref" }], ["target", { kind: "ref" }]), [["source", ref(1)], ["target", ref(2)]]);
    const pointer = make(
      record(["context", { kind: "option", of: { kind: "text" } }], ["position", num], ["ref", { kind: "ref" }], ["role", { kind: "text" }], ["target", { kind: "target" }]),
      [["context", { kind: "none" }], ["position", N(0)], ["ref", ref(1)], ["role", { kind: "text", value: "uses" }], ["target", ref(2)]],
    );
    const j = judgeRule(b.rule, pair, [pointer], new RuleWork());
    const meter = new ExpressionWork();
    for (let k = 0; k < 33; k += 1) {
      const ins = judgmentSiteItems(j, 0, 0, "predicate", [0], meter, RULE_LIMITS);
      assert.ok(ins !== null);
      assert.equal(ins.count, 0, "a literal and a selection: no constructor site");
    }
    // lt, the literal, field and param; the selected List of 32,768 + 3 nodes. 33 × 32,768 > 1,048,576.
    assert.deepEqual([meter.executed, meter.constructedNodes], [33 * 4, 33 * 32_771]);
    assert.ok(33 * 32_768 > 1_048_576 && 32 * 32_768 === 1_048_576);
  });
});
