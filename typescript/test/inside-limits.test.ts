// Slice 3.63 (docs/alg2/3-63-inside.md), evidence 4: exact work. Every figure is derived on paper here
// and in the header of ./inside-fixture.ts from §§50–51's text: Inside and Across counted on both
// paths; each limit fitted and crossed one short on execution and on calculation, with the last
// completed work and untouched callbacks; the shared limits of a later call; preflight and computed
// reservations; the reached Set's room before seeding and before each new Ref; the real initial and
// additional 1,024-use crossings with bounded inputs; and one fraction allowance across batches.
// Internal lowered limits only.
//
// Derivations (Inside, f, uses, L,R): seed f reserves (1 + 1) × 2 = 4 uses in preflight. f: pointers
// 2 uses, one position → +2 (6), incoming 4 uses (Ref(f), Occ(f,0)) find a → +4 (10). a: pointers 2,
// two positions → +4 (14), incoming 6 find g → +4 (18). g: pointers 2, one position → +2 (20),
// incoming 4 find h → +4 (24). h: pointers 2, one position → +2 (26), incoming 4. Total 26 uses: 8
// pointers, 18 incoming. Key pairs: pointers {ref} = 45 octets, whole {role "uses", Ref} = 62,
// {role "uses", Occurrence(t, i < 24)} = 63: 8 × 45 + 8 × 62 + 10 × 63 = 360 + 496 + 630 = 1,486.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { calculationDiscoveryMisses, calculationPartsUse, calculationPartsExposed, CalculationWork } from "../src/calculation.ts";
import { calculateWith, CALCULATION_LIMITS, loweredCalculation, type CalculationLimits } from "../src/internal/calculation.ts";
import { lowered, PROGRAM_LIMITS, runContextWith, type ProgramLimits } from "../src/internal/program.ts";
import { DEFAULT_SEQUENCE_LIMITS, type SequenceLimits } from "../src/internal/sequence.ts";
import { ProgramWork, runDiscovery, runShared, type ProgramGraph, type RunProgramResult } from "../src/program.ts";
import { sharedDiscoveryMisses, sharedPartsDemand, sharedPartsExposed } from "../src/shared.ts";
import { ExecutionLimit, FRACTION_BUDGET } from "../src/restricted.ts";
import { encodeRequest, isRequest } from "../src/request.ts";
import { encodeValuePair, readEmbeddedPair, ValueWork, type Value } from "../src/value.ts";
import type { Column } from "../src/acquire.ts";
import { inputsOf } from "./calculation-fixture.ts";
import { graphOf, refusal } from "./restrictions-helpers.ts";
import { retain as retainOf, valueOf } from "./retain-fixture.ts";
import { ECHOES, echoRun } from "./echoes-fixture.ts";
import { itemsOf } from "./accord-fixture.ts";
import { declared } from "./threshold-fixture.ts";
import { column as keyedColumn, offer, stipulated, type Call, type Store } from "./rows-fixture.ts";
import { bodyHex, POINTER_T, REF_KEY_T, refKey, response, row, pointer } from "./hand.ts";
import { decl, opd } from "./policy-fixture.ts";
import {
  ACROSS, ar, bs, clean, discoverOp, ECHOES_OUTPUTS, hex, INSIDE, inside, insideInputs, insideRun, keysHex, L9, P_T, qIn, qPtr, R9, rolesHex,
  seedsHex, sha, storesOf, tableOf, tg, tx, unhex, W, type Holdings,
} from "./inside-fixture.ts";

