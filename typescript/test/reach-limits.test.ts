import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { CalculationWork } from "../src/calculation.ts";
import { lowered, PROGRAM_LIMITS, runContextWith } from "../src/internal/program.ts";
import { ProgramWork, runCall, runInstanceInstruction, type ProgramRun } from "../src/program.ts";
import {
  checkOperation, ExpressionWork, makeValue, MAX_OPERATION_COMPONENTS, runOperation, type CheckedOperation, type OperationRun,
} from "../src/value.ts";
import { ExecutionLimit } from "../src/restricted.ts";
import { calculateLowered, inputsOf } from "./calculation-fixture.ts";
import { graphOf, refusal } from "./restrictions-helpers.ts";
import { itemsOf } from "./pointed-fixture.ts";
import { arrayItems, retain, valueOf } from "./retain-fixture.ts";
import { selectionOf } from "./root-fixture.ts";
import {
  CITE, edgesAt, edgesHex, POINTED, REACH, REACH_CITE, reachArgHexes, reachCiteInputs, reachCiteRun, reachRun, SEED_SETS, seedsHex, twice,
} from "./reach-fixture.ts";
import { B, bool, list, num, record, set, T, text, type Ty } from "./helpers/types.ts";
import { make } from "./helpers/values.ts";

const kOf = (t: Ty) => set(record(["vertex", t]));
const eOf = (t: Ty) => set(record(["from", t], ["to", t]));
const N = (n: number) => ({ kind: "number", numerator: BigInt(n), denominator: 1n });
function op(t: Ty): CheckedOperation {
  const c = checkOperation(["walk", ["K"], ["E"]], [["K", "relation", kOf(t)], ["E", "relation", eOf(t)]]);
  assert.ok(c.ok);
  return c.operation;
}
const seedsOf = (t: Ty, vs: readonly unknown[]) => make(kOf(t), vs.map((v) => [["vertex", v]]));
const edgesOf = (t: Ty, es: readonly (readonly [unknown, unknown])[]) => make(eOf(t), es.map(([f, to]) => [["from", f], ["to", to]]));
const SIZE = /a result set exceeds 65536 expanded nodes/;
type Lower = { operandRows?: number; occurrences?: number; resultNodes?: number };
const fits = (r: { ok: boolean }) => assert.ok(r.ok, refusal(r as never));
const walkOf = (run: ProgramRun, instance: number, k: number): OperationRun => {
  const x = runInstanceInstruction(run, instance, k);
  assert.ok(x.executed && x.operation !== null && x.operation !== undefined);
  return x.operation;
};

const REACH_GRAPH = graphOf(REACH, []);
function runReach(at: readonly [number, number], o: Lower, meter = new ProgramWork()) {
  const args = reachArgHexes({ at }).map(([n, h]) => [n, valueOf(h)] as const);
  return runContextWith(REACH_GRAPH, args as never, ["reached", "links"], null, [], [], [], () => true, meter, lowered({ ...PROGRAM_LIMITS, ...o }));
}

describe("Reach: operand rows, visits and output nodes (contract)", () => {
  // (1,127): seeds 1 + edges 7 = 8 rows; 5 vertex and 6 edge visits; 3 type nodes + 1 Set + 5 × 2 = 14.
  // (0,127): 0 + 7 = 7 rows; no visit; 3 + 1 = 4 nodes. No expression and no shared result node.
  const FIGURES = [[[1, 127], 8, 5, 6, 14], [[0, 127], 7, 0, 0, 4]] as const;
  test("execution: each fits exactly with zero occurrences and zero shared result nodes; one row less stops before traversal", () => {
    for (const [at, rows, vertices, edges, nodes] of FIGURES) {
      const m = new ProgramWork();
      const r = runReach(at, { operandRows: rows, occurrences: 0, resultNodes: 0 }, m);
      fits(r);
      assert.ok(r.ok);
      const u = walkOf(r.run as ProgramRun, 0, 0);
      assert.deepEqual([m.operandRows, m.expressions.vertexVisits, m.expressions.edgeVisits, u.resultNodes, m.expressions.executed, m.resultNodes],
        [rows, vertices, edges, nodes, 0, 0], JSON.stringify(at));
      const s = new ProgramWork();
      assert.throws(() => runReach(at, { operandRows: rows - 1 }, s), ExecutionLimit);
      assert.deepEqual([s.expressions.vertexVisits, s.expressions.edgeVisits, s.expressions.values.comparisons], [0, 0, 0], "stopped before indexing");
    }
  });
  test("calculation from the received Basis: the same fits and stops", () => {
    for (const [at, rows, vertices, edges] of FIGURES) {
      const inputs = inputsOf(itemsOf(reachRun({ at })).basis, REACH_GRAPH);
      const c = new CalculationWork();
      assert.ok(calculateLowered(inputs, { operandRows: rows, occurrences: 0, resultNodes: 0 }, c).ok);
      assert.deepEqual([c.operandRows, c.expression.vertexVisits, c.expression.edgeVisits, c.expression.executed], [rows, vertices, edges, 0]);
      const s = new CalculationWork();
      assert.throws(() => calculateLowered(inputs, { operandRows: rows - 1 }, s), ExecutionLimit);
      assert.deepEqual([s.expression.vertexVisits, s.expression.edgeVisits], [0, 0]);
    }
  });
});

