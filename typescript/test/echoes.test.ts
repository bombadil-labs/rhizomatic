// Slice 3.62 (docs/alg2/3-62-echoes.md), evidence 1: Echoes of vectors/alg2/replay.md §48 on the two
// stores of §22 (discovery §8, "Two roles and two paths"), rebuilt byte for byte; the four levels, the
// example and all seven columns over the 60 runs; the Positions of every run from the hand model, from
// execution and from the transported Basis; at c both paths back to f and at a every position, both
// store copies and their exact body positions, each entry followed to its observation, receipt and
// author proofs; the four completed misses at d; the reversed binding; and every callback against
// discovery §8's schedule. Every expected figure is derived before the witness runs: the program by
// the hand encoders of ./echoes-fixture.ts, every visit, demand, row, citation, copy and table position
// by its hand model, the six items by hand, and the columns from §48's published digests.
//
// Who cited this finding, and where did the search end? The search reached d and asked there: four
// completed misses, each a signed empty answer, are the evidence that it ended.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { basisRequest } from "../src/basis.ts";
import { calculationDiscovery, calculationDiscoveryMisses, calculationDiscoveryUse, calculationUseKind, calculationUses } from "../src/calculation.ts";
import { runDiscovery, runResults, runShared, runStepKind, type ProgramRun } from "../src/program.ts";
import { linkPosition } from "../src/produce.ts";
import { rowEvidence } from "../src/response.ts";
import { evaluationAuthentication, evaluationAuthentications } from "../src/replay.ts";
import { replayRecordEntry, replayRecordEvaluation, replayRecordProof } from "../src/retain.ts";
import {
  sharedDiscoveryAt, sharedDiscoveryContributors, sharedDiscoveryDemand, sharedDiscoveryMisses, sharedEntryFields, sharedUseCount,
  sharedUses,
} from "../src/shared.ts";
import { calculated } from "./calculation-fixture.ts";
import { graphOf, refusal } from "./restrictions-helpers.ts";
import { arrayItems } from "./retain-fixture.ts";
import { author } from "./hand.ts";
import { basisItem, claimOf } from "./question-fixture.ts";
import { claimOfItems, itemsOf, type Items6 } from "./accord-fixture.ts";
import { BODY, qIn, stipulated } from "./rows-fixture.ts";
import {
  answerHex, ar, basisHexOf, bindingOf, candidatesHex, clean, columnTotals, ECHOES, ECHOES_FILE, ECHOES_PIN, echoModel, echoRun, evaluationHex,
  hex, HOLD, invocationHex, REF, handReplay, responseHex, sha, sized, streamHex, tx, unhex, verifyEcho,
  type Binding, type EchoRun, type Letter,
} from "./echoes-fixture.ts";
import { calculationPositions, pairHex, payloadOf, refRows, runPositions } from "./echoes-paths.ts";

const EXAMPLE = {
  answer: [202, "5f9039152dd70b4e822aa5f7ef962adba257fc9c40ffa7b2a65e7cbd083c1958"],
  candidates: [839, "39207962cafecdc2af870e58f433a98b0591c17b418db9a83577074ab17c0d6f"],
  invocation: [188, "8cf6a60af0746cb068035b90b528fa7747c21359c2fa889a351d9c3bb96f6774"],
  evaluation: [10447, "3e7ef8026e33a8b203450bdf6d5f7f71090665d971a58f6f1f21f038c86f4615"],
  basis: [6190, "2a8dc9cbbd7aef3caa4040f85234dbd82cb477a3ca10811951da629d12699892"],
  replay: [98, "c237263aedb3b5b5bafac081b1d213fb2364446e86424b8da63ce876ccecef01"],
} as const;
const POSITIONS = [62, "c2a71b5160cb43acf55d3a38db4fcbe0159fbd78635112c0a1593215353065d5"] as const;
const STREAM = "05 00 03 01 04 02" +
  "14 07 05 0f 00 0a 08 12 03 0d 06 10 01 0b 09 13 04 0e 07 11 02 0c" +
  "00 01 01 00 01 01 0f 00 02 02 02 00 03 00 03 01 06 00 02 02 02 01 03 01 03 01 0a 00 02 02 00 00 01 01";
