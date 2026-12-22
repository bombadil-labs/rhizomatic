// Slice 3.63 (docs/alg2/3-63-inside.md), evidence 1: Inside of vectors/alg2/replay.md §50 on the bodies
// and stores of discovery §9, rebuilt byte for byte; both programs' pins; the example items, the four
// levels and the seven columns over 80 runs; Positions from real links on execution and after
// transport; offline verification with the original routes closed; g followed to R and back to L's
// inference on both paths and in both slot orders; every callback against discovery §9's schedule;
// Copy and the absent seed body; and every premise change of §50. Every expected figure is derived
// before the witness runs: the program by the hand encoders of ./inside-fixture.ts, every visit,
// demand, exposed position, row, citation, copy and table position by its hand model, the six items
// by hand, and the columns from §50's published digests.
//
// R has a citation of an inference in a and lacks a itself. The reader asked R about Occurrence(a,1)
// only because L's complete pointers answer for a exposed position 1. R's answer cited g; g led to h.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { basisRequest } from "../src/basis.ts";
import {
  CalculationWork, calculationDiscovery, calculationDiscoveryContributors, calculationDiscoveryMisses, calculationInstruction, calculationPartsIncoming, calculationPartsPointers,
  calculationPartsTarget, calculationPartsUse, calculationUses,
} from "../src/calculation.ts";
import { runDiscovery, runResults, runShared, runStepKind, type ProgramRun } from "../src/program.ts";
import { linkPosition } from "../src/produce.ts";
import { rowEvidence } from "../src/response.ts";
import { evaluationAuthentication, evaluationAuthentications } from "../src/replay.ts";
import { replayRecordEvaluation, replayRecordProof } from "../src/retain.ts";
import {
  sharedDiscoveryContributors, sharedDiscoveryMisses, sharedEntryFields, sharedPartsDemand, sharedPartsExposed, sharedPartsIncoming, sharedPartsPointers,
  sharedPartsTarget, sharedUseCount, sharedUses,
} from "../src/shared.ts";
import { calculated, stage } from "./calculation-fixture.ts";
import { graphOf, refusal } from "./restrictions-helpers.ts";
import { arrayItems } from "./retain-fixture.ts";
import { author, pointer, POINTER_T, REF_KEY_T, refKey, response, row } from "./hand.ts";
import { basisItem, claimOf } from "./question-fixture.ts";
import { claimOfItems, itemsOf, type Items6 } from "./accord-fixture.ts";
import { offer, stipulated, withhold, type Vary } from "./rows-fixture.ts";
import {
  answerHex, ar, bs, basisFrom, basisHexOf, bindingOf, candidatesHex, citationsPayload, citingPayload, clean, columnTotals, echoes, evaluationHex, hex, HOLD,
  incomingResp, inKey, INSIDE, INSIDE_FILE, INSIDE_PIN, insideModel, insideRun, invocationHex, L9, pointerHex, pointersResp, qIn, qPtr, R9,
  REF, handReplay, sha, sized, streamHex, tg, tx, unhex, verifyInside, W, BODY, insideInputs as insideRunInputs,
  type Binding, type Hit, type InsideModel, type InsideRun, type Letter, type TableEntry,
} from "./inside-fixture.ts";
import { calculationPartsPositions, runPartsPositions } from "./inside-paths.ts";
import { pairHex, payloadOf, refRows } from "./echoes-paths.ts";
import { retain } from "./retain-fixture.ts";

const EXAMPLE = {
  answer: [167, "b1e1d581721db49d15726feb8470c56a67e36d09ae88a7e31d211531a7d0713e"],
  candidates: [481, "3ec39bdac8ebfe5dc83cadf0f43d4f7e9a64b4d20d1be3f151eec01934c00843"],
  invocation: [180, "8f12a54df3d37f6274b48b28f141f56466852ef3d5be9c960c8e9b92472ae243"],
  evaluation: [13404, "dd7f04a1a8bc264198a4c7eea81b59db65bd4d277b36852bf8557865829b8591"],
  basis: [6451, "4278eb3e847752816c4c10ff86a2e28c387a80b30a23dfdfcda5a7a580f522bb"],
  replay: [98, "3899c76bfe256e8d22b4736512e8ea79779c6da6825869f00a8f057f2f476a5f"],
} as const;
const POSITIONS = [69, "609287059cda859576ef4f3afda5fd2bd4f5b73aabc3c47c2eb3a3e9528a4319"] as const;
const STREAM = "04 02 01 00 03" +
  "01 00 01 00 00 02 00 01 06 01 01 01 06 00 01 00 01 0f 00 01 00 01 14 00" +
  "1a 03 0b 18 02 0f 07 14 0a 17 01 0e 05 12 06 13 09 16 00 0d 04 11 0c 19 03 10 08 15" +
  "00 01 0d 00 02 01 10 00 01 01 02 00";
