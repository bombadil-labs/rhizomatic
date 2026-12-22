// Slice 4.29 (docs/alg2/4-29-attribution.md), evidence 4: what a missing answer hides in vectors/alg2/replay.md
// §57. Each case is one change to the source of ./attribution-fixture.ts, on a fresh run and on an offline
// verification of a claim. The sites below follow from the program: the probe of pass use j is instruction
// j and its read is instruction 8 + j. Each refused run is also bounded by its callbacks: what was asked
// before the refusal shows which check failed.
//
// Derivation, for the Rust export.
//   O2's proof       use 5 (r3, key R2). Its probe needs coverage alone, so only instruction 11 refuses.
//   silence          K's observation of J is required for a commitment too (04 §3), so p3 refuses first.
//   crt at 1         use 11 (r7). The other three empty responses have three other types and digests.
//   expired pointer  K's receipt commits to the one-row response from 0 and J observed that receipt. The
//                    row matches O3's body and the key. O3 ends at 1, so it is outside every index at 1.
//                    r7 is the only strict read: no earlier response can imply or contradict the row.
//                    Two controls isolate validity. The same row and body with the same kind of evidence
//                    pass at 0. The empty response passes at 1 with otherwise equal evidence.
//   omission         K's receipt commits to O1.0 and O3.4. Each has its body, so r0 alone is valid. r1's
//                    Header for O2 supplies O2's body, whose pointer 0 is External(at, L, C2) and must be
//                    in the location response. That response is earlier, and r1 exposes the fault: 9.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { inspectCoverage } from "../src/coverage.ts";
import { demandAt } from "../src/demands.ts";
import { runInstruction, runProbe } from "../src/program.ts";
import { encodeRequest } from "../src/request.ts";
import { checkResponse, rowEvidence } from "../src/response.ts";
import { encodeObservation, resultBytes } from "../src/result.ts";
import { inspectStrict, strictMisses } from "../src/strict.ts";
import { itemsOf } from "./accord-fixture.ts";
import { calculated, stage } from "./calculation-fixture.ts";
import {
  author, bodyHex, header, O1_SPEC, OBSERVATION, observation, pointer, proofRow, response, row, tg, unhex, wrap, type BodySpec,
} from "./hand.ts";
import { claimOf, type Claim } from "./question-fixture.ts";
import { answersOf, type Verified } from "./reproduce-fixture.ts";
import { refusalItem } from "./result-fixture.ts";
import type { Retained } from "./retain-fixture.ts";
import { enc, graphOf, refusal } from "./restrictions-helpers.ts";
import {
  ask, ATTRIBUTION, attributionRun, BODY, C1, callsBy, deliver, entriesAt, evidenceOf, EXPIRED, hex, itemsBy, J, K, KEYS, L, loseSilence, OMISSION, outputHex, P_OUTS, PASS,
  positionsOf, REF, rowsAt, sha, verifyAttribution, visible, withhold, type Call, type Question, type Row, type Vary,
} from "./attribution-fixture.ts";

const GRAPH = graphOf(ATTRIBUTION, []);
const claimBy = (o: Question): Claim => {
  const x = itemsBy(o);
  return claimOf(x.evaluation, x.basis, x.invocation);
};
const incomplete = (k: number) => `incomplete [["instructions",${k}]]`;
/** A refusal discloses its reason and full site alone (12 §1): no run, result, Basis or record. */
function refused(p: Retained, k: number): void {
  assert.equal(refusal(p.r.outcome), incomplete(k));
  assert.ok(!p.r.outcome.ok && !("run" in p.r.outcome));
  assert.equal(hex(resultBytes(encodeObservation(p.r.outcome.observation))), refusalItem("incomplete", [["instructions", k]]));
  assert.deepEqual([p.r.basis, p.r.links, p.r.record], [null, null, null]);
}
const answers = (log: readonly unknown[]) => (log as Call[]).filter((c) => c.kind === "answer").map((c) => c.arg);
/** Success, with the caller's deliveries at these table positions in this order. */
function verifies(v: Verified, deliveries: readonly number[]): void {
  assert.deepEqual([v.r.ok, v.meter.verified, v.meter.executions, answersOf(v.log)], [true, 1, 1, deliveries]);
}
/** The question matched, and the claim failed later. */
function fails(v: Verified, at: "coverage" | "execution"): void {
  const m = v.meter;
  assert.deepEqual([v.r.ok, m.verified, m.question.bindings, m.question.root.matches, m.comparisons], [false, 0, 1, 1, 0]);
  // Listed evidence is checked before anything runs. Only a repeated run asks for a response.
  assert.deepEqual([m.listings, m.executions, m.assemblies], [1, at === "coverage" ? 0 : 1, 0]);
}
const REPORTS = ask("Reports", 0n);
const FULL = ask("Full", 0n);
const FULL_ORDER = positionsOf(entriesAt(0n));

