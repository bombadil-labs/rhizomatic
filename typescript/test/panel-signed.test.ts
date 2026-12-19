// Slice 3.53 (docs/alg2/3-53-panel-items.md), evidence 2: PanelSigned of vectors/alg2/replay.md
// §31. The hand model of ./choose-fixture.ts derives each holding's mask, uses, entries and callbacks
// from the case data before any witness call; the expected Answer and Candidates of each run are
// §30 variant 0's at that mask from the hand model of ./panel-fixture.ts, which ./panel.test.ts
// checks against the published digests. Every run is retained at Replay, its Basis calculated after
// the bytes travel, and verified offline on the recipient's own holdings with every original route
// closed.
//
// The trace at 05 (hand, recorded for the later Rust export). Offers at 44 are m, n, p in typed
// order (§24). The where at 46 keeps the pairs (m,n), (m,p), (n,p) at offers (0,1), (0,2), (1,2).
// board at 48 orders {L}, {K}, {K,L}. The mixed row's line takes pair 2 then pair 0 (§30); in each
// D = {block,ship} block is element 0 and ship element 1. Pair 2 is (n,p) with A = block (left, n)
// and B = ship (right, p); pair 0 is (m,n) with A = ship (left, m) and B = block (right, n). So the
// first D's block comes from item 0 (n) and its ship from item 1 (p); the second D's block from
// item 1 (n) and its ship from item 0 (m). unique's D has producers [0, 2] with the same items. H
// in the {K} row is pair 1 (m,p), ship from both items: m and p. The mixed grouping key {K,L}: at
// pair 0 U (left, m) supplies K at element 0 and V (right, n) supplies L at element 1; at pair 2
// U (left, n) supplies L and V (right, p) supplies K. Each offer projects one paired row (43)
// joining one kept contributor (38) to one signed body (42): m and p reach the same body of e and
// its single proof by K; n reaches s and L's proof. The panels literals have no row at all.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { calculationContributors, calculationInstruction, calculationUse, type BasisCalculation } from "../src/calculation.ts";
import { runCalls } from "../src/calls.ts";
import { encodeObservation, resultBytes } from "../src/result.ts";
import { runInstruction, runShared, type ProgramGraph, type ProgramRun } from "../src/program.ts";
import { sharedEntries, sharedUseCount } from "../src/shared.ts";
import { contributorsAt } from "../src/strict.ts";
import { inspectGrouping, inspectReducer, inspectValues, type OperationRun, type SummaryRun, type ValuesRun } from "../src/value.ts";
import { calculated, stage } from "./calculation-fixture.ts";
import { graphOf } from "./restrictions-helpers.ts";
import { arrayItems, followLinks, retain, type RetainInputs } from "./retain-fixture.ts";
import { answersOf, transport, verifyClaim } from "./reproduce-fixture.ts";
import { basisItem, claimOf } from "./question-fixture.ts";
import { tableOf, usedKeys, argsOf as connectArgs } from "./loose-fixture.ts";
import { answerOf, bindOf, contributorsHex } from "./connect-fixture.ts";
import { split } from "./result-fixture.ts";
import { selectionOf } from "./root-fixture.ts";
import type { Call } from "./policy-fixture.ts";
import { ar, claimOfItems, enc, hex, itemsOf, type Items6 } from "./prefer-fixture.ts";
import {
  at, callsOf, chooseInputs, chooseUses, entriesOf, F, I, keyOfUseOf, labOf, maskOf, SNAPSHOT, withheldKey, type Snapshot,
} from "./choose-fixture.ts";
import { model, sha, SIGNED, SIGNED_BYTES, SIGNED_FILE, SIGNED_OCTETS, SIGNED_PIN } from "./panel-fixture.ts";

