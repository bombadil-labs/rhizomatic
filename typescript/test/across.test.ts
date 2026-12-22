// Slice 3.63 (docs/alg2/3-63-inside.md), evidence 2: Across of vectors/alg2/replay.md §51. A direct read
// and two calls of Inside share replies, not frontiers: the bytes and pin, the level table, both call
// items and the six root items; every use, restriction, port and link on execution and after
// transport; each local demand to its run use and back and every entry to its uses in order, in both
// children; the exact read apart from the generated question; the narrow selection, the withheld
// delivery and Copy; and the authorization of each mode. Expected figures come from §51's text, the hand
// model of ./inside-fixture.ts and the hand encoders.
//
// Derivations for the isolated Rust export: wide = Inside at a with uses over L,R: visit a (pointers L,R;
// Ref(a) L,R; L exposes 0 at row 1 and 1 at row 0; Occurrence(a,0) L,R; Occurrence(a,1) L,R, where R
// cites g), then g (R exposes 0; Ref(g): L cites h), then h (L exposes 0): 8 + 6 + 6 = 20 uses. narrow =
// the same at a over R alone: pointers(a) misses, Ref(a) misses, nothing reached: 2 uses. The direct
// read asks (uses, Occurrence(a,1)) and (uses, Occurrence(a,9)) in L then R: 4 uses, R's two hits g, j.
// Table of 22 entries: the 20 of wide and L,R at (uses, Occurrence(a,9)). Entry 16 = R's incoming at
// (uses, Occurrence(a,1)) serves use 1 (the read) and use 11 (wide, exposed by L at use 4).

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { calculationDiscovery, calculationDiscoveryContributors, calculationPartsTarget, calculationPartsUse, calculationUses } from "../src/calculation.ts";
import { runCalls, traceBytes, traceDigest, traceEntries } from "../src/calls.ts";
import { runCall, runDiscovery, runInstruction, runShared, runSlot, type Decision, type ProgramRun } from "../src/program.ts";
import { linkPosition } from "../src/produce.ts";
import {
  sharedEntries, sharedPartsDemand, sharedPartsTarget, sharedUse, sharedUseCount, sharedUses,
} from "../src/shared.ts";
import { calculated } from "./calculation-fixture.ts";
import { graphOf, refusal } from "./restrictions-helpers.ts";
import { arrayItems, retain, valueOf } from "./retain-fixture.ts";
import { claimOf } from "./question-fixture.ts";
import { claimOfItems, itemsOf, type Items6 } from "./accord-fixture.ts";
import { answerItem, candidatesItem } from "./result-fixture.ts";
import { callHex, rootHex, valuePairHex, type Component } from "./invocation-fixture.ts";
import { withhold, type Vary } from "./rows-fixture.ts";
import {
  ACROSS, ACROSS_FILE, ACROSS_PIN, ar, citationsPayload, citingPayload, clean, COLUMNS, evaluationHex, hex, I_T, INSIDE, insideInputs, insideModel, keysHex,
  L9, P_T, pointersResp, qIn, qPtr, R9, REF, rolesHex, seedsHex, sha, sized, streamHex, tx, unhex, V_T, verifyInside, W,
  type InsideModel, type InsideRun,
} from "./inside-fixture.ts";
import { pairHex, payloadOf, refRows } from "./echoes-paths.ts";
import { calculationPartsPositions, runPartsPositions } from "./inside-paths.ts";
import { decl, opd } from "./policy-fixture.ts";
import { REF_KEY_T } from "./hand.ts";
import { discoverOp, incomingResp, inside, RT, tg } from "./inside-fixture.ts";