describe("§57: responses and observations withheld", () => {
  test("O2's empty proof response at 0: Reports verifies; Full fails, and a fresh Full refuses at instructions[11]", () => {
    const vary = withhold(5);
    verifies(verifyAttribution(claimBy(REPORTS), REPORTS, { vary }), []);
    assert.ok(attributionRun(REPORTS, vary).r.outcome.ok);
    fails(verifyAttribution(claimBy(FULL), FULL, { vary }), "execution");
    const p = attributionRun(FULL, vary);
    refused(p, 11);
    // r3 asked for R2's, R1's and R3's responses; no later read ran.
    assert.deepEqual(answers(p.log), entriesAt(0n).slice(0, 8).map((e) => e.q));
  });
  test("K's observation of J's silence for that question: both verifications fail and both fresh runs refuse at instructions[3]", () => {
    const vary = loseSilence(5);
    for (const o of [REPORTS, FULL]) {
      const v = verifyAttribution(claimBy(o), o, { vary });
      fails(v, "coverage");
      assert.deepEqual(answersOf(v.log), []);
      const p = attributionRun(o, vary);
      refused(p, 3);
      assert.deepEqual(answers(p.log), []);
    }
  });
  test("crt's empty response at 1: Full refuses at instructions[15], and another question's empty response is no substitute", () => {
    const o = ask("Full", 1n);
    const es = entriesAt(1n);
    fails(verifyAttribution(claimBy(o), o, { vary: withhold(11) }), "execution");
    const p = attributionRun(o, withhold(11));
    refused(p, 15);
    assert.deepEqual(answers(p.log), es.map((e) => e.q), "t, rt and ct had delivered their empty responses");
    for (const other of [8, 9, 10]) {
      assert.equal(es[other]!.rows.length, 0);
      const vary = deliver(11, es[other]!.response, []);
      refused(attributionRun(o, vary), 15);
      fails(verifyAttribution(claimBy(o), o, { vary }), "execution");
    }
    // Its own twelve responses pass.
    assert.ok(attributionRun(o).r.outcome.ok);
  });
});

