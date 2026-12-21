// Slice 3.62 (docs/alg2/3-62-echoes.md), evidence 4: exact work. Every figure is derived on paper in
// the header of ./echoes-fixture.ts and from §§48–49's text: Echoes and Scopes counted on both paths;
// the full 1,024-use ceiling with distinct seeds; each limit fitted and crossed one short on execution
// and on calculation, with the last completed work and untouched callbacks; the known and computed
// seed reservations; a shared limit inside the second child; steps and widths; accumulating meters;
// and the queue and table access of converging and repeated searches. Internal lowered limits only.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { CalculationWork, calculationDiscoveryUse } from "../src/calculation.ts";
import { calculateWith, CALCULATION_LIMITS, loweredCalculation, type CalculationLimits } from "../src/internal/calculation.ts";
import { lowered, PROGRAM_LIMITS, runContextWith, type ProgramLimits } from "../src/internal/program.ts";
import { DEFAULT_SEQUENCE_LIMITS, type SequenceLimits } from "../src/internal/sequence.ts";
import { sharedDiscoveryDemand } from "../src/shared.ts";
import { ProgramWork, runDiscovery, runShared, type ProgramGraph, type RunProgramResult } from "../src/program.ts";
import { ExecutionLimit } from "../src/restricted.ts";
import { encodeValuePair, readEmbeddedPair, ValueWork, type Value } from "../src/value.ts";
import type { Column } from "../src/acquire.ts";
import { inputsOf } from "./calculation-fixture.ts";
import { graphOf, refusal } from "./restrictions-helpers.ts";
import { valueOf } from "./retain-fixture.ts";
import { accordTable, itemsOf } from "./accord-fixture.ts";
import { declared } from "./threshold-fixture.ts";
import { L0, type Call } from "./rows-fixture.ts";
import { ar, bs, CHAIN, chainArgs, ECHOES, echoArgs, echoRun, I_T, keysHex, REF, rolesHex, SCOPES, sha, storesOf, unhex } from "./echoes-fixture.ts";

const ECHO_GRAPH = graphOf(ECHOES, []);
const SCOPE_GRAPH = graphOf(SCOPES, [ECHOES]);
interface Limited {
  readonly program?: Partial<ProgramLimits>;
  readonly sequence?: Partial<Omit<SequenceLimits, "joint">>;
}
const SCOPE_ARGS = (): [string, string][] => [...echoArgs(), ["keys", keysHex()]];
const RESTRICTION = [[[2], 0, [[0]]]];
interface Go {
  readonly graph?: ProgramGraph;
  readonly args?: readonly (readonly [string, string])[];
  readonly selection?: readonly string[];
  readonly assignments?: readonly unknown[];
  readonly restrictions?: readonly unknown[];
  readonly table?: (log: Call[]) => unknown[];
}
function go(o: Go = {}, l: Limited = {}, log: Call[] = [], meter = new ProgramWork()): RunProgramResult {
  return runContextWith(o.graph ?? ECHO_GRAPH, (o.args ?? echoArgs()).map(([n, h]) => [n, valueOf(h)] as const), o.selection ?? ["citing", "citations"],
    null, (o.table ?? ((x) => accordTable(storesOf(), x)))(log), o.assignments ?? [["u", [0, 1]]], o.restrictions ?? [], () => true, meter,
    lowered({ ...PROGRAM_LIMITS, ...l.program }), { ...DEFAULT_SEQUENCE_LIMITS, ...l.sequence } as SequenceLimits) as RunProgramResult;
}
const scopes = (l: Limited = {}, log: Call[] = [], meter = new ProgramWork()) =>
  go({ graph: SCOPE_GRAPH, args: SCOPE_ARGS(), selection: ["leaf", "wide", "narrow", "allHits", "localHits"], restrictions: RESTRICTION }, l, log, meter);
const fits = (r: RunProgramResult) => assert.ok(r.ok, `fits: ${refusal(r)}`);
const stops = (f: () => unknown) => assert.throws(f, ExecutionLimit);
const kinds = (log: Call[], kind: string) => log.filter((c) => c.kind === kind).length;
/** The expanded nodes of one checked Value, by the strict pair reader. */
const nodesOf = (v: Value) => readEmbeddedPair(encodeValuePair(v).bytes, 0, new ValueWork())!.nodes;

