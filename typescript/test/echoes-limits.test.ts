import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { calculationDiscoveryUse } from "../src/calculation.ts";
import { lowered, PROGRAM_LIMITS, runContextWith } from "../src/internal/program.ts";
import { DEFAULT_SEQUENCE_LIMITS, type SequenceLimits } from "../src/internal/sequence.ts";
import { sharedDiscoveryDemand } from "../src/shared.ts";
import { runDiscovery, runShared, type RunProgramResult } from "../src/program.ts";
import { ExecutionLimit } from "../src/restricted.ts";
import type { Column } from "../src/acquire.ts";
import { graphOf, refusal } from "./restrictions-helpers.ts";
import { valueOf } from "./retain-fixture.ts";
import { accordTable, itemsOf } from "./accord-fixture.ts";
import { declared } from "./threshold-fixture.ts";
import { L0, type Call } from "./rows-fixture.ts";
import { ar, bs, CHAIN, chainArgs, ECHOES, echoArgs, echoRun, I_T, keysHex, REF, rolesHex, SCOPES, sha, storesOf, unhex } from "./echoes-fixture.ts";
import { valueNodeCount } from "./helpers/values.ts";
import { calc } from "./calculation-fixture.ts";
import { fits, stops, type Go, type Limited } from "./helpers/programs.ts";

const ECHO_GRAPH = graphOf(ECHOES, []);
const SCOPE_GRAPH = graphOf(SCOPES, [ECHOES]);
const SCOPE_ARGS = (): [string, string][] => [...echoArgs(), ["keys", keysHex()]];
const RESTRICTION = [[[2], 0, [[0]]]];
function go(o: Go = {}, l: Limited = {}, log: Call[] = []): RunProgramResult {
  return runContextWith(o.graph ?? ECHO_GRAPH, (o.args ?? echoArgs()).map(([n, h]) => [n, valueOf(h)] as const), o.selection ?? ["citing", "citations"],
    null, (o.table ?? ((x) => accordTable(storesOf(), x)))(log), o.assignments ?? [["u", [0, 1]]], o.restrictions ?? [], () => true,
    lowered({ ...PROGRAM_LIMITS, ...l.program }), { ...DEFAULT_SEQUENCE_LIMITS, ...l.sequence } as SequenceLimits) as RunProgramResult;
}
const scopes = (l: Limited = {}, log: Call[] = []) =>
  go({ graph: SCOPE_GRAPH, args: SCOPE_ARGS(), selection: ["leaf", "wide", "narrow", "allHits", "localHits"], restrictions: RESTRICTION }, l, log);
const kinds = (log: Call[], kind: string) => log.filter((c) => c.kind === kind).length;

const ECHO_BASIS = itemsOf(echoRun()).basis;
const SCOPE_BASIS = (() => {
  const p = echoRun({
    program: SCOPES, children: [ECHOES], answers: ["leaf", "wide", "narrow"], candidates: ["allHits", "localHits"], args: SCOPE_ARGS(),
    restrictions: RESTRICTION as never,
  });
  return itemsOf(p).basis;
})();

