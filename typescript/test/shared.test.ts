// Slice 3.45 (docs/alg2/3-45-shared-evidence.md): which answer served both the reader and the
// withdrawal? Supplied strict reads and corrections in one comparison (discovery §21 with §§8, 10,
// 16 and 18–20, coverage §§6–8 and 12, the handoff).
//
// Every question, response, output Set and rule expression below is assembled by the hand encoder of
// ./hand.ts, ./policy-fixture.ts and ./shared-fixture.ts, and the coverage evidence is the signed
// Withdraw file. Each published §21 length and digest, every entry number, use, visit, miss,
// contributor, judgment and count is derived by hand in the first describe block, before any witness
// call, from the §21 tables, coverage §6, chapter 08 §§3–6 and the 3.25 and 3.34 work rules. Each
// route is keyed: it accepts exactly the listed inputs, throws on anything else and logs its route
// and argument.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  correctionEndpoints, correctionFields, correctionJudgment, correctionRead, correctionReadContributors, correctionReadOf, correctionReadRow,
  correctionVisit, inspectCorrection, type Correction,
} from "../src/correct.ts";
import { demandAt, demandCount, DemandsWork } from "../src/demands.ts";
import { encodeRequest } from "../src/request.ts";
import { inspectResponse } from "../src/response.ts";
import {
  acquireShared, isSharedRun, sharedDemands, sharedEntries, sharedEntry, sharedEntryFields, sharedNames, sharedStep, sharedSteps, sharedUse,
  sharedUseCount, sharedUses, type SharedResult, type SharedRun, type SharedStep,
} from "../src/shared.ts";
import { inspectStanding, standingDecision } from "../src/standing.ts";
import { strictValue } from "../src/strict.ts";
import { encodeValue, inspectJudgment, type Value } from "../src/value.ts";
import { section } from "./slots-fixture.ts";
import { guarded } from "./threshold-fixture.ts";
import {
  BATCHES, BODY0, callsFor, clean, columnsOf, deliveredOf, ENTRIES, FIRST, fourSteps, hex, instruction24, ma, mb, n, OUT1, OUT3, PROOF2,
  published, QUESTION, sha, unhex, USES, withdraw, type Call,
} from "./shared-fixture.ts";

const bytesOf = (v: Value) => hex(encodeValue(v).bytes);
const NAME: Record<string, string> = { [ma]: "a", [mb]: "b", [n]: "n" };
const nameOf = (b: Uint8Array) => NAME[hex(b)] ?? hex(b);

// ---------------------------------------------------------------------------------------------
// Hand derivations of §21, before any witness call