const LEVELS = {
  answer: [188, "6e501af915d3af75136dc29509ee04aa7fd7914ca262a61310b5acaae175c904", "81fa3dfd721966892791456a07f39f64f326b4fd9b7ccf61f78a9cd35fc250dd"],
  candidates: [192, "a6ba05d6dd455594071af44363092be3e27179336ece89782434e61b70e1f738", "8de6fb73488c8b914107fb179aae171b8a2f7b7efa88147a2dd3368660b07ad2"],
  basis: [187, "72e7085acfcb13d5a5790ec17d2114e0c97724c5dce15c51aecad80f5339ab81", "961df76c5a08c3aae6ea2dc8138d7b524d6795e1231f15582d73e71fd46867cf"],
  replay: [188, "8cf6a60af0746cb068035b90b528fa7747c21359c2fa889a351d9c3bb96f6774", "c237263aedb3b5b5bafac081b1d213fb2364446e86424b8da63ce876ccecef01"],
} as const;
type Level = keyof typeof LEVELS;
const COLUMNS = {
  answer: [7, 5470, "badc3f4bd587c3ebb1c347ab333923ece4460a49305cf02b4e62a13fa14d2ab4"],
  candidates: [8, 15554, "3fbdd1fac705f7aba248b7f6879809701e1b1076adca4bd1d7340ae9b3faa557"],
  invocation: [60, 10540, "cfc087acb7e169804e87fdc8a5a20ea3cd3b0e0d2c47b8a4a628556a59a54760"],
  evaluation: [60, 113730, "7812f26f670eea11d1ce6673326d64053dd4f24063886ce2eb871cd4f060956d"],
  basis: [60, 76050, "aa65b26fffaa44c7efc954d5fc5d904c0d8614174f431a09e8154b89918b89aa"],
  replay: [60, 5880, "3cb4acf1b215171aa0f524189e5e21069116e1044de0de65b6712775e71f00a3"],
  positions: [24, 815, "7a8859370e9f07f8337ca26e6539eec36e3067e4ebfdf19d2db7d304788f48a0"],
} as const;
/** Discovery §8: the questions, pins and standalone responses in the original twenty-demand order. */
const SCHEDULE = {
  questions: [2220, "ea2141d44dfd02de0d5ca93c5a1727f1022132e8f5d39f016e114fb54b14cde2"],
  pins: [640, "40d10d352b6ecf83da77b320838e411cfc2840557c88dad594a572df4c3a5f18"],
  responses: [3526, "0913b521e5b1e86748a789a13268d39e7befb04a338749ff68ad658bec6ebf39"],
  reached: [216, "4b2319215952b13d58a86e537f31d2b8524ce12683095982097f918da40edbe7"],
  result: [646, "ac8028136c9ffff195273c8b0be7bd3257a1f374507e914471acc9027b7659e3"],
  usesAlone: [400, "0def57899e161a26aef1bcb9e1960f57f380e4737bf31a489ff91407e606ef78"],
} as const;
/** Discovery §8's result table: (ref, position) and contributions (demand, local row). */
const RESULT: readonly (readonly [Letter, number, readonly (readonly [number, number])[]])[] = [
  ["b", 0, [[1, 0]]], ["d", 0, [[15, 0]]], ["a", 0, [[2, 0], [3, 0]]], ["c", 0, [[6, 0]]],
  ["a", 1, [[2, 1], [3, 1]]], ["c", 1, [[10, 0]]], ["a", 2, [[0, 0], [1, 1]]],
];
const BINDINGS: readonly Binding[] = ["LR", "RL", "L"];
const SEED_SETS: readonly (readonly Letter[])[] = [[], ["f"], ["c"], ["f", "a"]];
const ROLE_SETS: readonly (readonly string[])[] = [[], [""], ["uses"], ["quotes"], ["quotes", "uses"]];
const RUNS: readonly EchoRun[] = BINDINGS.flatMap((binding) => SEED_SETS.flatMap((seeds) => ROLE_SETS.map((roles) => ({ binding, seeds, roles }))));

