// Slice 4.30 (docs/alg2/4-30-inventory.md), evidence 3: Survey of vectors/alg2/replay.md §55 under each
// change of §58. Agreement about one inventory is a check across requests and calls. The evidence and
// models are those of ./inventory-fixture.ts and every expectation is derived from them.
//
// Derivation, for the Rust export:
//   refusal     Scan's two all questions agree with nothing yet and each delivers. Detail probes g, a, f,
//               j, h at L then R. Change 1: R said 0 at all and says 1 at pointers(g). Change 2: R said 1
//               and says 0 at pointers(f), an unavailable statement. Either way the probe is instruction
//               0 inside call 1. All ten probes acquire coverage before the step decides: 12 pin calls
//               and 24 lookups with scan's, 2 deliveries and none for pointers.
//   entries     Table order (14 §2) is name, index, key: L all 0, L pointers 1 to 5, R all 6, R pointers
//               g 7, a 8, f 9, j 10, h 11.
//   conditional The Basis holds both statements. Calculation checks each report against its own entry and
//               passes. The listed check compares all twelve decisions (15 §3 with 04 §4) and fails after
//               its 24 lookups, before any execution or answer.
//   L only      Detail asks L alone, so R is asked once and L and R are different inventories.
//   R and R2    items 0 to 5 of every q sent to either name are equal. Only the names differ.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { basisBytes, basisRequest } from "../src/basis.ts";
import { calculationProbe, calculationProbes, calculationProbeUse } from "../src/calculation.ts";
import { runCalls } from "../src/calls.ts";
import { linkCount, runBasis } from "../src/produce.ts";
import { runResults, type Decision } from "../src/program.ts";
import { encodeObservation, resultBytes } from "../src/result.ts";
import { itemsOf } from "./accord-fixture.ts";
import { calculated } from "./calculation-fixture.ts";
import { ar, bs, CENSUS, evidenceOf, pointersResp, qPtr, refOrder, sha, sized, storesAt, tx, unavailableAt } from "./census-fixture.ts";
import { ALL_KEY } from "./hand.ts";
import {
  ALL_CHANGED, bothHeld, changed, CHANGES, HOLD, INVENTORY, inventoryOf, newSurvey, NEW_ALL, NEW_F, offline, OLD_ALL, OLD_F, OTHER_TEXT, proofOrder, Q_ALL,
  twoNamesInputs, W, type Call, type Change,
} from "./inventory-fixture.ts";
import { check } from "./listed-fixture.ts";
import { ask, basisItem, claimOf, itemsOf as decoded, type Claim, type Recipient } from "./question-fixture.ts";
import { answersOf, transport } from "./reproduce-fixture.ts";
import { enc, graphOf, refusal } from "./restrictions-helpers.ts";
import { arrayItems, retain } from "./retain-fixture.ts";
import { refusalItem } from "./result-fixture.ts";
import { READY } from "./ready-fixture.ts";
import { offer, stipulated, type Vary } from "./rows-fixture.ts";
import {
  DETAIL_L, SURVEY, surveyAnswerHex, surveyBasisOf, surveyCandidatesHex, surveyEvaluationOf, surveyInputs, surveyInvocationHex, surveyModel, surveyRun,
  type SurveyModel, type SurveyRun,
} from "./survey-fixture.ts";

const LEVELS = ["answer", "candidates", "basis", "replay"] as const;
type Level = (typeof LEVELS)[number];
const SITE = [["instructions", 1], ["instructions", 0]] as const;
const AT = '[["instructions",1],["instructions",0]]';
const INCOMPLETE = refusalItem("incomplete", SITE);
const PUBLISHED_REFUSAL = [80, "d67ccdfba224b2fd8bf79da55b0bc1b4b92289ab4e81b8444d23a7bc035eaac6"];
const GRAPH = graphOf(SURVEY, [CENSUS, READY]);
const ORDER = refOrder();
const named: Record<Change, string> = { all: "R's all question", f: "R's unavailable pointers(f)" };