const GRAPH = graphOf(INSIDE, []);
const ACROSS_GRAPH = graphOf(ACROSS, [INSIDE]);
interface Limited {
  readonly program?: Partial<ProgramLimits>;
  readonly sequence?: Partial<Omit<SequenceLimits, "joint">>;
}
interface Go {
  readonly graph?: ProgramGraph;
  readonly args?: readonly (readonly [string, string])[];
  readonly selection?: readonly string[];
  readonly assignments?: readonly unknown[];
  readonly restrictions?: readonly unknown[];
  readonly table?: (log: Call[]) => unknown[];
}
const insideArgs = (): [string, string][] => [["seeds", seedsHex(W, ["f"])], ["roles", rolesHex(["uses"])]];
function go(o: Go = {}, l: Limited = {}, log: Call[] = [], meter = new ProgramWork()): RunProgramResult {
  return runContextWith(o.graph ?? GRAPH, (o.args ?? insideArgs()).map(([n, h]) => [n, valueOf(h)] as const), o.selection ?? ["citing", "citations"],
    null, (o.table ?? ((x) => tableOf(storesOf(), x)))(log), o.assignments ?? [["u", [0, 1]]], o.restrictions ?? [], () => true, meter,
    lowered({ ...PROGRAM_LIMITS, ...l.program }), { ...DEFAULT_SEQUENCE_LIMITS, ...l.sequence } as SequenceLimits) as RunProgramResult;
}
const ACROSS_ARGS = (): [string, string][] => [["seeds", seedsHex(W, ["a"])], ["roles", rolesHex(["uses"])],
  ["keys", keysHex(W, [["uses", { t: "a", at: 1n }], ["uses", { t: "a", at: 9n }]])]];
const RESTRICTION = [[[2], 0, [[1]]]];
const across = (l: Limited = {}, log: Call[] = [], meter = new ProgramWork(), selection = ["direct", "wide", "narrow", "allHits", "localHits"]) =>
  go({ graph: ACROSS_GRAPH, args: ACROSS_ARGS(), selection, restrictions: RESTRICTION }, l, log, meter);
const fits = (r: RunProgramResult) => assert.ok(r.ok, `fits: ${refusal(r)}`);
const stops = (f: () => unknown) => assert.throws(f, ExecutionLimit);
const kinds = (log: Call[], kind: string) => log.filter((c) => c.kind === kind).length;
const nodesOf = (v: Value) => readEmbeddedPair(encodeValuePair(v).bytes, 0, new ValueWork())!.nodes;

const BASIS = itemsOf(insideRun()).basis;
const ACROSS_BASIS = itemsOf((() => {
  const o = insideInputs({ program: ACROSS, children: [INSIDE], answers: ["direct", "wide", "narrow"], candidates: ["allHits", "localHits"],
    restrictions: RESTRICTION as never, args: ACROSS_ARGS() });
  return retainOf(o);
})()).basis;
const calc = (basis: string, graph: ProgramGraph, lower: Partial<CalculationLimits> = {}, meter = new CalculationWork()) =>
  calculateWith(inputsOf(basis, graph), meter, loweredCalculation({ ...CALCULATION_LIMITS, ...lower }));

