// Slice 3.54 (docs/alg2/3-54-call-items.md), evidence 2: ConveneSigned of vectors/alg2/replay.md
// §33. The hand model of ./choose-fixture.ts gives each holding's mask, uses, entries and callbacks;
// Answer and Candidates are §32's at that mask with x = K, y = L, flip false (./convene-fixture.ts).
// Every run is retained at Replay, its Basis calculated after the bytes travel, and verified offline
// on the recipient's own holdings with every original route closed.
//
// The trace at 05 (hand, recorded for the later Rust export). Instructions: 44 offers, 45 a,
// 46 park, 47 b, 48 cross, 49 pairs, 50 board. cross joins a.eligible (left) with b.eligible
// (right). Each eligible port is Desk's export from emit.eligible, which is Card's direct export of
// its relation parameter offers (1), which Desk's call argument 1 passed from Desk parameter 1,
// which the root's call argument 1 passed from 44's rows. So every copy is the same Set as 44's
// rows and a position in either input of cross is the same position in 44. The mixed row's line
// takes pair 2 then pair 0 (§30): pair 2 (n,p) has block from the left item through a and ship
// from the right item through b; pair 0 (m,n) has ship from the left item (m) through a and block
// from the right item (n) through b. From 44 on each offer follows §31: m and p reach e's body and
// K's proof, n reaches s and L's proof. a's team literal Set[K,L,K] gives the domain key {K,L}, K
// from items 0 and 2, L from item 1. Its items are literals: no parameter and no tool row.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { calculationContributors, calculationInstruction, calculationUse, type BasisCalculation } from "../src/calculation.ts";
import { runCalls, traceEntries } from "../src/calls.ts";
import { encodeObservation, resultBytes } from "../src/result.ts";
import { programInstruction, programOutput, runInstruction, runShared, type ProgramGraph, type ProgramRun } from "../src/program.ts";
import { sharedEntries, sharedUseCount } from "../src/shared.ts";
import { contributorsAt } from "../src/strict.ts";
import { inspectReducer, type ItemInspection, type OperationRun, type SummaryRun } from "../src/value.ts";
import { calculated } from "./calculation-fixture.ts";
import { graphOf } from "./restrictions-helpers.ts";
import { arrayItems, followLinks, retain, type RetainInputs } from "./retain-fixture.ts";
import { answersOf, transport, verifyClaim } from "./reproduce-fixture.ts";
import { basisItem, type claimOf } from "./question-fixture.ts";
import { tableOf, usedKeys, argsOf as connectArgs } from "./loose-fixture.ts";
import { answerOf, bindOf, contributorsHex } from "./connect-fixture.ts";
import { selectionOf } from "./root-fixture.ts";
import type { Call } from "./policy-fixture.ts";
import { claimOfItems, enc, hex, itemsOf, type Items6 } from "./prefer-fixture.ts";
import { at, callsOf, chooseInputs, chooseUses, entriesOf, F, I, keyOfUseOf, labOf, maskOf, SNAPSHOT, withheldKey, type Snapshot } from "./choose-fixture.ts";
import { CARD, CONVENE_SIGNED, conveneModel, DESK, EXAMPLE, keySetHex, LITERALS, PUBLISHED, SIGNED_FILE, sha } from "./convene-fixture.ts";
import { argumentSpan, calculationSide, checkCallSite, identity, itemAt, plansOf, runSide, type Side } from "./convene-sides.ts";

const HOLDINGS: Snapshot[] = ["01", "02", "03", "05", "09", "09r3", "04"];
let graph: ProgramGraph | undefined;
const GRAPH = () => (graph ??= graphOf(CONVENE_SIGNED, [DESK, CARD]));
const PLANS = plansOf(CONVENE_SIGNED);
const FILES = { convene: CONVENE_SIGNED };
const LINE = 1;
const UNIQUE = 0;
const OFFERS = 44;
const A = 45;
const PARK = 46;
const B = 47;
const CROSS = 48;
const PAIRS = 49;
const BOARD = 50;

const signedInputs = (s: Snapshot, withhold: ReadonlySet<string> = new Set()): RetainInputs & { lab: ReturnType<typeof labOf> } => {
  const lab = labOf(s, withhold);
  return {
    lab, selection: () => selectionOf(CONVENE_SIGNED, [DESK, CARD]), args: () => connectArgs(), answers: ["board"], candidates: ["eligible"],
    table: (log) => tableOf(lab, log as Call[]), assignments: bindOf(),
  };
};
const run = (s: Snapshot, withhold: ReadonlySet<string> = new Set()) => {
  const o = signedInputs(s, withhold);
  return { o, p: retain(o) };
};
function verifyOn(x: Items6 | ReturnType<typeof claimOf>, s: Snapshot, withhold: ReadonlySet<string> = new Set()) {
  const o = signedInputs(s, withhold);
  const t = transport([o.lab.C, o.lab.E, o.lab.S], ["C", "E", "S"], x.evaluation);
  const claim = "answer" in x ? claimOfItems(x) : x;
  return verifyClaim(claim, o, { rosters: t.rosters, bodies: t.bodies, held: t.held });
}
const modelAt = (s: Snapshot) => conveneModel({ ...EXAMPLE, mask: maskOf(s) });

