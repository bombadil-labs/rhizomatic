// Slice 3.60 (docs/alg2/3-60-unique.md), evidence 3: outcomes. At both published successes the actual
// Answer and Candidates runs against the projections of the hand items; at (31,15) of §44 and
// (31,0,1) of §45 the same reason and full site through the plain entry, observed execution at all
// four levels, Basis production and Replay retention, with the exact chapter 12 refusal bytes (64 and
// 79 octets) and no partial result anywhere; the four entered calls of (31,0,1) through the call
// diagnostic alone; comparisons of refusals at different sites and of a successful empty result; and
// a separate root with an ambiguous attachment and an incomplete read in both orders, where the
// earlier decides and, after ambiguity, the later read asks for nothing. Every expected item is built
// by the hand result encoder before the witness runs.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { runCalls, traceEntries, traceEntry } from "../src/calls.ts";
import { runProgram, runProgramContext, runProgramObserved, runProgramSlots, ProgramWork, type ProgramGraph } from "../src/program.ts";
import { runBasis } from "../src/produce.ts";
import { runReplay } from "../src/retain.ts";
import { compareObservations, observationForm, observationRefusal, ObservationWork, type Observation } from "../src/observation.ts";
import { encodeObservation, projectResult, resultBytes } from "../src/result.ts";
import { compareSupport, type SupportSideInput } from "../src/support.ts";
import { graphOf, refusal } from "./restrictions-helpers.ts";
import { emptyContext, valueOf, type RetainInputs } from "./retain-fixture.ts";
import { refusalItem } from "./result-fixture.ts";
import { check, received, sideInput } from "./support-check.ts";
import { obs, outcome, reportHex, type HandSide } from "./support-fixture.ts";
import { accordTable, storesOf } from "./accord-fixture.ts";
import { pointersAt, qPtr, R0, withhold, type Vary } from "./rows-fixture.ts";
import { keysHex, KEYS_T } from "./pointed-fixture.ts";
import { decl, opd, program, I_ } from "./policy-fixture.ts";
import type { Call } from "./policy-fixture.ts";
import {
  a, AMBIGUOUS_44, AMBIGUOUS_45, answerHex, ar, askedHex, askedAt, availableAt, availableHex, candidatesHex, CITE, clean, DETAILS_T, FOUND, hex, POINTED,
  sha, UNIQUE, UNIQUE_CITE, uniqueCiteInputs, uniqueCiteModel, uniqueInputs, uniqueModel, WITNESSES_T, ASKED_T,
} from "./unique-fixture.ts";

const UNIQUE_GRAPH = graphOf(UNIQUE, []);
const CITE_GRAPH = graphOf(UNIQUE_CITE, [CITE, POINTED, UNIQUE]);
const hexOf = (o: Parameters<typeof encodeObservation>[0]) => hex(resultBytes(encodeObservation(o)));

interface Case {
  readonly name: string;
  readonly graph: ProgramGraph;
  readonly inputs: RetainInputs;
  readonly site: string;
  readonly item: string;
  readonly octets: number;
}
const CASES: readonly Case[] = [
  { name: "§44 (31,15)", graph: UNIQUE_GRAPH, inputs: uniqueInputs({ left: 31, right: 15 }), site: `[["instructions",0]]`, item: clean(AMBIGUOUS_44), octets: 64 },
  {
    name: "§45 (31,0,1)", graph: CITE_GRAPH, inputs: uniqueCiteInputs({ left: 31, x: 0, y: 1 }), site: `[["instructions",1],["instructions",0]]`,
    item: clean(AMBIGUOUS_45), octets: 79,
  },
];