describe("limits: Echoes at f with both roles in L,R", () => {
  test("execution: reached and found node counts", () => {
    const r = go({}, {}, []);
    fits(r);
    assert.ok(r.ok);
    const d = runDiscovery(r.run, 0, 0);
    assert.ok(d.executed);
    assert.deepEqual([valueNodeCount(d.reached), valueNodeCount(d.value)], [14, 52], "reached 4 + 2 × 5, found 9 + 6 × 7 + 1");
  });

  test("calculation checks reached Set room before reserving the seed or each new citing Ref", () => {
    for (const [next, reached] of [["f", 5], ["a", 7], ["b", 9], ["c", 11], ["d", 13]] as const) {
      assert.throws(() => calc(ECHO_BASIS, ECHO_GRAPH, { reached }), ExecutionLimit, next);
    }
    assert.ok(calc(ECHO_BASIS, ECHO_GRAPH, { reached: 14 }).ok);
  });

  test("operand rows, occurrences, uses and octets: fit at the total, stop one short, on both paths", () => {
    fits(go({}, { program: { operandRows: 10, occurrences: 21 }, sequence: { uses: 20, useOctets: 2220 } }));
    for (const l of [{ program: { operandRows: 9 } }, { program: { occurrences: 20 } }]) stops(() => go({}, l));
    // One octet short: d's questions are sized before its first callback, so d is never asked.
    const log: Call[] = [];
    stops(() => go({}, { sequence: { useOctets: 2219 } }, log));
    assert.deepEqual([kinds(log, "pins"), kinds(log, "answer")], [16, 16]);
    // 19 uses: discovering d at c needs four more; 16 requests made, none at d.
    const log19: Call[] = [];
    stops(() => go({}, { sequence: { uses: 19 } }, log19));
    assert.deepEqual([kinds(log19, "pins"), kinds(log19, "answer")], [16, 16]);
    assert.ok(log19.every((c) => !c.arg.includes(REF.d!)), "nothing about d");
    for (const [name, ok, short] of [
      ["operandRows", 10, 9], ["occurrences", 21, 20], ["uses", 20, 19], ["keyOctets", 1260, 1259],
    ] as const) {
      assert.ok(calc(ECHO_BASIS, ECHO_GRAPH, { [name]: ok }).ok, name);
      assert.throws(() => calc(ECHO_BASIS, ECHO_GRAPH, { [name]: short }), ExecutionLimit, name);
    }
  });

  test("steps and widths fit and cross on both paths; the seeds reserve before any callback", () => {
    fits(go({}, { sequence: { steps: 1, widths: 2 } }));
    for (const s of [{ steps: 0 }, { widths: 1 }]) {
      const log: Call[] = [];
      stops(() => go({}, { sequence: s }, log));
      assert.deepEqual(log, []);
    }
    assert.ok(calc(ECHO_BASIS, ECHO_GRAPH, { reads: 1, widths: 2 }).ok);
    for (const l of [{ reads: 0 }, { widths: 1 }]) assert.throws(() => calc(ECHO_BASIS, ECHO_GRAPH, l), ExecutionLimit);
    const log: Call[] = [];
    stops(() => go({}, { sequence: { uses: 3 } }, log));
    assert.deepEqual(log, [], "known seeds: 1 × 2 × 2 = 4 uses reserved in preflight");
    assert.throws(() => calc(ECHO_BASIS, ECHO_GRAPH, { uses: 3 }), ExecutionLimit);
  });

  test("computed seeds reserve at the discovery, before its first callback", () => {
    const chain = graphOf(CHAIN, [ECHOES]);
    const args = chainArgs();
    fits(go({ graph: chain, args, selection: ["again"] }, { sequence: { uses: 28 } }));
    const log: Call[] = [];
    stops(() => go({ graph: chain, args, selection: ["again"] }, { sequence: { uses: 27 } }, log));
    assert.deepEqual([kinds(log, "pins"), kinds(log, "answer")], [20, 20], "the call's twenty, then nothing");
  });
});

describe("limits: Scopes", () => {
  test("physical answers and evidence match the wide search alone", () => {
    const log: Call[] = [];
    fits(scopes({}, log));
    assert.deepEqual([kinds(log, "pins"), kinds(log, "answer")], [20, 20], "physical answers and evidence as in the wide search alone");
    assert.ok(calc(SCOPE_BASIS, SCOPE_GRAPH, {}).ok);
  });

  test("shared limits inside the second child: 27 uses stop the narrow search; 3,109 q octets stop its last question", () => {
    fits(scopes({ sequence: { uses: 28, useOctets: 3110, steps: 3, widths: 5 } }));
    const log: Call[] = [];
    stops(() => scopes({ sequence: { uses: 27 } }, log));
    assert.equal(kinds(log, "answer"), 20, "the wide search finished; the narrow one asks nothing new");
    stops(() => scopes({ sequence: { useOctets: 3109 } }, []));
    for (const s of [{ steps: 2 }, { widths: 4 }]) stops(() => scopes({ sequence: s }));
    assert.ok(calc(SCOPE_BASIS, SCOPE_GRAPH, { uses: 28, keyOctets: 1766, reads: 3, widths: 5, operandRows: 24, occurrences: 33 }).ok);
    for (const l of [{ uses: 27 }, { keyOctets: 1765 }, { reads: 2 }, { widths: 4 }, { operandRows: 23 }, { occurrences: 32 }]) {
      assert.throws(() => calc(SCOPE_BASIS, SCOPE_GRAPH, l), ExecutionLimit, JSON.stringify(l));
    }
  });
});