describe("§33: ConveneSigned, rebuilt", () => {
  test("PanelSigned through 44, Desk imported, Convene's six at 45–50 with literal values: exactly convene-signed.cbor, 8,489 octets and the published pin", () => {
    assert.equal(CONVENE_SIGNED, SIGNED_FILE);
    assert.deepEqual([CONVENE_SIGNED.length / 2, sha(CONVENE_SIGNED)], PUBLISHED.signed);
    const names = arrayItems(arrayItems(CONVENE_SIGNED)[6]!).map((d) => Buffer.from(arrayItems(d)[0]!.slice(2), "hex").toString());
    assert.deepEqual(names.slice(44), ["offers", "a", "park", "b", "cross", "pairs", "board"]);
  });
});

describe("§33: every holding through Replay", () => {
  for (const s of HOLDINGS) {
    test(`${s}: §32's Answer and Candidates at mask ${maskOf(s)}; §31's uses, entries, callbacks and authentications; entered paths; calculates; verifies offline`, () => {
      const m = modelAt(s);
      const { o, p } = run(s);
      const x = itemsOf(p);
      assert.deepEqual([x.answer, x.candidates], [m.answer, m.candidates], s);
      assert.ok(p.r.outcome.ok);
      const r = p.r.outcome.run;
      const uses = chooseUses(s);
      const shared = runShared(r);
      assert.deepEqual([sharedUseCount(shared), sharedEntries(shared)], [uses.length, entriesOf(s)]);
      assert.deepEqual(usedKeys(r), uses.map((u) => keyOfUseOf(s, u)));
      assert.deepEqual(p.log as Call[], callsOf(s, o.lab));
      const chosen = retain(chooseInputs(s));
      assert.deepEqual(followLinks(p.r.record!), followLinks(chosen.r.record!), s);
      assert.equal(arrayItems(x.evaluation)[7], arrayItems(itemsOf(chosen).evaluation)[7], `${s} authentications`);
      const rs = runSide(r);
      assert.deepEqual([[A], [A, 0], [B], [B, 0]].map((path) => rs.parent(rs.instance(path)).path), [[A], [A, 0], [B], [B, 0]]);
      assert.equal(rs.call(0, PARK), null);
      const calc = calculated(x.basis, GRAPH());
      const c = calculationInstruction(calc, 0, BOARD);
      assert.ok(c.executed && c.operation === "summarize");
      assert.equal(enc(c.value), m.panel.boardHex, s);
      assert.equal(calculationInstruction(calc, 0, PARK).executed, false);
      assert.equal(verifyOn(x, s).r.ok, true);
    });
  }

  test("Answer and Candidates at 05 return exactly the model's bytes, with four entered calls", () => {
    const m = modelAt("05");
    for (const level of ["answer", "candidates"] as const) {
      const o = signedInputs("05");
      const r = runCalls(o.selection(), connectArgs(), ["board"], ["eligible"], level, false, null, tableOf(o.lab, []), bindOf(), [], () => true);
      assert.ok(r.outcome.ok);
      assert.equal(hex(resultBytes(encodeObservation(r.outcome.observation))), m[level]);
      assert.equal(traceEntries(r.diagnostic!), 4);
    }
  });
});

// ---------------------------------------------------------------------------------------------
// Both nominations, both ships and both blocks at 05

interface Rows {
  readonly side: Side;
  op(k: number): OperationRun;
  sum(k: number): SummaryRun;
  read(site: number, row: number): unknown;
}
const execRows = (r: ProgramRun): Rows => ({
  side: runSide(r),
  op: (k) => runSide(r).operation(0, k),
  sum: (k) => runSide(r).summary(0, k),
  read: (site, row) => {
    const e = runInstruction(r, site);
    assert.ok(e.executed && e.read !== null);
    return contributorsAt(e.read, row);
  },
});
const calcRows = (calc: BasisCalculation): Rows => ({
  side: calculationSide(calc),
  op: (k) => calculationSide(calc).operation(0, k),
  sum: (k) => calculationSide(calc).summary(0, k),
  read: (site, row) => {
    const c = calculationInstruction(calc, 0, site);
    assert.ok(c.executed && c.operation === "read");
    return calculationContributors(calc, c.read, row).map((u) => ({ use: u.use, row: u.row, entry: calculationUse(calc, u.use).entry }));
  },
});
const rowsOf = (standalone: string) => arrayItems(arrayItems(standalone)[4]!);
const kept05 = rowsOf(contributorsHex(["m", "p", "n"]));
const signed05 = (index: "body" | "proof") =>
  ([["E", "e"], ["S", "s"]] as const).map(([comp, y]) => {
    const rows = rowsOf(answerOf(SNAPSHOT["05"], at(comp, F(index, y))).resp);
    assert.equal(rows.length, 1);
    return rows[0]!;
  });