const ITEMS = {
  answer: [493, "621c1ca28d22b62b4d9b768931ae37bdf159145029639bde04ec017f0bbf6b5b"],
  candidates: [785, "3e785fc5340f124cd7a88acaf21ad2584c54c1211a3801d656e2aecae5ddacb3"],
  invocation: [299, "7b5f3d5e13cef1c574277a34cb453a1490888f1442b36e89b870b0173810e134"],
  evaluation: [11369, "159f00e07177e67b10c3814afeca10e7d904f925ac68c54b9d68c83659cc3763"],
  basis: [6042, "8b79939866e3467513141a2fe7dbce09c50ceefd312e252c2e04eb1ccc8b6add"],
  replay: [98, "b4888a9af5ba5a697f445f4d2aa086ff299dc709f4f5dc0efa9209a3fcc96e8f"],
} as const;
const CALLS = [
  [132, "718e46a574bf3a828350bed841049e6cad41b8be3b41e4af9b15aca3995ff915"],
  [132, "033c5c3d61a79ff2a00be350feac7a5215c8d9f29c99987d4f1c081095d099cb"],
] as const;
const LEVELS = {
  answer: [299, "ae3ce60183b2e1d82e67cff9f9dad947c951ef640fbbeca3bc1d7ce22bcd1ece", "31d88acfb40a9e2a5e2c4eb904efc09d970b701f2311fe0f10117e76e22446cc"],
  candidates: [303, "e420cc69dcb9f99a6ba4d9d5ec43e352e00e1060d082ef23a07a1283b05a7e9a", "6b273a2fbd382e619dc5ba37238449462fa9ce41f171cd5a6b94805208a7627d"],
  basis: [298, "86ccea006c5664d5857ae843b3640cb0259715e368914a6f03246a0a9f2a2df0", "0d94649f42907b462880da3af6b5b302c6cfa7a6d8a275dc2ae24d27c1f46e78"],
  replay: [299, "7b5f3d5e13cef1c574277a34cb453a1490888f1442b36e89b870b0173810e134", "b4888a9af5ba5a697f445f4d2aa086ff299dc709f4f5dc0efa9209a3fcc96e8f"],
} as const;
type Level = keyof typeof LEVELS;
/** §51's 26 chapter 14 entry numbers in use order, by step. */
const USES = [[5, 16, 6, 17], [9, 20, 1, 12, 4, 15, 5, 16, 8, 19, 0, 11, 3, 14, 10, 21, 2, 13, 7, 18], [20, 12]] as const;
const RESTRICTION = [[[2], 0, [[1]]]] as const;

const K = [["uses", { t: "a" as const, at: 1n }], ["uses", { t: "a" as const, at: 9n }]] as const;
const acrossArgs = (): [string, string][] => [["seeds", seedsHex(W, ["a"])], ["roles", rolesHex(["uses"])], ["keys", keysHex(W, K)]];
const acrossInputs = (o: InsideRun = {}) => insideInputs({
  program: o.program ?? ACROSS, children: [INSIDE], answers: o.answers ?? ["direct", "wide", "narrow"], candidates: o.candidates ?? ["allHits", "localHits"],
  restrictions: (o.restrictions ?? RESTRICTION) as never, args: o.args ?? acrossArgs(), ...(o.vary === undefined ? {} : { vary: o.vary }),
  ...(o.hold === undefined ? {} : { hold: o.hold }), ...(o.decide === undefined ? {} : { decide: o.decide }),
  ...(o.level === undefined ? {} : { level: o.level }),
});
const across = (o: InsideRun = {}) => retain(acrossInputs(o));
const runOf = (p: ReturnType<typeof across>): ProgramRun => {
  assert.ok(p.r.outcome.ok, refusal(p.r.outcome));
  return p.r.outcome.run;
};
const verify = (claim: Parameters<typeof verifyInside>[0], o: InsideRun = {}) =>
  verifyInside(claim, o, { ...acrossInputs(o), ...(o.level === undefined ? {} : { level: o.level }) } as never);