describe("§57: a signed response holding an expired pointer", () => {
  const outputs = [...P_OUTS, "r7Out"];
  const honest: Question = { at: 1n, outputs };
  const expired: Question = { at: 1n, outputs, change: EXPIRED };
  const e = entriesAt(1n, EXPIRED)[11]!;
  const old = entriesAt(0n)[11]!;

  test("derived alone: the question is for 1, the response is the one from 0, and new evidence commits to exactly it", () => {
    assert.deepEqual([e.response, e.rows], [old.response, rowsAt(7, 0, 0n)]);
    assert.deepEqual(e.rows.map((r) => [r.name, r.position]), [["O3", 2]]);
    assert.ok(e.q !== old.q && e.q === entriesAt(1n)[11]!.q);
    assert.deepEqual(e.evidence, evidenceOf(entriesAt(1n)[11]!.q, old.digest, "5a"));
    // The target is valid at 1. The body that contains the pointer is not.
    assert.deepEqual([visible("O1", 1n), visible("O3", 1n), visible("O3", 0n)], [true, false, true]);
    // Every other question keeps its evidence at 1.
    assert.deepEqual(entriesAt(1n, EXPIRED).slice(0, 11), entriesAt(1n).slice(0, 11));
  });
  test("the receipt and both observations pass at 1 before the read refuses at instructions[15]", () => {
    // The eight probes accept the new receipt under its new pin, so the report alone is a success.
    const probes = attributionRun({ at: 1n, outputs: P_OUTS, change: EXPIRED });
    assert.ok(probes.r.outcome.ok, refusal(probes.r.outcome));
    const d = demandAt(runProbe(probes.r.outcome.run, 7).demands, 0);
    const cov = inspectCoverage(d.coverage);
    assert.equal(hex(encodeRequest(d.request)), e.q);
    assert.deepEqual([cov.disposition, cov.qualification, hex(cov.digest!)], ["complete", 2, sha(e.response)]);
    assert.deepEqual([hex(cov.issuers[1]!.observation.bytes), hex(cov.issuers[1]!.receipt!.bytes), cov.issuers[1]!.receipt!.proofs.map(hex)],
      [hex(e.evidence.ofK), hex(e.evidence.receipt), [hex(author(e.evidence.receipt))]]);
    const p = attributionRun(expired);
    refused(p, 15);
    assert.deepEqual(answers(p.log), [e.q], "the only strict read");
    assert.deepEqual(p.log, callsBy(expired), "every pin and lookup of the probes, then the one delivery");
  });
  test("validity alone decides: the row passes at 0, the empty response passes at 1, and the delivered bytes match the commitment", () => {
    // Control 1: the same response and body under evidence of the same shape for the question at 0.
    const zero: Question = { at: 0n, outputs, change: { ...EXPIRED, rows: rowsAt(7, 0, 0n) } };
    assert.deepEqual(entriesAt(0n, zero.change)[11]!.response, e.response);
    const at0 = attributionRun(zero);
    assert.ok(at0.r.outcome.ok, refusal(at0.r.outcome));
    const x = runInstruction(at0.r.outcome.run, 15);
    assert.ok(x.executed && x.read !== null);
    // Control 2: at 1 the empty response under an equally new receipt and token.
    const empty: Question = { at: 1n, outputs, change: { use: 11, rows: [], token: "5a" } };
    const at1 = attributionRun(empty);
    assert.ok(at1.r.outcome.ok, refusal(at1.r.outcome));
    const y = runInstruction(at1.r.outcome.run, 15);
    assert.ok(y.executed && y.read !== null);
    assert.deepEqual(strictMisses(y.read), [0]);
    // Control 3: under the honest commitment at 1 the same delivery fails at the same site by its digest.
    // The case above cannot stop there: its receipt has the digest of exactly these bytes.
    refused(attributionRun(honest, deliver(11, e.response, e.rows)), 15);
    assert.notEqual(entriesAt(1n)[11]!.digest, e.digest);
    assert.ok(hex(e.evidence.receipt).includes(sha(e.response)));
  });
  test("offline: the honest claim verifies with one delivery; a purported claim calculates and fails on repetition", () => {
    verifies(verifyAttribution(claimBy(honest), honest), [7]);
    const claim = claimBy(expired);
    assert.equal(stage(claim.basis, GRAPH), "pass", "the calculation has typed rows and no body to test");
    const v = verifyAttribution(claim, expired);
    fails(v, "execution");
    assert.deepEqual(answersOf(v.log), [7]);
  });
});

