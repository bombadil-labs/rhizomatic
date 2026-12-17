// Slice 3.45 (docs/alg2/3-45-shared-evidence.md), evidence items 1 and 2: every step order against a
// separate first-use model, every §21 change, each answer withheld alone, the note conflict across
// steps, a qualification that only a correction contradicts, a matching-dependent block, a changed
// boundary and an equal-coordinate alias with a contradictory miss.
//
// Expected traces are written by hand from the §21 tables and chapter 08 §§3–6, or computed by the
// model below from the §21 batch table alone; no expectation is read from the witness.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { inspectCorrection, type Correction } from "../src/correct.ts";
import { DemandsWork } from "../src/demands.ts";
import { runShared } from "../src/internal/shared.ts";
import { acquireShared, sharedEntry, sharedStep, type SharedResult, type SharedRun, type SharedStep } from "../src/shared.ts";
import { inspectStanding } from "../src/standing.ts";
import { strictValue } from "../src/strict.ts";
import { bindRule, checkRule, encodeValue, type Value } from "../src/value.ts";
import { bodyHex, tg } from "./hand.ts";
import { bodyResp, hr, store } from "./policy-fixture.ts";
import {
  BATCHES, BODY0, bodyQ, callsFor, clean, columnsOf, fourSteps, fresh, hex, keysOf, M_AT, ma, mb, n, OUT1, OUT3, PROOF2,
  QUESTION, sha, TEST0, TEST1, unhex, withdraw, type Call, type Coords, type Lab,
} from "./shared-fixture.ts";
import { MB, MB_SPEC } from "./hand.ts";

const bytesOf = (v: Value) => hex(encodeValue(v).bytes);
const outcome = (r: SharedResult | { ok: boolean; reason?: string; step?: number }) => (r.ok ? "passed" : `${r.reason}@${r.step}`);
function ok(r: SharedResult): SharedRun {
  assert.ok(r.ok, `expected a run, got ${outcome(r)}`);
  return r.run;
}
const outputsOf = (c: Correction) => {
  const st = inspectStanding(inspectCorrection(c).standing);
  return { survivors: bytesOf(st.survivors), causes: bytesOf(st.causes), decisions: bytesOf(st.decisions) };
};
/** The questions asked at pins, by number, in order. */
const asked = (log: Call[]) => log.filter((c) => c.kind === "pins").map((c) => NUMBER.get(c.arg) ?? c.arg);
const NUMBER = new Map(Object.values(QUESTION).map((x) => [x.q, x.number]));

// ---------------------------------------------------------------------------------------------
// A separate first-use model over the §21 batch table

/** Each original step's batches, in its own order: a step's traversal does not depend on its position. */
const STEP_BATCHES = [0, 1, 2, 3].map((s) => BATCHES.filter((b) => b.step === s));

/** Entries by first use, new questions per batch and cumulative checks for one step order. */
function model(order: readonly number[]) {
  const first: number[] = [];
  const entries: number[][] = [];
  const news: number[][] = [];
  const checks: number[] = [];
  for (const s of order) {
    let added = false;
    for (const b of STEP_BATCHES[s]!) {
      const fresh: number[] = [];
      entries.push(b.qs.map((q) => {
        let e = first.indexOf(q);
        if (e < 0) {
          e = first.push(q) - 1;
          fresh.push(q);
          added = true;
        }
        return e;
      }));
      news.push(fresh);
    }
    if (added) checks.push(first.length);
  }
  return { first, entries, news, checks };
}

function permutations<T>(xs: readonly T[]): T[][] {
  if (xs.length <= 1) return [xs.slice()];
  return xs.flatMap((x, i) => permutations([...xs.slice(0, i), ...xs.slice(i + 1)]).map((p) => [x, ...p]));
}

