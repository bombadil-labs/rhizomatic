// Slice 3.42 (docs/alg2/3-42-slots.md): bind the four indexed slots of the handoff, carry each
// use through calls that map one store into two child slots, and inspect every slot, step and
// entry by position. Program bytes §10, programs §§2, 4–6, the handoff and coverage §§6 and 12
// (vectors/alg2/).
//
// Every program, argument, result, request and response below is assembled by the hand encoder
// and signer of ./hand.ts, ./policy-fixture.ts, ./calls-fixture.ts and ./slots-fixture.ts, or
// sliced from committed vector files by CBOR heads. The first block checks each published length
// and digest before any witness call. Expected sites, slots, entries, uses, misses and counts are
// derived by hand from the vectors, in the comments beside each check, and by the small question
// model below, which numbers questions by first use without any witness code.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { demandAt } from "../src/demands.ts";
import { encodeRequest } from "../src/request.ts";
import { ExecutionLimit, Unimplemented } from "../src/restricted.ts";
import { sequenceEntry, sequenceStep, sequenceSteps } from "../src/sequence.ts";
import { contributorsAt, inspectStrict, strictDemand, strictMisses, strictRange } from "../src/strict.ts";
import { decodeValue, encodeValue, setSize, type Value } from "../src/value.ts";
import type { Column } from "../src/acquire.ts";
import {
  checkProgram, graphProgram, programInstruction, programInterface, programCounts, ProgramWork, resolveProgram, runCall, runColumns,
  runEntries, runEntry, runInstance, runInstanceInstruction, runInstanceOperand, runInstances, runProgram, runProgramSlots, runResults,
  runSequence, runSlot, runSlots, runStepColumn, runStepInstance, runStepInstruction, runStepSlot,
  type Assignment, type ProgramGraph, type ProgramRun, type RunProgramResult, type ResolveProgramResult,
} from "../src/program.ts";
import { checkProgramWith, lowered, PROGRAM_LIMITS, runSlotsWith, runSymbolicSlots } from "../src/internal/program.ts";
import { DEFAULT_SEQUENCE_LIMITS, type SequenceLimits } from "../src/internal/sequence.ts";
import { LIMITS } from "../src/internal/totals.ts";
import { bodyHex, POINTER_T, rec, REF_KEY_T, tg } from "./hand.ts";
import { bodyResp, hr, qValue } from "./policy-fixture.ts";
import { catQ, INSPECT, INSPECT_IFACE, table, x, X_HEADERS, X_POINTERS, XB, type Cat } from "./calls-fixture.ts";
import { listed } from "./computed-fixture.ts";
import {
  A_AT, ar, arg, bodyAt, call, callCompare, callsFor, clean, column, columnsOf, COMPARE, COMPARE_IFACE, decl, E_AT, EMPTY_H, fileEvidence,
  fresh, H_T, HEADER_B, HEADERS_BN, HEADERS_N, hex, I_, I_T, iface, imp, M_AT, MB, mb, N, n, N_SPEC, ONE_SLOTS, opd, PARENT,
  PARENT_LABELS, PIN_COMPARE, port, program, Q8, Q10, Q18, Q19, Q_BN, Q_PARAM, R_AT, section, sha, src, store, tx, unhex,
  withdraw, X, type Call, type Coords, type Evidence, type Withdraw,
} from "./slots-fixture.ts";

// ---------------------------------------------------------------------------------------------
// Published values, by hand

const N_ONLY = clean(HEADERS_N);
const PUBLISHED: [string, string, number, string][] = [
  ["Compare", COMPARE, 407, "9e06a073938c6d268ab01690dcd418c229e8935f73f4a455eb9ac728c8c61ef3"],
  ["Parent", PARENT, 947, "05cd958ddd66319a07d0d4aa230ac744f2ea8c53bb2870b111c61c55061c59fd"],
  ["q and both ids", Q_BN, 111, "f52553f0750c0a820bb9fff197af2fe8baa82a3a0c343f46a2b5c51bad47b236"],
  ["each h and v, hence each root result", HEADERS_BN, 372, "cc4f2ac2a70f3be9d72283ba5d2eabb98314174b2e04e3758f6c3fc791067305"],
  ["the n-only header relation", N_ONLY, 251, "b072300fa4eecb79d6d370968f977d5af9d8f94c6a0362982fa9e0c17035fcb3"],
  ["questions 8, 10, 18, 19", Q8 + Q10 + Q18 + Q19, 356, "886c6b6a585d0f03d80ba8aa7a8675821fcac1f1f5519fef6b2a7b45ed2a1fc5"],
  ["their four observation Refs", [Q8, Q10, Q18, Q19].map((q) => sha(fileEvidence(q).o)).join(""), 128,
    "fd71018322987d66d175e81465b4400d575de45692a5ae589d84f4ab284bdb14"],
  ["their responses", clean(HEADER_B) + clean(bodyResp([hr(n, N_SPEC)])) + clean(EMPTY_H) + clean(EMPTY_H), 762,
    "67dcc9706774a85b520d5b20ca0295cb9e31d6e100926a02016272be86251d0c"],
];

describe("program bytes §10, by hand", () => {
  test("every published length and digest, before any witness call", () => {
    for (const [name, h, octets, digest] of PUBLISHED) assert.deepEqual([unhex(h).length, sha(h)], [octets, digest], name);
  });
  test("the parent's slot section is One's and Two's, in order lab, engineering, maps, changes", () => {
    assert.deepEqual(section("one.cbor", 4), section("two.cbor", 4));
    assert.deepEqual(ONE_SLOTS, ["lab", "engineering", "maps", "changes"].map((s) => clean(decl.slot(s))));
    assert.ok(PARENT.includes(ONE_SLOTS.join("")));
  });
  test("each question is 89 octets: six uses per call make 12 logical uses and 1,068 octets", () => {
    for (const q of [Q8, Q10, Q18, Q19]) assert.equal(unhex(q).length, 89);
    // Delivered: 356 of questions, 762 of responses, 4 × (receipt + observation + two proofs), b and n.
    const ev = [Q8, Q10, Q18, Q19].map(fileEvidence);
    const evidence = ev.reduce((t, e) => t + e.o.length + e.z.length + e.po.length + e.pz.length, 0);
    assert.equal(356 + 762 + evidence + MB.length + N.length, 4_817);
    assert.deepEqual([MB.length, N.length], [178, 117]);
  });
});

// ---------------------------------------------------------------------------------------------
// Helpers

const value = (h: string): Value => {
  const d = decodeValue(unhex(h));
  assert.ok(d.ok, "a hand value decodes");
  return d.value;
};
const enc = (v: Value) => hex(encodeValue(v).bytes);
type Outcome = RunProgramResult | ResolveProgramResult | { ok: true } | { ok: false; reason: string; site?: unknown };
const refusal = (r: Outcome) => (r.ok ? "ok" : `${r.reason}${"site" in r ? " " + JSON.stringify(r.site) : ""}`);
const path = (...steps: (readonly [string, number])[]) => JSON.stringify(steps);
const ins = (...ks: number[]) => path(...ks.map((k) => ["instructions", k] as const));
const at = (section: string, ...ks: number[]) => path(...ks.map((k) => [section, k] as const));
const ROOT = "[]";
const check = (h: string) => refusal(checkProgram(unhex(h)));
const graphOf = (root: string, items: readonly string[], meter = new ProgramWork()): ProgramGraph => {
  const r = resolveProgram(unhex(sha(root)), table([root, ...items]).lookup, meter);
  assert.ok(r.ok, `resolves: ${refusal(r)}`);
  return r.graph;
};
/** A value built on first use, so that no suite body runs witness code at collection. */
const lazy = <T>(f: () => T): (() => T) => {
  let v: T | undefined;
  return () => (v ??= f());
};
const ran = (r: RunProgramResult): ProgramRun => {
  assert.ok(r.ok, `run succeeds: ${refusal(r)}`);
  return r.run;
};
const out = (r: RunProgramResult) => runResults(ran(r)).map((v) => [v.label, enc(v.value)]);
const sitesOf = (run: ProgramRun) => Array.from({ length: sequenceSteps(runSequence(run)) }, (_, t) =>
  [...runInstance(run, runStepInstance(run, t)).path, runStepInstruction(run, t)].join("/"));
const entriesOf = (run: ProgramRun) => Array.from({ length: sequenceSteps(runSequence(run)) }, (_, t) => {
  const step = sequenceStep(runSequence(run), t);
  return Array.from({ length: step.names.length * setSize(step.keys) }, (_, d) => sequenceEntry(runSequence(run), t, d));
});
const missesOf = (run: ProgramRun) => Array.from({ length: sequenceSteps(runSequence(run)) }, (_, t) => {
  const read = runInstanceInstruction(run, runStepInstance(run, t), runStepInstruction(run, t));
  assert.ok(read.executed);
  return strictMisses(read.read!);
});
const answered = (log: Call[]) => log.filter((c) => c.kind === "answer").map((c) => c.arg);
const ARGS = (q = Q_BN): [string, Value][] => [["q", value(q)]];
const ALL = [...PARENT_LABELS];

/** The table R, E, M, A and the Withdraw bindings: lab R, engineering E, maps M, changes (M,A). */
const TABLE = (c: ReturnType<typeof columnsOf>): Column[] => [c.R, c.E, c.M, c.A];
const BIND: Assignment[] = [["lab", [0]], ["engineering", [1]], ["maps", [2]], ["changes", [2, 3]]];
const PARENT_GRAPH = (meter = new ProgramWork()) => graphOf(PARENT, [COMPARE], meter);

/** Route of each question: 8 and 10 at M, 18 and 19 at A. */
const ROUTE: Record<string, string> = { [Q8]: "M", [Q10]: "M", [Q18]: "A", [Q19]: "A" };

/**
 * The hand model of one run: the question sequence of each demanded read, numbered by first use.
 * out reads maps then changes on ids; back reads changes then maps. Each read visits its keys
 * b, n in Ref order and its slot's components in slot order.
 */
function model(labels: readonly string[], changes: readonly ("M" | "A")[] = ["M", "A"]) {
  const qOf = (c: string, r: string) => (c === "M" ? (r === mb ? Q8 : Q10) : r === mb ? Q18 : Q19);
  const read = (slot: readonly string[]) => [mb, n].flatMap((r) => slot.map((c) => qOf(c, r)));
  const steps: { site: string; qs: string[] }[] = [];
  if (labels.includes("viaMaps")) steps.push({ site: "0/0", qs: read(["M"]) }, { site: "0/2", qs: read(changes) });
  if (labels.includes("viaChanges") || labels.includes("allChanges")) steps.push({ site: "1/0", qs: read(changes) }, { site: "1/2", qs: read(["M"]) });
  const numbers = new Map<string, number>();
  const news: [string, string][][] = [];
  const entries = steps.map((s) => {
    const fresh: [string, string][] = [];
    const es = s.qs.map((q) => {
      if (!numbers.has(q)) {
        numbers.set(q, numbers.size);
        fresh.push([ROUTE[q]!, q]);
      }
      return numbers.get(q)!;
    });
    news.push(fresh);
    return es;
  });
  return { sites: steps.map((s) => s.site), entries, news, questions: [...numbers.keys()] };
}

const SELECTIONS: string[][] = [
  ["viaMaps"], ["viaChanges"], ["allChanges"], ["viaMaps", "viaChanges"], ["viaMaps", "allChanges"], ["viaChanges", "allChanges"], ALL,
];

// ---------------------------------------------------------------------------------------------
// Two directions

