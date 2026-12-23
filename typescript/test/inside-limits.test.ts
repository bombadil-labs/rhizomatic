import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { Column } from "../src/acquire.ts";
import { calculateBasis, calculationDiscoveryMisses, calculationPartsExposed, calculationPartsUse } from "../src/calculation.ts";
import type { Limits } from "../src/limits.ts";
import { runDiscovery, runProgramContext, runShared, type RunProgramResult } from "../src/program.ts";
import { encodeRequest, isRequest } from "../src/request.ts";
import { ExecutionLimit } from "../src/restricted.ts";
import { sharedDiscoveryMisses, sharedPartsDemand, sharedPartsExposed } from "../src/shared.ts";
import { itemsOf } from "./accord-fixture.ts";
import { calc, inputsOf } from "./calculation-fixture.ts";
import { ECHOES, echoRun } from "./echoes-fixture.ts";
import { bodyHex, pointer, POINTER_T, REF_KEY_T, refKey, response, row } from "./hand.ts";
import { fits, stops, type Go } from "./helpers/programs.ts";
import { valueNodeCount } from "./helpers/values.ts";
import {
  ACROSS, ar, bs, clean, discoverOp, ECHOES_OUTPUTS, hex, INSIDE, inside, insideInputs, insideRun, keysHex, L9, P_T, qIn, qPtr, R9, rolesHex,
  seedsHex, sha, storesOf, tableOf, tg, tx, unhex, W, type Holdings,
} from "./inside-fixture.ts";
import { decl, opd } from "./policy-fixture.ts";
import { graphOf, refusal } from "./restrictions-helpers.ts";
import { retain as retainOf, valueOf } from "./retain-fixture.ts";
import { column as keyedColumn, offer, stipulated, type Call, type Store } from "./rows-fixture.ts";
import { declared } from "./threshold-fixture.ts";

const GRAPH = graphOf(INSIDE, []);
const ACROSS_GRAPH = graphOf(ACROSS, [INSIDE]);
const insideArgs = (): [string, string][] => [["seeds", seedsHex(W, ["f"])], ["roles", rolesHex(["uses"])]];
function go(o: Go = {}, limits?: Limits, log: Call[] = []): RunProgramResult {
  return runProgramContext(o.graph ?? GRAPH, (o.args ?? insideArgs()).map(([n, h]) => [n, valueOf(h)] as const), o.selection ?? ["citing", "citations"],
    null, (o.table ?? ((x) => tableOf(storesOf(), x)))(log) as never, (o.assignments ?? [["u", [0, 1]]]) as never, (o.restrictions ?? []) as never, () => true,
    limits) as RunProgramResult;
}
const ACROSS_ARGS = (): [string, string][] => [["seeds", seedsHex(W, ["a"])], ["roles", rolesHex(["uses"])],
  ["keys", keysHex(W, [["uses", { t: "a", at: 1n }], ["uses", { t: "a", at: 9n }]])]];
const RESTRICTION = [[[2], 0, [[1]]]];
const across = (limits?: Limits, log: Call[] = [], selection = ["direct", "wide", "narrow", "allHits", "localHits"]) =>
  go({ graph: ACROSS_GRAPH, args: ACROSS_ARGS(), selection, restrictions: RESTRICTION }, limits, log);
const kinds = (log: Call[], kind: string) => log.filter((c) => c.kind === kind).length;

const BASIS = itemsOf(insideRun()).basis;
const ACROSS_BASIS = itemsOf((() => {
  const o = insideInputs({ program: ACROSS, children: [INSIDE], answers: ["direct", "wide", "narrow"], candidates: ["allHits", "localHits"],
    restrictions: RESTRICTION as never, args: ACROSS_ARGS() });
  return retainOf(o);
})()).basis;

