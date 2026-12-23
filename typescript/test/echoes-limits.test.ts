import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { calculationDiscoveryUse } from "../src/replay.ts";
import type { Limits } from "../src/limits.ts";

import { ExecutionLimit } from "../src/limits.ts";
import type { Column } from "../src/internal/acquire.ts";
import { graphOf, refusal } from "./restrictions-helpers.ts";
import { valueOf } from "./retain-fixture.ts";
import { accordTable, itemsOf } from "./accord-fixture.ts";
import { declared } from "./threshold-fixture.ts";
import { L0, type Call } from "./rows-fixture.ts";
import { ar, bs, CHAIN, chainArgs, ECHOES, echoArgs, echoRun, I_T, keysHex, REF, rolesHex, SCOPES, sha, storesOf, unhex } from "./echoes-fixture.ts";
import { valueNodeCount } from "./helpers/values.ts";
import { calc } from "./calculation-fixture.ts";
import { fits, stops, type Go } from "./helpers/programs.ts";
import { sharedDiscoveryDemand } from "./helpers/shared.ts";
import { runDiscovery, runProgramContext, runShared, type RunProgramResult } from "./helpers/program-run.ts";

const ECHO_GRAPH = graphOf(ECHOES, []);
const SCOPE_GRAPH = graphOf(SCOPES, [ECHOES]);
const SCOPE_ARGS = (): [string, string][] => [...echoArgs(), ["keys", keysHex()]];
const RESTRICTION = [[[2], 0, [[0]]]];
function go(o: Go = {}, limits?: Limits, log: Call[] = []): RunProgramResult {
  return runProgramContext(o.graph ?? ECHO_GRAPH, (o.args ?? echoArgs()).map(([n, h]) => [n, valueOf(h)] as const), o.selection ?? ["citing", "citations"],
    null, (o.table ?? ((x) => accordTable(storesOf(), x)))(log) as never, (o.assignments ?? [["u", [0, 1]]]) as never, (o.restrictions ?? []) as never, () => true, limits);
}
const scopes = (limits?: Limits, log: Call[] = []) =>
  go({ graph: SCOPE_GRAPH, args: SCOPE_ARGS(), selection: ["leaf", "wide", "narrow", "allHits", "localHits"], restrictions: RESTRICTION }, limits, log);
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
    const r = go({}, undefined, []);
    fits(r);
    assert.ok(r.ok);
    const d = runDiscovery(r.run, 0, 0);
    assert.ok(d.executed);
    assert.deepEqual([valueNodeCount(d.reached), valueNodeCount(d.value)], [14, 52], "reached 4 + 2 × 5, found 9 + 6 × 7 + 1");
  });

  test("keyColumns, outputOctets, valueNodes and steps stop Echoes on both paths", () => {
    fits(go({}, { keyColumns: 20 }));
    const log19: Call[] = [];
    stops(() => go({}, { keyColumns: 19 }, log19));
    assert.deepEqual([kinds(log19, "pins"), kinds(log19, "answer")], [16, 16]);
    assert.ok(log19.every((c) => !c.arg.includes(REF.d!)), "nothing about d");
    const preflight: Call[] = [];
    stops(() => go({}, { keyColumns: 3 }, preflight));
    assert.deepEqual(preflight, [], "known seeds: 1 × 2 × 2 = 4 keyColumns reserved in preflight");
    stops(() => go({}, { outputOctets: 1_500 }));
    stops(() => go({}, { steps: 10 }));
    for (const lower of [{ keyColumns: 19 }, { outputOctets: 1_259 }, { valueNodes: 13 }, { steps: 10 }] as Limits[]) {
      assert.throws(() => calc(ECHO_BASIS, ECHO_GRAPH, lower), ExecutionLimit, JSON.stringify(lower));
    }
    assert.ok(calc(ECHO_BASIS, ECHO_GRAPH, { keyColumns: 20, outputOctets: 1_260 }).ok);
  });

  test("computed seeds reserve at the discovery, before its first callback", () => {
    const chain = graphOf(CHAIN, [ECHOES]);
    const args = chainArgs();
    fits(go({ graph: chain, args, selection: ["again"] }, { keyColumns: 28 }));
    const log: Call[] = [];
    stops(() => go({ graph: chain, args, selection: ["again"] }, { keyColumns: 27 }, log));
    assert.deepEqual([kinds(log, "pins"), kinds(log, "answer")], [20, 20], "the call's twenty, then nothing");
  });
});

describe("limits: Scopes", () => {
  test("physical answers and evidence match the wide search alone", () => {
    const log: Call[] = [];
    fits(scopes(undefined, log));
    assert.deepEqual([kinds(log, "pins"), kinds(log, "answer")], [20, 20], "physical answers and evidence as in the wide search alone");
    assert.ok(calc(SCOPE_BASIS, SCOPE_GRAPH, {}).ok);
  });

  test("shared limits inside the second child stop narrow search on both paths", () => {
    fits(scopes({ keyColumns: 28 }));
    const log: Call[] = [];
    stops(() => scopes({ keyColumns: 27 }, log));
    assert.equal(kinds(log, "answer"), 20, "the wide search finished; the narrow one asks nothing new");
    stops(() => scopes({ outputOctets: 2_500 }));
    stops(() => scopes({ steps: 20 }));
    assert.ok(calc(SCOPE_BASIS, SCOPE_GRAPH, { keyColumns: 28, outputOctets: 1_766 }).ok);
    for (const l of [{ keyColumns: 27 }, { outputOctets: 1_765 }, { steps: 20 }] as Limits[]) {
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
describe("the 1,024-keyColumn ceiling", () => {
  const ceiling = (n: number, roles: string[], log: Call[]) => go({
    args: [["seeds", seedsOf(n)], ["roles", rolesHex(roles)]], table: bare, assignments: [["u", [0]]], selection: ["citations"],
  }, { keyColumns: 1_024 }, log);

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

test("repeated discovery demand queries agree between execution and calculation", () => {
  const run = go();
  assert.ok(run.ok);
  const shared = runShared(run.run);
  const c = calc(ECHO_BASIS, ECHO_GRAPH);
  assert.ok(c.ok);
  for (const d of [16, 1, 19, 16, 1]) {
    const a = sharedDiscoveryDemand(shared, 0, d);
    const b = calculationDiscoveryUse(c.calculation, d);
    assert.equal(a.rows, b.rows);
  }
});