describe("program bytes §10: two directions over the four slots", () => {
  test("the parent checks with four slots and two calls; the mappings keep both names and both ordinals", () => {
    const g = PARENT_GRAPH();
    const plan = graphProgram(g, 0);
    assert.deepEqual(programInterface(plan).slots.map((s) => s.name), ["lab", "engineering", "maps", "changes"]);
    assert.equal(programCounts(plan).slots, 4);
    const outCall = programInstruction(plan, 0).call!;
    const backCall = programInstruction(plan, 1).call!;
    assert.deepEqual([outCall.sources, outCall.callers], [[["look", "maps"], ["check", "changes"]], [2, 3]]);
    assert.deepEqual([backCall.sources, backCall.callers], [[["look", "changes"], ["check", "maps"]], [3, 2]]);
    const child = graphProgram(g, 1);
    assert.deepEqual([programInstruction(child, 0).slot, programInstruction(child, 2).slot], [0, 1]);
    assert.equal(check(COMPARE), "ok");
    assert.equal(check(PARENT), "ok");
  });

  test("all labels: three equal results; sites, root slots, questions, entries and misses as in the table", () => {
    const w = withdraw();
    const log: Call[] = [];
    const run = ran(runProgramSlots(PARENT_GRAPH(), ARGS(), ALL, null, TABLE(columnsOf(w, log)), BIND));
    assert.deepEqual(runResults(run).map((r) => [r.label, r.output, enc(r.value)]),
      [["viaMaps", 0, clean(HEADERS_BN)], ["viaChanges", 1, clean(HEADERS_BN)], ["allChanges", 2, clean(HEADERS_BN)]]);
    // | 0/0 | maps | 8,10 | 0,1 | none | 0/2 | changes | 8,18,10,19 | 0,2,1,3 | 1,3 | and the same for back.
    assert.deepEqual(sitesOf(run), ["0/0", "0/2", "1/0", "1/2"]);
    assert.deepEqual(Array.from({ length: 4 }, (_, t) => runSlot(run, runStepInstance(run, t), runStepSlot(run, t)).rootName),
      ["maps", "changes", "changes", "maps"]);
    assert.deepEqual(entriesOf(run), [[0, 1], [0, 2, 1, 3], [0, 2, 1, 3], [0, 1]]);
    assert.deepEqual(missesOf(run), [[], [1, 3], [1, 3], []]);
    const seq = runSequence(run);
    const asked = (t: number) => Array.from({ length: 4 }, (_, d) => d).filter((d) => d < sequenceStep(seq, t).names.length * 2)
      .map((d) => hex(encodeRequest(demandAt(sequenceStep(seq, t).demands, d).request)));
    assert.deepEqual([0, 1, 2, 3].map(asked), [[Q8, Q10], [Q8, Q18, Q10, Q19], [Q8, Q18, Q10, Q19], [Q8, Q10]]);
    // Only the first two steps make entries: M then A, each pins, answers, then observation and receipt.
    assert.deepEqual(log, [...callsFor([["M", Q8], ["M", Q10]], w.evidence), ...callsFor([["A", Q18], ["A", Q19]], w.evidence)]);
  });

  test("all seven selections on one graph, in both label orders: results, callbacks, sites, slots, entries, uses, misses and contributors", () => {
    const g = PARENT_GRAPH();
    for (const labels of SELECTIONS) {
      for (const order of [labels, labels.slice().reverse()]) {
        const w = withdraw();
        const log: Call[] = [];
        const run = ran(runProgramSlots(g, ARGS(), order, null, TABLE(columnsOf(w, log)), BIND));
        const m = model(labels);
        // Results return in declaration order whatever the requested order.
        assert.deepEqual(runResults(run).map((r) => r.label), ALL.filter((l) => labels.includes(l)), order.join());
        for (const r of runResults(run)) assert.equal(enc(r.value), clean(HEADERS_BN));
        assert.deepEqual(sitesOf(run), m.sites, order.join());
        assert.deepEqual(entriesOf(run), m.entries, order.join());
        assert.deepEqual(log, m.news.flatMap((f) => callsFor(f, w.evidence)), order.join());
        assert.deepEqual(missesOf(run), m.sites.map((s) => (s === "0/2" || s === "1/0" ? [1, 3] : [])));
        // Back always selects seen and again, even for viaChanges or allChanges alone.
        if (m.sites.includes("1/0")) assert.deepEqual(runInstance(run, runStepInstance(run, m.sites.indexOf("1/0"))).requested, ["seen", "again"]);
        // Local slots: look (0) at instruction 0, check (1) at instruction 2; wide steps read changes.
        m.sites.forEach((site, t) => {
          const wide = site === "0/2" || site === "1/0";
          assert.equal(runStepSlot(run, t), site.endsWith("/0") ? 0 : 1);
          assert.deepEqual(runSlot(run, runStepInstance(run, t), runStepSlot(run, t)).components, wide ? [2, 3] : [2]);
          // Each result row: from M at its own key, local row 0; b and n are rows 0 and 1.
          const read = runInstanceInstruction(run, runStepInstance(run, t), runStepInstruction(run, t));
          assert.ok(read.executed);
          for (const row of [0, 1]) assert.deepEqual(contributorsAt(read.read!, row), [{ demand: wide ? 2 * row : row, row: 0 }]);
          for (const key of [0, 1]) assert.deepEqual(strictDemand(read.read!, key, 0), { demand: wide ? 2 * key : key, rows: 1 });
        });
        // Every use of each entry, in step and demand order, from the model.
        const uses = m.questions.map(() => [] as [number, number][]);
        m.entries.forEach((es, t) => es.forEach((e, d) => uses[e]!.push([t, d])));
        assert.deepEqual(Array.from({ length: runEntries(run) }, (_, e) => runEntry(run, e).uses), uses);
        assert.deepEqual(Array.from({ length: runEntries(run) }, (_, e) => runEntry(run, e).name), m.questions.map((q) => ROUTE[q]));
      }
    }
  });

  test("allChanges alone: sites 1/0 and 1/2, entries afresh 0,1,2,3 then 0,2; viaMaps alone keeps the first two rows", () => {
    const run = ran(runProgramSlots(PARENT_GRAPH(), ARGS(), ["allChanges"], null, TABLE(columnsOf(withdraw(), [])), BIND));
    assert.deepEqual([sitesOf(run), entriesOf(run)], [["1/0", "1/2"], [[0, 1, 2, 3], [0, 2]]]);
    const maps = ran(runProgramSlots(PARENT_GRAPH(), ARGS(), ["viaMaps"], null, TABLE(columnsOf(withdraw(), [])), BIND));
    assert.deepEqual([sitesOf(maps), entriesOf(maps), missesOf(maps)], [["0/0", "0/2"], [[0, 1], [0, 2, 1, 3]], [[], [1, 3]]]);
    // A skipped call has no instance and asks nothing.
    assert.deepEqual(runCall(maps, 0, 1), { executed: false });
    assert.equal(runInstances(maps), 2);
  });

  test("changes as (M,(A,M)) gives the same binding; reversing changes is independent of the table order", () => {
    const base = model(ALL);
    const same = ran(runProgramSlots(PARENT_GRAPH(), ARGS(), ALL, null, TABLE(columnsOf(withdraw(), [])),
      [["lab", [0]], ["engineering", [1]], ["maps", [2]], ["changes", [2, [3, 2]]]]));
    assert.deepEqual([sitesOf(same), entriesOf(same)], [base.sites, base.entries]);
    assert.deepEqual(runSlot(same, 0, 3).components, [2, 3]);
    // (A,M): the wide reads use entries 2,0,3,1; misses move to 0,2; n comes from demand 3.
    const reversed = model(ALL, ["A", "M"]);
    assert.deepEqual(reversed.entries, [[0, 1], [2, 0, 3, 1], [2, 0, 3, 1], [0, 1]]);
    const c = columnsOf(withdraw(), []);
    for (const [cols, changes] of [[[c.R, c.E, c.M, c.A], [3, 2]], [[c.R, c.E, c.A, c.M], [2, 3]]] as const) {
      const maps = cols.indexOf(c.M);
      const run = ran(runProgramSlots(PARENT_GRAPH(), ARGS(), ALL, null, [...cols],
        [["changes", [...changes]], ["maps", [maps]], ["engineering", [1]], ["lab", [0]]]));
      assert.deepEqual(entriesOf(run), reversed.entries);
      assert.deepEqual(missesOf(run), [[], [0, 2], [0, 2], []]);
      assert.deepEqual(runSlot(run, 1, 1).names, ["A", "M"]);
      for (const r of runResults(run)) assert.equal(enc(r.value), clean(HEADERS_BN));
      // n at changes' row 1 comes from demand 3: M at n.
      const read = runInstanceInstruction(run, 1, 2);
      assert.ok(read.executed);
      assert.deepEqual(contributorsAt(read.read!, 1), [{ demand: 3, row: 0 }]);
    }
  });
});

// ---------------------------------------------------------------------------------------------
// Inspection