const ORIGINAL = across();
const X: Items6 = itemsOf(ORIGINAL);
const RUN = runOf(ORIGINAL);
const GRAPH = graphOf(ACROSS, [INSIDE]);
const WIDE = insideModel(["a"], ["uses"], "LR");
const NARROW = insideModel(["a"], ["uses"], "R");
/** A narrower model's Positions with part 3 in the full table of the run. */
function inTable(m: InsideModel, table: readonly { comp: string; index: string; key: string }[]): number[] {
  const out = [...m.positions];
  // Part 3 starts after part 1 (1 + visits) and part 2 (per visit 1 + per position 2 + 2 × copies), then two counts.
  let at = 1 + m.visits.length;
  for (const ex of m.exposed) at += 1 + ex.reduce((n, e) => n + 2 + 2 * e.copies.length, 0);
  at += 2;
  m.demands.forEach((_, k) => {
    const e = m.table[m.entryOf[k]!]!;
    out[at + k] = table.findIndex((x) => x.comp === e.comp && x.index === e.index && x.key === e.key);
  });
  return out;
}
/** The run's table positions from the Basis links. */
const position = (p: ReturnType<typeof across>, entry: number) => linkPosition(p.r.links!, entry);

describe("§51: Across by hand", () => {
  test("857 octets at the published pin, byte for byte the vector file; Inside imported once with its complete interface", () => {
    assert.deepEqual([unhex(ACROSS).length, sha(ACROSS)], ACROSS_PIN);
    assert.equal(ACROSS, ACROSS_FILE);
    assert.equal(arrayItems(arrayItems(ACROSS)[5]!).length, 1);
  });

  test("the six root items at the published sizes: Answer, Candidates, invocation, Evaluation and Replay by hand", () => {
    for (const k of Object.keys(ITEMS) as (keyof Items6)[]) assert.deepEqual(sized(X[k]), ITEMS[k], k);
    // direct: R's two hits, g (at Occurrence(a,1)) and j (at Occurrence(a,9)), as {key, value} rows in typed order.
    const direct = runInstruction(RUN, 0);
    assert.ok(direct.executed);
    const directRows = arrayItems(payloadOf(pairHex(direct.value)));
    assert.equal(directRows.length, 2);
    assert.deepEqual(directRows.map((r) => arrayItems(arrayItems(r)[1]!)[2]!.slice(4)), [REF.g, REF.j]);
    assert.equal(X.answer, clean(answerItem([["direct", V_T, payloadOf(pairHex(direct.value))], ["wide", I_T, citingPayload(WIDE)], ["narrow", I_T, citingPayload(NARROW)]])));
    assert.equal(X.candidates, clean(candidatesItem(
      [["direct", V_T, payloadOf(pairHex(direct.value))], ["wide", I_T, citingPayload(WIDE)], ["narrow", I_T, citingPayload(NARROW)]],
      [["allHits", P_T, citationsPayload(WIDE)], ["localHits", P_T, citationsPayload(NARROW)]])));
    assert.deepEqual(WIDE.citing, ["g", "h"]);
    assert.deepEqual([NARROW.citing, NARROW.citations], [[], []], "narrow returns empty relations");
    const comp = (j: number): Component => {
      const c = COLUMNS[j]!;
      return [c.name, hex(c.source), hex(c.boundary), [], [hex(c.trust.authority), hex(c.trust.choice)]];
    };
    const inv = rootHex({
      pin: sha(ACROSS), publications: [], args: acrossArgs().map(([, h]) => valuePairHex(valueOf(h))), outputs: [0, 1, 2], candidates: [3, 4],
      level: "replay", at: null, batch: false, slots: [[comp(0), comp(1)]], restrictions: RESTRICTION as never,
    });
    assert.equal(X.invocation, clean(inv));
    // 22 entries: the 20 of wide plus L and R at (uses, Occurrence(a,9)), both misses.
    const nine = { ...WIDE, table: [...WIDE.table, ...(["L", "R"] as const).map((comp) => {
      const h = comp === "L" ? L9 : R9;
      return { comp, index: "incoming" as const, key: "", q: qIn(W, h, "uses", K[1][1]), resp: incomingRespOf(h) };
    })] };
    assert.equal(X.evaluation, evaluationHex(X.invocation, nine as InsideModel));
    const ev = arrayItems(X.evaluation);
    assert.deepEqual([arrayItems(ev[6]!).length, arrayItems(ev[7]!).length], [22, 44], "22 entries, 44 authentications");
  });

  test("the level table: each claim verifies offline only under its own level", () => {
    const claims = new Map<Level, ReturnType<typeof claimOf>>();
    for (const level of Object.keys(LEVELS) as Level[]) {
      const inv = arrayItems(X.invocation);
      inv[8] = tx(level);
      const invocation = ar(...inv);
      const ev = arrayItems(X.evaluation);
      ev[3] = "5820" + sha(invocation);
      const claim = claimOf(ar(...ev), X.basis, invocation);
      assert.deepEqual([unhex(invocation).length, sha(invocation), sha(claim.replay)], LEVELS[level], level);
      claims.set(level, claim);
    }
    for (const [level, claim] of claims) {
      for (const chosen of claims.keys()) assert.equal(verify(claim, { level: chosen }).r.ok, chosen === level, `${level} under ${chosen}`);
    }
  });

  test("both call items by hand: the same arguments, distinct digests by instruction", () => {
    const o = acrossInputs();
    const r = runCalls(o.selection(), o.args(), ["direct", "wide", "narrow"], ["allHits", "localHits"], "replay", false, null, o.table([]) as never,
      o.assignments as never, RESTRICTION as never, () => true);
    assert.ok(r.outcome.ok, refusal(r.outcome));
    const t = r.diagnostic!;
    assert.equal(traceEntries(t), 2);
    const root = sha(X.invocation);
    const args = [seedsHex(W, ["a"]), rolesHex(["uses"])].map((h) => valuePairHex(valueOf(h)));
    for (let i = 0; i < 2; i += 1) {
      const item = callHex(root, i + 1, args);
      assert.deepEqual(sized(item), CALLS[i], `call ${i + 1}`);
      assert.equal(hex(traceBytes(t, i)), clean(item));
      assert.equal(hex(traceDigest(t, i)), sha(item));
    }
  });
});

