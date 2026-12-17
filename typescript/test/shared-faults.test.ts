// Slice 3.45 (docs/alg2/3-45-shared-evidence.md), evidence item 5: one small named test per probed
// fault. Each also guards the behavior in the suite. Expectations are the hand derivations of
// ./shared.test.ts and ./shared-changes.test.ts.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { DemandsWork } from "../src/demands.ts";
import { runEndpoints } from "../src/internal/decisions.ts";
import { DEFAULT_SHARED_LIMITS, runShared, type SharedLimits } from "../src/internal/shared.ts";
import { DEFAULT_SEQUENCE_LIMITS } from "../src/internal/sequence.ts";
import { LIMITS } from "../src/internal/totals.ts";
import { ExecutionLimit } from "../src/restricted.ts";
import { acquireShared, sharedEntry, sharedStep, sharedUses, type SharedResult, type SharedRun, type SharedStep } from "../src/shared.ts";
import { inspectCorrection, type Correction } from "../src/correct.ts";
import { inspectStanding } from "../src/standing.ts";
import { bindRule, checkRule, encodeValue, makeValue, RULE_LIMITS, ValueWork } from "../src/value.ts";
import { bodyHex, tg } from "./hand.ts";
import { bodyResp } from "./policy-fixture.ts";
import {
  BATCHES, callsFor, clean, columnsOf, dOf, fourSteps, fresh, hex, keysOf, M_AT, ma, mb, n, OUT3, QUESTION, rolesOf, sha, store, TEST0, TEST1, unhex,
  withdraw, type Call, type Lab,
} from "./shared-fixture.ts";
import { c as c18, dOf as dOf18, lab as lab18, qPtr, R0, ROLES2, RULE_W, f as f18 } from "./shared-pointers-fixture.ts";

const outcome = (r: SharedResult) => (r.ok ? "passed" : `${r.reason}@${r.step}`);
function ok(r: SharedResult): SharedRun {
  assert.ok(r.ok, `expected a run, got ${outcome(r)}`);
  return r.run;
}
const NUMBER = new Map(Object.values(QUESTION).map((x) => [x.q, x.number]));
const asked = (log: Call[]) => log.filter((c) => c.kind === "pins").map((c) => NUMBER.get(c.arg) ?? c.arg);
const NEWS: number[][] = (() => {
  const seen = new Set<number>();
  return BATCHES.map((b) => b.qs.filter((q) => !seen.has(q) && (seen.add(q), true)));
})();
const limits = (o: { joint?: Partial<typeof LIMITS>; useOctets?: number; widths?: number; rule?: Partial<typeof RULE_LIMITS> }): SharedLimits => ({
  sequence: {
    ...DEFAULT_SEQUENCE_LIMITS, joint: { ...LIMITS, ...(o.joint ?? {}) }, useOctets: o.useOctets ?? DEFAULT_SEQUENCE_LIMITS.useOctets,
    ...(o.widths === undefined ? {} : { widths: o.widths }),
  },
  rule: { ...RULE_LIMITS, ...(o.rule ?? {}) },
  pairNodes: DEFAULT_SHARED_LIMITS.pairNodes,
});
const limited = (l: SharedLimits, steps: SharedStep[] = fourSteps()) => {
  try {
    const r = runShared(null, columnsOf(withdraw(), []), steps, new DemandsWork(), null, l);
    return r.ok ? "passed" : `${r.reason}@${r.step}`;
  } catch (e) {
    if (e instanceof ExecutionLimit) return "limit";
    throw e;
  }
};
const STEP0 = [8, 6], B = [13, 16], END = [10, 19, 11, 20, 18], A = [12, 15], N_ = [14, 17];
const EMPTY_H = clean(bodyResp([]));
const NEG_EMPTY = QUESTION[12]!.resp;
const readN: SharedStep = { kind: "read", index: "body", keys: keysOf([n]), slot: [0] };
const empty13 = (l: Lab) => { fresh(l.M, QUESTION[13]!.q, NEG_EMPTY, { delivered: NEG_EMPTY, candidates: [] }); };
const unknown6 = (l: Lab) => { fresh(l.M, QUESTION[6]!.q, QUESTION[6]!.resp, { delivered: QUESTION[6]!.resp, candidates: QUESTION[6]!.candidates }, "02"); };
const read6: SharedStep = { kind: "read", index: "body", keys: keysOf([ma]), slot: [0] };
const NOTE1 = unhex(bodyHex({ pointers: [["note", tg.text("one"), null]] }));
const NOTE2 = unhex(bodyHex({ pointers: [["note", tg.text("two"), null]] }));
const collide = (ref: Uint8Array) => (hex(ref) === sha(NOTE2) ? unhex(sha(NOTE1)) : ref);