describe("Inside at f with uses in L,R", () => {
  test("execution: reached and found node sizes", () => {
    const r = go();
    fits(r);
    assert.ok(r.ok);
    const d = runDiscovery(r.run, 0, 0);
    assert.ok(d.executed);
    assert.deepEqual([valueNodeCount(d.reached), valueNodeCount(d.value)], [12, 28], "reached 4 + 2 × 4, found 9 + 6 × 3 + 1");
  });

  test("keyColumns, outputOctets and steps fit by default and stop when lowered on both paths", () => {
    fits(go({}, { keyColumns: 26 }));
    stops(() => go({}, { steps: 10 }));
    const log25: Call[] = [];
    stops(() => go({}, { keyColumns: 25 }, log25));
    assert.deepEqual([kinds(log25, "pins"), kinds(log25, "answer")], [22, 22]);
    assert.ok(!log25.some((c) => c.arg === qIn(W, L9, "uses", { t: "h", at: null })), "nothing incoming at h");
    assert.ok(log25.some((c) => c.kind === "answer" && c.arg === qPtr(W, R9, "h")), "both pointers replies at h");
    stops(() => go({}, { outputOctets: 2_000 }));
    assert.ok(calc(BASIS, GRAPH, { keyColumns: 26, outputOctets: 1486 }).ok);
    for (const l of [{ keyColumns: 25 }, { outputOctets: 1485 }, { steps: 10 }] as Limits[]) {
      assert.throws(() => calc(BASIS, GRAPH, l), ExecutionLimit, JSON.stringify(l));
    }
  });

  test("Copy: two contributors per position at a still fit in 26 keyColumns on both paths", () => {
    const COPY = { L: { ...L9, rev: "02" }, R: { ...R9, rev: "02", holds: ["a", "g", "j"] } } as Record<"L" | "R", Holdings>;
    fits(go({ table: (x) => tableOf(storesOf({ hold: COPY }), x, COPY) }, { keyColumns: 26 }));
    stops(() => go({ table: (x) => tableOf(storesOf({ hold: COPY }), x, COPY) }, { keyColumns: 25 }));
    const basis = itemsOf(insideRun({ hold: COPY })).basis;
    assert.ok(calc(basis, GRAPH, { keyColumns: 26 }).ok);
    assert.throws(() => calc(basis, GRAPH, { keyColumns: 25 }), ExecutionLimit);
  });

  test("known seeds reserve in preflight before any callback; zero roles reserve nothing", () => {
    const log: Call[] = [];
    stops(() => go({}, { keyColumns: 3 }, log));
    assert.deepEqual(log, []);
    assert.throws(() => calc(BASIS, GRAPH, { keyColumns: 3 }), ExecutionLimit);
    fits(go({ args: [["seeds", seedsHex(W, ["f"])], ["roles", rolesHex([])]] }, { keyColumns: 2 }));
  });

  test("a computed seed operand reserves at its instruction across two searches", () => {
    const program = inside({ after: [decl.ins("again", discoverOp(tx("u"), opd("distinct", "rows"), opd("roles"), tx("whole-and-parts")))],
      outputs: [...ECHOES_OUTPUTS, decl.out("again", P_T, opd("again", "rows"))] });
    const graph = graphOf(program, []);
    fits(go({ graph, selection: ["citing", "again"] }, { keyColumns: 46 }));
    stops(() => go({ graph, selection: ["citing", "again"] }, { keyColumns: 37 }));
    stops(() => go({ graph, selection: ["citing", "again"] }, { keyColumns: 45 }));
  });
});

describe("Across limits", () => {
  test("execution answers 22 questions and calculation succeeds", () => {
    const log: Call[] = [];
    fits(across(undefined, log));
    assert.equal(kinds(log, "answer"), 22);
    assert.ok(calc(ACROSS_BASIS, ACROSS_GRAPH, {}).ok);
  });

  test("shared keyColumns, outputOctets and steps across calls on both paths", () => {
    const narrow = (l?: Limits) => across(l, [], ["narrow"]);
    fits(narrow({ keyColumns: 2 }));
    stops(() => narrow({ keyColumns: 1 }));
    fits(across({ keyColumns: 26 }));
    const log: Call[] = [];
    stops(() => across({ keyColumns: 25 }, log));
    assert.equal(kinds(log, "answer"), 18);
    stops(() => across({ outputOctets: 2_000 }));
    stops(() => across({ steps: 20 }));
    assert.ok(calc(ACROSS_BASIS, ACROSS_GRAPH, { keyColumns: 26, outputOctets: 1505 }).ok);
    for (const l of [{ keyColumns: 25 }, { outputOctets: 1504 }, { steps: 20 }] as Limits[]) {
      assert.throws(() => calc(ACROSS_BASIS, ACROSS_GRAPH, l), ExecutionLimit, JSON.stringify(l));
    }
  });
});