describe("§21 by hand", () => {
  test("instruction 24 of One, both test lists and the published bytes", () => {
    // One's instruction 24 equals the hand encoding of the two tests used below, word for word.
    assert.equal(section("one.cbor", 6)[24], instruction24("suppress"));
    // Entries by first use across the table: 14 distinct of 26 uses, matching the published numbers.
    assert.equal(USES.length, 26);
    assert.equal(FIRST.length, 14);
    assert.deepEqual(BATCHES.map((b) => b.qs.map((x) => FIRST.indexOf(x))), ENTRIES);
    assert.deepEqual(FIRST, [8, 6, 13, 16, 10, 19, 11, 20, 18, 12, 15, 14, 17, 9]);
    published("All uses", USES.map((x) => QUESTION[x]!.q).join(""));
    published("First uses", FIRST.map((x) => QUESTION[x]!.q).join(""));
    const lab = withdraw();
    published("Observation Refs", FIRST.map((x) => sha(lab.evidence.get(QUESTION[x]!.q)!.o)).join(""));
    published("Responses", FIRST.map((x) => QUESTION[x]!.resp).join(""));
    published("0 body", BODY0);
    published("2 proof", PROOF2);
    // Step 1: n suppresses b, effective because nothing reached n; a and n stand. Causes of b, a and n.
    published("1 survivors", OUT1.survivors);
    published("1 causes", OUT1.causes);
    published("1 decisions", OUT1.decisions);
    // Step 3: n → b ignored, ineffective; b and a survive with empty cause sets.
    published("3 survivors", OUT3.survivors);
    published("3 causes", OUT3.causes);
    published("3 decisions", OUT3.decisions);
  });

  test("the work table: uses, octets, entries, deliveries, candidates and rule steps", () => {
    const lab = withdraw();
    // Uses by kind: reads 2 + 2; incoming 6 + 4; endpoint 6 + 6; no source read (no pointer site).
    const kinds = { read: 0, incoming: 0, endpoint: 0 };
    for (const b of BATCHES) kinds[b.kind] += b.qs.length;
    assert.deepEqual(kinds, { read: 4, incoming: 10, endpoint: 12 });
    // Steps 4, widths 1 + 6 + 1 + 6 = 14; question octets per step 178, 1,214, 180, 988.
    const perStep = [0, 1, 2, 3].map((s) => BATCHES.filter((b) => b.step === s).flatMap((b) => b.qs).reduce((x, q) => x + unhex(QUESTION[q]!.q).length, 0));
    assert.deepEqual(perStep, [178, 1_214, 180, 988]);
    // Delivered octets of the 14 first uses: 1,393 q + 2,656 responses + the evidence and six bodies = 17,142.
    const delivered = FIRST.reduce((x, q) => x + deliveredOf(QUESTION[q]!, lab.evidence.get(QUESTION[q]!.q)!), 0);
    assert.equal(delivered, 17_142);
    // The six assertion deliveries: b, a, n (13), n (10), n (11), b (9): 3 × 178 + 3 × 117.
    const bodies = FIRST.flatMap((q) => QUESTION[q]!.candidates.map((c) => c.length));
    assert.deepEqual(bodies.length, 6);
    assert.equal(bodies.reduce((x, y) => x + y, 0), 3 * 178 + 3 * 117);
    // Candidates: two lookups per entry, each one body and one proof (56), and the six bodies.
    assert.equal(14 * 2 * 2 + bodies.length, 62);
  });
});

// ---------------------------------------------------------------------------------------------
// Running §21

function ok(r: SharedResult): SharedRun {
  assert.ok(r.ok, `expected a run, got ${r.ok ? "" : `${r.reason} at ${r.step}`}`);
  assert.ok(isSharedRun(r.run));
  return r.run;
}
const outcome = (r: SharedResult) => (r.ok ? "passed" : `${r.reason}@${r.step}`);
const outputsOf = (c: Correction) => {
  const st = inspectStanding(inspectCorrection(c).standing);
  return { survivors: bytesOf(st.survivors), causes: bytesOf(st.causes), decisions: bytesOf(st.decisions) };
};
const correctionAt = (run: SharedRun, s: number): Correction => {
  const x = sharedStep(run, s);
  assert.equal(x.kind, "correct");
  return (x as { correction: Correction }).correction;
};