const TWICE = twice();
const TWICE_GRAPH = graphOf(TWICE, [REACH]);
const twiceArgs = () => [
  ["first", valueOf(seedsHex(SEED_SETS[1]!))], ["second", valueOf(seedsHex(SEED_SETS[3]!))], ["edges", valueOf(edgesHex(edgesAt(127)))],
] as const;
function runTwice(o: Lower, meter = new ProgramWork()) {
  return runContextWith(TWICE_GRAPH, twiceArgs() as never, ["one", "two"], null, [], [], [], () => true, meter, lowered({ ...PROGRAM_LIMITS, ...o }));
}

describe("Reach called twice with (1,127) and (3,127): 8 argument and 8 child rows per call (contract)", () => {
  test("execution: fits at 32; at 31 the first call is complete and the second stops before its traversal; fresh room on the same meter", () => {
    const m = new ProgramWork();
    const r = runTwice({ operandRows: 32 }, m);
    fits(r);
    assert.ok(r.ok);
    const run = r.run as ProgramRun;
    const [c1, c2] = [runCall(run, 0, 0), runCall(run, 0, 1)];
    assert.ok(c1.executed && c2.executed);
    const one = walkOf(run, c1.child, 0);
    const two = walkOf(run, c2.child, 0);
    assert.deepEqual([m.operandRows, m.expressions.vertexVisits, m.expressions.edgeVisits], [32, 5 + 6, 6 + 7]);
    assert.deepEqual([one.resultSize, two.resultSize], [5, 6]);
    const s = new ProgramWork();
    assert.throws(() => runTwice({ operandRows: 31 }, s), ExecutionLimit);
    assert.deepEqual([s.expressions.vertexVisits, s.expressions.edgeVisits], [5, 6], "the first traversal only");
    const again = runTwice({ operandRows: 32 }, m);
    fits(again);
    assert.deepEqual([m.operandRows, m.expressions.vertexVisits, m.expressions.edgeVisits], [64, 22, 26]);
  });
  test("calculation from the received Basis: fits at 32, stops at 31 after 5 and 6 visits; fresh room on the same meter", () => {
    const p = retain({
      selection: () => selectionOf(TWICE, [REACH]), args: () => twiceArgs() as never, answers: ["one", "two"], candidates: [], table: () => [], assignments: [],
    });
    assert.ok(p.r.outcome.ok);
    const inputs = inputsOf(itemsOf(p).basis, TWICE_GRAPH);
    const c = new CalculationWork();
    assert.ok(calculateLowered(inputs, { operandRows: 32 }, c).ok);
    assert.deepEqual([c.operandRows, c.expression.vertexVisits, c.expression.edgeVisits], [32, 11, 13]);
    assert.ok(calculateLowered(inputs, { operandRows: 32 }, c).ok);
    assert.deepEqual([c.operandRows, c.expression.vertexVisits, c.expression.edgeVisits], [64, 22, 26]);
    const s = new CalculationWork();
    assert.throws(() => calculateLowered(inputs, { operandRows: 31 }, s), ExecutionLimit);
    assert.deepEqual([s.expression.vertexVisits, s.expression.edgeVisits], [5, 6]);
  });
});