const refs = (n: number) => Array.from({ length: n }, (_, i) => sha(i.toString(16).padStart(8, "0"))).sort();
const seedsOf = (n: number) => ar(I_T, ar(...refs(n).map((r) => ar(bs(r)))));
function bare(log: Call[]): unknown[] {
  const c: Column = {
    name: "L", source: unhex(L0.source), revision: unhex(L0.rev), boundary: unhex(L0.boundary), cutoffs: [],
    pins: () => {
      log.push({ route: "L", kind: "pins", arg: "" });
      return [];
    },
    lookup: () => {
      throw new Error("no lookup without a roster");
    },
    answer: () => {
      log.push({ route: "L", kind: "answer", arg: "" });
      return { response: null, candidates: [] };
    },
  };
  return [declared(c)];
}
describe("the 1,024-use ceiling", () => {
  const ceiling = (n: number, roles: string[], log: Call[]) => go({
    args: [["seeds", seedsOf(n)], ["roles", rolesHex(roles)]], table: bare, assignments: [["u", [0]]], selection: ["citations"],
  }, {}, log);

  test("1,024 seeds reach the first request; 1,025 stop in preflight before any callback; with no roles all 1,025 are reached", () => {
    const log: Call[] = [];
    const r = ceiling(1024, ["uses"], log);
    assert.equal(refusal(r), 'incomplete [["instructions",0]]', "missing pins and null answers");
    assert.ok(log.length > 0 && log[0]!.kind === "pins", "the first request is reached");
    assert.equal(kinds(log, "pins"), 1024, "every seed visited; nothing followed from a failure");
    const none: Call[] = [];
    stops(() => ceiling(1025, ["uses"], none));
    assert.deepEqual(none, []);
    const quiet: Call[] = [];
    const zero = ceiling(1025, [], quiet);
    fits(zero);
    assert.deepEqual(quiet, []);
    assert.ok(zero.ok);
    const d = runDiscovery(zero.run, 0, 0);
    assert.ok(d.executed);
    assert.deepEqual([d.visits, d.demands, valueNodeCount(d.reached)], [0, 0, 4 + 2 * 1025]);
  });
});

test("each frontier maps ten incoming rows once and repeated demand queries read only their own slots", (t) => {
  const freeze = Object.freeze;
  let inspect = false;
  const mapped: number[] = [];
  const slots: string[] = [];
  function watch(table: object, name: string) {
    return new Proxy(table, {
      get(target, key) {
        if (inspect && key !== "length") slots.push(name + "[" + String(key) + "]");
        return Reflect.get(target, key);
      },
    });
  }
  const guard = t.mock.method(Object, "freeze", (x: unknown) => {
    if (Array.isArray(x)) {
      const row = x[0];
      if (Array.isArray(row) && row.length === 2 && Array.isArray(row[0]) &&
          typeof row[0][0] === "string" && Array.isArray(row[1]) && row[1].length === 5 && row[1][2] instanceof Uint8Array) {
        return new Proxy(freeze(x), {
          get(target, key) {
            if (inspect) throw new Error("inspection reopened a response");
            // Ignore the separate map to host records by inspectValue during admission.
            if (key === "map") return (fn: Parameters<typeof target.map>[0], receiver?: unknown) => {
              const result = target.map(fn, receiver);
              if (result[0] instanceof Uint8Array) mapped.push(result.length);
              return result;
            };
            return Reflect.get(target, key);
          },
        });
      }
    } else if (typeof x === "object" && x !== null) {
      if ("discovery" in x && x.discovery instanceof Uint32Array && "sizes" in x && x.sizes instanceof Uint32Array) {
        return freeze({ ...x, discovery: watch(x.discovery, "entry"), sizes: watch(x.sizes, "size") });
      }
      if ("roleCount" in x && "union" in x && typeof x.union === "object" && x.union !== null &&
          "sizes" in x.union && x.union.sizes instanceof Uint32Array) {
        return freeze({ ...x, union: { ...x.union, sizes: watch(x.union.sizes, "result") } });
      }
      if ("discoveries" in x && "useEntry" in x && x.useEntry instanceof Int32Array) {
        return freeze({ ...x, useEntry: watch(x.useEntry, "use") });
      }
    }
    return freeze(x);
  });
  try {
    const run = go();
    assert.ok(run.ok);
    const shared = runShared(run.run);
    // Demands 0, 1, 2, 3, 6, 10 and 15 in visit order.
    const sizes = [1, 2, 2, 2, 1, 1, 1];
    assert.deepEqual(mapped, sizes, "execution");
    mapped.length = 0;
    const c = calc(ECHO_BASIS, ECHO_GRAPH);
    assert.ok(c.ok);
    assert.deepEqual(mapped, sizes, "calculation");
    inspect = true;
    for (const d of [16, 1, 19, 16, 1]) {
      slots.length = 0;
      const a = sharedDiscoveryDemand(shared, 0, d);
      const b = calculationDiscoveryUse(c.calculation, d);
      assert.equal(a.rows, b.rows);
      assert.deepEqual(slots.sort(), [`entry[${d}]`, `result[${d}]`, `size[${d}]`, `use[${d}]`]);
    }
  } finally {
    inspect = false;
    guard.mock.restore();
  }
});