describe("all 24 step orders against the first-use model, under three table orders", () => {
  const extra: Record<string, { at: Coords; s: ReturnType<typeof store> }> = { X: { at: { source: "58", revision: "01", boundary: "01" }, s: store() } };
  const tables: [string, string[]][] = [["M,A", ["M", "A"]], ["A,M", ["A", "M"]], ["A,X,M", ["A", "X", "M"]]];
  for (const [label, table] of tables) {
    test(`table ${label}`, () => {
      const m = table.indexOf("M");
      const a = table.indexOf("A");
      const orders = permutations([0, 1, 2, 3]);
      assert.equal(orders.length, 24);
      for (const order of orders) {
        const lab = withdraw();
        const log: Call[] = [];
        const meter = new DemandsWork();
        const steps = fourSteps(m, a);
        const run = ok(acquireShared(null, columnsOf(lab, log, table, extra), order.map((s) => steps[s]!), meter));
        const want = model(order);
        // Callbacks: exactly the model's new questions per batch.
        assert.deepEqual(log, want.news.flatMap((qs) => callsFor(qs, lab.evidence)), `${order}`);
        // Entries per batch at the moved step positions.
        let k = 0;
        order.forEach((s, at) => {
          for (const b of STEP_BATCHES[s]!) {
            assert.deepEqual(b.qs.map((_, d) => sharedEntry(run, at, b.kind, b.first + d)), want.entries[k++], `${order} step ${s}`);
          }
        });
        assert.deepEqual([meter.sequence.entries, meter.sequence.hits], [14, 12]);
        assert.deepEqual([meter.sequence.rowChecks, meter.sequence.rowCheckEntries], [want.checks.length, want.checks.reduce((x, y) => x + y, 0)]);
        // The same results at every position.
        const at = (s: number) => sharedStep(run, order.indexOf(s));
        const s0 = at(0), s1 = at(1), s2 = at(2), s3 = at(3);
        assert.ok(s0.kind === "read" && s2.kind === "read" && s1.kind === "correct" && s3.kind === "correct");
        assert.equal(bytesOf(strictValue(s0.read)), BODY0);
        assert.equal(bytesOf(strictValue(s2.read)), PROOF2);
        assert.deepEqual(outputsOf(s1.correction), OUT1);
        assert.deepEqual(outputsOf(s3.correction), OUT3);
      }
    });
  }

  test("the original order: three cumulative checks over 2, 13 and 14 entries", () => {
    assert.deepEqual(model([0, 1, 2, 3]).checks, [2, 13, 14]);
  });
});

// ---------------------------------------------------------------------------------------------
// Withholding each answer alone, and the §21 change table

/** The full question sequence of each step in the original order, new questions only. */
const FULL = model([0, 1, 2, 3]).news;
const STEP0 = [8, 6];
const STEP1_B = [13, 16];
const STEP1_END = [10, 19, 11, 20, 18];
const STEP1_A = [12, 15];
const STEP1_N = [14, 17];

describe("each distinct answer withheld alone: first refusal, exact callbacks, no later step", () => {
  // By hand from 08 §§3–5: a failed body read fails the read; a failed endpoint read blocks its pair, so n
  // is not followed; a failed incoming answer at b leaves no pair; the run stops at the first refusing step.
  const cases: [number, number, number[]][] = [
    [8, 0, STEP0], [6, 0, STEP0],
    [13, 1, [...STEP0, ...STEP1_B, ...STEP1_A]],
    [16, 1, [...STEP0, ...STEP1_B, ...STEP1_END, ...STEP1_A, ...STEP1_N]],
    ...([10, 19, 11, 20, 18] as const).map((q): [number, number, number[]] => [q, 1, [...STEP0, ...STEP1_B, ...STEP1_END, ...STEP1_A]]),
    ...([12, 15, 14, 17] as const).map((q): [number, number, number[]] => [q, 1, [...STEP0, ...STEP1_B, ...STEP1_END, ...STEP1_A, ...STEP1_N]]),
    [9, 2, [...FULL.slice(0, 5).flat(), 9]],
  ];
  assert.equal(new Set(cases.map((c) => c[0])).size, 14);
  for (const [q, step, trace] of cases) {
    test(`withhold ${q}: incomplete at ${step}`, () => {
      const lab = withdraw({ withhold: [q] });
      const log: Call[] = [];
      const r = acquireShared(null, columnsOf(lab, log), fourSteps());
      assert.deepEqual(r, { ok: false, reason: "incomplete", step }, "refusal alone");
      assert.deepEqual(Object.keys(r), ["ok", "reason", "step"]);
      assert.deepEqual(asked(log), trace);
      assert.deepEqual(log.filter((c) => c.kind === "answer").map((c) => NUMBER.get(c.arg)), trace, "one answer call per new entry, no retry");
    });
  }
});