describe("a sparse root: an unused value parameter is left out of the Basis; the walk charges are the same", () => {
  test("twice with note: three arguments in the Basis; calculation fits at 32 rows and stops at 31 after the first traversal", () => {
    const h = twice({ note: true });
    const p = retain({
      selection: () => selectionOf(h, [REACH]),
      args: () => [...twiceArgs(), ["note", make(text, T("unused"))]] as never,
      answers: ["one", "two"], candidates: [], table: () => [], assignments: [],
    });
    assert.ok(p.r.outcome.ok, refusal(p.r.outcome));
    const basis = itemsOf(p).basis;
    assert.equal(arrayItems(arrayItems(basis)[6]!).length, 3, "note is not demanded");
    const inputs = inputsOf(basis, graphOf(h, [REACH]));
    const c = new CalculationWork();
    assert.ok(calculateLowered(inputs, { operandRows: 32 }, c).ok);
    assert.deepEqual([c.operandRows, c.expression.vertexVisits, c.expression.edgeVisits], [32, 11, 13]);
    const s = new CalculationWork();
    assert.throws(() => calculateLowered(inputs, { operandRows: 31 }, s), ExecutionLimit);
    assert.deepEqual([s.expression.vertexVisits, s.expression.edgeVisits], [5, 6]);
  });
});

const RC_GRAPH = graphOf(REACH_CITE, [CITE, POINTED, REACH]);
function runRC(o: Lower, meter = new ProgramWork()) {
  const i = reachCiteInputs({ x: 0, y: 1 });
  return runContextWith(RC_GRAPH, i.args(), ["reached", "links"], null, i.table([]) as never, i.assignments as never, [], () => true, meter,
    lowered({ ...PROGRAM_LIMITS, ...o }));
}

describe("ReachCite at (0,1): 37 operand rows and 111 occurrences (contract)", () => {
  test("execution: fits at 37 rows and 111 occurrences", () => {
    const m = new ProgramWork();
    fits(runRC({ operandRows: 37, occurrences: 111 }, m));
    assert.deepEqual([m.operandRows, m.expressions.executed, m.expressions.vertexVisits, m.expressions.edgeVisits], [37, 111, 5, 6]);
  });
  test("at 110 occurrences arcs stops before its final occurrence on the second witness; neither given nor follow runs", () => {
    const m = new ProgramWork();
    assert.throws(() => runRC({ occurrences: 110 }, m), ExecutionLimit);
    // 95 before arcs, 8 on the first witness, 7 of 8 on the second.
    assert.equal(m.expressions.executed, 110);
    assert.equal(m.operandRows, 1 + 12 + 2 + 2, "given and Reach charged nothing");
    assert.deepEqual([m.expressions.vertexVisits, m.expressions.edgeVisits], [0, 0]);
  });
  test("at 36 rows the walk's own operands stop before traversal", () => {
    const m = new ProgramWork();
    assert.throws(() => runRC({ operandRows: 36 }, m), ExecutionLimit);
    assert.equal(m.expressions.executed, 111, "everything before the walk ran");
    assert.deepEqual([m.expressions.vertexVisits, m.expressions.edgeVisits], [0, 0]);
  });
  test("calculation from the received Basis: the same fit and the same two stops", () => {
    const inputs = inputsOf(itemsOf(reachCiteRun({ x: 0, y: 1 })).basis, RC_GRAPH);
    const c = new CalculationWork();
    assert.ok(calculateLowered(inputs, { operandRows: 37, occurrences: 111 }, c).ok);
    assert.deepEqual([c.operandRows, c.expression.executed, c.expression.vertexVisits, c.expression.edgeVisits], [37, 111, 5, 6]);
    const o = new CalculationWork();
    assert.throws(() => calculateLowered(inputs, { occurrences: 110 }, o), ExecutionLimit);
    assert.deepEqual([o.expression.executed, o.expression.vertexVisits], [110, 0]);
    const r = new CalculationWork();
    assert.throws(() => calculateLowered(inputs, { operandRows: 36 }, r), ExecutionLimit);
    assert.deepEqual([r.expression.executed, r.expression.vertexVisits], [111, 0]);
  });
});