describe("program bytes §10: same rows, different uses", () => {
  const fixture = lazy(() => {
    const log: Call[] = [];
    const run = ran(runProgramSlots(PARENT_GRAPH(), ARGS(), ALL, null, TABLE(columnsOf(withdraw(), log, false)), BIND));
    return { log, run };
  });

  test("every entered instance and local slot: its mapping, root slot and ordered components, unused slots included", () => {
    const { run } = fixture();
    assert.equal(runInstances(run), 3);
    assert.deepEqual(runColumns(run), ["R", "E", "M", "A"]);
    assert.equal(runSlots(run, 0), 4);
    assert.deepEqual([0, 1, 2, 3].map((j) => runSlot(run, 0, j)), [
      { name: "lab", mapping: null, root: 0, rootName: "lab", components: [0], names: ["R"] },
      { name: "engineering", mapping: null, root: 1, rootName: "engineering", components: [1], names: ["E"] },
      { name: "maps", mapping: null, root: 2, rootName: "maps", components: [2], names: ["M"] },
      { name: "changes", mapping: null, root: 3, rootName: "changes", components: [2, 3], names: ["M", "A"] },
    ]);
    // out (instance 1) maps look to maps and check to changes; back (instance 2) the reverse.
    assert.deepEqual([0, 1].map((j) => runSlot(run, 1, j)), [
      { name: "look", mapping: { parent: 0, call: 0, caller: 2, callerName: "maps" }, root: 2, rootName: "maps", components: [2], names: ["M"] },
      { name: "check", mapping: { parent: 0, call: 0, caller: 3, callerName: "changes" }, root: 3, rootName: "changes", components: [2, 3], names: ["M", "A"] },
    ]);
    assert.deepEqual([0, 1].map((j) => runSlot(run, 2, j)), [
      { name: "look", mapping: { parent: 0, call: 1, caller: 3, callerName: "changes" }, root: 3, rootName: "changes", components: [2, 3], names: ["M", "A"] },
      { name: "check", mapping: { parent: 0, call: 1, caller: 2, callerName: "maps" }, root: 2, rootName: "maps", components: [2], names: ["M"] },
    ]);
    assert.deepEqual(runInstance(run, 2).sources, [["look", "changes"], ["check", "maps"]]);
    assert.throws(() => runSlot(run, 0, 4), RangeError);
    assert.throws(() => runSlot(run, 3, 0), RangeError);
    assert.throws(() => runSlot(run, 1, -1), RangeError);
  });

  test("each read links to its local slot and step; each step to its instance, instruction, slot and global columns", () => {
    const { run } = fixture();
    // Steps 0..3 are 0/0, 0/2, 1/0, 1/2: instances 1,1,2,2, instructions 0,2,0,2, local slots 0,1,0,1.
    assert.deepEqual([0, 1, 2, 3].map((t) => [runStepInstance(run, t), runStepInstruction(run, t), runStepSlot(run, t)]),
      [[1, 0, 0], [1, 2, 1], [2, 0, 0], [2, 2, 1]]);
    for (let t = 0; t < 4; t += 1) {
      const r = runInstanceInstruction(run, runStepInstance(run, t), runStepInstruction(run, t));
      assert.ok(r.executed);
      assert.equal(r.step, t);
      assert.equal(programInstruction(runInstance(run, runStepInstance(run, t)).plan, runStepInstruction(run, t)).slot, runStepSlot(run, t));
    }
    // Local demand positions are distinct from global columns: at 0/2 demand 1 is local column 1, table column 3 (A).
    assert.deepEqual([0, 1, 2, 3].map((d) => runStepColumn(run, 1, d)), [2, 3, 2, 3]);
    assert.deepEqual([0, 1].map((d) => runStepColumn(run, 3, d)), [2, 2]);
    assert.throws(() => runStepColumn(run, 1, 4), RangeError);
    assert.throws(() => runStepSlot(run, 4), RangeError);
  });

  test("every use of each shared entry, its global column, and four questions answered once each", () => {
    const { run, log } = fixture();
    assert.equal(runEntries(run), 4);
    assert.deepEqual([0, 1, 2, 3].map((e) => runEntry(run, e)), [
      { column: 2, name: "M", uses: [[0, 0], [1, 0], [2, 0], [3, 0]] },
      { column: 2, name: "M", uses: [[0, 1], [1, 2], [2, 2], [3, 1]] },
      { column: 3, name: "A", uses: [[1, 1], [2, 1]] },
      { column: 3, name: "A", uses: [[1, 3], [2, 3]] },
    ]);
    // Twelve uses, eight of them reuses, all to one DemandEntry per entry.
    const seq = runSequence(run);
    for (let e = 0; e < 4; e += 1) {
      const [first, ...rest] = runEntry(run, e).uses.map(([t, d]) => demandAt(sequenceStep(seq, t).demands, d));
      for (const r of rest) assert.equal(r, first);
    }
    assert.deepEqual(answered(log), [Q8, Q10, Q18, Q19]);
    assert.throws(() => runEntry(run, 4), RangeError);
  });

  test("follow n at row 1: demand 1 in maps and demand 2 in changes, local row 0 of entry 1; A's miss at demand 3", () => {
    const { run } = fixture();
    const at00 = runInstanceInstruction(run, 1, 0);
    const at02 = runInstanceInstruction(run, 1, 2);
    const at10 = runInstanceInstruction(run, 2, 0);
    assert.ok(at00.executed && at02.executed && at10.executed);
    assert.deepEqual(contributorsAt(at00.read!, 1), [{ demand: 1, row: 0 }]);
    assert.deepEqual(contributorsAt(at02.read!, 1), [{ demand: 2, row: 0 }]);
    assert.deepEqual(contributorsAt(at10.read!, 1), [{ demand: 2, row: 0 }]);
    assert.deepEqual([sequenceEntry(runSequence(run), 0, 1), sequenceEntry(runSequence(run), 1, 2)], [1, 1]);
    // The reverse direction: key 1 (n) at component 1 (A) is demand 3, a completed miss with no rows;
    // at component 0 (M) demand 2 with one row, which is result row 1.
    assert.deepEqual(strictDemand(at02.read!, 1, 1), { demand: 3, rows: 0 });
    assert.deepEqual(strictDemand(at02.read!, 1, 0), { demand: 2, rows: 1 });
    assert.deepEqual(strictRange(at02.read!, 1), { start: 1, end: 2 });
    assert.equal(hex(encodeRequest(demandAt(inspectStrict(at02.read!).demands, 3).request)), Q19);
    assert.deepEqual(inspectStrict(at02.read!).names, ["M", "A"]);
  });

  test("n's two key producers: at 0/2 and 1/2 ids row 1 from h row 1; at 1/0 directly from q", () => {
    const { run } = fixture();
    // 1/2's keys are back's ids, projected from 1/0's rows.
    const backIds = runInstanceInstruction(run, 2, 1);
    assert.ok(backIds.executed);
    assert.deepEqual(backIds.operation!.links(), { kind: "project", contributors: [[0], [1]] });
    assert.equal(enc(runInstanceOperand(run, 2, 1, 0)), clean(HEADERS_BN));
    assert.equal(enc(runInstanceOperand(run, 2, 2, 0)), clean(Q_BN));
    // 0/2's keys are ids' rows; ids is a projection with one contributor per row.
    const ids = runInstanceInstruction(run, 1, 1);
    assert.ok(ids.executed);
    assert.equal(enc(runInstanceOperand(run, 1, 2, 0)), enc(ids.value));
    assert.deepEqual(programInstruction(runInstance(run, 1).plan, 2).operands, [{ kind: "instruction", instruction: 1, label: "rows" }]);
    assert.deepEqual(ids.operation!.links(), { kind: "project", contributors: [[0], [1]] });
    assert.equal(enc(runInstanceOperand(run, 1, 1, 0)), clean(HEADERS_BN));
    // 1/0's keys are the parameter q, bound from the root's argument q.
    assert.deepEqual(programInstruction(runInstance(run, 2).plan, 0).operands, [{ kind: "parameter", parameter: 0 }]);
    assert.equal(enc(runInstanceOperand(run, 2, 0, 0)), clean(Q_BN));
    assert.deepEqual(runInstance(run, 2).arguments.map(enc), [clean(Q_BN)]);
  });

  test("inspection with every route armed: no search, callback or recomputation; fresh copies", () => {
    const armedLog: Call[] = [];
    const w2 = withdraw();
    const cols = columnsOf(w2, armedLog);
    const r = ran(runProgramSlots(PARENT_GRAPH(), ARGS(), ALL, null, TABLE(cols), BIND));
    const before = armedLog.length;
    // Arm the same routes: replace every store function with a throwing one.
    for (const s of [w2.M, w2.A, w2.R, w2.E]) for (const m of [s.pins, s.held, s.answers]) for (const k of m.keys()) m.set(k, () => assert.fail("a route was called"));
    for (let i = 0; i < runInstances(r); i += 1) for (let j = 0; j < runSlots(r, i); j += 1) runSlot(r, i, j);
    for (let e = 0; e < runEntries(r); e += 1) runEntry(r, e);
    for (let t = 0; t < 4; t += 1) runStepColumn(r, t, 0);
    assert.equal(armedLog.length, before);
    const slot = runSlot(r, 0, 3);
    slot.components.push(9);
    slot.names[0] = "Z";
    runEntry(r, 0).uses[0]![0] = 7;
    runColumns(r)[0] = "Z";
    assert.deepEqual(runSlot(r, 0, 3), { name: "changes", mapping: null, root: 3, rootName: "changes", components: [2, 3], names: ["M", "A"] });
    assert.deepEqual(runEntry(r, 0).uses[0], [0, 0]);
    assert.deepEqual(runColumns(r), ["R", "E", "M", "A"]);
  });
});

// ---------------------------------------------------------------------------------------------
// Variations

describe("program bytes §10: variations", () => {
  test("withhold A at b: incomplete at 0/2, or at 1/0 with allChanges alone; withhold M at n: 0/0 or 1/0; nothing later asked", () => {
    for (const [withhold, labels, site, lastAnswer] of [
      [Q18, ALL, ins(0, 2), Q19], [Q18, ["allChanges"], ins(1, 0), Q19],
      [Q10, ALL, ins(0, 0), Q10], [Q10, ["allChanges"], ins(1, 0), Q19],
    ] as const) {
      const w = withdraw({ withhold });
      const log: Call[] = [];
      assert.equal(refusal(runProgramSlots(PARENT_GRAPH(), ARGS(), [...labels], null, TABLE(columnsOf(w, log)), BIND)), `incomplete ${site}`);
      // The failing step completes its own requests, and no later question is asked.
      assert.equal(answered(log).at(-1), lastAnswer);
      assert.equal(new Set(answered(log)).size, answered(log).length);
    }
  });

  /** Fresh split holdings: M only n, A only b, each at a fresh revision with complete signed answers. */
  const split = (o: { withholdAb?: boolean } = {}) => {
    const M3: Coords = { ...M_AT, revision: "03" };
    const A3: Coords = { ...A_AT, revision: "03" };
    const M = store();
    const A = store();
    const evidence = new Map<string, Evidence>();
    evidence.set(bodyAt(M3, mb), fresh(M, bodyAt(M3, mb), EMPTY_H, { delivered: EMPTY_H, candidates: [] }));
    evidence.set(bodyAt(M3, n), fresh(M, bodyAt(M3, n), HEADERS_N, { delivered: HEADERS_N, candidates: [N] }));
    evidence.set(bodyAt(A3, mb), fresh(A, bodyAt(A3, mb), HEADER_B, { delivered: o.withholdAb === true ? null : HEADER_B, candidates: [MB] }));
    evidence.set(bodyAt(A3, n), fresh(A, bodyAt(A3, n), EMPTY_H, { delivered: EMPTY_H, candidates: [] }));
    const log: Call[] = [];
    const cols = [column("R", R_AT, store(), log), column("E", E_AT, store(), log), column("M", M3, M, log), column("A", A3, A, log)];
    return { cols, log, M3, A3 };
  };

  test("split holdings: out asks changes only about n; back first asks A at b; viaMaps and viaChanges hold n, allChanges b and n", () => {
    const s = split();
    const run = ran(runProgramSlots(PARENT_GRAPH(), ARGS(), ALL, null, s.cols, BIND));
    assert.deepEqual(out({ ok: true, run }), [["viaMaps", N_ONLY], ["viaChanges", N_ONLY], ["allChanges", clean(HEADERS_BN)]]);
    // 0/0 asks M at b and n; 0/2 asks M and A at n; 1/0 then asks A at b for the first time.
    assert.deepEqual(answered(s.log), [bodyAt(s.M3, mb), bodyAt(s.M3, n), bodyAt(s.A3, n), bodyAt(s.A3, mb)]);
    assert.deepEqual(sitesOf(run), ["0/0", "0/2", "1/0", "1/2"]);
    assert.deepEqual(entriesOf(run), [[0, 1], [1, 2], [0, 3, 1, 2], [0, 1]]);
    // At 1/0, b's one row comes from A (demand 1), n's from M (demand 2).
    const at10 = runInstanceInstruction(run, 2, 0);
    assert.ok(at10.executed);
    assert.deepEqual([contributorsAt(at10.read!, 0), contributorsAt(at10.read!, 1)], [[{ demand: 1, row: 0 }], [{ demand: 2, row: 0 }]]);
  });

  test("split holdings without A's answer at b: refuse at 1/0 for all labels; viaMaps alone succeeds", () => {
    for (const labels of [ALL, ["viaChanges"], ["allChanges"], ["viaMaps", "allChanges"]]) {
      const s = split({ withholdAb: true });
      assert.equal(refusal(runProgramSlots(PARENT_GRAPH(), ARGS(), labels, null, s.cols, BIND)), `incomplete ${ins(1, 0)}`, labels.join());
      // The failing step 1/0 completes its own requests, A at b among them; 1/2 asks nothing new.
      const asked = answered(s.log);
      assert.ok(asked.includes(bodyAt(s.A3, mb)));
      assert.equal(new Set(asked).size, asked.length);
      assert.equal(asked.length, 4);
    }
    const s = split({ withholdAb: true });
    assert.deepEqual(out(runProgramSlots(PARENT_GRAPH(), ARGS(), ["viaMaps"], null, s.cols, BIND)), [["viaMaps", N_ONLY]]);
    assert.ok(!answered(s.log).includes(bodyAt(s.A3, mb)));
  });

  test("two copies: A holds both bodies at a fresh revision; each changes row has two contributors, maps rows one, same bytes", () => {
    const w = withdraw();
    const A5: Coords = { ...A_AT, revision: "05" };
    const A = store();
    fresh(A, bodyAt(A5, mb), HEADER_B, { delivered: HEADER_B, candidates: [MB] });
    fresh(A, bodyAt(A5, n), bodyResp([hr(n, N_SPEC)]), { delivered: bodyResp([hr(n, N_SPEC)]), candidates: [N] });
    const c = columnsOf(w, []);
    const run = ran(runProgramSlots(PARENT_GRAPH(), ARGS(), ALL, null, [c.R, c.E, c.M, column("A", A5, A, [])], BIND));
    for (const r of runResults(run)) assert.equal(enc(r.value), clean(HEADERS_BN));
    for (const [inst, k, two] of [[1, 0, false], [1, 2, true], [2, 0, true], [2, 2, false]] as const) {
      const read = runInstanceInstruction(run, inst, k);
      assert.ok(read.executed);
      for (const row of [0, 1]) {
        assert.deepEqual(contributorsAt(read.read!, row), two ? [{ demand: 2 * row, row: 0 }, { demand: 2 * row + 1, row: 0 }] : [{ demand: row, row: 0 }]);
      }
      assert.deepEqual(strictMisses(read.read!), []);
    }
  });

  test("omit engineering: invalid-binding at slots[1] before any request; also omit q: parameters[0]; add an unknown slot: root", () => {
    const log: Call[] = [];
    const cols = TABLE(columnsOf(withdraw(), log, true));
    const noEng = BIND.filter(([s]) => s !== "engineering");
    assert.equal(refusal(runProgramSlots(PARENT_GRAPH(), ARGS(), ALL, null, cols, noEng)), `invalid-binding ${at("slots", 1)}`);
    assert.equal(refusal(runProgramSlots(PARENT_GRAPH(), [], ALL, null, cols, noEng)), `invalid-binding ${at("parameters", 0)}`);
    assert.equal(refusal(runProgramSlots(PARENT_GRAPH(), [], ALL, null, cols, [...noEng, ["archive", [3]]])), `invalid-binding ${ROOT}`);
    assert.deepEqual(log, []);
  });
});