const bodies05 = signed05("body");
const proofs05 = signed05("proof");

/**
 * One eligible port of cross back to 44's rows, every hop asserted: the call, its port, Desk's
 * export, Card's direct relation export, both relation arguments and the operand at the root.
 * Returns the desk's root instruction.
 */
function eligibleHop(x: Rows, role: 0 | 1, label: string): number {
  const k = role === 0 ? A : B;
  assert.deepEqual(programInstruction(PLANS.convene, CROSS).operands[role], { kind: "instruction", instruction: k, label: "eligible" }, label);
  const s = x.side;
  const deskX = s.instance([k]);
  const cardX = s.instance([k, 0]);
  assert.deepEqual(programOutput(PLANS.desk, 2).operand, { kind: "instruction", instruction: 0, label: "eligible" }, label);
  assert.deepEqual(programOutput(PLANS.card, 2).operand, { kind: "parameter", parameter: 1 }, label);
  assert.deepEqual(programInstruction(PLANS.desk, 0).call!.arguments[1]!.operand, { kind: "parameter", parameter: 1 }, label);
  assert.deepEqual(programInstruction(PLANS.convene, k).call!.arguments[1]!.operand, { kind: "instruction", instruction: OFFERS, label: "rows" }, label);
  const root = s.call(0, k)!;
  const inner = s.call(deskX, 0)!;
  const offers = enc(x.op(OFFERS).result);
  for (const v of [root.ports[2]!, inner.ports[2]!, s.param(cardX, 1)!, inner.arguments[1]!, s.param(deskX, 1)!, root.arguments[1]!]) {
    assert.equal(enc(v), offers, label);
  }
  // Either input of cross is the same Set as 44's rows: a position there is a position at 44.
  assert.equal(enc(role === 0 ? x.op(CROSS).inputRow(0) : x.op(CROSS).rightRow(0)), enc(x.op(OFFERS).resultRow(0)), label);
  return k;
}

interface Reached { readonly desk: number; readonly offer: number; readonly mapping: string; readonly source: string; readonly signers: readonly string[]; readonly body: number; readonly proofs: readonly number[] }
/** Item 0 of a pair reads the left offer through a, item 1 the right offer through b; then 44 to 38, 40, 41 and 42 as §31. */
function reach(x: Rows, pair: number, item: 0 | 1, label: string): Reached {
  const kept = x.op(PAIRS).links();
  assert.ok(kept.kind === "where");
  const desk = eligibleHop(x, item, label);
  const ol = x.op(OFFERS).links();
  const sl = x.op(42).links();
  assert.ok(ol.kind === "project" && sl.kind === "match");
  const [left, right] = x.op(CROSS).pairSources(kept.kept[pair]!);
  const offer = item === 0 ? left : right;
  const pi = ol.contributors[offer]!;
  assert.equal(pi.length, 1);
  const [kk, sg] = x.op(43).pairSources(pi[0]!);
  const mapping = kept05.indexOf(arrayItems(enc(x.op(38).resultRow(kk)))[4]!);
  assert.ok(mapping >= 0);
  const h = sl.kept[sg]!;
  const proofs = x.op(42).group(sl.groups[h]!);
  const body = bodies05.indexOf(arrayItems(enc(x.op(42).inputRow(h)))[4]!);
  assert.ok(body >= 0);
  // The exact received entries: uses 25–28 read bodies and 29–32 proofs in the order E(e), S(e), E(s), S(s).
  const e = body === 0;
  const from = (use: number, entry: number) => (x.side.name === "run" ? [{ demand: e ? 0 : 3, row: 0 }] : [{ use, row: 0, entry }]);
  assert.deepEqual(x.read(40, h), e ? from(25, 13) : from(28, 24), label);
  assert.deepEqual(proofs.map((g) => x.read(41, g)), [e ? from(29, 21) : from(32, 32)], label);
  return {
    desk, offer, mapping: ["m", "p", "n"][mapping]!, source: ["e", "s"][body]!, body: h, proofs,
    signers: proofs.map((g) => {
      const proof = proofs05.indexOf(arrayItems(enc(x.op(42).rightRow(g)))[4]!);
      assert.ok(proof >= 0);
      return ["K", "L"][proof]!;
    }),
  };
}
const brief = (r: Reached) => [r.desk, r.offer, r.mapping, r.source, r.signers];