describe("output sizing on supplied rows (contract)", () => {
  test("List(Bool): [] and 32,765 falses seeded, [] → 32,760 trues: 4 + 1 + 3 × 2 + 65,525 = 65,536 fits; one true more stops after every visit", () => {
    const LB = list(bool);
    const empty: unknown[] = [];
    const falses = Array.from({ length: 32_765 }, () => B(false));
    for (const [trues, ok] of [[32_760, true], [32_761, false]] as const) {
      const K = seedsOf(LB, [empty, falses]);
      const E = edgesOf(LB, [[empty, Array.from({ length: trues }, () => B(true))]]);
      const m = new ExpressionWork();
      if (ok) {
        const r = runOperation(op(LB), [["K", K], ["E", E]], m);
        assert.ok(r.ok);
        assert.equal(r.run.resultNodes, 65_536);
        assert.equal(r.run.resultSize, 3);
      } else {
        assert.throws(() => runOperation(op(LB), [["K", K], ["E", E]], m), SIZE);
      }
      // Three vertices visited and one edge, in both cases: sizing follows traversal.
      assert.deepEqual([m.vertexVisits, m.edgeVisits], [3, 1], String(trues));
    }
  });
});

describe("indexing at the default component limit (algorithm-local)", () => {
  const vertex = (i: number) => [...Array.from({ length: 12 }, () => N(0)), N(i)];
  const type = list(num);
  for (const cross of [false, true]) {
    test(cross ? "one more component stops on the final adjacent pair" : "the exact fit completes traversal", () => {
      const lastFour = cross ? [9000, 9000, 9000, 9001] : [9000, 9000, 9001, 9001];
      const seeds = Array.from({ length: 4096 }, (_, i) => {
        if (i < 2195) return vertex(i - 2195);
        if (i < 4092) return vertex(i + 4096);
        return [...vertex(lastFour[i - 4092]!), N(i)];
      });
      const edges = Array.from({ length: 2048 }, (_, i) => [vertex(i), vertex(i + 2048)] as const);
      const bindings = [["K", seedsOf(type, seeds)], ["E", edgesOf(type, edges)]] as const;
      const m = new ExpressionWork();
      const walk = () => runOperation(op(type), bindings, m);
      if (cross) assert.throws(walk, /an operation run exceeds 1048576 component visits/);
      else assert.ok(walk().ok);
      assert.deepEqual([m.values.comparisons, m.values.components], [74_898, MAX_OPERATION_COMPONENTS]);
      assert.deepEqual([m.vertexVisits, m.edgeVisits], [cross ? 0 : 4096, 0]);
    });
  }
  test("interleaved destinations cross the limit inside the final merge", () => {
    const reverse = (i: number) => {
      let r = 0;
      for (let bit = 0; bit < 11; bit++) r = (r << 1) | ((i >> bit) & 1);
      return r;
    };
    const seeds = Array.from({ length: 4096 }, (_, i) => vertex(i < 2195 ? i - 2195 : i + 4096));
    const edges = Array.from({ length: 2048 }, (_, i) => [vertex(i), vertex(2048 + reverse(i))] as const);
    const bindings = [["K", seedsOf(type, seeds)], ["E", edgesOf(type, edges)]] as const;
    const m = new ExpressionWork();
    assert.throws(() => runOperation(op(type), bindings, m), /an operation run exceeds 1048576 component visits/);
    assert.deepEqual([m.values.comparisons, m.values.components, m.vertexVisits, m.edgeVisits], [74_899, MAX_OPERATION_COMPONENTS, 0, 0]);
  });
});

const v = (i: number) => T(`v${String(i).padStart(5, "0")}`);
const w = (i: number) => T(`w${String(i).padStart(5, "0")}`);
const CHAIN = 21_844;
const chainEdges = (n: number) => Array.from({ length: n - 1 }, (_, i) => [v(i), v(i + 1)] as const);