describe("§57: O2.0 omitted from the location response", () => {
  const omit = (o: Question): Question => ({ ...o, change: OMISSION });
  const only = (l: string): Question => omit({ at: 0n, outputs: [...P_OUTS, l] });

  test("Reports still verifies under the new pins, at §57's new Replay item", () => {
    const o = omit(REPORTS);
    const claim = claimBy(o);
    assert.equal(sha(claim.replay), "b5088a71b21feccf3ae142428d07e810d4190d61d465b028530212518289ddea");
    const p = attributionRun(o);
    assert.deepEqual({ ...itemsOf(p) }, { ...itemsBy(o) });
    assert.equal(itemsBy(o).answer, itemsBy(REPORTS).answer, "the reports show no change");
    verifies(verifyAttribution(claim, o), []);
    // The original claim names the original observation, which these pins no longer accept.
    fails(verifyAttribution(claimBy(REPORTS), o), "coverage");
  });
  test("the location read passes; the author read exposes the missing pointer at instructions[9]", () => {
    // The location response on its own is a success with O1.0 and O3.4.
    const alone = attributionRun(only("r0Out"));
    assert.ok(alone.r.outcome.ok, refusal(alone.r.outcome));
    const x = runInstruction(alone.r.outcome.run, 8);
    assert.ok(x.executed);
    assert.equal(enc(x.value), outputHex("r0Out", entriesAt(0n, OMISSION)));
    // In Full the location read completed, or instruction 8 would refuse. The author answer came next.
    const p = attributionRun(omit(FULL));
    refused(p, 9);
    const es = entriesAt(0n, OMISSION);
    assert.deepEqual(answers(p.log), [es[0]!.q, es[1]!.q]);
    // O2's body is what r1 adds: its pointer 0 is at L and its Ref is absent from the location rows.
    const y = attributionRun(only("r1Out"));
    assert.ok(y.r.outcome.ok, refusal(y.r.outcome));
    const r1 = runInstruction(y.r.outcome.run, 9);
    assert.ok(r1.executed && r1.read !== null);
    const d = demandAt(inspectStrict(r1.read).demands, 0);
    assert.ok(d.mode === "strict");
    assert.equal(hex(rowEvidence(d.response, 0).body), hex(BODY.O2));
    assert.ok(!es[0]!.response.includes(sha(BODY.O2)));
    // The same pair of reads agrees once the original three rows are delivered under their own receipt.
    assert.ok(attributionRun({ at: 0n, outputs: [...P_OUTS, "r0Out", "r1Out"] }).r.outcome.ok);
    refused(attributionRun(omit({ at: 0n, outputs: [...P_OUTS, "r0Out", "r1Out"] })), 9);
  });
  test("the purported Full claim: §57's Basis and Replay, a passing calculation and a failed repetition", () => {
    const o = omit(FULL);
    const claim = claimBy(o);
    assert.deepEqual([claim.basis.length / 2, sha(claim.basis), sha(claim.replay)], [
      10514, "d6e8cd6700bad2115732ee9c064d2b090cc68edf76eec415131ebfead200340a", "3381e5645d4981032eb2ab6a0a2d1976933446ca2add48c627eeba52f501c0d5",
    ]);
    calculated(claim.basis, GRAPH);
    const v = verifyAttribution(claim, o);
    fails(v, "execution");
    assert.deepEqual(answersOf(v.log), [8, 0], "the repetition asked for location and author, then stopped");
    // Under the original pins the claim's evidence is refused before any execution.
    fails(verifyAttribution(claim, FULL), "coverage");
  });
  test("Reports with r1Out alone gives all three Headers and verifies with just the author response", () => {
    const o = only("r1Out");
    const claim = claimBy(o);
    assert.equal(sha(claim.replay), "4310dd7ce14896e8a9a67a3474d68ed83c5ab0f4bdb6df25d4081c61e57a0f66");
    const p = attributionRun(o);
    assert.deepEqual({ ...itemsOf(p) }, { ...itemsBy(o) });
    assert.deepEqual(answers(p.log), [entriesAt(0n)[1]!.q]);
    assert.deepEqual(entriesAt(0n)[1]!.rows.map((r) => r.name), ["O2", "O1", "O3"]);
    const held = (position: number) => {
      assert.equal(position, 0, "only the author response");
      return { response: Uint8Array.from(Buffer.from(entriesAt(0n)[1]!.response, "hex")), candidates: [BODY.O2, BODY.O1, BODY.O3] };
    };
    verifies(verifyAttribution(claim, o, { held }), [0]);
  });
  test("under the original coverage the shortened rows miss their commitment at instructions[8]", () => {
    const short = entriesAt(0n, OMISSION)[0]!;
    const vary: Vary = deliver(0, short.response, short.rows);
    const p = attributionRun(FULL, vary);
    refused(p, 8);
    assert.deepEqual(answers(p.log), [entriesAt(0n)[0]!.q]);
    const v = verifyAttribution(claimBy(FULL), FULL, { vary });
    fails(v, "execution");
    assert.deepEqual(answersOf(v.log), [8]);
    verifies(verifyAttribution(claimBy(FULL), FULL), FULL_ORDER);
  });
});

