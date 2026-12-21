// Slice 3.40 (docs/alg2/3-40-computed-reads.md): run program bytes §8, where the results of earlier
// instructions supply the keys of later reads. Every expected value is derived by hand first from
// the spec and vectors (./computed-fixture.ts, ./policy-fixture.ts, ./hand.ts); the witness is
// compared against it.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  checkProgram, ProgramWork, programBytes, programCounts, programInstruction, programInterface, programOutput, programPin,
  runArgument, runInstruction, runOperand, runPlan, runProgram, runResult, runResults, runSelection, runSequence, runStepInstruction,
  type CheckProgramResult, type ProgramPlan, type ProgramRun, type RunProgramResult,
} from "../src/program.ts";
import { lowered, PROGRAM_LIMITS, runProgramWith, runSymbolic } from "../src/internal/program.ts";
import { encodeRequest } from "../src/request.ts";
import { ExecutionLimit, FRACTION_BUDGET, Unimplemented, Work } from "../src/restricted.ts";
import { sequenceEntries, sequenceEntry, sequenceStep, sequenceSteps } from "../src/sequence.ts";
import { contributorsAt, inspectStrict, strictDemand, strictMisses, strictRange } from "../src/strict.ts";
import { demandAt } from "../src/demands.ts";
import { checkValues, decodeValue, encodeValue, makeValue, ProgramType, type Value, type ValueType } from "../src/value.ts";
import { LIMITS } from "../src/internal/totals.ts";
import { DEFAULT_SEQUENCE_LIMITS, type SequenceLimits } from "../src/internal/sequence.ts";
import {
  ar, bodyHex, bs, clean, file, hex, int as intHex, J, K, MA, MB, MA_SPEC, MB_SPEC, O1, O1_SPEC, E, E_SPEC, sha, tg, tx, unhex, e, ma, mb, o1,
  type BodySpec, REF_KEY_T, refKey, response, row, pointer, POINTER_T, PROOF_T as PROOF_T_, qHex, HEADER_T,
} from "./hand.ts";
import {
  bodyResp, decl, H_T, hr, I_, I_T, opd, pinOf, pr, program, proofResp, qValue, standalone, store, X,
} from "./policy-fixture.ts";
import {
  AGAIN, BODY, bodyQ, CANDIDATES, callsFor, column, fileEvidence, freshStore, headers, HEADERS, HITS, IDS, incomingQ,
  incomingResp, INSTRUCTIONS, key, KEY_T, keyRow, KEYS, LIMITS_V, listed, M_AT, middle, PROOF, proofQ, proofs, PROOFS, Q, questions, ref, REPORTS, RESPONSES,
  SECTION8, withdrawStore, type Answer, type Call, type Evidence,
} from "./computed-fixture.ts";

// ---------------------------------------------------------------------------------------------
// Published values, by hand

const TABLE: [string, string, number, string][] = [
  ["keys", KEYS, 158, "57905d7cd27cc48b4db935e28fe6bba068eabb2a81449b4be6113576e89e3577"],
  ["hits", HITS, 658, "599dccc16ae1a57e0fe3805c6fb05e6c78d2e02509ef8c71f705ad7bb355c140"],
  ["reports, both", REPORTS, 402, "789c98b39ac1f63441aa92d639ad9f04037b398e470a1670f021235992a4ab99"],
  ["limits", LIMITS_V, 382, "94541c667a64fcfc8b5f96694369674ae349a03cd940442338379d9b2702bca8"],
  ["ids, d", IDS, 111, "1486c930ba7e9997fb352c0c2211eee5bf8ef82b9ceeb6199c353162513a300d"],
  ["bodies, issued, verified, again", HEADERS, 372, "55592ef7bcf9b9917f805eb6fb2fd90079fc719c088dcd8f4d18d641699e59ee"],
  ["proofs", PROOFS, 666, "2d7ce94d7bc1c58860be9f72e9c05d2211111fadd73c0ce007bc9881ba3679e3"],
  ["d with a only", qValue([ma]), 76, "e073e3f7f8b4b663a58d540801a8f61ecf696e7e92ef93f9ca5578551f5ca0a3"],
  ["one header a", headers([ma]), 251, "ee1a487fb36adb7847c9752a8499e5ecdf0af0106dc6bb8d1cd2445484d1ebe8"],
  ["empty d", qValue([]), 41, "9e33819608f6e29b2504c5bb86cc5da9daac19758760cab103b1aff04c7bec6b"],
  ["empty H", headers([]), 130, "aef49b8e9abead844a3a0d56130c2a92154724c3bfd865b05cb1bb20f3cb1948"],
];
const pub = (name: string) => clean(TABLE.find((x) => x[0] === name)![1]);
/** The twelve results in instruction order (§8 table). */
const RESULTS = [KEYS, HITS, REPORTS, LIMITS_V, REPORTS, IDS, HEADERS, PROOFS, HEADERS, HEADERS, IDS, HEADERS].map(clean);