/** The least allowance of one rule field that a single standalone correction on n → b needs. */
function least(field: "components" | "units", rule: Parameters<typeof runEndpoints>[2]): number {
  const passes = (k: number) => {
    try {
      runEndpoints(dOf(mb), rolesOf("negates"), rule, null, columnsOf(withdraw(), []), [0, 1], [0, 1], [0, 1], new DemandsWork(), null,
        { joint: LIMITS, rule: { ...RULE_LIMITS, [field]: k }, pairNodes: DEFAULT_SHARED_LIMITS.pairNodes });
      return true;
    } catch (e) {
      if (e instanceof ExecutionLimit) return false;
      throw e;
    }
  };
  let lo = 0, hi = 4_096;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (passes(mid)) hi = mid;
    else lo = mid + 1;
  }
  return lo;
}
function arithmeticRule() {
  const third = (x: number) => {
    const r = makeValue({ kind: "number" }, { kind: "number", numerator: BigInt(x), denominator: 3n }, new ValueWork());
    assert.ok(r.ok);
    return ["literal", r.value];
  };
  const c = checkRule([[[["eq", ["add", third(1), third(2)], ["add", third(2), third(1)]], "ignore"], [TEST0, "ignore"], [TEST1, "suppress"]], "dispute"], []);
  assert.ok(c.ok);
  const b = bindRule(c.plan, []);
  assert.ok(b.ok);
  return b.rule;
}
const twoCorrections = (rule: ReturnType<typeof arithmeticRule>): SharedStep[] => [
  { kind: "correct", candidates: dOf(mb), roles: rolesOf("negates"), rule, S: [0, 1], H: [0, 1], P: [0, 1] },
  { kind: "correct", candidates: dOf(mb), roles: rolesOf("negates"), rule, S: [1, 0], H: [1, 0], P: [1, 0] },
];