const GRAPH = graphOf(ECHOES, []);
const cache = new Map<string, { items: Items6; run: ProgramRun; p: ReturnType<typeof echoRun> }>();
function report(o: EchoRun = {}) {
  const k = JSON.stringify({ ...o, vary: o.vary === undefined ? undefined : String(o.vary), decide: undefined });
  if (!cache.has(k)) {
    const p = echoRun(o);
    assert.ok(p.r.outcome.ok, refusal(p.r.outcome));
    cache.set(k, { items: itemsOf(p), run: p.r.outcome.run, p });
  }
  return cache.get(k)!;
}
const nameOf = (h: string): Letter => (["f", "a", "b", "c", "d"] as const).find((l) => REF[l] === h)!;
/** The Pointer row at result position u as [ref letter, position, context, target letter]. */
const pointerAt = (v: ReturnType<typeof runResults>[number]["value"], u: number) => {
  const row = arrayItems(arrayItems(payloadOf(pairHex(v)))[u]!);
  return [nameOf(row[2]!.slice(4)), row[1]!, row[0]!, nameOf(arrayItems(row[4]!)[1]!.slice(4))] as const;
};

describe("§48: Echoes and the hand model", () => {
  test("309 octets at the published pin, byte for byte the vector file", () => {
    assert.deepEqual([unhex(ECHOES).length, sha(ECHOES)], ECHOES_PIN);
    assert.equal(ECHOES, ECHOES_FILE);
    // The five sections after the profile, as §48 prints them.
    const items = arrayItems(ECHOES);
    assert.equal(items[6], clean(ar(ar(tx("found"), ar(tx("discover"), tx("u"), ar(tx("seeds")), ar(tx("roles")), tx("whole"))), arrayItems(items[6]!)[1]!)));
  });

  test("the model: discovery §8's visits, result table, thirteen misses, reached order and §48's Positions stream", () => {
    const m = echoModel(["f"], ["quotes", "uses"]);
    assert.deepEqual(m.visits, ["f", "a", "b", "c", "d"]);
    assert.deepEqual(m.reached, ["f", "b", "d", "a", "c"], "value order");
    assert.deepEqual(m.citations.map((c) => [c.hit.ref, c.hit.position, c.copies]), RESULT);
    assert.equal(m.demands.length, 20);
    assert.equal(m.misses.length, 13);
    assert.deepEqual(m.misses.filter((d) => m.demands[d]!.at === "d"), [16, 17, 18, 19], "all four at d");
    assert.deepEqual(m.citing, ["b", "d", "a", "c"]);
    assert.equal(m.citations[6]!.hit.context, "c", "a's position 2 keeps context Some(\"c\")");
    assert.equal(streamHex(m.positions), clean(STREAM));
    assert.deepEqual([unhex(clean(STREAM)).length, sha(clean(STREAM))], POSITIONS);
    assert.deepEqual(echoModel(["f"], ["quotes", "uses"], "RL").visits, ["f", "b", "a", "c", "d"]);
    assert.deepEqual(echoModel(["f"], ["uses"]).visits, ["f", "a", "c", "d"]);
    assert.deepEqual(echoModel(["f"], ["quotes", "uses"], "L").visits, ["f", "a", "c"]);
    assert.ok(!echoModel(["f"], ["quotes", "uses"], "L").demands.some((d) => d.at === "d"), "no demand about d in L alone");
    assert.deepEqual(echoModel(["f"], ["uses"], "L").citing, ["a", "c"]);
    assert.ok(!echoModel(["f"], ["uses"], "L").citations.some((c) => c.hit.ref === "a" && c.hit.position === 2));
    // Totals over the 60 runs.
    const ms = RUNS.map((o) => echoModel(o.seeds!, o.roles!, o.binding));
    const sum = (f: (m: ReturnType<typeof echoModel>) => number) => ms.reduce((n, m) => n + f(m), 0);
    assert.deepEqual([sum((m) => m.reached.length), sum((m) => m.demands.length), sum((m) => m.citations.reduce((n, c) => n + c.copies.length, 0)),
      sum((m) => m.citations.length)], [101, 210, 96, 72]);
    assert.equal(new Set(ms.flatMap((m) => m.demands.map((d) => `${d.comp}|${d.role}|${d.at}`))).size, 26);
  });
});