describe("exact work: Inside at f with uses in L,R", () => {
  test("execution: two instructions, one step, width two, five operand rows, nine occurrences; 26 uses, 19 misses, 2,734 q octets", () => {
    const m = new ProgramWork();
    const r = go({}, {}, [], m);
    fits(r);
    assert.deepEqual([m.executed, m.steps, m.widths, m.operandRows, m.expressions.executed], [2, 1, 2, 5, 9]);
    const sw = m.demands.sequence;
    assert.deepEqual([sw.uses, sw.discoveryUses, sw.useOctets, sw.entries, sw.hits, sw.pins, sw.answers], [26, 26, 2734, 26, 0, 26, 26]);
    const dw = m.demands.discover;
    // Reserved during the walk: a, g, h at 4 each and 5 positions at 2 each; the seed's 4 in preflight.
    assert.deepEqual([dw.seeds, dw.visits, dw.marks, dw.enqueued, dw.received, dw.reserved], [1, 4, 3, 3, 3, 22]);
    assert.deepEqual([dw.pointerRows, dw.positions, dw.positionComparisons, dw.positionLinks, dw.misses], [5, 5, 1, 5, 19]);
    assert.deepEqual([m.partsDecisions, m.discoveryDecisions], [1, 0]);
    // 52 authentications: two (observation and receipt) per entry, verified once each.
    assert.equal(m.demands.verifications, 52);
    assert.ok(r.ok);
    const d = runDiscovery(r.run, 0, 0);
    assert.ok(d.executed);
    assert.deepEqual([nodesOf(d.reached), nodesOf(d.value)], [12, 28], "reached 4 + 2 × 4, found 9 + 6 × 3 + 1");
  });

  test("calculation: 13 keys, 1,486 key octets (8 × 45 + 8 × 62 + 10 × 63), 26 present hits", () => {
    const m = new CalculationWork();
    assert.ok(calc(BASIS, GRAPH, {}, m).ok);
    assert.deepEqual([m.keys, m.keyOctets, m.lookups, m.hits, m.reuses, m.misses], [13, 1486, 26, 26, 0, 0]);
    assert.deepEqual([m.discoveries, m.discoveryVisits, m.discoveryUses, m.discoveryRows, m.discoveryPointers, m.discoveryPointerRows, m.discoveryPositions,
      m.discoveryComparisons], [1, 4, 26, 3, 8, 5, 5, 1]);
    assert.deepEqual([m.reads, m.widths, m.reserved, m.discoveryReserved, m.operandRows, m.instructions], [0, 2, 26, 26, 5, 2]);
    // Each key size by itself: one lookup of each kind under a key-octet limit one short.
    const sizes = (l: number) => {
      const x = new CalculationWork();
      try { calc(BASIS, GRAPH, { keyOctets: l }, x); } catch { /* the limit */ }
      return x.lookups;
    };
    assert.deepEqual([sizes(89), sizes(90), sizes(90 + 62 - 1), sizes(90 + 62)], [1, 2, 2, 3], "45, 45, then 62");
  });

  test("operand rows, occurrences, uses and octets: fit at the total, stop one short, on both paths; 25 uses stop at h's positions", () => {
    fits(go({}, { program: { operandRows: 5, occurrences: 9 }, sequence: { uses: 26, useOctets: 2734 } }));
    for (const l of [{ program: { operandRows: 4 } }, { program: { occurrences: 8 } }]) stops(() => go({}, l));
    // 25 uses: after both pointers replies at h (22 uses), its one position needs two more: no incoming question at h.
    const log25: Call[] = [];
    stops(() => go({}, { sequence: { uses: 25 } }, log25));
    assert.deepEqual([kinds(log25, "pins"), kinds(log25, "answer")], [22, 22]);
    assert.ok(!log25.some((c) => c.arg === qIn(W, L9, "uses", { t: "h", at: null })), "nothing incoming at h");
    assert.ok(log25.some((c) => c.kind === "answer" && c.arg === qPtr(W, R9, "h")), "both pointers replies at h");
    // One octet short: h's incoming batch is sized before its first callback.
    const logO: Call[] = [];
    stops(() => go({}, { sequence: { useOctets: 2733 } }, logO));
    assert.deepEqual([kinds(logO, "pins"), kinds(logO, "answer")], [22, 22]);
    for (const [name, ok, short, lookups] of [
      // Operand rows: the discovery charges 2 (seed, role) and runs; distinct's 3 found rows then cross 4.
      ["operandRows", 5, 4, 26], ["occurrences", 9, 8, 26], ["uses", 26, 25, 22], ["keyOctets", 1486, 1485, 25],
    ] as const) {
      assert.ok(calc(BASIS, GRAPH, { [name]: ok }).ok, name);
      const m = new CalculationWork();
      assert.throws(() => calc(BASIS, GRAPH, { [name]: short }, m), ExecutionLimit, name);
      assert.equal(m.lookups, lookups, `${name}: lookups before the stop`);
    }
  });

  test("Copy: two contributors per position at a still fit in 26 uses on both paths", () => {
    const COPY = { L: { ...L9, rev: "02" }, R: { ...R9, rev: "02", holds: ["a", "g", "j"] } } as Record<"L" | "R", Holdings>;
    fits(go({ table: (x) => tableOf(storesOf({ hold: COPY }), x, COPY) }, { sequence: { uses: 26 } }));
    stops(() => go({ table: (x) => tableOf(storesOf({ hold: COPY }), x, COPY) }, { sequence: { uses: 25 } }));
    const basis = itemsOf(insideRun({ hold: COPY })).basis;
    assert.ok(calc(basis, GRAPH, { uses: 26 }).ok);
    assert.throws(() => calc(basis, GRAPH, { uses: 25 }), ExecutionLimit);
  });

  test("steps and widths fit and cross; known seeds reserve in preflight before any callback", () => {
    fits(go({}, { sequence: { steps: 1, widths: 2 } }));
    for (const s of [{ steps: 0 }, { widths: 1 }, { uses: 3 }]) {
      const log: Call[] = [];
      stops(() => go({}, { sequence: s }, log));
      assert.deepEqual(log, [], JSON.stringify(s));
    }
    assert.ok(calc(BASIS, GRAPH, { reads: 1, widths: 2, uses: 26 }).ok);
    for (const l of [{ reads: 0 }, { widths: 1 }, { uses: 3 }]) {
      const m = new CalculationWork();
      assert.throws(() => calc(BASIS, GRAPH, l, m), ExecutionLimit);
      assert.equal(m.lookups, 0, JSON.stringify(l));
    }
    // Zero roles reserve nothing: a one-use ceiling still fits.
    fits(go({ args: [["seeds", seedsHex(W, ["f"])], ["roles", rolesHex([])]] }, { sequence: { uses: 0 } }));
  });

  test("a computed seed operand reserves at its instruction: the second search's 12 uses after the first search's 26", () => {
    const program = inside({ after: [decl.ins("again", discoverOp(tx("u"), opd("distinct", "rows"), opd("roles"), tx("whole-and-parts")))],
      outputs: [...ECHOES_OUTPUTS, decl.out("again", P_T, opd("again", "rows"))] });
    const graph = graphOf(program, []);
    // Seeds g, a, h: (1 + 1) × 2 × 3 = 12 at the instruction (38), then 4 + 2 + 2 positions (46).
    fits(go({ graph, selection: ["citing", "again"] }, { sequence: { uses: 46 } }));
    const m = new ProgramWork();
    stops(() => go({ graph, selection: ["citing", "again"] }, { sequence: { uses: 37 } }, [], m));
    assert.equal(m.demands.discover.visits, 4, "the first search completed; the second never visited");
    const m2 = new ProgramWork();
    stops(() => go({ graph, selection: ["citing", "again"] }, { sequence: { uses: 45 } }, [], m2));
    assert.equal(m2.demands.discover.visits, 4 + 3, "the second search reached h before its position");
  });
});