describe("the §21 change table", () => {
  const EMPTY_H = clean(bodyResp([]));
  test("commit an empty 8: step 1 ignores with no target header; proof 9 supplies b's body and step 2 refuses", () => {
    const lab = withdraw({ vary: (l) => { fresh(l.M, QUESTION[8]!.q, EMPTY_H, { delivered: EMPTY_H, candidates: [] }); } });
    const log: Call[] = [];
    assert.equal(outcome(acquireShared(null, columnsOf(lab, log), fourSteps())), "incomplete@2");
    // Step 1 ignores n → b, so it never visits n.
    assert.deepEqual(asked(log), [...STEP0, ...STEP1_B, ...STEP1_END, ...STEP1_A, 9]);
  });

  test("the same empty 8 without step 2: both corrections ignore and the sequence succeeds", () => {
    const lab = withdraw({ vary: (l) => { fresh(l.M, QUESTION[8]!.q, EMPTY_H, { delivered: EMPTY_H, candidates: [] }); } });
    const steps = fourSteps();
    const run = ok(acquireShared(null, columnsOf(lab, []), [steps[0]!, steps[1]!, steps[3]!]));
    for (const s of [1, 2]) {
      const x = sharedStep(run, s);
      assert.ok(x.kind === "correct");
      assert.equal(inspectStanding(inspectCorrection(x.correction).standing).pairs, 1);
      assert.equal(bytesOf(inspectStanding(inspectCorrection(x.correction).standing).survivors), OUT3.survivors);
    }
  });

  test("replace step 0 by M body n and commit an empty 13: refuse at 1; reversed, the body read exposes the omission at 1", () => {
    const NEG_EMPTY_13 = QUESTION[12]!.resp; // the empty incoming response names no key: the same octets at every negates key
    const vary = (l: Lab) => { fresh(l.M, QUESTION[13]!.q, NEG_EMPTY_13, { delivered: NEG_EMPTY_13, candidates: [] }); };
    const readN: SharedStep = { kind: "read", index: "body", keys: keysOf([n]), slot: [0] };
    const steps = fourSteps();
    // Each passes alone.
    assert.equal(outcome(acquireShared(null, columnsOf(withdraw({ vary }), []), [readN])), "passed");
    assert.equal(outcome(acquireShared(null, columnsOf(withdraw({ vary }), []), [steps[1]!])), "passed");
    // Together: no pair is witnessed; the earlier header's body n proves the omission of n at 13.
    const log: Call[] = [];
    assert.equal(outcome(acquireShared(null, columnsOf(withdraw({ vary }), log), [readN, steps[1]!])), "incomplete@1");
    assert.deepEqual(asked(log), [10, 13, 16, 12, 15]);
    const back: Call[] = [];
    assert.equal(outcome(acquireShared(null, columnsOf(withdraw({ vary }), back), [steps[1]!, readN])), "incomplete@1");
    assert.deepEqual(asked(back), [13, 16, 12, 15, 10]);
  });
});

// ---------------------------------------------------------------------------------------------
// The note conflict across steps: one note at 6, the other only at 17