const LEVELS = {
  answer: [180, "86f5833630e9ad5d4b92f7ab918a8a84ab63b1a6f1eef14a64ddfabc74ad5bb8", "c5dddde78ca4b2fc97fca8ed75e1dd2b17f6206f3fb77b67de92ff15e62db432"],
  candidates: [184, "c2e25faa2525fe7dfd02880315ea26714ea0b1507d576208bb257e6e714177e4", "aab41d4d35efdf9289b081e35d2e8a05086a5fab6c8979b3fb019db144e08db2"],
  basis: [179, "2ecba1e3c38af265b39106d62be486c2432b32b273cdaab64dccfa32a7e1199d", "a14ac43759f2e7d8edc912f32fa5e7ce63d997326ec6557f2dd1729b5fdc7c4d"],
  replay: [180, "8f12a54df3d37f6274b48b28f141f56466852ef3d5be9c960c8e9b92472ae243", "3899c76bfe256e8d22b4736512e8ea79779c6da6825869f00a8f057f2f476a5f"],
} as const;
type Level = keyof typeof LEVELS;
const COLUMNS = {
  answer: [4, 6220, "e6e6308faa032b97437033037b2b8d9bb5e97499c758e3d181376312af09154b"],
  candidates: [4, 14816, "270ad4677fd0f6a5df8dba49e5311db4b40f24096247a813eff8a2b4745415a0"],
  invocation: [80, 13976, "9e17be1447360ccb81f2f5ef3dacd6cb95e685a89d3b7bd41e894621fc901845"],
  evaluation: [80, 321902, "bcf1b751f64af5d73f3a9e706b5a75aa77f591bacb7954c032582f65ea3bc870"],
  basis: [80, 157909, "43232cf5e15d7ee3ede62949b36892fdabde70050126188ef6f74bbb5796519b"],
  replay: [80, 7840, "7c57b1b1da72f7e752460c391de09fdde2905edd2f5a73e17027f70ffc6e938f"],
  positions: [33, 1617, "8fe28a585ed0aa0af3dae777ae0c6e55996df674ce445ff303f1aad61b157fcd"],
} as const;
/** Discovery §9: concatenations in demand order, and the original and reversed slot orders. */
const SCHEDULE = {
  questions: [2734, "c31c5f934aa414a3ab527d5bca7e305fc0e4fb66dff42685391d4b834626ed71"],
  pins: [832, "9f942c08dbcb08bccc82dd55ed3da7eaaca344a2697d44b1f2922fd1afb473e8"],
  responses: [3794, "ca073c3a5f8b251c52512e42dfeb899cc151d84223da7ff3938c886f0651ea3e"],
  reached: [181, "6d786bae1fa5d14ebf56dfd56120bb453e4b12c17e6b7531c3f97d877e13cff5"],
  result: [323, "a5ce00a495c48a23bf6e61296140ec65d2126af8bdde34017dcec30a6c24ba80"],
  q6: [93, "ad7c9026876c5fac2c32b95c7def610b31034ae4f83f0c64778b1585ffa509d3"],
  response6: [316, "dc960254ff87afd0b528133a40f67081862974e3c4a8960de431868b27d3a500"],
  q13: [111, "f26a7ee740ab197a8190102de2916cdea2dcdb34eab1b3b12392b4d06c7df4d2"],
  response13: [239, "050c9ce43ad03b1690dd9e6aaac3f17e4f59d97601936456cfa5f952fd65e99c"],
  reversedQuestions: [2734, "d45dc4b8c06336305774381bdb9919ba1bd7b29167bcdc825ab2b8c2a933ea87"],
  reversedPins: [832, "25218c5ac805886ce46191c0506cbd26e79101dc8f88c1acd8dc0f87e8215a8a"],
  reversedResponses: [3794, "4df6024de7f42e9a595086f2be778b10e307260b12c7e8ebd40dbad664253bb4"],
} as const;
/** §9's schedule: per visit the pointers, whole, position 0 and position 1 demands. */
const SCHEDULE_TABLE = [
  ["f", [0, 1], [2, 3], [4, 5], null],
  ["a", [6, 7], [8, 9], [10, 11], [12, 13]],
  ["g", [14, 15], [16, 17], [18, 19], null],
  ["h", [20, 21], [22, 23], [24, 25], null],
] as const;
/** §9's result: (ref, position) and contributions (demand, local row), in Pointer order. */
const RESULT: readonly (readonly [Letter, number, readonly (readonly [number, number])[]])[] = [
  ["g", 0, [[13, 0]]], ["h", 0, [[16, 0]]], ["a", 0, [[2, 0]]],
];
const VARIANTS = {
  copy: {
    evaluation: [13404, "f594392889263e5b2b45aacf057a6db9480fc9cfbe877673cd4f6f9caddfb464"],
    basis: [6788, "60c5e830803162d1003180ae5a218a3a3b8f15a61e6260bf99fda34a2e489046"],
    replay: [98, "3c3acfda822fc661ac3527220d37dd511ae161e701b6d6ead822e5b35f204e68"],
    positions: [75, "48ffaf2ad971e4794bea4e26dbbc055c4da7307f313cf00ee71d03026e9d1edc"],
  },
  absent: {
    evaluation: [12368, "84a30afe481bc6adc03eee400c1db567fa58d23d136fab011e03add141ff2e01"],
    basis: [5961, "fa9f3deaae8d53744c4f55de888446efe7c9cb79eab25777f60741ad38169c34"],
    replay: [98, "e84aa5adfa50afa51f130a42b7179358f66e9f8033cd068ffb4e8cd744955d7a"],
    positions: [63, "670eab030947d9fa7bd4e92d7f51d4f852b5960f8e67e27c6fd556ec97b811d7"],
  },
} as const;

const BINDINGS: readonly Binding[] = ["LR", "RL", "L", "R"];
const SEED_SETS: readonly (readonly Letter[])[] = [[], ["f"], ["a"], ["a", "f"]];
const ROLE_SETS: readonly (readonly string[])[] = [[], [""], ["inference"], ["uses"], ["inference", "uses"]];
const RUNS: readonly InsideRun[] = BINDINGS.flatMap((binding) => SEED_SETS.flatMap((seeds) => ROLE_SETS.map((roles) => ({ binding, seeds, roles }))));

const GRAPH = graphOf(INSIDE, []);
const cache = new Map<string, { items: Items6; run: ProgramRun; p: ReturnType<typeof insideRun> }>();
function report(o: InsideRun = {}) {
  const k = JSON.stringify({ ...o, vary: o.vary === undefined ? undefined : String(o.vary), hold: o.hold, decide: undefined }, (_, v) => typeof v === "bigint" ? `${v}n` : v);
  if (!cache.has(k)) {
    const p = insideRun(o);
    assert.ok(p.r.outcome.ok, refusal(p.r.outcome));
    cache.set(k, { items: itemsOf(p), run: p.r.outcome.run, p });
  }
  return cache.get(k)!;
}
const nameOf = (h: string): Letter => (["f", "a", "g", "h", "j"] as const).find((l) => REF[l] === h)!;
/** The Pointer row at result position u as [ref letter, position, context, target hex]. */
const pointerAt = (v: ReturnType<typeof runResults>[number]["value"], u: number) => {
  const r = arrayItems(arrayItems(payloadOf(pairHex(v)))[u]!);
  return [nameOf(r[2]!.slice(4)), Number(BigInt("0x" + (arrayItems(r[1]!)[0]! || "00"))), r[0]!, r[4]!] as const;
};