describe("published successes: actual Answer and Candidates runs are the projections of the hand items", () => {
  test("§44 (31,13) and §45 (31,0,0) at answer and candidates through runProgramObserved and runCalls", () => {
    const cases = [
      { graph: UNIQUE_GRAPH, inputs: uniqueInputs({ left: 31, right: 13 }), m: uniqueModel(31, 13) },
      { graph: CITE_GRAPH, inputs: uniqueCiteInputs({ left: 31, x: 0, y: 0 }), m: uniqueCiteModel(31, 0, 0) },
    ];
    for (const { graph, inputs, m } of cases) {
      const want = { answer: clean(answerHex(m)), candidates: clean(candidatesHex(m)) };
      for (const level of ["answer", "candidates"] as const) {
        const r = runProgramObserved(graph, inputs.args(), ["support"], level, null, inputs.table([]) as never, inputs.assignments as never, [], () => true,
          level === "candidates" ? ["details"] : []);
        assert.ok(r.ok, refusal(r));
        assert.equal(hexOf(r.observation), want[level], level);
        const c = runCalls(inputs.selection(), inputs.args(), ["support"], ["details"], level, false, null, inputs.table([]) as never,
          inputs.assignments as never, [], () => true);
        assert.ok(c.outcome.ok);
        assert.equal(hexOf(c.outcome.observation), want[level], `runCalls ${level}`);
      }
      // The Candidates item projects to the Answer item.
      const c = runProgramObserved(graph, inputs.args(), ["support"], "candidates", null, inputs.table([]) as never, inputs.assignments as never, [],
        () => true, ["details"]);
      assert.ok(c.ok);
      assert.equal(hex(resultBytes(projectResult(encodeObservation(c.observation)))), want.answer);
    }
  });
});