describe("the 21,844-vertex chain under the default Node stack (contract)", () => {
  test("the edge Set takes 4 + 1 + 3 × 21,843 = 65,534 nodes; one edge more cannot be built", () => {
    assert.equal(4 + 1 + 3 * (CHAIN - 1), 65_534);
    const E = edgesOf(text, chainEdges(CHAIN));
    assert.ok(E);
    assert.throws(() => makeValue(eOf(text), chainEdges(CHAIN + 1).map(([f, to]) => [["from", f], ["to", to]])), ExecutionLimit);
  });
  test("seeded at v00000 alone: every vertex and every edge visited without recursion; output 4 + 2 × 21,844", () => {
    const m = new ExpressionWork();
    const r = runOperation(op(text), [["K", seedsOf(text, [v(0)])], ["E", edgesOf(text, chainEdges(CHAIN))]], m);
    assert.ok(r.ok);
    assert.deepEqual([r.run.resultSize, m.vertexVisits, m.edgeVisits], [CHAIN, CHAIN, CHAIN - 1]);
    assert.equal(r.run.resultNodes, 4 + 2 * CHAIN);
    assert.deepEqual(r.run.walkSources(CHAIN - 1), { seed: null, edges: [CHAIN - 2] });
    // Indexing (algorithm-local): N = 1 + 2 × 21,843 = 43,687 Text positions, one component each.
    const N_ = 1 + 2 * (CHAIN - 1);
    assert.ok(m.values.comparisons <= N_ * 16 + N_ - 1);
    assert.equal(m.values.components, m.values.comparisons);
  });
  test("10,922 isolated seeds beside v00000: 4 + 2 × 32,766 = 65,536 fits; w10922 more visits 32,767 vertices and 21,843 edges, then stops at output sizing", () => {
    assert.equal(4 + 2 * (CHAIN + 10_922), 65_536);
    const E = edgesOf(text, chainEdges(CHAIN));
    for (const [isolated, ok] of [[10_922, true], [10_923, false]] as const) {
      const K = seedsOf(text, [v(0), ...Array.from({ length: isolated }, (_, i) => w(i))]);
      const m = new ExpressionWork();
      if (ok) {
        const r = runOperation(op(text), [["K", K], ["E", E]], m);
        assert.ok(r.ok);
        assert.deepEqual([r.run.resultNodes, r.run.resultSize], [65_536, 32_766]);
      } else {
        assert.throws(() => runOperation(op(text), [["K", K], ["E", E]], m), SIZE);
      }
      assert.deepEqual([m.vertexVisits, m.edgeVisits], [CHAIN + isolated, CHAIN - 1], `${isolated}`);
      const N_ = 1 + isolated + 2 * (CHAIN - 1);
      assert.ok(N_ <= 54_610 && 2 ** 16 >= N_);
      assert.ok(m.values.components <= N_ * 16 + N_ - 1 && 54_610 * 16 + 54_609 === 928_369);
    }
  });
});