const NOTE1 = unhex(bodyHex({ pointers: [["note", tg.text("one"), null]] }));
const NOTE2 = unhex(bodyHex({ pointers: [["note", tg.text("two"), null]] }));
const collide = (ref: Uint8Array) => (hex(ref) === sha(NOTE2) ? unhex(sha(NOTE1)) : ref);
function notes(lab: Lab, withheld17 = false) {
  lab.M.answers.set(QUESTION[6]!.q, () => ({ response: unhex(QUESTION[6]!.resp), candidates: [...QUESTION[6]!.candidates, NOTE1] }));
  lab.A.answers.set(QUESTION[17]!.q, () => ({ response: withheld17 ? null : unhex(QUESTION[17]!.resp), candidates: [NOTE2] }));
}
const symbolic = (lab: Lab) => {
  const r = runShared(null, columnsOf(lab, []), fourSteps(), new DemandsWork(), collide);
  return r.ok ? (assert.equal(r.state, null, "a symbolic run returns no handles"), "passed") : `${r.reason}@${r.step}`;
};
const real = (lab: Lab) => outcome(acquireShared(null, columnsOf(lab, []), fourSteps()));

describe("the note conflict across steps, with real and symbolic addresses", () => {
  test("full answers: real passes; symbolic reaches 17 at step 1 and refuses identity-conflict", () => {
    assert.notEqual(sha(NOTE1), sha(NOTE2));
    assert.equal(real(withdraw({ vary: (l) => notes(l) })), "passed");
    assert.equal(symbolic(withdraw({ vary: (l) => notes(l) })), "identity-conflict@1");
  });
  test("withhold 16: the symbolic conflict wins at step 1; real addresses give incomplete", () => {
    const lab = () => withdraw({ withhold: [16], vary: (l) => notes(l) });
    assert.equal(symbolic(lab()), "identity-conflict@1");
    assert.equal(real(lab()), "incomplete@1");
  });
  for (const q of [20, 18, 19]) {
    test(`withhold ${q}: the pair is blocked, 17 is never asked and the conflict stays hidden`, () => {
      const lab = () => withdraw({ withhold: [q], vary: (l) => notes(l) });
      assert.equal(symbolic(lab()), "incomplete@1");
      assert.equal(real(lab()), "incomplete@1");
    });
  }
  test("withhold the response at 17 while delivering its candidates: the symbolic conflict wins", () => {
    const lab = () => withdraw({ vary: (l) => notes(l, true) });
    assert.equal(symbolic(lab()), "identity-conflict@1");
    assert.equal(real(lab()), "incomplete@1");
  });
  test("withhold 8 as well: both comparisons stop at step 0", () => {
    for (const w of [[16, 8], [20, 8]]) {
      const lab = () => withdraw({ withhold: w, vary: (l) => notes(l) });
      assert.equal(symbolic(lab()), "incomplete@0");
      assert.equal(real(lab()), "incomplete@0");
    }
  });
});

// ---------------------------------------------------------------------------------------------
// A qualification that contradicts an earlier read only when a correction runs

describe("question 6 alone at step 0 with qualification unknown, then the original step 1", () => {
  const vary = (l: Lab) => { fresh(l.M, QUESTION[6]!.q, QUESTION[6]!.resp, { delivered: QUESTION[6]!.resp, candidates: QUESTION[6]!.candidates }, "02"); };
  const read6: SharedStep = { kind: "read", index: "body", keys: keysOf([ma]), slot: [0] };
  test("each passes alone; together incomplete at step 1 after asking 14 and 17", () => {
    assert.equal(outcome(acquireShared(null, columnsOf(withdraw({ vary }), []), [read6])), "passed");
    assert.equal(outcome(acquireShared(null, columnsOf(withdraw({ vary }), []), [fourSteps()[1]!])), "passed");
    const log: Call[] = [];
    assert.equal(outcome(acquireShared(null, columnsOf(withdraw({ vary }), log), [read6, fourSteps()[1]!])), "incomplete@1");
    // A qualification disagreement never blocks a pair: n is followed and both stores are asked at n.
    assert.deepEqual(asked(log), [6, 13, 16, 10, 19, 11, 20, 8, 18, 12, 15, 14, 17]);
  });
});

// ---------------------------------------------------------------------------------------------
// A matching-dependent block, a changed boundary and an equal-coordinate alias