interface Ran { readonly text: string; readonly bytes: string | null; readonly ok: boolean; readonly nothing: boolean; readonly log: Call[]; readonly seen: Decision[] }
/** One fresh run through the interface of its level, with batch permission. */
function runAt(level: Level, o: SurveyRun): Ran {
  const i = surveyInputs(o);
  const log: Call[] = [];
  const seen: Decision[] = [];
  const decide = (d: Decision) => (seen.push(d), o.decide === undefined ? true : o.decide(d));
  const args = [i.selection(), i.args() as never, i.answers, i.candidates!] as const;
  const rest = [true, null, i.table(log) as never, i.assignments as never, (i.restrictions ?? []) as never, decide] as const;
  const of = (outcome: ReturnType<typeof runCalls>["outcome"], nothing: boolean, l = log): Ran => ({
    text: refusal(outcome), ok: outcome.ok, nothing: nothing && !("run" in outcome), log: l, seen,
    bytes: "observation" in outcome ? Buffer.from(resultBytes(encodeObservation(outcome.observation))).toString("hex") : null,
  });
  if (level === "answer" || level === "candidates") return of(runCalls(...args, level, ...rest).outcome, true);
  if (level === "basis") {
    const r = runBasis(...args, level, ...rest);
    return of(r.outcome, r.basis === null && r.links === null);
  }
  const p = retain({ ...i, decide });
  return of(p.r.outcome, p.r.basis === null && p.r.links === null && p.r.record === null, p.log as Call[]);
}
const kind = (log: readonly Call[], k: Call["kind"]) => log.filter((c) => c.kind === k).map(({ route, arg }) => [route, arg]);
const ALLS = [["L", Q_ALL.L], ["R", Q_ALL.R]];
const POINTERS = ORDER.flatMap((t) => (["L", "R"] as const).map((c) => [c, qPtr(HOLD[c], t)]));

describe("§58: the next request disagrees", () => {
  test("the refusal item by hand: 80 octets at the published digest", () => assert.deepEqual(sized(INCOMPLETE), PUBLISHED_REFUSAL));

  for (const c of CHANGES) {
    test(`${named[c]} changed: incomplete at detail's probe at all four levels; both all deliveries, ten pointers probes and no pointers delivery`, () => {
      for (const level of LEVELS) {
        const r = runAt(level, { vary: changed(c) });
        assert.deepEqual([r.text, r.ok, r.nothing], [`incomplete ${AT}`, false, true], level);
        assert.equal(r.bytes, INCOMPLETE, level);
        assert.deepEqual(kind(r.log, "pins"), [...ALLS, ...POINTERS], level);
        assert.deepEqual(kind(r.log, "answer"), ALLS, level);
        assert.equal(kind(r.log, "lookup").length, 24, level);
        // Two lookups for each question: its observation, then its receipt.
        const pins = newSurvey(c).table.map((e) => [e.comp, e.q, ...[evidenceOf(e).o, evidenceOf(e).z].map(sha)]);
        const wanted = [...ALLS, ...POINTERS].flatMap(([route, q]) => {
          const e = pins.find((x) => x[0] === route && x[1] === q)!;
          return [[route, e[2]], [route, e[3]]];
        });
        assert.deepEqual(kind(r.log, "lookup"), wanted, level);
      }
    });
  }
  test("the control: §55's own evidence succeeds at all four levels, and both statements about R at 0 in every question do too", () => {
    const agreed: Vary = (s) => {
      changed("all")(s);
      for (const t of ORDER) restateAtR(s, t);
    };
    for (const level of LEVELS) for (const vary of [undefined, agreed]) assert.equal(runAt(level, vary === undefined ? {} : { vary }).text, "ok", level);
  });

  test("detail's probe flow to R denied: invalid-binding at the same site before any question", () => {
    const denied = (d: Decision) => !(d.kind === "probe" && d.path.length === 1 && d.path[0] === 1 && d.columns.includes(1));
    for (const level of LEVELS) {
      const r = runAt(level, { vary: changed("all"), decide: denied });
      assert.deepEqual([r.text, r.ok, r.nothing, r.log], [`invalid-binding ${AT}`, false, true, []], level);
      assert.equal(r.bytes, refusalItem("invalid-binding", SITE));
      const last = r.seen.at(-1)!;
      assert.ok(last.kind === "probe");
      assert.deepEqual([last.path, last.ordinal, last.columns], [[1], 0, [0, 1]], "the denied decision is the last one asked");
    }
  });
});
/** R restates pointers(t) with qualification 0 as well. */
function restateAtR(s: Parameters<Vary>[0], t: (typeof ORDER)[number]) {
  const q = qPtr(HOLD.R, t);
  const f = t === "f";
  const answer = s.R!.answers.get(q)!() as { candidates: readonly Uint8Array[] };
  offer(s.R!, q, stipulated(q, f ? null : pointersResp(HOLD.R, t), "62", "00"), f ? null : pointersResp(HOLD.R, t), answer.candidates);
}