describe("§50: Inside and the hand model", () => {
  test("319 octets at the published pin, byte for byte the vector file; only the mode differs from Echoes", () => {
    assert.deepEqual([unhex(INSIDE).length, sha(INSIDE)], INSIDE_PIN);
    assert.equal(INSIDE, INSIDE_FILE);
    const e = arrayItems(echoes());
    const i = arrayItems(INSIDE);
    assert.equal(e.length, i.length);
    const diff = e.flatMap((x, k) => (x === i[k] ? [] : [k]));
    assert.equal(diff.length, 1, "one section differs: the instructions");
    assert.equal(i[diff[0]!]!.replace(clean(tx("whole-and-parts")), clean(tx("whole"))), e[diff[0]!]);
  });

  test("§9's bodies, holdings and schedule from the model: visits, demands, exposures, the result and nineteen misses", () => {
    // Body sizes and Refs of discovery §9.
    const table = { f: [90, "21062aaee092a24b81ec054a41d2819704810201e0ed72af0cd34f602555cbe5"], a: [136, "12de615a2367389cc09556008c2857587b32307c30263e449696b654c7455dde"],
      g: [115, "04172bbba60cfa9893d696a62cd08f8b2d9893a5d430665657ac4014d7d169cd"], h: [114, "9655220119a147398c0ee4310b344d0d8135674286308239df7d97c42f524201"],
      j: [115, "7bd01ab3a1a82591a072d9fed5410c23eef7bd312280d5928fd62c5eb4283ffa"] } as const;
    for (const [l, [n, r]] of Object.entries(table)) assert.deepEqual([BODY[l]!.length, REF[l]], [n, r], l);
    const m = insideModel(["f"], ["uses"]);
    assert.deepEqual(m.visits, ["f", "a", "g", "h"]);
    assert.equal(m.demands.length, 26);
    for (const [v, [at, ptr, whole, p0, p1]] of SCHEDULE_TABLE.entries()) {
      const ds = (from: number, index: string, target: number | null) =>
        m.demands.flatMap((d, k) => (d.visit === v && d.index === index && d.targetIndex === target ? [k] : []));
      assert.equal(m.visits[v], at);
      assert.deepEqual(ds(0, "pointers", null), [...ptr]);
      assert.deepEqual(ds(0, "incoming", 0), [...whole]);
      assert.deepEqual(ds(0, "incoming", 1), [...p0], "position 0 always exposed");
      assert.deepEqual(ds(0, "incoming", 2), p1 === null ? [] : [...p1]);
    }
    assert.deepEqual(m.demands.flatMap((d, k) => (d.rows.length > 0 ? [k] : [])), [0, 2, 6, 13, 15, 16, 20]);
    assert.equal(m.misses.length, 19);
    // Exposures: f's 0 by (0,0); a's 0 by (6,1) and 1 by (6,0); g's 0 by (15,0); h's 0 by (20,0).
    assert.deepEqual(m.exposed.map((ex) => ex.map((e) => [Number(e.position), e.copies])),
      [[[0, [[0, 0]]]], [[0, [[6, 1]]], [1, [[6, 0]]]], [[0, [[15, 0]]]], [[0, [[20, 0]]]]]);
    // Demand 6 puts position 1 first: its context is None; its role is inference.
    assert.deepEqual([m.demands[6]!.rows[0]!.position, m.demands[6]!.rows[0]!.role, m.demands[6]!.rows[0]!.context], [1, "inference", null]);
    assert.equal(m.demands[7]!.rows.length, 0, "R's pointers(a) misses");
    assert.deepEqual(m.citations.map((c) => [c.hit.ref, c.hit.position, c.copies]), RESULT);
    assert.deepEqual(m.reached, ["g", "a", "f", "h"], "value order");
    assert.deepEqual(m.citing, ["g", "a", "h"].sort((x, y) => Buffer.compare(unhex(REF[x]!), unhex(REF[y]!))));
    assert.deepEqual(m.citations.filter((c) => c.hit.context !== null).map((c) => c.hit.ref), ["a"], "only a has a context");
    assert.ok(!m.demands.some((d) => d.target?.at === 9n), "no discovery request mentions position 9");
    assert.equal(streamHex(m.positions), clean(STREAM));
    assert.deepEqual([unhex(clean(STREAM)).length, sha(clean(STREAM))], POSITIONS);
    // Totals over the 80 runs: §50's counts.
    const ms = RUNS.map((o) => insideModel(o.seeds!, o.roles!, o.binding));
    const sum = (f: (x: InsideModel) => number) => ms.reduce((n, x) => n + f(x), 0);
    assert.deepEqual([sum((x) => x.reached.length), sum((x) => x.demands.length), sum((x) => x.exposed.flat().reduce((n, e) => n + e.copies.length, 0)),
      sum((x) => x.citations.length), sum((x) => x.citations.reduce((n, c) => n + c.copies.length, 0))], [110, 613, 108, 36, 36]);
    assert.equal(new Set(ms.flatMap((x) => x.demands.map((d) => `${d.comp}|${d.index}|${d.at}|${d.role}|${d.target?.at}`))).size, 54);
    // In R alone a seed a gives no positions: R has g and j, neither cites Ref(a).
    const r = insideModel(["a"], ["uses"], "R");
    assert.deepEqual([r.visits, r.exposed, r.citations.length], [["a"], [[]], 0]);
  });
});

