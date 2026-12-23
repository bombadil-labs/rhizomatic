import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { Limits } from "../src/limits.ts";
import { runCall, runInstanceInstruction, runProgramContext } from "../src/internal/program.ts";
import { type ProgramRun } from "../src/program.ts";
import { ExecutionLimit } from "../src/limits.ts";
import { makeValue, type OperationRun } from "../src/value.ts";
import { checkOperation } from "../src/internal/value/operation.ts";
import { runOperation } from "../src/internal/value/operation-run.ts";
import { type CheckedOperation } from "../src/internal/value/plan.ts";
import { calculateLowered, inputsOf } from "./calculation-fixture.ts";
import { B, bool, list, num, record, set, T, text, type Ty } from "./helpers/types.ts";
import { make } from "./helpers/values.ts";
import { itemsOf } from "./pointed-fixture.ts";
import {
  CITE, edgesAt, edgesHex, POINTED, REACH, REACH_CITE, reachArgHexes, reachCiteInputs, reachCiteRun, reachRun, SEED_SETS, seedsHex, twice,
} from "./reach-fixture.ts";
import { graphOf, refusal } from "./restrictions-helpers.ts";
import { arrayItems, retain, valueOf } from "./retain-fixture.ts";
import { selectionOf } from "./root-fixture.ts";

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
const fits = (r: { ok: boolean }) => assert.ok(r.ok, refusal(r as never));
const walkOf = (run: ProgramRun, instance: number, k: number): OperationRun => {
  const x = runInstanceInstruction(run, instance, k);
  assert.ok(x.executed && x.operation !== null && x.operation !== undefined);
  return x.operation;
};

const REACH_GRAPH = graphOf(REACH, []);
function runReach(at: readonly [number, number], limits?: Limits) {
  const args = reachArgHexes({ at }).map(([n, h]) => [n, valueOf(h)] as const);
  return runProgramContext(REACH_GRAPH, args as never, ["reached", "links"], null, [], [], [], () => true, limits);
}

describe("Reach: default passes with exact output nodes; lowered steps stop", () => {
  const FIGURES = [[[1, 127], 14], [[0, 127], 4]] as const;
  test("execution and calculation: default passes; lowered steps stop", () => {
    for (const [at, nodes] of FIGURES) {
      const r = runReach(at);
      fits(r);
      assert.ok(r.ok);
      assert.equal(walkOf(r.run as ProgramRun, 0, 0).resultNodes, nodes, JSON.stringify(at));
      assert.throws(() => runReach(at, { steps: 3 }), ExecutionLimit);
      const inputs = inputsOf(itemsOf(reachRun({ at })).basis, REACH_GRAPH);
      assert.ok(calculateLowered(inputs, {}).ok);
      assert.throws(() => calculateLowered(inputs, { steps: 3 }), ExecutionLimit);
    }
  });
});

const TWICE = twice();
const TWICE_GRAPH = graphOf(TWICE, [REACH]);
const twiceArgs = () => [
  ["first", valueOf(seedsHex(SEED_SETS[1]!))], ["second", valueOf(seedsHex(SEED_SETS[3]!))], ["edges", valueOf(edgesHex(edgesAt(127)))],
] as const;
function runTwice(limits?: Limits) {
  return runProgramContext(TWICE_GRAPH, twiceArgs() as never, ["one", "two"], null, [], [], [], () => true, limits);
}

describe("Reach called twice with (1,127) and (3,127)", () => {
  test("execution and calculation: default passes with exact result sizes; lowered steps stop", () => {
    const r = runTwice();
    fits(r);
    assert.ok(r.ok);
    const run = r.run as ProgramRun;
    const [c1, c2] = [runCall(run, 0, 0), runCall(run, 0, 1)];
    assert.ok(c1.executed && c2.executed);
    const one = walkOf(run, c1.child, 0);
    const two = walkOf(run, c2.child, 0);
    assert.deepEqual([one.resultSize, two.resultSize], [5, 6]);
    assert.throws(() => runTwice({ steps: 20 }), ExecutionLimit);
    const p = retain({
      selection: () => selectionOf(TWICE, [REACH]), args: () => twiceArgs() as never, answers: ["one", "two"], candidates: [], table: () => [], assignments: [],
    });
    assert.ok(p.r.outcome.ok);
    const inputs = inputsOf(itemsOf(p).basis, TWICE_GRAPH);
    assert.ok(calculateLowered(inputs, {}).ok);
    assert.throws(() => calculateLowered(inputs, { steps: 20 }), ExecutionLimit);
  });
});

describe("a sparse root: an unused value parameter is left out of the Basis", () => {
  test("twice with note: three arguments in the Basis; calculation passes by default and stops on lowered steps", () => {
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
    assert.ok(calculateLowered(inputs, {}).ok);
    assert.throws(() => calculateLowered(inputs, { steps: 20 }), ExecutionLimit);
  });
});

const RC_GRAPH = graphOf(REACH_CITE, [CITE, POINTED, REACH]);
function runRC(limits?: Limits) {
  const i = reachCiteInputs({ x: 0, y: 1 });
  return runProgramContext(RC_GRAPH, i.args(), ["reached", "links"], null, i.table([]) as never, i.assignments as never, [], () => true, limits);
}