// ---------------------------------------------------------------------------------------------
// The totals of the original all-label run

describe("program bytes §10: the work of the all-label run (docs/alg2/3-42-slots.md, evidence 2)", () => {
  test("every total, by hand", () => {
    const m = new ProgramWork();
    const g = PARENT_GRAPH(m);
    ran(runProgramSlots(g, ARGS(), ALL, null, TABLE(columnsOf(withdraw(), [])), BIND, m));
    const d = m.demands;
    const sq = d.sequence;
    // Checked programs / declared instances / entered instances: 2 / 3 / 3.
    assert.deepEqual([m.bodiesChecked, m.declaredInstances, m.executedInstances], [2, 3, 3]);
    // Checked: Compare's one projection, field and row. Executed: two occurrences on four rows.
    assert.deepEqual([m.expressions.checked, m.expressions.executed], [2, 8]);
    // Two calls and three instructions per child; per call 2 (q) + 2 (h keys) + 2 (projection) + 2 (v keys).
    assert.deepEqual([m.executed, m.operandRows], [8, 16]);
    // Widths 1 + 2 + 2 + 1.
    assert.deepEqual([m.steps, m.widths, m.assemblies], [4, 6, 4]);
    assert.deepEqual([sq.uses, sq.useOctets], [12, 1_068]);
    assert.deepEqual([sq.entries, sq.hits], [4, 8]);
    // Only 0/0 and 0/2 add strict answers: 2 then 4 entries.
    assert.deepEqual([sq.rowChecks, sq.rowCheckEntries], [2, 6]);
    assert.deepEqual([d.lookups, d.verifications], [8, 8]);
    assert.deepEqual([d.candidates, d.octets], [18, 4_817]);
    // Union and mapping work: seven raw members on four assignments, five kept, four mapping links.
    assert.deepEqual([m.assignments, m.members, m.flattened, m.mappings], [4, 5, 5, 4]);
    // The entry index: four columns and twelve uses.
    assert.equal(m.entryLinks, 16);
  });
});

// ---------------------------------------------------------------------------------------------
// Programs §6: a shared program, two slots at equal coordinates

describe("programs §6: inspect with two slots", () => {
  const KX = () => value(qValue([x]));
  const L: Cat = { source: "4c", revision: "01" };
  const parent = clean(program({
    params: [decl.param("keys", "relation", I_T)], slots: [decl.slot("first"), decl.slot("second")],
    imports: [imp("inspect", sha(INSPECT), INSPECT_IFACE)],
    instructions: [
      decl.ins("c0", call("inspect", [arg("keys", "relation", opd("keys"))], [src("catalog", "first")], ["present"])),
      decl.ins("c1", call("inspect", [arg("keys", "relation", opd("keys"))], [src("catalog", "second")], ["marked"])),
    ],
    outputs: [decl.out("p", I_T, opd("c0", "present")), decl.out("m", I_T, opd("c1", "marked"))],
  }));
  const graph = lazy(() => graphOf(parent, [INSPECT]));
  /** Lab holds x completely; Mirror has Lab's coordinates (or a narrower boundary) and a covered empty body(x). */
  const columns = (log: Call[], boundary = "01") => {
    const lab = store();
    listed(lab, catQ(L, "body", x), X_HEADERS, X_HEADERS, [XB]);
    const mirror = store();
    const mirrorQ = boundary === "01" ? catQ(L, "body", x) : narrowQ(boundary);
    listed(mirror, mirrorQ, EMPTY_H, EMPTY_H, []);
    return [column("Lab", { ...L, boundary: "01" }, lab, log), column("Mirror", { ...L, boundary }, mirror, log)];
  };
  const narrowQ = (boundary: string) => clean(bodyAtCat(L, boundary));
  const bodyAtCat = (c: Cat, boundary: string) => bodyAt({ source: c.source, revision: c.revision, boundary }, x);
  const BINDING: Assignment[] = [["first", [0]], ["second", [1]]];

  test("isolated, the second call returns empty and its pointers step asks nothing; both routes are distinct", () => {
    const log: Call[] = [];
    const run = ran(runProgramSlots(graph(), [["keys", KX()]], ["m"], null, columns(log), BINDING));
    assert.deepEqual(runResults(run).map((r) => enc(r.value)), [clean(qValue([]))]);
    // Only Mirror's routes: one body question at Lab's coordinates, answered by Mirror.
    assert.deepEqual(log.filter((c) => c.kind === "answer").map((c) => [c.route, c.arg]), [["Mirror", catQ(L, "body", x)]]);
    // The pointers step exists with no keys and no questions: an empty step on a completed miss.
    assert.deepEqual(sitesOf(run), ["1/0", "1/2"]);
    assert.deepEqual(entriesOf(run), [[0], []]);
    assert.deepEqual(missesOf(run), [[0], []]);
    assert.deepEqual(runSlot(run, runStepInstance(run, 1), runStepSlot(run, 1)).names, ["Mirror"]);
  });

  test("after the first call the second contradicts it: incomplete at 1/0, in either requested order", () => {
    for (const labels of [["p", "m"], ["m", "p"]]) {
      const log: Call[] = [];
      assert.equal(refusal(runProgramSlots(graph(), [["keys", KX()]], labels, null, columns(log), BINDING)), `incomplete ${ins(1, 0)}`);
      // Both routes answer the equal question: two names supply two entries, never one.
      assert.deepEqual(log.filter((c) => c.kind === "answer").map((c) => c.route), ["Lab", "Mirror"]);
    }
  });

  test("a genuinely narrower boundary excluding x, with its own coverage: both calls succeed with {(x)} and ∅", () => {
    const log: Call[] = [];
    const run = ran(runProgramSlots(graph(), [["keys", KX()]], ["p", "m"], null, columns(log, "02"), BINDING));
    assert.deepEqual(runResults(run).map((r) => [r.label, enc(r.value)]), [["p", clean(qValue([x]))], ["m", clean(qValue([]))]]);
    assert.deepEqual(answered(log), [catQ(L, "body", x), narrowQ("02")]);
  });

  test("no reuse across invocations: a second run asks again; a cached isolated answer cannot hide the contradiction", () => {
    const log: Call[] = [];
    const cols = columns(log);
    ran(runProgramSlots(graph(), [["keys", KX()]], ["m"], null, cols, BINDING));
    ran(runProgramSlots(graph(), [["keys", KX()]], ["m"], null, cols, BINDING));
    assert.equal(answered(log).length, 2);
    assert.equal(refusal(runProgramSlots(graph(), [["keys", KX()]], ["p", "m"], null, cols, BINDING)), `incomplete ${ins(1, 0)}`);
  });
});

// ---------------------------------------------------------------------------------------------
// Sharing, swapping and repeating slots through calls

/** A child with two slots that reads both on its one argument. */
describe("slots through calls", () => {
  test("one caller slot supplies both child slots: the second read reuses every entry", () => {
    const shared = clean(program({
      params: [Q_PARAM], slots: ONE_SLOTS, imports: [imp("compare", PIN_COMPARE, COMPARE_IFACE)],
      instructions: [decl.ins("same", callCompare("maps", "maps", ["seen", "again"]))],
      outputs: [decl.out("seen", H_T, opd("same", "seen")), decl.out("again", H_T, opd("same", "again"))],
    }));
    assert.equal(check(shared), "ok");
    const log: Call[] = [];
    const w = withdraw();
    const run = ran(runProgramSlots(graphOf(shared, [COMPARE]), ARGS(), ["seen", "again"], null, TABLE(columnsOf(w, log)), BIND));
    assert.deepEqual(entriesOf(run), [[0, 1], [0, 1]]);
    assert.deepEqual(log, callsFor([["M", Q8], ["M", Q10]], w.evidence));
    assert.deepEqual([runSlot(run, 1, 0).mapping, runSlot(run, 1, 1).mapping],
      [{ parent: 0, call: 0, caller: 2, callerName: "maps" }, { parent: 0, call: 0, caller: 2, callerName: "maps" }]);
  });

  // Middle declares nonlexical slots zeta then alpha, reads zeta itself, and calls Compare with
  // look ← alpha and check ← zeta. The root calls Middle with zeta ← changes and alpha ← maps.
  const MIDDLE = clean(program({
    params: [Q_PARAM], slots: [decl.slot("zeta"), decl.slot("alpha")], imports: [imp("compare", PIN_COMPARE, COMPARE_IFACE)],
    instructions: [
      decl.ins("own", I_.read("zeta", "body", opd("q"))),
      decl.ins("inner", call("compare", [arg("q", "relation", opd("q"))], [src("look", "alpha"), src("check", "zeta")], ["seen", "again"])),
    ],
    outputs: [decl.out("own", H_T, opd("own", "rows")), decl.out("seen", H_T, opd("inner", "seen")), decl.out("again", H_T, opd("inner", "again"))],
  }));
  const MIDDLE_IFACE = iface([Q_PARAM], [decl.slot("zeta"), decl.slot("alpha")], [port("own", H_T), port("seen", H_T), port("again", H_T)]);
  const TOP = clean(program({
    params: [Q_PARAM], slots: ONE_SLOTS, imports: [imp("middle", sha(MIDDLE), MIDDLE_IFACE)],
    instructions: [
      decl.ins("first", I_.read("maps", "body", opd("q"))),
      decl.ins("mid", call("middle", [arg("q", "relation", opd("q"))], [src("zeta", "changes"), src("alpha", "maps")], ["own", "seen", "again"])),
    ],
    outputs: [decl.out("first", H_T, opd("first", "rows")), decl.out("own", H_T, opd("mid", "own")),
      decl.out("seen", H_T, opd("mid", "seen")), decl.out("again", H_T, opd("mid", "again"))],
  }));

  test("two swaps through two levels with nonlexical names, a read in the middle and a repeated direct parent read", () => {
    const g = graphOf(TOP, [MIDDLE, COMPARE]);
    const w = withdraw();
    const log: Call[] = [];
    const run = ran(runProgramSlots(g, ARGS(), ["first", "own", "seen", "again"], null, TABLE(columnsOf(w, log)), BIND));
    // Sites: 0 (maps), 1/0 (zeta = changes), 1/1/0 (look = alpha = maps), 1/1/2 (check = zeta = changes).
    assert.deepEqual(sitesOf(run), ["0", "1/0", "1/1/0", "1/1/2"]);
    assert.deepEqual(Array.from({ length: 4 }, (_, t) => runSlot(run, runStepInstance(run, t), runStepSlot(run, t)).components), [[2], [2, 3], [2], [2, 3]]);
    // The repeated direct parent read in the child reuses the root's entries; changes adds A.
    assert.deepEqual(entriesOf(run), [[0, 1], [0, 2, 1, 3], [0, 1], [0, 2, 1, 3]]);
    assert.deepEqual(log, [...callsFor([["M", Q8], ["M", Q10]], w.evidence), ...callsFor([["A", Q18], ["A", Q19]], w.evidence)]);
    const inner = runSlot(run, 2, 0);
    assert.deepEqual(inner, { name: "look", mapping: { parent: 1, call: 1, caller: 1, callerName: "alpha" }, root: 2, rootName: "maps", components: [2], names: ["M"] });
    assert.deepEqual(runSlot(run, 1, 0).mapping, { parent: 0, call: 1, caller: 3, callerName: "changes" });
    assert.deepEqual(runSlot(run, 2, 1).mapping, { parent: 1, call: 1, caller: 0, callerName: "zeta" });
    assert.equal(runSlot(run, 2, 1).rootName, "changes");
  });

  test("a no-read child keeps its slots and makes no request; a call with no requests still links its mapping", () => {
    const NOREAD = clean(program({ params: [Q_PARAM], slots: [decl.slot("x"), decl.slot("y")], outputs: [decl.out("kept", I_T, opd("q"))] }));
    const NOREAD_IFACE = iface([Q_PARAM], [decl.slot("x"), decl.slot("y")], [port("kept", I_T)]);
    const root = clean(program({
      params: [Q_PARAM], slots: ONE_SLOTS, imports: [imp("none", sha(NOREAD), NOREAD_IFACE)],
      instructions: [decl.ins("c", call("none", [arg("q", "relation", opd("q"))], [src("x", "lab"), src("y", "changes")], ["kept"]))],
      outputs: [decl.out("kept", I_T, opd("c", "kept"))],
    }));
    const log: Call[] = [];
    const run = ran(runProgramSlots(graphOf(root, [NOREAD]), ARGS(), ["kept"], null, TABLE(columnsOf(withdraw(), log, true)), BIND));
    assert.deepEqual(log, []);
    assert.equal(sequenceSteps(runSequence(run)), 0);
    assert.deepEqual([runSlot(run, 1, 0), runSlot(run, 1, 1)].map((s) => [s.mapping!.callerName, s.names]), [["lab", ["R"]], ["changes", ["M", "A"]]]);
  });

  test("an inventory qualification that changes across slots refuses at the later read, in either order", () => {
    const TWO = clean(program({
      params: [decl.param("p1", "relation", I_T), decl.param("p2", "relation", I_T)], slots: [decl.slot("s"), decl.slot("t")],
      instructions: [decl.ins("h1", I_.read("s", "body", opd("p1"))), decl.ins("h2", I_.read("t", "body", opd("p2")))],
      outputs: [decl.out("o1", H_T, opd("h1", "rows")), decl.out("o2", H_T, opd("h2", "rows"))],
    }));
    const M4: Coords = { ...M_AT, revision: "04" };
    const run = (q1: string, q2: string) => {
      const M = store();
      listed(M, bodyAt(M4, mb), HEADER_B, HEADER_B, [MB], q1);
      listed(M, bodyAt(M4, n), HEADERS_N, HEADERS_N, [N], q2);
      const A = store();
      listed(A, bodyAt(A_AT, n), EMPTY_H, EMPTY_H, []);
      const cols = [column("M", M4, M, []), column("A", A_AT, A, [])];
      return runProgramSlots(checkedPlan(TWO), [["p1", value(qValue([mb]))], ["p2", value(qValue([n]))]], ["o1", "o2"], null, cols,
        [["s", [0]], ["t", [1, 0]]]);
    };
    assert.equal(refusal(run("01", "02")), `incomplete ${ins(1)}`);
    assert.equal(refusal(run("02", "01")), `incomplete ${ins(1)}`);
    assert.deepEqual(out(run("02", "02")).map(([l]) => l), ["o1", "o2"]);
  });
});