describe("refusals: one reason and full site through every entry, with no partial result", () => {
  for (const c of CASES) {
    test(`${c.name}: plain, observed at four levels, Basis and Replay; ${c.octets} octets each`, () => {
      assert.equal(hex(Buffer.from(c.item, "hex")).length / 2, c.octets);
      const i = c.inputs;
      const plain = runProgramContext(c.graph, i.args(), ["support"], null, i.table([]) as never, i.assignments as never, [], () => true);
      assert.equal(refusal(plain), `ambiguous ${c.site}`, "plain");
      // The older entries without a context: named assignments, and for a root with no slot the shorthand.
      const slots = runProgramSlots(c.graph, i.args(), ["support"], null, i.table([]) as never, i.assignments as never);
      assert.equal(refusal(slots), `ambiguous ${c.site}`, "runProgramSlots");
      if (i.assignments!.length === 0) assert.equal(refusal(runProgram(c.graph, i.args(), ["support"], null, [])), `ambiguous ${c.site}`, "runProgram");
      for (const level of ["answer", "candidates"] as const) {
        const r = runProgramObserved(c.graph, i.args(), ["support"], level, null, i.table([]) as never, i.assignments as never, [], () => true, ["details"]);
        assert.ok(!r.ok);
        assert.equal(refusal(r), `ambiguous ${c.site}`, level);
        assert.equal(observationForm(r.observation), "refusal");
        assert.deepEqual(observationRefusal(r.observation), { reason: r.reason, site: r.site });
        assert.equal(hexOf(r.observation), c.item, `${level}: chapter 12 bytes`);
        assert.ok(!("run" in r), "no run");
      }
      for (const level of ["answer", "candidates", "basis", "replay"] as const) {
        const r = runCalls(i.selection(), i.args(), ["support"], ["details"], level, false, null, i.table([]) as never, i.assignments as never, [], () => true);
        assert.ok(!r.outcome.ok);
        assert.equal(refusal(r.outcome), `ambiguous ${c.site}`, `runCalls ${level}`);
        assert.equal(hexOf(r.outcome.observation), c.item);
        assert.notEqual(r.diagnostic, null, "the call diagnostic survives a semantic refusal");
      }
      for (const level of ["basis", "replay"] as const) {
        const r = runBasis(i.selection(), i.args(), ["support"], ["details"], level, false, null, i.table([]) as never, i.assignments as never, [], () => true);
        assert.equal(refusal(r.outcome), `ambiguous ${c.site}`, `runBasis ${level}`);
        assert.deepEqual([r.basis, r.links], [null, null], "no Basis and no links");
        assert.ok(!r.outcome.ok);
        assert.equal(hexOf(r.outcome.observation), c.item);
      }
      const r = runReplay(i.selection(), i.args(), ["support"], ["details"], "replay", false, null, i.table([]) as never, i.assignments as never, [],
        () => true, emptyContext());
      assert.equal(refusal(r.outcome), `ambiguous ${c.site}`, "runReplay");
      assert.deepEqual([r.basis, r.links, r.record], [null, null, null], "no Basis, links or record");
      assert.ok(!r.outcome.ok);
      assert.equal(hexOf(r.outcome.observation), c.item);
    });
  }

  test("§45 (31,0,1): the four entered calls through the call diagnostic alone", () => {
    const i = uniqueCiteInputs({ left: 31, x: 0, y: 1 });
    const r = runCalls(i.selection(), i.args(), ["support"], ["details"], "replay", false, null, i.table([]) as never, i.assignments as never, [], () => true);
    assert.ok(!r.outcome.ok);
    const t = r.diagnostic!;
    assert.equal(traceEntries(t), 4);
    assert.deepEqual([0, 1, 2, 3].map((k) => traceEntry(t, k).path), [[0], [0, 0], [0, 1], [1]]);
  });

  test("observation comparison at Answer and Candidates: the same refusal is equal; another site, another reason or an empty success differ", () => {
    const observed = (graph: ProgramGraph, i: RetainInputs, level: "answer" | "candidates"): Observation =>
      runProgramObserved(graph, i.args(), ["support"], level, null, i.table([]) as never, i.assignments as never, [], () => true,
        level === "candidates" ? ["details"] : []).observation;
    for (const level of ["answer", "candidates"] as const) {
      const at44 = observed(UNIQUE_GRAPH, uniqueInputs({ left: 31, right: 15 }), level);
      const again44 = observed(UNIQUE_GRAPH, uniqueInputs({ left: 2, right: 3 }), level);
      const at45 = observed(CITE_GRAPH, uniqueCiteInputs({ left: 31, x: 1, y: 0 }), level);
      const empty = observed(UNIQUE_GRAPH, uniqueInputs({ left: 0, right: 15 }), level);
      const m = new ObservationWork();
      assert.equal(compareObservations(at44, again44, level, m), "equal", `${level}: another input, the same reason and site`);
      assert.equal(compareObservations(at44, at45, level, m), "different", `${level}: another site`);
      assert.equal(compareObservations(at44, empty, level, m), "different", `${level}: a successful empty result`);
      assert.equal(compareObservations(empty, at45, level, m), "different");
      assert.equal(compareObservations(at45, null, level, m), "unavailable");
      assert.equal(hexOf(empty), clean(level === "answer" ? answerHex(uniqueModel(0, 15)) : candidatesHex(uniqueModel(0, 15))));
    }
  });

  test("comparison: refusals at different sites and a successful empty result each travel whole in a status report", () => {
    const P = sha(UNIQUE);
    const side = (observation: string): HandSide => ({ expected: P, verdict: "support", support: "details", unit: "citation", actual: P, observation });
    const go = (b: HandSide, bo: string, x: HandSide, xo: string) => {
      const before: SupportSideInput = sideInput(b, received(bo));
      const after: SupportSideInput = sideInput(x, received(xo));
      return compareSupport(before, after);
    };
    const empty = clean(answerHex(uniqueModel(0, 15)));
    const at45 = side(obs.refusal("ambiguous", [["instructions", 1], ["instructions", 0]]));
    const at44 = side(obs.refusal("ambiguous", [["instructions", 0]]));
    const incomplete = refusalItem("incomplete", [["instructions", 0]]);
    const incompleteSide = side(obs.refusal("incomplete", [["instructions", 0]]));
    const success = side(obs.answer(sha(empty)));
    for (const [b, bo, x, xo] of [
      [at44, clean(AMBIGUOUS_44), at45, clean(AMBIGUOUS_45)],
      [at45, clean(AMBIGUOUS_45), at44, clean(AMBIGUOUS_44)],
      [at44, clean(AMBIGUOUS_44), incompleteSide, clean(incomplete)],
      [success, empty, at44, clean(AMBIGUOUS_44)],
      [at45, clean(AMBIGUOUS_45), success, empty],
    ] as const) {
      check(go(b, bo, x, xo), { item: reportHex(b, x, outcome.status()), before: b, after: x, outcome: "status" });
    }
    assert.equal(new Set([clean(AMBIGUOUS_44), clean(AMBIGUOUS_45), clean(incomplete)]).size, 3, "a different site or reason is a different item");
  });
});