describe("small named faults", () => {
  test("fault: index by local column position", () => {
    const run = ok(acquireShared(null, columnsOf(withdraw(), []), fourSteps()));
    assert.deepEqual([0, 1].map((d) => sharedEntry(run, 3, "incoming", d)), [3, 2]);
    assert.deepEqual([0, 1, 2, 3, 4, 5].map((d) => sharedEntry(run, 3, "endpoint", d)), [5, 4, 7, 6, 8, 0]);
  });

  test("fault: merge aliases", () => {
    // M2 has M's coordinates and commits to an empty body b; the correction must still ask M's own q8.
    const lab = withdraw();
    const s2 = store();
    fresh(s2, QUESTION[8]!.q, EMPTY_H, { delivered: EMPTY_H, candidates: [] });
    const log: Call[] = [];
    // The alias first in table order, so that a first-equal-prefix key would send M's questions to it.
    const columns = columnsOf(lab, log, ["M2", "M", "A"], { M2: { at: M_AT, s: s2 } });
    const steps: SharedStep[] = [{ kind: "read", index: "body", keys: keysOf([mb]), slot: [0] }, fourSteps(1, 2)[1]!];
    assert.equal(outcome(acquireShared(null, columns, steps)), "incomplete@1");
    assert.ok(log.some((c) => c.route === "M" && c.kind === "pins" && c.arg === QUESTION[8]!.q));
  });

  test("fault: ask again on a hit", () => {
    const lab = withdraw();
    const log: Call[] = [];
    const meter = new DemandsWork();
    ok(acquireShared(null, columnsOf(lab, log), fourSteps(), meter));
    assert.deepEqual(log, NEWS.flatMap((qs) => callsFor(qs, lab.evidence)));
    assert.deepEqual([meter.sequence.pins, meter.sequence.answers], [14, 14]);
  });

  test("fault: drop a reused miss", () => {
    const run = ok(acquireShared(null, columnsOf(withdraw(), []), fourSteps()));
    assert.deepEqual(sharedUses(run, 8), [{ step: 1, kind: "endpoint", demand: 5 }, { step: 3, kind: "endpoint", demand: 4 }]);
  });

  test("fault: use the wrong local demand", () => {
    const run = ok(acquireShared(null, columnsOf(withdraw(), []), fourSteps()));
    assert.deepEqual(sharedUses(run, 0), [{ step: 0, kind: "read", demand: 0 }, { step: 1, kind: "endpoint", demand: 4 }, { step: 3, kind: "endpoint", demand: 5 }]);
  });

  test("fault: drop the reverse use", () => {
    const run = ok(acquireShared(null, columnsOf(withdraw(), []), fourSteps()));
    assert.deepEqual(sharedUses(run, 6).map((u) => u.step), [1, 2, 3]);
  });

  test("fault: number source demands as endpoints", () => {
    const x = lab18();
    const meter = new DemandsWork();
    const run = ok(acquireShared(x.at, x.columns, [{ kind: "correct", candidates: dOf18(f18), roles: ROLES2(), rule: RULE_W, S: x.S, H: x.H, P: x.P }], meter));
    assert.deepEqual([meter.sequence.endpointUses, meter.sequence.sourceUses], [20, 8]);
    assert.equal(typeof sharedEntry(run, 0, "source", 7), "number");
  });

  test("fault: reuse the first disposition", () => {
    const steps = fourSteps();
    const run = ok(acquireShared(null, columnsOf(withdraw(), []), [steps[1]!, steps[3]!]));
    // Step 3's rule ignores n → b on the same answers: its own judgment, not step 1's suppression.
    const st = inspectStanding(inspectCorrection(sharedStep1(run)).standing);
    assert.equal(hex(encodeValue(st.decisions).bytes), OUT3.decisions);
  });

  test("fault: restart identity at the correction", () => {
    const lab = withdraw({ withhold: [16] });
    lab.M.answers.set(QUESTION[6]!.q, () => ({ response: unhex(QUESTION[6]!.resp), candidates: [...QUESTION[6]!.candidates, NOTE1] }));
    lab.A.answers.set(QUESTION[17]!.q, () => ({ response: unhex(QUESTION[17]!.resp), candidates: [NOTE2] }));
    const r = runShared(null, columnsOf(lab, []), fourSteps(), new DemandsWork(), collide);
    assert.deepEqual(r, { ok: false, reason: "identity-conflict", step: 1 });
  });

  test("fault: restart inventory at the correction", () => {
    assert.equal(outcome(acquireShared(null, columnsOf(withdraw({ vary: unknown6 }), []), [read6, fourSteps()[1]!])), "incomplete@1");
  });

  test("fault: restart implied checks at the correction", () => {
    assert.equal(outcome(acquireShared(null, columnsOf(withdraw({ vary: empty13 }), []), [readN, fourSteps()[1]!])), "incomplete@1");
  });

  test("fault: check only new rows after it", () => {
    // Step 1 adds 13 (empty) and others; n's body, an older entry, proves the omission.
    assert.equal(outcome(acquireShared(null, columnsOf(withdraw({ vary: empty13 }), []), [readN, fourSteps()[1]!])), "incomplete@1");
  });

  test("fault: stop at a failed incoming sibling", () => {
    const log: Call[] = [];
    assert.equal(outcome(acquireShared(null, columnsOf(withdraw({ withhold: [16] }), log), fourSteps())), "incomplete@1");
    assert.deepEqual(asked(log), [...STEP0, ...B, ...END, ...A, ...N_]);
  });

  test("fault: treat a failed endpoint as empty", () => {
    const log: Call[] = [];
    assert.equal(outcome(acquireShared(null, columnsOf(withdraw({ withhold: [18] }), log), fourSteps())), "incomplete@1");
    assert.deepEqual(asked(log), [...STEP0, ...B, ...END, ...A]);
  });

  test("fault: block on disagreement", () => {
    const log: Call[] = [];
    assert.equal(outcome(acquireShared(null, columnsOf(withdraw({ vary: unknown6 }), log), [read6, fourSteps()[1]!])), "incomplete@1");
    assert.ok(asked(log).includes(14) && asked(log).includes(17), "n is followed and asked");
  });

  test("fault: retry a shared failed source read", () => {
    const x = lab18({ vary: (s) => {
      const q = qPtr(R0, c18);
      const before = s.R!.answers.get(q)!;
      s.R!.answers.set(q, () => ({ ...(before() as object), response: null }));
    } });
    const meter = new DemandsWork();
    assert.equal(outcome(acquireShared(x.at, x.columns, [{ kind: "correct", candidates: dOf18(f18), roles: ROLES2(), rule: RULE_W, S: x.S, H: x.H, P: x.P }], meter)), "incomplete@0");
    assert.deepEqual([meter.correct.failedSourceReads, meter.correct.sourceReuses, meter.sequence.sourceUses], [1, 1, 6]);
  });

  test("fault: ask a later step after refusal", () => {
    const log: Call[] = [];
    assert.equal(outcome(acquireShared(null, columnsOf(withdraw({ withhold: [8] }), log), fourSteps())), "incomplete@0");
    assert.deepEqual(asked(log), STEP0);
  });

  test("fault: charge hits as new entries", () => {
    const meter = new DemandsWork();
    ok(acquireShared(null, columnsOf(withdraw(), []), fourSteps(), meter));
    assert.deepEqual([meter.demands, meter.octets], [14, 17_142]);
  });

  test("fault: skip their logical bytes", () => {
    assert.equal(limited(limits({ useOctets: 2_560 })), "passed");
    assert.equal(limited(limits({ useOctets: 2_559 })), "limit");
  });

  test("fault: drop H or P width", () => {
    assert.equal(limited(limits({ widths: 14 })), "passed");
    assert.equal(limited(limits({ widths: 13 })), "limit");
  });

  test("fault: reset delivered octets at a step", () => {
    assert.equal(limited(limits({ joint: { octets: 17_142 } })), "passed");
    assert.equal(limited(limits({ joint: { octets: 17_141 } })), "limit");
  });

  test("fault: reset rule steps at a step", () => {
    assert.equal(limited(limits({ rule: { steps: 50 } })), "passed");
    assert.equal(limited(limits({ rule: { steps: 49 } })), "limit");
  });

  test("fault: reset comparison components at a step", () => {
    const rule = arithmeticRule();
    const k = least("components", rule);
    assert.equal(limited(limits({ rule: { components: 2 * k } }), twoCorrections(rule)), "passed");
    assert.equal(limited(limits({ rule: { components: 2 * k - 1 } }), twoCorrections(rule)), "limit");
  });

  test("fault: reset arithmetic units at a step", () => {
    const rule = arithmeticRule();
    const k = least("units", rule);
    assert.ok(k > 0);
    assert.equal(limited(limits({ rule: { units: 2 * k } }), twoCorrections(rule)), "passed");
    assert.equal(limited(limits({ rule: { units: 2 * k - 1 } }), twoCorrections(rule)), "limit");
  });

  test("fault: reuse an earlier run's entries", () => {
    const meter = new DemandsWork();
    const lab = withdraw();
    const first: Call[] = [];
    ok(acquireShared(null, columnsOf(lab, first), fourSteps(), meter));
    const second: Call[] = [];
    ok(acquireShared(null, columnsOf(lab, second), fourSteps(), meter));
    assert.deepEqual(second, first);
  });
});

function sharedStep1(run: SharedRun): Correction {
  const x = sharedStep(run, 1);
  assert.ok(x.kind === "correct");
  return x.correction;
}
