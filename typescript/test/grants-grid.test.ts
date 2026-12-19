// Slice 3.48 (docs/alg2/3-48-program-grants.md), evidence 1: vectors/alg2/replay.md §21, the 128 runs
// of Permit, slowest to fastest: D empty then {b}; wanted J then K; grant masks 0 through 31 (grant i
// kept iff bit i is set). Every count is derived from the hand model of ./grants-fixture.ts before
// the witness runs, and every concatenation is checked against §21's table. Each run verifies on its
// own evidence with the original routes closed. Then the two final-run edits and the four levels.
//
// How can two decisions ask for the same grants and find different witnesses? With mask 31 both
// wanted values see the group [1,2,3,4]; J's hits are [1,2], K's are [2,3]: the same request, the
// same group, different rows satisfy the whole predicate.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { runCalls } from "../src/calls.ts";
import { encodeObservation, projectResult, resultBytes } from "../src/result.ts";
import { correctionJudgment } from "../src/correct.ts";
import { judgmentExists } from "../src/value.ts";
import { runCorrection } from "../src/program.ts";
import { calculationCorrection, calculationExists, calculationPair } from "../src/calculation.ts";
import { calculated, concatenation, stage } from "./calculation-fixture.ts";
import { graphOf } from "./restrictions-helpers.ts";
import { arrayItems, retain } from "./retain-fixture.ts";
import { claimOf } from "./question-fixture.ts";
import { labOf, tableOf } from "./handoff-fixture.ts";
import { selectionOf } from "./root-fixture.ts";
import {
  ar, argHexes, b, bs, claimOfItems, hex, itemsOf, J, K, model, PARAM_NAMES, PERMIT, permitInputs, sha, sized, tx, verifyOn,
  type Items6, type PermitRun,
} from "./grants-fixture.ts";
import { valueOf } from "./retain-fixture.ts";

const CONCATENATIONS = {
  answer: [2, 8_240, "984767d30c7f3df95f7330401a6e18206fb942119ba3a2d403c981d9a83104b1"],
  candidates: [3, 51_408, "4421fc2c8e63dddc750952307392995f31bf989a6a7d0889723db88e79b26c8b"],
  invocation: [128, 77_632, "7146d07c95a2044a590ad49504683e6fadc57b33425c89f3dce021cd2fb34d20"],
  evaluation: [128, 254_464, "567223ad863ad096a85ef2d509663497444568e697045f8f5124bcef5b14eb48"],
  basis: [128, 239_664, "0d87b611854aef0f717574d8ba8c2d2b633511b3eb9e8e48dc679d9496224e81"],
  replay: [128, 12_544, "7a27ed4d3143f85f7b046f515f3291fa14e4460f80a76f33519e86545eaab72f"],
} as const;
const LEVELS = {
  answer: ["78a62b333c75cf7ce07c68c77ca8dd1832570eafbb30ec403fb9f2e2c0bfc613", "0d66cc09b9d4165818ee31a6568042bb6f831860528f2c3df1f5e71cd5544421"],
  candidates: ["f3cf2e5fdd9f1fda10445e37b966cc61aa5b8ccf0392cb8e34f0740dcddf4fc9", "28821a30639cfeb8d8d55c2468b97b95afdc2fe4e57622438bb1d8c141f8a8a2"],
  basis: ["208a93299d017d8bd2fb3392aa2acacd3cb6b6c15c08279892f34724c1f80cfe", "c0432848b5df125e84df344e15cc8651e574d606ec9bca4c54d91f516d19b83c"],
  replay: ["49b3c80806646f6a7a52828e5a05e0c27491e4d64174569d44df0b76a87e0fad", "fbb0b5ba91ec6af358fc1e2da3b0376f28242f0fa70d5b6f3d240653abb4a61b"],
} as const;
type Level = keyof typeof LEVELS;
const INSPECT_K_BASIS = "1f0665ffc361d782dfdf6440108d283111b0f54428e182a7ef48ad2f839508ca";

/** §21's runs in order: D slowest, then wanted, then the mask. */
const RUNS: PermitRun[] = [];
for (const D of [[], [b]]) {
  for (const wanted of [J, K]) {
    for (let mask = 0; mask < 32; mask += 1) {
      RUNS.push({ D, wanted, grants: [0, 1, 2, 3, 4].filter((i) => (mask >> i) & 1) });
    }
  }
}