// ---------------------------------------------------------------------------------------------
// Two independent demanded instructions: an ambiguous attachment and an incomplete read

const withheldR: Vary = (s) => {
  const answer = pointersAt(R0, "a");
  withhold(s.R!, qPtr(R0, a), answer.resp, answer.bodies);
};
const PARAMS = [decl.param("asked", "relation", ASKED_T), decl.param("available", "relation", WITNESSES_T), decl.param("keys", "relation", KEYS_T)];
const FOUND_INS = decl.ins("found", FOUND);
const SEEN_INS = decl.ins("seen", I_.read("u", "pointers", opd("keys")));
const OUTPUTS = [decl.out("details", DETAILS_T, opd("found", "rows")), decl.out("witnesses", WITNESSES_T, opd("seen", "rows"))];
const twoOf = (first: string, second: string) => clean(program({ params: PARAMS, slots: [decl.slot("u")], instructions: [first, second], outputs: OUTPUTS }));

describe("a separate root: the earlier failing demanded instruction decides", () => {
  /** Run on the two stores with R withheld; route property reads (preflight) and route calls kept apart. */
  function go(root: string) {
    const graph = graphOf(root, []);
    const calls: Call[] = [];
    const reads: string[] = [];
    const table = accordTable(storesOf(withheldR), calls).map((col) => {
      const out: Record<string, unknown> = {};
      for (const k of Object.keys(col)) {
        const v = (col as unknown as Record<string, unknown>)[k];
        if (k === "pins" || k === "lookup" || k === "answer") {
          Object.defineProperty(out, k, { enumerable: true, get() { reads.push(`${String(col.name)}.${k}`); return v; } });
        } else out[k] = v;
      }
      return out;
    });
    const args = [["asked", valueOf(askedHex(askedAt(31)))], ["available", valueOf(availableHex(availableAt(15)))], ["keys", valueOf(keysHex())]] as const;
    const meter = new ProgramWork();
    const r = runProgramContext(graph, args, ["details", "witnesses"], null, table as never, [["u", [0, 1]]], [], () => true, meter);
    return { r, calls, reads, meter };
  }
  test("attachment first: ambiguous at instructions[0]; no request, evidence or delivery for the later read", () => {
    const x = go(twoOf(FOUND_INS, SEEN_INS));
    assert.equal(refusal(x.r), `ambiguous [["instructions",0]]`);
    assert.deepEqual(x.calls, [], "no pins, lookup or answer call");
    assert.equal(x.meter.expressions.attachments, 0);
    assert.deepEqual([x.meter.demands.demands, x.meter.demands.rosters, x.meter.steps], [0, 0, 0], "no demand, roster or step");
    // Preflight still read each demanded read's answer route once per column, before any operation.
    assert.ok(x.reads.length > 0);
  });
  test("read first: incomplete at instructions[0]; the attachment never runs", () => {
    const x = go(twoOf(SEEN_INS, FOUND_INS));
    assert.equal(refusal(x.r), `incomplete [["instructions",0]]`);
    assert.ok(x.calls.some((c) => c.kind === "answer"), "the read asked");
    assert.equal(x.meter.expressions.executed, 0, "no key of the attachment ran");
    assert.equal(x.meter.expressions.attachments, 0);
    // The same route properties were read in preflight in both orders.
    assert.deepEqual(x.reads.filter((k) => k.endsWith(".answer")), go(twoOf(FOUND_INS, SEEN_INS)).reads.filter((k) => k.endsWith(".answer")));
  });
});