describe("program bytes §8, by hand", () => {
  test("the program: 1,422 octets, its pin, and the eleven instructions of both One and Two", () => {
    const bytes = unhex(SECTION8);
    assert.equal(bytes.length, 1_422);
    assert.equal(sha(bytes), "7d695490646524fc1c9f62ea07bc144127e0bc00e9d93609bb87795210b052aa");
    const hand = INSTRUCTIONS.map(clean);
    assert.deepEqual(middle("one.cbor"), hand);
    assert.deepEqual(middle("two.cbor"), hand);
    // One's prefix: its first two parameters and its slot declaration for maps.
    const one = hex(file("one.cbor"));
    for (const x of [decl.param("report", "value", "06"), decl.param("budget", "value", "06"), decl.slot("maps")]) assert.ok(one.includes(clean(x)));
  });
  test("every item: lengths and digests, before any witness call", () => {
    for (const [name, h, octets, digest] of TABLE) assert.deepEqual([unhex(h).length, sha(h)], [octets, digest], name);
    const cat = (hs: readonly string[]) => hs.map(clean).join("");
    assert.deepEqual([unhex(cat(RESULTS)).length, sha(cat(RESULTS))], [4_378, "2b7c8f06d9e58c55904cfe7a6529821edbd38cf4b3ea658fe92796990fa20294"]);
    assert.deepEqual([unhex(cat(Q)).length, sha(cat(Q))], [613, "870670f49bf1cde0c3e840815efd560f1dd54d467206dc168919940ad884da98"]);
    const pins = Q.map((q) => sha(fileEvidence(q).o));
    assert.deepEqual([unhex(cat(pins)).length, sha(cat(pins))], [192, "f314c27e5af376ed5a6c4c5c44c2e29ee564ec973bfac79c561e572741538c87"]);
    assert.deepEqual([unhex(cat(RESPONSES)).length, sha(cat(RESPONSES))], [2_034, "45b9bff763ed463d83a4e7b264d5437a681c4afea4384da8ba6c14df79d6a6a0"]);
  });
  test("receipts §4: the six questions are numbers 5, 4, 8, 6, 9 and 7; each receipt commits to its hand response", () => {
    const digests = [
      "b5f7656590094f85aa49df2995769d627fcf046720fe687ca6ca359c4b076c39", "5bd8351c7e47bdfcc303f74b70ceab39d53e3ede4f58322316a1f9f0bbe70ff8",
      "5b978ccfd84f051d187f7cdb57509ada8f1a37152d8c4bedb8e33ba15684fcbf", "e6fddfae351146bab3be378fb3c1cd63801ba821aa09db0b885e0e12640cc55b",
      "5a338cf72faf9a4c615ab66554fef437bb78362c998bd2efeaa3a93b0dfb1a78", "e5cff2b8d0f7b15db035ff4cddb18625da7658aec2746dd4722e0c21887fd6f0",
    ];
    assert.deepEqual(Q.map(sha), digests);
    assert.deepEqual(Q.map((q) => unhex(q).length), [125, 130, 89, 89, 90, 90]);
    Q.forEach((q, i) => assert.ok(hex(fileEvidence(q).z).includes(sha(RESPONSES[i]!)), `receipt ${i}`));
    assert.deepEqual(RESPONSES.map((r) => unhex(r).length), [382, 402, 251, 251, 374, 374]);
    // b precedes a by Ref, and the budget key sorts before the measurement key.
    assert.ok(mb < ma);
  });
  test("the counts table: 791 logical octets, 9,335 delivered octets and 32 candidates", () => {
    // Logical: the six distinct questions and the two repeated header questions at again.
    assert.equal(Q.reduce((n, q) => n + unhex(q).length, 0) + unhex(Q[2]!).length + unhex(Q[3]!).length, 791);
    // Delivered: each distinct q, its observation and receipt with one author proof each, its
    // response and each candidate body.
    let octets = 0;
    let candidates = 0;
    Q.forEach((q, i) => {
      const ev = fileEvidence(q);
      octets += unhex(q).length + unhex(RESPONSES[i]!).length + ev.o.length + ev.z.length + ev.po.length + ev.pz.length;
      candidates += 4 + CANDIDATES[i]!.length;
      for (const c of CANDIDATES[i]!) octets += c.length;
    });
    assert.deepEqual([octets, candidates], [9_335, 32]);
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
const refusal = (r: CheckProgramResult | RunProgramResult | { ok: true } | { ok: false; reason: string; site?: unknown }) =>
  r.ok ? "ok" : `${r.reason}${"site" in r ? " " + JSON.stringify(r.site) : ""}`;
const checked = (h: string | Uint8Array, meter = new ProgramWork()): ProgramPlan => {
  const r = checkProgram(typeof h === "string" ? unhex(h) : h, meter);
  assert.ok(r.ok, `program checks: ${refusal(r)}`);
  return r.plan;
};
const check = (h: string) => refusal(checkProgram(unhex(h)));
const site = (section: string, i: number) => JSON.stringify([[section, i]]);
const ran = (r: RunProgramResult): ProgramRun => {
  assert.ok(r.ok, `run succeeds: ${refusal(r)}`);
  return r.run;
};
const out = (r: RunProgramResult) => runResults(ran(r)).map((x) => [x.label, enc(x.value)]);
const executedSet = (run: ProgramRun, n: number) => Array.from({ length: n }, (_, k) => k).filter((k) => runInstruction(run, k).executed);
const valueAt = (run: ProgramRun, k: number) => {
  const x = runInstruction(run, k);
  assert.ok(x.executed, `instruction ${k} ran`);
  return x;
};
const typeHex = (t: ValueType) => {
  const made = makeValue(t, []);
  assert.ok(made.ok);
  return hex(encodeValue(made.value).bytes);
};

const PLAN = checked(SECTION8);
const ARGS: [string, Value][] = [["report", value(ref(o1))], ["budget", value(ref(e))]];
const param = (parameter: number) => ({ kind: "parameter", parameter });
const rows = (instruction: number) => ({ kind: "instruction", instruction, label: "rows" });
const M = (s: ReturnType<typeof withdrawStore>["store"], log: Call[], revision = "02") => column("M", M_AT(revision), s, log);

/** Every answer as committed at Withdraw, at a fresh revision, with chosen changes by request number. */
function answers(revision: string, over: Record<number, Answer> = {}, qs = questions(revision)): Map<string, Answer> {
  const map = new Map<string, Answer>();
  qs.forEach((q, i) => map.set(q, over[i] ?? { committed: RESPONSES[i]!, delivered: RESPONSES[i]!, candidates: CANDIDATES[i]! }));
  return map;
}
const EMPTY_P = clean(proofs([]));
const EMPTY_HEADERS = clean(headers([]));

// ---------------------------------------------------------------------------------------------
// §8: the plan

describe("program bytes §8: the checked plan", () => {
  test("pin, interface and every instruction: operation, index, operands, parameters, checked occurrences and spans", () => {
    const meter = new ProgramWork();
    const plan = checked(SECTION8, meter);
    assert.equal(hex(programPin(plan)), "7d695490646524fc1c9f62ea07bc144127e0bc00e9d93609bb87795210b052aa");
    assert.equal(hex(programBytes(plan)), clean(SECTION8));
    assert.deepEqual(programCounts(plan), { parameters: 2, slots: 1, instructions: 12, outputs: 3 });
    const iface = programInterface(plan);
    assert.deepEqual(iface.parameters.map((p) => [p.name, p.kind]), [["report", "value"], ["budget", "value"]]);
    assert.deepEqual(iface.slots, [{ name: "maps", mode: "indexed" }]);
    assert.deepEqual(iface.outputs.map((o) => o.name), ["found", "signed", "checked"]);
    const ins = Array.from({ length: 12 }, (_, k) => programInstruction(plan, k));
    assert.deepEqual(ins.map((x) => [x.name, x.operation, x.index, x.mode, x.slot]), [
      ["keys", "values", null, null, null], ["hits", "read", "incoming", null, 0], ["reports", "where", null, null, null],
      ["limits", "where", null, null, null], ["both", "match", null, "present", null], ["ids", "project", null, null, null],
      ["bodies", "read", "body", null, 0], ["proofs", "read", "proof", null, 0], ["issued", "where", null, null, null],
      ["verified", "match", null, "present", null], ["d", "project", null, null, null], ["again", "read", "body", null, 0],
    ]);
    assert.deepEqual(ins.map((x) => x.operands), [
      [], [rows(0)], [rows(1)], [rows(1)], [rows(2), rows(3)], [rows(4)], [rows(5)], [rows(5)], [rows(6)], [rows(8), rows(7)], [rows(9)], [rows(10)],
    ]);
    // Only the values item reads value parameters: report in expression 0 and budget in 1.
    assert.deepEqual(ins.map((x) => x.parameters), [[0, 1], [], [], [], [], [], [], [], [], [], [], []]);
    // keys: two records of five; each filter: and, two eq of four and a literal each; both: two
    // keys of three; ids and d: record and a key of three; issued: eq, a key of three and a literal;
    // verified: two tuples of seven.
    assert.deepEqual(ins.map((x) => x.checked), [10, 0, 11, 11, 6, 4, 0, 0, 5, 14, 4, 0]);
    assert.equal(meter.expressions.checked, 65);
    assert.equal(ins.reduce((n, x) => n + x.checked, 0), 65);
    const bytes = programBytes(plan);
    const span = (k: number) => ins[k]!.expressions.map((x) => [x.path, hex(bytes.subarray(x.start, x.end))]);
    assert.deepEqual(span(0), [[[2, 0], clean(keyRow("measurement", "report"))], [[2, 1], clean(keyRow("budget", "budget"))]]);
    assert.deepEqual(span(1), []);
    assert.deepEqual(span(4).map((x) => x[0]), [[3], [4]]);
    // Result types: keys Set of the incoming key, hits the incoming response type, again H.
    assert.equal(typeHex(ins[0]!.result), clean(standalone(ar("0d", KEY_T), "80")));
    assert.equal(typeHex(ins[1]!.result), clean(incomingResp(0, [])));
    assert.equal(typeHex(ins[6]!.result), clean(standalone(H_T, "80")));
    assert.equal(typeHex(ins[7]!.result), EMPTY_P);
    assert.equal(typeHex(ins[10]!.result), clean(standalone(I_T, "80")));
    assert.equal(typeHex(ins[11]!.result), clean(standalone(H_T, "80")));
    assert.deepEqual(programOutput(plan, 2), { name: "checked", type: iface.outputs[2]!.type, operand: rows(11) });
    // Twelve declarations of instructions, sixteen reads allowed; the reads count four.
    assert.equal(meter.checks, 1);
  });
});

// ---------------------------------------------------------------------------------------------
// §8: Withdraw with the file's evidence

describe("program bytes §8: one run at Withdraw", () => {
  test("checked alone: every result, every callback and the counts table", () => {
    const log: Call[] = [];
    const { store: s, evidence } = withdrawStore();
    const meter = new ProgramWork();
    const run = ran(runProgram(PLAN, ARGS, ["checked"], null, [M(s, log)], meter));
    assert.deepEqual(runResults(run).map((x) => [x.label, x.output, enc(x.value)]), [["checked", 2, clean(HEADERS)]]);
    // Requests 0,1 at hits, 2,3 at bodies, 4,5 at proofs; again asks nothing.
    assert.deepEqual(log, [...callsFor("M", Q.slice(0, 2), evidence), ...callsFor("M", Q.slice(2, 4), evidence), ...callsFor("M", Q.slice(4, 6), evidence)]);
    assert.deepEqual(Array.from({ length: 12 }, (_, k) => enc(valueAt(run, k).value)), RESULTS);
    // Instruction 0 spends ten; each filter six per wrong position and eleven per right one; the
    // match twelve, ids eight, issued ten, verified twenty-eight and d eight.
    assert.deepEqual(Array.from({ length: 12 }, (_, k) => valueAt(run, k).occurrences), [10, 0, 34, 34, 12, 8, 0, 0, 10, 28, 8, 0]);
    assert.equal(meter.expressions.executed, 144);
    assert.equal(meter.expressions.checked, 0);
    assert.deepEqual([meter.marked, meter.executed, meter.steps, meter.assemblies], [12, 12, 4, 4]);
    const d = meter.demands;
    const sq = d.sequence;
    assert.deepEqual([sq.uses, sq.useOctets, sq.entries, sq.hits], [8, 791, 6, 2]);
    assert.deepEqual([sq.rowChecks, sq.rowCheckEntries], [3, 12]);
    assert.deepEqual([d.lookups, d.verifications, d.candidates, d.octets, d.demands], [12, 14, 32, 9_335, 6]);
    assert.deepEqual([sq.pins, sq.answers, sq.steps, sq.calls], [6, 6, 4, 1]);
    // The local assembly checks are separate from the three cumulative ones: one per assembly.
    assert.equal(d.implied.checks, 4);
    assert.equal(sq.implied.checks, 3);
    // Retained: twelve instructions with their thirteen operand links, four steps and one result.
    assert.equal(meter.retained, 12 + 13 + 4 + 1);
  });

  test("a traced through again, d, the proof match, ids, both incoming rows, their demands and the two expressions", () => {
    const run = ran(runProgram(PLAN, ARGS, ["checked"], null, [M(withdrawStore().store, [])]));
    const seq = runSequence(run);
    assert.equal(sequenceSteps(seq), 4);
    assert.equal(sequenceEntries(seq), 6);
    assert.deepEqual([0, 1, 2, 3].map((t) => runStepInstruction(run, t)), [1, 6, 7, 11]);
    assert.deepEqual([1, 6, 7, 11].map((k) => valueAt(run, k).step), [0, 1, 2, 3]);
    // Request numbers per step and local demand: 0,1 | 2,3 | 4,5 | 2,3.
    assert.deepEqual([0, 1, 2, 3].map((t) => [0, 1].map((dm) => sequenceEntry(seq, t, dm))), [[0, 1], [2, 3], [4, 5], [2, 3]]);
    assert.deepEqual([0, 1, 2, 3].map((t) => sequenceStep(seq, t).names), [["M"], ["M"], ["M"], ["M"]]);
    // again row 1 is a: its key 1, demand 1, request 3, the same entry as bodies' demand 1.
    const again = valueAt(run, 11).read!;
    assert.deepEqual(contributorsAt(again, 1), [{ demand: 1, row: 0 }]);
    assert.deepEqual(strictRange(again, 1), { start: 1, end: 2 });
    assert.deepEqual(strictDemand(again, 1, 0), { demand: 1, rows: 1 });
    const bodies = valueAt(run, 6).read!;
    assert.equal(demandAt(inspectStrict(again).demands, 1), demandAt(inspectStrict(bodies).demands, 1));
    assert.equal(hex(encodeRequest(demandAt(inspectStrict(again).demands, 1).request)), Q[3]);
    // again's keys are d's rows; d row 1 came from verified row 1.
    assert.equal(runOperand(run, 11, 0), valueAt(run, 10).value);
    assert.deepEqual(valueAt(run, 10).operation!.links(), { kind: "project", contributors: [[0], [1]] });
    // verified: issued row 1 (a's header) matched proofs row 1 (a's proof, request 5).
    const verified = valueAt(run, 9).operation!;
    assert.deepEqual(verified.links(), { kind: "match", mode: "present", decisions: [true, true], kept: [0, 1], groups: [0, 1] });
    assert.deepEqual([verified.group(0), verified.group(1)], [[0], [1]]);
    const proofsRead = valueAt(run, 7).read!;
    assert.deepEqual(contributorsAt(proofsRead, 1), [{ demand: 1, row: 0 }]);
    assert.equal(sequenceEntry(seq, 2, 1), 5);
    assert.equal(runOperand(run, 9, 1), valueAt(run, 7).value);
    // issued kept both headers of bodies; bodies' keys are ids' rows.
    assert.deepEqual(valueAt(run, 8).operation!.links(), { kind: "where", decisions: [true, true], kept: [0, 1] });
    assert.equal(runOperand(run, 6, 0), valueAt(run, 5).value);
    assert.equal(runOperand(run, 7, 0), valueAt(run, 5).value);
    // ids row 1 from both row 1; both: reports row 1 (a at 0) matched limits row 1 (a at 1).
    assert.deepEqual(valueAt(run, 5).operation!.links(), { kind: "project", contributors: [[0], [1]] });
    const both = valueAt(run, 4).operation!;
    assert.deepEqual(both.links(), { kind: "match", mode: "present", decisions: [true, true], kept: [0, 1], groups: [0, 1] });
    assert.deepEqual([both.group(0), both.group(1)], [[0], [1]]);
    // reports kept hits 2 and 3, limits hits 0 and 1; six per wrong position, eleven per right one.
    assert.deepEqual(valueAt(run, 2).operation!.links(), { kind: "where", decisions: [false, false, true, true], kept: [2, 3] });
    assert.deepEqual(valueAt(run, 3).operation!.links(), { kind: "where", decisions: [true, true, false, false], kept: [0, 1] });
    // hits row 3 (a at 0) from demand 1 (measurement, request 1) and row 1 (a at 1) from demand 0 (budget, request 0).
    const hits = valueAt(run, 1).read!;
    assert.deepEqual([0, 1, 2, 3].map((r) => contributorsAt(hits, r)), [[{ demand: 0, row: 0 }], [{ demand: 0, row: 1 }], [{ demand: 1, row: 0 }], [{ demand: 1, row: 1 }]]);
    assert.deepEqual([sequenceEntry(seq, 0, 0), sequenceEntry(seq, 0, 1)], [0, 1]);
    assert.equal(hex(encodeRequest(demandAt(inspectStrict(hits).demands, 1).request)), Q[1]);
    // The keys of hits are keys' rows: row 0 (budget) from expression 1 and row 1 (measurement) from expression 0.
    assert.equal(runOperand(run, 1, 0), valueAt(run, 0).value);
    const keys = valueAt(run, 0).values!;
    assert.deepEqual(keys.links(), { kind: "values", expressions: 2, contributors: [[1], [0]] });
    assert.deepEqual(keys.bindings().map(([n, v]) => [n, enc(v)]), [["budget", clean(ref(e))], ["report", clean(ref(o1))]]);
    assert.equal(valueAt(run, 0).operation, null);
    assert.equal(valueAt(run, 1).values, null);
    assert.equal(runPlan(run), PLAN);
    assert.equal(enc(runArgument(run, 0)), clean(ref(o1)));
  });

  test("selections: found runs 0–5, signed 0–10, checked 0–11; results in declaration order; the pin never changes", () => {
    for (const [selection, ran_, returned, requests] of [
      [["found"], [0, 1, 2, 3, 4, 5], ["found"], 2],
      [["found", "signed"], [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10], ["found", "signed"], 6],
      [["checked"], [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], ["checked"], 6],
      [["checked", "signed", "found"], [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], ["found", "signed", "checked"], 6],
    ] as const) {
      const log: Call[] = [];
      const meter = new ProgramWork();
      const run = ran(runProgram(PLAN, ARGS, selection as unknown as string[], null, [M(withdrawStore().store, log)], meter));
      assert.deepEqual(executedSet(run, 12), ran_, selection.join());
      assert.deepEqual(runSelection(run), returned);
      assert.deepEqual(runResults(run).map((x) => x.label), returned);
      assert.equal(log.filter((c) => c.kind === "answer").length, requests);
      assert.equal(meter.demands.demands, requests);
      assert.equal(hex(programPin(runPlan(run))), "7d695490646524fc1c9f62ea07bc144127e0bc00e9d93609bb87795210b052aa");
    }
    const all = ran(runProgram(PLAN, ARGS, ["checked", "signed", "found"], null, [M(withdrawStore().store, [])]));
    assert.deepEqual(runResults(all).map((x) => enc(x.value)), [clean(IDS), clean(IDS), clean(HEADERS)]);
    assert.deepEqual([runResult(all, 0).output, runResult(all, 2).output], [0, 2]);
  });
});

// ---------------------------------------------------------------------------------------------
// §8: same incoming links, different proofs (fresh evidence at revision 03)

describe("program bytes §8: same incoming links, different proofs", () => {
  const R = "03";
  const q = questions(R);
  const runWith = (over: Record<number, Answer>, selection: string[], log: Call[] = [], meter = new ProgramWork()) => {
    const { store: s, evidence } = freshStore(answers(R, over));
    return { result: runProgram(PLAN, ARGS, selection, null, [M(s, log, R)], meter), evidence };
  };
  const emptyProof = (i: number): Answer => ({ committed: EMPTY_P, delivered: EMPTY_P, candidates: [] });

  test("an empty proof answer for b: d holds a; again reuses request 3 from demand 1 at 6 at its own demand 0", () => {
    const log: Call[] = [];
    const { result, evidence } = runWith({ 4: emptyProof(4) }, ["checked", "signed"], log);
    const run = ran(result);
    assert.deepEqual(runResults(run).map((x) => [x.label, enc(x.value)]), [["signed", pub("d with a only")], ["checked", pub("one header a")]]);
    assert.deepEqual(log, [...callsFor("M", q.slice(0, 2), evidence), ...callsFor("M", q.slice(2, 4), evidence), ...callsFor("M", q.slice(4, 6), evidence)]);
    // issued row 0 (b) has an empty match group; row 1 (a) matches proof row 0.
    const verified = valueAt(run, 9).operation!;
    assert.deepEqual(verified.links(), { kind: "match", mode: "present", decisions: [false, true], kept: [1], groups: [null, 0] });
    assert.deepEqual(enc(valueAt(run, 7).value), clean(proofs([ma])));
    const seq = runSequence(run);
    assert.equal(sequenceEntry(seq, 3, 0), 3);
    assert.equal(sequenceEntry(seq, 1, 1), 3);
    // Fresh positions on the reused header: demand 0 at again, demand 1 at bodies.
    const again = valueAt(run, 11).read!;
    const bodies = valueAt(run, 6).read!;
    assert.deepEqual(contributorsAt(again, 0), [{ demand: 0, row: 0 }]);
    assert.deepEqual(contributorsAt(bodies, 1), [{ demand: 1, row: 0 }]);
    assert.equal(demandAt(inspectStrict(again).demands, 0), demandAt(inspectStrict(bodies).demands, 1));
    assert.deepEqual(strictMisses(valueAt(run, 7).read!), [0]);
  });

  test("both proof answers empty: d is empty and the demanded read at 11 is an executed step on zero keys", () => {
    const log: Call[] = [];
    const meter = new ProgramWork();
    const { result } = runWith({ 4: emptyProof(4), 5: emptyProof(5) }, ["checked"], log, meter);
    const run = ran(result);
    assert.deepEqual(runResults(run).map((x) => enc(x.value)), [pub("empty H")]);
    assert.equal(enc(valueAt(run, 10).value), pub("empty d"));
    const again = valueAt(run, 11);
    assert.equal(again.step, 3);
    assert.equal(sequenceSteps(runSequence(run)), 4);
    assert.equal(inspectStrict(again.read!).rows, 0);
    // Three steps of two new questions: two pins, two answers and four lookups each.
    assert.equal(log.length, 24);
    assert.deepEqual([meter.steps, meter.assemblies, meter.demands.sequence.uses], [4, 4, 6]);
  });

  test("b's proof response withheld: checked or signed refuse at instructions[7] after both questions; found alone succeeds", () => {
    const withheld: Answer = { committed: RESPONSES[4]!, delivered: null, candidates: [] };
    for (const selection of [["checked"], ["signed"], ["found", "signed"], ["checked", "found"]]) {
      const log: Call[] = [];
      const { result, evidence } = runWith({ 4: withheld }, selection, log);
      assert.equal(refusal(result), `incomplete ${site("instructions", 7)}`, selection.join());
      assert.deepEqual(log, [...callsFor("M", q.slice(0, 2), evidence), ...callsFor("M", q.slice(2, 4), evidence), ...callsFor("M", q.slice(4, 6), evidence)]);
    }
    const log: Call[] = [];
    const { result, evidence } = runWith({ 4: withheld }, ["found"], log);
    assert.deepEqual(out(result), [["found", clean(IDS)]]);
    assert.deepEqual(log, callsFor("M", q.slice(0, 2), evidence));
  });

  test("an empty body answer for b, or a withheld one: incomplete at instructions[6] before any proof question", () => {
    for (const body of [
      { committed: EMPTY_HEADERS, delivered: EMPTY_HEADERS, candidates: [] },
      { committed: RESPONSES[2]!, delivered: null, candidates: [] },
    ] satisfies Answer[]) {
      const log: Call[] = [];
      const { result, evidence } = runWith({ 2: body }, ["checked"], log);
      assert.equal(refusal(result), `incomplete ${site("instructions", 6)}`);
      assert.deepEqual(log, [...callsFor("M", q.slice(0, 2), evidence), ...callsFor("M", q.slice(2, 4), evidence)]);
    }
  });

  test("b removed from the budget response only: incomplete at 1 even for found; from both: a passes; both empty: four reads, one asks", () => {
    const budgetA = clean(incomingResp(1, [ma]));
    const log: Call[] = [];
    const { result, evidence } = runWith({ 0: { committed: budgetA, delivered: budgetA, candidates: [MA] } }, ["found"], log);
    assert.equal(refusal(result), `incomplete ${site("instructions", 1)}`);
    assert.deepEqual(log, callsFor("M", q.slice(0, 2), evidence));

    const measureA = clean(incomingResp(0, [ma]));
    const onlyA = { 0: { committed: budgetA, delivered: budgetA, candidates: [MA] }, 1: { committed: measureA, delivered: measureA, candidates: [MA] } };
    const log2: Call[] = [];
    const r2 = runWith(onlyA, ["checked", "signed", "found"], log2);
    assert.deepEqual(out(r2.result), [["found", clean(qValue([ma]))], ["signed", clean(qValue([ma]))], ["checked", pub("one header a")]]);
    assert.deepEqual(log2, [...callsFor("M", q.slice(0, 2), r2.evidence), ...callsFor("M", [q[3]!], r2.evidence), ...callsFor("M", [q[5]!], r2.evidence)]);

    const none = (p: 0 | 1): Answer => ({ committed: clean(incomingResp(p, [])), delivered: clean(incomingResp(p, [])), candidates: [] });
    const log3: Call[] = [];
    const meter = new ProgramWork();
    const r3 = runWith({ 0: none(1), 1: none(0) }, ["checked"], log3, meter);
    const run = ran(r3.result);
    assert.deepEqual(runResults(run).map((x) => enc(x.value)), [pub("empty H")]);
    assert.deepEqual(executedSet(run, 12), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    assert.deepEqual([1, 6, 7, 11].map((k) => valueAt(run, k).step), [0, 1, 2, 3]);
    assert.deepEqual(log3, callsFor("M", q.slice(0, 2), r3.evidence));
    assert.deepEqual([meter.steps, meter.demands.sequence.uses, meter.demands.demands], [4, 2, 2]);
  });

  test("rebinding report and budget: fresh keys on the same plan and meter; the old answers are never reused", () => {
    // Swap the two Refs. The keys are now budget at O1, then measurement at E.
    const budgetAtO1 = clean(qHex("4d", R, "01", null, "incoming", KEY_T, key("budget", o1)));
    const measurementAtE = clean(qHex("4d", R, "01", null, "incoming", KEY_T, key("measurement", e)));
    const empty = clean(response(KEY_T, POINTER_T, []));
    const map = new Map<string, Answer>([
      [budgetAtO1, { committed: empty, delivered: empty, candidates: [] }],
      [measurementAtE, { committed: empty, delivered: empty, candidates: [] }],
    ]);
    const { store: s, evidence } = freshStore(map);
    const log: Call[] = [];
    const meter = new ProgramWork();
    ran(runProgram(PLAN, ARGS, ["checked"], null, [M(withdrawStore().store, [])], meter));
    const run = ran(runProgram(PLAN, [["budget", value(ref(o1))], ["report", value(ref(e))]], ["checked"], null, [M(s, log, R)], meter));
    assert.deepEqual(runResults(run).map((x) => enc(x.value)), [pub("empty H")]);
    assert.deepEqual(log, callsFor("M", [budgetAtO1, measurementAtE], evidence));
    assert.equal(enc(runArgument(run, 0)), clean(ref(e)));
    assert.equal(enc(valueAt(run, 0).value), clean(standalone(ar("0d", KEY_T), ar(key("budget", o1), key("measurement", e)))));
    // Two runs on one meter: the second adds its own two demands only.
    assert.deepEqual([meter.runs, meter.demands.demands, meter.demands.sequence.calls], [2, 8, 2]);
  });
});

// ---------------------------------------------------------------------------------------------
// §8: all first stops

describe("program bytes §8: all first stops, 49 deliveries on one plan", () => {
  const R = "04";
  const q = questions(R);
  const SUBSETS: readonly (readonly string[])[] = [[], [ma], [mb], [ma, mb]];
  type Choice = "withhold" | "empty" | "original";
  const incoming = (p: 0 | 1, subset: readonly string[] | "withhold"): Answer => subset === "withhold"
    ? { committed: clean(incomingResp(p, [ma, mb])), delivered: null, candidates: [] }
    : { committed: clean(incomingResp(p, subset)), delivered: clean(incomingResp(p, subset)), candidates: subset.map((r) => BODY[r]!) };
  const header = (r: string, c: Choice): Answer => c === "withhold"
    ? { committed: clean(headers([r])), delivered: null, candidates: [] }
    : c === "empty" ? { committed: EMPTY_HEADERS, delivered: EMPTY_HEADERS, candidates: [] }
    : { committed: clean(headers([r])), delivered: clean(headers([r])), candidates: [BODY[r]!] };
  const proof = (r: string, c: Choice): Answer => c === "withhold"
    ? { committed: clean(proofs([r])), delivered: null, candidates: [] }
    : c === "empty" ? { committed: EMPTY_P, delivered: EMPTY_P, candidates: [] }
    : { committed: clean(proofs([r])), delivered: clean(proofs([r])), candidates: [BODY[r]!] };
  /** Every assignment of the three choices to the acts of a subset, b before a. */
  const assignments = (acts: readonly string[]): Map<string, Choice>[] => {
    let out: Map<string, Choice>[] = [new Map()];
    for (const r of acts) out = out.flatMap((m) => (["withhold", "empty", "original"] as const).map((c) => new Map(m).set(r, c)));
    return out;
  };
  const byRef = (acts: readonly string[]) => acts.slice().sort();
  const bodyOf = (r: string) => q[r === mb ? 2 : 3]!;
  const proofOf = (r: string) => q[r === mb ? 4 : 5]!;

  test("21 stop at 1, 12 at 6, 7 at 7 and 9 succeed; exact request prefixes, sites and results; no second answer", () => {
    const counts = { at1: 0, at6: 0, at7: 0, ok: 0 };
    const options: (readonly string[] | "withhold")[] = ["withhold", ...SUBSETS];
    for (const budget of options) {
      for (const measurement of options) {
        const map = new Map<string, Answer>([[q[0]!, incoming(1, budget)], [q[1]!, incoming(0, measurement)]]);
        const same = budget !== "withhold" && measurement !== "withhold" && byRef(budget).join() === byRef(measurement).join();
        const acts = same ? byRef(budget as readonly string[]) : [];
        const headerRuns = same ? assignments(acts) : [new Map<string, Choice>()];
        for (const hs of headerRuns) {
          const headed = same && acts.every((r) => hs.get(r) === "original");
          const proofRuns = headed ? assignments(acts) : [new Map<string, Choice>()];
          for (const ps of proofRuns) {
            const m = new Map(map);
            for (const [r, c] of hs) m.set(bodyOf(r), header(r, c));
            for (const [r, c] of ps) m.set(proofOf(r), proof(r, c));
            const { store: s, evidence } = freshStore(m);
            const log: Call[] = [];
            const result = runProgram(PLAN, ARGS, ["checked"], null, [M(s, log, R)]);
            const what = `${JSON.stringify(budget)} ${JSON.stringify(measurement)} ${JSON.stringify([...hs])} ${JSON.stringify([...ps])}`;
            const prefix = [...callsFor("M", q.slice(0, 2), evidence)];
            if (!same) {
              counts.at1 += 1;
              assert.equal(refusal(result), `incomplete ${site("instructions", 1)}`, what);
            } else if (!headed) {
              counts.at6 += 1;
              assert.equal(refusal(result), `incomplete ${site("instructions", 6)}`, what);
              prefix.push(...callsFor("M", acts.map(bodyOf), evidence));
            } else if (acts.some((r) => ps.get(r) === "withhold")) {
              counts.at7 += 1;
              assert.equal(refusal(result), `incomplete ${site("instructions", 7)}`, what);
              prefix.push(...callsFor("M", acts.map(bodyOf), evidence), ...callsFor("M", acts.map(proofOf), evidence));
            } else {
              counts.ok += 1;
              const signed = acts.filter((r) => ps.get(r) === "original");
              const run = ran(result);
              assert.deepEqual(runResults(run).map((x) => enc(x.value)), [clean(headers(signed))], what);
              assert.equal(enc(valueAt(run, 5).value), clean(qValue(acts)), what);
              assert.equal(enc(valueAt(run, 10).value), clean(qValue(signed)), what);
              prefix.push(...callsFor("M", acts.map(bodyOf), evidence), ...callsFor("M", acts.map(proofOf), evidence));
            }
            assert.deepEqual(log, prefix, what);
            // No question is ever answered twice.
            const answered = log.filter((c) => c.kind === "answer").map((c) => c.arg);
            assert.equal(new Set(answered).size, answered.length, what);
          }
        }
      }
    }
    assert.deepEqual(counts, { at1: 21, at6: 12, at7: 7, ok: 9 });
  });
});

// ---------------------------------------------------------------------------------------------
// Programs §2 Inspect, without its parent, under the stipulated authorization

const X_SPEC: BodySpec = { pointers: [["published", tg.bool(true), null]] };
const XB = unhex(bodyHex(X_SPEC));
const x = sha(XB);
const y = sha(unhex(bodyHex({ pointers: [["published", tg.bool(false), null]] })));
const V_ = X.field(X.row, "value");
const MARKER = X.bin("and", X.bin("eq", X.field(V_, "role"), X.literal("02", tx("published"))), X.bin("eq", X.field(V_, "target"), X.literal("0a", tg.bool(true))));
const inspect = (o: { again?: boolean; slot?: string } = {}) => program({
  params: [decl.param("keys", "relation", I_T)],
  slots: [decl.slot("catalog")],
  instructions: [
    decl.ins("body", I_.read("catalog", "body", opd("keys"))),
    decl.ins("seen", I_.project(opd("body", "rows"), X.record(["ref", X.field(V_, "ref")]))),
    decl.ins("pointers", I_.read("catalog", "pointers", opd("seen", "rows"))),
    decl.ins("kept", I_.where(opd("pointers", "rows"), MARKER)),
    decl.ins("marks", I_.project(opd("kept", "rows"), X.record(["ref", X.field(V_, "ref")]))),
    ...(o.again ? [decl.ins("again", I_.read("catalog", "body", opd("keys")))] : []),
  ],
  outputs: [
    decl.out("present", I_T, opd("seen", "rows")),
    decl.out("marked", I_T, opd("marks", "rows")),
    ...(o.again ? [decl.out("copy", H_T, opd("again", "rows"))] : []),
  ],
});
const INSPECT = inspect();
const X_HEADERS = clean(bodyResp([hr(x, X_SPEC)]));
const X_POINTERS = clean(response(REF_KEY_T, POINTER_T, [row(refKey(x), pointer(null, 0, x, "published", tg.bool(true)))]));
const EMPTY_POINTERS = clean(response(REF_KEY_T, POINTER_T, []));
interface Cat { readonly source: string; readonly revision: string; readonly cutoffs?: readonly (readonly [number, bigint, boolean])[]; readonly at?: bigint | null }
const catQ = (c: Cat, index: string, r: string) => clean(qHex(c.source, c.revision, "01", c.at ?? null, index, REF_KEY_T, refKey(r), c.cutoffs ?? []));
const C1: Cat = { source: "43", revision: "01" };
/** A catalog column: body(x) is x's header, body(y) a covered miss, pointers(x) as given. */
function catalog(name: string, c: Cat, log: Call[], o: { pointers?: "withhold" | "supply"; qual?: string; pointerQual?: string } = {}) {
  const s = store();
  const evidence = new Map<string, Evidence>();
  evidence.set(catQ(c, "body", x), listed(s, catQ(c, "body", x), X_HEADERS, X_HEADERS, [XB], o.qual));
  evidence.set(catQ(c, "body", y), listed(s, catQ(c, "body", y), EMPTY_HEADERS, EMPTY_HEADERS, [], o.qual));
  if (o.pointers !== undefined) {
    const pq = catQ(c, "pointers", x);
    evidence.set(pq, listed(s, pq, X_POINTERS, o.pointers === "withhold" ? null : X_POINTERS, o.pointers === "withhold" ? [] : [XB], o.pointerQual ?? o.qual));
  }
  const col = { ...column(name, { source: c.source, revision: c.revision, boundary: "01" }, s, log), cutoffs: c.cutoffs ?? [] };
  return { col, evidence };
}
const KEYS_XY = () => value(qValue([x, y]));

describe("programs §2 Inspect: a computed read on the rows of an earlier projection", () => {
  const plan = checked(INSPECT);
  const bodyQs = [x, y].sort().map((r) => catQ(C1, "body", r));

  test("present: 0,1 only; marked or both: incomplete at instructions[2]; with pointers(x): both; empty keys: zero requests", () => {
    const log: Call[] = [];
    const a = catalog("C", C1, log, { pointers: "withhold" });
    const r1 = ran(runProgram(plan, [["keys", KEYS_XY()]], ["present"], null, [a.col]));
    assert.deepEqual(runResults(r1).map((v) => [v.label, enc(v.value)]), [["present", clean(qValue([x]))]]);
    assert.deepEqual(executedSet(r1, 5), [0, 1]);
    assert.deepEqual(log, callsFor("C", bodyQs, a.evidence));
    // The hit and the covered miss: one row from demand 0 or 1, the other demand a completed miss.
    const body = valueAt(r1, 0).read!;
    const hitDemand = bodyQs.indexOf(catQ(C1, "body", x));
    assert.deepEqual(contributorsAt(body, 0), [{ demand: hitDemand, row: 0 }]);
    assert.deepEqual(strictMisses(body), [1 - hitDemand]);
    for (const selection of [["marked"], ["marked", "present"]]) {
      const l: Call[] = [];
      const c = catalog("C", C1, l, { pointers: "withhold" });
      assert.equal(refusal(runProgram(plan, [["keys", KEYS_XY()]], selection, null, [c.col])), `incomplete ${site("instructions", 2)}`);
      assert.deepEqual(l, [...callsFor("C", bodyQs, c.evidence), ...callsFor("C", [catQ(C1, "pointers", x)], c.evidence)]);
    }
    const l2: Call[] = [];
    const c2 = catalog("C", C1, l2, { pointers: "supply" });
    const both = runProgram(plan, [["keys", KEYS_XY()]], ["marked", "present"], null, [c2.col]);
    assert.deepEqual(out(both), [["present", clean(qValue([x]))], ["marked", clean(qValue([x]))]]);
    assert.deepEqual(executedSet(ran(both), 5), [0, 1, 2, 3, 4]);
    const l3: Call[] = [];
    const meter = new ProgramWork();
    const empty = runProgram(plan, [["keys", value(qValue([]))]], ["marked", "present"], null, [catalog("C", C1, l3).col], meter);
    assert.deepEqual(out(empty), [["present", clean(qValue([]))], ["marked", clean(qValue([]))]]);
    assert.deepEqual([l3.length, meter.steps, meter.assemblies, meter.demands.demands], [0, 2, 2, 0]);
  });

  test("a read on parameter keys after a pure instruction reuses the first read's entries", () => {
    const plan2 = checked(inspect({ again: true }));
    const log: Call[] = [];
    const c = catalog("C", C1, log, { pointers: "supply" });
    const meter = new ProgramWork();
    const run = ran(runProgram(plan2, [["keys", KEYS_XY()]], ["copy", "marked"], null, [c.col], meter));
    assert.deepEqual(runResults(run).map((v) => [v.label, enc(v.value)]), [["marked", clean(qValue([x]))], ["copy", X_HEADERS]]);
    assert.deepEqual(log, [...callsFor("C", bodyQs, c.evidence), ...callsFor("C", [catQ(C1, "pointers", x)], c.evidence)]);
    const seq = runSequence(run);
    assert.deepEqual([0, 1, 2].map((t) => runStepInstruction(run, t)), [0, 2, 5]);
    assert.deepEqual([sequenceEntry(seq, 2, 0), sequenceEntry(seq, 2, 1)], [0, 1]);
    assert.deepEqual([meter.demands.sequence.uses, meter.demands.sequence.hits, meter.demands.demands], [5, 2, 3]);
  });

  test("two columns in both orders: equal contributors and one completed miss per column; different names at equal coordinates", () => {
    const C2: Cat = { source: "44", revision: "01" };
    for (const order of [["C", "D"], ["D", "C"]]) {
      const log: Call[] = [];
      const cols = { C: catalog("C", C1, log, { pointers: "supply" }), D: catalog("D", C2, log, { pointers: "supply" }) };
      const run = ran(runProgram(plan, [["keys", KEYS_XY()]], ["marked"], null, order.map((n) => cols[n as "C" | "D"].col)));
      assert.deepEqual(runResults(run).map((v) => enc(v.value)), [clean(qValue([x]))]);
      const body = valueAt(run, 0).read!;
      assert.deepEqual(inspectStrict(body).names, order);
      // Demand i × 2 + j for key i and column j. x's two contributors; y misses in both columns.
      const xi = [x, y].sort().indexOf(x);
      assert.deepEqual(contributorsAt(body, 0), [{ demand: xi * 2, row: 0 }, { demand: xi * 2 + 1, row: 0 }]);
      assert.deepEqual(strictMisses(body), [(1 - xi) * 2, (1 - xi) * 2 + 1]);
      const pointers = valueAt(run, 2).read!;
      assert.deepEqual(contributorsAt(pointers, 0), [{ demand: 0, row: 0 }, { demand: 1, row: 0 }]);
      assert.deepEqual(sequenceStep(runSequence(run), 1).names, order);
    }
    // Two names at the same coordinates: the same q bytes, separate entries, each route asked.
    const log: Call[] = [];
    const twin = [catalog("C", C1, log, { pointers: "supply" }), catalog("C2", C1, log, { pointers: "supply" })];
    const meter = new ProgramWork();
    const run = ran(runProgram(plan, [["keys", KEYS_XY()]], ["marked"], null, twin.map((t) => t.col), meter));
    assert.deepEqual(runResults(run).map((v) => enc(v.value)), [clean(qValue([x]))]);
    assert.deepEqual(log.filter((c) => c.kind === "answer").map((c) => c.route), ["C", "C2", "C", "C2", "C", "C2"]);
    assert.equal(sequenceEntries(runSequence(run)), 6);
    assert.deepEqual(inspectStrict(valueAt(run, 0).read!).names, ["C", "C2"]);
  });

  test("an inventory disagreement across reads refuses at the computed read, in either order of qualifications", () => {
    for (const [first, second] of [["01", "02"], ["02", "01"]] as const) {
      const log: Call[] = [];
      const c = catalog("C", C1, log, { pointers: "supply", qual: first, pointerQual: second });
      assert.equal(refusal(runProgram(plan, [["keys", KEYS_XY()]], ["marked"], null, [c.col])), `incomplete ${site("instructions", 2)}`);
    }
    const c = catalog("C", C1, [], { pointers: "supply", qual: "02", pointerQual: "02" });
    assert.equal(refusal(runProgram(plan, [["keys", KEYS_XY()]], ["marked"], null, [c.col])), "ok");
  });

  test("a cutoff and an effective time reach the computed read's question", () => {
    const cut: Cat = { source: "43", revision: "01", cutoffs: [[3, 0n, true]], at: 7n };
    const log: Call[] = [];
    const c = catalog("C", cut, log, { pointers: "supply" });
    const run = ran(runProgram(plan, [["keys", KEYS_XY()]], ["marked"], 7n, [c.col]));
    assert.deepEqual(runResults(run).map((v) => enc(v.value)), [clean(qValue([x]))]);
    const pq = catQ(cut, "pointers", x);
    assert.ok(pq.includes(clean(ar(ar("03", "00", "f5")) + "07")));
    assert.deepEqual(log.filter((l) => l.kind === "answer").map((l) => l.arg), [...[x, y].sort().map((r) => catQ(cut, "body", r)), pq]);
    assert.equal(hex(encodeRequest(demandAt(inspectStrict(valueAt(run, 2).read!).demands, 0).request)), pq);
  });

  test("a changed route and changed earlier replies during callbacks change nothing", () => {
    const log: Call[] = [];
    const c = catalog("C", C1, log, { pointers: "supply" });
    const col = c.col as { -readonly [K in keyof typeof c.col]: (typeof c.col)[K] };
    const replies: { response: Uint8Array | null; candidates: Uint8Array[] }[] = [];
    const answer = col.answer!;
    col.answer = (qq) => {
      const r = answer(qq) as { response: Uint8Array | null; candidates: readonly Uint8Array[] };
      const reply = { response: r.response === null ? null : r.response.slice(), candidates: r.candidates.map((b) => b.slice()) };
      replies.push(reply);
      return reply;
    };
    const pins = col.pins;
    col.pins = (qq) => {
      // At the computed read's first callback, corrupt the first read's replies and replace every route.
      if (replies.length === 2) {
        for (const p of replies) {
          p.response?.fill(0);
          for (const b of p.candidates) b.fill(0);
          p.candidates.length = 0;
        }
        col.answer = () => { throw new Error("a replaced answer route was called"); };
        col.pins = () => { throw new Error("a replaced pins route was called"); };
        col.lookup = () => { throw new Error("a replaced lookup route was called"); };
      }
      return pins(qq);
    };
    const run = ran(runProgram(plan, [["keys", KEYS_XY()]], ["marked", "present"], null, [col]));
    assert.deepEqual(runResults(run).map((v) => enc(v.value)), [clean(qValue([x])), clean(qValue([x]))]);
    assert.equal(enc(valueAt(run, 0).value), X_HEADERS);
    assert.equal(replies.length, 3);
    assert.deepEqual(log.map((l) => l.kind), ["pins", "pins", "answer", "answer", "lookup", "lookup", "lookup", "lookup", "pins", "answer", "lookup", "lookup"]);
  });
});

// ---------------------------------------------------------------------------------------------
// Which conflict wins across a computed read (coverage §12)

describe("a symbolic identity conflict between an earlier answer and a candidate on a failed computed read", () => {
  const P_T = ar("0d", ar("0e", ar(ar(tx("key"), REF_KEY_T), ar(tx("value"), POINTER_T))));
  const sym = (separate: boolean) => program({
    params: [decl.param("keys", "relation", I_T)],
    slots: [decl.slot("s")],
    instructions: [
      decl.ins("body", I_.read("s", "body", opd("keys"))),
      decl.ins("skip", I_.where(opd("body", "rows"), X.literal("00", "f5"))),
      decl.ins("seen", I_.project(opd("body", "rows"), X.record(["ref", X.field(V_, "ref")]))),
      ...(separate ? [decl.ins("proof", I_.read("s", "proof", opd("keys")))] : []),
      decl.ins("pointers", I_.read("s", "pointers", opd("seen", "rows"))),
    ],
    outputs: [
      decl.out("out", P_T, opd("pointers", "rows")),
      ...(separate ? [decl.out("signed", ar("0d", ar("0e", ar(ar(tx("key"), REF_KEY_T), ar(tx("value"), PROOF_T_)))), opd("proof", "rows"))] : []),
    ],
  });
  const Bbody = unhex(bodyHex({ pointers: [["other", tg.bool(true), null]] }));
  const L: Cat = { source: "4c", revision: "01" };
  const MIRROR: Cat = { source: "4d", revision: "09" };
  /** L withholds pointers(x) and supplies B; Mirror answers it. Both hold x's header. */
  function slot(log: Call[], separate: boolean) {
    const sl = store();
    const sm = store();
    listed(sl, catQ(L, "body", x), X_HEADERS, X_HEADERS, [XB]);
    listed(sm, catQ(MIRROR, "body", x), X_HEADERS, X_HEADERS, [XB]);
    listed(sl, catQ(L, "pointers", x), X_POINTERS, null, [Bbody]);
    listed(sm, catQ(MIRROR, "pointers", x), X_POINTERS, X_POINTERS, [XB]);
    if (separate) {
      // A third failure: no pin, no response and no candidates for proof(x) at both.
      for (const [s, c] of [[sl, L], [sm, MIRROR]] as const) {
        s.pins.set(catQ(c, "proof", x), () => []);
        s.answers.set(catQ(c, "proof", x), () => ({ response: null, candidates: [] }));
      }
    }
    return { L: column("L", { ...L, boundary: "01" }, sl, log), MIRROR: column("Mirror", { ...MIRROR, boundary: "01" }, sm, log) };
  }
  const identify = (ref: Uint8Array) => (hex(ref) === sha(Bbody) ? unhex(x) : ref);
  const KX = () => value(qValue([x]));

  test("identity-conflict at instructions[4], the original site, in both column orders; incomplete with real addresses", () => {
    const plan = checked(sym(false));
    for (const order of [["L", "MIRROR"], ["MIRROR", "L"]] as const) {
      const log: Call[] = [];
      const cols = slot(log, false);
      const columns = order.map((n) => cols[n]);
      assert.equal(refusal(runSymbolic(plan, [["keys", KX()]], ["out"], null, columns, identify)), `identity-conflict ${site("instructions", 3)}`, order.join());
      // Mirror's evidence was reached too: both pointers questions were asked and looked up.
      assert.equal(log.filter((c) => c.kind === "answer").length, 4);
      assert.equal(log.filter((c) => c.kind === "lookup").length, 8);
      assert.equal(refusal(runProgram(plan, [["keys", KX()]], ["out"], null, order.map((n) => slot([], false)[n]))), `incomplete ${site("instructions", 3)}`);
    }
    // A symbolic run that passes still returns no handle.
    const ok = runSymbolic(plan, [["keys", KX()]], ["out"], null, [slot([], false).MIRROR], identify);
    assert.deepEqual(ok, { ok: true });
  });

  test("a separate demanded failure ahead of it refuses first, and the later question is never asked", () => {
    const plan = checked(sym(true));
    const log: Call[] = [];
    const cols = slot(log, true);
    assert.equal(refusal(runSymbolic(plan, [["keys", KX()]], ["out", "signed"], null, [cols.L, cols.MIRROR], identify)), `incomplete ${site("instructions", 3)}`);
    assert.ok(log.every((c) => !c.arg.includes(clean(tx("pointers")))), "no pointers question");
    assert.equal(log.filter((c) => c.kind === "answer").length, 4);
  });
});

// ---------------------------------------------------------------------------------------------
// Checks before binding: values items and read key schemas

const REF_ROW = ar("0e", ar(ar(tx("ref"), "06")));
const valuesOf = (rowT: string, rows: readonly string[]) => ar(tx("values"), rowT, ar(...rows));
/** Value parameter r (a Ref) and relation q; one values instruction "v" then the given instructions. */
const withValues = (v: string, more: readonly string[] = [], outputs = [decl.out("o", I_T, opd("v", "rows"))], slots: string[] = []) => program({
  params: [decl.param("r", "value", "06"), decl.param("q", "relation", I_T)],
  slots,
  instructions: [decl.ins("v", v), ...more],
  outputs,
});
const REC_R = X.record(["ref", X.param("r")]);

describe("values in a program", () => {
  test("expression spans at [2,i], checked occurrences and referenced value parameters; duplicate rows coalesce", () => {
    const plan = checked(withValues(valuesOf(REF_ROW, [REC_R, REC_R])));
    const ins = programInstruction(plan, 0);
    assert.deepEqual([ins.operation, ins.operands, ins.parameters, ins.checked], ["values", [], [0], 4]);
    const bytes = programBytes(plan);
    assert.deepEqual(ins.expressions.map((x) => [x.path, hex(bytes.subarray(x.start, x.end))]), [[[2, 0], clean(REC_R)], [[2, 1], clean(REC_R)]]);
    const run = ran(runProgram(plan, [["r", value(ref(x))], ["q", value(qValue([]))]], ["o"], null, []));
    assert.deepEqual(runResults(run).map((v) => enc(v.value)), [clean(qValue([x]))]);
    const v = valueAt(run, 0);
    assert.equal(v.occurrences, 4);
    assert.deepEqual(v.values!.links(), { kind: "values", expressions: 2, contributors: [[0, 1]] });
    assert.deepEqual(v.values!.contributors(0), [0, 1]);
  });

  test("empty values: a typed empty result and no execution; a tuple row", () => {
    const plan = checked(withValues(valuesOf(REF_ROW, [])));
    const meter = new ProgramWork();
    const run = ran(runProgram(plan, [["r", value(ref(x))], ["q", value(qValue([]))]], ["o"], null, [], meter));
    assert.deepEqual(runResults(run).map((v) => enc(v.value)), [clean(qValue([]))]);
    assert.equal(meter.expressions.executed, 0);
    assert.deepEqual(programInstruction(plan, 0).parameters, []);
    const TUP = ar("0f", ar("06", "00"));
    const tuplePlan = checked(withValues(valuesOf(TUP, [X.tuple(X.param("r"), X.literal("00", "f5"))]), [], [decl.out("o", ar("0d", TUP), opd("v", "rows"))]));
    const t = ran(runProgram(tuplePlan, [["r", value(ref(x))], ["q", value(qValue([]))]], ["o"], null, []));
    assert.deepEqual(runResults(t).map((v) => enc(v.value)), [clean(standalone(ar("0d", TUP), ar(ar(bs(x), "f5"))))]);
  });

  test("no current row, a bad last expression, a relation as a value, and a binder colliding with a later instruction", () => {
    assert.equal(check(withValues(valuesOf(REF_ROW, [X.record(["ref", X.field(X.row, "ref")])]))), `invalid-program ${site("instructions", 0)}`);
    assert.equal(check(withValues(valuesOf(REF_ROW, [REC_R, X.record(["ref", X.literal("00", "f5")])]))), `invalid-program ${site("instructions", 0)}`);
    assert.equal(check(withValues(valuesOf(REF_ROW, [X.record(["ref", X.param("q")])]))), `invalid-program ${site("instructions", 0)}`);
    // A binder named like a later instruction; the same binder name elsewhere passes.
    const binder = (name: string) => valuesOf(ar("0e", ar(ar(tx("b"), "00"))), [X.record(["b", X.kase(X.none("00"), X.literal("00", "f5"), name, X.local(name))])]);
    const later = [decl.ins("later", I_.where(opd("q"), X.literal("00", "f5")))];
    const outB = [decl.out("o", ar("0d", ar("0e", ar(ar(tx("b"), "00")))), opd("v", "rows"))];
    assert.equal(check(withValues(binder("later"), later, outB)), `invalid-program ${site("instructions", 0)}`);
    assert.equal(check(withValues(binder("other"), later, outB)), "ok");
    // A later deferred form cannot hide an earlier fault; a deferred form first stops. Slice 3.59
    // checks union, so the pending walk was the stop; slice 3.61 (docs/alg2/3-61-reach.md) checks walk,
    // so a pending probe was the stop; slice 3.64 (docs/alg2/3-64-ready.md) checks probe, so no
    // instruction stops now: the malformed probe first is a fault at its own position, and only a
    // batch slot, declared before every instruction, still stopped first. Slice 3.65
    // (docs/alg2/3-65-census.md) checks batch slots, so the faulty values after one is found at its
    // own position. A union first lets the later fault decide.
    const walk = ar(tx("probe"), opd("q"), opd("q"));
    const union = ar(tx("union"), opd("q"), opd("q"));
    assert.equal(check(withValues(valuesOf(REF_ROW, [X.row]), [decl.ins("u", walk)])), `invalid-program ${site("instructions", 0)}`);
    assert.equal(refusal(checkProgram(unhex(program({ params: [decl.param("q", "relation", I_T)], instructions: [decl.ins("u", walk), decl.ins("v", valuesOf(REF_ROW, [X.row]))], outputs: [decl.out("o", I_T, opd("q"))] })))),
      `invalid-program ${site("instructions", 0)}`);
    assert.equal(refusal(checkProgram(unhex(program({ params: [decl.param("q", "relation", I_T)], slots: [decl.slot("b", "batch")], instructions: [decl.ins("v", valuesOf(REF_ROW, [X.row]))], outputs: [decl.out("o", I_T, opd("q"))] })))),
      `invalid-program ${site("instructions", 0)}`);
    assert.equal(check(withValues(valuesOf(REF_ROW, [X.row]), [decl.ins("u", union)])), `invalid-program ${site("instructions", 0)}`);
    assert.equal(refusal(checkProgram(unhex(program({ params: [decl.param("q", "relation", I_T)], instructions: [decl.ins("u", union), decl.ins("v", valuesOf(REF_ROW, [X.row]))], outputs: [decl.out("o", I_T, opd("q"))] })))),
      `invalid-program ${site("instructions", 1)}`);
  });

  test("a read's exact key schema: a body result used directly fails even unused and with no data; its projected Ref passes", () => {
    const reads = (keys: string, used: boolean) => program({
      params: [decl.param("q", "relation", I_T)], slots: [decl.slot("s")],
      instructions: [
        decl.ins("h", I_.read("s", "body", opd("q"))),
        decl.ins("p", I_.project(opd("h", "rows"), X.record(["ref", X.field(V_, "ref")]))),
        decl.ins("again", I_.read("s", "body", keys)),
      ],
      outputs: [decl.out("o", H_T, opd(used ? "again" : "h", "rows"))],
    });
    for (const used of [true, false]) {
      assert.equal(check(reads(opd("h", "rows"), used)), `invalid-program ${site("instructions", 2)}`);
      assert.equal(check(reads(opd("p", "rows"), used)), "ok");
    }
    // A values row with the wrong field name, and one with the right schema.
    const wrong = withValues(valuesOf(ar("0e", ar(ar(tx("id"), "06"))), [X.record(["id", X.param("r")])]),
      [decl.ins("h", I_.read("s", "body", opd("v", "rows")))], [decl.out("o", I_T, opd("q"))], [decl.slot("s")]);
    assert.equal(check(wrong), `invalid-program ${site("instructions", 1)}`);
    const right = withValues(valuesOf(REF_ROW, [REC_R]), [decl.ins("h", I_.read("s", "body", opd("v", "rows")))], [decl.out("o", I_T, opd("q"))], [decl.slot("s")]);
    assert.equal(check(right), "ok");
  });
});

// ---------------------------------------------------------------------------------------------
// Limits: exact fits and one over

const seqLimits = (o: Partial<typeof LIMITS> & { useOctets?: number; uses?: number }): SequenceLimits => ({
  joint: { ...LIMITS, ...o },
  useOctets: o.useOctets ?? DEFAULT_SEQUENCE_LIMITS.useOctets,
  ...(o.uses === undefined ? {} : { uses: o.uses }),
});
/** §8 at Withdraw selecting checked under lowered sequence limits. */
const section8 = (limits: SequenceLimits, log: Call[] = [], meter = new ProgramWork()) =>
  runProgramWith(PLAN, ARGS, ["checked"], null, [M(withdrawStore().store, log)], meter, PROGRAM_LIMITS, limits);
const FIRST_THREE = () => {
  const { evidence } = withdrawStore();
  return [...callsFor("M", Q.slice(0, 2), evidence), ...callsFor("M", Q.slice(2, 4), evidence), ...callsFor("M", Q.slice(4, 6), evidence)];
};

describe("limits across the reads of one run", () => {
  test("sixteen read declarations fit, unused ones included; seventeen stop the check", () => {
    const reads = (n: number) => program({
      params: [decl.param("q", "relation", I_T)], slots: [decl.slot("s")],
      instructions: Array.from({ length: n }, (_, i) => decl.ins(`r${i}`, I_.read("s", "body", opd("q")))),
      outputs: [decl.out("o", I_T, opd("q"))],
    });
    assert.equal(check(reads(16)), "ok");
    assert.throws(() => checkProgram(unhex(reads(17))), ExecutionLimit);
    assert.throws(() => checkProgram(unhex(reads(17))), /16 reads/);
  });

  test("slot entries apart from uses: each demanded read counts the slot width, computed and empty ones included", () => {
    // 16 reads, the first on parameter keys and each later one on the previous projection.
    const chain = (reads: number) => {
      const ins: string[] = [decl.ins("r0", I_.read("s", "body", opd("q")))];
      for (let i = 1; i < reads; i += 1) {
        ins.push(decl.ins(`p${i}`, I_.project(opd(`r${i - 1}`, "rows"), X.record(["ref", X.field(V_, "ref")]))));
        ins.push(decl.ins(`r${i}`, I_.read("s", "body", opd(`p${i}`, "rows"))));
      }
      return program({ params: [decl.param("q", "relation", I_T)], slots: [decl.slot("s")], instructions: ins, outputs: [decl.out("o", H_T, opd(`r${reads - 1}`, "rows"))] });
    };
    const plan = checked(chain(16));
    const columns = (n: number, log: Call[]) => Array.from({ length: n }, (_, j) => column(`c${j}`, { source: hex(Uint8Array.of(j)), revision: "01", boundary: "01" }, store(), log, true));
    // Empty keys: no use at all, yet 16 × 64 = 1,024 slot entries fit and 16 × 65 stop before any callback.
    const meter = new ProgramWork();
    assert.equal(refusal(runProgram(plan, [["q", value(qValue([]))]], ["o"], null, columns(64, []), meter)), "ok");
    assert.deepEqual([meter.steps, meter.demands.sequence.uses], [16, 0]);
    const log: Call[] = [];
    assert.throws(() => runProgram(plan, [["q", value(qValue([]))]], ["o"], null, columns(65, log)), /1024 slot entries/);
    assert.deepEqual(log, []);
  });

  test("cumulative uses: eight fit; seven stop at again before it can reuse anything", () => {
    assert.equal(refusal(section8(seqLimits({ uses: 8 }))), "ok");
    const log: Call[] = [];
    assert.throws(() => section8(seqLimits({ uses: 7 }), log), /more than 7 uses/);
    assert.deepEqual(log, FIRST_THREE());
  });

  test("logical question octets: 791 fit; 790 stop at again's second question", () => {
    const meter = new ProgramWork();
    assert.equal(refusal(section8(seqLimits({ useOctets: 791 }), [], meter)), "ok");
    assert.equal(meter.demands.sequence.useOctets, 791);
    const log: Call[] = [];
    assert.throws(() => section8(seqLimits({ useOctets: 790 }), log), /790 octets of questions/);
    assert.deepEqual(log, FIRST_THREE());
  });

  test("candidates: 32 fit, 31 stop; delivered octets: 9,335 fit, 9,334 stop", () => {
    assert.equal(refusal(section8(seqLimits({ candidates: 32 }))), "ok");
    assert.throws(() => section8(seqLimits({ candidates: 31 })), /31 candidates/);
    assert.equal(refusal(section8(seqLimits({ octets: 9_335 }))), "ok");
    assert.throws(() => section8(seqLimits({ octets: 9_334 })), /9334 octets/);
  });

  test("five distinct demands stop before the first proof pin; six fit", () => {
    assert.equal(refusal(section8(seqLimits({ demands: 6 }))), "ok");
    const log: Call[] = [];
    assert.throws(() => section8(seqLimits({ demands: 5 }), log), /5 demands/);
    const { evidence } = withdrawStore();
    assert.deepEqual(log, [...callsFor("M", Q.slice(0, 2), evidence), ...callsFor("M", Q.slice(2, 4), evidence)]);
  });

  test("a computed read first and a parameter read later: two uses fit; with one the later use is reserved first", () => {
    const mix = program({
      params: [decl.param("r", "value", "06"), decl.param("keys", "relation", I_T)], slots: [decl.slot("s")],
      instructions: [
        decl.ins("v", valuesOf(REF_ROW, [REC_R])),
        decl.ins("computed", I_.read("s", "body", opd("v", "rows"))),
        decl.ins("direct", I_.read("s", "body", opd("keys"))),
      ],
      outputs: [decl.out("c", H_T, opd("computed", "rows")), decl.out("p", H_T, opd("direct", "rows"))],
    });
    const plan = checked(mix);
    const args: [string, Value][] = [["r", value(ref(x))], ["keys", value(qValue([y]))]];
    const go = (uses: number, selection: string[], log: Call[]) =>
      runProgramWith(plan, args, selection, null, [catalog("C", C1, log).col], new ProgramWork(), PROGRAM_LIMITS, seqLimits({ uses }));
    const log2: Call[] = [];
    assert.equal(refusal(go(2, ["c", "p"], log2)), "ok");
    assert.equal(log2.filter((c) => c.kind === "answer").length, 2);
    const log1: Call[] = [];
    assert.throws(() => go(1, ["c", "p"], log1), /more than 1 uses/);
    assert.deepEqual(log1, []);
    for (const one of [["c"], ["p"]]) assert.equal(refusal(go(1, one, [])), "ok");
  });

  test("the fraction allowance is shared by the reads of one run: exact fit, and one over stops in the second read", () => {
    const two = program({
      params: [decl.param("k1", "relation", I_T), decl.param("k2", "relation", I_T)], slots: [decl.slot("s")],
      instructions: [decl.ins("h1", I_.read("s", "body", opd("k1"))), decl.ins("h2", I_.read("s", "body", opd("k2")))],
      outputs: [decl.out("one", H_T, opd("h1", "rows")), decl.out("two", H_T, opd("h2", "rows"))],
    });
    const plan = checked(two);
    const c = { source: "52", revision: "01" };
    const slotFor = (log: Call[]) => {
      const s = store();
      listed(s, catQ(c, "body", o1), clean(bodyResp([hr(o1, O1_SPEC)])), clean(bodyResp([hr(o1, O1_SPEC)])), [O1]);
      listed(s, catQ(c, "body", e), clean(bodyResp([hr(e, E_SPEC)])), clean(bodyResp([hr(e, E_SPEC)])), [E]);
      return [column("R", { ...c, boundary: "01" }, s, log)];
    };
    const args = (): [string, Value][] => [["k1", value(qValue([o1]))], ["k2", value(qValue([e]))]];
    // The fraction units of each read, measured once on fresh meters.
    const spent = (selection: string[]) => {
      const m = new ProgramWork();
      ran(runProgram(plan, args(), selection, null, slotFor([]), m));
      return m.work.fractions;
    };
    const first = spent(["one"]);
    const both = spent(["one", "two"]);
    assert.ok(first > 0 && both > first, `${first} ${both}`);
    // A meter with exactly `both` units left fits; one unit fewer stops in the second read.
    const meter = (left: number) => {
      const m = new ProgramWork();
      Work.chargeFraction(m.work, FRACTION_BUDGET - left, 1);
      return m;
    };
    assert.equal(refusal(runProgram(plan, args(), ["one", "two"], null, slotFor([]), meter(both))), "ok");
    const log: Call[] = [];
    assert.throws(() => runProgram(plan, args(), ["one", "two"], null, slotFor(log), meter(both - 1)), /fraction/);
    assert.ok(log.some((l) => l.kind === "answer" && l.arg === catQ(c, "body", e)), "the second read was reached");
  });
});

// ---------------------------------------------------------------------------------------------
// Order of execution: a stop between reads

describe("an instruction between two reads", () => {
  // y/1 against 1/y: 1,025 × 1,025 octet width units in each cross product, a Number comparison stop.
  const big = 2n ** 8192n;
  const NUM = (n: bigint, d: bigint) => standalone("01", ar(intHex(n), intHex(d)));
  const stops = program({
    params: [decl.param("keys", "relation", I_T), decl.param("p", "value", "01"), decl.param("q", "value", "01")],
    slots: [decl.slot("s")],
    instructions: [
      decl.ins("body", I_.read("s", "body", opd("keys"))),
      decl.ins("stop", I_.where(opd("body", "rows"), X.bin("lt", X.param("p"), X.param("q")))),
      decl.ins("seen", I_.project(opd("stop", "rows"), X.record(["ref", X.field(V_, "ref")]))),
      decl.ins("late", I_.read("s", "pointers", opd("seen", "rows"))),
      decl.ins("direct", I_.project(opd("body", "rows"), X.record(["ref", X.field(V_, "ref")]))),
      decl.ins("safe", I_.read("s", "pointers", opd("direct", "rows"))),
    ],
    outputs: [decl.out("late", ar("0d", ar("0e", ar(ar(tx("key"), REF_KEY_T), ar(tx("value"), POINTER_T)))), opd("late", "rows")),
      decl.out("safe", ar("0d", ar("0e", ar(ar(tx("key"), REF_KEY_T), ar(tx("value"), POINTER_T)))), opd("safe", "rows"))],
  });
  const plan = checked(stops);
  const args = (): [string, Value][] => [["keys", value(qValue([x]))], ["p", value(NUM(big, 1n))], ["q", value(NUM(1n, big))]];

  test("a demanded stop permits no later callback; left undemanded, the later read runs", () => {
    const log: Call[] = [];
    const c = catalog("C", C1, log, { pointers: "supply" });
    assert.throws(() => runProgram(plan, args(), ["late"], null, [c.col]), ExecutionLimit);
    assert.deepEqual(log, callsFor("C", [catQ(C1, "body", x)], c.evidence));
    const log2: Call[] = [];
    const c2 = catalog("C", C1, log2, { pointers: "supply" });
    const run = ran(runProgram(plan, args(), ["safe"], null, [c2.col]));
    assert.deepEqual(executedSet(run, 6), [0, 4, 5]);
    assert.deepEqual(log2, [...callsFor("C", [catQ(C1, "body", x)], c2.evidence), ...callsFor("C", [catQ(C1, "pointers", x)], c2.evidence)]);
  });
});

// ---------------------------------------------------------------------------------------------
// Host behavior: nested and repeated runs, thrown errors, copies, handles and positions

describe("host behavior across computed reads", () => {
  test("a nested run inside a callback of a computed read, on the same meter, stays independent", () => {
    const meter = new ProgramWork();
    const outer = withdrawStore();
    const log: Call[] = [];
    let inner: ProgramRun | null = null;
    const col = M(outer.store, log);
    const pins = col.pins;
    (col as { pins: typeof pins }).pins = (q) => {
      // At again's absence, nest at the first proof question instead (a computed read).
      if (inner === null && hex(encodeRequest(q)) === Q[4]) inner = ran(runProgram(PLAN, ARGS, ["found"], null, [M(withdrawStore().store, [])], meter));
      return pins(q);
    };
    const run = ran(runProgram(PLAN, ARGS, ["checked"], null, [col], meter));
    assert.deepEqual(runResults(run).map((v) => enc(v.value)), [clean(HEADERS)]);
    assert.ok(inner !== null);
    assert.deepEqual(runResults(inner!).map((v) => enc(v.value)), [clean(IDS)]);
    assert.deepEqual(log, FIRST_THREE());
    assert.deepEqual([meter.runs, meter.demands.demands, meter.demands.sequence.calls], [2, 8, 2]);
    assert.equal(sequenceEntries(runSequence(run)), 6);
    assert.equal(sequenceEntries(runSequence(inner!)), 2);
  });

  test("a thrown error at a computed read propagates with no run; the same plan and meter then run cleanly", () => {
    const meter = new ProgramWork();
    const s = withdrawStore();
    s.store.answers.set(Q[5]!, () => { throw new Error("boom at proof a"); });
    assert.throws(() => runProgram(PLAN, ARGS, ["checked"], null, [M(s.store, [])], meter), /boom at proof a/);
    assert.equal(refusal(runProgram(PLAN, ARGS, ["checked"], null, [M(withdrawStore().store, [])], meter)), "ok");
    assert.equal(meter.runRefusals, 0);
  });

  test("inspected copies, forged handles and bad positions", () => {
    const run = ran(runProgram(PLAN, ARGS, ["checked"], null, [M(withdrawStore().store, [])]));
    const ins = programInstruction(PLAN, 0);
    (ins.expressions[0]!.path as number[]).push(9);
    (ins.parameters as number[]).length = 0;
    assert.deepEqual(programInstruction(PLAN, 0).expressions[0]!.path, [2, 0]);
    assert.deepEqual(programInstruction(PLAN, 0).parameters, [0, 1]);
    const links = valueAt(run, 0).values!.links();
    links.contributors[0]!.push(7);
    assert.deepEqual(valueAt(run, 0).values!.links().contributors, [[1], [0]]);
    const results = runResults(run);
    results.length = 0;
    assert.equal(runResults(run).length, 1);
    for (const forged of [{}, Object.create(Object.getPrototypeOf(run)), null]) {
      assert.throws(() => runInstruction(forged as ProgramRun, 0), TypeError);
      assert.throws(() => runSequence(forged as ProgramRun), TypeError);
    }
    assert.throws(() => runProgram({} as ProgramPlan, ARGS, ["checked"], null, []), TypeError);
    assert.throws(() => runInstruction(run, 12), RangeError);
    assert.throws(() => runInstruction(run, -1), RangeError);
    assert.throws(() => runStepInstruction(run, 4), RangeError);
    assert.throws(() => runOperand(run, 0, 0), RangeError);
    assert.throws(() => runOperand(run, 9, 2), RangeError);
    assert.throws(() => programInstruction(PLAN, 12), RangeError);
    assert.throws(() => sequenceEntry(runSequence(run), 3, 2), RangeError);
    assert.throws(() => valueAt(run, 0).values!.contributors(2), RangeError);
  });

  test("answer functions are required for any demanded read, even on empty computed keys; none without a demanded read", () => {
    const keysOut = program({
      params: [decl.param("keys", "relation", I_T)], slots: [decl.slot("catalog")],
      instructions: [decl.ins("body", I_.read("catalog", "body", opd("keys")))],
      outputs: [decl.out("asked", I_T, opd("keys")), decl.out("h", H_T, opd("body", "rows"))],
    });
    const noAnswer = (log: Call[]) => {
      const { answer: _unused, ...rest } = catalog("C", C1, log, { pointers: "supply" }).col;
      return rest as ReturnType<typeof column>;
    };
    const log: Call[] = [];
    assert.throws(() => runProgram(checked(INSPECT), [["keys", value(qValue([]))]], ["marked"], null, [noAnswer(log)]), TypeError);
    assert.throws(() => runProgram(checked(keysOut), [["keys", value(qValue([]))]], ["h"], null, [noAnswer(log)]), TypeError);
    assert.deepEqual(log, []);
    assert.equal(refusal(runProgram(checked(keysOut), [["keys", value(qValue([]))]], ["asked"], null, [noAnswer(log)])), "ok");
  });

  test("a skipped instruction stays skipped; a run selecting found keeps no later step", () => {
    const run = ran(runProgram(PLAN, ARGS, ["found"], null, [M(withdrawStore().store, [])]));
    for (const k of [6, 7, 8, 9, 10, 11]) assert.deepEqual(runInstruction(run, k), { executed: false });
    assert.equal(sequenceSteps(runSequence(run)), 1);
    assert.throws(() => runOperand(run, 6, 0), RangeError);
  });
});

// ---------------------------------------------------------------------------------------------
// Small named faults: each runs alone green here and red on its disposable mutant

describe("small named faults", () => {
  const withdraw = (selection: string[], log: Call[] = [], meter = new ProgramWork()) =>
    runProgram(PLAN, ARGS, selection, null, [M(withdrawStore().store, log)], meter);
  const fresh3 = (over: Record<number, Answer>, selection: string[], log: Call[] = []) =>
    runProgram(PLAN, ARGS, selection, null, [M(freshStore(answers("05", over)).store, log, "05")]);

  // Values
  test("fault: a current row inside values", () => {
    assert.equal(check(withValues(valuesOf(REF_ROW, [X.record(["ref", X.field(X.row, "ref")])]))), `invalid-program ${site("instructions", 0)}`);
  });
  test("fault: ignoring a bad final values expression", () => {
    assert.equal(check(withValues(valuesOf(REF_ROW, [REC_R, X.record(["ref", X.literal("00", "f5")])]))), `invalid-program ${site("instructions", 0)}`);
  });
  test("fault: dropping a repeated values contributor", () => {
    const run = ran(runProgram(checked(withValues(valuesOf(REF_ROW, [REC_R, REC_R]))), [["r", value(ref(x))], ["q", value(qValue([]))]], ["o"], null, []));
    assert.deepEqual(valueAt(run, 0).values!.links().contributors, [[0, 1]]);
  });
  test("fault: sorted row numbers reported as expression positions", () => {
    const rowsOf = (r: string) => X.record(["ref", X.literal("06", bs(r))]);
    const run = ran(runProgram(checked(withValues(valuesOf(REF_ROW, [rowsOf(ma), rowsOf(mb)]))), [["r", value(ref(x))], ["q", value(qValue([]))]], ["o"], null, []));
    // b sorts first and came from expression 1.
    assert.deepEqual(valueAt(run, 0).values!.links().contributors, [[1], [0]]);
  });

  // Reads
  test("fault: accepting the wrong key schema on an unused read", () => {
    const unused = program({
      params: [decl.param("q", "relation", I_T)], slots: [decl.slot("s")],
      instructions: [decl.ins("h", I_.read("s", "body", opd("q"))), decl.ins("again", I_.read("s", "proof", opd("h", "rows")))],
      outputs: [decl.out("o", I_T, opd("q"))],
    });
    assert.equal(check(unused), `invalid-program ${site("instructions", 1)}`);
  });
  test("fault: reading parameter keys in place of computed ones", () => {
    const log: Call[] = [];
    const c = catalog("C", C1, log, { pointers: "supply" });
    ran(runProgram(checked(INSPECT), [["keys", KEYS_XY()]], ["marked"], null, [c.col]));
    assert.deepEqual(log.filter((l) => l.kind === "answer").map((l) => l.arg).slice(2), [catQ(C1, "pointers", x)]);
  });
  test("fault: skipping a read on empty keys", () => {
    const run = ran(runProgram(checked(INSPECT), [["keys", value(qValue([]))]], ["marked"], null, [catalog("C", C1, []).col]));
    assert.deepEqual([valueAt(run, 0).step, valueAt(run, 2).step, sequenceSteps(runSequence(run))], [0, 1, 2]);
  });
  test("fault: demanding every declared read", () => {
    const log: Call[] = [];
    const run = ran(withdraw(["found"], log));
    assert.deepEqual(executedSet(run, 12), [0, 1, 2, 3, 4, 5]);
    assert.equal(log.length, 8);
  });
  test("fault: asking a later question before an intervening operation stops", () => {
    const big = 2n ** 8192n;
    const NUM = (n: bigint, d: bigint) => standalone("01", ar(intHex(n), intHex(d)));
    // The stop is demanded but the later read does not depend on it: declaration order alone forbids the question.
    const plan = checked(program({
      params: [decl.param("keys", "relation", I_T), decl.param("p", "value", "01"), decl.param("q", "value", "01")], slots: [decl.slot("s")],
      instructions: [
        decl.ins("body", I_.read("s", "body", opd("keys"))),
        decl.ins("stop", I_.where(opd("body", "rows"), X.bin("lt", X.param("p"), X.param("q")))),
        decl.ins("seen", I_.project(opd("body", "rows"), X.record(["ref", X.field(V_, "ref")]))),
        decl.ins("late", I_.read("s", "pointers", opd("seen", "rows"))),
      ],
      outputs: [decl.out("o", H_T, opd("stop", "rows")),
        decl.out("l", ar("0d", ar("0e", ar(ar(tx("key"), REF_KEY_T), ar(tx("value"), POINTER_T)))), opd("late", "rows"))],
    }));
    const log: Call[] = [];
    assert.throws(() => runProgram(plan, [["keys", value(qValue([x]))], ["p", value(NUM(big, 1n))], ["q", value(NUM(1n, big))]], ["o", "l"], null,
      [catalog("C", C1, log, { pointers: "supply" }).col]), ExecutionLimit);
    assert.equal(log.filter((l) => l.kind === "answer").length, 1);
  });

  // Reuse
  test("fault: answering a body question from an incoming candidate", () => {
    // b's header response arrives without its own body; only the incoming answers delivered b.
    assert.equal(refusal(fresh3({ 2: { committed: RESPONSES[2]!, delivered: RESPONSES[2]!, candidates: [] } }, ["checked"])), `incomplete ${site("instructions", 6)}`);
  });
  test("fault: indexing reuse by local position", () => {
    const seq = runSequence(ran(withdraw(["checked"])));
    assert.deepEqual([0, 1, 2, 3].map((t) => [0, 1].map((dm) => sequenceEntry(seq, t, dm))), [[0, 1], [2, 3], [4, 5], [2, 3]]);
  });
  test("fault: losing a second use", () => {
    const run = ran(withdraw(["checked"]));
    assert.deepEqual([sequenceEntry(runSequence(run), 3, 1), inspectStrict(valueAt(run, 11).read!).rows], [3, 2]);
    assert.equal(enc(valueAt(run, 11).value), clean(HEADERS));
  });
  test("fault: merging equal coordinates across names", () => {
    const log: Call[] = [];
    const twin = [catalog("C", C1, log, { pointers: "supply" }), catalog("C2", C1, log, { pointers: "supply" })];
    const run = ran(runProgram(checked(INSPECT), [["keys", KEYS_XY()]], ["marked"], null, twin.map((t) => t.col)));
    assert.equal(sequenceEntries(runSequence(run)), 6);
    assert.deepEqual(log.filter((c) => c.kind === "answer").map((c) => c.route), ["C", "C2", "C", "C2", "C", "C2"]);
  });
  test("fault: repeating a callback for an equal computed question", () => {
    const log: Call[] = [];
    ran(withdraw(["checked"], log));
    assert.equal(log.length, 24);
  });

  // Comparison across steps
  test("fault: restarting inventory at a computed read", () => {
    const c = catalog("C", C1, [], { pointers: "supply", qual: "01", pointerQual: "02" });
    assert.equal(refusal(runProgram(checked(INSPECT), [["keys", KEYS_XY()]], ["marked"], null, [c.col])), `incomplete ${site("instructions", 2)}`);
  });
  test("fault: restarting identity at a computed read", () => {
    const Bbody = unhex(bodyHex({ pointers: [["other", tg.bool(true), null]] }));
    const s = store();
    listed(s, catQ(C1, "body", x), X_HEADERS, X_HEADERS, [XB]);
    listed(s, catQ(C1, "pointers", x), X_POINTERS, null, [Bbody]);
    const identify = (r: Uint8Array) => (hex(r) === sha(Bbody) ? unhex(x) : r);
    const plan = checked(INSPECT);
    assert.equal(refusal(runSymbolic(plan, [["keys", value(qValue([x]))]], ["marked"], null, [column("C", { ...C1, boundary: "01" }, s, [])], identify)),
      `identity-conflict ${site("instructions", 2)}`);
  });
  test("fault: checking implied rows only within each step", () => {
    assert.equal(refusal(fresh3({ 2: { committed: EMPTY_HEADERS, delivered: EMPTY_HEADERS, candidates: [] } }, ["checked"])), `incomplete ${site("instructions", 6)}`);
  });
  test("fault: giving incomplete priority over a reached conflict", () => {
    const Bbody = unhex(bodyHex({ pointers: [["other", tg.bool(true), null]] }));
    const s = store();
    listed(s, catQ(C1, "body", x), X_HEADERS, X_HEADERS, [XB]);
    listed(s, catQ(C1, "pointers", x), X_POINTERS, null, [Bbody]);
    const identify = (r: Uint8Array) => (hex(r) === sha(Bbody) ? unhex(x) : r);
    // The computed read both fails and reaches the conflict.
    assert.equal(refusal(runSymbolic(checked(INSPECT), [["keys", value(qValue([x]))]], ["marked"], null, [column("C", { ...C1, boundary: "01" }, s, [])], identify)),
      `identity-conflict ${site("instructions", 2)}`);
  });
  test("fault: reporting the compressed step ordinal", () => {
    assert.equal(refusal(fresh3({ 4: { committed: RESPONSES[4]!, delivered: null, candidates: [] } }, ["checked"])), `incomplete ${site("instructions", 7)}`);
  });

  // One allowance across reads
  test("fault: resetting the logical use allowance between reads", () => {
    assert.throws(() => section8(seqLimits({ uses: 7 })), ExecutionLimit);
  });
  test("fault: resetting the logical question octet allowance between reads", () => {
    assert.throws(() => section8(seqLimits({ useOctets: 790 })), ExecutionLimit);
  });
  test("fault: resetting the delivered octet allowance between reads", () => {
    assert.throws(() => section8(seqLimits({ octets: 9_334 })), ExecutionLimit);
  });
  test("fault: resetting the fraction allowance between reads", () => {
    const two = checked(program({
      params: [decl.param("k1", "relation", I_T), decl.param("k2", "relation", I_T)], slots: [decl.slot("s")],
      instructions: [decl.ins("h1", I_.read("s", "body", opd("k1"))), decl.ins("h2", I_.read("s", "body", opd("k2")))],
      outputs: [decl.out("one", H_T, opd("h1", "rows")), decl.out("two", H_T, opd("h2", "rows"))],
    }));
    const c = { source: "52", revision: "01" };
    const slotFor = () => {
      const s = store();
      listed(s, catQ(c, "body", o1), clean(bodyResp([hr(o1, O1_SPEC)])), clean(bodyResp([hr(o1, O1_SPEC)])), [O1]);
      listed(s, catQ(c, "body", e), clean(bodyResp([hr(e, E_SPEC)])), clean(bodyResp([hr(e, E_SPEC)])), [E]);
      return [column("R", { ...c, boundary: "01" }, s, [])];
    };
    const args = (): [string, Value][] => [["k1", value(qValue([o1]))], ["k2", value(qValue([e]))]];
    const m0 = new ProgramWork();
    ran(runProgram(two, args(), ["one", "two"], null, slotFor(), m0));
    const m = new ProgramWork();
    Work.chargeFraction(m.work, FRACTION_BUDGET - m0.work.fractions + 1, 1);
    assert.throws(() => runProgram(two, args(), ["one", "two"], null, slotFor(), m), ExecutionLimit);
  });
});

test("a caller cannot seal invented steps or open an unfinished program comparison", async () => {
  const sessions = await import("../src/internal/session.ts");
  const decisions = await import("../src/internal/decisions.ts");
  const demands = await import("../src/demands.ts");
  const sequences = await import("../src/sequence.ts");
  assert.equal("SequenceSession" in sessions || "Stepper" in decisions, false);
  assert.equal("provideDemands" in sessions || "provideSequence" in sessions, false);
  const impostor = Symbol("program execution");
  const meter = new ProgramWork().demands;
  assert.throws(() => sequences.sealProgramSequence(impostor, { entries: 73, steps: [] }), TypeError);
  assert.throws(() => demands.programStepSealer(impostor), TypeError);
  assert.throws(() => sessions.beginSequence(impostor, null, [], 0, 0, new Set(), 0, meter, null, DEFAULT_SEQUENCE_LIMITS), TypeError);
  const trap = new Proxy([], { get() { assert.fail("read columns"); } });
  assert.throws(() => decisions.startSequence(impostor, null, trap, 0, 0, new Set(), 0, meter, null, DEFAULT_SEQUENCE_LIMITS), TypeError);
});

test("a checked values type may need one more node for the empty key Set", () => {
  // The type alone fits. Wrapping this as a genuine Value would take 65,537 nodes.
  const row = { kind: "tuple", items: new Array(65_534).fill({ kind: "bool" }) };
  const checked = checkValues(["values", row, []], []);
  assert.ok(checked.ok);
  assert.throws(() => ProgramType.ofValues(checked.values).emptySet(), ExecutionLimit);
});

test("a read checks an inferred key schema without expanding it into a new type", () => {
  const projections = Array.from({ length: 10 }, (_, i) =>
    decl.ins("p" + i, I_.project(i ? opd("p" + (i - 1), "rows") : opd("q"), X.tuple(X.row, X.row))));
  const bytes = program({
    params: [decl.param("q", "relation", I_T)], slots: [decl.slot("s")],
    instructions: [...projections, decl.ins("h", I_.read("s", "body", opd("p9", "rows")))],
    outputs: [decl.out("o", I_T, opd("q"))],
  });
  const meter = new ProgramWork();
  assert.equal(refusal(checkProgram(unhex(bytes), meter)), `invalid-program ${site("instructions", 10)}`);
  // The inferred type has 3 × 2^10 nodes. Only the explicit parameter and the
  // bounded key schema need constructing before rejecting this unused read.
  assert.ok(meter.value.typeNodes < 32);
});