describe("§50: the example, the level table and the 80 runs", () => {
  test("f with uses in L,R: six items at the published sizes, each by hand; Positions rebuilt from links on both paths", () => {
    const r = report();
    const m = insideModel(["f"], ["uses"]);
    for (const k of Object.keys(EXAMPLE) as (keyof Items6)[]) assert.deepEqual(sized(r.items[k]), EXAMPLE[k], k);
    assert.equal(r.items.answer, answerHex(m));
    assert.equal(r.items.candidates, candidatesHex(m));
    assert.equal(r.items.invocation, invocationHex());
    assert.equal(r.items.evaluation, evaluationHex(r.items.invocation, m));
    assert.equal(r.items.basis, basisHexOf(m));
    assert.equal(r.items.replay, handReplay(r.items.evaluation, r.items.basis));
    const ev = arrayItems(r.items.evaluation);
    assert.deepEqual([arrayItems(ev[6]!).length, arrayItems(ev[7]!).length], [26, 52], "26 strict entries, 52 authentications");
    assert.equal(streamHex(runPartsPositions(r.run, r.p.r.links!, r.items.basis)), clean(STREAM));
    assert.equal(streamHex(calculationPartsPositions(calculated(r.items.basis, GRAPH), 0, 1, r.items.basis)), clean(STREAM));
  });

  test("the level table: each claim verifies offline only under its own level; another question, binding or selection refuses", () => {
    const x = report().items;
    const claims = new Map<Level, ReturnType<typeof claimOf>>();
    for (const level of Object.keys(LEVELS) as Level[]) {
      const inv = arrayItems(x.invocation);
      inv[8] = tx(level);
      const invocation = ar(...inv);
      const ev = arrayItems(x.evaluation);
      ev[3] = "5820" + sha(invocation);
      const claim = claimOf(ar(...ev), x.basis, invocation);
      assert.deepEqual([unhex(invocation).length, sha(invocation), sha(claim.replay)], LEVELS[level], level);
      claims.set(level, claim);
    }
    for (const [level, claim] of claims) {
      for (const chosen of claims.keys()) assert.equal(verifyInside(claim, { level: chosen }).r.ok, chosen === level, `${level} under ${chosen}`);
    }
    const own = claims.get("replay")!;
    assert.equal(verifyInside(own, { seeds: ["a"] }).r.ok, false, "another question");
    assert.equal(verifyInside(own, { binding: "RL" }).r.ok, false, "another binding");
    assert.equal(verifyInside(own, { answers: ["citing"], candidates: [] }).r.ok, false, "another selection");
  });

  test("all 80 runs: the seven columns; actual Answer and Candidates equal the projections of the model", () => {
    const all = RUNS.map((o) => report(o).items);
    for (const k of ["answer", "candidates", "invocation", "evaluation", "basis", "replay"] as const) assert.deepEqual(columnTotals(all.map((i) => i[k])), COLUMNS[k], k);
    assert.deepEqual(columnTotals(RUNS.map((o) => streamHex(insideModel(o.seeds!, o.roles!, o.binding).positions))), COLUMNS.positions);
    for (const o of RUNS) {
      const m = insideModel(o.seeds!, o.roles!, o.binding);
      const r = report(o);
      assert.equal(r.items.answer, answerHex(m), JSON.stringify(o));
      assert.equal(r.items.candidates, candidatesHex(m), JSON.stringify(o));
    }
  });

  test("every run: items by hand, Positions on execution and after transport, offline verification with the stores closed", () => {
    for (const o of RUNS) {
      const m = insideModel(o.seeds!, o.roles!, o.binding);
      const r = report(o);
      const label = JSON.stringify(o);
      assert.equal(r.items.invocation, invocationHex(o), label);
      assert.equal(r.items.evaluation, evaluationHex(r.items.invocation, m), label);
      assert.equal(r.items.basis, basisHexOf(m, o), label);
      const want = streamHex(m.positions);
      assert.equal(streamHex(runPartsPositions(r.run, r.p.r.links!, r.items.basis)), want, `run ${label}`);
      const calc = calculated(r.items.basis, GRAPH);
      assert.equal(streamHex(calculationPartsPositions(calc, 0, 1, r.items.basis)), want, `calculation ${label}`);
      for (const index of ["pointers", "incoming"] as const) {
        const expected = m.misses.filter((i) => m.demands[i]!.index === index);
        assert.deepEqual(sharedDiscoveryMisses(runShared(r.run), 0, index), expected, label);
        assert.deepEqual(calculationDiscoveryMisses(calc, 0, index), expected, label);
      }
      assert.equal(verifyInside(claimOfItems(r.items), o).r.ok, true, label);
      const d = runDiscovery(r.run, 0, 0);
      assert.ok(d.executed);
      assert.equal(d.mode, "whole-and-parts");
      if (o.roles!.length === 0) assert.deepEqual([d.visits, d.demands, refRows(d.reached).length], [0, 0, m.seeds.length], label);
      // {""}: pointers and incoming, including at each exposed position; every incoming answer misses.
      if (o.roles!.length === 1 && o.roles![0] === "") {
        assert.deepEqual(sharedDiscoveryMisses(runShared(r.run), d.step, "incoming").length, m.demands.filter((x) => x.index === "incoming").length, label);
      }
    }
  });
});