describe("§48: the example, the level table and the 60 runs", () => {
  test("f with both roles in L,R: six items at the published sizes, each by hand; Positions on both paths", () => {
    const r = report();
    const m = echoModel(["f"], ["quotes", "uses"]);
    for (const k of Object.keys(EXAMPLE) as (keyof Items6)[]) assert.deepEqual(sized(r.items[k]), EXAMPLE[k], k);
    assert.equal(r.items.answer, answerHex(m));
    assert.equal(r.items.candidates, candidatesHex(m));
    assert.equal(r.items.invocation, invocationHex());
    assert.equal(r.items.evaluation, evaluationHex(r.items.invocation, m));
    assert.equal(r.items.basis, basisHexOf(m));
    assert.equal(r.items.replay, handReplay(r.items.evaluation, r.items.basis));
    const ev = arrayItems(r.items.evaluation);
    assert.deepEqual([arrayItems(ev[6]!).length, arrayItems(ev[7]!).length], [20, 40], "20 strict entries, 40 authentications");
    assert.equal(streamHex(runPositions(r.run, r.p.r.links!, r.items.basis)), clean(STREAM));
    assert.equal(streamHex(calculationPositions(calculated(r.items.basis, GRAPH))), clean(STREAM));
  });

  test("the level table: each claim verifies offline only under its own level", () => {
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
      for (const chosen of claims.keys()) assert.equal(verifyEcho(claim, { level: chosen }).r.ok, chosen === level, `${level} under ${chosen}`);
    }
    // The example under its own selection and question only: another seed or binding refuses.
    const own = claims.get("replay")!;
    assert.equal(verifyEcho(own, { seeds: ["c"] }).r.ok, false, "another question");
    assert.equal(verifyEcho(own, { binding: "RL" }).r.ok, false, "another binding");
    assert.equal(verifyEcho(own, { answers: ["citing"], candidates: [] }).r.ok, false, "another selection");
  });

  test("all 60 runs: the seven columns concatenated without framing; actual Answer and Candidates equal the projections", () => {
    const all = RUNS.map((o) => report(o).items);
    for (const k of ["answer", "candidates", "invocation", "evaluation", "basis", "replay"] as const) {
      assert.deepEqual(columnTotals(all.map((i) => i[k])), COLUMNS[k], k);
    }
    assert.deepEqual(columnTotals(RUNS.map((o) => streamHex(echoModel(o.seeds!, o.roles!, o.binding).positions))), COLUMNS.positions);
    for (const o of RUNS) {
      const m = echoModel(o.seeds!, o.roles!, o.binding);
      const r = report(o);
      assert.equal(r.items.answer, answerHex(m), JSON.stringify(o));
      assert.equal(r.items.candidates, candidatesHex(m), JSON.stringify(o));
    }
  });

  test("every run: items by hand, Positions on execution and after transport, offline verification with the stores closed", () => {
    for (const o of RUNS) {
      const m = echoModel(o.seeds!, o.roles!, o.binding);
      const r = report(o);
      const label = JSON.stringify(o);
      assert.equal(r.items.invocation, invocationHex(o), label);
      assert.equal(r.items.evaluation, evaluationHex(r.items.invocation, m), label);
      assert.equal(r.items.basis, basisHexOf(m, o), label);
      const want = streamHex(m.positions);
      assert.equal(streamHex(runPositions(r.run, r.p.r.links!, r.items.basis)), want, `run ${label}`);
      assert.equal(streamHex(calculationPositions(calculated(r.items.basis, GRAPH))), want, `calculation ${label}`);
      assert.equal(verifyEcho(claimOfItems(r.items), o).r.ok, true, label);
      // Zero roles: the seeds are reached and no question is asked; {""} asks and misses everywhere.
      const d = runDiscovery(r.run, 0, 0);
      assert.ok(d.executed);
      if (o.roles!.length === 0) assert.deepEqual([d.visits, d.demands, refRows(d.reached).length], [0, 0, m.seeds.length], label);
      if (o.roles!.length === 1 && o.roles![0] === "") assert.equal(sharedDiscoveryMisses(runShared(r.run), d.step).length, d.demands, label);
    }
  });
});