describe("exact work: Across", () => {
  test("three instances, seven instructions, three steps, five slot positions, 12 operand rows, six occurrences; 26 uses of 22 entries", () => {
    const m = new ProgramWork();
    const log: Call[] = [];
    fits(across({}, log, m));
    // Operand rows: 2 read keys, 4 forwarded arguments (2 per call), 4 child inputs (seeds and roles in each discovery), 2 projected rows (wide's g, h).
    assert.deepEqual([m.executedInstances, m.executed, m.steps, m.widths, m.operandRows, m.expressions.executed], [3, 7, 3, 5, 12, 6]);
    const sw = m.demands.sequence;
    assert.deepEqual([sw.uses, sw.entries, sw.hits, sw.useOctets, sw.readUses, sw.discoveryUses], [26, 22, 4, 2753, 4, 22]);
    assert.equal(kinds(log, "answer"), 22);
    const c = new CalculationWork();
    assert.ok(calc(ACROSS_BASIS, ACROSS_GRAPH, {}, c).ok);
    assert.deepEqual([c.keyOctets, c.lookups, c.hits, c.reuses, c.discoveries, c.reads, c.widths], [1505, 26, 22, 4, 2, 1, 5]);
  });

  test("narrow alone fits at two uses; shared limits inside a later call: 25 uses stop wide at h's position; 2,752 octets stop narrow's last question", () => {
    const narrow = (l: Limited) => across(l, [], new ProgramWork(), ["narrow"]);
    fits(narrow({ sequence: { uses: 2 } }));
    stops(() => narrow({ sequence: { uses: 1 } }));
    fits(across({ sequence: { uses: 26, useOctets: 2753, steps: 3, widths: 5 } }));
    const log: Call[] = [];
    stops(() => across({ sequence: { uses: 25 } }, log));
    // The read (4), wide at a (6 fresh: its Occurrence(a,1) pair is the read's) and g (6), then h's pointers (2): 18.
    assert.equal(kinds(log, "answer"), 18);
    const m = new ProgramWork();
    stops(() => across({ sequence: { useOctets: 2752 } }, [], m));
    assert.equal(m.demands.discover.visits, 3 + 1, "the narrow search reached its visit");
    for (const s of [{ steps: 2 }, { widths: 4 }]) stops(() => across({ sequence: s }));
    assert.ok(calc(ACROSS_BASIS, ACROSS_GRAPH, { uses: 26, keyOctets: 1505, reads: 3, widths: 5, operandRows: 12, occurrences: 6 }).ok);
    for (const l of [{ uses: 25 }, { keyOctets: 1504 }, { reads: 2 }, { widths: 4 }, { operandRows: 11 }, { occurrences: 5 }]) {
      assert.throws(() => calc(ACROSS_BASIS, ACROSS_GRAPH, l), ExecutionLimit, JSON.stringify(l));
    }
  });
});