describe("the reached Set's node bound on calculation", () => {
  test("valueNodes stops an oversized reached Set and passes by default", () => {
    const echoBasis = itemsOf(echoRun()).basis;
    const echoGraph = graphOf(ECHOES, []);
    assert.ok(calc(echoBasis, echoGraph).ok);
    assert.ok(calc(BASIS, GRAPH).ok);
    assert.throws(() => calc(echoBasis, echoGraph, { valueNodes: 5 }), ExecutionLimit);
    assert.throws(() => calc(BASIS, GRAPH, { valueNodes: 11 }), ExecutionLimit);
  });
});

function bareColumn(name: string, h: Holdings, s: Store, log: Call[]): unknown {
  const keyed = keyedColumn(name, h, s, log, { on: false });
  const keyedPins = keyed.pins;
  const keyedAnswer = keyed.answer!;
  const c: Column = {
    ...keyed,
    pins: (q: unknown) => {
      assert.ok(isRequest(q));
      const k = hex(encodeRequest(q));
      if (s.pins.has(k)) return keyedPins(q);
      log.push({ route: name, kind: "pins", arg: k });
      return [];
    },
    answer: (q: unknown) => {
      assert.ok(isRequest(q));
      const k = hex(encodeRequest(q));
      if (s.answers.has(k)) return keyedAnswer(q);
      log.push({ route: name, kind: "answer", arg: k });
      return { response: null, candidates: [] };
    },
  };
  return declared(c);
}
const ONE: Holdings = { source: "57", rev: "01", boundary: "01", holds: [], signs: {} };
const refs = (n: number) => Array.from({ length: n }, (_, i) => sha(i.toString(16).padStart(8, "0"))).sort();
const seedSet = (xs: readonly string[]) => ar(ar("0d", ar("0e", ar(ar(tx("ref"), "06")))), ar(...xs.map((r) => ar(bs(r)))));