/** The read's answer at (uses, Occurrence(a,9)): L misses; R holds j, which cites exactly that position. */
const incomingRespOf = (h: typeof L9): string => incomingResp(W, h, "uses", { t: "a", at: 9n });

describe("§51: a known address in both searches", () => {
  test("26 uses of 22 entries in §51's order; entry 16 serves use 1 (keys) and use 11 (position 1 exposed in L at use 4)", () => {
    assert.deepEqual(runSlot(RUN, 1, 0).components, [0, 1]);
    assert.deepEqual(runSlot(RUN, 2, 0).components, [1], "right keeps R");
    const shared = runShared(RUN);
    assert.deepEqual([sharedUseCount(shared), sharedEntries(shared)], [26, 22]);
    const uses = Array.from({ length: 26 }, (_, u) => position(ORIGINAL, sharedUse(shared, u).entry));
    assert.deepEqual(uses, USES.flat());
    assert.deepEqual(Array.from({ length: 26 }, (_, u) => sharedUse(shared, u).kind), [...new Array(4).fill("read"), ...new Array(22).fill("discovery")]);
    // Entry 16: use 1 is the read's question; use 11 the wide search's, generated by L's exposure at use 4.
    const e16 = sharedUse(shared, 1).entry;
    assert.equal(sharedUse(shared, 11).entry, e16);
    assert.deepEqual(sharedUses(shared, e16).map((u) => [u.step, u.kind, u.demand]), [[0, "read", 1], [1, "discovery", 7]]);
    const wide = runDiscovery(RUN, 1, 0);
    assert.ok(wide.executed);
    const dm = sharedPartsDemand(shared, wide.step, 7);
    assert.deepEqual([dm.use, dm.index, dm.position, dm.component], [11, "incoming", 1n, 1]);
    const t = sharedPartsTarget(shared, wide.step, dm.visit, dm.target!);
    assert.deepEqual(t.contributors, [{ demand: 0, row: 0 }], "exposed by L's pointers(a), row 0");
    assert.equal(sharedPartsDemand(shared, wide.step, 0).use, 4, "use 4");
    // An earlier answer is no justification: the read's step holds no exposing link; the discovery's does.
    assert.equal(sharedUse(shared, 1).step, 0);
    // No search asks at (a,9): no discovery demand has position 9.
    for (const step of [1, 2]) {
      const st = runDiscovery(RUN, step, 0);
      assert.ok(st.executed);
      for (let k = 0; k < st.demands; k += 1) assert.notEqual(sharedPartsDemand(shared, st.step, k).position, 9n);
    }
    // No discovery link to the direct hit at position 9: j appears in no discovery result.
    for (const step of [1, 2]) {
      const st = runDiscovery(RUN, step, 0);
      assert.ok(st.executed);
      assert.ok(!refRows(st.reached).includes(REF.j!));
    }
  });

  test("each local demand leads to its run use and back, and every entry to its uses in order, in both children; alternate inspections", () => {
    const shared = runShared(RUN);
    for (const [instance, first, count] of [[1, 4, 20], [2, 24, 2]] as const) {
      const d = runDiscovery(RUN, instance, 0);
      assert.ok(d.executed);
      assert.equal(d.demands, count);
      for (let k = 0; k < count; k += 1) {
        const dm = sharedPartsDemand(shared, d.step, k);
        assert.equal(dm.use, first + k);
        assert.deepEqual(sharedUse(shared, dm.use), { step: d.step, kind: "discovery", demand: k, entry: dm.entry });
        const back = sharedUses(shared, dm.entry);
        assert.ok(back.some((u) => u.step === d.step && u.demand === k));
        const order = back.map((u) => sharedDiscoveryUseOf(shared, u));
        assert.deepEqual(order, [...order].sort((x, y) => x - y), "the uses of an entry in use order");
      }
    }
    // Alternate the two children: neither view changes.
    const view = (i: 1 | 2) => streamHex(runPartsPositions(RUN, ORIGINAL.r.links!, X.basis, i));
    const a = [view(1), view(2)];
    const b = [view(2), view(1)];
    assert.deepEqual([b[1], b[0]], a);
    assert.equal(a[0], streamHex(inTable(WIDE, tableOf())));
    assert.equal(a[1], streamHex(inTable(NARROW, tableOf())));
    // After transport.
    const calc = calculated(X.basis, GRAPH);
    assert.equal(calculationUses(calc), 26);
    const [cw, cn] = [calculationDiscovery(calc, 0), calculationDiscovery(calc, 1)];
    assert.deepEqual([cw.instance, cn.instance, cw.first, cn.first, cw.demands, cn.demands], [1, 2, 4, 24, 20, 2]);
    const c = [streamHex(calculationPartsPositions(calc, 0, 1, X.basis)), streamHex(calculationPartsPositions(calc, 1, 1, X.basis))];
    assert.deepEqual(c, a);
    assert.equal(calculationPartsUse(calc, 11).entry, USES[1][7]);
    assert.deepEqual(calculationPartsTarget(calc, 0, 0, 2).contributors, [{ use: 4, row: 0 }]);
    assert.equal(verify(claimOfItems(X)).r.ok, true, "verifies offline with the stores closed");
  });

  test("the narrow call: just a; R's miss at pointers(a) exposes nothing; its complete miss at Ref(a) ends the search; no fresh answer", () => {
    const narrow = runDiscovery(RUN, 2, 0);
    assert.ok(narrow.executed);
    assert.deepEqual([narrow.visits, narrow.demands, payloadOf(pairHex(narrow.value))], [1, 2, "80"]);
    const shared = runShared(RUN);
    assert.deepEqual([sharedPartsDemand(shared, narrow.step, 0).index, sharedPartsDemand(shared, narrow.step, 0).rows], ["pointers", 0]);
    assert.deepEqual([sharedPartsDemand(shared, narrow.step, 1).index, sharedPartsDemand(shared, narrow.step, 1).rows], ["incoming", 0]);
    // The last call reuses: 20 + 2 fresh answers for the read and the wide call, none after.
    const answers = (ORIGINAL.log as { kind: string }[]).filter((c) => c.kind === "answer");
    assert.equal(answers.length, 22);
    // Even the read's matching reply for (a,1) adds no use to this call.
    assert.ok(!Array.from({ length: narrow.demands }, (_, k) => sharedPartsDemand(shared, narrow.step, k).position).includes(1n));
  });

  test("narrow alone: two entries, both root revisions; a designation of allHits there is invalid-binding", () => {
    const p = across({ answers: ["narrow"], candidates: ["localHits"] });
    const run = runOf(p);
    assert.deepEqual(runCall(run, 0, 1), { executed: false });
    assert.deepEqual(runInstruction(run, 0), { executed: false });
    assert.equal(sharedEntries(runShared(run)), 2);
    assert.equal(verify(claimOfItems(itemsOf(p)), { answers: ["narrow"], candidates: ["localHits"] }).r.ok, true);
    assert.equal(refusal(across({ answers: ["narrow"], candidates: ["allHits"] }).r.outcome), "invalid-binding []");
  });

  test("L's pointers(a) withheld: the full selection is incomplete at [1, 0]; the direct read alone and narrow alone succeed", () => {
    const v: Vary = (s) => withhold(s.L!, qPtr(W, L9, "a"), pointersResp(W, L9, "a"), [W.body.a!]);
    assert.equal(refusal(across({ vary: v }).r.outcome), 'incomplete [["instructions",1],["instructions",0]]');
    assert.ok(across({ vary: v, answers: ["direct"], candidates: [] }).r.outcome.ok);
    assert.ok(across({ vary: v, answers: ["narrow"], candidates: ["localHits"] }).r.outcome.ok);
  });

  test("Copy: narrow visits a and g, returns g, asks no new question, 7 uses; wide g,h; direct g,j; 31 uses of 22 entries", () => {
    const hold = { L: { ...L9, rev: "02" }, R: { ...R9, rev: "02", holds: ["a", "g", "j"] } };
    const p = across({ hold });
    const run = runOf(p);
    const shared = runShared(run);
    assert.deepEqual([sharedUseCount(shared), sharedEntries(shared)], [31, 22]);
    const narrow = runDiscovery(run, 2, 0);
    const wide = runDiscovery(run, 1, 0);
    assert.ok(narrow.executed && wide.executed);
    assert.deepEqual([narrow.demands, narrow.visits], [7, 2]);
    const citingOf = (k: number) => {
      const c = runCall(run, 0, k);
      assert.ok(c.executed);
      return refRows(c.ports[0]!.value);
    };
    assert.deepEqual(citingOf(2), [REF.g], "narrow returns g");
    assert.deepEqual(citingOf(1), [REF.g, REF.h], "wide still gives g and h");
    const direct = runInstruction(run, 0);
    assert.ok(direct.executed);
    assert.deepEqual(arrayItems(payloadOf(pairHex(direct.value))).map((r) => arrayItems(arrayItems(r)[1]!)[2]!.slice(4)), [REF.g, REF.j], "direct still gives g and j");
    // The third step asks no new component question.
    const answers = (p.log as { kind: string }[]).filter((c) => c.kind === "answer").length;
    const wideOnly = across({ hold, answers: ["direct", "wide"], candidates: ["allHits"] });
    assert.equal((wideOnly.log as { kind: string }[]).filter((c) => c.kind === "answer").length, answers);
    // Occurrence(a,1): narrow lists only R's pointers(a) row at local demand 0, row 0; wide lists L and R at 0 and 1.
    const nt = sharedPartsTarget(shared, narrow.step, 0, 2);
    assert.deepEqual([nt.position, nt.contributors], [1n, [{ demand: 0, row: 0 }]]);
    const wt = sharedPartsTarget(shared, wide.step, 0, 2);
    assert.deepEqual([wt.position, wt.contributors], [1n, [{ demand: 0, row: 0 }, { demand: 1, row: 0 }]]);
  });
});