describe("the reached Set's room on calculation", () => {
  test("six nodes fit the seed f: Echoes four lookups with four uses, Inside six with six; both stop at a's node check; five stop before seeding", () => {
    // Echoes is §48's example: f with quotes and uses over L,R: 2 × 2 = 4 uses and lookups at f.
    const echoBasis = itemsOf(echoRun()).basis;
    const echoGraph = graphOf(ECHOES, []);
    const me = new CalculationWork();
    assert.throws(() => calc(echoBasis, echoGraph, { reached: 6 }, me), ExecutionLimit);
    assert.deepEqual([me.lookups, me.discoveryReserved], [4, 4], "whole: f's four lookups, its four uses");
    const mi = new CalculationWork();
    assert.throws(() => calc(BASIS, GRAPH, { reached: 6 }, mi), ExecutionLimit);
    assert.deepEqual([mi.lookups, mi.discoveryReserved], [6, 6], "four for f and two for f's position; a reserves nothing");
    for (const [b, g] of [[echoBasis, echoGraph], [BASIS, GRAPH]] as const) {
      const m = new CalculationWork();
      assert.throws(() => calc(b, g, { reached: 5 }, m), ExecutionLimit);
      assert.deepEqual([m.lookups, m.discoveryReserved], [0, 0]);
    }
    // The last Ref's exact fit and one short: h is the fourth Ref (12 nodes).
    assert.ok(calc(BASIS, GRAPH, { reached: 12 }).ok);
    const m = new CalculationWork();
    assert.throws(() => calc(BASIS, GRAPH, { reached: 11 }, m), ExecutionLimit);
    assert.deepEqual([m.lookups, m.discoveryReserved], [20, 20], "after g's incoming batch, before h is reserved");
  });
});

// ---------------------------------------------------------------------------------------------
// The real 1,024-use crossings on execution (3.27 evidence 4), bounded inputs