describe("keyColumns preflight and numeric position order", () => {
  const empty = (): Store => ({ pins: new Map(), held: new Map(), answers: new Map() });
  test("keyColumns reserves before reading columns and stops when exceeded", () => {
    const run = (n: number, roles: string[], log: Call[], limits?: Limits) => go({
      args: [["seeds", seedSet(refs(n))], ["roles", rolesHex(roles)]], table: (x) => [bareColumn("W", ONE, empty(), x)], assignments: [["u", [0]]],
      selection: ["citations"],
    }, limits, log);
    const log: Call[] = [];
    assert.equal(refusal(run(8, ["uses"], log, { keyColumns: 16 })), 'incomplete [["instructions",0]]');
    assert.equal(kinds(log, "pins"), 16);
    const none: Call[] = [];
    stops(() => run(9, ["uses"], none, { keyColumns: 16 }));
    assert.deepEqual(none, []);
    const roles = Array.from({ length: 16 }, (_, i) => `r${String(i).padStart(4, "0")}`);
    const many: Call[] = [];
    stops(() => run(1, roles, many, { keyColumns: 16 }));
    assert.deepEqual(many, []);
  });

  test("one seed with 20 identical pointers: positions arrive in numeric order; lowered keyColumns stops before incoming calls", () => {
    const big = (n: number) => {
      const spec = { pointers: Array.from({ length: n }, () => ["x", tg.bool(true), null] as const) };
      const body = unhex(bodyHex(spec as never));
      const ref = sha(body);
      const s = empty();
      const q = clean(qPtr({ ...W, ref: { ...W.ref, s: ref } } as never, ONE, "s" as never));
      const resp = clean(response(REF_KEY_T, POINTER_T, Array.from({ length: n }, (_, i) => row(refKey(ref), pointer(null, i, ref, "x", tg.bool(true))))));
      offer(s, q, stipulated(q, resp), resp, [body]);
      return { ref, s, q };
    };
    const runBig = (n: number, log: Call[], limits?: Limits) => {
      const b = big(n);
      return { b, r: () => go({ args: [["seeds", seedSet([b.ref])], ["roles", rolesHex(["uses"])]], table: (x) => [bareColumn("W", ONE, b.s, x)],
        assignments: [["u", [0]]], selection: ["citations"] }, limits, log) };
    };
    const log: Call[] = [];
    const x = runBig(20, log, { keyColumns: 22 });
    assert.equal(refusal(x.r()), 'incomplete [["instructions",0]]');
    const pins = log.filter((c) => c.kind === "pins").map((c) => c.arg);
    assert.equal(pins.length, 22, "1 pointers + the whole Ref + 20 positions");
    assert.equal(pins[0], x.b.q);
    const occ = (i: number) => clean(qIn({ ...W, ref: { ...W.ref, s: x.b.ref } } as never, ONE, "uses", { t: "s" as never, at: BigInt(i) }));
    assert.equal(pins[1], clean(qIn({ ...W, ref: { ...W.ref, s: x.b.ref } } as never, ONE, "uses", { t: "s" as never, at: null })));
    assert.deepEqual([pins[2], pins[4], pins[12], pins[21]], [occ(0), occ(2), occ(10), occ(19)], "2 before 10: numeric order");
    const log2: Call[] = [];
    stops(runBig(21, log2, { keyColumns: 22 }).r);
    assert.deepEqual(log2.map((c) => c.kind).filter((k) => k !== "lookup"), ["pins", "answer"], "after pointers, before any incoming call");
  });

  test("one arithmetic budget across both batches stops when lowered and passes by default", () => {
    const X = (w: number) => 1n << BigInt(8 * (w - 1));
    const only: Holdings = { ...ONE, holds: ["f"] };
    const goWide = (wn: number, wd: number, limits?: Limits) => {
      const s = storesOf({ hold: { L: only } }).L;
      const x = { t: "f" as const, at: 0n };
      const q = qIn(W, only, "uses", x);
      const wide = unhex(bodyHex({ pointers: [["x", tg.num(X(wn), X(wd) + 1n), null]] }));
      const miss = s.answers.get(q)!;
      s.answers.set(q, () => ({ ...(miss!() as object), candidates: [wide] }));
      return () => go({ table: (l) => [bareColumn("W", only, s, l)], assignments: [["u", [0]]] }, limits);
    };
    fits(goWide(128, 128)());
    stops(goWide(128, 128, { arithmetic: 5_000 }));
  });
});

test("parts reads each column field once across both batches and all visits", () => {
  const seen = new Set<string>();
  const run = go({ table(log) {
    return tableOf(storesOf(), log).map((column, j) => {
      const out = {};
      for (const [name, value] of Object.entries(column)) {
        Object.defineProperty(out, name, { enumerable: true, get() {
          const key = j + "." + name;
          assert.ok(!seen.has(key), key);
          seen.add(key);
          return value;
        } });
      }
      return out;
    });
  } });
  fits(run);
  assert.ok(seen.size >= 16);
});

