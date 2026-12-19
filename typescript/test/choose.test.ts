// Slice 3.50 (docs/alg2/3-50-ordered-choices.md), evidence 2: Choose of vectors/alg2/replay.md §25, the
// Engineering-first choice of pressure test 1. The hand model of ./choose-fixture.ts derives each
// row of §25's table from the case data before any witness call; the expected Answer and Candidates
// of each run are Prefer's at the same mask and preference, which ./prefer.test.ts checks against the
// published digests. Every run is retained at Replay, its Basis calculated after the bytes travel,
// and verified offline on the recipient's own holdings with every original route closed.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { basisRequest } from "../src/basis.ts";
import { calculationContributors, calculationInstruction, calculationUse } from "../src/calculation.ts";
import { runCalls } from "../src/calls.ts";
import { encodeObservation, resultBytes } from "../src/result.ts";
import { answerOf, bindOf } from "./connect-fixture.ts";
import { answerItem, candidatesItem, field } from "./result-fixture.ts";
import { basisItem } from "./question-fixture.ts";
import { runInstruction, runShared, type ProgramGraph } from "../src/program.ts";
import { sharedEntries, sharedUseCount } from "../src/shared.ts";
import { contributorsAt } from "../src/strict.ts";
import { calculated } from "./calculation-fixture.ts";
import { graphOf } from "./restrictions-helpers.ts";
import { retain } from "./retain-fixture.ts";
import { answersOf, transport, verifyClaim } from "./reproduce-fixture.ts";
import { tableOf, usedKeys } from "./loose-fixture.ts";
import type { Call } from "./policy-fixture.ts";
import { claimOfItems, enc, hex, itemsOf, K, L, model, offersHex, REFS, tx, type Items6, type Pref } from "./prefer-fixture.ts";
import {
  at, callsOf, chooseArgs, chooseInputs, chooseUses, CHOOSE, CHOOSE_BYTES, CHOOSE_FILE, CHOOSE_OCTETS, CHOOSE_PIN, connectName, entriesOf, F, I, keyOfUseOf, maskOf,
  offersOf, sha, SNAPSHOT, sourcesOf, withheldKey, type Snapshot,
} from "./choose-fixture.ts";

/** §25's table: Refs at 40 and 41, uses, entries, §24 mask, winner for K. */
const TABLE: Record<Exclude<Snapshot, "04">, readonly [string, number, number, number, string | null]> = {
  "01": ["e,s", 29, 29, 3, "m"],
  "02": ["e", 25, 23, 1, "m"],
  "03": ["", 19, 15, 0, null],
  "05": ["e,s", 33, 33, 7, "m"],
  "09": ["s", 35, 35, 2, "n"],
  "09r3": ["e,s", 37, 33, 2, "n"],
};
let graph: ProgramGraph | undefined;
const GRAPH = () => (graph ??= graphOf(CHOOSE, []));

/** Build both result records from the §24 rows without executing either program. */
function expectedResults(s: Snapshot, pref: Pref) {
  const m = model({ requests: ["t"], offers: offersOf(s), pref });
  const choice = [field("choice", m.choiceHex)];
  return {
    board: m.board[0]!, boardHex: m.boardHex,
    answer: answerItem(choice),
    candidates: candidatesItem(choice, [field("board", m.boardHex), field("eligible", offersHex(m.offers))]),
  };
}

function run(s: Snapshot, pref: Pref = "K", withhold: ReadonlySet<string> = new Set()) {
  const o = chooseInputs(s, pref, withhold);
  return { o, p: retain(o) };
}
function verifyOn(x: Items6, s: Snapshot, pref: Pref = "K", withhold: ReadonlySet<string> = new Set()) {
  const o = chooseInputs(s, pref, withhold);
  const t = transport([o.lab.C, o.lab.E, o.lab.S], ["C", "E", "S"], x.evaluation);
  return verifyClaim(claimOfItems(x), o, { rosters: t.rosters, bodies: t.bodies, held: t.held });
}

describe("§25: Choose, rebuilt", () => {
  test("Connect through 38, preferred and 39–46: exactly choose.cbor, 6,977 octets and the published pin", () => {
    assert.deepEqual([CHOOSE_BYTES.length, sha(CHOOSE_FILE)], [CHOOSE_OCTETS, CHOOSE_PIN]);
    assert.equal(CHOOSE, CHOOSE_FILE);
  });
  test("the hand model gives §25's table", () => {
    for (const [s, [refs, uses, entries, mask, winner]] of Object.entries(TABLE) as [Exclude<Snapshot, "04">, (typeof TABLE)["01"]][]) {
      assert.equal(sourcesOf(s).join(","), refs, s);
      assert.deepEqual([chooseUses(s).length, entriesOf(s), maskOf(s)], [uses, entries, mask], s);
      const w = model({ requests: ["t"], offers: offersOf(s), pref: "K" }).board[0]!.winner;
      assert.equal(w === null ? null : offersOf(s)[w]!.mapping, winner, s);
    }
    // The co-signature edit of 01: neither proof authorizes e; only n remains.
    assert.deepEqual([sourcesOf("04").join(","), maskOf("04")], ["e,s", 2]);
  });
});