describe("§48: from a citation back to the signed answers, on execution and after transport", () => {
  test("at c both paths back to f; at a three positions, two store copies each, at their exact body positions", () => {
    for (const binding of ["LR", "RL"] as const) {
      const r = report({ binding });
      const m = echoModel(["f"], ["quotes", "uses"], binding);
      const S = bindingOf(binding);
      const d = runDiscovery(r.run, 0, 0);
      assert.ok(d.executed);
      const shared = runShared(r.run);
      assert.equal(runStepKind(r.run, d.step), "discover");
      const found = d.value;
      const rows = m.citations.length;
      const at = (u: number) => pointerAt(found, u);
      // c's two positions lead to a and b, and each of those back to f.
      const cs = Array.from({ length: rows }, (_, u) => u).filter((u) => at(u)[0] === "c");
      assert.deepEqual(cs.map((u) => at(u)[3]), ["a", "b"], binding);
      for (const u of cs) {
        const via = at(u)[3];
        const back = Array.from({ length: rows }, (_, w) => w).filter((w) => at(w)[0] === via);
        assert.ok(back.length > 0 && back.every((w) => at(w)[3] === "f"), `${binding}: ${via} cites f`);
      }
      // a's three positions: each from both stores, at that position of a's body.
      const as = Array.from({ length: rows }, (_, u) => u).filter((u) => at(u)[0] === "a");
      assert.equal(as.length, 3);
      for (const u of as) {
        const copies = sharedDiscoveryContributors(shared, d.step, u);
        assert.equal(copies.length, 2, `${binding}: two copies`);
        const position = Number(arrayItems(at(u)[1])[0]);
        const comps: string[] = [];
        for (const c of copies) {
          const dm = sharedDiscoveryDemand(shared, d.step, c.demand);
          const e = sharedEntryFields(shared, dm.entry);
          comps.push(e.name);
          assert.ok(e.demand.mode === "strict");
          const ev = rowEvidence(e.demand.response, c.row);
          assert.deepEqual([hex(ev.ref), hex(ev.body), ev.position], [REF.a, hex(BODY.a!), position], `${binding}: a's body`);
          assert.equal(m.visits[dm.visit], "f");
          // The entry's observation and receipt, each with its author proof, in the retained record.
          const p = linkPosition(r.p.r.links!, dm.entry);
          assert.equal(replayRecordEntry(r.p.r.record!, p).entry, dm.entry);
          const role = m.roles[dm.role]!;
          const q = qIn(HOLD[e.name as "L" | "R"], role, REF.f!);
          const { o, z } = stipulated(q, responseHex(HOLD[e.name as "L" | "R"], role, "f"));
          for (const kind of ["observation", "receipt"] as const) {
            const auth = replayRecordProof(r.p.r.record!, p, 0, kind, 0);
            const proof = evaluationAuthentication(replayRecordEvaluation(r.p.r.record!), auth);
            const body = kind === "observation" ? o : z;
            assert.equal(hex(proof.ref), sha(hex(body)), kind);
            assert.equal(hex(proof.proof), hex(author(body)), kind);
          }
        }
        assert.deepEqual([...comps].sort(), ["L", "R"]);
      }
      // All four completed misses at d, each a strict empty answer.
      const v = m.visits.indexOf("d");
      const misses = sharedDiscoveryMisses(shared, d.step).filter((k) => sharedDiscoveryDemand(shared, d.step, k).visit === v);
      assert.deepEqual(misses, [16, 17, 18, 19], binding);
      for (let role = 0; role < 2; role += 1) {
        for (let j = 0; j < 2; j += 1) {
          const dm = sharedDiscoveryAt(shared, d.step, v, role, j);
          assert.equal(dm.rows, 0);
          const e = sharedEntryFields(shared, dm.entry);
          assert.equal(e.name, S[j]);
          assert.ok(e.demand.mode === "strict");
          assert.deepEqual(sharedUses(shared, dm.entry), [{ step: d.step, kind: "discovery", demand: dm.demand }]);
        }
      }
    }
  });

  test("after transport: every use, entry and response of the calculation, the misses at d and all 40 proofs", () => {
    const r = report();
    const m = echoModel(["f"], ["quotes", "uses"]);
    const calc = calculated(r.items.basis, GRAPH);
    const item = basisItem(r.items.basis);
    assert.equal(calculationUses(calc), 20);
    const d = calculationDiscovery(calc, 0);
    assert.deepEqual([d.first, d.demands, d.visits, d.rows, d.contributions], [0, 20, 5, 7, 10]);
    for (let u = 0; u < 20; u += 1) {
      assert.equal(calculationUseKind(calc, u), "discovery");
      const x = calculationDiscoveryUse(calc, u);
      const dm = m.demands[u]!;
      assert.deepEqual([x.visit, x.role, x.member, x.entry, x.rows], [dm.visit, dm.roleIndex, dm.slot, m.entryOf[u], dm.rows.length], `use ${u}`);
      const q = basisRequest(item, x.entry);
      assert.equal(q.name, dm.comp);
      assert.ok(q.response.form === "rows");
      assert.equal(hex(q.response.commitment), sha(responseHex(HOLD[dm.comp], dm.role, dm.at)));
    }
    assert.deepEqual(calculationDiscoveryMisses(calc, 0), m.misses);
    assert.equal(evaluationAuthentications(replayRecordEvaluation(r.p.r.record!)), 40);
  });

  test("callbacks: every question, pin and answer in discovery §8's order, once each, then nothing", () => {
    const p = echoRun();
    assert.ok(p.r.outcome.ok);
    const log = p.log as { route: string; kind: string; arg: string }[];
    const m = echoModel(["f"], ["quotes", "uses"]);
    const asked = m.demands.map((d) => ({ route: d.comp, q: qIn(HOLD[d.comp], d.role, REF[d.at]!) }));
    // Per visit: pins for every new question, then answers, then the evidence lookups.
    const pins = log.filter((x) => x.kind === "pins").map((x) => ({ route: x.route, q: x.arg }));
    const answers = log.filter((x) => x.kind === "answer").map((x) => ({ route: x.route, q: x.arg }));
    assert.deepEqual(pins, asked);
    assert.deepEqual(answers, asked);
    let at = 0;
    for (let v = 0; v < m.visits.length; v += 1) {
      const batch = m.demands.filter((d) => d.visit === v).length;
      assert.deepEqual(log.slice(at, at + batch).map((x) => x.kind), new Array(batch).fill("pins"), `visit ${v} pins first`);
      assert.deepEqual(log.slice(at + batch, at + 2 * batch).map((x) => x.kind), new Array(batch).fill("answer"), `visit ${v} answers next`);
      at += 2 * batch;
      while (at < log.length && log[at]!.kind === "lookup") at += 1;
    }
    assert.equal(at, log.length, "nothing after the last visit");
    // The concatenations of discovery §8.
    const qs = asked.map((x) => x.q).join("");
    assert.deepEqual(sized(qs), SCHEDULE.questions);
    const pinRefs = m.demands.map((d) => stipulated(qIn(HOLD[d.comp], d.role, REF[d.at]!), responseHex(HOLD[d.comp], d.role, d.at)).pin).join("");
    assert.deepEqual(sized(pinRefs), SCHEDULE.pins);
    assert.deepEqual(sized(m.demands.map((d) => responseHex(HOLD[d.comp], d.role, d.at)).join("")), SCHEDULE.responses);
    assert.equal(sharedUseCount(runShared(p.r.outcome.run)), 20);
    // The standalone typed Sets of discovery §8.
    const r = report();
    const standalone = (v: Parameters<typeof pairHex>[0]) => clean("85" + tx("rhizomatic.value") + "02" + tx("preview.1") + pairHex(v).slice(2));
    const d = runDiscovery(r.run, 0, 0);
    assert.ok(d.executed);
    assert.deepEqual(sized(standalone(d.reached)), SCHEDULE.reached);
    assert.deepEqual(sized(standalone(d.value)), SCHEDULE.result);
    const usesAlone = runDiscovery(report({ roles: ["uses"] }).run, 0, 0);
    assert.ok(usesAlone.executed);
    assert.deepEqual(sized(standalone(usesAlone.value)), SCHEDULE.usesAlone);
  });

  test("R,L and L alone: the same bodies by other routes; c's evidence names b but L alone never reaches b", () => {
    const rl = report({ binding: "RL" });
    const lr = report();
    assert.deepEqual([rl.items.answer, rl.items.candidates], [lr.items.answer, lr.items.candidates], "the same citations");
    const l = report({ binding: "L" });
    const d = runDiscovery(l.run, 0, 0);
    assert.ok(d.executed);
    assert.deepEqual(refRows(d.reached).map(nameOf), ["f", "a", "c"]);
    // c's own body points at b (uses, Ref(b)) and is the evidence of c's citation of a, yet b is never asked.
    const shared = runShared(l.run);
    const cOfA = Array.from({ length: d.value === null ? 0 : arrayItems(payloadOf(pairHex(d.value))).length }, (_, u) => u)
      .filter((u) => pointerAt(d.value, u)[0] === "c");
    assert.deepEqual(cOfA.map((u) => pointerAt(d.value, u)[3]), ["a"]);
    const copy = sharedDiscoveryContributors(shared, d.step, cOfA[0]!)[0]!;
    const entry = sharedEntryFields(shared, sharedDiscoveryDemand(shared, d.step, copy.demand).entry);
    assert.ok(entry.demand.mode === "strict");
    assert.ok(hex(rowEvidence(entry.demand.response, copy.row).body).includes(REF.b!), "c's body names b");
    const log = l.p.log as { arg: string }[];
    for (const role of ["quotes", "uses"]) assert.ok(!log.some((x) => x.arg === qIn(HOLD.L, role, REF.b!)), "b is never asked");
    assert.ok(!log.some((x) => x.arg === qIn(HOLD.L, "uses", REF.d!)), "no demand about d");
    // Dropping quotes in L alone loses a's position 2 while citing stays a,c.
    const uses = report({ binding: "L", roles: ["uses"] });
    assert.deepEqual(runResults(uses.run).map((x) => refRows(x.value).map(nameOf)), [["a", "c"]]);
    const dd = runDiscovery(uses.run, 0, 0);
    assert.ok(dd.executed);
    const rows = arrayItems(payloadOf(pairHex(dd.value))).length;
    assert.deepEqual(Array.from({ length: rows }, (_, u) => pointerAt(dd.value, u)).map(([ref, pos, , t]) => [ref, Number(arrayItems(pos)[0]), t]),
      [["a", 0, "f"], ["c", 0, "a"], ["a", 1, "f"]], "a's position 2 is gone");
  });
});
