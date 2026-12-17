// Slice 3.45 (docs/alg2/3-45-shared-evidence.md), evidence item 3: around the §18 correction read the
// incoming and pointers keys it also needs, trace both kinds of witness to the shared entries, repeat
// the correction with a changed binding, and compare standalone results where the steps pass alone.
//
// The §18 world is the hand fixture of slice 3.36 (./shared-pointers-fixture.ts). Entry and use counts
// are derived by hand from the §§8, 16 and 18 tables in the comments beside each check.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  correctEndpoints, correctionEndpoints, correctionJudgment, correctionOccurrences, correctionSourceContributors, correctionSourceRead,
  correctionSources, inspectCorrection, type Correction, type CorrectionResult,
} from "../src/correct.ts";
import { DemandsWork } from "../src/demands.ts";
import { acquireShared, sharedEntry, sharedStep, sharedUses, type SharedResult, type SharedRun, type SharedStep } from "../src/shared.ts";
import { inspectStanding } from "../src/standing.ts";
import { encodeValue, inspectJudgment, makeValue, ValueWork, type BoundRule, type Value, type ValueInput, type ValueType } from "../src/value.ts";
import {
  bindTo, dOf, f, a, c, hex, lab, L0, plan, qIn, qPtr, R0, rolesOf, ROLES2, RULE_W, RULE_W0, ONLY_PX, unhex, type Lab, type Holdings,
} from "./shared-pointers-fixture.ts";

const bytesOf = (v: Value) => hex(encodeValue(v).bytes);
const outcome = (r: SharedResult | CorrectionResult) => (r.ok ? "passed" : `${r.reason}${"step" in r ? `@${r.step}` : ""}`);
function ok(r: SharedResult): SharedRun {
  assert.ok(r.ok, `expected a run, got ${outcome(r)}`);
  return r.run;
}
const outputsOf = (x: Correction) => {
  const st = inspectStanding(inspectCorrection(x).standing);
  return { survivors: bytesOf(st.survivors), causes: bytesOf(st.causes), decisions: bytesOf(st.decisions) };
};
const judgmentsOf = (x: Correction) =>
  Array.from({ length: inspectCorrection(x).pairs }, (_, k) => {
    const j = correctionJudgment(x, k);
    return j === null ? null : inspectJudgment(j);
  });
const correctionAt = (run: SharedRun, s: number) => {
  const x = sharedStep(run, s);
  assert.equal(x.kind, "correct");
  return (x as { correction: Correction }).correction;
};

const INCOMING_KEYS_T: ValueType = { kind: "set", of: { kind: "record", fields: [["role", { kind: "text" }], ["target", { kind: "target" }]] } };
function incomingKeys(t: string, ...roles: string[]): Value {
  const r = makeValue(INCOMING_KEYS_T, roles.map((role): ValueInput => [["role", { kind: "text", value: role }], ["target", { kind: "ref", address: unhex(t) }]]), new ValueWork());
  assert.ok(r.ok, "fixture incoming keys");
  return r.value;
}
const REF_KEYS_T: ValueType = { kind: "set", of: { kind: "record", fields: [["ref", { kind: "ref" }]] } };
function refKeys(...refs: string[]): Value {
  const r = makeValue(REF_KEYS_T, refs.map((h): ValueInput => [["ref", { kind: "ref", address: unhex(h) }]]), new ValueWork());
  assert.ok(r.ok);
  return r.value;
}
const correction = (x: Lab, rule: BoundRule, D: Value = dOf(f), roles: Value = ROLES2(), o: Partial<Pick<Lab, "S" | "H" | "P">> = {}): SharedStep =>
  ({ kind: "correct", candidates: D, roles, rule, S: o.S ?? x.S, H: o.H ?? x.H, P: o.P ?? x.P });