/** A column that answers only listed questions; every other question has missing pins and a null answer. */
function bareColumn(name: string, h: Holdings, s: Store, log: Call[]): unknown {
  const keyed = keyedColumn(name, h, s, log, { on: false });
  // Unbound: the keyed routes refuse a receiver.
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

describe("the 1,024-use ceiling", () => {
  const empty = (): Store => ({ pins: new Map(), held: new Map(), answers: new Map() });
  test("512 seeds, one role, one column: 1,024 uses fit and reach the first request; 513 stop in preflight; 1,024 roles stop", () => {
    const run = (n: number, roles: string[], log: Call[]) => go({
      args: [["seeds", seedSet(refs(n))], ["roles", rolesHex(roles)]], table: (x) => [bareColumn("W", ONE, empty(), x)], assignments: [["u", [0]]],
      selection: ["citations"],
    }, {}, log);
    const log: Call[] = [];
    assert.equal(refusal(run(512, ["uses"], log)), 'incomplete [["instructions",0]]');
    assert.equal(kinds(log, "pins"), 512 * 2, "every seed: pointers then its whole Ref; no position from a failed answer");
    const none: Call[] = [];
    stops(() => run(513, ["uses"], none));
    assert.deepEqual(none, []);
    const roles = Array.from({ length: 1024 }, (_, i) => `r${String(i).padStart(4, "0")}`);
    const many: Call[] = [];
    stops(() => run(1, roles, many));
    assert.deepEqual(many, [], "(1 + 1,024) × 1 > 1,024 before reading the column");
  });

  test("one seed with 1,022 identical pointers: 1,024 uses and incomplete, positions in numeric order; 1,023 pointers stop before any incoming call", () => {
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
    const runBig = (n: number, log: Call[]) => {
      const b = big(n);
      return { b, r: () => go({ args: [["seeds", seedSet([b.ref])], ["roles", rolesHex(["uses"])]], table: (x) => [bareColumn("W", ONE, b.s, x)],
        assignments: [["u", [0]]], selection: ["citations"] }, {}, log) };
    };
    const log: Call[] = [];
    const x = runBig(1022, log);
    assert.equal(refusal(x.r()), 'incomplete [["instructions",0]]');
    const pins = log.filter((c) => c.kind === "pins").map((c) => c.arg);
    assert.equal(pins.length, 1024, "1 pointers + the whole Ref + 1,022 positions");
    assert.equal(pins[0], x.b.q);
    const occ = (i: number) => clean(qIn({ ...W, ref: { ...W.ref, s: x.b.ref } } as never, ONE, "uses", { t: "s" as never, at: BigInt(i) }));
    assert.equal(pins[1], clean(qIn({ ...W, ref: { ...W.ref, s: x.b.ref } } as never, ONE, "uses", { t: "s" as never, at: null })));
    assert.deepEqual([pins[2], pins[4], pins[12], pins[1023]], [occ(0), occ(2), occ(10), occ(1021)], "2 before 10: numeric order");
    const log2: Call[] = [];
    stops(runBig(1023, log2).r);
    assert.deepEqual(log2.map((c) => c.kind).filter((k) => k !== "lookup"), ["pins", "answer"], "after pointers, before any incoming call");
  });

  test("one fraction allowance across both batches: position 0 costs one, a 1,023 × 1,025 candidate beside the last miss; 1,024 × 1,024 stops", () => {
    const X = (w: number) => 1n << BigInt(8 * (w - 1));
    const only: Holdings = { ...ONE, holds: ["f"] };
    const goWide = (wn: number, wd: number) => {
      const s = storesOf({ hold: { L: only } }).L;
      const x = { t: "f" as const, at: 0n };
      const q = qIn(W, only, "uses", x);
      const wide = unhex(bodyHex({ pointers: [["x", tg.num(X(wn), X(wd) + 1n), null]] }));
      const miss = s.answers.get(q)!;
      s.answers.set(q, () => ({ ...(miss!() as object), candidates: [wide] }));
      const m = new ProgramWork();
      return { r: () => go({ table: (l) => [bareColumn("W", only, s, l)], assignments: [["u", [0]]] }, {}, [], m), m };
    };
    const fit = goWide(1023, 1025);
    fits(fit.r());
    assert.equal(1 + 1023 * 1025, FRACTION_BUDGET);
    assert.equal(fit.m.demands.work.fractions, FRACTION_BUDGET, "one allowance across the pointers and incoming batches");
    stops(goWide(1024, 1024).r);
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
  // Observe the row reads independently of DiscoverWork. Execution takes the position from
  // each admitted KeptRow. Calculation iterates the pointers Set. Both map incoming rows to
  // citing Refs. While inspecting, forbid reopening any of those responses.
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
    // The admitted rows are private plain records, pushed into an unfrozen array.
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
    // f, a, g, h. Only a contributes two positions, in descending authored order.
    assert.deepEqual(positions, [0, 1, 0, 0, 0]);
    assert.deepEqual(incoming, [1, 1, 1]);
    // Each nonempty pointers payload is read twice while admitting the evidence.
    assert.deepEqual(pointers, [0, 0, 0, 1, 0, 1, 0, 0, 0, 0]);
    incoming.length = pointers.length = 0;
    const input = inputsOf(BASIS, GRAPH);
    pointers.length = 0; // Exclude 4.11 decoding and checking, in table order.
    const c = calculateWith(input, new CalculationWork(), CALCULATION_LIMITS);
    assert.ok(c.ok);
    assert.deepEqual(pointers, [0, 0, 1, 0, 0], "one read per pointers row in visit order");
    assert.deepEqual(incoming, [1, 1, 1]);
    inspect = true;
    // Demand 25 is h's last miss. Demand 13 returns g. Demand 6 exposed the target.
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