test("parts reads the frontier once and follows only the selected links on repeated queries", (t) => {
  let inspect = false;
  const positions: number[] = [];
  const incoming: number[] = [];
  const pointers: number[] = [];
  const slots = new Set<string>();
  const push = Array.prototype.push;
  const freeze = Object.freeze;
  const track = (x: object, name: string) => new Proxy(x, {
    get(target, key) {
      if (inspect && key !== "length") slots.add(name + "[" + String(key) + "]");
      return Reflect.get(target, key);
    },
  });
  const guard = t.mock.method(Object, "freeze", (x: unknown) => {
    if (Array.isArray(x)) {
      const row = x[0];
      if (Array.isArray(row) && Array.isArray(row[0]) && Array.isArray(row[1]) &&
          row[1].length === 5 && row[1][2] instanceof Uint8Array) {
        const ptr = row[0].length === 1;
        return new Proxy(freeze(x), {
          get(target, key) {
            if (inspect) throw new Error("inspection reopened a response");
            if (ptr && typeof key === "string" && /^\d+$/.test(key)) pointers.push(Number(key));
            if (!ptr && key === "map") return (fn: Parameters<typeof target.map>[0], receiver?: unknown) => {
              const result = target.map(fn, receiver);
              if (result[0] instanceof Uint8Array) incoming.push(result.length);
              return result;
            };
            return Reflect.get(target, key);
          },
        });
      }
    } else if (x !== null && typeof x === "object") {
      if ("rowTargets" in x && "demandVisit" in x) {
        return freeze(Object.fromEntries(Object.entries(x).map(([k, a]) => [k, track(a as object, k)])));
      }
      if ("byIndex" in x && "sizes" in x) {
        const y = { ...x, sizes: track(x.sizes as object, "sizes") };
        return freeze("discovery" in x ? { ...y, discovery: track(x.discovery as object, "entry") } : y);
      }
      if ("discoveries" in x && "useEntry" in x && x.useEntry instanceof Int32Array) {
        return freeze({ ...x, useEntry: track(x.useEntry, "use") });
      }
    }
    return freeze(x);
  });
  try {
    Array.prototype.push = function(this: unknown[], ...items: unknown[]) {
      const row = items[0];
      if (items.length === 1 && row && typeof row === "object" && "body" in row && "proof" in row &&
          "position" in row && typeof row.position === "number") {
        const pos = row.position;
        items[0] = { ...row, get position() {
          if (inspect) throw new Error("inspection reopened a kept row");
          push.call(positions, pos);
          return pos;
        } };
      }
      return push.apply(this, items);
    };
    const run = go();
    Array.prototype.push = push;
    assert.ok(run.ok);
    const shared = runShared(run.run);
    assert.deepEqual(positions, [0, 1, 0, 0, 0]);
    assert.deepEqual(incoming, [1, 1, 1]);
    assert.deepEqual(pointers, [0, 0, 0, 1, 0, 1, 0, 0, 0, 0]);
    incoming.length = pointers.length = 0;
    const input = inputsOf(BASIS, GRAPH);
    pointers.length = 0;
    const c = calculateBasis(input);
    assert.ok(c.ok);
    assert.deepEqual(pointers, [0, 0, 1, 0, 0], "one read per pointers row in visit order");
    assert.deepEqual(incoming, [1, 1, 1]);
    inspect = true;
    for (const [d, v, target] of [[25, 3, 8], [13, 1, 4], [6, 1, null], [25, 3, 8], [13, 1, 4]] as const) {
      slots.clear();
      const a = sharedPartsDemand(shared, 0, d);
      const b = calculationPartsUse(c.calculation, d);
      assert.equal(a.rows, b.rows);
      const expected = new Set([`demandVisit[${d}]`, `visitStarts[${v}]`, `sizes[${d}]`, `entry[${d}]`, `use[${d}]`]);
      if (target !== null) {
        expected.add(`targetStarts[${v}]`);
        expected.add(`positions[${target}]`);
      }
      assert.deepEqual(slots, expected);
    }
    slots.clear();
    assert.equal(sharedPartsExposed(shared, 0, 6, 0).position, 1n);
    assert.equal(calculationPartsExposed(c.calculation, 6, 0).position, 1n);
    assert.deepEqual(slots, new Set([
      "demandVisit[6]", "visitStarts[1]", "rowStarts[2]", "rowStarts[3]", "rowTargets[1]",
      "targetStarts[1]", "positions[4]", "exposeStarts[4]", "exposeStarts[5]",
      "exposeDemands[2]", "exposeRows[2]", "use[6]", "sizes[6]",
    ]));
    slots.clear();
    for (const index of ["pointers", "incoming"] as const) {
      assert.deepEqual(sharedDiscoveryMisses(shared, 0, index), calculationDiscoveryMisses(c.calculation, 0, index));
    }
    assert.equal(slots.size, 0);
  } finally {
    Array.prototype.push = push;
    inspect = false;
    guard.mock.restore();
  }
});