test("which assertion did K sign: no proof K made of a receipt answers for O2", () => {
  // A proof row for O2 whose proof K really made, of K's own receipt. K's receipt commits to exactly this
  // response, O2's body is supplied and r3 is the only strict read. The proof's Ref is not O2's.
  const claiming = (proof: Uint8Array): Question => ({
    at: 0n, outputs: [...P_OUTS, "r3Out"], change: { use: 5, token: "5b", rows: [{ name: "O2", position: null, value: proofRow(hex(proof), REF.O2, K) }] },
  });
  const issuer = author(entriesAt(0n)[5]!.evidence.receipt);
  assert.ok(hex(issuer).includes(K) && !hex(issuer).includes(REF.O2));
  assert.ok(attributionRun({ ...claiming(issuer), outputs: P_OUTS }).r.outcome.ok, "its commitment alone is accepted");
  refused(attributionRun(claiming(issuer)), 11);
  // Control, not a holding of §57: the same row with a proof of O2 itself would pass. Only the proof differs.
  assert.ok(attributionRun(claiming(author(BODY.O2))).r.outcome.ok);
});

test("an incoming row belongs to its exact key: a wider answer under its own receipt refuses a role or context question", () => {
  // Not holdings of §57. Each response is complete for another question and re-keyed to this one, its receipt
  // commits to exactly it, O3's body is supplied and valid at 0, and its read is the only strict one.
  // Only the row check against the key's role or context (04 §2) can refuse it.
  const wider = (use: number, pass: number, rows: readonly Row[]): Question => ({ at: 0n, outputs: [...P_OUTS, `r${pass}Out`], change: { use, rows, token: "5c" } });
  const t = rowsAt(4, 0, 0n);
  for (const [use, pass, rows, why] of [
    [9, 5, t, "rt given t's rows: O3.1 and O3.3 have role checks"], [10, 6, t, "ct given t's rows: O3.0 and O3.3 have a context"],
    [11, 7, rowsAt(6, 0, 0n), "crt given ct's rows: O3.1 has role checks"], [11, 7, rowsAt(5, 0, 0n), "crt given rt's rows: O3.0 has a context"],
  ] as const) {
    assert.ok(attributionRun({ ...wider(use, pass, rows), outputs: P_OUTS }).r.outcome.ok, `${why}: the commitment alone is accepted`);
    const p = attributionRun(wider(use, pass, rows));
    refused(p, 8 + pass);
    assert.deepEqual(answers(p.log), [entriesAt(0n)[use]!.q], why);
    // Control: the exact rows under an equally new receipt pass.
    assert.ok(attributionRun(wider(use, pass, rowsAt(pass, 0, 0n))).r.outcome.ok, why);
  }
});