describe("§51 and 3.63 §2: authorization of each mode", () => {
  test("every declared discovery asks a parts decision with its call path, slot and effective columns, the idle child too", () => {
    const seen: Decision[] = [];
    runOf(across({ answers: ["narrow"], candidates: ["localHits"], decide: (d) => {
      seen.push(d);
      return true;
    } }));
    const parts = seen.filter((d) => d.kind === "parts");
    assert.deepEqual(parts.map((d) => [d.path, d.ordinal, d.kind === "parts" ? [d.slot, d.columns] : null]),
      [[[1], 0, [0, [0, 1]]], [[2], 0, [0, [1]]]]);
    assert.equal(seen.filter((d) => d.kind === "discovery").length, 0, "no whole decision for a whole-and-parts site");
  });

  test("denying the idle child's decision refuses invalid-binding at [1, 0] before any data callback", () => {
    const denied = across({ answers: ["narrow"], candidates: ["localHits"], decide: (d) => !(d.kind === "parts" && d.path[0] === 1) });
    assert.equal(refusal(denied.r.outcome), 'invalid-binding [["instructions",1],["instructions",0]]');
    assert.deepEqual(denied.log, []);
  });

  test("a policy granting only whole discovery does not grant positions; one allowed and one denied mode in one program", () => {
    const wholeOnly = across({ decide: (d) => d.kind !== "parts" });
    assert.equal(refusal(wholeOnly.r.outcome), 'invalid-binding [["instructions",1],["instructions",0]]');
    assert.deepEqual(wholeOnly.log, []);
    // One program, both modes: found (whole-and-parts) and spare (whole).
    const both = clean(insideProgramWithSpare());
    const allowWhole = retain(insideInputs({ program: both, decide: (d) => d.kind !== "parts" }));
    assert.equal(refusal(allowWhole.r.outcome), 'invalid-binding [["instructions",0]]');
    assert.deepEqual(allowWhole.log, []);
    const allowParts = retain(insideInputs({ program: both, decide: (d) => d.kind !== "discovery" }));
    assert.equal(refusal(allowParts.r.outcome), 'invalid-binding [["instructions",2]]');
    assert.deepEqual(allowParts.log, []);
    assert.ok(retain(insideInputs({ program: both, decide: () => true })).r.outcome.ok);
  });
});

function insideProgramWithSpare(): string {
  return inside({ after: [decl.ins("spare", discoverOp(tx("u"), opd("seeds"), opd("roles"), tx("whole")))] });
}
function tableOf() {
  return [...WIDE.table, ...(["L", "R"] as const).map((comp) => ({ comp, index: "incoming", key: clean(ar(tx("uses"), clean(keyAt9()))) }))]
    .sort((x, y) => (x.comp < y.comp ? -1 : x.comp > y.comp ? 1 : x.index === y.index ? Buffer.compare(unhex(pair(x)), unhex(pair(y))) : x.index === "incoming" ? -1 : 1));
}
const keyAt9 = () => tg.occ(REF.a!, 9);
const pair = (x: { index: string; key: string }) => clean(ar(x.index === "pointers" ? REF_KEY_T : RT, x.key));

/** The run use of one (step, kind, demand). */
function sharedDiscoveryUseOf(shared: ReturnType<typeof runShared>, u: { step: number; kind: string; demand: number }): number {
  for (let k = 0; k < sharedUseCount(shared); k += 1) {
    const x = sharedUse(shared, k);
    if (x.step === u.step && x.kind === u.kind && x.demand === u.demand) return k;
  }
  throw new Error("a use of the run");
}