const checkedPlan = (h: string) => {
  const r = checkProgram(unhex(h));
  assert.ok(r.ok, refusal(r));
  return r.plan;
};

// ---------------------------------------------------------------------------------------------
// The 3.41 conflict across slots

describe("one comparison across slots", () => {
  const V_ = X.field(X.row, "value");
  const P_T = ar("0d", rec(["key", REF_KEY_T], ["value", POINTER_T]));
  const PTR_CHILD = clean(program({
    params: [decl.param("keys", "relation", I_T)], slots: [decl.slot("catalog")],
    instructions: [decl.ins("p", I_.read("catalog", "pointers", opd("keys")))],
    outputs: [decl.out("result", P_T, opd("p", "rows"))],
  }));
  const PTR_IFACE = iface([decl.param("keys", "relation", I_T)], [decl.slot("catalog")], [port("result", P_T)]);
  // The body is read in slot s; the child reads pointers through slot t, mapped to its catalog.
  const sym = clean(program({
    params: [decl.param("keys", "relation", I_T)], slots: [decl.slot("s"), decl.slot("t")],
    imports: [imp("ptr", sha(PTR_CHILD), PTR_IFACE)],
    instructions: [
      decl.ins("body", I_.read("s", "body", opd("keys"))),
      decl.ins("seen", I_.project(opd("body", "rows"), X.record(["ref", X.field(V_, "ref")]))),
      decl.ins("c", call("ptr", [arg("keys", "relation", opd("seen", "rows"))], [src("catalog", "t")], ["result"])),
    ],
    outputs: [decl.out("out", P_T, opd("c", "result"))],
  }));
  test("an identity conflict across slots on a failed answer inside a call: 2/0, both column orders; real addresses give incomplete", () => {
    const B = unhex(bodyHex({ pointers: [["other", tg.bool(true), null]] }));
    const L: Cat = { source: "4c", revision: "01" };
    const MIRROR: Cat = { source: "4d", revision: "09" };
    const cols = (log: Call[]) => {
      const sl = store();
      const sm = store();
      listed(sl, catQ(L, "body", x), X_HEADERS, X_HEADERS, [XB]);
      listed(sm, catQ(MIRROR, "body", x), X_HEADERS, X_HEADERS, [XB]);
      listed(sl, catQ(L, "pointers", x), X_POINTERS, null, [B]);
      listed(sm, catQ(MIRROR, "pointers", x), X_POINTERS, X_POINTERS, [XB]);
      return [column("L", { ...L, boundary: "01" }, sl, log), column("Mirror", { ...MIRROR, boundary: "01" }, sm, log)];
    };
    const identify = (ref: Uint8Array) => (hex(ref) === sha(B) ? unhex(x) : ref);
    const g = graphOf(sym, [PTR_CHILD]);
    const KX = () => value(qValue([x]));
    // s and t name the same two components; each order of the union and of the table.
    for (const [s, t] of [[[0, 1], [0, 1]], [[1, 0], [1, 0]], [[0, 1], [1, 0]]] as const) {
      for (const flip of [false, true]) {
        const log: Call[] = [];
        const c = cols(log);
        const tbl = flip ? [c[1]!, c[0]!] : c;
        const remap = (u: readonly number[]) => (flip ? u.map((i) => 1 - i) : [...u]);
        const bind: Assignment[] = [["s", remap(s)], ["t", remap(t)]];
        assert.equal(refusal(runSymbolicSlots(g, [["keys", KX()]], ["out"], null, tbl, bind, identify)), `identity-conflict ${ins(2, 0)}`);
        // Every answer of the failing step was asked, and nothing is retried or asked later.
        assert.equal(answered(log).length, 4);
        assert.equal(new Set(log.map((x) => JSON.stringify(x))).size, log.length);
        const real = cols([]);
        assert.equal(refusal(runProgramSlots(g, [["keys", KX()]], ["out"], null, flip ? [real[1]!, real[0]!] : real, bind)), `incomplete ${ins(2, 0)}`);
      }
    }
    // Only Mirror in t: no conflict.
    assert.deepEqual(runSymbolicSlots(g, [["keys", KX()]], ["out"], null, cols([]), [["s", [1]], ["t", [1]]], identify), { ok: true });
  });
});

// ---------------------------------------------------------------------------------------------
// Static faults of slots, reads and mappings

describe("static slot faults", () => {
  const compareWith = (o: { slots?: string[]; ins?: string[] } = {}) => clean(program({
    params: [Q_PARAM], slots: o.slots ?? [decl.slot("look"), decl.slot("check")],
    instructions: o.ins ?? [
      decl.ins("h", I_.read("look", "body", opd("q"))),
      decl.ins("ids", I_.project(opd("h", "rows"), X.field(X.row, "key"))),
      decl.ins("v", I_.read("check", "body", opd("ids", "rows"))),
    ],
    outputs: [decl.out("seen", H_T, opd("h", "rows"))],
  }));
  test("an unknown read slot or all on an indexed slot: invalid-program at the read; a later slot collision at that slot", () => {
    assert.equal(check(compareWith({ ins: [decl.ins("h", I_.read("other", "body", opd("q")))] })), `invalid-program ${at("instructions", 0)}`);
    assert.equal(check(compareWith({ ins: [decl.ins("h", I_.read("check", "all", opd("q")))] })), `invalid-program ${at("instructions", 0)}`);
    assert.equal(check(compareWith({ slots: [decl.slot("look"), decl.slot("check"), decl.slot("q")] })), `invalid-program ${at("slots", 2)}`);
    assert.equal(check(compareWith({ slots: [decl.slot("look"), decl.slot("look")] })), `invalid-program ${at("slots", 1)}`);
    // An instruction repeating the second slot's name faults at the instruction.
    assert.equal(check(compareWith({ ins: [decl.ins("check", I_.read("look", "body", opd("q")))] })), `invalid-program ${at("instructions", 0)}`);
  });
  test("a case binder that repeats the second slot's name is invalid at its instruction", () => {
    const where = (name: string) => decl.ins("w", I_.where(opd("q"), X.kase(X.none("00"), X.literal("00", "f5"), name, X.local(name))));
    const h = decl.ins("h", I_.read("look", "body", opd("q")));
    assert.equal(check(compareWith({ ins: [h, where("check")] })), `invalid-program ${at("instructions", 1)}`);
    assert.equal(check(compareWith({ ins: [h, where("look")] })), `invalid-program ${at("instructions", 1)}`);
    assert.equal(check(compareWith({ ins: [h, where("fresh")] })), "ok");
  });

  const parentWith = (o: { sources?: string[]; iface?: string; slots?: string[] } = {}) => clean(program({
    params: [Q_PARAM], slots: o.slots ?? ONE_SLOTS, imports: [imp("compare", PIN_COMPARE, o.iface ?? COMPARE_IFACE)],
    instructions: [decl.ins("out", call("compare", [arg("q", "relation", opd("q"))], o.sources ?? [src("look", "maps"), src("check", "changes")], ["again"]))],
    outputs: [decl.out("viaMaps", H_T, opd("out", "again"))],
  }));
  test("malformed, missing, extra, repeated, reversed and out-of-scope mappings: invalid-program at the call, even standalone", () => {
    const cases: [string, string[]][] = [
      ["malformed", [src("look", "maps"), ar(tx("check"))]],
      ["missing", [src("look", "maps")]],
      ["none", []],
      ["extra", [src("look", "maps"), src("check", "changes"), src("check", "maps")]],
      ["repeated child slot", [src("look", "maps"), src("look", "changes")]],
      ["reversed", [src("check", "changes"), src("look", "maps")]],
      ["out of scope", [src("look", "maps"), src("check", "archive")]],
      ["a parameter as the caller slot", [src("look", "maps"), src("check", "q")]],
      ["the import as the caller slot", [src("look", "maps"), src("check", "compare")]],
      ["a non-Text caller", [src("look", "maps"), ar(tx("check"), "01")]],
    ];
    for (const [name, sources] of cases) {
      const p = parentWith({ sources });
      assert.equal(check(p), `invalid-program ${at("instructions", 0)}`, name);
      assert.equal(refusal(resolveProgram(unhex(sha(p)), table([p, COMPARE]).lookup)), `invalid-program ${at("instructions", 0)}`, name);
    }
    // A repeated caller slot is legal.
    assert.equal(check(parentWith({ sources: [src("look", "changes"), src("check", "changes")] })), "ok");
  });
  test("a wrong second interface slot passes alone and fails at the import against the child", () => {
    const wrong = iface([Q_PARAM], [decl.slot("look"), decl.slot("chek")], [port("seen", H_T), port("again", H_T)]);
    const p = parentWith({ iface: wrong, sources: [src("look", "maps"), src("chek", "changes")] });
    assert.equal(check(p), "ok");
    assert.equal(refusal(resolveProgram(unhex(sha(p)), table([p, COMPARE]).lookup)), `invalid-program ${at("imports", 0)}`);
    // A one-slot expected interface for the two-slot child fails the same way; ignoring the second slot is no option.
    const one = iface([Q_PARAM], [decl.slot("look")], [port("seen", H_T), port("again", H_T)]);
    const q = parentWith({ iface: one, sources: [src("look", "maps")] });
    assert.equal(check(q), "ok");
    assert.equal(refusal(resolveProgram(unhex(sha(q)), table([q, COMPARE]).lookup)), `invalid-program ${at("imports", 0)}`);
  });
  // Superseded by slice 3.65 (docs/alg2/3-65-census.md): batch slots and interfaces check. An indexed
  // caller slot cannot supply the batch child slot: invalid-program at the call, standalone; in a
  // resolution the actual child (indexed check) differs from the expected interface first.
  test("a batch slot checks; a batch slot in a second interface position needs a batch caller slot, and the comparison comes first (3.65)", () => {
    assert.equal(check(compareWith({ slots: [decl.slot("look"), decl.slot("check", "batch")] })), "ok");
    const batch = iface([Q_PARAM], [decl.slot("look"), decl.slot("check", "batch")], [port("seen", H_T), port("again", H_T)]);
    const p = parentWith({ iface: batch });
    assert.equal(check(p), `invalid-program ${at("instructions", 0)}`);
    assert.equal(refusal(resolveProgram(unhex(sha(p)), table([p, COMPARE]).lookup)), `invalid-program ${at("imports", 0)}`);
  });
});