describe("§21: how many ways can the same answer arise?", () => {
  let items: Items6[] = [];
  test("the hand model: 64 runs without pairs; 48 suppressions and 16 ignored; 128 grant appearances with 64 hits; 64 Header hits; 480 requests", () => {
    const models = RUNS.map(model);
    assert.equal(models.length, 128);
    assert.equal(models.slice(0, 64).filter((m) => m.pair).length, 0);
    const last = models.slice(64);
    assert.equal(last.filter((m) => m.disposition === "suppress").length, 48);
    assert.equal(last.filter((m) => m.disposition === "ignore").length, 16);
    // J needs bit 1 or 2, K bit 2 or 3.
    RUNS.slice(64).forEach((o, i) => {
      const mask = i % 32;
      const needs = o.wanted === J ? (mask & 0b110) !== 0 : (mask & 0b1100) !== 0;
      assert.equal(last[i]!.disposition === "suppress", needs);
    });
    assert.equal(last.reduce((t, m) => t + m.group0.length, 0), 128);
    assert.equal(last.reduce((t, m) => t + m.hits0.length, 0), 64);
    assert.equal(last.reduce((t, m) => t + m.group1.length, 0), 64);
    assert.equal(last.reduce((t, m) => t + m.hits1.length, 0), 64);
    // Two body requests always; two incoming at b with a pair; two more at n after a suppression.
    assert.equal(models.reduce((t, m) => t + m.requests, 0), 480);
  });

  test("all 128 runs: each verifies on its own evidence; the groups and hits match the model; the six concatenations", () => {
    items = [];
    const graph = graphOf(PERMIT, []);
    let requests = 0;
    let authentications = 0;
    for (const [i, o] of RUNS.entries()) {
      const p = retain(permitInputs(o));
      const x = itemsOf(p);
      items.push(x);
      const m = model(o);
      const ev = arrayItems(x.evaluation);
      requests += arrayItems(ev[6]!).length;
      authentications += arrayItems(ev[7]!).length;
      assert.equal(arrayItems(ev[6]!).length, m.requests, `run ${i}`);
      assert.ok(p.r.outcome.ok);
      const c = runCorrection(p.r.outcome.run, 0, 1);
      assert.ok(c.executed);
      const calc = calculated(x.basis, graph);
      assert.equal(calculationCorrection(calc, 0).pairs, m.pair ? 1 : 0);
      if (m.pair) {
        const first = calculationExists(calc, 0, 0, 0, 0)!;
        const hidden = calculationExists(calc, 0, 0, 1, 0)!;
        assert.deepEqual([first.group, first.hits, hidden.group, hidden.hits], [m.group0, m.hits0, m.group1, m.hits1], `Basis ${i}`);
        assert.equal(calculationPair(calc, 0, 0).disposition, m.disposition);
        const j = correctionJudgment(c.correction, 0)!;
        const s0 = judgmentExists(j, 0, 0)!;
        const s1 = judgmentExists(j, 1, 0)!;
        assert.deepEqual([s0.group, s0.hits, s1.group, s1.hits], [m.group0, m.hits0, m.group1, m.hits1], `run ${i}`);
      }
      assert.equal(verifyOn(claimOfItems(x), permitInputs(o)).r.ok, true, `run ${i} verifies`);
    }
    assert.deepEqual([requests, authentications], [480, 960]);
    for (const k of Object.keys(CONCATENATIONS) as (keyof typeof CONCATENATIONS)[]) {
      const list = items.map((x) => x[k]);
      const [distinct, octets, digest] = CONCATENATIONS[k];
      assert.equal(new Set(list).size, distinct, k);
      assert.deepEqual(concatenation(list), [octets, digest], k);
    }
  });

  test("the final run: inspect K keeps the Header group [0] with no hit; both results fixed; the published Basis digest", () => {
    const last = itemsOf(retain(permitInputs(RUNS[127])));
    const o: PermitRun = { ...RUNS[127], inspect: K };
    assert.deepEqual([model(o).group1, model(o).hits1], [[0], []]);
    const p = retain(permitInputs(o));
    const x = itemsOf(p);
    assert.deepEqual([x.answer, x.candidates], [last.answer, last.candidates]);
    assert.deepEqual(sized(x.basis), [2719, INSPECT_K_BASIS]);
    assert.ok(p.r.outcome.ok);
    const c = runCorrection(p.r.outcome.run, 0, 1);
    assert.ok(c.executed);
    const j = correctionJudgment(c.correction, 0)!;
    assert.deepEqual([judgmentExists(j, 1, 0)!.group, judgmentExists(j, 1, 0)!.hits], [[0], []]);
    assert.notEqual(x.invocation, last.invocation);
    assert.notEqual(x.replay, last.replay);
    assert.equal(verifyOn(claimOfItems(x), permitInputs(o)).r.ok, true);
  });

  test("the final run with idle true: even the Basis is unchanged; the invocation and Replay change", () => {
    const last = itemsOf(retain(permitInputs(RUNS[127])));
    const o: PermitRun = { ...RUNS[127], idle: true };
    const x = itemsOf(retain(permitInputs(o)));
    assert.equal(x.basis, last.basis);
    assert.notEqual(x.invocation, last.invocation);
    assert.notEqual(x.replay, last.replay);
    assert.equal(verifyOn(claimOfItems(x), permitInputs(o)).r.ok, true);
  });

  test("dropping inspect from the Basis or adding idle fails the demanded argument check, even in the first run", () => {
    const graph = graphOf(PERMIT, []);
    for (const o of [RUNS[0]!, RUNS[127]!]) {
      const x = itemsOf(retain(permitInputs(o)));
      assert.equal(stage(x.basis, graph), "pass");
      const items = arrayItems(x.basis);
      const args = arrayItems(items[6]!);
      assert.equal(args.length, 6);
      const dropped = [...items];
      dropped[6] = ar(...args.filter((_, i) => i !== 5));
      assert.equal(stage(ar(...dropped), graph), "inputs");
      const added = [...items];
      added[6] = ar(...args, ar("06", argHexes(o)[6]!));
      assert.equal(stage(ar(...added), graph), "inputs");
    }
  });
});