// 06 §4. The first probe asks for location. Its rows and their digest agree across the two clocks.
// Give the requested q a roster and real signed bodies. Change only the evidence behind its pins.
describe("§57: history and zero cannot borrow each other's signed evidence", () => {
  for (const selection of ["Reports", "Full"] as const) {
    for (const [at, other] of [[null, 0n], [0n, null]] as const) {
      const o = ask(selection, at);
      const here = entriesAt(at)[0]!;
      const there = entriesAt(other)[0]!;
      const foreign = there.evidence;
      const local = here.evidence;
      // A new observation for the correct q lists a genuine receipt for the other q.
      const receiptOnly = {
        ...local, receipt: foreign.receipt,
        ofK: wrap(J, OBSERVATION, observation(here.q, K, "5d", [sha(foreign.receipt)])),
      };
      for (const [which, evidence, follow] of [
        ["both observations", foreign, false],
        ["silence alone", { ...local, ofJ: foreign.ofJ }, true],
        ["receipt alone", receiptOnly, true],
      ] as const) {
        test(`${selection} at ${at ?? "history"} refuses ${which} from ${other ?? "history"}`, () => {
          assert.notEqual(here.q, there.q);
          assert.equal(here.response, there.response);
          const changed = { ...o, change: { use: 0, evidence } };
          const p = attributionRun(changed);
          refused(p, 0);
          // Inspect both observations. Follow K's receipt only if J's observation of K names this q,
          // even when K's observation of J's silence failed. No answer or later pin may be requested.
          const bodies = [evidence.ofJ, evidence.ofK, ...(follow ? [evidence.receipt] : [])];
          assert.deepEqual(p.log, [
            { route: "S", kind: "pins", arg: here.q },
            ...bodies.map((b) => ({ route: "S", kind: "lookup", arg: sha(b) })),
          ]);
          // Bind the correct invocation and carry the changed pins and proofs into the evaluation.
          // A wrong root or a stale evaluation address would fail before the coverage check.
          const claim = claimBy(changed);
          assert.equal(claim.basis, itemsBy(o).basis);
          const v = verifyAttribution(claim, changed);
          fails(v, "coverage");
          const refs = [evidence.ofJ, evidence.ofK, evidence.receipt].map((b) => sha(b));
          const lookups = v.log.filter((c) => c[0] === "resolve" && refs.includes(c[1]));
          assert.deepEqual(lookups, bodies.map((b) => ["resolve", sha(b)]));
          assert.deepEqual(answersOf(v.log), []);
        });
      }
    }
  }
});

// Additional controls for the individual row check, before any cross-index implications (04 §4).
// A valid signature and matching digest do not make a row eligible for the key, or its Header true.
test("location and author check each signed response against the exact key and body", () => {
  function check(j: 0 | 1, spec: BodySpec, value: string, token: string) {
    const body = unhex(bodyHex(spec));
    const pass = PASS[j]!;
    const bytes = unhex(response(pass.keyT, pass.valueT, [row(KEYS[pass.param]![0]!, value)]));
    const e = entriesAt(0n)[j]!;
    const change = { use: j, evidence: evidenceOf(e.q, sha(bytes), token) };
    const p = attributionRun({ ...REPORTS, change });
    assert.ok(p.r.outcome.ok);
    const d = demandAt(runProbe(p.r.outcome.run, j).demands, 0);
    assert.equal(hex(inspectCoverage(d.coverage).digest!), sha(bytes));
    return checkResponse(d.request, d.coverage, bytes, [body]);
  }
  const bad = { ok: false, reason: "incomplete" };
  for (const scheme of ["at", "AT"]) {
    const target = tg.ext(scheme, L, C1);
    const spec: BodySpec = { pointers: [["observed", target, null]] };
    const value = pointer(null, 0, sha(bodyHex(spec)), "observed", target);
    const result = check(0, spec, value, scheme === "at" ? "60" : "61");
    if (scheme === "at") assert.ok(result.ok);
    else assert.deepEqual(result, bad);
  }
  const k = O1_SPEC;
  const j = { ...k, author: J };
  const ref = sha(bodyHex(k));
  assert.ok(check(1, k, header(ref, k), "62").ok);
  assert.deepEqual(check(1, j, header(sha(bodyHex(j)), j), "63"), bad);
  assert.deepEqual(check(1, k, header(ref, { ...k, authored: 0n }), "64"), bad);
});