describe("§50: from g back to R and to L's inference, on execution and after transport", () => {
  for (const binding of ["LR", "RL"] as const) {
    test(`${binding}: citing row 0 → citations row 0 → incoming demand in R at Occurrence(a,1) → pointers demand in L, row 0, inference at 1`, () => {
      const r = report({ binding });
      const m = insideModel(["f"], ["uses"], binding);
      // Reversed means R,L: adjacent demand numbers exchange; the reached and result bytes stay.
      const swap = (k: number) => (binding === "LR" ? k : k % 2 === 0 ? k + 1 : k - 1);
      const [L, R] = [bindingOf(binding).indexOf("L"), bindingOf(binding).indexOf("R")];
      const d = runDiscovery(r.run, 0, 0);
      assert.ok(d.executed);
      const shared = runShared(r.run);
      assert.equal(runStepKind(r.run, d.step), "discover");
      assert.deepEqual(refRows(runResults(r.run)[0]!.value).map(nameOf), m.citing);
      assert.equal(m.citing[0], "g", "citing row 0 is g");
      assert.deepEqual(pointerAt(d.value, 0).slice(0, 2), ["g", 0], "citations row 0 is g at 0");
      // To the incoming demand: R, visit a (1), target Occurrence(a,1) (target 2), role uses (0).
      const [copy] = sharedDiscoveryContributors(shared, d.step, 0);
      assert.deepEqual(copy, { demand: swap(13), row: 0 });
      const dm = sharedPartsDemand(shared, d.step, copy!.demand);
      assert.deepEqual([dm.index, dm.visit, dm.target, dm.position, dm.role, dm.component], ["incoming", 1, 2, 1n, 0, R]);
      assert.deepEqual(sharedPartsIncoming(shared, d.step, 1, 2, 0, R), dm, "the inverse lookup");
      const inc = sharedEntryFields(shared, dm.entry);
      assert.equal(inc.name, "R");
      assert.ok(inc.demand.mode === "strict");
      // g's own authored position 0, in g's body.
      const gEv = rowEvidence(inc.demand.response, 0);
      assert.deepEqual([hex(gEv.ref), hex(gEv.body), gEv.position], [REF.g, hex(BODY.g!), 0]);
      // Back to the origin of the question: the target's exposing row, L's pointers demand at a, row 0.
      const target = sharedPartsTarget(shared, d.step, 1, 2);
      assert.deepEqual(target.tag.kind === "occurrence" ? [hex(target.tag.ref), target.tag.position] : null, [REF.a, 1n]);
      assert.deepEqual(target.contributors, [{ demand: swap(6), row: 0 }], "only L exposed it");
      const pd = sharedPartsDemand(shared, d.step, swap(6));
      assert.deepEqual([pd.index, pd.visit, pd.component, pd.rows], ["pointers", 1, L, 2]);
      assert.deepEqual(sharedPartsPointers(shared, d.step, 1, L), pd);
      assert.equal(sharedPartsExposed(shared, d.step, swap(6), 0).target, 2, "row 0 exposes position 1");
      assert.equal(sharedPartsExposed(shared, d.step, swap(6), 1).target, 1, "row 1 exposes position 0");
      const pe = sharedEntryFields(shared, pd.entry);
      assert.equal(pe.name, "L");
      assert.ok(pe.demand.mode === "strict");
      const aEv = rowEvidence(pe.demand.response, 0);
      assert.deepEqual([hex(aEv.ref), hex(aEv.body), aEv.position], [REF.a, hex(BODY.a!), 1], "L's inference at 1 in a's body");
      // R's pointers(a) returned nothing: a complete miss.
      const rp = sharedPartsPointers(shared, d.step, 1, R);
      assert.deepEqual([rp.demand, rp.rows], [swap(7), 0]);
      assert.ok(sharedDiscoveryMisses(shared, d.step, "pointers").includes(swap(7)));
      // R's citation led to h: h's whole-Ref hit at g, from L.
      const hRow = m.citations.findIndex((c) => c.hit.ref === "h");
      assert.deepEqual(sharedDiscoveryContributors(shared, d.step, hRow), [{ demand: swap(16), row: 0 }]);
      // Both entries to their observation, receipt and author proofs.
      for (const [entry, q, resp] of [[dm.entry, qIn(W, R9, "uses", { t: "a", at: 1n }), incomingResp(W, R9, "uses", { t: "a", at: 1n })],
        [pd.entry, qPtr(W, L9, "a"), pointersResp(W, L9, "a")]] as const) {
        const p = linkPosition(r.p.r.links!, entry);
        const { o, z } = stipulated(q, resp);
        for (const kind of ["observation", "receipt"] as const) {
          const auth = replayRecordProof(r.p.r.record!, p, 0, kind, 0);
          const proof = evaluationAuthentication(replayRecordEvaluation(r.p.r.record!), auth);
          const body = kind === "observation" ? o : z;
          assert.equal(hex(proof.ref), sha(hex(body)), kind);
          assert.equal(hex(proof.proof), hex(author(body)), kind);
        }
        assert.deepEqual(sharedUses(shared, entry), [{ step: d.step, kind: "discovery", demand: entry === dm.entry ? swap(13) : swap(6) }]);
      }
      // After transport, the same hops by uses.
      const calc = calculated(r.items.basis, GRAPH);
      const c = calculationDiscovery(calc, 0);
      assert.deepEqual([c.mode, c.demands, c.visits, c.targets, c.rows, c.contributions], ["whole-and-parts", 26, 4, 9, 3, 3]);
      assert.deepEqual(calculationDiscoveryContributors(calc, 0, 0), [{ use: swap(13), row: 0 }]);
      const cu = calculationPartsUse(calc, swap(13));
      assert.deepEqual([cu.index, cu.visit, cu.target, cu.position, cu.role, cu.member], ["incoming", 1, 2, 1n, 0, R]);
      assert.deepEqual(calculationPartsIncoming(calc, 0, 1, 2, 0, R), cu);
      assert.deepEqual(calculationPartsTarget(calc, 0, 1, 2).contributors, [{ use: swap(6), row: 0 }]);
      assert.deepEqual(calculationPartsPointers(calc, 0, 1, L).rows, 2);
      assert.equal(cu.entry, linkPosition(r.p.r.links!, dm.entry), "the same canonical table position on both paths");
    });
  }

  test("after transport: every use, entry and response of the calculation, the misses and all 52 proofs", () => {
    const r = report();
    const m = insideModel(["f"], ["uses"]);
    const calc = calculated(r.items.basis, GRAPH);
    const item = basisItem(r.items.basis);
    assert.equal(calculationUses(calc), 26);
    for (let u = 0; u < 26; u += 1) {
      const x = calculationPartsUse(calc, u);
      const dm = m.demands[u]!;
      assert.deepEqual([x.index, x.visit, x.target, x.role, x.member, x.entry, x.rows],
        [dm.index, dm.visit, dm.targetIndex, dm.roleIndex, dm.slot, m.entryOf[u], dm.rows.length], `use ${u}`);
      const q = basisRequest(item, x.entry);
      assert.deepEqual([q.name, q.index], [dm.comp, dm.index]);
      assert.ok(q.response.form === "rows");
      const resp = dm.index === "pointers" ? pointersResp(W, HOLD[dm.comp], dm.at) : incomingResp(W, HOLD[dm.comp], dm.role!, dm.target!);
      assert.equal(hex(q.response.commitment), sha(resp));
    }
    assert.deepEqual(calculationDiscoveryMisses(calc, 0), m.misses);
    assert.equal(evaluationAuthentications(replayRecordEvaluation(r.p.r.record!)), 52);
  });

  test("callbacks: two batches per visit, every question, pin and answer in discovery §9's order, once each; both slot orders", () => {
    for (const binding of ["LR", "RL"] as const) {
      const p = insideRun({ binding });
      assert.ok(p.r.outcome.ok);
      const log = p.log as { route: string; kind: string; arg: string }[];
      const m = insideModel(["f"], ["uses"], binding);
      const asked = m.demands.map((d) => ({
        route: d.comp, q: d.index === "pointers" ? qPtr(W, HOLD[d.comp], d.at) : qIn(W, HOLD[d.comp], d.role!, d.target!),
      }));
      const pins = log.filter((x) => x.kind === "pins").map((x) => ({ route: x.route, q: x.arg }));
      const answers = log.filter((x) => x.kind === "answer").map((x) => ({ route: x.route, q: x.arg }));
      assert.deepEqual(pins, asked);
      assert.deepEqual(answers, asked);
      // Each batch: pins, then answers, then evidence lookups; pointers before incoming at every visit.
      let at = 0;
      for (let v = 0; v < m.visits.length; v += 1) {
        for (const index of ["pointers", "incoming"] as const) {
          const batch = m.demands.filter((d) => d.visit === v && d.index === index).length;
          assert.deepEqual(log.slice(at, at + batch).map((x) => x.kind), new Array(batch).fill("pins"), `${binding} visit ${v} ${index} pins`);
          assert.deepEqual(log.slice(at + batch, at + 2 * batch).map((x) => x.kind), new Array(batch).fill("answer"), `${binding} visit ${v} ${index} answers`);
          at += 2 * batch;
          while (at < log.length && log[at]!.kind === "lookup") at += 1;
        }
      }
      assert.equal(at, log.length, "nothing after the last visit");
      const resp = m.demands.map((d) => (d.index === "pointers" ? pointersResp(W, HOLD[d.comp], d.at) : incomingResp(W, HOLD[d.comp], d.role!, d.target!)));
      const qs = asked.map((x) => x.q);
      const pinRefs = qs.map((q, k) => stipulated(q, resp[k]!).pin);
      const key = binding === "LR" ? "" : "reversed";
      const name = (s: string) => (key === "" ? s : key + s[0]!.toUpperCase() + s.slice(1)) as keyof typeof SCHEDULE;
      assert.deepEqual(sized(qs.join("")), SCHEDULE[name("questions")]);
      assert.deepEqual(sized(pinRefs.join("")), SCHEDULE[name("pins")]);
      assert.deepEqual(sized(resp.join("")), SCHEDULE[name("responses")]);
      assert.equal(sharedUseCount(runShared(p.r.outcome.run)), 26);
      if (binding === "LR") {
        assert.deepEqual(sized(qs[6]!), SCHEDULE.q6);
        assert.deepEqual(sized(resp[6]!), SCHEDULE.response6);
        assert.deepEqual(sized(qs[13]!), SCHEDULE.q13);
        assert.deepEqual(sized(resp[13]!), SCHEDULE.response13);
      }
      // The standalone typed Sets of discovery §9.
      const standalone = (v: Parameters<typeof pairHex>[0]) => clean("85" + tx("rhizomatic.value") + "02" + tx("preview.1") + pairHex(v).slice(2));
      const d = runDiscovery(p.r.outcome.run, 0, 0);
      assert.ok(d.executed);
      assert.deepEqual(sized(standalone(d.reached)), SCHEDULE.reached);
      assert.deepEqual(sized(standalone(d.value)), SCHEDULE.result);
    }
  });

  test("the whole discovery of Echoes with these inputs finds just a; an exact incoming read at Occurrence(a,9) in R finds j", () => {
    const p = retain({ ...insideRunInputs({ program: echoes() }) });
    assert.ok(p.r.outcome.ok, refusal(p.r.outcome));
    const d = runDiscovery(p.r.outcome.run, 0, 0);
    assert.ok(d.executed);
    assert.equal(d.mode, "whole");
    assert.deepEqual(Array.from({ length: arrayItems(payloadOf(pairHex(d.value))).length }, (_, u) => pointerAt(d.value, u)[0]), ["a"]);
    assert.equal(incomingResp(W, R9, "uses", { t: "a", at: 9n }).includes(clean(pointerHex(W, { ref: "j", position: 0, context: null, role: "uses", target: clean(tg.occ(REF.a!, 9)) }))), true);
  });
});