describe("§21: the final run at each requested level", () => {
  /** The invocation at another level: only the level Text changes (13 §1). */
  const invocationAt = (invocation: string, level: Level) => {
    const items = arrayItems(invocation);
    assert.equal(items[8], tx("replay"));
    items[8] = tx(level);
    return ar(...items);
  };
  test("each level's invocation and Replay digests; each verifies at its own level only, on the same Basis", () => {
    const x = itemsOf(retain(permitInputs(RUNS[127])));
    const claims = new Map<Level, ReturnType<typeof claimOf>>();
    for (const level of Object.keys(LEVELS) as Level[]) {
      const invocation = invocationAt(x.invocation, level);
      const items = arrayItems(x.evaluation);
      items[3] = bs(sha(invocation));
      const claim = claimOf(ar(...items), x.basis, invocation);
      assert.deepEqual([sha(claim.invocation), sha(claim.replay)], LEVELS[level], level);
      claims.set(level, claim);
    }
    for (const [level, claim] of claims) {
      for (const chosen of claims.keys()) {
        const v = verifyOn(claim, { ...permitInputs(RUNS[127]), level: chosen });
        assert.equal(v.r.ok, chosen === level, `${level} under ${chosen}`);
      }
    }
  });

  test("the actual Answer and Candidates runs at their levels give the projections of the Replay run", () => {
    const x = itemsOf(retain(permitInputs(RUNS[127])));
    const args = argHexes(RUNS[127]);
    for (const level of ["answer", "candidates"] as const) {
      const r = runCalls(selectionOf(PERMIT, []), PARAM_NAMES.map((nm, i) => [nm, valueOf(args[i]!)] as const), ["keep"], ["decisions", "seen"],
        level, false, null, tableOf(labOf("withdraw"), [], { order: ["M", "A"] }) as never, [["u", [0, 1]]] as never, [], () => true);
      assert.ok(r.outcome.ok);
      const local = encodeObservation(r.outcome.observation);
      assert.equal(hex(resultBytes(level === "answer" ? projectResult(local) : local)), level === "answer" ? x.answer : x.candidates, level);
      if (level === "answer") assert.equal(hex(resultBytes(local)), x.answer);
    }
  });
});