describe("matching, boundaries and aliases", () => {
  test("with a matching test, a failed incoming answer at b blocks the visit: n is never asked", () => {
    const c = checkRule([[[["matching", ["eq", ["field", ["field", ["row"], "p"], "position"], ["field", ["field", ["row"], "p"], "position"]]], "ignore"],
      [TEST0, "ignore"], [TEST1, "suppress"]], "dispute"], []);
    assert.ok(c.ok);
    const b = bindRule(c.plan, []);
    assert.ok(b.ok);
    const steps = fourSteps();
    const matching: SharedStep = { ...steps[1]!, rule: b.rule } as SharedStep;
    const log: Call[] = [];
    assert.equal(outcome(acquireShared(null, columnsOf(withdraw({ withhold: [16] }), log), [steps[0]!, matching])), "incomplete@1");
    // The endpoint fields of the witnessed pair are still asked; the visit is blocked, so n is not followed.
    assert.deepEqual(asked(log), [...STEP0, ...STEP1_B, ...STEP1_END, ...STEP1_A]);
    // The original rule, without matching, follows n with the same withheld answer.
    const plain: Call[] = [];
    assert.equal(outcome(acquireShared(null, columnsOf(withdraw({ withhold: [16] }), plain), [steps[0]!, steps[1]!])), "incomplete@1");
    assert.deepEqual(asked(plain), [...STEP0, ...STEP1_B, ...STEP1_END, ...STEP1_A, ...STEP1_N]);
  });

  test("a changed boundary is a different question: no reuse across the two columns", () => {
    const M2: Coords = { ...M_AT, boundary: "02" };
    const s2 = store();
    const q = clean(bodyQ(M2, mb));
    const resp = clean(bodyResp([hr(mb, MB_SPEC)]));
    fresh(s2, q, resp, { delivered: resp, candidates: [MB] });
    const lab = withdraw();
    const log: Call[] = [];
    const columns = columnsOf(lab, log, ["M", "A", "B"], { B: { at: M2, s: s2 } });
    const run = ok(acquireShared(null, columns, [fourSteps()[0]!, { kind: "read", index: "body", keys: keysOf([mb]), slot: [2] }]));
    assert.deepEqual([sharedEntry(run, 0, "read", 0), sharedEntry(run, 1, "read", 0)], [0, 2]);
    assert.deepEqual(log.filter((c) => c.kind === "pins").map((c) => c.arg), [QUESTION[8]!.q, QUESTION[6]!.q, q]);
  });

  test("an equal-coordinate alias with a contradictory miss is asked and compared in both step orders", () => {
    // M2 has M's coordinates under another name and commits to an empty answer at b: same q, separate entry.
    const EMPTY_H = clean(bodyResp([]));
    const build = () => {
      const lab = withdraw();
      const s2 = store();
      fresh(s2, QUESTION[8]!.q, EMPTY_H, { delivered: EMPTY_H, candidates: [] });
      const log: Call[] = [];
      return { columns: columnsOf(lab, log, ["M", "A", "M2"], { M2: { at: M_AT, s: s2 } }), log };
    };
    const alias: SharedStep = { kind: "read", index: "body", keys: keysOf([mb]), slot: [2] };
    const own = fourSteps()[0]!;
    // Each passes alone.
    assert.equal(outcome(acquireShared(null, build().columns, [alias])), "passed");
    assert.equal(outcome(acquireShared(null, build().columns, [own])), "passed");
    for (const order of [[alias, own], [own, alias]]) {
      const x = build();
      assert.equal(outcome(acquireShared(null, x.columns, order)), "incomplete@1");
      // The alias question is asked at M2 even though M asked the same q bytes.
      assert.deepEqual(x.log.filter((c) => c.kind === "pins").map((c) => [c.route, c.arg]),
        order[0] === alias ? [["M2", QUESTION[8]!.q], ["M", QUESTION[8]!.q], ["M", QUESTION[6]!.q]] : [["M", QUESTION[8]!.q], ["M", QUESTION[6]!.q], ["M2", QUESTION[8]!.q]]);
    }
  });
});

