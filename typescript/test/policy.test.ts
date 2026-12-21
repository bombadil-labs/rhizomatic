// Slice 3.39 (docs/alg2/3-39-policy.md): run the pinned lab policy from its bytes. One checked
// program item (spec/alg2/11 §§1–3 and 6, 09 §4) and one authorized run (09 §§4–5) over one
// indexed slot of 3.24 columns, with the lab cases of vectors/alg2/lab-authority.md §§1–3 and
// program bytes §§1–7.
//
// Every program, argument, result, request, response, receipt, observation and proof below is
// assembled by the hand encoder and signer of ./hand.ts and ./policy-fixture.ts, or read from the
// committed vector files. The first describe block checks each published length, digest and file
// against those hand bytes before any witness call. Expected instructions, steps, request numbers,
// counts and sites are derived by hand from the vectors, in the comments beside each check. Every
// callback is keyed: it accepts only its listed inputs, records its route and exact argument and
// throws on anything else. An armed column throws on any call at all.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { demandAt } from "../src/demands.ts";
import { encodeRequest } from "../src/request.ts";
import { rowEvidence } from "../src/response.ts";
import { ExecutionLimit } from "../src/restricted.ts";
import { sequenceEntry, sequenceStep, sequenceSteps } from "../src/sequence.ts";
import { contributorsAt, inspectStrict, strictMisses } from "../src/strict.ts";
import {
  checkProgramOperation, decodeValue, encodeValue, ExpressionWork, makeProgramContext, makeValue, ProgramType, Value, type ValueType,
} from "../src/value.ts";
import {
  checkProgram, programBytes, programCounts, programInstruction, programInterface, programOutput, programPin, ProgramPlan, ProgramWork,
  runArgument, runInstruction, runOperand, runPlan, runProgram, runResult, runResults, runSelection, runSequence, runStepInstruction,
  type CheckProgramResult, type RunProgramResult,
} from "../src/program.ts";
import * as internalProgram from "../src/internal/program.ts";
import { checkProgramWith, lowered, PROGRAM_LIMITS } from "../src/internal/program.ts";
import {
  a, A, A_SPEC, ar, b, B, B_SPEC, bs, C, clean, hex, J, K, O1, o1, O1_PROOF, O1_SPEC, P as PROOF_P, P2, PROOF_T, Q as PROOF_Q, REF_KEY_T,
  rec, sha, tx, unhex, withdrawalEvidence,
} from "./hand.ts";
import {
  bodyQ, bodyResp, column, decl, gValue, hr, I_, I_T, LAB, M_PREDICATE, offer, OK_FIELD, OK_R, OK_T, opd, pinOf, policy, pr, program,
  PROGRAM_P, PROGRAM_Q, proofQ, proofResp, qValue, rosterValue, standalone, store, support, verdicts, V_T, W_T, X, H_T,
  type Call, type Store,
} from "./policy-fixture.ts";

// ---------------------------------------------------------------------------------------------
// Published values, by hand

const REFS = [1, 2, 3].map((i) => sha(LAB(`roster-${i}.cbor`))) as [string, string, string];
const [r1, r2, r3] = REFS;
const G = { 1: gValue(r1, "01", [K]), 2: gValue(r2, "02", [K]), 3: gValue(r3, "03", []) } as const;
const QO1 = qValue([o1]);
const H_O1 = bodyResp([hr(o1, O1_SPEC)]);
const P_O1 = proofResp([pr(o1, O1_PROOF, K)]);
const EMPTY_H = bodyResp([]);
const EMPTY_P = proofResp([]);
const PROOF_SET_T = ar("0d", rec(["key", REF_KEY_T], ["value", PROOF_T]));
const HEADER_T_ = rec(["author", "07"], ["authored", ar("0b", "04")], ["generation", "01"], ["lower", ar("0b", "04")], ["profile", "02"], ["ref", "06"], ["upper", ar("0b", "04")]);
const POLICY = policy();
const FORK = policy({ predicate: X.not(M_PREDICATE) });
const EXTENDED = policy({ extended: true });

const TABLE: [string, string, number, string][] = [
  ["P", PROGRAM_P, 110, "f8c0de9410e071966b4d0fb0fd937bc92b032d2be8bf9e081eecc229082050cd"],
  ["Q", PROGRAM_Q, 115, "9c35d83042ac093f87eb57ff85ae652f237d29f673125041d646e4b6e544400e"],
  ["P, true row", standalone(OK_T, ar(ar("f5"))), 42, "1b53d802eddd57cfadaffcee12dc65373f8a8b2fd5b492d2d4beba7daa9e1a60"],
  ["Q, false row", standalone(OK_T, ar(ar("f4"))), 42, "ecee467be6b5395939a7b343aec6ee7ed8bac5294fc2f16fe897505f93593190"],
  ["Either, empty", standalone(OK_T, "80"), 40, "d306b45d927a551308f6bc2346146c94947aea6fb07989a752257744a94521d5"],
  ["policy", POLICY, 937, "97116c2bcbc7016808448dcfc632ed418e0fcf3a2c613a8acd96c4eac8dbab18"],
  ["q", QO1, 76, "c26a41e1ac98cd3d711705b13818f9710ac7e347f6b2667318c050bdb3ce5bb0"],
  ["g at 01", G[1], 227, "4ce955a6f45b62dbbec0602aeb52d58bada06d35bb3d5f4983383e58ad03a682"],
  ["g at 02", G[2], 227, "4458cde4b0b24bdb0e5ae7d249d3bdb965e8e4b14a266c2bf9e62f2d922a5d6d"],
  ["g at 03", G[3], 193, "f13c9bb785fc095c883756ba5df8ee1df236004b9f4b22e3d537a95b40d851d1"],
  ["h and v, also m at 01 and 02", H_O1, 251, "618e7d0ecd2a2ca8dd05e9589847b7a4eca09fb370eec9c50c1f88c3fea43f88"],
  ["p", P_O1, 374, "d9d55ea4b1fc8854c94047afa9dcde55b4714cad850b3f0d7545d089cbf79b4f"],
  ["m at 03", EMPTY_H, 130, "aef49b8e9abead844a3a0d56130c2a92154724c3bfd865b05cb1bb20f3cb1948"],
  ["d, verdicts at 01 and 02", verdicts([o1]), 179, "35d20855b5ce250bc23c48c561e0c9d48328cca7bfe7181cdf529d5996cd93fc"],
  ["w, support at 01", support([o1], r1), 223, "83307787589c55e3bc56cfcc02a2868cb573ff94a15bc35d26f966aae7649004"],
  ["w, support at 02", support([o1], r2), 223, "10ce1b3e4b1e52c500b2b1e938b0f5b2143c96c0a64eac68175dca8e506d3729"],
  ["d at 03", verdicts([]), 106, "7327c8aa7647f2749b059a06fbb2e937dba22ec3af6de1a73c317c463df4ad9f"],
  ["w at 03", support([], r3), 116, "4424edad257ec94c1e8fdf4b538a19c5ee7709547c3bb9aa7d1fbf15370e58d3"],
  ["fork", FORK, 942, "798d44bf44d15e4f31a2c96e34c0b4f5492b8273fd985c22e765e80ced99ea97"],
  ["fork support at 03", support([o1], r3), 223, "f0a2bae064d41faf0bd77e506ef82d2ed3d7a6a5c1c916f9d58b01207a59e3b2"],
  ["extended", EXTENDED, 1_216, "45188720f356eeec0cc13096a79c9d3862a35f65802178e8b198f5421d072bc5"],
];
const pub = (name: string) => clean(TABLE.find((x) => x[0] === name)![1]);

/** The R column at Withdraw: source 52, revision 01, boundary 01 (coverage §6 questions 0 and 1). */
const R_COORDS = { source: "52", revision: "01", boundary: "01" };
const Q0 = clean(bodyQ("52", "01", o1));
const Q1 = clean(proofQ("52", "01", o1));
const FILE = withdrawalEvidence();
const receiptOf = (ob: Uint8Array) => FILE.receipts.get(hex(ob.subarray(ob.length - 33, ob.length - 1)))!;