// ---------------------------------------------------------------------------------------------
// The conditional claims

const claimBy = (m: SurveyModel, o: SurveyRun = {}): Claim => {
  const invocation = surveyInvocationHex(o);
  return claimOf(surveyEvaluationOf(invocation, m, o), surveyBasisOf(m, o), invocation);
};
const recipient = (o: SurveyRun = {}): Recipient => ({ ...surveyInputs(o), level: "replay" });
const rowsOf = (value: string) => arrayItems(arrayItems(value).at(-1)!);
const ENTRY: Record<Change, number> = { all: 6, f: 9 };

describe("§58: the two conditional claims", () => {
  for (const c of CHANGES) {
    const claim = claimBy(newSurvey(c));
    const original = claimBy(surveyModel());
    test(`${named[c]}: one table qualification and its report changed at entry ${ENTRY[c]}, two proofs replaced and sorted; calculation passes`, () => {
      const [x, y] = [arrayItems(original.basis), arrayItems(claim.basis)];
      // The change-1 report is a designated candidate and so is change 2's: items 9 and 11 only.
      assert.deepEqual(x.flatMap((e, i) => (e === y[i] ? [] : [i])), [9, 11]);
      const [ex, ey] = [arrayItems(x[9]!), arrayItems(y[9]!)];
      assert.deepEqual(ex.flatMap((e, i) => (e === ey[i] ? [] : [i])), [ENTRY[c]]);
      const [before, after] = [arrayItems(ex[ENTRY[c]]!), arrayItems(ey[ENTRY[c]]!)];
      assert.deepEqual(before.flatMap((e, i) => (e === after[i] ? [] : [[i, e, after[i]]])), [[4, "01", "00"]]);
      const proofs = (h: string) => arrayItems(arrayItems(h)[7]!);
      assert.equal(proofs(claim.evaluation).length, 24);
      assert.deepEqual(proofs(claim.evaluation), proofOrder(newSurvey(c).table).map(bs));
      const [old, now] = [c === "all" ? OLD_ALL : OLD_F, c === "all" ? NEW_ALL : NEW_F];
      for (const [b, had] of [[old.o, false], [old.z, false], [now.o, true], [now.z, true]] as const) {
        assert.equal(proofs(claim.evaluation).some((p) => p.includes(sha(b))), had);
        assert.equal(proofs(original.evaluation).some((p) => p.includes(sha(b))), !had);
      }
      // The calculation gives the changed report from that entry.
      const calc = calculated(claim.basis, GRAPH);
      const label = c === "all" ? "availability" : "reports";
      const candidates = arrayItems(y[11]!);
      const names = arrayItems(arrayItems(candidates[0]!)[1]!).map((f) => Buffer.from(arrayItems(f)[0]!.slice(2), "hex").toString());
      const rows = arrayItems(arrayItems(candidates[1]!)[names.indexOf(label)]!);
      const row = c === "all" ? ar(tx("R"), tx("complete"), ALL_KEY, tx(OTHER_TEXT)) : ar(tx("R"), tx("unavailable"), ar(bs(W.ref.f!)), tx(OTHER_TEXT));
      assert.deepEqual(rows.filter((r) => r.includes(tx(OTHER_TEXT))), [row]);
      assert.equal(calculationProbes(calc), 2);
      const probe = calculationProbe(calc, c === "all" ? 0 : 1);
      assert.deepEqual(rowsOf(enc(probe.value)), rows);
      const uses = Array.from({ length: probe.uses }, (_, u) => calculationProbeUse(calc, probe.first + u)).filter((u) => u.entry === ENTRY[c]);
      assert.deepEqual(uses.map((u) => rowsOf(enc(probe.value))[u.report]), [row]);
      const listed = basisRequest(basisItem(claim.basis), ENTRY[c]);
      assert.deepEqual([listed.name, listed.index, listed.qualification, listed.response.form], c === "all" ? ["R", "all", 0, "rows"] : ["R", "pointers", 0, "unavailable"]);
    });

    test(`${named[c]}: under the changed pins the listed check alone rejects it after 24 lookups; no execution, no strict rows`, () => {
      const vary = changed(c);
      const v = offline(claim, recipient(), { vary, held: () => { throw new Error("strict rows were asked for"); } });
      const m = v.meter;
      assert.deepEqual([v.r.ok, m.question.root.matches, m.listings, m.executions, m.answers, m.comparisons, answersOf(v.log)], [false, 1, 1, 0, 0, 0, []]);
      assert.deepEqual([v.log.filter(([k]) => k === "roster").length, v.log.filter(([k]) => k === "resolve").length], [12, 24]);
      const a = ask(decoded(claim), recipient());
      assert.ok(a.r.ok);
      const stores = storesAt("04", unavailableAt("04"), vary);
      const t = transport([stores.L, stores.R], ["L", "R"], claim.evaluation);
      const l = check(a.r.description, t.rosters, { get: t.bodies });
      assert.deepEqual([l.r.ok, l.log.length, l.meter.demands.inventories, l.meter.lookups], [false, 36, 2, 24]);
      // The same claim shape with §55's evidence passes, so the disagreement alone decides.
      const good = offline(original, recipient());
      assert.deepEqual([good.r.ok, good.meter.executions], [true, 1]);
    });
  }
});

