// Slice 3.49 (docs/alg2/3-49-program-correlate.md), evidence 1: vectors/alg2/replay.md §23, the 64 runs
// of Accord, outermost first: u = (L,R) then (R,L); role uses then quotes; K bound to J then K; masks 0
// through 7 (grants 0, 1, 2 and 5 always, bits 0, 1 and 2 adding grants 3, 4 and 6). Every count is
// derived from the hand model of ./accord-fixture.ts before the witness runs, and every concatenation is
// checked against §23's table. Each run verifies on its own evidence with the original routes closed and
// is calculated from its own Basis. Then the final run at each requested level.
//
// Which changes leave the finding alone? f survives exactly when no standing source suppresses it. Under
// uses, a's hits need grant 3 or 4 listing the chosen Key, but c suppresses a whenever grant 6 lists it;
// under quotes only row 3 of a's pointers has the role.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { runCalls } from "../src/calls.ts";
import { encodeObservation, projectResult, resultBytes } from "../src/result.ts";
import { calculationCorrelate, calculationCorrection, calculationPair, calculationSourceRow } from "../src/calculation.ts";
import { correctionJudgment } from "../src/correct.ts";
import { runCandidate, runCorrection, runResults } from "../src/program.ts";
import { encodeValue, judgmentCorrelate } from "../src/value.ts";
import { calculated, concatenation } from "./calculation-fixture.ts";
import { graphOf } from "./restrictions-helpers.ts";
import { arrayItems, valueOf } from "./retain-fixture.ts";
import { claimOf } from "./question-fixture.ts";
import { selectionOf } from "./root-fixture.ts";
import {
  ACCORD, accordRun, accordTable, ar, argHexes, bs, claimOfItems, decisionRows, hex, itemsOf, J, K, maskRows, model, PARAM_NAMES, sha, slotOf,
  storesOf, tx, verifyAccord, type AccordRun, type Items6,
} from "./accord-fixture.ts";

const CONCATENATIONS = {
  answer: [2, 4330, "eacb45c89f2299ea84da3174662d5afe4574de820d96cfbb4b7e8efe17691256"],
  candidates: [6, 59098, "7d70dec2d18d9b2a4b1f429830983308bdb18187462d4987195956d02b7d9581"],
  invocation: [64, 55168, "043d1f0fc23323fe70ccb73d8ba996e369828bd8c8c7463dfca909a0f9bfaa83"],
  evaluation: [64, 924672, "32fec71dfce120aca1a6d2498ecc3187d3aa93ccf1f7b87682e2ca4ac85fd948"],
  basis: [64, 622490, "9b66a4d5315d20db9625a894ecc4a6da6cafcd327773f4f13cc7fa5afd722197"],
  replay: [64, 6272, "90981d5a31877992c3c7c56b10b7f7aa6341f1d052a16462f63848fb4dd30d6d"],
} as const;
const LEVELS = {
  answer: ["c0c0f1c73e6edd35765be6955214ac3c4d5986f5881fa2dc397fbfa463eb2bb4", "72acf686ead3260a6bdf2eed20c929c5246987483d97f7980130e103e796e37d"],
  candidates: ["5b48a0d063abef1d387c3fc7bb527ce2b3f8799c380c55cb836c7b560d8cd3a6", "52839983dcba9ca1ab0efb4bf91458a00d34049bbb7324fa5b2f0daea0eb952b"],
  basis: ["7207be4160a3ef8ffd0283481d32497a5715540ceb82fd2b7c88c958e3dc09b2", "56420e484096b8f08a3e7c6a771bfb0ae6dd08a838f0b44f9e2e6099326bc882"],
  replay: ["ebf33085759d54549ccccac985ff0b303a8696ebb043e25dab9b76b3ffe7ee3c", "f97b8a3fa00be754664286a37f64b1483db9b2d1bbc2318d150fdb691010444b"],
} as const;
type Level = keyof typeof LEVELS;

/** §23's runs in order, outermost first. */
const RUNS: AccordRun[] = [];
for (const S of ["LR", "RL"] as const) {
  for (const role of ["uses", "quotes"] as const) {
    for (const key of [J, K]) {
      for (let mask = 0; mask < 8; mask += 1) RUNS.push({ S, role, key, grants: maskRows(mask) });
    }
  }
}
const FINAL: AccordRun = { S: "LR", role: "uses", key: K, grants: maskRows(7) };