// ---------------------------------------------------------------------------------------------
// Copy and the absent seed body (discovery §9, "When a position disappears")

describe("§50: Copy and the absent seed body", () => {
  const COPY = { hold: { L: { ...L9, rev: "02" }, R: { ...R9, rev: "02", holds: ["a", "g", "j"] } } } as const;
  const ABSENT = { hold: { L: { ...L9, rev: "03", holds: ["a", "h"] }, R: { ...R9, rev: "03" } } } as const;

  test("Copy: both stores expose both positions at a; the targets stay; the same outputs; items by hand", () => {
    const r = report(COPY);
    const m = insideModel(["f"], ["uses"], "LR", COPY);
    const x = r.items;
    assert.deepEqual([sized(x.evaluation), sized(x.basis), sized(x.replay)], [VARIANTS.copy.evaluation, VARIANTS.copy.basis, VARIANTS.copy.replay]);
    assert.deepEqual(sized(streamHex(m.positions)), VARIANTS.copy.positions);
    assert.deepEqual([x.answer, x.candidates, x.invocation], [report().items.answer, report().items.candidates, report().items.invocation]);
    assert.equal(x.evaluation, evaluationHex(x.invocation, m, [["L", "02"], ["R", "02"]]));
    assert.equal(x.basis, basisHexOf(m));
    // Position 1 of a has (6,0) and (7,0); position 0 has (6,1) and (7,1). The citation by a has (2,0) and (3,0).
    assert.deepEqual(m.exposed[1]!.map((e) => [Number(e.position), e.copies]), [[0, [[6, 1], [7, 1]]], [1, [[6, 0], [7, 0]]]]);
    assert.equal(m.demands.length, 26, "the number of targets stays fixed");
    assert.deepEqual(m.citations.find((c) => c.hit.ref === "a")!.copies, [[2, 0], [3, 0]]);
    assert.equal(m.citations.reduce((n, c) => n + c.copies.length, 0), 4, "four contributions");
    assert.equal(streamHex(runPartsPositions(r.run, r.p.r.links!, x.basis)), streamHex(m.positions));
    assert.equal(streamHex(calculationPartsPositions(calculated(x.basis, GRAPH), 0, 1, x.basis)), streamHex(m.positions));
    // Ask at each position just once per component.
    const log = r.p.log as { kind: string; arg: string }[];
    for (const c of ["L", "R"] as const) {
      const q = qIn(W, COPY.hold[c], "uses", { t: "a", at: 1n });
      assert.equal(log.filter((e) => e.kind === "answer" && e.arg === q).length, 1);
    }
  });

  test("absent seed body: Ref(f) is still asked, Occurrence(f,0) is not; contributions (11,0), (14,0), (2,0)", () => {
    const r = report(ABSENT);
    const m = insideModel(["f"], ["uses"], "LR", ABSENT);
    const x = r.items;
    assert.deepEqual([sized(x.evaluation), sized(x.basis), sized(x.replay)], [VARIANTS.absent.evaluation, VARIANTS.absent.basis, VARIANTS.absent.replay]);
    assert.deepEqual(sized(streamHex(m.positions)), VARIANTS.absent.positions);
    assert.deepEqual([x.answer, x.candidates], [report().items.answer, report().items.candidates]);
    assert.equal(x.evaluation, evaluationHex(x.invocation, m, [["L", "03"], ["R", "03"]]));
    assert.equal(x.basis, basisHexOf(m));
    assert.deepEqual(m.citations.map((c) => c.copies), [[[11, 0]], [[14, 0]], [[2, 0]]]);
    const log = r.p.log as { kind: string; arg: string }[];
    assert.ok(log.some((e) => e.arg === qIn(W, ABSENT.hold.L, "uses", { t: "f", at: null })));
    assert.ok(!log.some((e) => e.arg === qIn(W, ABSENT.hold.L, "uses", { t: "f", at: 0n })), "no f position inferred");
    assert.equal(streamHex(runPartsPositions(r.run, r.p.r.links!, x.basis)), streamHex(m.positions));
    assert.equal(streamHex(calculationPartsPositions(calculated(x.basis, GRAPH), 0, 1, x.basis)), streamHex(m.positions));
  });

  test("discovery §9's variant table: demands, questions, responses and pins of Copy, the absent seed body and the second role", () => {
    const TABLE9 = {
      copy: [26, "d77896138904646fd86871a8c8183430bc8ece4857d9c75aa0bb0998abd5861a", "a846d45ff3c8f692a94643b33e6ad4a051d0a932056354e4cce4b4c576de9bc2",
        832, "263545a0343d03682d5f0d22361321fa9bc6a26edd7048d448e322751772c2b4"],
      absent: [24, "b3a1c37486028e007330b11bd712d49490f452d4a417a558f5b2709785067e7d", "3d84a1989202698c59c3935a983f85ea5c94cdab1d95df5d0e122c8cc099e526",
        768, "ff036ad3c55323355e39be5c8551615ce7011aab39cfde7fac40dd4e91841f3f"],
      second: [44, "70680c9fe5ca9d35e39112c72b84c5a0b9702c857ff0d91c0ac52d82483dc636", "a3176323cf24c667d29f6b2c732fd7f469a22fb6130b06180904ba17fd11d1d6",
        1408, "b3ce188d4acb4c2dd4ea73ec94f4ea04b76068531c31f0d0f11c029e43e7c5fd"],
    } as const;
    const cases = [["copy", COPY, ["uses"]], ["absent", ABSENT, ["uses"]], ["second", {}, ["inference", "uses"]]] as const;
    for (const [name, o, roles] of cases) {
      const hold = { ...HOLD, ...(o as { hold?: Record<string, never> }).hold } as typeof HOLD;
      const m = insideModel(["f"], roles, "LR", o);
      const qs = m.demands.map((d) => (d.index === "pointers" ? qPtr(W, hold[d.comp], d.at) : qIn(W, hold[d.comp], d.role!, d.target!)));
      const rs = m.demands.map((d) => (d.index === "pointers" ? pointersResp(W, hold[d.comp], d.at) : incomingResp(W, hold[d.comp], d.role!, d.target!)));
      const pins = qs.map((q, k) => stipulated(q, rs[k]!).pin).join("");
      assert.deepEqual([m.demands.length, sha(qs.join("")), sha(rs.join("")), unhex(pins).length, sha(pins)], TABLE9[name], name);
      // The run asks exactly these questions in this order.
      const p = insideRun({ ...o, roles });
      assert.ok(p.r.outcome.ok, refusal(p.r.outcome));
      assert.deepEqual((p.log as { kind: string; arg: string }[]).filter((c) => c.kind === "answer").map((c) => c.arg), qs, name);
    }
    // The second role: both roles at all nine targets; a's inference position exposed once; contributions (23,0), (28,0), (4,0).
    const second = insideModel(["f"], ["inference", "uses"]);
    assert.deepEqual(second.citations.map((c) => c.copies), [[[23, 0]], [[28, 0]], [[4, 0]]]);
    assert.equal(second.exposed.flat().length, 5);
  });

  // Both holdings keep the outputs. Repetition on the original evidence rebuilds the
  // same Evaluation. The next comparison stops at the different Basis length.
  test("each holding verifies on its own premises; substituted under the original Evaluation it calculates and fails verification", () => {
    const X = report().items;
    for (const o of [COPY, ABSENT]) {
      const x = report(o).items;
      assert.equal(verifyInside(claimOfItems(x), o).r.ok, true, "its own premises, independently");
      const calc = calculated(x.basis, GRAPH);
      assert.equal(pairHex(calculationDiscovery(calc, 0).value), pairHex(calculationDiscovery(calculated(X.basis, GRAPH), 0).value));
      const claim = { evaluation: X.evaluation, basis: x.basis, invocation: X.invocation, replay: handReplay(X.evaluation, x.basis) };
      assert.equal(sha(claim.replay) === sha(X.replay), false, "a recomputed Replay at a new address");
      checkBasisDifference(X, x.basis);
    }
  });
});