/** §27's seven holdings, §30's masks, and the pairs (by mapping) that survive. */
const TABLE: Record<Snapshot, readonly [number, string]> = {
  "01": [3, "m,n"],
  "02": [1, ""],
  "03": [0, ""],
  "05": [7, "m,n m,p n,p"],
  "09": [2, ""],
  "09r3": [2, ""],
  "04": [2, ""],
};
let graph: ProgramGraph | undefined;
const GRAPH = () => (graph ??= graphOf(SIGNED, []));
const LINE = 1;
const UNIQUE = 0;

const signedInputs = (s: Snapshot, withhold: ReadonlySet<string> = new Set()): RetainInputs & { lab: ReturnType<typeof labOf> } => {
  const lab = labOf(s, withhold);
  return {
    lab, selection: () => selectionOf(SIGNED, []), args: () => connectArgs(), answers: ["board"], candidates: ["eligible"],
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

describe("§31: PanelSigned, rebuilt", () => {
  test("CompareSigned through 44, then Panel variant 0's four on offers.rows: exactly panel-signed.cbor, 7,372 octets and the published pin", () => {
    assert.deepEqual([SIGNED_BYTES.length, sha(SIGNED_FILE)], [SIGNED_OCTETS, SIGNED_PIN]);
    assert.equal(SIGNED, SIGNED_FILE);
    const names = arrayItems(arrayItems(SIGNED)[6]!).map((d) => arrayItems(d)[0]);
    assert.equal(names.length, 49);
    assert.deepEqual(names.slice(44).map((n) => Buffer.from(n!.slice(2), "hex").toString()), ["offers", "cross", "pairs", "panels", "board"]);
  });
  test("the hand models give each holding's mask and surviving pairs", () => {
    for (const [s, [mask, pairs]] of Object.entries(TABLE) as [Snapshot, (typeof TABLE)["01"]][]) {
      assert.equal(maskOf(s), mask, s);
      const m = model(mask);
      assert.equal(m.pairs.map((p) => `${m.offers[p.left]!.mapping},${m.offers[p.right]!.mapping}`).join(" "), pairs, s);
    }
  });
});

describe("§31: every holding through Replay", () => {
  for (const s of Object.keys(TABLE) as Snapshot[]) {
    test(`${s}: §30's Answer and Candidates at mask ${maskOf(s)}; §25's uses, entries, callbacks and authentications; the Basis calculates; verifies offline`, () => {
      const m = model(maskOf(s));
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
      // The same authentications and occurrences as Choose on the same holdings.
      const chosen = retain(chooseInputs(s));
      assert.deepEqual(followLinks(p.r.record!), followLinks(chosen.r.record!), s);
      assert.equal(arrayItems(x.evaluation)[7], arrayItems(itemsOf(chosen).evaluation)[7], `${s} authentications`);
      const calc = calculated(x.basis, GRAPH());
      const c = calculationInstruction(calc, 0, 48);
      const e = runInstruction(r, 48);
      assert.ok(c.executed && c.operation === "summarize" && e.executed && e.summary !== null);
      assert.equal(enc(c.value), enc(e.summary.result), s);
      assert.equal(enc(c.value), m.boardHex, s);
      assert.equal(verifyOn(x, s).r.ok, true);
    });
  }

  test("Answer and Candidates at 05 return exactly the model's bytes", () => {
    const m = model(7);
    for (const level of ["answer", "candidates"] as const) {
      const o = signedInputs("05");
      const r = runCalls(o.selection(), connectArgs(), ["board"], ["eligible"], level, false, null, tableOf(o.lab, []), bindOf(), [], () => true);
      assert.ok(r.outcome.ok);
      assert.equal(hex(resultBytes(encodeObservation(r.outcome.observation))), m[level]);
    }
  });
});

// ---------------------------------------------------------------------------------------------
// Both blocks at 05

interface Sites {
  path: "run" | "Basis";
  op(k: number): OperationRun;
  vals(k: number): ValuesRun;
  sum(k: number): SummaryRun;
  read(site: number, row: number): unknown;
}
const execSites = (r: ProgramRun): Sites => ({
  path: "run",
  op: (k) => {
    const e = runInstruction(r, k);
    assert.ok(e.executed && e.operation !== null);
    return e.operation;
  },
  vals: (k) => {
    const e = runInstruction(r, k);
    assert.ok(e.executed && e.values !== null);
    return e.values;
  },
  sum: (k) => {
    const e = runInstruction(r, k);
    assert.ok(e.executed && e.summary !== null);
    return e.summary;
  },
  read: (site, row) => {
    const e = runInstruction(r, site);
    assert.ok(e.executed && e.read !== null);
    return contributorsAt(e.read, row);
  },
});
const calcSites = (calc: BasisCalculation): Sites => ({
  path: "Basis",
  op: (k) => {
    const c = calculationInstruction(calc, 0, k);
    assert.ok(c.executed && (c.operation === "project" || c.operation === "join" || c.operation === "match" || c.operation === "where"));
    return c.run;
  },
  vals: (k) => {
    const c = calculationInstruction(calc, 0, k);
    assert.ok(c.executed && c.operation === "values");
    return c.run;
  },
  sum: (k) => {
    const c = calculationInstruction(calc, 0, k);
    assert.ok(c.executed && c.operation === "summarize");
    return c.run;
  },
  read: (site, row) => {
    const c = calculationInstruction(calc, 0, site);
    assert.ok(c.executed && c.operation === "read");
    return calculationContributors(calc, c.read, row).map((u) => ({ use: u.use, row: u.row, entry: calculationUse(calc, u.use).entry }));
  },
});
// Compare entire row payloads. A Ref or key appearing elsewhere in a row is insufficient.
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

interface Reached {
  readonly offer: number;
  readonly mapping: string;
  readonly source: string;
  readonly body: number;
  readonly proofs: readonly number[];
  readonly signers: readonly string[];
  readonly bodyFrom: unknown;
  readonly proofFrom: readonly unknown[];
}
/** One side of one pair at 46: item 0 reads the left offer and item 1 the right, through the join at 45 to the offer at 44 and on to 38, 40, 41 and 42. */
function reach(x: Sites, pair: number, item: number): Reached {
  const kept = x.op(46).links();
  assert.ok(kept.kind === "where");
  const ol = x.op(44).links();
  const sl = x.op(42).links();
  assert.ok(ol.kind === "project" && sl.kind === "match");
  const [left, right] = x.op(45).pairSources(kept.kept[pair]!);
  const offer = item === 0 ? left : right;
  const pi = ol.contributors[offer]!;
  assert.equal(pi.length, 1);
  const [kk, sg] = x.op(43).pairSources(pi[0]!);
  // The whole row of 38: the kept contributor, compared entire.
  const mapping = kept05.indexOf(arrayItems(enc(x.op(38).resultRow(kk)))[4]!);
  assert.ok(mapping >= 0);
  const h = sl.kept[sg]!;
  const proofs = x.op(42).group(sl.groups[h]!);
  const body = bodies05.indexOf(arrayItems(enc(x.op(42).inputRow(h)))[4]!);
  assert.ok(body >= 0);
  // Check each path, including grouping keys and every contributor to unique.
  // Uses 25–28 read bodies and 29–32 proofs in the order E(e), S(e), E(s), S(s).
  const bodyFrom = x.read(40, h);
  const proofFrom = proofs.map((g) => x.read(41, g));
  const e = body === 0;
  const from = (use: number, entry: number) =>
    x.path === "run" ? [{ demand: e ? 0 : 3, row: 0 }] : [{ use, row: 0, entry }];
  assert.deepEqual(bodyFrom, e ? from(25, 13) : from(28, 24), x.path);
  assert.deepEqual(proofFrom, [e ? from(29, 21) : from(32, 32)], x.path);
  return {
    offer, mapping: ["m", "p", "n"][mapping]!, source: ["e", "s"][body]!, body: h, proofs,
    signers: proofs.map((g) => {
      const proof = proofs05.indexOf(arrayItems(enc(x.op(42).rightRow(g)))[4]!);
      assert.ok(proof >= 0);
      return ["K", "L"][proof]!;
    }),
    bodyFrom, proofFrom,
  };
}
const brief = (r: Reached) => [r.offer, r.mapping, r.source, r.signers];
/** The items of one element of a reducer value of one pair, each reached. */
const valueItems = (x: Sites, pair: number, reducer: number, element: number) =>
  inspectReducer(x.sum(48), pair, reducer)!.items(0, element).map((j) => reach(x, pair, j));
/** The items of one element of a pair's grouping key, each reached. */
const keyItems = (x: Sites, pair: number, element: number) => inspectGrouping(x.sum(48), pair).items(0, element).map((j) => reach(x, pair, j));

describe("§31: both blocks lead to one assertion at 05", () => {
  test("both copies of D in line and both contributors to unique's D: block to n, s and L's proof; ships through p then m to e and K's same proof; H through m and p; on execution and after transport", () => {
    const { p } = run("05");
    assert.ok(p.r.outcome.ok);
    const x = itemsOf(p);
    const calc = calculated(basisItem(x.basis), GRAPH());
    for (const [label, s] of [["run", execSites(p.r.outcome.run)], ["Basis", calcSites(calc)]] as const) {
      const board = s.sum(48);
      // {L}, {K}, {K,L}: the mixed row is 2, the {K} row 1.
      assert.deepEqual([board.request(1), board.request(2)], [0, 1], label);
      const line = [0, 1].map((i) => board.listProducer(2, LINE, i));
      assert.deepEqual(line, [2, 0], label);
      // Block (element 0) of each D in list order, then ship (element 1).
      const blocks = line.map((pair) => valueItems(s, pair, LINE, 0));
      const ships = line.map((pair) => valueItems(s, pair, LINE, 1));
      assert.deepEqual(blocks.map((b) => b.map(brief)), [[[1, "n", "s", ["L"]]], [[1, "n", "s", ["L"]]]], label);
      assert.deepEqual(ships.map((b) => b.map(brief)), [[[2, "p", "e", ["K"]]], [[0, "m", "e", ["K"]]]], label);
      // The items themselves: block is item 0 of pair 2 and item 1 of pair 0.
      assert.deepEqual(line.map((pair) => inspectReducer(board, pair, LINE)!.items(0, 0)), [[0], [1]], label);
      // The same body and the same single proof behind both ships; a different body behind block.
      assert.equal(ships[0]![0]!.body, ships[1]![0]!.body, label);
      assert.deepEqual(ships[0]![0]!.proofs, ships[1]![0]!.proofs, label);
      assert.deepEqual(ships[0]![0]!.bodyFrom, ships[1]![0]!.bodyFrom, label);
      assert.deepEqual(ships[0]![0]!.proofFrom, ships[1]![0]!.proofFrom, label);
      assert.notEqual(blocks[0]![0]!.body, ships[0]![0]!.body, label);
      // unique's D: both producers, and in each the block and ship items.
      assert.deepEqual(board.producers(2, UNIQUE, 0), [0, 2], label);
      const u = [0, 2].map((pair) => [0, 1].map((e) => valueItems(s, pair, UNIQUE, e).map(brief)));
      assert.deepEqual(u, [
        [[[1, "n", "s", ["L"]]], [[0, "m", "e", ["K"]]]],
        [[[1, "n", "s", ["L"]]], [[2, "p", "e", ["K"]]]],
      ], label);
      // H: the {K} row's single position and unique element come from pair 1, ship from both items: m and p.
      assert.deepEqual([board.listProducer(1, LINE, 0), board.producers(1, UNIQUE, 0)], [1, [1]], label);
      for (const reducer of [LINE, UNIQUE]) {
        assert.deepEqual(valueItems(s, 1, reducer, 0).map(brief), [[0, "m", "e", ["K"]], [2, "p", "e", ["K"]]], `${label} H ${reducer}`);
      }
    }
  });

  test("the mixed grouping key: K from U at pair 0 (m) and V at pair 2 (p), both to e and K's proof; L from V at pair 0 and U at pair 2, both to n, s and L's proof; the panels literals have no tool evidence", () => {
    const { p } = run("05");
    assert.ok(p.r.outcome.ok);
    const x = itemsOf(p);
    const calc = calculated(basisItem(x.basis), GRAPH());
    for (const [label, s] of [["run", execSites(p.r.outcome.run)], ["Basis", calcSites(calc)]] as const) {
      const board = s.sum(48);
      assert.deepEqual(board.group(2), [0, 2], label);
      assert.deepEqual([0, 2].map((pair) => inspectGrouping(board, pair).elements(0)), [[0, 1], [1, 0]], label);
      const k = [0, 2].map((pair) => keyItems(s, pair, 0).map(brief));
      const l = [0, 2].map((pair) => keyItems(s, pair, 1).map(brief));
      assert.deepEqual(k, [[[0, "m", "e", ["K"]]], [[2, "p", "e", ["K"]]]], label);
      assert.deepEqual(l, [[[1, "n", "s", ["L"]]], [[1, "n", "s", ["L"]]]], label);
      // The {K} key of pair 1: both items, through m and p.
      assert.deepEqual(keyItems(s, 1, 0).map(brief), [[0, "m", "e", ["K"]], [2, "p", "e", ["K"]]], label);
      // The panels expressions have no current row: each key there is a written literal, with the
      // same collection and links whatever the tools hold (03 has no offer at all).
      const panels = s.vals(47);
      const empty = run("03").p;
      assert.ok(empty.r.outcome.ok);
      const none = execSites(empty.r.outcome.run).vals(47);
      assert.equal(enc(panels.result), enc(none.result), label);
      for (let e = 0; e < panels.expressions; e += 1) {
        const ins = inspectValues(panels, e);
        const other = inspectValues(none, e);
        assert.deepEqual([ins.count, ins.site(0).reached, ins.elements(0)], [1, true, other.elements(0)], label);
        assert.equal(enc(ins.collection(0)!), enc(other.collection(0)!), label);
      }
    }
  });
});

// ---------------------------------------------------------------------------------------------
// Withheld deliveries

describe("§31: withheld deliveries", () => {
  test("01: each withheld delivery of §25 gives incomplete at 11 or 41; the original report fails verification without it", () => {
    const x = itemsOf(run("01").p);
    assert.equal(x.answer, model(3).answer);
    for (const [key, site] of [[withheldKey("01", "C", I("n")), 11], [withheldKey("01", "S", F("proof", "e")), 41]] as const) {
      const w = new Set([key]);
      const { p } = run("01", w);
      assert.ok(!p.r.outcome.ok);
      assert.deepEqual([p.r.outcome.reason, JSON.stringify(p.r.outcome.site)], ["incomplete", JSON.stringify([["instructions", site]])]);
      assert.equal(verifyOn(x, "01", w).r.ok, false, `site ${site}`);
    }
    const verified = verifyOn(x, "01");
    assert.equal(verified.r.ok, true);
    assert.deepEqual(answersOf(verified.log).slice(-4), [17, 27, 18, 28]);
  });

  test("05: the mixed line with one D removed, kept canonical, fails calculation and verification under a new address", () => {
    const x = itemsOf(run("05").p);
    const m = model(7);
    const items = arrayItems(x.basis);
    const [type] = arrayItems(items[10]!);
    const withBoard = (h: string) => {
      const copy = items.slice();
      copy[10] = ar(type!, ar(split(h)[1]));
      return ar(...copy);
    };
    assert.equal(withBoard(m.boardHex), x.basis);
    // At mask 3 the mixed row has line [D] and count 1: a different, canonical board.
    const edited = withBoard(model(3).boardHex);
    assert.equal(stage(edited, GRAPH()), "fail");
    const claim = claimOf(x.evaluation, edited, x.invocation);
    assert.notEqual(sha(claim.replay), sha(x.replay));
    assert.equal(verifyOn(claim, "05").r.ok, false);
  });
});