describe("a branching graph: index and traversal counted apart; table reads expose an extra scan", () => {
  const E = [["s", "a"], ["s", "b"], ["a", "c"], ["b", "c"], ["c", "d"], ["a", "d"], ["d", "c"], ["x", "y"], ["y", "x"]] as const;
  const run = (m?: ExpressionWork) => {
    const r = runOperation(op(text), [["K", seedsOf(text, [T("s")])], ["E", edgesOf(text, E.map(([f, to]) => [T(f), T(to)]))]], m);
    assert.ok(r.ok);
    return r.run;
  };
  test("visits 5 and 7; the disconnected cycle contributes nothing; incoming lists at c and d", () => {
    const m = new ExpressionWork();
    const r = run(m);
    assert.deepEqual([m.vertexVisits, m.edgeVisits], [5, 7]);
    // Edge rows in typed order: a→c, a→d, b→c, c→d, d→c, s→a, s→b, x→y, y→x.
    const l = r.links();
    assert.ok(l.kind === "walk");
    // Results a, b, c, d, s.
    assert.deepEqual(l.sources, [
      { seed: null, edges: [5] }, { seed: null, edges: [6] }, { seed: null, edges: [0, 2, 4] }, { seed: null, edges: [1, 3] }, { seed: 0, edges: [] },
    ]);
    assert.deepEqual(l.edges.slice(7), [null, null]);
    assert.ok(m.values.comparisons <= 82, String(m.values.comparisons));
    assert.deepEqual(r.walkStorage(), { positions: 19, vertices: 7, reached: 5, incoming: 7, reads: 4 * 9 + 3 * 7 + 2 * 9 });
  });
  test("table reads (algorithm-local): 4n + 3E while running; repeated single-position queries read nothing more but two per edge query", () => {
    const r = run();
    assert.equal(r.walkStorage().reads, 57);
    for (let k = 0; k < 100; k += 1) {
      r.walkSources(2);
      r.walkSeed(0);
    }
    assert.equal(r.walkStorage().reads, 57, "a result query reads the stored incoming table only");
    for (let k = 0; k < 10; k += 1) r.walkEdge(k % 9);
    assert.equal(r.walkStorage().reads, 57 + 20);
  });
  test("traversal reads each reached outgoing slot once, including direct accesses outside the counters", (t) => {
    const ids = Array<number>(19).fill(0);
    const outgoing = Array<number>(9).fill(0);
    let indexed = false;
    let rows = 0;
    const freeze = Object.freeze;
    const guard = t.mock.method(Object, "freeze", (value: unknown) => {
      if (!Array.isArray(value) || value.length !== E.length || !Array.isArray(value[0])) return freeze(value);
      return new Proxy(freeze(value), {
        get(target, key) {
          if (indexed && key !== "length") rows++;
          return Reflect.get(target, key);
        },
      });
    });
    const original = globalThis.Int32Array;
    try {
      globalThis.Int32Array = new Proxy(original, {
        construct(target, args) {
          const table = Reflect.construct(target, args) as Int32Array;
          const counts = table.length === ids.length ? ids : table.length === outgoing.length ? outgoing : null;
          if (!counts) return table;
          return new Proxy(table, {
            get(array, key) {
              if (key !== "length") {
                assert.match(String(key), /^\d+$/, "walk index access");
                indexed = true;
                counts[Number(key)]!++;
              }
              return Reflect.get(array, key);
            },
          });
        },
      });
      run();
    } finally {
      globalThis.Int32Array = original;
      guard.mock.restore();
    }
    assert.deepEqual(outgoing, [1, 1, 1, 1, 1, 1, 1, 0, 0]);
    assert.deepEqual(ids, [1, 4, 3, 4, 3, 4, 3, 4, 3, 4, 3, 4, 3, 4, 3, 4, 0, 4, 0]);
    assert.equal(rows, 8, "only sizing and emitting the four non-seed vertices need their input rows");
  });
  test("single-position queries touch only the selected walk links, independently of the read counter", (t) => {
    // Watch the retained tables at construction. A direct scan bypassing the counted
    // helpers must still be visible. No query needs to reopen either bound relation.
    const touched: string[] = [];
    const watch = (name: string, table: object) => new Proxy(table, {
      get(target, key) {
        if (key === Symbol.iterator) throw new Error(`iterated ${name}`);
        if (key !== "length") touched.push(`${name}[${String(key)}]`);
        return Reflect.get(target, key);
      },
    });
    const freeze = Object.freeze;
    const guard = t.mock.method(Object, "freeze", (value: unknown) => {
      if (typeof value !== "object" || value === null) return freeze(value);
      if ("ids" in value && value.ids instanceof Int32Array && "incoming" in value) {
        const tables = { ...value } as Record<string, object>;
        for (const name of ["ids", "results", "seeds", "starts", "incoming"]) tables[name] = watch(name, tables[name]!);
        return freeze(tables);
      }
      if ("walk" in value && "op" in value && "output" in value && Array.isArray(value.output)) {
        const state = freeze({ ...value, output: watch("output", value.output) });
        return new Proxy(state, {
          get(target, key) {
            if (key !== "op" && key !== "walk" && key !== "output") throw new Error(`reopened ${String(key)}`);
            return Reflect.get(target, key);
          },
        });
      }
      return freeze(value);
    });
    let r: OperationRun;
    try {
      r = run();
    } finally {
      guard.mock.restore();
    }
    for (const j of [2, 4, 2]) {
      touched.length = 0;
      r.walkSources(j);
      const expected = [`output[${j}]`, `seeds[${j}]`, `starts[${j}]`, `starts[${j + 1}]`];
      if (j === 2) expected.push("incoming[2]", "incoming[3]", "incoming[4]");
      assert.deepEqual(new Set(touched), new Set(expected));
      assert.ok(touched.length <= expected.length + 3);
    }
    touched.length = 0;
    assert.equal(r.walkSeed(0), 4);
    assert.deepEqual(touched, ["ids[0]", "results[4]"]);
    touched.length = 0;
    assert.deepEqual(r.walkEdge(0), [0, 2]);
    assert.deepEqual(touched, ["ids[1]", "results[0]", "ids[2]", "results[2]"]);
  });
  test("the same graph on a reused meter: the comparison allowance is fresh per walk", () => {
    const m = new ExpressionWork();
    run(m);
    const one = m.values.comparisons;
    for (let k = 2; k <= 5; k += 1) {
      run(m);
      assert.equal(m.values.comparisons, k * one);
      assert.deepEqual([m.vertexVisits, m.edgeVisits], [5 * k, 7 * k]);
    }
  });
});