// ---------------------------------------------------------------------------------------------
// Detail restricted to L

describe("§58: detail restricted to L", () => {
  const o: SurveyRun = { restrictions: [DETAIL_L] };
  /** R offers its all question alone: a pointers question at R throws at every route. */
  const poisoned: Vary = (s) => {
    changed("all")(s);
    for (const t of ORDER) {
      const q = qPtr(HOLD.R, t);
      const boom = () => { throw new Error("a pointers question reached R"); };
      s.R!.pins.set(q, boom);
      s.R!.answers.set(q, boom);
    }
  };
  const m = newSurvey("all", o);
  const old = surveyModel(o);
  const claim = claimBy(m, o);
  const PUBLISHED = {
    answer: [544, "de8e42eb0e50b1a0e426110d840abead85860cb88b125f704a9826485fefe9e9"],
    candidates: [1995, "750edb421849d84139fad76dedc2b35297b0a9e2cbcae5f5f953fea4274cc5a2"],
    invocation: [131, "b14c29ea7a1d887f545731c73438b380458a6ba445f67b7919157f813594dbc6"],
    evaluation: [3496, "ee766e9f01a42d46d45a1fa8447ec31d0c46b0e6d638419f9c4c225ce32c2f90"],
    basis: [4059, "9d4b56fc9bad8e2a3d85003ce4d8bfea8cf8692fd9a1a35e0cd325a31bf83d5d"],
    replay: [98, "2f64500bec414372aaaf4c0dd177893082746215ed193a73167d0ef491400262"],
  };
  const hand = {
    answer: surveyAnswerHex(m, o), candidates: surveyCandidatesHex(m, o), invocation: claim.invocation, evaluation: claim.evaluation, basis: claim.basis,
    replay: claim.replay,
  };

  test("six items by hand at the published digests: Answer and Invocation are §55's; ten more octets in Candidates and Basis", () => {
    assert.deepEqual(Object.fromEntries(Object.entries(hand).map(([k, h]) => [k, sized(h)])), PUBLISHED);
    const before = claimBy(old, o);
    assert.deepEqual([hand.answer, hand.invocation], [surveyAnswerHex(old, o), before.invocation]);
    assert.deepEqual([hand.candidates.length - surveyCandidatesHex(old, o).length, hand.basis.length - before.basis.length], [20, 20]);
    assert.deepEqual(arrayItems(arrayItems(claim.evaluation)[7]!), proofOrder(m.table).map(bs));
    assert.deepEqual(m.table.map((e) => [e.comp, e.index]), [["L", "all"], ...ORDER.map(() => ["L", "pointers"]), ["R", "all"]]);
    assert.deepEqual(m.table[6]!.statement, ALL_CHANGED);
  });
  test("execution: the run succeeds with R's pointers routes closed, and every item is the hand item", () => {
    const p = surveyRun({ ...o, vary: poisoned });
    assert.ok(p.r.outcome.ok, refusal(p.r.outcome));
    assert.deepEqual({ ...itemsOf(p) }, hand);
    assert.deepEqual(kind(p.log as Call[], "pins"), [...ALLS, ...ORDER.map((t) => ["L", qPtr(HOLD.L, t)])]);
    assert.deepEqual((p.log as Call[]).filter((c) => c.route === "R").map((c) => c.arg), [Q_ALL.R, sha(NEW_ALL.o), sha(NEW_ALL.z), Q_ALL.R]);
    for (const level of ["answer", "candidates", "basis"] as const) {
      const r = runAt(level, { ...o, vary: poisoned });
      assert.deepEqual([r.text, r.bytes], ["ok", level === "answer" ? hand.answer : hand.candidates], level);
    }
  });
  test("calculation and offline verification: the reports differ and both succeed; the inventories are different", () => {
    const calc = calculated(claim.basis, GRAPH);
    assert.deepEqual(rowsOf(enc(calculationProbe(calc, 0).value)),
      [ar(tx("L"), tx("complete"), ALL_KEY, tx("none-observed")), ar(tx("R"), tx("complete"), ALL_KEY, tx(OTHER_TEXT))]);
    const entries = Array.from({ length: 7 }, (_, i) => basisRequest(basisItem(claim.basis), i));
    assert.deepEqual(entries.map((e) => e.qualification), [1, 1, 1, 1, 1, 1, 0]);
    const v = offline(claim, recipient(o), { vary: poisoned });
    assert.deepEqual([v.r.ok, v.meter.executions, answersOf(v.log)], [true, 1, [0, 6, 1, 2, 3, 4, 5]]);
    assert.deepEqual(v.log.filter(([k, c]) => k === "roster" && c === 1), [["roster", 1, Q_ALL.R]], "R is asked about its all question alone");
    // §55's restricted claim fails under the changed pin, even with both evidence sets held.
    assert.equal(offline(claimBy(old, o), recipient(o), { vary: bothHeld(poisoned) }).r.ok, false);
    assert.notEqual(INVENTORY.L, INVENTORY.R);
  });
});