// ---------------------------------------------------------------------------------------------
// Binding faults and host shapes

describe("binding faults in 09 §4 order", () => {
  const graph = lazy(() => PARENT_GRAPH());
  const cols = () => TABLE(columnsOf(withdraw(), [], true));
  const bind = (over: Record<string, unknown>, drop: string[] = []): Assignment[] =>
    [...BIND.filter(([s]) => !drop.includes(s) && !(s in over)), ...Object.entries(over).map(([s, u]) => [s, u] as unknown as Assignment)];
  const run = (b: unknown, args: [string, Value][] = ARGS(), labels = ALL) =>
    refusal(runProgramSlots(graph(), args, labels, null, cols(), b as Assignment[]));

  test("missing, duplicate and invalid assignments fail at their slot, unused slots included, in declaration order", () => {
    assert.equal(run(bind({}, ["lab"])), `invalid-binding ${at("slots", 0)}`);
    assert.equal(run([...BIND, ["maps", [2]]]), `invalid-binding ${at("slots", 2)}`);
    assert.equal(run(bind({ lab: [] })), `invalid-binding ${at("slots", 0)}`);
    assert.equal(run(bind({ changes: [2, [3, []]] })), `invalid-binding ${at("slots", 3)}`);
    assert.equal(run(bind({ changes: [2, [3, [4]]] })), `invalid-binding ${at("slots", 3)}`);
    assert.equal(run(bind({ changes: [2, -1] })), `invalid-binding ${at("slots", 3)}`);
    // Declaration order, not host order: a bad changes listed before a bad engineering.
    assert.equal(run([["changes", []], ["engineering", [9]], ["lab", [0]], ["maps", [2]]]), `invalid-binding ${at("slots", 1)}`);
    // The root before parameters, and parameters before slots.
    assert.equal(run([...bind({ lab: [] }), ["unknown", [0]]], []), `invalid-binding ${ROOT}`);
    assert.equal(run(bind({ lab: [] }), []), `invalid-binding ${at("parameters", 0)}`);
    assert.equal(run(BIND, ARGS(), []), `invalid-binding ${ROOT}`);
  });

  test("an active cycle fails at its slot; a completed subtree can recur, in one slot and across slots", () => {
    const cycle: unknown[] = [2];
    cycle.push(cycle);
    assert.equal(run(bind({ changes: cycle })), `invalid-binding ${at("slots", 3)}`);
    const deep: unknown[] = [3];
    deep.push([2, [deep]]);
    assert.equal(run(bind({ changes: deep })), `invalid-binding ${at("slots", 3)}`);
    const sub = [3, 2];
    const r = ran(runProgramSlots(graph(), ARGS(), ALL, null, TABLE(columnsOf(withdraw(), [])), bind({ changes: [2, sub, [sub, sub]], maps: [sub[1]!] }) as Assignment[]));
    assert.deepEqual(runSlot(r, 0, 3).components, [2, 3]);
    // A shared subtree used by two slots keeps its order in each.
    const both = ran(runProgramSlots(graph(), ARGS(), ALL, null, TABLE(columnsOf(withdraw(), [])), bind({ changes: [sub], engineering: [sub] }) as Assignment[]));
    assert.deepEqual([runSlot(both, 0, 1).components, runSlot(both, 0, 3).components], [[3, 2], [3, 2]]);
  });

  test("negative zero is position 0 and inspects as 0; repeats are kept once per slot but never across slots", () => {
    const r = ran(runProgramSlots(graph(), ARGS(), ALL, null, TABLE(columnsOf(withdraw(), [])), bind({ lab: [-0, 0, [-0]] }) as Assignment[]));
    const lab = runSlot(r, 0, 0).components;
    assert.deepEqual(lab, [0]);
    assert.ok(Object.is(lab[0], 0));
    const again = ran(runProgramSlots(graph(), ARGS(), ALL, null, TABLE(columnsOf(withdraw(), [])), bind({ changes: [2, 3, 2, [3]] }) as Assignment[]));
    assert.deepEqual([runSlot(again, 0, 2).components, runSlot(again, 0, 3).components], [[2], [2, 3]]);
  });

  test("the zero-slot case: no assignment runs; any assignment is a root fault", () => {
    const plain = checkedPlan(clean(program({ params: [Q_PARAM], outputs: [decl.out("q", I_T, opd("q"))] })));
    assert.deepEqual(out(runProgramSlots(plain, ARGS(), ["q"], null, [], [])), [["q", clean(Q_BN)]]);
    assert.equal(refusal(runProgramSlots(plain, ARGS(), ["q"], null, cols(), [["lab", [0]]])), `invalid-binding ${ROOT}`);
    // Extra columns alone are allowed.
    assert.deepEqual(out(runProgramSlots(plain, ARGS(), ["q"], null, cols(), [])), [["q", clean(Q_BN)]]);
  });

  test("every assignment is shape-checked first: a malformed later union beats an earlier missing argument", () => {
    for (const bad of [[2, "3"], [2, 1.5], [2, 2 ** 53], [2, null], [2, { 0: 3, length: 1 }], [2, 3n], 3, "2"]) {
      assert.throws(() => runProgramSlots(graph(), [], ALL, null, cols(), bind({ changes: bad }) as Assignment[]), TypeError, JSON.stringify(String(bad)));
    }
    assert.throws(() => runProgramSlots(graph(), [], ALL, null, cols(), [...BIND, ["x"]] as unknown as Assignment[]), TypeError);
    assert.throws(() => runProgramSlots(graph(), [], ALL, null, cols(), [...BIND, [3, [0]]] as unknown as Assignment[]), TypeError);
    assert.throws(() => runProgramSlots(graph(), [], ALL, null, cols(), {} as unknown as Assignment[]), TypeError);
    // Holes and inherited entries.
    const hole = [2, , 3];
    assert.throws(() => runProgramSlots(graph(), [], ALL, null, cols(), bind({ changes: hole }) as Assignment[]), TypeError);
    const inherited = [2];
    Object.setPrototypeOf(inherited, Object.assign(Object.create(Array.prototype), { 1: 3 }));
    inherited.length = 2;
    assert.throws(() => runProgramSlots(graph(), [], ALL, null, cols(), bind({ changes: inherited }) as Assignment[]), TypeError);
    const sparse = [...BIND];
    delete (sparse as unknown[])[1];
    assert.throws(() => runProgramSlots(graph(), [], ALL, null, cols(), sparse), TypeError);
  });

  test("each own entry and getter is read once per appearance; later changes to the arrays change nothing", () => {
    const reads: string[] = [];
    const watched = (name: string, items: unknown[]) => new Proxy(items, {
      get(target, key, receiver) {
        if (typeof key === "string" && /^\d+$/.test(key)) reads.push(`${name}[${key}]`);
        return Reflect.get(target, key, receiver);
      },
    });
    const sub = watched("sub", [3]);
    const changes = watched("changes", [2, sub, sub]);
    const pair = watched("pair", ["changes", changes]);
    const assignments = [["lab", [0]], ["engineering", [1]], ["maps", [2]], pair] as unknown as Assignment[];
    const w = withdraw();
    let mutated = false;
    const answer = w.M.answers.get(Q8)!;
    w.M.answers.set(Q8, () => {
      if (!mutated) {
        mutated = true;
        (changes as unknown as unknown[])[0] = 3;
        (assignments as unknown as unknown[][])[2]![1] = [3];
      }
      return answer();
    });
    const r = ran(runProgramSlots(graph(), ARGS(), ALL, null, TABLE(columnsOf(w, [])), assignments));
    assert.deepEqual(reads, ["pair[0]", "pair[1]", "changes[0]", "changes[1]", "sub[0]", "changes[2]", "sub[0]"]);
    assert.deepEqual([runSlot(r, 0, 2).components, runSlot(r, 0, 3).components], [[2], [2, 3]]);
    assert.deepEqual(entriesOf(r), model(ALL).entries);
  });

  test("the table is snapshotted: changing a column's routes or the table during a callback changes nothing", () => {
    const w = withdraw();
    const log: Call[] = [];
    const c = columnsOf(w, log);
    const tbl = TABLE(c);
    const a = { ...c.A };
    tbl[3] = a;
    const answer = w.M.answers.get(Q8)!;
    w.M.answers.set(Q8, () => {
      a.answer = () => assert.fail("a replaced route was called");
      (a as { name: string }).name = "Z";
      tbl[2] = c.R;
      return answer();
    });
    const r = ran(runProgramSlots(graph(), ARGS(), ALL, null, tbl, BIND));
    assert.deepEqual(runColumns(r), ["R", "E", "M", "A"]);
    assert.deepEqual(answered(log), [Q8, Q10, Q18, Q19]);
  });

  test("an unused column whose answer getter throws is never asked; a malformed last column throws before any callback", () => {
    const log: Call[] = [];
    const c = columnsOf(withdraw(), log);
    const trap = (col: Column) => Object.defineProperty({ ...col }, "answer", { get() { throw new Error("read an unused answer"); } });
    const r = ran(runProgramSlots(graph(), ARGS(), ALL, null, [trap(c.R), trap(c.E), c.M, c.A], BIND));
    assert.equal(runResults(r).length, 3);
    // A malformed last column, even unused, throws TypeError before any callback.
    const l2: Call[] = [];
    const c2 = columnsOf(withdraw(), l2);
    const bad = { ...c2.R, name: "Z", lookup: 3 } as unknown as Column;
    assert.throws(() => runProgramSlots(graph(), ARGS(), ALL, null, [c2.R, c2.E, c2.M, c2.A, bad], BIND), TypeError);
    assert.deepEqual(l2, []);
    // Duplicate column names keep 3.25's TypeError.
    assert.throws(() => runProgramSlots(graph(), ARGS(), ALL, null, [c2.R, c2.E, c2.M, { ...c2.A, name: "M" }], BIND), TypeError);
    assert.deepEqual(l2, []);
  });

  test("a used column's answer is checked even on empty keys", () => {
    const c = columnsOf(withdraw(), []);
    const noAnswer = { ...c.A, answer: 3 } as unknown as Column;
    const empty = qValue([]);
    assert.throws(() => runProgramSlots(graph(), ARGS(empty), ALL, null, [c.R, c.E, c.M, noAnswer], BIND), TypeError);
    // Unused by any demanded read: never read.
    assert.deepEqual(out(runProgramSlots(graph(), ARGS(empty), ["viaMaps"], null, [c.R, c.E, c.M, c.A], [...BIND.slice(0, 3), ["changes", [2]]]))
      .map(([l]) => l), ["viaMaps"]);
    assert.deepEqual(out(runProgramSlots(graph(), ARGS(empty), ALL, null, [c.R, { ...c.E, answer: 3 } as unknown as Column, c.M, c.A], BIND)).length, 3);
  });
});