describe("§23: which changes leave the finding alone?", () => {
  test("the hand model: 960 combinations, 160 hits, 280 copies, 96 suppressions of which 90 act, f survives in 14 runs", () => {
    const models = RUNS.map(model);
    assert.equal(models.length, 64);
    assert.equal(models.reduce((t, m) => t + m.tested, 0), 960);
    assert.equal(models.reduce((t, m) => t + m.hits, 0), 160);
    assert.equal(models.reduce((t, m) => t + m.copies, 0), 280);
    const suppress = models.flatMap((m) => m.pairs.map((p, i) => [p.disposition === "suppress", m.effective[i]!] as const)).filter(([s]) => s);
    assert.deepEqual([suppress.length, suppress.filter(([, e]) => e).length], [96, 90]);
    assert.equal(models.filter((m) => m.stands.f).length, 14);
    // All five pairs remain in every run; reversing u visits f,b,a,c,d and reads b,a,c,d.
    for (const [i, m] of models.entries()) {
      assert.equal(m.pairs.length, 5);
      assert.deepEqual([m.visits, m.reads], i < 32 ? [["f", "a", "b", "c", "d"], ["a", "b", "c", "d"]] : [["f", "b", "a", "c", "d"], ["b", "a", "c", "d"]]);
    }
  });

  let items: Items6[] = [];
  test("all 64 runs: the outputs, hits and copies of the model on the run and the calculated Basis; each verifies; the six concatenations", () => {
    items = [];
    const graph = graphOf(ACCORD, []);
    let tested = 0;
    let hits = 0;
    let copies = 0;
    for (const [n, o] of RUNS.entries()) {
      const m = model(o);
      const p = accordRun(o);
      const x = itemsOf(p);
      items.push(x);
      assert.ok(p.r.outcome.ok);
      const run = p.r.outcome.run;
      const outputs = [runResults(run)[0]!.value, runCandidate(run, 0).value, runCandidate(run, 1).value].map((v) => hex(encodeValue(v).bytes));
      assert.deepEqual(outputs, [m.survivors, m.causes, m.decisions], `run ${n}`);
      const step = runCorrection(run, 0, 0);
      assert.ok(step.executed);
      const rows = decisionRows(m);
      const calc = calculated(x.basis, graph);
      assert.equal(calculationCorrection(calc, 0).pairs, 5);
      m.pairs.forEach((pair, e) => {
        const site = judgmentCorrelate(correctionJudgment(step.correction, rows[e]!)!, 0, 0)!;
        assert.deepEqual(site.combinations, pair.combinations, `run ${n} pair ${e}`);
        const c = calculationCorrelate(calc, 0, e, 0, 0)!;
        assert.deepEqual(c.combinations, pair.combinations, `Basis ${n} pair ${e}`);
        assert.equal(calculationPair(calc, 0, e).disposition, pair.disposition);
        tested += pair.rows.reduce((t, r) => t + r.group.length, 0);
        hits += c.combinations.length;
        // Each contributing copy once per hit, from the calculation's own source read.
        for (const [i] of c.combinations) copies += calculationSourceRow(calc, 0, c.read, i).contributors.length;
      });
      assert.equal(verifyAccord(claimOfItems(x), o).r.ok, true, `run ${n} verifies`);
    }
    assert.deepEqual([tested, hits, copies], [960, 160, 280]);
    for (const k of Object.keys(CONCATENATIONS) as (keyof typeof CONCATENATIONS)[]) {
      const list = items.map((x) => x[k]);
      const [distinct, octets, digest] = CONCATENATIONS[k];
      assert.equal(new Set(list).size, distinct, k);
      assert.deepEqual(concatenation(list), [octets, digest], k);
    }
  });
});

describe("§23: the final run at each requested level", () => {
  /** The invocation at another level: only the level Text changes (13 §1). */
  const invocationAt = (invocation: string, level: Level) => {
    const it = arrayItems(invocation);
    assert.equal(it[8], tx("replay"));
    it[8] = tx(level);
    return ar(...it);
  };
  test("(L,R), uses, K, mask 7 is §22's uses run; each level's digests on the same Basis; each verifies at its own level only", () => {
    const x = itemsOf(accordRun(FINAL));
    assert.equal(x.basis, itemsOf(accordRun({ role: "uses" })).basis);
    const claims = new Map<Level, ReturnType<typeof claimOf>>();
    for (const level of Object.keys(LEVELS) as Level[]) {
      const invocation = invocationAt(x.invocation, level);
      const ev = arrayItems(x.evaluation);
      ev[3] = bs(sha(invocation));
      const claim = claimOf(ar(...ev), x.basis, invocation);
      assert.deepEqual([sha(claim.invocation), sha(claim.replay)], LEVELS[level], level);
      claims.set(level, claim);
    }
    for (const [level, claim] of claims) {
      for (const chosen of claims.keys()) {
        assert.equal(verifyAccord(claim, { ...FINAL, level: chosen }).r.ok, chosen === level, `${level} under ${chosen}`);
      }
    }
  });

  test("the actual Answer and Candidates runs at their levels give the projections of the Replay run, in both slot orders", () => {
    for (const S of ["LR", "RL"] as const) {
      const o: AccordRun = { ...FINAL, S };
      const x = itemsOf(accordRun(o));
      const args = argHexes(o);
      for (const level of ["answer", "candidates"] as const) {
        const r = runCalls(selectionOf(ACCORD, []), PARAM_NAMES.map((nm, i) => [nm, valueOf(args[i]!)] as const), ["keep"], ["causes", "decisions"],
          level, false, null, accordTable(storesOf(), []) as never, [["u", slotOf(S)]] as never, [], () => true);
        assert.ok(r.outcome.ok);
        const local = encodeObservation(r.outcome.observation);
        assert.equal(hex(resultBytes(level === "answer" ? projectResult(local) : local)), level === "answer" ? x.answer : x.candidates, `${S} ${level}`);
        if (level === "answer") assert.equal(hex(resultBytes(local)), x.answer);
      }
    }
  });
});