describe("program bytes §7 and lab authority §1, by hand", () => {
  test("every published length and digest, before any witness call", () => {
    for (const [name, h, octets, digest] of TABLE) assert.deepEqual([unhex(h).length, sha(h)], [octets, digest], name);
  });
  test("the hand policy is the committed file; each roster file carries its hand roster value", () => {
    assert.equal(hex(LAB("policy.cbor")), clean(POLICY));
    assert.deepEqual(REFS, [
      "63b230fe3afca759d655f9119245e0001ced22a1a809be9317b02b24bdb9269a",
      "d928c2ada6341284eb4d0b59cf3fa430447a31ed75b86bc0c35a802f1e08d181",
      "a2783e4d6dc3b8d5d897984ea6b267edf975e468c66d95958302e1054700fb81",
    ]);
    for (const [i, e, m, n, total] of [[1, "01", [K], 170, 282], [2, "02", [K], 170, 282], [3, "03", [], 136, 248]] as const) {
      const v = clean(rosterValue(e, m));
      assert.equal(unhex(v).length, n);
      assert.equal(LAB(`roster-${i}.cbor`).length, total);
      assert.ok(hex(LAB(`roster-${i}.cbor`)).includes(v), `roster ${i}`);
    }
  });
  test("the file holds R's coverage of questions 0 and 1 at Withdraw; 2,944 delivered octets by hand", () => {
    // Per question: q, J's observation and K's receipt with one author proof each, the strict
    // response and the one candidate O1.
    let octets = 0;
    for (const [q, resp] of [[Q0, H_O1], [Q1, P_O1]] as const) {
      const ob = FILE.observations.get(q)!;
      const z = receiptOf(ob);
      octets += unhex(q).length + unhex(resp).length + O1.length + ob.length + z.length + FILE.proofs.get(sha(ob))!.length + FILE.proofs.get(sha(z))!.length;
    }
    assert.equal(octets, 2_944);
  });
  test("lab authority §3: b precedes a, and p orders Q, C, P, P2 by whole row", () => {
    assert.ok(b < a);
    // Fixed-layout rows: octet order is the typed order (key, then proof media and contents).
    assert.deepEqual(clean(proofResp([pr(a, PROOF_P, K), pr(a, P2, K), pr(a, C, J), pr(b, PROOF_Q, K)])),
      clean(standalone(ar("0d", rec(["key", REF_KEY_T], ["value", rec(["proof", "03"], ["ref", "06"], ["signer", "07"])])),
        ar(clean(pr(b, PROOF_Q, K)), clean(pr(a, C, J)), clean(pr(a, PROOF_P, K)), clean(pr(a, P2, K))))));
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
const typeHex = (t: ValueType) => {
  const v = makeValue(t, []);
  assert.ok(v.ok);
  return hex(encodeValue(v.value).bytes);
};
const checked = (h: string | Uint8Array, meter = new ProgramWork()): ProgramPlan => {
  const r = checkProgram(typeof h === "string" ? unhex(h) : h, meter);
  assert.ok(r.ok, `program checks: ${refusal(r)}`);
  return r.plan;
};
const refusal = (r: CheckProgramResult | RunProgramResult) =>
  r.ok ? "ok" : `${r.reason}${"site" in r ? " " + JSON.stringify(r.site) : ""}`;
const check = (h: string) => refusal(checkProgram(unhex(h)));
const ROOT = "[]";
const site = (section: string, i: number) => JSON.stringify([[section, i]]);
const ran = (r: RunProgramResult) => {
  assert.ok(r.ok, `run succeeds: ${refusal(r)}`);
  return r.run;
};
const out = (r: RunProgramResult) => runResults(ran(r)).map((x) => [x.label, enc(x.value)]);
const executed = (run: ReturnType<typeof ran>, n: number) =>
  Array.from({ length: n }, (_, k) => k).filter((k) => runInstruction(run, k).executed);

/** R at Withdraw from the file: stipulated pins, the file's bodies and proofs, the §6 answers. */
function withdrawStore(o: { withholdProof?: boolean } = {}): Store {
  const s = store();
  for (const [q, resp] of [[Q0, H_O1], [Q1, P_O1]] as const) {
    const ob = FILE.observations.get(q)!;
    const z = receiptOf(ob);
    s.pins.set(q, () => [pinOf(K, J, sha(ob))]);
    s.held.set(sha(ob), () => ({ bodies: [ob], proofs: [FILE.proofs.get(sha(ob))!] }));
    s.held.set(sha(z), () => ({ bodies: [z], proofs: [FILE.proofs.get(sha(z))!] }));
    const withheld = o.withholdProof === true && q === Q1;
    s.answers.set(q, () => ({ response: withheld ? null : unhex(resp), candidates: [O1] }));
  }
  return s;
}
/** The expected callbacks of one strict use of q at R: pins, the answer, then J's observation and K's receipt. */
function callsAt(q: string): Call[] {
  const ob = FILE.observations.get(q)!;
  return [
    { route: "R", kind: "pins", arg: q },
    { route: "R", kind: "answer", arg: q },
    { route: "R", kind: "lookup", arg: sha(ob) },
    { route: "R", kind: "lookup", arg: sha(receiptOf(ob)) },
  ];
}
const argsOf = (q: string, g: string): [string, Value][] => [["q", value(q)], ["g", value(g)]];

// ---------------------------------------------------------------------------------------------
// §7: P and Q

describe("program bytes §7: P and Q on two rows and on the empty input", () => {
  const rows = value(standalone(OK_T, ar(ar("f4"), ar("f5"))));
  const empty = value(standalone(OK_T, "80"));
  test("P keeps the true row, Q the false row; both give the typed empty relation", () => {
    const p = checked(PROGRAM_P);
    const q = checked(PROGRAM_Q);
    assert.equal(hex(programPin(p)), TABLE[0]![3]);
    assert.equal(hex(programPin(q)), TABLE[1]![3]);
    assert.deepEqual(out(runProgram(p, [["r", rows]], ["keep"], null, [])), [["keep", pub("P, true row")]]);
    assert.deepEqual(out(runProgram(q, [["r", rows]], ["keep"], null, [])), [["keep", pub("Q, false row")]]);
    for (const plan of [p, q]) assert.deepEqual(out(runProgram(plan, [["r", empty]], ["keep"], null, [])), [["keep", pub("Either, empty")]]);
  });
});

// ---------------------------------------------------------------------------------------------
// §7: the policy on O1 at Withdraw

describe("program bytes §7: the policy on O1, one checked plan for three editions", () => {
  const plan = checked(LAB("policy.cbor"));

  test("the plan: pin, interface, every instruction, expression span and output, by hand", () => {
    assert.equal(hex(programPin(plan)), TABLE[5]![3]);
    assert.equal(hex(programBytes(plan)), clean(POLICY));
    assert.deepEqual(programCounts(plan), { parameters: 2, slots: 1, instructions: 6, outputs: 2 });
    const iface = programInterface(plan);
    assert.deepEqual(iface.parameters.map((p) => [p.name, p.kind]), [["q", "relation"], ["g", "value"]]);
    assert.deepEqual(iface.slots, [{ name: "s", mode: "indexed" }]);
    assert.deepEqual(iface.outputs.map((o) => o.name), ["verdicts", "support"]);
    assert.equal(typeHex(iface.parameters[0]!.type), clean(standalone(I_T, "80")));
    assert.equal(typeHex(iface.outputs[0]!.type), clean(standalone(V_T, "80")));
    assert.equal(typeHex(iface.outputs[1]!.type), clean(standalone(W_T, "80")));
    const ins = [0, 1, 2, 3, 4, 5].map((i) => programInstruction(plan, i));
    assert.deepEqual(ins.map((x) => [x.name, x.operation, x.index, x.mode, x.slot]), [
      ["h", "read", "body", null, 0], ["p", "read", "proof", null, 0], ["v", "match", null, "present", null],
      ["m", "where", null, null, null], ["w", "project", null, null, null], ["d", "project", null, null, null],
    ]);
    const param = (parameter: number) => ({ kind: "parameter", parameter });
    const rows = (instruction: number) => ({ kind: "instruction", instruction, label: "rows" });
    assert.deepEqual(ins.map((x) => x.operands), [[param(0)], [param(0)], [rows(0), rows(1)], [rows(2)], [rows(3)], [rows(4)]]);
    // Only m and w read the value parameter g.
    assert.deepEqual(ins.map((x) => x.parameters), [[], [], [], [1], [1], []]);
    // 14, 7, 11 and 5 checked occurrences: v has two tuples of F (3) and K or S (3); m is member,
    // K (3) and field(T) (3); w is record, X (7), the literal and field(B) (2); d is record and
    // two fields of two each.
    assert.deepEqual(ins.map((x) => x.checked), [0, 0, 14, 7, 11, 5]);
    // Result types: h is H, p its proof analogue, v and m keep h's type.
    assert.equal(typeHex(ins[0]!.result), clean(standalone(H_T, "80")));
    assert.equal(typeHex(ins[3]!.result), clean(standalone(H_T, "80")));
    assert.equal(typeHex(ins[1]!.result), clean(EMPTY_P));
    assert.equal(typeHex(ins[5]!.result), clean(standalone(V_T, "80")));
    // Expression positions through the original octets: the octets at each span are the hand expression.
    const bytes = programBytes(plan);
    const span = (i: number) => ins[i]!.expressions.map((e) => [e.path, hex(bytes.subarray(e.start, e.end))]);
    const A_ = X.field(X.row, "value");
    assert.deepEqual(span(2), [[[3], clean(X.tuple(X.field(A_, "ref"), X.field(A_, "author")))], [[4], clean(X.tuple(X.field(A_, "ref"), X.field(A_, "signer")))]]);
    assert.deepEqual(span(3), [[[2], clean(M_PREDICATE)]]);
    assert.deepEqual(programOutput(plan, 1), { name: "support", type: iface.outputs[1]!.type, operand: rows(4) });
  });

  // One plan across the three editions. Each run asks R for q0 then q1: pins, answer, then the
  // observation and receipt lookups, per step. Two demands, four lookups, five verifications (two
  // observations, two receipts, the proof row), ten candidates (a body and a proof per lookup and
  // O1 per answer) and 2,944 octets.
  for (const [edition, expected, executedOccurrences] of [
    [1, [["verdicts", pub("d, verdicts at 01 and 02")], ["support", pub("w, support at 01")]], 37],
    [2, [["verdicts", pub("d, verdicts at 01 and 02")], ["support", pub("w, support at 02")]], 37],
    [3, [["verdicts", pub("d at 03")], ["support", pub("w at 03")]], 21],
  ] as const) {
    test(`edition 0${edition}: verdicts and support, requests and work`, () => {
      const log: Call[] = [];
      const meter = new ProgramWork();
      const run = ran(runProgram(plan, argsOf(QO1, G[edition]), ["support", "verdicts"], null, [column("R", R_COORDS, withdrawStore(), log)], meter));
      assert.deepEqual(runResults(run).map((x) => [x.label, enc(x.value)]), expected);
      assert.deepEqual(log, [...callsAt(Q0), ...callsAt(Q1)]);
      const d = meter.demands;
      assert.deepEqual([d.demands, d.lookups, d.verifications, d.candidates, d.octets], [2, 4, 5, 10, 2_944]);
      // v 14 (one header, one proof), m 7, w 11 and d 5 at 01 and 02; at 03 m keeps nothing.
      assert.equal(meter.expressions.executed, executedOccurrences);
      assert.deepEqual([0, 1, 2, 3, 4, 5].map((k) => {
        const x = runInstruction(run, k);
        return x.executed ? x.occurrences : -1;
      }), edition === 3 ? [0, 0, 14, 7, 0, 0] : [0, 0, 14, 7, 11, 5]);
      // h, v and m at 01 and 02 are the 251 octets; p is the 374; m at 03 is the empty 130.
      const val = (k: number) => {
        const x = runInstruction(run, k);
        assert.ok(x.executed);
        return enc(x.value);
      };
      assert.deepEqual([val(0), val(1), val(2)], [pub("h and v, also m at 01 and 02"), pub("p"), pub("h and v, also m at 01 and 02")]);
      assert.equal(val(3), edition === 3 ? pub("m at 03") : pub("h and v, also m at 01 and 02"));
      assert.deepEqual([meter.marked, meter.executed, meter.steps, meter.edges, meter.results, meter.resultRows],
        // Edges: two outputs, two read operands, two of v and one each of m, w and d.
        [6, 6, 2, 9, 2, edition === 3 ? 0 : 2]);
    });
  }

  test("links: from each label to its result, through every instruction to the requests and proof", () => {
    const run = ran(runProgram(plan, argsOf(QO1, G[1]), ["verdicts", "support"], null, [column("R", R_COORDS, withdrawStore(), [])]));
    assert.equal(runPlan(run), plan);
    assert.deepEqual(runSelection(run), ["verdicts", "support"]);
    assert.deepEqual([runResult(run, 0).output, runResult(run, 1).output], [0, 1]);
    assert.equal(enc(runArgument(run, 1)), clean(G[1]));
    // Steps 0 and 1 are instructions 0 and 1; entries 0 and 1.
    const seq = runSequence(run);
    assert.equal(sequenceSteps(seq), 2);
    assert.deepEqual([runStepInstruction(run, 0), runStepInstruction(run, 1)], [0, 1]);
    assert.deepEqual([sequenceEntry(seq, 0, 0), sequenceEntry(seq, 1, 0)], [0, 1]);
    const h = runInstruction(run, 0);
    const p = runInstruction(run, 1);
    const v = runInstruction(run, 2);
    assert.ok(h.executed && p.executed && v.executed);
    assert.deepEqual([h.step, p.step, v.step], [0, 1, null]);
    // v's operands are h's and p's results; its single header requested group 0 holding p's row 0.
    assert.equal(runOperand(run, 2, 0), h.value);
    assert.equal(runOperand(run, 2, 1), p.value);
    const links = v.operation!.links();
    assert.deepEqual(links, { kind: "match", mode: "present", decisions: [true], kept: [0], groups: [0] });
    assert.deepEqual(v.operation!.group(0), [0]);
    // p's row 0 came from demand 0 row 0: q1 at R, its evidence the exact proof of O1.
    const read = p.read!;
    assert.deepEqual(contributorsAt(read, 0), [{ demand: 0, row: 0 }]);
    const entry = demandAt(inspectStrict(read).demands, 0);
    assert.equal(hex(encodeRequest(entry.request)), Q1);
    assert.ok(entry.mode === "strict");
    assert.equal(hex(rowEvidence(entry.response, 0).proof!), clean(O1_PROOF));
    // m's decision used g; w and d ran once each.
    const m = runInstruction(run, 3);
    assert.ok(m.executed);
    assert.deepEqual(m.operation!.links(), { kind: "where", decisions: [true], kept: [0] });
  });

  test("rejected rows at 03: m keeps the decision against O1's header and reads it from v", () => {
    const run = ran(runProgram(plan, argsOf(QO1, G[3]), ["verdicts"], null, [column("R", R_COORDS, withdrawStore(), [])]));
    const m = runInstruction(run, 3);
    assert.ok(m.executed);
    assert.deepEqual(m.operation!.links(), { kind: "where", decisions: [false], kept: [] });
    assert.equal(enc(m.operation!.inputRow(0)), clean(standalone(rec(["key", REF_KEY_T], ["value", HEADER_T_]), clean(hr(o1, O1_SPEC)))));
    assert.equal(enc(runArgument(run, 0)), clean(QO1));
    assert.equal(enc(runArgument(run, 1)), clean(G[3]));
  });

  test("support alone executes 32 occurrences at 01; d is skipped", () => {
    const meter = new ProgramWork();
    const run = ran(runProgram(plan, argsOf(QO1, G[1]), ["support"], null, [column("R", R_COORDS, withdrawStore(), [])], meter));
    assert.equal(meter.expressions.executed, 32);
    assert.deepEqual(executed(run, 6), [0, 1, 2, 3, 4]);
    assert.deepEqual(runInstruction(run, 5), { executed: false });
  });

  test("empty q: no request and no executed expression; w and d are the empty 03 values, m has no row", () => {
    const meter = new ProgramWork();
    const armed = column("R", R_COORDS, store(), [], true);
    const run = ran(runProgram(plan, argsOf(qValue([]), G[1]), ["verdicts", "support"], null, [armed], meter));
    assert.deepEqual(runResults(run).map((x) => [x.label, enc(x.value)]), [["verdicts", pub("d at 03")], ["support", pub("w at 03")]]);
    assert.equal(meter.expressions.executed, 0);
    assert.equal(meter.demands.demands, 0);
    const m = runInstruction(run, 3);
    assert.ok(m.executed);
    assert.equal(m.operation!.inputSize, 0);
  });

  test("probe: reuse a result after rebinding — 01, 03, then 01 again on one plan", () => {
    const go = (e: 1 | 3) => out(runProgram(plan, argsOf(QO1, G[e]), ["verdicts"], null, [column("R", R_COORDS, withdrawStore(), [])]));
    const first = go(1);
    assert.deepEqual(first, [["verdicts", pub("d, verdicts at 01 and 02")]]);
    assert.deepEqual(go(3), [["verdicts", pub("d at 03")]]);
    assert.deepEqual(go(1), first);
  });
});

// ---------------------------------------------------------------------------------------------
// §7: change one test, ask for a different output

describe("program bytes §7: the fork and the extended program", () => {
  test("the fork gives empty d and w at 01 and 02 and the 01 verdict with r3 at 03", () => {
    const fork = checked(FORK);
    assert.equal(hex(programPin(fork)), TABLE[18]![3]);
    for (const e of [1, 2] as const) {
      assert.deepEqual(out(runProgram(fork, argsOf(QO1, G[e]), ["verdicts", "support"], null, [column("R", R_COORDS, withdrawStore(), [])])),
        [["verdicts", pub("d at 03")], ["support", pub("w at 03")]]);
    }
    assert.deepEqual(out(runProgram(fork, argsOf(QO1, G[3]), ["verdicts", "support"], null, [column("R", R_COORDS, withdrawStore(), [])])),
      [["verdicts", pub("d, verdicts at 01 and 02")], ["support", pub("fork support at 03")]]);
  });

  // Instructions: h 0, again 1, p 2, v 3, m 4, w 5, d 6. Outputs in declaration order:
  // verdicts, support, asked, headers, copy. Request numbers by first use: q0 is 0, q1 is 1.
  const SELECTIONS: [string[], number[], number[], string[]][] = [
    [["asked"], [], [], ["asked"]],
    [["copy"], [1], [0], ["copy"]],
    [["copy", "headers"], [0, 1], [0, 0], ["headers", "copy"]],
    [["support"], [0, 2, 3, 4, 5], [0, 1], ["support"]],
    [["verdicts"], [0, 2, 3, 4, 5, 6], [0, 1], ["verdicts"]],
    [["copy", "support", "verdicts"], [0, 1, 2, 3, 4, 5, 6], [0, 0, 1], ["verdicts", "support", "copy"]],
  ];
  const ext = checked(EXTENDED);
  const VALUES: Record<string, string> = {
    asked: clean(QO1), headers: clean(H_O1), copy: clean(H_O1),
    support: pub("w, support at 01"), verdicts: pub("d, verdicts at 01 and 02"),
  };

  test("the extended pin, and all six selections at 01: instructions, request numbers and labels", () => {
    assert.equal(hex(programPin(ext)), TABLE[20]![3]);
    for (const [selection, instructions, requests, labels] of SELECTIONS) {
      const log: Call[] = [];
      const run = ran(runProgram(ext, argsOf(QO1, G[1]), selection, null, [column("R", R_COORDS, withdrawStore(), log)]));
      assert.deepEqual(executed(run, 7), instructions, selection.join());
      const seq = runSequence(run);
      assert.deepEqual(Array.from({ length: sequenceSteps(seq) }, (_, s) => sequenceEntry(seq, s, 0)), requests, selection.join());
      assert.deepEqual(runResults(run).map((x) => x.label), labels);
      for (const x of runResults(run)) assert.equal(enc(x.value), VALUES[x.label], x.label);
      // Exactly one strict use per distinct q.
      const distinct = [...new Set(requests)].map((n) => (n === 0 ? Q0 : Q1));
      assert.deepEqual(log, distinct.flatMap(callsAt), selection.join());
    }
  });

  test("probe: return selection order — labels come back in declaration order", () => {
    const run = ran(runProgram(ext, argsOf(QO1, G[1]), ["copy", "support", "verdicts"], null, [column("R", R_COORDS, withdrawStore(), [])]));
    assert.deepEqual(runResults(run).map((x) => x.label), ["verdicts", "support", "copy"]);
  });

  test("probe: execute every read — copy alone asks only q0 through instruction 1", () => {
    const log: Call[] = [];
    const run = ran(runProgram(ext, argsOf(QO1, G[1]), ["copy"], null, [column("R", R_COORDS, withdrawStore(), log)]));
    assert.deepEqual(executed(run, 7), [1]);
    assert.deepEqual(log, callsAt(Q0));
  });

  test("probe: drop an indirect dependency — verdicts runs d's whole chain", () => {
    const run = ran(runProgram(ext, argsOf(QO1, G[1]), ["verdicts"], null, [column("R", R_COORDS, withdrawStore(), [])]));
    assert.deepEqual(executed(run, 7), [0, 2, 3, 4, 5, 6]);
  });

  test("probe: execute a shared producer twice — w runs once for support and verdicts", () => {
    const meter = new ProgramWork();
    ran(runProgram(ext, argsOf(QO1, G[1]), ["support", "verdicts"], null, [column("R", R_COORDS, withdrawStore(), [])], meter));
    assert.deepEqual([meter.executed, meter.expressions.executed], [6, 37]);
  });

  test("probe: lose one use on reuse — copy and headers keep two steps sharing entry 0", () => {
    const run = ran(runProgram(ext, argsOf(QO1, G[1]), ["headers", "copy"], null, [column("R", R_COORDS, withdrawStore(), [])]));
    const seq = runSequence(run);
    assert.equal(sequenceSteps(seq), 2);
    assert.deepEqual([runStepInstruction(run, 0), runStepInstruction(run, 1)], [0, 1]);
    const [h, again] = [runInstruction(run, 0), runInstruction(run, 1)];
    assert.ok(h.executed && again.executed);
    assert.deepEqual([h.step, again.step], [0, 1]);
  });

  test("withholding the proof answer: three selections pass, three refuse incomplete at instructions[2]", () => {
    for (const [selection] of SELECTIONS) {
      const r = runProgram(ext, argsOf(QO1, G[1]), selection, null, [column("R", R_COORDS, withdrawStore({ withholdProof: true }), [])]);
      const fails = selection.includes("support") || selection.includes("verdicts");
      assert.equal(refusal(r), fails ? `incomplete ${site("instructions", 2)}` : "ok", selection.join());
    }
  });

  test("probe: report a compressed step number — support refuses at instructions[2], its second step", () => {
    const r = runProgram(ext, argsOf(QO1, G[1]), ["support"], null, [column("R", R_COORDS, withdrawStore({ withholdProof: true }), [])]);
    assert.equal(refusal(r), `incomplete ${site("instructions", 2)}`);
  });

  test("probe: turn withholding into a miss — a withheld proof response is incomplete", () => {
    const plan = checked(POLICY);
    const r = runProgram(plan, argsOf(QO1, G[1]), ["support"], null, [column("R", R_COORDS, withdrawStore({ withholdProof: true }), [])]);
    assert.equal(refusal(r), `incomplete ${site("instructions", 1)}`);
  });

  test("omit g: even asked alone refuses invalid-binding at parameters[1], with routes armed", () => {
    const r = runProgram(ext, [["q", value(QO1)]], ["asked"], null, [column("R", R_COORDS, store(), [], true)]);
    assert.equal(refusal(r), `invalid-binding ${site("parameters", 1)}`);
  });

  test("a forward reference in d: invalid-program at instructions[6], whatever is selected", () => {
    assert.equal(check(policy({ extended: true, forward: true })), `invalid-program ${site("instructions", 6)}`);
  });
});

// ---------------------------------------------------------------------------------------------
// §7: fresh evidence at R

describe("program bytes §7: inconsistent reads with fresh evidence at R", () => {
  /** A fresh R: each q with its own stipulated coverage of the committed answer. */
  function fresh(body: string, bodyCandidates: Uint8Array[], proof: string, proofCandidates: Uint8Array[]): Store {
    const s = store();
    offer(s, Q0, body, bodyCandidates);
    offer(s, Q1, proof, proofCandidates);
    return s;
  }
  const PROOF_ONLY = program({
    params: [decl.param("q", "relation", I_T)], slots: [decl.slot("s")],
    instructions: [decl.ins("p", I_.read("s", "proof", opd("q")))],
    outputs: [decl.out("proofs", PROOF_SET_T, opd("p", "rows"))],
  });

  test("each response passes alone", () => {
    const s = fresh(EMPTY_H, [], P_O1, [O1]);
    const ext = checked(EXTENDED);
    assert.deepEqual(out(runProgram(ext, argsOf(QO1, G[1]), ["headers"], null, [column("R", R_COORDS, s, [])])), [["headers", clean(EMPTY_H)]]);
    const only = checked(PROOF_ONLY);
    assert.deepEqual(out(runProgram(only, [["q", value(QO1)]], ["proofs"], null, [column("R", R_COORDS, s, [])])), [["proofs", clean(P_O1)]]);
  });

  test("probe: restart comparison per read — together they expose the missing header at instructions[1]", () => {
    const r = runProgram(checked(POLICY), argsOf(QO1, G[1]), ["verdicts"], null, [column("R", R_COORDS, fresh(EMPTY_H, [], P_O1, [O1]), [])]);
    assert.equal(refusal(r), `incomplete ${site("instructions", 1)}`);
  });

  test("swap h and p: the second read still refuses at instructions[1]", () => {
    const swapped = checked(policy({ swapped: true }));
    assert.equal(programInstruction(swapped, 1).name, "h");
    const r = runProgram(swapped, argsOf(QO1, G[1]), ["verdicts"], null, [column("R", R_COORDS, fresh(EMPTY_H, [], P_O1, [O1]), [])]);
    assert.equal(refusal(r), `incomplete ${site("instructions", 1)}`);
  });

  test("a complete empty proof answer beside a present header gives empty verdicts and support", () => {
    const r = runProgram(checked(POLICY), argsOf(QO1, G[1]), ["verdicts", "support"], null, [column("R", R_COORDS, fresh(H_O1, [O1], EMPTY_P, []), [])]);
    assert.deepEqual(out(r), [["verdicts", pub("d at 03")], ["support", pub("w at 03")]]);
  });
});

// ---------------------------------------------------------------------------------------------
// Lab authority §3: which signer, which body?

describe("lab authority §3: two bodies, four proofs", () => {
  const plan = checked(POLICY);
  const proofsOver = (ref: string, held: readonly string[]) => {
    const by: Record<string, [string, string, string]> = { P: [a, PROOF_P, K], P2: [a, P2, K], C: [a, C, J], Q: [b, PROOF_Q, K] };
    return held.filter((x) => by[x]![0] === ref).map((x) => pr(ref, by[x]![1], by[x]![2]));
  };
  /** One component holding the given bodies and proofs, with stipulated coverage for each q. */
  function holding(source: string, bodies: readonly ("A" | "B")[], proofs: readonly string[], refs: readonly string[], omit: { body?: boolean; proof?: boolean } = {}): Store {
    const s = store();
    for (const ref of refs) {
      const body = ref === a ? A : B;
      const spec = ref === a ? A_SPEC : B_SPEC;
      const has = bodies.includes(ref === a ? "A" : "B");
      const bResp = bodyResp(has ? [hr(ref, spec)] : []);
      // A proof verifies only with its body in the same component.
      const rows = has ? proofsOver(ref, proofs) : [];
      offer(s, clean(bodyQ(source, "01", ref)), bResp, has ? [body] : [], omit.body ? null : bResp);
      const pResp = proofResp(rows);
      offer(s, clean(proofQ(source, "01", ref)), pResp, rows.length > 0 ? [body] : [], omit.proof ? null : pResp);
    }
    return s;
  }
  const coords = (source: string) => ({ source, revision: "01", boundary: "01" });
  const refsAfter = (k: number, run: ReturnType<typeof ran>) => {
    const x = runInstruction(run, k);
    assert.ok(x.executed);
    const rows = decodeValue(encodeValue(x.value).bytes);
    assert.ok(rows.ok);
    return hex(encodeValue(x.value).bytes);
  };
  const G_J = gValue(sha("72"), "04", [J]);

  const CASES: [string, string, string[], string[], string[]][] = [
    ["01 with C and Q", G[1], ["C", "Q"], [b], [b]],
    ["01 with P, P2, C and Q", G[1], ["P", "P2", "C", "Q"], [a, b], [a, b]],
    ["01 with C", G[1], ["C"], [], []],
    ["03 with P and Q", G[3], ["P", "Q"], [a, b], []],
    ["a roster of J alone with C and Q", G_J, ["C", "Q"], [b], []],
  ];
  for (const [name, g, proofs, afterV, afterM] of CASES) {
    test(`${name}: Refs after v and m, four component requests`, () => {
      const log: Call[] = [];
      const meter = new ProgramWork();
      const s = holding("5a", ["A", "B"], proofs, [a, b]);
      const run = ran(runProgram(plan, argsOf(qValue([a, b]), g), ["verdicts", "support"], null, [column("Z", coords("5a"), s, log)], meter));
      assert.equal(meter.demands.demands, 4);
      // Keys in K order (b, then a): body b, body a, then proof b, proof a.
      assert.deepEqual(log.filter((c) => c.kind === "pins").map((c) => c.arg),
        [bodyQ("5a", "01", b), bodyQ("5a", "01", a), proofQ("5a", "01", b), proofQ("5a", "01", a)].map(clean));
      const specs = (refs: string[]) => refs.map((r) => hr(r, r === a ? A_SPEC : B_SPEC));
      assert.equal(refsAfter(2, run), clean(bodyResp(specs(afterV))));
      assert.equal(refsAfter(3, run), clean(bodyResp(specs(afterM))));
      const revision = g === G_J ? sha("72") : g === G[1] ? r1 : r3;
      assert.deepEqual(out({ ok: true, run }), [["verdicts", clean(verdicts(afterM))], ["support", clean(support(afterM, revision))]]);
    });
  }

  test("probe: lose one of two proofs — A matches P and P2; follow both to their proofs, C stays inspectable", () => {
    const s = holding("5a", ["A", "B"], ["P", "P2", "C", "Q"], [a, b]);
    const run = ran(runProgram(plan, argsOf(qValue([a, b]), G[1]), ["verdicts"], null, [column("Z", coords("5a"), s, [])]));
    const v = runInstruction(run, 2);
    const p = runInstruction(run, 1);
    assert.ok(v.executed && p.executed);
    // h is B then A. p is Q, C, P, P2: B's group holds row 0, A's rows 2 and 3.
    const links = v.operation!.links();
    assert.ok(links.kind === "match");
    assert.deepEqual(links.groups.map((g) => v.operation!.group(g!)), [[0], [2, 3]]);
    // Row 1 is C: the right Ref under J, kept in p and visible as a right row of v.
    assert.equal(hex(encodeValue(v.operation!.rightRow(1)).bytes), clean(standalone(rec(["key", REF_KEY_T], ["value", PROOF_T]), clean(pr(a, C, J)))));
    // Rows 2 and 3 came from demand 1 (key a), rows 1 and 2 of its own response: P then P2.
    const read = p.read!;
    assert.deepEqual([contributorsAt(read, 2), contributorsAt(read, 3)], [[{ demand: 1, row: 1 }], [{ demand: 1, row: 2 }]]);
    const entry = demandAt(inspectStrict(read).demands, 1);
    assert.ok(entry.mode === "strict");
    assert.deepEqual([1, 2].map((r) => hex(rowEvidence(entry.response, r).proof!)), [clean(PROOF_P), clean(P2)]);
  });

  test("split A and P across two components: four requests, no row passes v, a completed miss each", () => {
    const log: Call[] = [];
    const X_ = column("X", coords("58"), holding("58", ["A"], [], [a]), log);
    const Y_ = column("Y", coords("59"), holding("59", [], ["P"], [a]), log);
    const meter = new ProgramWork();
    const run = ran(runProgram(plan, argsOf(qValue([a]), G[1]), ["verdicts", "support"], null, [X_, Y_], meter));
    assert.equal(meter.demands.demands, 4);
    assert.deepEqual(log.filter((c) => c.kind === "pins").map((c) => [c.route, c.arg]),
      [["X", clean(bodyQ("58", "01", a))], ["Y", clean(bodyQ("59", "01", a))], ["X", clean(proofQ("58", "01", a))], ["Y", clean(proofQ("59", "01", a))]]);
    const h = runInstruction(run, 0);
    const p = runInstruction(run, 1);
    assert.ok(h.executed && p.executed);
    assert.deepEqual([strictMisses(h.read!), strictMisses(p.read!)], [[1], [0, 1]]);
    assert.equal(refsAfter(2, run), clean(bodyResp([])));
    assert.deepEqual(out({ ok: true, run }), [["verdicts", pub("d at 03")], ["support", pub("w at 03")]]);
    // A newly authorized component holding both lets A pass under 01.
    const both = column("XY", coords("5b"), holding("5b", ["A"], ["P"], [a]), []);
    assert.deepEqual(out(runProgram(plan, argsOf(qValue([a]), G[1]), ["verdicts"], null, [both])), [["verdicts", clean(verdicts([a]))]]);
  });

  test("equal contributors: two components holding A and P give one header and one proof, each with both contributors", () => {
    const run = ran(runProgram(plan, argsOf(qValue([a]), G[1]), ["verdicts"], null,
      [column("X", coords("58"), holding("58", ["A"], ["P"], [a]), []), column("Y", coords("59"), holding("59", ["A"], ["P"], [a]), [])]));
    const h = runInstruction(run, 0);
    const p = runInstruction(run, 1);
    assert.ok(h.executed && p.executed);
    // One key, two components: demands 0 (X) and 1 (Y), each with its row 0.
    for (const x of [h, p]) assert.deepEqual(contributorsAt(x.read!, 0), [{ demand: 0, row: 0 }, { demand: 1, row: 0 }]);
    assert.deepEqual(out({ ok: true, run }), [["verdicts", clean(verdicts([a]))]]);
  });

  test("probe: skip proof demand with an empty roster — omitting the proof response under 03 is incomplete at instructions[1]", () => {
    const s = holding("5a", ["A"], ["P"], [a], { proof: true });
    const r = runProgram(plan, argsOf(qValue([a]), G[3]), ["verdicts"], null, [column("Z", coords("5a"), s, [])]);
    assert.equal(refusal(r), `incomplete ${site("instructions", 1)}`);
  });

  test("under 03: a complete empty proof response succeeds empty; omitting both refuses at instructions[0]", () => {
    const s = store();
    offer(s, clean(bodyQ("5a", "01", a)), bodyResp([hr(a, A_SPEC)]), [A]);
    offer(s, clean(proofQ("5a", "01", a)), EMPTY_P, []);
    assert.deepEqual(out(runProgram(plan, argsOf(qValue([a]), G[3]), ["verdicts"], null, [column("Z", coords("5a"), s, [])])), [["verdicts", pub("d at 03")]]);
    const both = holding("5a", ["A"], ["P"], [a], { body: true, proof: true });
    assert.equal(refusal(runProgram(plan, argsOf(qValue([a]), G[3]), ["verdicts"], null, [column("Z", coords("5a"), both, [])])), `incomplete ${site("instructions", 0)}`);
  });

  test("q empty with complete bindings: both relations empty, zero requests, routes armed", () => {
    const meter = new ProgramWork();
    const r = runProgram(plan, argsOf(qValue([]), G[1]), ["verdicts", "support"], null, [column("Z", coords("5a"), store(), [], true)], meter);
    assert.deepEqual(out(r), [["verdicts", pub("d at 03")], ["support", pub("w at 03")]]);
    assert.equal(meter.demands.demands, 0);
  });
});

// ---------------------------------------------------------------------------------------------
// Standalone checks: program bytes §§4–6 within scope

const DOMAIN_HEAD = "88" + tx("rhizomatic.program");
/** P after its domain and generation: the profile and the five sections. */
const P_REST = clean(PROGRAM_P).slice(DOMAIN_HEAD.length + 2);
const R_ARG = (rows: string) => value(standalone(OK_T, rows));
const P_PARAMS = [decl.param("r", "relation", OK_T)];
/** A one-instruction program over r with the given operation, keeping its rows as "keep". */
const onR = (op: string, keepType = OK_T, extra: Partial<Parameters<typeof program>[0]> = {}) =>
  program({ params: P_PARAMS, instructions: [decl.ins("f", op)], outputs: [decl.out("keep", keepType, opd("f", "rows"))], ...extra });

describe("program bytes §5: refusals and order", () => {
  test("framing and domain: invalid-encoding with no site", () => {
    const r = checkProgram(unhex(PROGRAM_P + "f6"));
    assert.deepEqual(r, { ok: false, reason: "invalid-encoding" });
    assert.equal(check(DOMAIN_HEAD + "1802" + P_REST), "invalid-encoding");
    assert.equal(check("88" + tx("rhizomatic.value") + "02" + P_REST), "invalid-encoding");
    assert.equal(check(clean(PROGRAM_P).slice(0, -2)), "invalid-encoding");
  });
  test("probe: check profile before framing — generation 3 with the last octet cut is invalid-encoding", () => {
    assert.equal(check((DOMAIN_HEAD + "03" + P_REST).slice(0, -2)), "invalid-encoding");
  });
  test("a wrong profile with a bad root: unsupported at the root", () => {
    const noOutputs = "87" + tx("rhizomatic.program") + "02" + tx("preview.2") + ar(...P_PARAMS) + "80" + "80" + ar(decl.ins("f", I_.where(opd("r"), OK_FIELD)));
    assert.equal(check(noOutputs), `unsupported ${ROOT}`);
    assert.equal(check(DOMAIN_HEAD + "03" + P_REST), `unsupported ${ROOT}`);
    assert.equal(check(ar(tx("rhizomatic.program"), "02")), `unsupported ${ROOT}`);
    assert.equal(check(ar(tx("rhizomatic.program"), "02", tx("preview.1"))), `invalid-program ${ROOT}`);
  });
  test("WHERE, an extra operand, an output of type R and a keep operand", () => {
    const where = clean(onR(ar(tx("WHERE"), opd("r"), OK_FIELD)));
    assert.deepEqual([unhex(where).length, sha(where)], [110, "7ddbc64d035dc2244f4c3faf1d1bbf1370e542ae4cba9560edf2f2928963b179"]);
    assert.equal(check(where), `invalid-program ${site("instructions", 0)}`);
    assert.equal(check(onR(ar(tx("where"), opd("r"), OK_FIELD, OK_FIELD))), `invalid-program ${site("instructions", 0)}`);
    assert.equal(check(program({ ...{ params: P_PARAMS }, instructions: [decl.ins("f", I_.where(opd("r"), OK_FIELD))], outputs: [decl.out("keep", OK_R, opd("f", "rows"))] })),
      `invalid-program ${site("outputs", 0)}`);
    assert.equal(check(program({ params: P_PARAMS, instructions: [decl.ins("f", I_.where(opd("r"), OK_FIELD))], outputs: [decl.out("keep", OK_T, opd("f", "keep"))] })),
      `invalid-program ${site("outputs", 0)}`);
  });
  test("§6: a null in P's output and a well-shaped missing operand fail at outputs[0]", () => {
    const nulled = program({ params: P_PARAMS, instructions: [decl.ins("f", I_.where(opd("r"), OK_FIELD))], outputs: [ar(tx("keep"), OK_T, opd("f", "rows"), "f6")] });
    assert.deepEqual([unhex(nulled).length, sha(nulled)], [111, "6805a3caa83bb5c4c4d56164230e5b4b409c2ee003e03f3a3d46128f977d1b12"]);
    assert.equal(check(nulled), `invalid-program ${site("outputs", 0)}`);
    assert.equal(check(program({ params: P_PARAMS, instructions: [decl.ins("f", I_.where(opd("r"), OK_FIELD))], outputs: [decl.out("keep", OK_T, opd("missing", "rows"))] })),
      `invalid-program ${site("outputs", 0)}`);
  });
  test("former local stops: a Bytes selection (3.58), the parent of P (3.41) and a computed read (3.40) now check", () => {
    const parent = program({
      params: P_PARAMS,
      imports: [ar(tx("p"), bs(TABLE[0]![3]), ar(ar(...P_PARAMS), "80", ar(ar(tx("keep"), OK_T))))],
      instructions: [decl.ins("c", ar(tx("call"), tx("p"), ar(ar(tx("r"), tx("relation"), opd("r"))), "80", ar(tx("keep"))))],
      outputs: [decl.out("keep", OK_T, opd("c", "keep"))],
    });
    assert.deepEqual([unhex(parent).length, sha(parent)], [195, "5432a29d711a223ad5b8909f4edbab9d2e93f10f686970f4b65f5cbe8ecf0ab4"]);
    // Obsolete deferral (3.39): a standalone check uses the declared interface and needs no child.
    assert.equal(check(parent), "ok");
    // Superseded by slice 3.56 (docs/alg2/3-56-reference-prefixes.md, item 4): prefix of two Bools is a
    // type fault now. Superseded by slice 3.57 (docs/alg2/3-57-occurrences.md, item 3): so is occurrence of two Bools.
    assert.equal(check(onR(I_.where(opd("r"), ar(tx("prefix"), OK_FIELD, OK_FIELD)))), `invalid-program [["instructions",0]]`);
    assert.equal(check(onR(I_.where(opd("r"), ar(tx("occurrence"), OK_FIELD, OK_FIELD)))), `invalid-program [["instructions",0]]`);
    // Superseded by slice 3.58 (docs/alg2/3-58-bytes.md, item 4): the Bytes selection checks, so the
    // predicate comparing two media is valid, and comparing media with octets is a type fault.
    const plain = ar(tx("literal"), ar("03", ar(tx("text/plain"), bs(""))));
    assert.equal(check(onR(I_.where(opd("r"), X.bin("eq", ar(tx("field"), plain, tx("media")), ar(tx("field"), plain, tx("media")))))), "ok");
    assert.equal(check(onR(I_.where(opd("r"), X.bin("eq", ar(tx("field"), plain, tx("media")), ar(tx("field"), plain, tx("octets")))))),
      `invalid-program [["instructions",0]]`);
    // Superseded deferral (docs/alg2/3-52-collection-items.md): Set(Bool) checks now and is no predicate.
    assert.equal(check(onR(I_.where(opd("r"), ar(tx("set"), "00", ar(OK_FIELD))))), `invalid-program [["instructions",0]]`);
    assert.equal(check(onR(I_.where(opd("r"), X.bin("member", OK_FIELD, ar(tx("set"), "00", ar(OK_FIELD)))))), "ok");
    const computed = program({
      params: [decl.param("q", "relation", I_T)], slots: [decl.slot("s")],
      instructions: [decl.ins("f", I_.project(opd("q"), X.row)), decl.ins("h", I_.read("s", "body", opd("f", "rows")))],
      outputs: [decl.out("o", H_T, opd("h", "rows"))],
    });
    // Obsolete deferral (3.39): the keys of f's rows have the exact schema {ref Ref}.
    assert.equal(check(computed), "ok");
  });
  test("former local stops: a batch slot (3.65), a second slot, probe and walk; a later read, values (3.40), a scalar component (3.58) and union (3.59) now check", () => {
    const withSlots = (slots: string[]) => program({ params: P_PARAMS, slots, instructions: [decl.ins("f", I_.where(opd("r"), OK_FIELD))], outputs: [decl.out("keep", OK_T, opd("f", "rows"))] });
    // Superseded stop (docs/alg2/3-65-census.md): a batch slot checks.
    assert.equal(check(withSlots([decl.slot("s", "batch")])), "ok");
    // Obsolete deferral (3.42): a second indexed slot.
    assert.equal(check(withSlots([decl.slot("s"), decl.slot("t")])), "ok");
    assert.equal(check(withSlots([decl.slot("s", "BATCH")])), `invalid-program ${site("slots", 0)}`);
    const later = program({
      params: [decl.param("q", "relation", I_T)], slots: [decl.slot("s")],
      instructions: [decl.ins("f", I_.where(opd("q"), X.literal("00", "f5"))), decl.ins("h", I_.read("s", "body", opd("q")))],
      outputs: [decl.out("o", H_T, opd("h", "rows"))],
    });
    // Obsolete deferral (3.39): a read after another operation.
    assert.equal(check(later), "ok");
    // Superseded stop (docs/alg2/3-64-ready.md): an idle probe of body keys {ref Ref} checks.
    assert.equal(check(program({ params: [decl.param("q", "relation", I_T)], slots: [decl.slot("s")],
      instructions: [decl.ins("h", ar(tx("probe"), tx("s"), tx("body"), opd("q")))], outputs: [decl.out("o", I_T, opd("q"))] })), "ok");
    // Obsolete deferral (3.39): values. Superseded stop (docs/alg2/3-59-union.md): union checks.
    // Superseded stop (docs/alg2/3-61-reach.md): walk checks, so a self walk of r is a schema fault
    // (r's row is not {vertex T}). Superseded stop (docs/alg2/3-64-ready.md): probe checks, so a
    // probe naming an operand where its slot belongs is a fault at its declaration.
    assert.equal(check(onR(ar(tx("values"), OK_R, "80"))), "ok");
    assert.equal(check(onR(ar(tx("union"), opd("r"), opd("r")))), "ok");
    assert.equal(check(onR(ar(tx("walk"), opd("r"), opd("r")))), `invalid-program ${site("instructions", 0)}`);
    assert.equal(check(onR(ar(tx("probe"), opd("r"), opd("r")))), `invalid-program ${site("instructions", 0)}`);
    // Superseded stop (docs/alg2/3-58-bytes.md, item 4): the scalar component of a row field checks.
    const bytesRow = ar("0d", rec(["b", "03"]));
    assert.equal(check(program({ params: [decl.param("r", "relation", bytesRow)],
      instructions: [decl.ins("f", I_.where(opd("r"), X.bin("eq", X.field(X.field(X.row, "b"), "media"), X.literal("02", tx("x")))))],
      outputs: [decl.out("o", bytesRow, opd("f", "rows"))] })), "ok");
    assert.equal(check(program({ params: [decl.param("r", "relation", bytesRow)],
      instructions: [decl.ins("f", I_.where(opd("r"), X.bin("eq", X.field(X.field(X.row, "b"), "contents"), X.literal("02", tx("x")))))],
      outputs: [decl.out("o", bytesRow, opd("f", "rows"))] })), `invalid-program [["instructions",0]]`);
  });
  test("competing faults: the root first, then the earliest declaration; no program form is deferred after 3.65", () => {
    const bad = I_.where(opd("r"), ar(tx("tuple"), "80"));
    assert.equal(check(program({ params: [ar(tx("r"))], instructions: [decl.ins("f", bad)], outputs: [] })), `invalid-program ${ROOT}`);
    assert.equal(check(program({ params: [ar(tx("r"))], instructions: [decl.ins("f", bad)], outputs: [decl.out("o", OK_T, opd("r"))] })),
      `invalid-program ${site("parameters", 0)}`);
    assert.equal(check(program({ params: P_PARAMS, instructions: [decl.ins("f", bad), decl.ins("g", bad)], outputs: [decl.out("o", OK_T, opd("r"))] })),
      `invalid-program ${site("instructions", 0)}`);
    // Superseded stop (docs/alg2/3-59-union.md): walk was the deferred control; union checks, so
    // a later fault decides after it. Superseded stop (docs/alg2/3-61-reach.md): walk checks, so
    // probe was the deferred control. Superseded stop (docs/alg2/3-64-ready.md): probe checks, so
    // the malformed probe is a fault at its own position; only a batch slot still stopped, declared
    // before every instruction. Superseded stop (docs/alg2/3-65-census.md): a batch slot checks, so
    // the later fault decides.
    const walk = ar(tx("probe"), opd("r"), opd("r"));
    const union = ar(tx("union"), opd("r"), opd("r"));
    assert.equal(check(program({ params: P_PARAMS, instructions: [decl.ins("f", bad), decl.ins("g", walk)], outputs: [decl.out("o", OK_T, opd("r"))] })),
      `invalid-program ${site("instructions", 0)}`);
    assert.equal(check(program({ params: P_PARAMS, instructions: [decl.ins("f", walk), decl.ins("g", bad)], outputs: [decl.out("o", OK_T, opd("r"))] })),
      `invalid-program ${site("instructions", 0)}`);
    assert.equal(check(program({ params: P_PARAMS, slots: [decl.slot("s", "batch")], instructions: [decl.ins("g", bad)], outputs: [decl.out("o", OK_T, opd("r"))] })),
      `invalid-program ${site("instructions", 0)}`);
    assert.equal(check(program({ params: P_PARAMS, instructions: [decl.ins("f", union), decl.ins("g", bad)], outputs: [decl.out("o", OK_T, opd("r"))] })),
      `invalid-program ${site("instructions", 1)}`);
    // Obsolete deferral (3.39): values now checks, so the later fault decides.
    assert.equal(check(program({ params: P_PARAMS, instructions: [decl.ins("f", ar(tx("values"), OK_R, "80")), decl.ins("g", bad)], outputs: [decl.out("o", OK_T, opd("r"))] })),
      `invalid-program ${site("instructions", 1)}`);
    // An empty output section is a root fault even before a deferred instruction.
    assert.equal(check(program({ params: P_PARAMS, instructions: [decl.ins("f", walk)], outputs: [] })), `invalid-program ${ROOT}`);
  });
});

describe("program bytes §4: syntax distinctions inside where and project", () => {
  const rows = R_ARG(ar(ar("f5")));
  const proj = (e: string, rT: string) => onR(I_.project(opd("r"), X.record(["x", e])), ar("0d", rec(["x", rT])));
  test("a Number literal, None, Some of None and the empty record", () => {
    assert.deepEqual(out(runProgram(checked(proj(X.literal("01", ar("01", "02")), "01")), [["r", rows]], ["keep"], null, [])),
      [["keep", clean(standalone(ar("0d", rec(["x", "01"])), ar(ar(ar("01", "02")))))]]);
    assert.deepEqual(out(runProgram(checked(proj(X.none(ar("0b", "01")), ar("0b", ar("0b", "01")))), [["r", rows]], ["keep"], null, [])),
      [["keep", clean(standalone(ar("0d", rec(["x", ar("0b", ar("0b", "01"))])), ar(ar("80"))))]]);
    assert.deepEqual(out(runProgram(checked(proj(X.some(X.none("01")), ar("0b", ar("0b", "01")))), [["r", rows]], ["keep"], null, [])),
      [["keep", clean(standalone(ar("0d", rec(["x", ar("0b", ar("0b", "01"))])), ar(ar(ar("80")))))]]);
    assert.deepEqual(out(runProgram(checked(onR(I_.project(opd("r"), X.record()), ar("0d", ar("0e", "80")))), [["r", rows]], ["keep"], null, [])),
      [["keep", clean(standalone(ar("0d", ar("0e", "80")), ar("80")))]]);
  });
  test("the empty tuple, a position on a named record and a duplicate literal set member are invalid at the instruction", () => {
    for (const e of [ar(tx("tuple"), "80"), X.field(X.row, 0), X.literal(ar("0d", "00"), ar("f5", "f5")), X.literal("00", "01")]) {
      assert.equal(check(onR(I_.where(opd("r"), X.bin("eq", e, e)))), `invalid-program ${site("instructions", 0)}`);
    }
  });
  test("probe: repair field order — a record type out of order is invalid at its declaration", () => {
    const unordered = ar("0d", ar("0e", ar(ar(tx("z"), "00"), ar(tx("a"), "00"))));
    assert.equal(check(program({ params: [decl.param("r", "relation", unordered)], outputs: [decl.out("o", unordered, opd("r"))] })), `invalid-program ${site("parameters", 0)}`);
    // Record fields in an expression are not reordered either.
    assert.equal(check(onR(I_.project(opd("r"), ar(tx("record"), ar(ar(tx("z"), OK_FIELD), ar(tx("a"), OK_FIELD)))), ar("0d", rec(["a", "00"], ["z", "00"])))),
      `invalid-program ${site("instructions", 0)}`);
  });
});

describe("namespaces, references and binders", () => {
  const caseOn = (binder: string) => X.kase(X.some(OK_FIELD), X.literal("00", "f4"), binder, X.local(binder));
  test("probe: accept a later binder collision — a binder named like a later instruction", () => {
    const p = program({ params: P_PARAMS, instructions: [decl.ins("f", I_.where(opd("r"), caseOn("late"))), decl.ins("late", I_.where(opd("r"), OK_FIELD))],
      outputs: [decl.out("keep", OK_T, opd("f", "rows"))] });
    assert.equal(check(p), `invalid-program ${site("instructions", 0)}`);
  });
  test("disjoint binders reuse a name; a binder may equal an output label", () => {
    const p = onR(I_.where(opd("r"), X.bin("and", caseOn("x"), caseOn("x"))), OK_T, {
      outputs: [decl.out("x", OK_T, opd("f", "rows"))],
    });
    assert.deepEqual(out(runProgram(checked(p), [["r", R_ARG(ar(ar("f4"), ar("f5")))]], ["x"], null, [])), [["x", pub("P, true row")]]);
  });
  test("a binder may not repeat a parameter, the slot or an enclosing binder; a malformed later entry adds no name", () => {
    assert.equal(check(onR(I_.where(opd("r"), caseOn("r")))), `invalid-program ${site("instructions", 0)}`);
    assert.equal(check(onR(I_.where(opd("r"), caseOn("s")), OK_T, { slots: [decl.slot("s")] })), `invalid-program ${site("instructions", 0)}`);
    const nested = X.kase(X.some(OK_FIELD), X.literal("00", "f4"), "x", X.kase(X.some(OK_FIELD), X.literal("00", "f4"), "x", X.local("x")));
    assert.equal(check(onR(I_.where(opd("r"), nested))), `invalid-program ${site("instructions", 0)}`);
    const p = program({ params: P_PARAMS, instructions: [decl.ins("f", I_.where(opd("r"), caseOn("late"))), ar(tx("late"))],
      outputs: [decl.out("keep", OK_T, opd("f", "rows"))] });
    assert.equal(check(p), `invalid-program ${site("instructions", 1)}`);
    // An entry of the declaration form names "late" even with a malformed operation: the binder faults first.
    const q = program({ params: P_PARAMS, instructions: [decl.ins("f", I_.where(opd("r"), caseOn("late"))), ar(tx("late"), "f6")],
      outputs: [decl.out("keep", OK_T, opd("f", "rows"))] });
    assert.equal(check(q), `invalid-program ${site("instructions", 0)}`);
  });
  test("duplicate names across sections and among outputs", () => {
    assert.equal(check(onR(I_.where(opd("r"), OK_FIELD), OK_T, { slots: [decl.slot("r")] })), `invalid-program ${site("slots", 0)}`);
    assert.equal(check(program({ params: P_PARAMS, instructions: [decl.ins("r", I_.where(opd("r"), OK_FIELD))], outputs: [decl.out("o", OK_T, opd("r"))] })),
      `invalid-program ${site("instructions", 0)}`);
    assert.equal(check(program({ params: P_PARAMS, outputs: [decl.out("o", OK_T, opd("r")), decl.out("o", OK_T, opd("r"))] })), `invalid-program ${site("outputs", 1)}`);
  });
  test("probe: accept a forward reference — and a self reference", () => {
    const fwd = program({ params: P_PARAMS, instructions: [decl.ins("f", I_.where(opd("g", "rows"), OK_FIELD)), decl.ins("g", I_.where(opd("r"), OK_FIELD))],
      outputs: [decl.out("o", OK_T, opd("r"))] });
    assert.equal(check(fwd), `invalid-program ${site("instructions", 0)}`);
    assert.equal(check(onR(I_.where(opd("f", "rows"), OK_FIELD))), `invalid-program ${site("instructions", 0)}`);
  });
  test("probe: treat a parameter as a result — [parameter, rows] and [instruction] are both invalid", () => {
    assert.equal(check(onR(I_.where(opd("r", "rows"), OK_FIELD))), `invalid-program ${site("instructions", 0)}`);
    const one = program({ params: P_PARAMS, instructions: [decl.ins("f", I_.where(opd("r"), OK_FIELD)), decl.ins("g", I_.where(opd("f"), OK_FIELD))],
      outputs: [decl.out("o", OK_T, opd("r"))] });
    assert.equal(check(one), `invalid-program ${site("instructions", 1)}`);
  });
  test("only value parameters supply param; only relations supply operands", () => {
    const vp = [decl.param("r", "relation", OK_T), decl.param("v", "value", OK_T)];
    assert.equal(check(program({ params: vp, instructions: [decl.ins("f", I_.where(opd("v"), OK_FIELD))], outputs: [decl.out("o", OK_T, opd("r"))] })),
      `invalid-program ${site("instructions", 0)}`);
    assert.equal(check(program({ params: vp, instructions: [decl.ins("f", I_.where(opd("r"), X.bin("member", OK_FIELD, X.param("r"))))], outputs: [decl.out("o", OK_T, opd("r"))] })),
      `invalid-program ${site("instructions", 0)}`);
    assert.equal(check(program({ params: vp, instructions: [decl.ins("f", I_.where(opd("r"), X.bin("eq", X.param("f"), X.param("f"))))], outputs: [decl.out("o", OK_T, opd("r"))] })),
      `invalid-program ${site("instructions", 0)}`);
  });
  test("probe: skip an unused instruction check — an unselectable faulty instruction refuses", () => {
    const p = program({ params: P_PARAMS, instructions: [decl.ins("f", I_.where(opd("r"), OK_FIELD)), decl.ins("u", I_.where(opd("r"), ar(tx("tuple"), "80")))],
      outputs: [decl.out("keep", OK_T, opd("f", "rows"))] });
    assert.equal(check(p), `invalid-program ${site("instructions", 1)}`);
  });
  test("probe: hash only the interface — the pin covers every accepted octet", () => {
    const plan = checked(PROGRAM_P);
    assert.equal(hex(programPin(plan)), sha(PROGRAM_P));
    // Q has P's interface and a different pin.
    assert.notEqual(hex(programPin(checked(PROGRAM_Q))), hex(programPin(plan)));
  });
});

describe("reads: index, key types and slot", () => {
  const read = (index: string, keyT: string, slot = "s") => program({
    params: [decl.param("k", "relation", ar("0d", keyT))], slots: [decl.slot("s")],
    instructions: [decl.ins("h", I_.read(slot, index, opd("k")))], outputs: [decl.out("o", ar("0d", keyT), opd("k"))],
  });
  test("every bounded index with its exact key schema; all on an indexed slot is invalid", () => {
    for (const [index, keyT] of [["body", REF_KEY_T], ["pointers", REF_KEY_T], ["proof", REF_KEY_T], ["author", rec(["author", "07"])],
      ["location", rec(["locator", "02"], ["scheme", "02"])], ["incoming", rec(["target", "0a"])], ["incoming", rec(["role", "02"], ["target", "0a"])],
      ["incoming", rec(["context", ar("0b", "02")], ["target", "0a"])], ["incoming", rec(["context", ar("0b", "02")], ["role", "02"], ["target", "0a"])]]) {
      assert.equal(check(read(index!, keyT!)), "ok", `${index} ${keyT}`);
    }
    assert.equal(check(read("all", rec())), `invalid-program ${site("instructions", 0)}`);
    assert.equal(check(read("everything", REF_KEY_T)), `invalid-program ${site("instructions", 0)}`);
    assert.equal(check(read("body", REF_KEY_T, "t")), `invalid-program ${site("instructions", 0)}`);
  });
  test("a wrong key type is invalid at the read, even before any input; a wrong argument type on empty input is invalid-binding", () => {
    assert.equal(check(read("body", rec(["ref", "07"]))), `invalid-program ${site("instructions", 0)}`);
    assert.equal(check(read("author", REF_KEY_T)), `invalid-program ${site("instructions", 0)}`);
    const plan = checked(POLICY);
    const wrong = value(standalone(ar("0d", rec(["ref", "07"])), "80"));
    const r = runProgram(plan, [["q", wrong], ["g", value(G[1])]], ["verdicts"], null, [column("R", R_COORDS, store(), [], true)]);
    assert.equal(refusal(r), `invalid-binding ${site("parameters", 0)}`);
  });
});

describe("other programs", () => {
  test("a self match keeps both operand positions; absent keeps the unmatched rows", () => {
    const self = (mode: string) => onR(I_.match(opd("r"), opd("r"), OK_FIELD, X.literal("00", "f5"), mode));
    const plan = checked(self("present"));
    assert.deepEqual(programInstruction(plan, 0).operands, [{ kind: "parameter", parameter: 0 }, { kind: "parameter", parameter: 0 }]);
    const both = R_ARG(ar(ar("f4"), ar("f5")));
    const run = ran(runProgram(plan, [["r", both]], ["keep"], null, []));
    assert.deepEqual(runResults(run).map((x) => enc(x.value)), [pub("P, true row")]);
    assert.equal(runOperand(run, 0, 0), runOperand(run, 0, 1));
    assert.deepEqual(out(runProgram(checked(self("absent")), [["r", both]], ["keep"], null, [])), [["keep", pub("Q, false row")]]);
  });
  test("a renamed program has another pin and the same results", () => {
    const renamed = program({ params: [decl.param("rr", "relation", OK_T)], instructions: [decl.ins("ff", I_.where(opd("rr"), OK_FIELD))],
      outputs: [decl.out("keep", OK_T, opd("ff", "rows"))] });
    const plan = checked(renamed);
    assert.notEqual(hex(programPin(plan)), TABLE[0]![3]);
    assert.deepEqual(out(runProgram(plan, [["rr", R_ARG(ar(ar("f4"), ar("f5")))]], ["keep"], null, [])), [["keep", pub("P, true row")]]);
  });
  test("a tuple row type supplies relation rows; positions select its items", () => {
    const tupleT = ar("0d", ar("0f", ar("00", "01")));
    const p = program({ params: [decl.param("t", "relation", tupleT)], instructions: [decl.ins("f", I_.where(opd("t"), X.field(X.row, 0)))],
      outputs: [decl.out("o", tupleT, opd("f", "rows"))] });
    const rows = value(standalone(tupleT, ar(ar("f4", ar("01", "01")), ar("f5", ar("02", "01")))));
    assert.deepEqual(out(runProgram(checked(p), [["t", rows]], ["o"], null, [])), [["o", clean(standalone(tupleT, ar(ar("f5", ar("02", "01")))))]]);
  });
  test("two labels for one argument with no instructions", () => {
    const p = program({ params: P_PARAMS, outputs: [decl.out("a", OK_T, opd("r")), decl.out("b", OK_T, opd("r"))] });
    const rows = R_ARG(ar(ar("f5")));
    assert.deepEqual(out(runProgram(checked(p), [["r", rows]], ["b", "a"], null, [])), [["a", pub("P, true row")], ["b", pub("P, true row")]]);
    assert.deepEqual(out(runProgram(checked(p), [["r", rows]], ["b"], null, [])), [["b", pub("P, true row")]]);
  });
  test("a slot with no demanded read checks every column and calls no route", () => {
    const meter = new ProgramWork();
    const run = ran(runProgram(checked(EXTENDED), argsOf(QO1, G[1]), ["asked"], null, [column("R", R_COORDS, store(), [], true)], meter));
    assert.equal(sequenceSteps(runSequence(run)), 0);
    assert.equal(meter.demands.acquire.toJSON !== undefined, true);
    // A malformed column still throws, even with no step.
    assert.throws(() => runProgram(checked(EXTENDED), argsOf(QO1, G[1]), ["asked"], null, [{ ...column("R", R_COORDS, store(), [], true), name: 7 } as never]), TypeError);
  });
});

// ---------------------------------------------------------------------------------------------
// Binding (09 §4 phase 3) with every route armed

describe("binding faults and their order, routes armed", () => {
  const ext = checked(EXTENDED);
  const armed = () => [column("R", R_COORDS, store(), [], true)];
  const q = value(QO1);
  const g = value(G[1]);
  const wrongQ = value(standalone(ar("0d", rec(["ref", "07"])), "80"));
  const wrongG = value(standalone(OK_T, "80"));
  const run = (args: [string, Value][], sel: string[], cols = armed()) => refusal(runProgram(ext, args, sel, null, cols));
  test("root: empty, unknown or repeated selection, an excess argument, columns with no slot", () => {
    assert.equal(run([["q", q], ["g", g]], []), `invalid-binding ${ROOT}`);
    assert.equal(run([["q", q], ["g", g]], ["nope"]), `invalid-binding ${ROOT}`);
    assert.equal(run([["q", q], ["g", g]], ["asked", "asked"]), `invalid-binding ${ROOT}`);
    assert.equal(run([["q", q], ["g", g], ["x", g]], ["asked"]), `invalid-binding ${ROOT}`);
    // The root precedes a missing parameter.
    assert.equal(run([["x", g]], ["asked"]), `invalid-binding ${ROOT}`);
    assert.equal(refusal(runProgram(checked(PROGRAM_P), [["r", R_ARG("80")]], ["keep"], null, armed())), `invalid-binding ${ROOT}`);
  });
  test("parameters in declaration order: missing, repeated and mistyped, even for an empty relation", () => {
    assert.equal(run([["g", g]], ["asked"]), `invalid-binding ${site("parameters", 0)}`);
    assert.equal(run([["q", q], ["q", q], ["g", g]], ["asked"]), `invalid-binding ${site("parameters", 0)}`);
    assert.equal(run([["q", wrongQ], ["g", g]], ["asked"]), `invalid-binding ${site("parameters", 0)}`);
    assert.equal(run([["q", q], ["g", g], ["g", g]], ["asked"]), `invalid-binding ${site("parameters", 1)}`);
    assert.equal(run([["q", q], ["g", wrongG]], ["asked"]), `invalid-binding ${site("parameters", 1)}`);
  });
  test("probe: report arguments in caller order on failure — a mistyped g supplied first still yields parameters[0] for a missing q", () => {
    assert.equal(run([["g", wrongG]], ["asked"]), `invalid-binding ${site("parameters", 0)}`);
  });
  test("probe: skip an unused argument check — a mistyped g refuses even when only asked is selected", () => {
    assert.equal(run([["q", q], ["g", wrongG]], ["asked"]), `invalid-binding ${site("parameters", 1)}`);
  });
  test("probe: skip an unused slot check — no columns refuses at slots[0] even with no read demanded", () => {
    assert.equal(run([["q", q], ["g", g]], ["asked"], []), `invalid-binding ${site("slots", 0)}`);
  });
  test("parameters precede the slot", () => {
    assert.equal(run([["q", q]], ["asked"], []), `invalid-binding ${site("parameters", 1)}`);
  });
});

// ---------------------------------------------------------------------------------------------
// Host inputs, ownership and handles

describe("host inputs: views, ownership, hostile inputs and handles", () => {
  test("offset, Buffer, shared and shadowed views give the same plan; the snapshot is owned", () => {
    const p = unhex(PROGRAM_P);
    const pin = TABLE[0]![3];
    const big = new Uint8Array(p.length + 7);
    big.set(p, 3);
    const views: Uint8Array[] = [big.subarray(3, 3 + p.length), Buffer.from(p)];
    const shared = new Uint8Array(new SharedArrayBuffer(p.length));
    shared.set(p);
    views.push(shared);
    const shadowed = new Uint8Array(p);
    Object.defineProperty(shadowed, "length", { value: 3 });
    Object.defineProperty(shadowed, "byteOffset", { value: 9 });
    views.push(shadowed);
    for (const v of views) assert.equal(hex(programPin(checked(v))), pin);
    // Changing the input after the check changes nothing.
    const plan = checked(views[0]!);
    big.fill(0);
    shared.fill(0);
    assert.equal(hex(programBytes(plan)), clean(PROGRAM_P));
    // Inspection returns fresh copies.
    programBytes(plan).fill(0);
    programPin(plan).fill(0);
    const iface = programInterface(plan);
    (iface.parameters as { name: string }[])[0]!.name = "zzz";
    const ins = programInstruction(plan, 0);
    ins.operands.length = 0;
    (ins.expressions[0]!.path as number[]).push(9);
    assert.equal(hex(programPin(plan)), pin);
    assert.equal(programInterface(plan).parameters[0]!.name, "r");
    assert.deepEqual(programInstruction(plan, 0).operands, [{ kind: "parameter", parameter: 0 }]);
    assert.deepEqual(programInstruction(plan, 0).expressions[0]!.path, [2]);
  });
  test("forged meters, plans and runs, non-octet programs, bad clocks and forged Values throw TypeError", () => {
    const plan = checked(PROGRAM_P);
    const rows = R_ARG("80");
    assert.throws(() => checkProgram(unhex(PROGRAM_P), {} as never), TypeError);
    for (const x of ["88", new ArrayBuffer(4), new DataView(new ArrayBuffer(4)), [0x88]]) assert.throws(() => checkProgram(x as never), TypeError);
    assert.throws(() => runProgram({} as never, [["r", rows]], ["keep"], null, []), TypeError);
    assert.throws(() => runProgram(Object.create(ProgramPlan.prototype), [["r", rows]], ["keep"], null, []), TypeError);
    assert.throws(() => runProgram(new Proxy(plan, {}), [["r", rows]], ["keep"], null, []), TypeError);
    assert.throws(() => runProgram(plan, [["r", rows]], ["keep"], 0 as never, []), TypeError);
    assert.throws(() => runProgram(plan, [["r", Object.create(Value.prototype)]], ["keep"], null, []), TypeError);
    assert.throws(() => runProgram(plan, [["r", new Proxy(rows, {})]], ["keep"], null, []), TypeError);
    assert.throws(() => runProgram(plan, [["r", rows]], ["keep"], null, [], {} as never), TypeError);
    assert.throws(() => runResults({} as never), TypeError);
    assert.throws(() => programPin({} as never), TypeError);
  });
  test("holes, inherited entries and malformed pairs throw TypeError; each entry is read once", () => {
    const plan = checked(PROGRAM_P);
    const rows = R_ARG(ar(ar("f5")));
    // eslint-disable-next-line no-sparse-arrays
    assert.throws(() => runProgram(plan, [, ["r", rows]] as never, ["keep"], null, []), TypeError);
    const inherited: unknown[] = [];
    inherited.length = 1;
    Object.setPrototypeOf(inherited, Object.assign(Object.create(Array.prototype), { 0: ["r", rows] }));
    assert.throws(() => runProgram(plan, inherited as never, ["keep"], null, []), TypeError);
    assert.throws(() => runProgram(plan, [["r"]] as never, ["keep"], null, []), TypeError);
    assert.throws(() => runProgram(plan, [[1, rows]] as never, ["keep"], null, []), TypeError);
    assert.throws(() => runProgram(plan, [["r", rows]], [1] as never, null, []), TypeError);
    assert.throws(() => runProgram(plan, [["r", rows]], ["keep"], null, {} as never), TypeError);
    // Hostile getters: one read of each argument entry, name, value and label.
    const reads: string[] = [];
    const entry = ["r", rows];
    const watched = new Proxy(entry, { get: (o, k) => { reads.push(`arg ${String(k)}`); return Reflect.get(o, k); } });
    const argsArray = new Proxy([watched], { get: (o, k) => { reads.push(`args ${String(k)}`); return Reflect.get(o, k); } });
    const sel = new Proxy(["keep"], { get: (o, k) => { reads.push(`sel ${String(k)}`); return Reflect.get(o, k); } });
    assert.deepEqual(out(runProgram(plan, argsArray as never, sel, null, [])), [["keep", pub("P, true row")]]);
    assert.deepEqual(reads, ["args length", "args 0", "arg length", "arg 0", "arg 1", "sel length", "sel 0"]);
    // A getter that throws propagates unchanged.
    const boom = new Error("host");
    assert.throws(() => runProgram(plan, [new Proxy(entry, { get: () => { throw boom; } })] as never, ["keep"], null, []), (e) => e === boom);
  });
  test("bad inspection positions throw RangeError", () => {
    const plan = checked(POLICY);
    for (const x of [-1, 6, 1.5, "0", Number.NaN]) assert.throws(() => programInstruction(plan, x as never), RangeError);
    assert.throws(() => programOutput(plan, 2), RangeError);
    const run = ran(runProgram(plan, argsOf(qValue([]), G[1]), ["support"], null, [column("R", R_COORDS, store(), [], true)]));
    assert.throws(() => runInstruction(run, 6), RangeError);
    assert.throws(() => runArgument(run, 2), RangeError);
    assert.throws(() => runResult(run, 1), RangeError);
    assert.throws(() => runStepInstruction(run, 2), RangeError);
    assert.throws(() => runOperand(run, 5, 0), RangeError);
    assert.throws(() => runOperand(run, 2, 2), RangeError);
  });
  test("nested calls on one meter stay independent; a reused meter accumulates", () => {
    const meter = new ProgramWork();
    const p = checked(PROGRAM_P);
    const s = withdrawStore();
    const pins = s.pins.get(Q0)!;
    let inner: RunProgramResult | undefined;
    s.pins.set(Q0, () => {
      inner = runProgram(p, [["r", R_ARG(ar(ar("f4"), ar("f5")))]], ["keep"], null, [], meter);
      return pins();
    });
    const plan = checked(POLICY);
    assert.deepEqual(out(runProgram(plan, argsOf(QO1, G[1]), ["verdicts"], null, [column("R", R_COORDS, s, [])], meter)),
      [["verdicts", pub("d, verdicts at 01 and 02")]]);
    assert.deepEqual(out(inner!), [["keep", pub("P, true row")]]);
    assert.equal(meter.runs, 2);
    // A second run on the same meter gives the same answer and adds its own counts.
    const before = meter.demands.demands;
    assert.deepEqual(out(runProgram(plan, argsOf(QO1, G[1]), ["verdicts"], null, [column("R", R_COORDS, withdrawStore(), [])], meter)),
      [["verdicts", pub("d, verdicts at 01 and 02")]]);
    assert.equal(meter.demands.demands - before, 2);
    assert.equal(meter.runs, 3);
  });
  test("a demanded read on empty keys still needs the strict route; with no demanded read the columns are checked only", () => {
    const plan = checked(EXTENDED);
    const { answer: _, ...noAnswer } = column("R", R_COORDS, store(), [], true);
    assert.throws(() => runProgram(plan, argsOf(qValue([]), G[1]), ["copy"], null, [noAnswer as never]), TypeError);
    assert.deepEqual(out(runProgram(plan, argsOf(qValue([]), G[1]), ["asked"], null, [noAnswer as never])), [["asked", clean(qValue([]))]]);
  });

  test("a host exception from a route propagates with no result", () => {
    const s = withdrawStore();
    const boom = new Error("route");
    s.answers.set(Q1, () => { throw boom; });
    assert.throws(() => runProgram(checked(POLICY), argsOf(QO1, G[1]), ["verdicts"], null, [column("R", R_COORDS, s, [])]), (e) => e === boom);
  });
});

// ---------------------------------------------------------------------------------------------
// Limits: exact fit and one over

describe("local limits", () => {
  test("64 instructions fit and 65 stop", () => {
    const n = (k: number) => program({ params: P_PARAMS, instructions: Array.from({ length: k }, (_, i) => decl.ins(`f${i}`, I_.where(opd("r"), OK_FIELD))),
      outputs: [decl.out("keep", OK_T, opd("f0", "rows"))] });
    assert.equal(check(n(64)), "ok");
    assert.throws(() => checkProgram(unhex(n(65))), ExecutionLimit);
  });
  test("64 parameters and 64 outputs fit; 65 stop", () => {
    const params = (k: number) => program({ params: Array.from({ length: k }, (_, i) => decl.param(`r${i}`, "relation", OK_T)), outputs: [decl.out("o", OK_T, opd("r0"))] });
    assert.equal(check(params(64)), "ok");
    assert.throws(() => checkProgram(unhex(params(65))), ExecutionLimit);
    const outs = (k: number) => program({ params: P_PARAMS, outputs: Array.from({ length: k }, (_, i) => decl.out(`o${i}`, OK_T, opd("r"))) });
    assert.equal(check(outs(64)), "ok");
    assert.throws(() => checkProgram(unhex(outs(65))), ExecutionLimit);
  });
  test("16 reads fit and the 17th stops", () => {
    const n = (k: number) => program({ params: [decl.param("q", "relation", I_T)], slots: [decl.slot("s")],
      instructions: Array.from({ length: k }, (_, i) => decl.ins(`h${i}`, I_.read("s", "body", opd("q")))), outputs: [decl.out("o", H_T, opd("h0", "rows"))] });
    assert.equal(check(n(16)), "ok");
    assert.throws(() => checkProgram(unhex(n(17))), ExecutionLimit);
  });
  test("128 expression levels fit and 129 stop", () => {
    // field(row, ok) has two levels; each not adds one.
    const nots = (k: number) => {
      let e = OK_FIELD;
      for (let i = 0; i < k; i += 1) e = X.not(e);
      return onR(I_.where(opd("r"), e));
    };
    assert.equal(check(nots(126)), "ok");
    assert.throws(() => checkProgram(unhex(nots(127))), ExecutionLimit);
  });
  test("arguments and selection: 128 entries fit, 129 stop before any entry", () => {
    const plan = checked(PROGRAM_P);
    const rows = R_ARG("80");
    const many = (k: number): [string, Value][] => [["r", rows], ...Array.from({ length: k - 1 }, (_, i) => [`x${i}`, rows] as [string, Value])];
    assert.equal(refusal(runProgram(plan, many(128), ["keep"], null, [])), `invalid-binding ${ROOT}`);
    assert.throws(() => runProgram(plan, many(129), ["keep"], null, []), ExecutionLimit);
    assert.equal(refusal(runProgram(plan, [["r", rows]], Array.from({ length: 128 }, () => "keep"), null, [])), `invalid-binding ${ROOT}`);
    assert.throws(() => runProgram(plan, [["r", rows]], Array.from({ length: 129 }, () => "keep"), null, []), ExecutionLimit);
  });
  test("one shared acquisition bound: 1,024 uses over both reads fit, 1,026 stop before any callback", () => {
    // Two reads of k keys over one column: 2k logical uses. With empty rosters the exact fit
    // reaches every pin call of the first step and refuses incomplete there.
    const plan = checked(POLICY);
    const refs = (k: number) => Array.from({ length: k }, (_, i) => sha(i.toString(16).padStart(8, "0")));
    let calls = 0;
    const open: ReturnType<typeof column> = {
      name: "R", source: unhex("52"), revision: unhex("01"), boundary: unhex("01"), cutoffs: [],
      pins: () => { calls += 1; return []; },
      lookup: () => { calls += 1; return null; },
      answer: () => { calls += 1; return { response: null, candidates: [] }; },
    };
    assert.equal(refusal(runProgram(plan, argsOf(qValue(refs(512)), G[1]), ["verdicts"], null, [open])), `incomplete ${site("instructions", 0)}`);
    assert.equal(calls, 1_024);
    calls = 0;
    assert.throws(() => runProgram(plan, argsOf(qValue(refs(513)), G[1]), ["verdicts"], null, [open]), ExecutionLimit);
    assert.equal(calls, 0);
  });
  test("lowered private bounds for octets and framed items: exact fit and one over", () => {
    // P is 110 octets and 44 framed items, by hand: the root and its three fixed items (4); T is
    // [13, R] with R = [14, [["ok", 0]]], 8 items; parameters [[r, relation, T]] 3 + 8 = 11 + 1;
    // the empty slots and imports 2; instructions [[f, [where, [r], [field, [row], ok]]]] 12;
    // outputs [[keep, T, [f, rows]]] 1 + 1 + 1 + 8 + 3 = 14.
    const items = 4 + 12 + 2 + 12 + 14;
    const meter = new ProgramWork();
    assert.ok(checkProgramWith(unhex(PROGRAM_P), meter, PROGRAM_LIMITS).ok);
    assert.deepEqual([meter.work.items, meter.syntax], [items, items]);
    const limits = (octets: number, n: number) => lowered({ ...PROGRAM_LIMITS, octets, items: n });
    assert.ok(checkProgramWith(unhex(PROGRAM_P), new ProgramWork(), limits(110, items)).ok);
    assert.throws(() => checkProgramWith(unhex(PROGRAM_P), new ProgramWork(), limits(109, items)), ExecutionLimit);
    assert.throws(() => checkProgramWith(unhex(PROGRAM_P), new ProgramWork(), limits(110, items - 1)), ExecutionLimit);
    assert.throws(() => lowered({ ...PROGRAM_LIMITS, octets: PROGRAM_LIMITS.octets + 1 }), TypeError);
  });
  test("an excessive declared length in a short truncated item fails framing with no large allocation", () => {
    const head = clean(DOMAIN_HEAD + "02" + tx("preview.1"));
    for (const tail of ["5bffffffffffffffff", "9b7fffffffffffffff", "5a7fffffff", "9a7fffffff"]) {
      assert.deepEqual(checkProgram(unhex(head + tail)), { ok: false, reason: "invalid-encoding" });
    }
  });
});

describe("work of one check", () => {
  test("the policy: framing, declarations, names, operands, references, literals, types, occurrences and one hash", () => {
    const meter = new ProgramWork();
    checked(LAB("policy.cbor"), meter);
    // Declarations: 2 parameters, 1 slot, 6 instructions, 2 outputs. Names: q, g, s, h, p, v, m, w,
    // d and the two labels. Operands: h, p, v (2), m, w, d and the two outputs. References: g
    // in m and w. One literal (w's verdict). Four declared types; no none form.
    assert.deepEqual([meter.checks, meter.accepted, meter.octets, meter.declarations, meter.namespace, meter.operands, meter.references, meter.literals, meter.types],
      [1, 1, 937, 11, 11, 9, 2, 1, 4]);
    assert.equal(meter.expressions.checked, 14 + 7 + 11 + 5);
    // The decoded tree has one node per framed item; the literal codec frames w's [0, true] pair
    // (3 items) again when the compiler reaches it.
    assert.equal(meter.work.items, meter.syntax + 3);
    // The snapshot copy and one hash of the 937 octets.
    assert.deepEqual([meter.work.copied, meter.work.hashed], [937, 937]);
  });
  test("refusals count, and a local stop is not a refusal", () => {
    const meter = new ProgramWork();
    checkProgram(unhex(PROGRAM_P + "f6"), meter);
    checkProgram(unhex(onR(ar(tx("WHERE"), opd("r"), OK_FIELD))), meter);
    // Superseded stop (docs/alg2/3-61-reach.md): walk checks, so probe was the local stop here;
    // superseded again (docs/alg2/3-64-ready.md): probe checks, so a batch slot was the local stop;
    // superseded again (docs/alg2/3-65-census.md): a batch slot checks, so the local stop here is a
    // valid program beyond the local limit of 64 slots.
    const slots = Array.from({ length: 65 }, (_, i) => decl.slot(`s${i}`));
    assert.throws(() => checkProgram(unhex(program({ params: P_PARAMS, slots, instructions: [], outputs: [decl.out("o", OK_T, opd("r"))] })), meter), ExecutionLimit);
    assert.deepEqual([meter.checks, meter.accepted, meter.checkRefusals], [3, 0, 2]);
    // Superseded stop (docs/alg2/3-59-union.md): a union is accepted now.
    checkProgram(unhex(onR(ar(tx("union"), opd("r"), opd("r")))), meter);
    assert.deepEqual([meter.checks, meter.accepted, meter.checkRefusals], [4, 1, 2]);
  });
});

describe("program ownership at module and host boundaries", () => {
  test("even the internal entry points keep plan and run state private", () => {
    // A live plan would expose its pin, bytes and mutable name indexes.
    assert.equal("openPlan" in internalProgram, false);
    assert.equal("openRun" in internalProgram, false);
  });

  test("the private check validates the actual limits supplied to it", () => {
    const raised = { ...PROGRAM_LIMITS, items: PROGRAM_LIMITS.items + 1 };
    assert.throws(() => checkProgramWith(unhex(PROGRAM_P), new ProgramWork(), raised), TypeError);
  });

  test("shadowing the item counter cannot bypass the syntax limit", () => {
    const m = new ProgramWork();
    Object.defineProperty(m.work, "items", { value: 0 });
    assert.throws(() => checkProgramWith(unhex(PROGRAM_P), m, { ...PROGRAM_LIMITS, items: 43 }), ExecutionLimit);
  });

  test("shadowed meter properties never affect checking or execution", () => {
    const m = new ProgramWork();
    for (const key of ["checked", "executed"]) Object.defineProperty(m.expressions, key, { value: 0 });
    for (const key of ["work", "expressions", "value", "demands"]) {
      Object.defineProperty(m, key, { get() { throw new Error("shadow meter"); } });
    }
    const p = checked(PROGRAM_P, m);
    assert.equal(programInstruction(p, 0).checked, 2);
    const run = ran(runProgram(p, [["r", R_ARG(ar(ar("f5")))]], ["keep"], null, [], m));
    const ins = runInstruction(run, 0);
    assert.ok(ins.executed);
    assert.equal(ins.occurrences, 2);
  });

  test("a later argument getter cannot replace an earlier argument", () => {
    const args = argsOf(QO1, G[1]);
    const second = args[1]!;
    const empty = value(qValue([]));
    Object.defineProperty(args, 1, { get() { args[0]![1] = empty; return second; } });
    const run = ran(runProgram(checked(EXTENDED), args, ["asked"], null, [column("R", R_COORDS, store(), [], true)]));
    assert.equal(enc(runArgument(run, 0)), clean(QO1));
  });

  test("a later column getter cannot change the first component name", () => {
    const first = { ...column("R", R_COORDS, store(), [], true) };
    const second = column("copy", R_COORDS, store(), [], true);
    const columns = [first, second];
    Object.defineProperty(columns, 1, { get() { first.name = "changed"; return second; } });
    const run = ran(runProgram(checked(POLICY), argsOf(qValue([]), G[1]), ["support"], null, columns));
    assert.deepEqual(sequenceStep(runSequence(run), 0).names, ["R", "copy"]);
  });
});

test("a program column rejects inherited cutoffs and inherited cutoff fields before any route", () => {
  const plan = checked(POLICY);
  const inherited = (values: unknown[], i: number) => {
    const own = values.slice();
    delete own[i];
    return Object.setPrototypeOf(own, values);
  };
  const cutoff = [0, 0n, true];
  for (const cutoffs of [inherited([cutoff], 0), ...cutoff.map((_, i) => [inherited(cutoff, i)])]) {
    const col = { ...column("R", R_COORDS, store(), [], true), cutoffs };
    assert.throws(() => runProgram(plan, argsOf(qValue([]), G[1]), ["support"], null, [col as never]), TypeError);
  }
});

test("bignum literals keep the sign and magnitude from their original spans", () => {
  // Time values 2^64, 2^64 + 1 and -1 - 2^64.
  const time = (sign: string, low: string) => X.literal("04", sign + "490100000000000000" + low);
  const a = time("c2", "00");
  const test = X.bin("and", X.bin("lt", time("c3", "00"), a), X.bin("lt", a, time("c2", "01")));
  const plan = checked(onR(I_.where(opd("r"), test)));
  assert.deepEqual(out(runProgram(plan, [["r", R_ARG(ar(ar("f5")))]], ["keep"], null, [])), [["keep", pub("P, true row")]]);
  assert.equal(check(onR(I_.where(opd("r"), ar(tx("field"), X.row, "c249010000000000000000")))), `invalid-program ${site("instructions", 0)}`);
});

describe("shared instruction types", () => {
  // The Set starts with three type nodes. Replacing a row by a tuple of two copies
  // doubles that count, including the Set node, at each projection.
  const chain = (n: number) => Array.from({ length: n }, (_, i) =>
    decl.ins("p" + i, I_.project(i ? opd("p" + (i - 1), "rows") : opd("r"), X.tuple(X.row, X.row))));
  const withChain = (instructions: string[]) => program({
    params: P_PARAMS, instructions, outputs: [decl.out("o", OK_T, opd("r"))],
  });
  test("the program adapter accepts only genuine checked types", () => {
    const meter = new ExpressionWork();
    const context = makeProgramContext([], () => null, () => null, meter);
    const type = ProgramType.ofValue(R_ARG("80"));
    const check = (t: ProgramType) => checkProgramOperation(["project", ["r"], ["row"]], [["r", "relation", t]], context, meter);
    assert.ok(check(type).ok);
    assert.throws(() => check(Object.create(ProgramType.prototype)), TypeError);
    assert.throws(() => check(new Proxy(type, {})), TypeError);
    assert.throws(() => Reflect.construct(ProgramType, [Symbol(), {}]), TypeError);
  });
  test("later instructions share checked types and charge all their expanded nodes", () => {
    const meter = new ProgramWork();
    const ins = chain(6);
    for (let i = 6; i < 12; i++) ins.push(decl.ins("p" + i, I_.where(opd("p" + (i - 1), "rows"), X.literal("00", "f5"))));
    const plan = checked(withChain(ins), meter);
    assert.equal(meter.expressions.declarationNodes, 3 * (63 + 6 * 64));
    // Only explicit types and literals need building. Even one expanded filter input costs 192.
    assert.equal(meter.value.typeNodes, 2 * (3 + 3) + 6);
    const result = programInstruction(plan, 11).result;
    assert.deepEqual(result, programInstruction(plan, 5).result);
    if (result.kind !== "set" || result.of.kind !== "tuple") assert.fail();
    (result.of.items as ValueType[]).pop();
    assert.notDeepEqual(result, programInstruction(plan, 11).result);
  });
  test("the inferred type must leave room for the empty Set payload", () => {
    // Set({}) has two type nodes. Fifteen doublings use all 65,536 before any payload.
    const t = ar("0d", rec());
    const doubling = (n: number) => program({
      params: [decl.param("r", "relation", t)], instructions: chain(n), outputs: [decl.out("o", t, opd("r"))],
    });
    checked(doubling(14));
    assert.throws(() => checked(doubling(15)), /result set exceeds 65536 expanded nodes/);
  });
  test("two shared types still exceed the declaration limit together", () => {
    const k = X.literal("00", "f5");
    // 49,152 + 24,576 expanded nodes, each separately within the limit.
    const match = I_.match(opd("p13", "rows"), opd("p12", "rows"), k, k, "present");
    assert.throws(() => checked(withChain([...chain(14), decl.ins("m", match)])), /construction exceeds 65536 expanded nodes/);
  });
});

test("invalid read references refuse at the read; a body result used directly as keys is invalid (3.40)", () => {
  const read = (keys: string) => program({
    params: [decl.param("q", "relation", I_T)], slots: [decl.slot("s")],
    instructions: [decl.ins("h", I_.read("s", "body", opd("q"))), decl.ins("p", I_.read("s", "proof", keys)),
      decl.ins("later", I_.read("s", "body", opd("q")))],
    outputs: [decl.out("o", H_T, opd("h", "rows"))],
  });
  for (const name of ["p", "q", "later", "missing"]) {
    assert.equal(check(read(opd(name, "rows"))), `invalid-program ${site("instructions", 1)}`);
  }
  assert.equal(check(read(opd("h", "nope"))), `invalid-program ${site("instructions", 1)}`);
  // Obsolete deferral (3.39): h's rows are {key, value Header}, not the key schema {ref Ref}.
  assert.equal(check(read(opd("h", "rows"))), `invalid-program ${site("instructions", 1)}`);
});