describe("§33: both nominations and both blocks at 05", () => {
  test("both nominations of K in a reach the domain and no tool row; the ships through p (b, right) then m (a, left) to e and K's proof; both blocks to n, s and L's proof; on both paths", () => {
    const { p } = run("05");
    assert.ok(p.r.outcome.ok);
    const x = itemsOf(p);
    const calc = calculated(basisItem(x.basis), GRAPH());
    const empty = run("03").p;
    assert.ok(empty.r.outcome.ok);
    for (const rows of [execRows(p.r.outcome.run), calcRows(calc)]) {
      const label = rows.side.name;
      const s = rows.side;
      // a's team: the literal Set[K,L,K]; K from items 0 and 2, both in the board's domain key.
      assert.deepEqual(programInstruction(PLANS.convene, BOARD).operands[0], { kind: "instruction", instruction: A, label: "panels" }, label);
      const team = s.items(0, A, 0)!;
      identity(team, 0, A, 0, "team", label);
      checkCallSite(team, 0, [], "set", [0, 1, 0], keySetHex(["K", "L"]), `${label} team`);
      assert.deepEqual(team.items(0, 0), [0, 2], label);
      const span = argumentSpan(PLANS.convene, FILES.convene, A, 0);
      assert.deepEqual([0, 1, 2].map((j) => itemAt(span.hex, [2, j])), [LITERALS.x, LITERALS.y, LITERALS.x], label);
      assert.deepEqual(programInstruction(PLANS.convene, A).call!.arguments[0]!.parameters, [], `${label} no parameter`);
      // The same links whatever the tools hold: 03 has no offer at all.
      const none: ItemInspection<"call"> = runSide(empty.r.outcome.run).items(0, A, 0)!;
      assert.deepEqual([none.elements(0), enc(none.collection(0)!)], [team.elements(0), enc(team.collection(0)!)], label);
      // Desk copies it: zero sites.
      assert.equal(s.items(s.instance([A]), 0, 0)!.count, 0, label);
      const board = rows.sum(BOARD);
      assert.equal(board.domainSize, 1, label);
      const line = [0, 1].map((i) => board.listProducer(0, LINE, i));
      assert.deepEqual(line, [2, 0], label);
      // The first ship is pair 2's B: its right item through b.eligible to p; the second is pair 0's A through a to m.
      assert.deepEqual(line.map((pair) => inspectReducer(board, pair, LINE)!.items(0, 1)), [[1], [0]], label);
      const ships = line.map((pair) => inspectReducer(board, pair, LINE)!.items(0, 1).map((j) => brief(reach(rows, pair, j as 0 | 1, label))));
      assert.deepEqual(ships, [[[B, 2, "p", "e", ["K"]]], [[A, 0, "m", "e", ["K"]]]], label);
      const blocks = line.map((pair) => inspectReducer(board, pair, LINE)!.items(0, 0).map((j) => brief(reach(rows, pair, j as 0 | 1, label))));
      assert.deepEqual(blocks, [[[A, 1, "n", "s", ["L"]]], [[B, 1, "n", "s", ["L"]]]], label);
      // Both ships share e's body and K's single proof.
      const r0 = reach(rows, 2, 1, label);
      const r1 = reach(rows, 0, 0, label);
      assert.deepEqual([r0.body, r0.proofs], [r1.body, r1.proofs], label);
      assert.deepEqual(board.producers(0, UNIQUE, 0), [0, 2], label);
    }
  });
});

describe("§33: withheld deliveries", () => {
  test("01: each withheld delivery gives incomplete at 11 or 41 before the first call; no call is entered; the original report fails verification without it", () => {
    const x = itemsOf(run("01").p);
    assert.equal(x.answer, modelAt("01").answer);
    for (const [key, site] of [[withheldKey("01", "C", I("n")), 11], [withheldKey("01", "S", F("proof", "e")), 41]] as const) {
      const w = new Set([key]);
      const { p } = run("01", w);
      assert.ok(!p.r.outcome.ok);
      assert.deepEqual([p.r.outcome.reason, JSON.stringify(p.r.outcome.site)], ["incomplete", JSON.stringify([["instructions", site]])]);
      const o = signedInputs("01", w);
      const c = runCalls(o.selection(), connectArgs(), ["board"], ["eligible"], "replay", false, null, tableOf(o.lab, []), bindOf(), [], () => true);
      assert.ok(!c.outcome.ok);
      assert.equal(traceEntries(c.diagnostic!), 0, `site ${site}: no call entered`);
      assert.equal(verifyOn(x, "01", w).r.ok, false, `site ${site}`);
    }
    const verified = verifyOn(x, "01");
    assert.equal(verified.r.ok, true);
    assert.deepEqual(answersOf(verified.log).slice(-4), [17, 27, 18, 28]);
  });
});