// ---------------------------------------------------------------------------------------------
// R and R2

describe("§58: two names for R", () => {
  const run = (original: boolean) => {
    const p = retain(twoNamesInputs(original));
    return { p, log: p.log as Call[] };
  };
  const sent = (log: readonly Call[], name: string) => log.filter((c) => c.route === name && c.kind !== "lookup").map((c) => [c.kind, c.arg]);
  const G_J = (["g", "j"] as const).map((t) => qPtr(HOLD.R, t));

  test("scan asks R and detail asks R2 about one inventory; 0 against 1 is the same 80-octet refusal at Replay", () => {
    const { p, log } = run(false);
    assert.equal(refusal(p.r.outcome), `incomplete ${AT}`);
    assert.ok(!p.r.outcome.ok);
    assert.equal(Buffer.from(resultBytes(encodeObservation(p.r.outcome.observation))).toString("hex"), INCOMPLETE);
    assert.deepEqual([p.r.basis, p.r.links, p.r.record], [null, null, null]);
    assert.deepEqual(sent(log, "R"), [["pins", Q_ALL.R], ["answer", Q_ALL.R]]);
    assert.deepEqual(sent(log, "R2"), G_J.map((q) => ["pins", q]));
    assert.deepEqual(["R", "R2"].map((n) => log.filter((c) => c.route === n && c.kind === "lookup").length), [2, 4]);
    // Items 0 to 5 of the questions actually sent.
    const inventories = log.filter((c) => c.kind === "pins").map((c) => inventoryOf(c.arg));
    assert.deepEqual(inventories, [INVENTORY.R, INVENTORY.R, INVENTORY.R]);
    // Both slot decisions were asked and allowed, each under its own position.
    assert.deepEqual(p.seen.flatMap((d) => (d.kind === "slot" && d.path.length > 0 ? [[d.path, d.columns]] : [])), [[[0], [0]], [[1], [1]]]);
  });
  test("the control under the original evidence: detail receives g's and j's pointers from R2", () => {
    const { p, log } = run(true);
    assert.ok(p.r.outcome.ok, refusal(p.r.outcome));
    assert.deepEqual(sent(log, "R2"), [...G_J.map((q) => ["pins", q]), ...G_J.map((q) => ["answer", q])]);
    assert.deepEqual([linkCount(p.r.links!), basisBytes(p.r.basis!).length > 0], [3, true]);
    const found = runResults(p.r.outcome.run).find((r) => r.label === "found")!;
    assert.deepEqual(rowsOf(enc(found.value)), (["g", "j"] as const).flatMap((t) => rowsOf(pointersResp(HOLD.R, t))));
  });
});