const standalone = (rule: BoundRule, D: Value = dOf(f), roles: Value = ROLES2(), o: Parameters<typeof lab>[0] = {}) => {
  const x = lab(o);
  return correctEndpoints(D, roles, rule, x.at, x.columns, x.S, x.H, x.P, new DemandsWork());
};
function same(shared: Correction, alone: CorrectionResult) {
  assert.ok(alone.ok, "the step passes alone");
  assert.deepEqual(outputsOf(shared), outputsOf(alone.run));
  assert.deepEqual(judgmentsOf(shared), judgmentsOf(alone.run));
  assert.deepEqual([inspectCorrection(shared).visits, inspectCorrection(shared).pairs, inspectCorrection(shared).links],
    [inspectCorrection(alone.run).visits, inspectCorrection(alone.run).pairs, inspectCorrection(alone.run).links]);
}

describe("§18 between reads of its own keys, then again under W0", () => {
  test("both kinds of witness lead to the shared entries; W0 judges afresh on reused answers", () => {
    const x = lab();
    const meter = new DemandsWork();
    const steps: SharedStep[] = [
      // Incoming at f in S: quotes then uses, L then R; the correction's first batch asks exactly these.
      { kind: "read", index: "incoming", keys: incomingKeys(f, "quotes", "uses"), slot: x.S },
      // pointers(a) in S: the correction's first source read.
      { kind: "read", index: "pointers", keys: refKeys(a), slot: x.S },
      correction(x, RULE_W),
      correction(x, RULE_W0),
    ];
    const run = ok(acquireShared(x.at, x.columns, steps, meter));
    // By hand: 4 + 2 entries from the reads; W adds 16 incoming, 20 endpoint and 6 source; W0 adds none.
    // Logical uses: 4, 2, 20 + 20 + 8 and 16 + 20 + 8.
    assert.deepEqual([meter.sequence.entries, meter.sequence.uses], [48, 98]);
    assert.deepEqual([meter.sequence.readUses, meter.sequence.incomingUses, meter.sequence.endpointUses, meter.sequence.sourceUses], [6, 36, 40, 16]);
    // Three cumulative checks: after each read and after W; none after W0.
    assert.deepEqual([meter.sequence.rowChecks, meter.sequence.rowCheckEntries], [3, 4 + 6 + 48]);
    const w = correctionAt(run, 2);
    const w0 = correctionAt(run, 3);
    // The incoming witness of a → f (decisions row 4 under W): every link's demand leads to an entry of step 0.
    const fromRead = [0, 1, 2, 3].map((d) => sharedEntry(run, 0, "read", d));
    assert.deepEqual(fromRead, [0, 1, 2, 3]);
    const occ = correctionOccurrences(w, 4);
    for (const o of occ) for (const l of o.links) {
      if (l.demand < 4) assert.equal(sharedEntry(run, 2, "incoming", l.demand), fromRead[l.demand]);
    }
    // Back from an entry of step 0 to both corrections' incoming demands at f.
    assert.deepEqual(sharedUses(run, 0), [{ step: 0, kind: "read", demand: 0 }, { step: 2, kind: "incoming", demand: 0 }, { step: 3, kind: "incoming", demand: 0 }]);
    // The source witness: read 0 is pointers(a); its contributors (source demands 0 and 1) are step 1's entries.
    assert.deepEqual([hex(correctionSourceRead(w, 0).ref), correctionSources(w)!.reads], [a, 4]);
    for (const cn of correctionSourceContributors(w, 0, 0)) assert.equal(sharedEntry(run, 2, "source", cn.demand), sharedEntry(run, 1, "read", cn.demand));
    assert.deepEqual(sharedUses(run, 4).map((u) => [u.step, u.kind]), [[1, "read"], [2, "source"], [3, "source"]]);
    // W0 reaches f, b, c, d with no new entry and decides afresh.
    assert.equal(inspectCorrection(w0).visits, 4);
    // Standalone results agree for each binding.
    same(w, standalone(RULE_W));
    same(w0, standalone(RULE_W0));
    // The two judgments of a → f differ: test 1 wins under W0, test 3 under W.
    assert.notDeepEqual(judgmentsOf(w)[4], judgmentsOf(w0)[0]);
    assert.equal(correctionEndpoints(w0)!.reads, 10);
  });

  test("unequal slots: H = E alone and P = R, L; the same as standalone", () => {
    const x = lab();
    const run = ok(acquireShared(x.at, x.columns, [correction(x, RULE_W, dOf(f), ROLES2(), { H: [2] }), correction(x, RULE_W0, dOf(f), ROLES2(), { H: [2] })]));
    const alone = (rule: BoundRule) => {
      const y = lab();
      return correctEndpoints(dOf(f), ROLES2(), rule, y.at, y.columns, y.S, [2], y.P, new DemandsWork());
    };
    same(correctionAt(run, 0), alone(RULE_W));
    same(correctionAt(run, 1), alone(RULE_W0));
  });

  test("unused H and P, a constant rule, zero roles and empty D", () => {
    const x = lab();
    const constant = bindTo(plan([[], "suppress"]));
    const steps = [
      correction(x, ONLY_PX), correction(x, constant), correction(x, RULE_W, dOf(f), rolesOf()), correction(x, RULE_W, dOf()),
    ];
    const meter = new DemandsWork();
    const run = ok(acquireShared(x.at, x.columns, steps, meter));
    same(correctionAt(run, 0), standalone(ONLY_PX));
    same(correctionAt(run, 1), standalone(constant));
    same(correctionAt(run, 2), standalone(RULE_W, dOf(f), rolesOf()));
    same(correctionAt(run, 3), standalone(RULE_W, dOf()));
    // ONLY_PX selects no endpoint field: no endpoint use anywhere in the run. Zero roles and empty D ask nothing.
    assert.equal(meter.sequence.endpointUses, 0);
    assert.equal(correctionEndpoints(correctionAt(run, 0))!.reads, 0);
    // Widths: every correction costs all three slots: 4 × (2 + 2 + 2).
    assert.equal(meter.sequence.widths, 24);
  });

  test("a negative validity clock and a cutoff reach every question; shared and standalone agree", () => {
    const at = -3n;
    const Lc: Holdings = { ...L0, cutoffs: [[3, -9n, true]] };
    const x = lab({ hold: { L: Lc }, at });
    const run = ok(acquireShared(at, x.columns, [{ kind: "read", index: "pointers", keys: refKeys(a), slot: x.S }, correction(x, RULE_W)]));
    assert.equal(x.log.find((y) => y.kind === "pins")!.arg, qPtr(Lc, a, at));
    same(correctionAt(run, 1), standalone(RULE_W, dOf(f), ROLES2(), { hold: { L: Lc }, at }));
  });

  test("a failed source read shared by two pairs is asked once and never retried", () => {
    // Withhold R's empty pointers(c): c → a and c → b both use read 2; c and d are never visited.
    const vary = (s: Lab["stores"]) => {
      const q = qPtr(R0, c);
      const before = s.R!.answers.get(q)!;
      s.R!.answers.set(q, () => ({ ...(before() as object), response: null }));
    };
    const x = lab({ vary });
    const meter = new DemandsWork();
    assert.equal(outcome(acquireShared(x.at, x.columns, [correction(x, RULE_W)], meter)), "incomplete@0");
    assert.equal(x.log.filter((y) => y.kind === "answer" && y.arg === qPtr(R0, c)).length, 1);
    assert.equal(meter.correct.failedSourceReads, 1);
    assert.equal(meter.correct.sourceReuses, 1);
    assert.equal(outcome(standalone(RULE_W, dOf(f), ROLES2(), { vary })), "incomplete");
    assert.ok(!x.log.some((y) => y.arg === qIn(L0, "quotes", c) || y.arg === qIn(L0, "uses", c)), "c is never visited");
  });
});