const ECHO_BASIS = itemsOf(echoRun()).basis;
const SCOPE_BASIS = (() => {
  const p = echoRun({
    program: SCOPES, children: [ECHOES], answers: ["leaf", "wide", "narrow"], candidates: ["allHits", "localHits"], args: SCOPE_ARGS(),
    restrictions: RESTRICTION as never,
  });
  return itemsOf(p).basis;
})();
const calc = (basis: string, graph: ProgramGraph, lower: Partial<CalculationLimits> = {}, meter = new CalculationWork()) =>
  calculateWith(inputsOf(basis, graph), meter, loweredCalculation({ ...CALCULATION_LIMITS, ...lower }));

describe("exact work: Echoes at f with both roles in L,R", () => {
  test("execution: two instructions, one step, two slot positions, ten operand rows, 21 projection occurrences, 20 uses, 2,220 q octets", () => {
    const m = new ProgramWork();
    const r = go({}, {}, [], m);
    fits(r);
    assert.deepEqual([m.executed, m.steps, m.widths, m.operandRows, m.expressions.executed], [2, 1, 2, 10, 21]);
    const sw = m.demands.sequence;
    assert.deepEqual([sw.uses, sw.discoveryUses, sw.useOctets, sw.entries, sw.hits, sw.pins, sw.answers], [20, 20, 2220, 20, 0, 20, 20]);
    const dw = m.demands.discover;
    assert.deepEqual([dw.seeds, dw.visits, dw.marks, dw.enqueued, dw.received, dw.reserved], [1, 5, 10, 4, 10, 16],
      "seeds reserved in preflight; 4 × 4 for a, b, c, d during the walk");
    assert.equal(m.discoveryDecisions, 1, "one discovery decision in the binding walk");
    assert.ok(r.ok);
    const d = runDiscovery(r.run, 0, 0);
    assert.ok(d.executed);
    assert.deepEqual([nodesOf(d.reached), nodesOf(d.value)], [14, 52], "reached 4 + 2 × 5, found 9 + 6 × 7 + 1");
  });

  test("calculation: ten keys, 1,260 key octets, 20 present hits including the 13 empty replies, no rule step", () => {
    const m = new CalculationWork();
    assert.ok(calc(ECHO_BASIS, ECHO_GRAPH, {}, m).ok);
    assert.deepEqual([m.keys, m.keyOctets, m.lookups, m.hits, m.reuses, m.misses, m.discoveries, m.discoveryVisits, m.discoveryUses, m.discoveryRows],
      [10, 1260, 20, 20, 0, 0, 1, 5, 20, 10]);
    assert.deepEqual([m.reads, m.widths, m.reserved, m.discoveryReserved, m.operandRows, m.instructions], [0, 2, 20, 20, 10, 2]);
    // The rule meter shares its expression counts with `expression`: compare the rule's own counts.
    const own = (x: ReturnType<CalculationWork["rule"]["toJSON"]>) => ({ ...x, expressions: null });
    assert.deepEqual(own(m.rule.toJSON()), own(new CalculationWork().rule.toJSON()), "no rule work");
    assert.equal(m.expression.executed, 21);
  });

  test("calculation checks reached Set room before reserving the seed or each new citing Ref", () => {
    // Four fixed nodes and two per Ref. Each visit reads four replies before following them.
    // f adds a and b, a adds c, b finds c again and c adds d. Only new Refs reserve four uses.
    for (const [next, reached, visits, admitted] of [
      ["f", 5, 0, 0], ["a", 7, 1, 1], ["b", 9, 1, 2], ["c", 11, 2, 3], ["d", 13, 4, 4],
    ] as const) {
      const m = new CalculationWork();
      assert.throws(() => calc(ECHO_BASIS, ECHO_GRAPH, { reached }, m), ExecutionLimit, next);
      assert.deepEqual([m.discoveryVisits, m.lookups, m.discoveryReserved, m.seeds + m.reachedRefs],
        [visits, 4 * visits, 4 * admitted, admitted], `before ${next}`);
    }
    const m = new CalculationWork();
    assert.ok(calc(ECHO_BASIS, ECHO_GRAPH, { reached: 14 }, m).ok);
    assert.deepEqual([m.discoveryVisits, m.lookups, m.discoveryReserved, m.seeds + m.reachedRefs], [5, 20, 20, 5]);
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
      const m = new CalculationWork();
      assert.throws(() => calc(ECHO_BASIS, ECHO_GRAPH, { [name]: short }, m), ExecutionLimit, name);
      if (name === "keyOctets") assert.equal(m.lookups, 19, "the twentieth key is charged before its lookup");
      if (name === "uses") assert.equal(m.lookups, 16, "d is reserved before it joins the queue");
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

  test("accumulating meters: counts add up, allowances are fresh per run and per calculation", () => {
    const m = new ProgramWork();
    fits(go({}, { sequence: { uses: 20 } }, [], m));
    fits(go({}, { sequence: { uses: 20 } }, [], m));
    assert.deepEqual([m.steps, m.demands.sequence.uses, m.demands.discover.visits, m.operandRows], [2, 40, 10, 20]);
    const c = new CalculationWork();
    assert.ok(calc(ECHO_BASIS, ECHO_GRAPH, { uses: 20, keyOctets: 1260 }, c).ok);
    assert.ok(calc(ECHO_BASIS, ECHO_GRAPH, { uses: 20, keyOctets: 1260 }, c).ok);
    assert.deepEqual([c.discoveries, c.lookups, c.keyOctets, c.discoveryVisits], [2, 40, 2520, 10]);
  });
});

describe("exact work: Scopes", () => {
  test("three instances, seven instructions, three steps, five slot positions, 24 operand rows, 33 occurrences, 28 uses of 20 entries", () => {
    const m = new ProgramWork();
    const log: Call[] = [];
    fits(scopes({}, log, m));
    assert.deepEqual([m.executedInstances, m.executed, m.steps, m.widths, m.operandRows, m.expressions.executed], [3, 7, 3, 5, 24, 33]);
    const sw = m.demands.sequence;
    assert.deepEqual([sw.uses, sw.entries, sw.hits, sw.useOctets, sw.readUses, sw.discoveryUses], [28, 20, 8, 3110, 2, 26]);
    assert.deepEqual([kinds(log, "pins"), kinds(log, "answer")], [20, 20], "physical answers and evidence as in the wide search alone");
    const c = new CalculationWork();
    assert.ok(calc(SCOPE_BASIS, SCOPE_GRAPH, {}, c).ok);
    assert.deepEqual([c.keyOctets, c.lookups, c.hits, c.reuses, c.discoveries, c.reads, c.widths], [1766, 28, 20, 8, 2, 1, 5]);
  });

  test("shared limits inside the second child: 27 uses stop the narrow search; 3,109 q octets stop its last question", () => {
    fits(scopes({ sequence: { uses: 28, useOctets: 3110, steps: 3, widths: 5 } }));
    const log: Call[] = [];
    stops(() => scopes({ sequence: { uses: 27 } }, log));
    assert.equal(kinds(log, "answer"), 20, "the wide search finished; the narrow one asks nothing new");
    const m = new ProgramWork();
    stops(() => scopes({ sequence: { useOctets: 3109 } }, [], m));
    assert.equal(m.demands.discover.visits, 5 + 3, "the narrow search reached its last visit");
    for (const s of [{ steps: 2 }, { widths: 4 }]) stops(() => scopes({ sequence: s }));
    assert.ok(calc(SCOPE_BASIS, SCOPE_GRAPH, { uses: 28, keyOctets: 1766, reads: 3, widths: 5, operandRows: 24, occurrences: 33 }).ok);
    for (const l of [{ uses: 27 }, { keyOctets: 1765 }, { reads: 2 }, { widths: 4 }, { operandRows: 23 }, { occurrences: 32 }]) {
      assert.throws(() => calc(SCOPE_BASIS, SCOPE_GRAPH, l), ExecutionLimit, JSON.stringify(l));
    }
  });
});

// ---------------------------------------------------------------------------------------------
// The full 1,024-use ceiling: distinct seeds, one role, one component, missing pins and null answers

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
    assert.deepEqual([d.visits, d.demands, nodesOf(d.reached)], [0, 0, 4 + 2 * 1025]);
  });
});

test("each frontier maps ten incoming rows once and repeated demand queries read only their own slots", (t) => {
  // §48 has seven nonempty replies carrying ten rows. Observe the actual Set payloads as
  // citingRefs maps them, independently of both queue meters. After construction the retained
  // size and entry links must suffice, even for a completed miss at the last visit.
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