describe("§25: every snapshot through Replay", () => {
  const cases: [Snapshot, Pref][] = [["01", "K"], ["02", "K"], ["03", "K"], ["05", "K"], ["09", "K"], ["09r3", "K"], ["04", "K"], ["05", "L"], ["05", "J"]];
  for (const [s, pref] of cases) {
    test(`${s} with ${pref}: §24's Answer and Candidates at mask ${maskOf(s)}; the demanded uses; the Basis calculates; verifies offline`, () => {
      const want = expectedResults(s, pref);
      const { o, p } = run(s, pref);
      const x = itemsOf(p);
      assert.deepEqual([x.answer, x.candidates], [want.answer, want.candidates], `${s} ${pref}`);
      assert.ok(p.r.outcome.ok);
      const r = p.r.outcome.run;
      // The demands: every use in order, the entries and the callbacks, from the holdings alone.
      const uses = chooseUses(s);
      const shared = runShared(r);
      assert.deepEqual([sharedUseCount(shared), sharedEntries(shared)], [uses.length, entriesOf(s)]);
      assert.deepEqual(usedKeys(r), uses.map((u) => keyOfUseOf(s, u)));
      assert.deepEqual(p.log as Call[], callsOf(s, o.lab));
      // Board on execution and on the calculation of the transported Basis.
      const b = runInstruction(r, 45);
      assert.ok(b.executed && b.summary !== null);
      assert.equal(enc(b.value), want.boardHex);
      const calc = calculated(x.basis, GRAPH());
      const cb = calculationInstruction(calc, 0, 45);
      assert.ok(cb.executed && cb.operation === "summarize");
      for (const sr of [b.summary, cb.run]) {
        assert.deepEqual([sr.ordering(0, 0), sr.winner(0, 0), sr.ordering(0, 1), sr.ordering(0, 2)],
          [want.board.ordered, want.board.winner, want.board.ordered, want.board.group]);
      }
      assert.equal(verifyOn(x, s, pref).r.ok, true);
    });
  }

  test("05 with K: both ship positions trace to m and p, to e, to K's author proof and to E's actual component rows", () => {
    const { p } = run("05");
    assert.ok(p.r.outcome.ok);
    const r = p.r.outcome.run;
    const board = runInstruction(r, 45);
    const offers = runInstruction(r, 44);
    const paired = runInstruction(r, 43);
    const signedI = runInstruction(r, 42);
    const bodies = runInstruction(r, 40);
    const marks = runInstruction(r, 41);
    const kept = runInstruction(r, 38);
    assert.ok(board.executed && offers.executed && paired.executed && signedI.executed && bodies.executed && marks.executed && kept.executed);
    assert.deepEqual([connectName(38), board.summary!.ordering(0, 1)], [tx("kept"), [0, 2, 1]]);
    const trace = (listPos: number) => {
      const o = board.summary!.listProducer(0, 1, listPos);
      const ol = offers.operation!.links();
      assert.ok(ol.kind === "project");
      const [pi] = ol.contributors[o]!;
      const [k, sg] = paired.operation!.pairSources(pi!);
      const keptRow = enc(kept.operation!.resultRow(k));
      const sl = signedI.operation!.links();
      assert.ok(sl.kind === "match");
      const bodyRow = sl.kept[sg]!;
      const group = signedI.operation!.group(sl.groups[bodyRow]!);
      return {
        o, keptRow, bodyRow, witnesses: group, bodyFrom: contributorsAt(bodies.read!, bodyRow), proofFrom: group.map((g) => contributorsAt(marks.read!, g)),
        author: enc(signedI.operation!.inputRow(bodyRow)), signer: group.map((g) => enc(signedI.operation!.rightRow(g))),
      };
    };
    const first = trace(0);
    const second = trace(1);
    // Offers m (0) and p (2); both from the one body of e, read from E (demand of the E column) with one witness proof by K.
    assert.deepEqual([first.o, second.o], [0, 2]);
    assert.notEqual(first.keptRow, second.keptRow);
    assert.equal(first.bodyRow, second.bodyRow);
    assert.deepEqual(first.witnesses, second.witnesses);
    assert.equal(first.witnesses.length, 1);
    // The kept rows name m and p respectively, both with source e.
    assert.ok(first.keptRow.includes(REFS.m!) && first.keptRow.includes(REFS.e!) && !first.keptRow.includes(REFS.p!));
    assert.ok(second.keptRow.includes(REFS.p!) && second.keptRow.includes(REFS.e!));
    // One component row each: tools position 0 is E, its row 0 holds e's header and K's proof.
    assert.deepEqual(first.bodyFrom, [{ demand: 0, row: 0 }]);
    assert.deepEqual(first.proofFrom, [[{ demand: 0, row: 0 }]]);
    // The verified author of e's header and the signer of its witness proof are both K.
    assert.ok(first.author.includes(REFS.e!) && first.author.includes(K));
    assert.ok(first.signer[0]!.includes(K) && !first.signer[0]!.includes(L));
  });

  test("05 after transport: each ship follows its own mapping back to E’s header and proof of e", () => {
    const basis = basisItem(itemsOf(run("05").p).basis);
    const calc = calculated(basis, GRAPH());
    const atSite = (i: number) => calculationInstruction(calc, 0, i);
    const board = atSite(45), offers = atSite(44), paired = atSite(43), signed = atSite(42), kept = atSite(38);
    assert.ok(board.executed && board.operation === "summarize");
    assert.ok(offers.executed && offers.operation === "project");
    assert.ok(paired.executed && paired.operation === "join");
    assert.ok(signed.executed && signed.operation === "match");
    assert.ok(kept.executed && kept.operation === "match");
    const projected = offers.run.links(), matched = signed.run.links();
    assert.ok(projected.kind === "project" && matched.kind === "match");
    // The 25 earlier uses leave body(e) at 25 and proof(e) at 29. In the table C has
    // 13 entries. E has two body, three incoming and three pointers entries before proof.
    ["m", "p"].forEach((mapping, pos) => {
      const offer = board.run.listProducer(0, 1, pos);
      const producers = projected.contributors[offer]!;
      assert.equal(producers.length, 1);
      const [k, a] = paired.run.pairSources(producers[0]!);
      assert.equal(k, pos);
      assert.ok(enc(kept.run.resultRow(k)).includes(REFS[mapping]!));
      const h = matched.kept[a]!;
      const proofs = signed.run.group(matched.groups[h]!);
      assert.equal(proofs.length, 1);
      checkRead(40, "body", h, 25, 13);
      checkRead(41, "proof", proofs[0]!, 29, 21);
    });
    function checkRead(site: number, index: "body" | "proof", row: number, use: number, entry: number) {
      const read = atSite(site);
      assert.ok(read.executed && read.operation === "read");
      assert.deepEqual(calculationContributors(calc, read.read, row), [{ use, row: 0 }]);
      const source = calculationUse(calc, use);
      assert.deepEqual([source.read, source.member, source.entry], [read.read, 0, entry]);
      const q = basisRequest(basis, source.entry);
      assert.deepEqual([q.name, q.index], ["E", index]);
      assert.ok(q.response.form === "rows");
      assert.equal(enc(q.response.rows), answerOf(SNAPSHOT["05"], at("E", F(index, "e"))).resp);
    }
  });

  test("05 at Answer and Candidates returns exactly the selected projection for each preference", () => {
    for (const pref of ["K", "L", "J"] as const) {
      const expected = expectedResults("05", pref);
      for (const level of ["answer", "candidates"] as const) {
        const o = chooseInputs("05", pref);
        const r = runCalls(o.selection(), chooseArgs(pref), ["choice"], ["board", "eligible"], level, false, null,
          tableOf(o.lab, []), bindOf(), [], () => true);
        assert.ok(r.outcome.ok);
        assert.equal(hex(resultBytes(encodeObservation(r.outcome.observation))), expected[level]);
      }
    }
  });

  test("09 at E revision 03: e reaches 40 and 41 but its completed empty proof answer leaves no author proof; four entries are reused", () => {
    const { p } = run("09r3");
    assert.ok(p.r.outcome.ok);
    const shared = runShared(p.r.outcome.run);
    assert.deepEqual([sharedUseCount(shared), sharedEntries(shared)], [37, 33]);
    const keys = usedKeys(p.r.outcome.run);
    const before = keys.slice(0, keys.length - 8);
    const reused = keys.slice(keys.length - 8).filter((k) => before.includes(k));
    assert.deepEqual(reused.sort(), [at("E", F("body", "e")), at("S", F("body", "e")), at("E", F("proof", "e")), at("S", F("proof", "e"))]
      .map((a) => keyOfUseOf("09r3", { site: 0, ask: a })).sort());
    const signedI = runInstruction(p.r.outcome.run, 42);
    assert.ok(signedI.executed);
    // Only s's body survives 42.
    assert.equal(signedI.operation!.resultSize, 1);
  });
});

describe("§25: withheld deliveries", () => {
  test("01 with K: n's incoming negates answer in C gives incomplete at instructions[11]; S's proof miss for e at instructions[41]", () => {
    const x = itemsOf(run("01").p);
    for (const [key, site] of [
      [withheldKey("01", "C", I("n")), 11],
      [withheldKey("01", "S", F("proof", "e")), 41],
    ] as const) {
      const w = new Set([key]);
      const { p } = run("01", "K", w);
      assert.ok(!p.r.outcome.ok);
      assert.deepEqual([p.r.outcome.reason, JSON.stringify(p.r.outcome.site)], ["incomplete", JSON.stringify([["instructions", site]])]);
      assert.equal(p.r.record, null);
      // The original report fails verification with that delivery withheld, and verifies without it.
      assert.equal(verifyOn(x, "01", "K", w).r.ok, false, `site ${site}`);
    }
    const verified = verifyOn(x, "01");
    assert.equal(verified.r.ok, true);
    // C contributes nine entries. E and S contribute ten each, with proof(e), proof(s) last.
    // Both empty proof answers must come from the recipient, including S’s miss at position 27.
    assert.deepEqual(answersOf(verified.log).slice(-4), [17, 27, 18, 28]);
  });
});