describe("the old shorthand", () => {
  test("a multi-slot root given only the old columns stops locally, after the import check and before binding", () => {
    const c = TABLE(columnsOf(withdraw(), [], true));
    assert.throws(() => runProgram(PARENT_GRAPH(), [], [], null, c), Unimplemented);
    // A standalone plan with imports fails as with every child missing, before the stop.
    const standalone = checkedPlan(PARENT);
    assert.equal(refusal(runProgram(standalone, [], [], null, c)), `invalid-program ${at("imports", 0)}`);
    assert.equal(refusal(runProgramSlots(standalone, [], [], null, c, [])), `invalid-program ${at("imports", 0)}`);
  });
  test("a one-slot root above a two-slot child keeps the shorthand and its binding faults", () => {
    const ONE = clean(program({
      params: [Q_PARAM], slots: [decl.slot("evidence")], imports: [imp("compare", PIN_COMPARE, COMPARE_IFACE)],
      instructions: [decl.ins("c", callCompare("evidence", "evidence", ["seen", "again"]))],
      outputs: [decl.out("again", H_T, opd("c", "again"))],
    }));
    const g = graphOf(ONE, [COMPARE]);
    const c = columnsOf(withdraw(), []);
    assert.deepEqual(out(runProgram(g, ARGS(), ["again"], null, [c.M, c.A])), [["again", clean(HEADERS_BN)]]);
    assert.equal(refusal(runProgram(g, ARGS(), ["again"], null, [])), `invalid-binding ${at("slots", 0)}`);
    const none = checkedPlan(clean(program({ params: [Q_PARAM], outputs: [decl.out("q", I_T, opd("q"))] })));
    assert.equal(refusal(runProgram(none, ARGS(), ["q"], null, [c.M])), `invalid-binding ${ROOT}`);
    // The general entry gives the same run.
    const r = ran(runProgramSlots(g, ARGS(), ["again"], null, [c.M, c.A], [["evidence", [0, 1]]]));
    assert.deepEqual([runSlot(r, 1, 0).names, runSlot(r, 1, 1).names], [["M", "A"], ["M", "A"]]);
  });
});

describe("handles, meters and nesting", () => {
  test("forged handles and meters throw TypeError; bad positions RangeError", () => {
    const c = TABLE(columnsOf(withdraw(), [], true));
    assert.throws(() => runProgramSlots({} as ProgramGraph, ARGS(), ALL, null, c, BIND), TypeError);
    assert.throws(() => runProgramSlots(PARENT_GRAPH(), ARGS(), ALL, null, c, BIND, {} as ProgramWork), TypeError);
    assert.throws(() => runSlot({} as ProgramRun, 0, 0), TypeError);
    assert.throws(() => runEntry({} as ProgramRun, 0), TypeError);
    const r = ran(runProgramSlots(PARENT_GRAPH(), ARGS(), ALL, null, TABLE(columnsOf(withdraw(), [])), BIND));
    for (const bad of [-1, 1.5, NaN, "0", 99]) {
      assert.throws(() => runSlot(r, 0, bad as number), RangeError);
      assert.throws(() => runEntry(r, bad as number), RangeError);
      assert.throws(() => runStepSlot(r, bad as number), RangeError);
    }
  });
  test("a nested run on the same meter inside a callback, and a rebinding of the same graph, stay independent", () => {
    const m = new ProgramWork();
    const g = PARENT_GRAPH(m);
    const w = withdraw();
    let inner = "";
    const answer = w.A.answers.get(Q18)!;
    w.A.answers.set(Q18, () => {
      if (inner === "") {
        // Rebind: changes is M alone, the nested run asks only M's questions.
        const nested = runProgramSlots(g, ARGS(), ALL, null, TABLE(columnsOf(withdraw(), [])), [...BIND.slice(0, 3), ["changes", [2]]], m);
        inner = refusal(nested);
        assert.ok(nested.ok);
        assert.deepEqual(entriesOf(nested.run), [[0, 1], [0, 1], [0, 1], [0, 1]]);
      }
      return answer();
    });
    const r = ran(runProgramSlots(g, ARGS(), ALL, null, TABLE(columnsOf(w, [])), BIND, m));
    assert.equal(inner, "ok");
    assert.deepEqual(entriesOf(r), model(ALL).entries);
    assert.equal(runEntries(r), 4);
  });
});

// ---------------------------------------------------------------------------------------------
// Limits

const limited = (o: Partial<typeof PROGRAM_LIMITS>) => lowered({ ...PROGRAM_LIMITS, ...o });
const seqLimits = (o: Partial<typeof LIMITS> & { useOctets?: number; uses?: number; widths?: number }): SequenceLimits => ({
  joint: { ...LIMITS, demands: o.demands ?? LIMITS.demands, candidates: o.candidates ?? LIMITS.candidates, octets: o.octets ?? LIMITS.octets },
  useOctets: o.useOctets ?? DEFAULT_SEQUENCE_LIMITS.useOctets,
  ...(o.uses === undefined ? {} : { uses: o.uses }),
  ...(o.widths === undefined ? {} : { widths: o.widths }),
});

describe("limits", () => {
  const slotDecls = (k: number) => Array.from({ length: k }, (_, j) => decl.slot(`s${j}`));
  test("64 slots in a body and in an interface fit; 65 stop; lowered bounds stop one beyond", () => {
    const body = (k: number) => clean(program({ params: [Q_PARAM], slots: slotDecls(k), outputs: [decl.out("q", I_T, opd("q"))] }));
    assert.equal(check(body(64)), "ok");
    assert.throws(() => checkProgram(unhex(body(65))), ExecutionLimit);
    const withIface = (k: number) => clean(program({
      params: [Q_PARAM], imports: [imp("c", "22".repeat(32), iface([Q_PARAM], slotDecls(k), [port("q", I_T)]))], outputs: [decl.out("q", I_T, opd("q"))],
    }));
    assert.equal(check(withIface(64)), "ok");
    assert.throws(() => checkProgram(unhex(withIface(65))), ExecutionLimit);
    assert.equal(refusal(checkProgramWith(unhex(body(2)), new ProgramWork(), limited({ slots: 2 }))), "ok");
    assert.throws(() => checkProgramWith(unhex(body(3)), new ProgramWork(), limited({ slots: 2 })), ExecutionLimit);
    assert.throws(() => checkProgramWith(unhex(withIface(3)), new ProgramWork(), limited({ slots: 2 })), ExecutionLimit);
  });

  test("assignments, raw members and depth: exact fits and the first excess, before reading entries", () => {
    const plain = checkedPlan(clean(program({ params: [Q_PARAM], slots: [decl.slot("s")], outputs: [decl.out("q", I_T, opd("q"))] })));
    const c = columnsOf(withdraw(), [], true);
    const tbl = [c.M];
    const run = (a: unknown, o: Partial<typeof PROGRAM_LIMITS> = {}) => refusal(runSlotsWith(plain, ARGS(), ["q"], null, tbl, a, new ProgramWork(), limited(o)));
    // 128 assignments fit (the extras are a root fault); 129 stop before any entry is read.
    const many = (k: number) => [["s", [0]], ...Array.from({ length: k - 1 }, (_, i) => [`x${i}`, [0]])];
    assert.equal(run(many(128)), `invalid-binding ${ROOT}`);
    const trap = new Proxy(many(129), { get(t, k, r) { if (k === "0") assert.fail("read an entry"); return Reflect.get(t, k, r); } });
    assert.throws(() => run(trap), ExecutionLimit);
    // 1,024 raw members fit, each nested array one member of its parent; 1,025 stop.
    assert.equal(run([["s", new Array(1_024).fill(0)]]), "ok");
    assert.throws(() => run([["s", new Array(1_025).fill(0)]]), ExecutionLimit);
    const shared = new Array(511).fill(0);
    assert.equal(run([["s", [shared, shared]]]), "ok"); // 2 + 511 + 511
    assert.throws(() => run([["s", [shared, shared, 0]]]), ExecutionLimit);
    // 128 levels with the root at level one; 129 stop.
    const nest = (levels: number) => {
      let u: unknown[] = [0];
      for (let i = 1; i < levels; i += 1) u = [u];
      return u;
    };
    assert.equal(run([["s", nest(128)]]), "ok");
    assert.throws(() => run([["s", nest(129)]]), ExecutionLimit);
    // Lowered: two assignments, three members, two levels.
    assert.equal(run([["s", [0]], ["t", [0]]], { assignments: 2 }), `invalid-binding ${ROOT}`);
    assert.throws(() => run([["s", [0]], ["t", [0]], ["u", [0]]], { assignments: 2 }), ExecutionLimit);
    assert.equal(run([["s", [0, [0]]]], { members: 3 }), "ok");
    assert.throws(() => run([["s", [0, [0, 0]]]], { members: 3 }), ExecutionLimit);
    assert.equal(run([["s", [[0]]]], { depth: 2 }), "ok");
    assert.throws(() => run([["s", [[[0]]]]], { depth: 2 }), ExecutionLimit);
  });

  test("1,024 columns fit and 1,025 stop; an unused 65th column costs no width; widening one read stops before callbacks", () => {
    // Sixteen reads on empty keys: fifteen on s and one on t. With s and t of width 64, 16 × 64 fits.
    const SIXTEEN = clean(program({
      params: [Q_PARAM], slots: [decl.slot("s"), decl.slot("t")],
      instructions: Array.from({ length: 16 }, (_, i) => decl.ins(`r${i}`, I_.read(i < 15 ? "s" : "t", "body", opd("q")))),
      outputs: Array.from({ length: 16 }, (_, i) => decl.out(`o${i}`, H_T, opd(`r${i}`, "rows"))),
    }));
    const plan = checkedPlan(SIXTEEN);
    const log: Call[] = [];
    const cols = Array.from({ length: 65 }, (_, i) => column(`c${i}`, { source: "4d", revision: "02", boundary: hd2(i) }, store(), log, true));
    const first64 = Array.from({ length: 64 }, (_, i) => i);
    const labels = Array.from({ length: 16 }, (_, i) => `o${i}`);
    const m = new ProgramWork();
    const r = ran(runProgramSlots(plan, ARGS(qValue([])), labels, null, cols, [["s", first64], ["t", first64]], m));
    assert.equal(m.widths, 1_024);
    assert.equal(sequenceSteps(runSequence(r)), 16);
    assert.deepEqual(log, []);
    assert.throws(() => runProgramSlots(plan, ARGS(qValue([])), labels, null, cols, [["s", first64], ["t", [...first64, 64]]]), ExecutionLimit);
    assert.deepEqual(log, []);
    // The table: 1,024 columns fit; 1,025 stop before any column is read.
    const zero = checkedPlan(clean(program({ params: [Q_PARAM], outputs: [decl.out("q", I_T, opd("q"))] })));
    const many = (k: number) => Array.from({ length: k }, (_, i) => column(`k${i}`, { source: "4d", revision: "02", boundary: hd2(i % 256) + hd2(i >> 8) }, store(), [], true));
    assert.deepEqual(out(runProgramSlots(zero, ARGS(), ["q"], null, many(1_024), [])), [["q", clean(Q_BN)]]);
    assert.throws(() => runProgramSlots(zero, ARGS(), ["q"], null, new Proxy(many(1_025), { get(t, k, rc) { if (k === "0") assert.fail("read"); return Reflect.get(t, k, rc); } }), []), ExecutionLimit);
  });

  test("step and width limits apply across calls before the table is read and can only be lowered", () => {
    const g = PARENT_GRAPH();
    const log: Call[] = [];
    const cols = TABLE(columnsOf(withdraw(), log));
    const guarded = new Proxy(cols, { get(t, k, receiver) {
      if (k === "0") assert.fail("read a column before checking the run totals");
      return Reflect.get(t, k, receiver);
    } });
    const go = (limits: SequenceLimits, table = guarded) =>
      runSlotsWith(g, ARGS(), ALL, null, table, BIND, new ProgramWork(), PROGRAM_LIMITS, limits);
    for (const limit of [{ steps: 3 }, { widths: 5 }]) {
      assert.throws(() => go({ ...DEFAULT_SEQUENCE_LIMITS, ...limit }), ExecutionLimit);
    }
    for (const limit of [{ steps: 17 }, { widths: 1_025 }]) {
      assert.throws(() => go({ ...DEFAULT_SEQUENCE_LIMITS, ...limit }), TypeError);
    }
    assert.deepEqual(log, []);
    assert.equal(refusal(go({ ...DEFAULT_SEQUENCE_LIMITS, steps: 4, widths: 6 }, cols)), "ok");
  });

  test("in §10 every total fits exactly; one short stops for widths, uses, logical octets, entries, candidates and delivered octets", () => {
    const g = PARENT_GRAPH();
    const go = (s: SequenceLimits, log: Call[] = []) => runSlotsWith(g, ARGS(), ALL, null, TABLE(columnsOf(withdraw(), log)), BIND, new ProgramWork(), PROGRAM_LIMITS, s);
    const fits = { widths: 6, uses: 12, useOctets: 1_068, demands: 4, candidates: 18, octets: 4_817 };
    assert.equal(refusal(go(seqLimits(fits))), "ok");
    for (const k of Object.keys(fits) as (keyof typeof fits)[]) {
      assert.throws(() => go(seqLimits({ ...fits, [k]: fits[k] - 1 })), ExecutionLimit, k);
    }
    // Widths stop before any callback.
    const log: Call[] = [];
    assert.throws(() => go(seqLimits({ widths: 5 }), log), ExecutionLimit);
    assert.deepEqual(log, []);
  });

  test("five uses stop before the first pin; nine before any archive pin; eleven at 1/2 after all physical requests", () => {
    const g = PARENT_GRAPH();
    const go = (uses: number) => {
      const w = withdraw();
      const log: Call[] = [];
      assert.throws(() => runSlotsWith(g, ARGS(), ALL, null, TABLE(columnsOf(w, log)), BIND, new ProgramWork(), PROGRAM_LIMITS, seqLimits({ uses })), ExecutionLimit);
      return { log, w };
    };
    // Six known uses: 0/0 on q (2 × 1) and 1/0 on q (2 × 2), reserved before any callback.
    assert.deepEqual(go(5).log, []);
    assert.equal(refusal(runSlotsWith(g, ARGS(), ["viaChanges"], null, TABLE(columnsOf(withdraw(), [])), BIND, new ProgramWork(), PROGRAM_LIMITS, seqLimits({ uses: 6 }))), "ok");
    // Nine: 0/0 runs on M; 0/2 reserves four more before asking A.
    const nine = go(9);
    assert.deepEqual(nine.log, callsFor([["M", Q8], ["M", Q10]], nine.w.evidence));
    // Eleven: 0/0, 0/2 and 1/0 run; 1/2 reserves two more and stops with every request already made.
    const eleven = go(11);
    assert.deepEqual(eleven.log, [...callsFor([["M", Q8], ["M", Q10]], eleven.w.evidence), ...callsFor([["A", Q18], ["A", Q19]], eleven.w.evidence)]);
    assert.equal(refusal(runSlotsWith(g, ARGS(), ALL, null, TABLE(columnsOf(withdraw(), [])), BIND, new ProgramWork(), PROGRAM_LIMITS, seqLimits({ uses: 12 }))), "ok");
  });
});