describe("ReachCite at (0,1)", () => {
  test("execution and calculation: default passes; lowered steps stop", () => {
    fits(runRC());
    assert.throws(() => runRC({ steps: 30 }), ExecutionLimit);
    const inputs = inputsOf(itemsOf(reachCiteRun({ x: 0, y: 1 })).basis, RC_GRAPH);
    assert.ok(calculateLowered(inputs, {}).ok);
    assert.throws(() => calculateLowered(inputs, { steps: 30 }), ExecutionLimit);
  });
});

describe("output sizing and step stops on runOperation(walk)", () => {
  test("valueNodes stops an oversized walk result and passes by default", () => {
    const LB = list(bool);
    const empty: unknown[] = [];
    const falses = Array.from({ length: 20 }, () => B(false));
    const K = seedsOf(LB, [empty, falses]);
    const E = edgesOf(LB, [[empty, Array.from({ length: 20 }, () => B(true))]]);
    const r = runOperation(op(LB), [["K", K], ["E", E]]);
    assert.ok(r.ok);
    assert.equal(r.run.resultNodes, 51);
    assert.equal(r.run.resultSize, 3);
    assert.throws(() => runOperation(op(LB), [["K", K], ["E", E]], { valueNodes: 50 }), ExecutionLimit);
  });

  test("steps stops indexing and traversal when lowered and passes by default", () => {
    const vertex = (i: number) => [...Array.from({ length: 6 }, () => N(0)), N(i)];
    const type = list(num);
    const seeds = Array.from({ length: 20 }, (_, i) => vertex(i));
    const edges = Array.from({ length: 10 }, (_, i) => [vertex(i), vertex(i + 10)] as const);
    const bindings = [["K", seedsOf(type, seeds)], ["E", edgesOf(type, edges)]] as const;
    assert.ok(runOperation(op(type), bindings).ok);
    assert.throws(() => runOperation(op(type), bindings, { steps: 50 }), ExecutionLimit);
  });
});

const v = (i: number) => T(`v${String(i).padStart(5, "0")}`);
const w = (i: number) => T(`w${String(i).padStart(5, "0")}`);
const CHAIN = 21_844;
const chainEdges = (n: number) => Array.from({ length: n - 1 }, (_, i) => [v(i), v(i + 1)] as const);

describe("the 21,844-vertex chain under the default Node stack", () => {
  test("seeded at v00000 alone: every vertex and every edge visited without recursion; output 4 + 2 × 21,844", () => {
    const E = edgesOf(text, chainEdges(CHAIN));
    assert.throws(() => makeValue(eOf(text), chainEdges(CHAIN + 1).map(([f, to]) => [["from", f], ["to", to]]), { valueNodes: 65_534 }), ExecutionLimit);
    const r = runOperation(op(text), [["K", seedsOf(text, [v(0)])], ["E", E]]);
    assert.ok(r.ok);
    assert.equal(r.run.resultSize, CHAIN);
    assert.equal(r.run.resultNodes, 4 + 2 * CHAIN);
    assert.deepEqual(r.run.walkSources(CHAIN - 1), { seed: null, edges: [CHAIN - 2] });
  });
  test("10,922 isolated seeds beside v00000: lowered valueNodes stops at output sizing", () => {
    const E = edgesOf(text, chainEdges(CHAIN));
    const K = seedsOf(text, [v(0), ...Array.from({ length: 10_922 }, (_, i) => w(i))]);
    const r = runOperation(op(text), [["K", K], ["E", E]], { valueNodes: 65_536 });
    assert.ok(r.ok);
    assert.deepEqual([r.run.resultNodes, r.run.resultSize], [65_536, 32_766]);
    const KOver = seedsOf(text, [v(0), ...Array.from({ length: 10_923 }, (_, i) => w(i))]);
    assert.throws(() => runOperation(op(text), [["K", KOver], ["E", E]], { valueNodes: 65_536 }), ExecutionLimit);
  });
});

describe("a branching graph: incoming lists and table accesses", () => {
  const E = [["s", "a"], ["s", "b"], ["a", "c"], ["b", "c"], ["c", "d"], ["a", "d"], ["d", "c"], ["x", "y"], ["y", "x"]] as const;
  const run = () => {
    const r = runOperation(op(text), [["K", seedsOf(text, [T("s")])], ["E", edgesOf(text, E.map(([f, to]) => [T(f), T(to)]))]]);
    assert.ok(r.ok);
    return r.run;
  };
  test("the disconnected cycle contributes nothing; incoming lists at c and d", () => {
    const r = run();
    const l = r.links();
    assert.ok(l.kind === "walk");
    assert.deepEqual(l.sources, [
      { seed: null, edges: [5] }, { seed: null, edges: [6] }, { seed: null, edges: [0, 2, 4] }, { seed: null, edges: [1, 3] }, { seed: 0, edges: [] },
    ]);
    assert.deepEqual(l.edges.slice(7), [null, null]);
    assert.deepEqual(r.walkStorage(), { positions: 19, vertices: 7, reached: 5, incoming: 7 });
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
});