// ---------------------------------------------------------------------------------------------
// Change one premise (§50)

describe("§50: change one premise", () => {
  const m = insideModel(["f"], ["uses"]);
  const X = report().items;
  const without = (drop: (e: TableEntry, i: number) => boolean) => basisFrom(m.table.filter((e, i) => !drop(e, i)), citingPayload(m), citationsPayload(m));

  test("entry 23 (R's pointers(a) miss) removed: calculation stops at use 7, eight lookups, one miss; no incoming question at a", () => {
    assert.deepEqual([m.table[23]!.comp, m.table[23]!.index, m.table[23]!.key], ["R", "pointers", clean(refKey(REF.a!))]);
    assert.equal(m.entryOf[7], 23);
    const basis = without((_, i) => i === 23);
    const meter = new CalculationWork();
    assert.equal(stage(basis, GRAPH, meter), "fail");
    // Lookups: f's two pointers and four incoming, then a's pointers in L (use 6) and R (absent at use 7).
    // Seven present uses, three of them pointers (f in L and R, a in L); the eighth lookup is the miss.
    assert.deepEqual([meter.lookups, meter.misses, meter.discoveryUses, meter.discoveryPointers, meter.negatives], [8, 1, 7, 3, 1]);
    assert.equal(meter.discoveryPositions, 1, "only f's position: a's positions are never checked");
    checkBasisDifference(X, basis);
  });

  test("entry 19 removed instead: the first absent use is 13", () => {
    assert.equal(m.entryOf[13], 19);
    const meter = new CalculationWork();
    const basis = without((_, i) => i === 19);
    assert.equal(stage(basis, GRAPH, meter), "fail");
    checkBasisDifference(X, basis);
    assert.deepEqual([meter.lookups, meter.misses, meter.discoveryUses], [14, 1, 13]);
  });

  test("withholding either response at the recipient defeats verification; denying that delivery on a fresh run is incomplete at instructions[0]", () => {
    const vs: Vary[] = [
      (s) => withhold(s.R!, qPtr(W, R9, "a"), pointersResp(W, R9, "a")),
      (s) => withhold(s.R!, qIn(W, R9, "uses", { t: "a", at: 1n }), incomingResp(W, R9, "uses", { t: "a", at: 1n }), [BODY.g!]),
    ];
    for (const vary of vs) {
      const v = verifyInside(claimOfItems(X), { vary });
      assert.equal(v.r.ok, false);
      assert.deepEqual([v.meter.executions, v.meter.assemblies, v.meter.comparisons], [1, 0, 0]);
      const p = insideRun({ vary });
      assert.equal(refusal(p.r.outcome), 'incomplete [["instructions",0]]');
      assert.equal(p.r.basis, null);
    }
  });

  // L's pointers(a) keeps just position 0: one row, (uses, Ref(f), "c") at 0.
  const partial = clean(response(REF_KEY_T, POINTER_T, [row(refKey(REF.a!), pointer("c", 0, REF.a!, "uses", tg.ref(REF.f!)))]));
  const edited = (table: readonly TableEntry[]) => table.map((e) => (e.comp === "L" && e.index === "pointers" && e.key === clean(refKey(REF.a!)) ? { ...e, resp: partial } : e));

  test("L's pointers(a) with just position 0: the old results and requests fail; the twelve-entry Basis calculates and fails verification", () => {
    assert.equal(stage(basisFrom(edited(m.table), citingPayload(m), citationsPayload(m)), GRAPH), "fail", "the old requests and results");
    // Remove the questions at Occurrence(a,1) and every request at g and h: a and its citation at 0 remain.
    const keep = edited(m.table).filter((e) => {
      const k = e.key;
      if (k === clean(inKey(W, "uses", { t: "a", at: 1n }))) return false;
      for (const t of ["g", "h"] as const) {
        if (k === clean(refKey(REF[t]!)) || k === clean(inKey(W, "uses", { t, at: null })) || k === clean(inKey(W, "uses", { t, at: 0n }))) return false;
      }
      return true;
    });
    assert.equal(keep.length, 12);
    const aOnly = m.citations.filter((c) => c.hit.ref === "a");
    const basis = basisFrom(keep, ar(ar(bs(REF.a!))), ar(...aOnly.map((c) => pointerHex(W, c.hit))));
    const meter = new CalculationWork();
    assert.equal(stage(basis, GRAPH, meter), "pass");
    assert.deepEqual([meter.lookups, meter.discoveryUses, meter.discoveryPositions], [12, 12, 2]);
    checkBasisDifference(X, basis);
  });

  test("a fresh run with a matching commitment to the partial pointers response: the implied-row check refuses incomplete", () => {
    const vary: Vary = (s) => offer(s.L!, qPtr(W, L9, "a"), stipulated(qPtr(W, L9, "a"), partial, "02"), partial, [BODY.a!]);
    const p = insideRun({ vary });
    assert.equal(refusal(p.r.outcome), 'incomplete [["instructions",0]]');
    // Only position 0 generated a question at a: Occurrence(a,1) was never asked.
    const log = p.log as { arg: string }[];
    assert.ok(log.some((e) => e.arg === qIn(W, L9, "uses", { t: "a", at: 0n })));
    assert.ok(!log.some((e) => e.arg === qIn(W, L9, "uses", { t: "a", at: 1n })));
  });

  test("an edited result: h's citation removed from the candidates alone; calculation and verification fail", () => {
    const rows = arrayItems(citationsPayload(m));
    assert.equal(rows.length, 3);
    const basis = basisFrom(m.table, citingPayload(m), ar(...rows.filter((_, i) => i !== 1)));
    assert.equal(stage(basis, GRAPH), "fail");
    checkBasisDifference(X, basis);
  });

  test("citations alone with either operand empty: both operands stay demanded; nothing is asked", () => {
    for (const o of [{ seeds: [] as Letter[] }, { roles: [] as string[] }]) {
      const p = insideRun({ ...o, answers: ["citations"], candidates: [] });
      assert.ok(p.r.outcome.ok, refusal(p.r.outcome));
      assert.equal(arrayItems(arrayItems(itemsOf(p).basis)[6]!).length, 2, JSON.stringify(o));
      assert.deepEqual(p.log, [], "nothing asked");
    }
  });

  test("the exposed inference moved to 9007199254740993 with every matching key and target: it calculates with the same citing; rounding defeats it", () => {
    const big = 9007199254740993n;
    assert.equal(big, 2n ** 53n + 1n);
    const occ1 = clean(tg.occ(REF.a!, 1));
    const occB = clean(tg.occ(REF.a!, big));
    // Each claimed entry: L's pointers(a) with the inference at `at`; both incoming keys at Occurrence(a, big);
    // g's pointer target in every response; the citations.
    const build = (at: bigint) => m.table.map((e): Omit<TableEntry, "q"> => {
      if (e.comp === "L" && e.index === "pointers" && e.key === clean(refKey(REF.a!))) {
        return { ...e, resp: clean(response(REF_KEY_T, POINTER_T, [
          row(refKey(REF.a!), pointer(null, at, REF.a!, "inference", tg.text("narrow"))),
          row(refKey(REF.a!), pointer("c", 0, REF.a!, "uses", tg.ref(REF.f!))),
        ])) };
      }
      if (e.index === "incoming" && e.key === clean(inKey(W, "uses", { t: "a", at: 1n }))) {
        const key = clean(ar(tx("uses"), occB));
        return { ...e, key, resp: e.resp.split(clean(ar(tx("uses"), occ1))).join(key).split(occ1).join(occB) };
      }
      return { ...e, resp: e.resp.split(occ1).join(occB) };
    });
    const citations = citationsPayload(m).split(occ1).join(occB);
    const basis = basisFrom(build(big), citingPayload(m), citations);
    assert.notEqual(basis, X.basis);
    const meter = new CalculationWork();
    assert.equal(stage(basis, GRAPH, meter), "pass");
    const calc = calculated(basis, GRAPH);
    const project = calculationInstruction(calc, 0, 1);
    assert.ok(project.executed && "value" in project);
    assert.equal(pairHex(project.value), pairHex(runResults(report().run)[0]!.value), "the same citing Refs");
    assert.equal(calculationPartsTarget(calc, 0, 1, 2).position, big, "exact, above binary64's exact range");
    checkBasisDifference(X, basis);
    // Rounding the new position down by one only in the exposing row: the generated key is absent.
    assert.equal(stage(basisFrom(build(big - 1n), citingPayload(m), citations), GRAPH), "fail");
  });
});

// A different length ends the Basis comparison before its first octet. With equal
// lengths the comparator counts through the first unequal octet, inclusive.
function checkBasisDifference(x: Parameters<typeof claimOfItems>[0], basis: string) {
  const v = verifyInside({ ...claimOfItems(x), basis, replay: handReplay(x.evaluation, basis) });
  assert.equal(v.r.ok, false);
  const a = unhex(x.basis);
  const b = unhex(basis);
  const compared = a.length === b.length ? a.findIndex((byte, i) => byte !== b[i]) + 1 : 0;
  assert.notDeepEqual(a, b);
  assert.deepEqual([v.meter.executions, v.meter.assemblies, v.meter.comparisons, v.meter.comparedOctets],
    [1, 3, 2, 13404 + compared]);
  assert.deepEqual([v.meter.bases.equalities, v.meter.bases.equalityOctets], [1, compared]);
}