const hd2 = (i: number) => i.toString(16).padStart(2, "0");

// ---------------------------------------------------------------------------------------------
// Faults: each a small named test, green here and red on its disposable mutant

describe("faults", () => {
  const graph = lazy(() => PARENT_GRAPH());
  const go = (labels: string[] = ALL, bind: Assignment[] = BIND, w: Withdraw = withdraw(), log: Call[] = []) =>
    runProgramSlots(graph(), ARGS(), labels, null, TABLE(columnsOf(w, log)), bind);

  test("fault: accept reordered mappings", () => {
    const p = clean(program({ params: [Q_PARAM], slots: ONE_SLOTS, imports: [imp("compare", PIN_COMPARE, COMPARE_IFACE)],
      instructions: [decl.ins("out", call("compare", [arg("q", "relation", opd("q"))], [src("check", "changes"), src("look", "maps")], ["again"]))],
      outputs: [decl.out("o", H_T, opd("out", "again"))] }));
    assert.equal(check(p), `invalid-program ${at("instructions", 0)}`);
  });
  test("fault: resolve by child ordinal", () => {
    const run = ran(go());
    assert.deepEqual([runSlot(run, 2, 0).components, runSlot(run, 2, 1).components], [[2, 3], [2]]);
  });
  test("fault: refuse a repeated caller slot", () => {
    const p = clean(program({ params: [Q_PARAM], slots: ONE_SLOTS, imports: [imp("compare", PIN_COMPARE, COMPARE_IFACE)],
      instructions: [decl.ins("same", callCompare("maps", "maps", ["again"]))], outputs: [decl.out("o", H_T, opd("same", "again"))] }));
    assert.equal(check(p), "ok");
  });
  test("fault: use the first call's mapping again", () => {
    const run = ran(go());
    assert.deepEqual([runSlot(run, 2, 0).mapping!.callerName, runSlot(run, 2, 1).mapping!.callerName], ["changes", "maps"]);
    assert.deepEqual(entriesOf(run), [[0, 1], [0, 2, 1, 3], [0, 2, 1, 3], [0, 1]]);
  });
  test("fault: ignore a second slot in an interface", () => {
    const p = clean(program({ params: [Q_PARAM], slots: ONE_SLOTS, imports: [imp("compare", PIN_COMPARE, COMPARE_IFACE)],
      instructions: [decl.ins("out", call("compare", [arg("q", "relation", opd("q"))], [src("look", "maps")], ["again"]))],
      outputs: [decl.out("o", H_T, opd("out", "again"))] }));
    assert.equal(check(p), `invalid-program ${at("instructions", 0)}`);
  });
  test("fault: skip an unused assignment", () => {
    assert.equal(refusal(go(ALL, [["lab", [9]], ...BIND.slice(1)])), `invalid-binding ${at("slots", 0)}`);
  });
  test("fault: prefer host order for binding faults", () => {
    assert.equal(refusal(go(ALL, [["changes", []], ["lab", []], ["engineering", [1]], ["maps", [2]]])), `invalid-binding ${at("slots", 0)}`);
  });
  test("fault: sort a union by table position", () => {
    const run = ran(go(ALL, [...BIND.slice(0, 3), ["changes", [3, 2]]]));
    assert.deepEqual(runSlot(run, 0, 3).components, [3, 2]);
    assert.deepEqual(entriesOf(run)[1], [2, 0, 3, 1]);
  });
  test("fault: keep repeated components", () => {
    const run = ran(go(ALL, [...BIND.slice(0, 3), ["changes", [2, [3, 2]]]]));
    assert.deepEqual(runSlot(run, 0, 3).components, [2, 3]);
  });
  test("fault: drop repeats across slots", () => {
    const run = ran(go());
    assert.deepEqual([runSlot(run, 0, 2).components, runSlot(run, 0, 3).components], [[2], [2, 3]]);
  });
  test("fault: treat a completed subtree as a cycle", () => {
    const sub = [3];
    assert.equal(refusal(go(ALL, [...BIND.slice(0, 3), ["changes", [2, sub, sub]]])), "ok");
  });
  test("fault: ignore an undefined component in a later branch", () => {
    assert.equal(refusal(go(ALL, [...BIND.slice(0, 3), ["changes", [2, [3, [4]]]]])), `invalid-binding ${at("slots", 3)}`);
  });
  test("fault: use every column at each read", () => {
    const run = ran(go());
    assert.deepEqual(Array.from({ length: 4 }, (_, t) => sequenceStep(runSequence(run), t).names), [["M"], ["M", "A"], ["M", "A"], ["M"]]);
  });
  test("fault: read every answer getter", () => {
    const c = columnsOf(withdraw(), []);
    const trap = (col: Column) => Object.defineProperty({ ...col }, "answer", { get() { throw new Error("read an unused answer"); } });
    assert.equal(refusal(runProgramSlots(graph(), ARGS(), ALL, null, [trap(c.R), c.E, c.M, c.A], BIND)), "ok");
  });
  test("fault: skip the answer check on empty keys", () => {
    // Only 1/0, on empty forwarded keys, uses A; 1/2 reads maps.
    const c = columnsOf(withdraw(), []);
    assert.throws(() => runProgramSlots(graph(), ARGS(qValue([])), ["allChanges"], null, [c.R, c.E, c.M, { ...c.A, answer: 3 } as unknown as Column], BIND), TypeError);
  });
  test("fault: charge the global width", () => {
    const m = new ProgramWork();
    ran(runProgramSlots(graph(), ARGS(), ALL, null, TABLE(columnsOf(withdraw(), [])), BIND, m));
    assert.equal(m.widths, 6);
  });
  test("fault: skip a repeated step's width", () => {
    assert.throws(() => runSlotsWith(graph(), ARGS(), ALL, null, TABLE(columnsOf(withdraw(), [])), BIND, new ProgramWork(), PROGRAM_LIMITS, seqLimits({ widths: 5 })), ExecutionLimit);
  });
  test("fault: reserve a known use late", () => {
    const log: Call[] = [];
    assert.throws(() => runSlotsWith(graph(), ARGS(), ALL, null, TABLE(columnsOf(withdraw(), log)), BIND, new ProgramWork(), PROGRAM_LIMITS, seqLimits({ uses: 5 })), ExecutionLimit);
    assert.deepEqual(log, []);
  });
  test("fault: reset uses at a call", () => {
    assert.throws(() => runSlotsWith(graph(), ARGS(), ALL, null, TABLE(columnsOf(withdraw(), [])), BIND, new ProgramWork(), PROGRAM_LIMITS, seqLimits({ uses: 11 })), ExecutionLimit);
  });
  test("fault: reuse by question alone", () => {
    const L: Cat = { source: "4c", revision: "01" };
    const lab = store();
    listed(lab, catQ(L, "body", x), X_HEADERS, X_HEADERS, [XB]);
    const mirror = store();
    listed(mirror, catQ(L, "body", x), EMPTY_H, EMPTY_H, []);
    const p = clean(program({
      params: [decl.param("keys", "relation", I_T)], slots: [decl.slot("first"), decl.slot("second")],
      instructions: [decl.ins("a", I_.read("first", "body", opd("keys"))), decl.ins("b", I_.read("second", "body", opd("keys")))],
      outputs: [decl.out("a", H_T, opd("a", "rows")), decl.out("b", H_T, opd("b", "rows"))],
    }));
    const cols = [column("Lab", { ...L, boundary: "01" }, lab, []), column("Mirror", { ...L, boundary: "01" }, mirror, [])];
    assert.equal(refusal(runProgramSlots(checkedPlan(p), [["keys", value(qValue([x]))]], ["a", "b"], null, cols, [["first", [0]], ["second", [1]]])), `incomplete ${ins(1)}`);
  });
  test("fault: ask again on a slot change", () => {
    const w = withdraw();
    const log: Call[] = [];
    ran(go(ALL, BIND, w, log));
    assert.deepEqual(answered(log), [Q8, Q10, Q18, Q19]);
  });
  test("fault: lose a repeated use", () => {
    const run = ran(go());
    assert.deepEqual(runEntry(run, 0).uses, [[0, 0], [1, 0], [2, 0], [3, 0]]);
  });
  test("fault: substitute a global column position for a local demand", () => {
    const run = ran(go());
    assert.deepEqual([runEntry(run, 2).column, runStepColumn(run, 1, 1)], [3, 3]);
  });
  test("fault: restart comparison on entering a new slot", () => {
    const L: Cat = { source: "4c", revision: "01" };
    const lab = store();
    listed(lab, catQ(L, "body", x), X_HEADERS, X_HEADERS, [XB]);
    const mirror = store();
    listed(mirror, catQ(L, "body", x), EMPTY_H, EMPTY_H, []);
    const parent = clean(program({
      params: [decl.param("keys", "relation", I_T)], slots: [decl.slot("first"), decl.slot("second")],
      imports: [imp("inspect", sha(INSPECT), INSPECT_IFACE)],
      instructions: [
        decl.ins("c0", call("inspect", [arg("keys", "relation", opd("keys"))], [src("catalog", "first")], ["present"])),
        decl.ins("c1", call("inspect", [arg("keys", "relation", opd("keys"))], [src("catalog", "second")], ["marked"])),
      ],
      outputs: [decl.out("p", I_T, opd("c0", "present")), decl.out("m", I_T, opd("c1", "marked"))],
    }));
    const cols = [column("Lab", { ...L, boundary: "01" }, lab, []), column("Mirror", { ...L, boundary: "01" }, mirror, [])];
    assert.equal(refusal(runProgramSlots(graphOf(parent, [INSPECT]), [["keys", value(qValue([x]))]], ["p", "m"], null, cols, [["first", [0]], ["second", [1]]])), `incomplete ${ins(1, 0)}`);
  });
  test("fault: take a withheld answer as a miss", () => {
    assert.equal(refusal(go(ALL, BIND, withdraw({ withhold: Q18 }))), `incomplete ${ins(0, 2)}`);
  });
});