describe("§21 in the original order", () => {
  test("every callback, entry, use, output, link and count", () => {
    const lab = withdraw();
    const log: Call[] = [];
    const meter = new DemandsWork();
    let armed = false;
    const columns = columnsOf(lab, log).map((c) => guarded(c, () => {
      if (armed) assert.fail("store callback during inspection");
    }));
    const run = ok(acquireShared(null, columns, fourSteps(), meter));
    armed = true;

    // Callbacks: each batch asks only its new entries: pins, answers, then lookups.
    const seen = new Set<number>();
    const expected: Call[] = [];
    for (const b of BATCHES) {
      const fresh = b.qs.filter((x) => !seen.has(x));
      for (const x of fresh) seen.add(x);
      expected.push(...callsFor(fresh, lab.evidence));
    }
    assert.deepEqual(log, expected);

    // Entries by (step, kind, demand), as published.
    assert.equal(sharedEntries(run), 14);
    assert.equal(sharedUseCount(run), 26);
    for (let i = 0; i < BATCHES.length; i += 1) {
      const b = BATCHES[i]!;
      assert.deepEqual(b.qs.map((_, d) => sharedEntry(run, b.step, b.kind, b.first + d)), ENTRIES[i], `batch ${i}`);
    }
    // Every use in batch order and the question of each entry.
    let u = 0;
    for (let i = 0; i < BATCHES.length; i += 1) {
      const b = BATCHES[i]!;
      for (let d = 0; d < b.qs.length; d += 1, u += 1) {
        assert.deepEqual(sharedUse(run, u), { step: b.step, kind: b.kind, demand: b.first + d, entry: ENTRIES[i]![d] });
      }
    }
    for (let e = 0; e < 14; e += 1) {
      const f = sharedEntryFields(run, e);
      const x = QUESTION[FIRST[e]!]!;
      assert.equal(hex(encodeRequest(f.request)), x.q);
      assert.equal(f.name, x.component);
      assert.equal(sharedNames(run)[f.column], x.component);
      assert.equal(f.demand.mode, "strict");
      assert.ok(f.demand.mode === "strict" && hex(inspectResponse(f.demand.response).bytes) === x.resp);
    }
    // Entry 0, b's header from M: read demand 0 of step 0, endpoint 4 of step 1 and endpoint 5 of step 3.
    assert.deepEqual(sharedUses(run, 0), [
      { step: 0, kind: "read", demand: 0 }, { step: 1, kind: "endpoint", demand: 4 }, { step: 3, kind: "endpoint", demand: 5 }]);
    // Entry 6, J's proof of n in M: endpoint 2 of step 1, read 1 of step 2, endpoint 3 of step 3.
    assert.deepEqual(sharedUses(run, 6), [
      { step: 1, kind: "endpoint", demand: 2 }, { step: 2, kind: "read", demand: 1 }, { step: 3, kind: "endpoint", demand: 3 }]);
    // Entry 2, n's occurrence at b: incoming 0 of step 1 and incoming 1 of step 3.
    assert.deepEqual(sharedUses(run, 2), [{ step: 1, kind: "incoming", demand: 0 }, { step: 3, kind: "incoming", demand: 1 }]);
    // Entries 7 and 8, A's completed misses: proof n, then body b.
    assert.deepEqual(sharedUses(run, 7), [{ step: 1, kind: "endpoint", demand: 3 }, { step: 3, kind: "endpoint", demand: 2 }]);
    assert.deepEqual(sharedUses(run, 8), [{ step: 1, kind: "endpoint", demand: 5 }, { step: 3, kind: "endpoint", demand: 4 }]);
    // The same DemandEntry backs every use of one entry.
    const c1 = correctionAt(run, 1);
    const c3 = correctionAt(run, 3);
    const s0 = sharedStep(run, 0);
    assert.ok(s0.kind === "read");
    assert.equal(demandAt(s0.demands, 0), sharedEntryFields(run, 0).demand);
    assert.equal(demandAt(correctionEndpoints(c1)!.demands, 4), sharedEntryFields(run, 0).demand);
    assert.equal(demandAt(correctionEndpoints(c3)!.demands, 5), sharedEntryFields(run, 0).demand);

    // Outputs: step 0 body and step 2 proof strict results; both corrections' three relations.
    assert.equal(bytesOf(strictValue(s0.read)), BODY0);
    const s2 = sharedStep(run, 2);
    assert.ok(s2.kind === "read");
    assert.equal(bytesOf(strictValue(s2.read)), PROOF2);
    assert.deepEqual(outputsOf(c1), OUT1);
    assert.deepEqual(outputsOf(c3), OUT3);
    // Visits: step 1 b, a, n; step 3 b, a.
    assert.deepEqual(Array.from({ length: inspectCorrection(c1).visits }, (_, i) => nameOf(correctionVisit(c1, i))), ["b", "a", "n"]);
    assert.deepEqual(Array.from({ length: inspectCorrection(c3).visits }, (_, i) => nameOf(correctionVisit(c3, i))), ["b", "a"]);
    // Judgments: both test lists false, true; step 1 suppresses (winner 1), step 3 ignores (winner 1).
    for (const c of [c1, c3]) {
      const j = inspectJudgment(correctionJudgment(c, 0)!);
      assert.deepEqual(j.tests, [false, true]);
      assert.equal(j.winner, 1);
      // Fields: sourceHeader from read 0 (body n), sourceSigners read 1 (proof n), targetHeader read 2 (body b).
      assert.deepEqual(correctionFields(c, 0).map((x) => [x.name, x.read]), [["sourceHeader", 0], ["sourceSigners", 1], ["targetHeader", 2]]);
    }
    assert.equal(standingDecision(inspectCorrection(c1).standing, 0).disposition, "suppress");
    assert.equal(standingDecision(inspectCorrection(c3).standing, 0).disposition, "ignore");

    // targetHeader through endpoint read 2: M's row (entry 0) contributes; A's completed miss (entry 8) is essential.
    for (const [c, mDemand, aDemand] of [[c1, 4, 5], [c3, 5, 4]] as const) {
      const r2 = correctionRead(c, 2);
      assert.deepEqual([r2.index, nameOf(r2.ref), r2.first, r2.count, r2.rows], ["body", "b", 4, 2, 1]);
      assert.deepEqual(correctionReadContributors(c, 2, 0).map((x) => [x.demand, x.row]), [[mDemand, 0]]);
      assert.deepEqual(correctionReadRow(c, mDemand, 0), { read: 2, row: 0, element: 0 });
      assert.equal(demandCount(correctionEndpoints(c)!.demands), 6);
      assert.equal(correctionReadOf(c, aDemand).rows, 0);
      // Follow the contributor back to the shared entry and forward again from the entry.
      assert.equal(sharedEntry(run, c === c1 ? 1 : 3, "endpoint", mDemand), 0);
      assert.equal(sharedEntry(run, c === c1 ? 1 : 3, "endpoint", aDemand), 8);
    }

    // The work table.
    const sw = meter.sequence;
    assert.deepEqual([sw.steps, sw.widths], [4, 14]);
    assert.deepEqual([sw.readUses, sw.incomingUses, sw.endpointUses, sw.sourceUses], [4, 10, 12, 0]);
    assert.deepEqual([sw.uses, sw.useOctets], [26, 2_560]);
    assert.deepEqual([sw.entries, sw.hits], [14, 12]);
    assert.deepEqual([sw.pins, sw.answers, meter.response.responseDecodes], [14, 14, 14]);
    assert.deepEqual([meter.lookups, meter.verifications], [28, 30]);
    assert.deepEqual([meter.candidates, meter.octets, meter.demands], [62, 17_142, 14]);
    assert.deepEqual([sw.rowChecks, sw.rowCheckEntries], [3, 29]);
    assert.deepEqual([meter.strict.calls, meter.correct.standing.calls], [2, 2]);
    assert.deepEqual([meter.correct.judgments, meter.correct.rules.expressions.executed], [2, 50]);
    assert.equal(sharedSteps(run), 4);
    assert.equal(sharedDemands(run, 1, "endpoint"), 6);
    assert.deepEqual(log, expected);
  });

  test("A serves only the proof slot and its completed miss is required", () => {
    const step = fourSteps()[1]!;
    assert.ok(step.kind === "correct");
    const correction = { ...step, S: [0], H: [0], P: [0, 1] };
    const lab = withdraw();
    const log: Call[] = [];
    const run = ok(acquireShared(null, columnsOf(lab, log), [correction]));
    // At b, only the signer lookup asks both M and A. Follow n after visiting a.
    const batches = [[13], [10, 11, 20, 8], [12], [14]];
    assert.deepEqual(log, batches.flatMap((qs) => callsFor(qs, lab.evidence)));
    const c = correctionAt(run, 0);
    assert.deepEqual(outputsOf(c), OUT1);
    const entry = sharedEntry(run, 0, "endpoint", 2);
    assert.equal(sharedEntryFields(run, entry).name, "A");
    assert.equal(correctionReadOf(c, 2).rows, 0);
    assert.deepEqual(sharedUses(run, entry), [{ step: 0, kind: "endpoint", demand: 2 }]);

    const missing = withdraw({ withhold: [20] });
    assert.deepEqual(acquireShared(null, columnsOf(missing, []), [correction]),
      { ok: false, reason: "incomplete", step: 0 });
  });
});
