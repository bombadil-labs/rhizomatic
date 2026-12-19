// Slice 3.52 (docs/alg2/3-52-collection-items.md), evidence 2: CompareSigned of vectors/alg2/replay.md
// §29. The hand model of ./choose-fixture.ts derives each snapshot's mask, uses, entries and callbacks
// from the case data before any witness call; the expected Answer and Candidates of each run are §28
// variant 0's at that mask from the hand model of ./compare-fixture.ts, which ./compare.test.ts checks
// against the published digests. Every run is retained at Replay, its Basis calculated after the
// bytes travel, and verified offline on the recipient's own holdings with every original route
// closed.
//
// The trace at 05 (hand). Offers at 44 are m, n, p in typed order (§24). The where at 46 keeps the
// pairs (m,n), (m,p), (n,p) at offers (0,1), (0,2), (1,2). ordered row 2 is [ship,ship] from pair 1,
// items L and R: offers 0 and 2. distinct row 1 is {ship} from pair 1, both items: offers 0 and 2.
// distinct row 0 is {block,ship} from pairs 0 and 2; block is R of pair 0 and L of pair 2, both offer 1.
// Each offer projects one paired row (43) joining one kept contributor (38) to one signed body (42):
// m and p reach the same body of e and its single proof by K; n reaches s and L's proof.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { calculationContributors, calculationInstruction, calculationUse, type BasisCalculation } from "../src/calculation.ts";
import { runCalls } from "../src/calls.ts";
import { encodeObservation, resultBytes } from "../src/result.ts";
import { runInstruction, runShared, type ProgramGraph, type ProgramRun } from "../src/program.ts";
import { sharedEntries, sharedUseCount } from "../src/shared.ts";
import { contributorsAt } from "../src/strict.ts";
import { inspectItems, type OperationRun } from "../src/value.ts";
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
  at, callsOf, chooseInputs, chooseUses, entriesOf, F, I, keyOfUseOf, labOf, maskOf, offersOf, SNAPSHOT, sourcesOf, withheldKey, type Snapshot,
} from "./choose-fixture.ts";
import { model, sha, SIGNED, SIGNED_BYTES, SIGNED_FILE, SIGNED_OCTETS, SIGNED_PIN } from "./compare-fixture.ts";

/** §27's seven holdings, §29's pairs: mask and the pairs (by mapping) that survive. */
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

const signedInputs = (s: Snapshot, withhold: ReadonlySet<string> = new Set()): RetainInputs & { lab: ReturnType<typeof labOf> } => {
  const lab = labOf(s, withhold);
  return {
    lab, selection: () => selectionOf(SIGNED, []), args: () => connectArgs(), answers: ["ordered", "distinct"], candidates: ["eligible"],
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

describe("§29: CompareSigned, rebuilt", () => {
  test("Choose through 44 without preferred, then Compare's four on offers.rows: exactly compare-signed.cbor, 6,854 octets and the published pin", () => {
    assert.deepEqual([SIGNED_BYTES.length, sha(SIGNED_FILE)], [SIGNED_OCTETS, SIGNED_PIN]);
    assert.equal(SIGNED, SIGNED_FILE);
    const names = arrayItems(arrayItems(SIGNED)[6]!).map((d) => arrayItems(d)[0]);
    assert.equal(names.length, 49);
    assert.deepEqual(names.slice(44).map((n) => Buffer.from(n!.slice(2), "hex").toString()), ["offers", "cross", "pairs", "ordered", "distinct"]);
  });
  test("the hand models give each holding's mask and surviving pairs", () => {
    for (const [s, [mask, pairs]] of Object.entries(TABLE) as [Snapshot, (typeof TABLE)["01"]][]) {
      assert.equal(maskOf(s), mask, s);
      const m = model(mask);
      assert.equal(m.pairs.map((p) => `${m.offers[p.left]!.mapping},${m.offers[p.right]!.mapping}`).join(" "), pairs, s);
    }
  });
});

describe("§29: every holding through Replay", () => {
  for (const s of Object.keys(TABLE) as Snapshot[]) {
    test(`${s}: §28's Answer and Candidates at mask ${maskOf(s)}; §25's uses, entries, callbacks and authentications; the Basis calculates; verifies offline`, () => {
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
      // The signed holdings: the same authentications and occurrences as Choose on the same holdings.
      const chosen = retain(chooseInputs(s));
      assert.deepEqual(followLinks(p.r.record!), followLinks(chosen.r.record!), s);
      assert.equal(arrayItems(x.evaluation)[7], arrayItems(itemsOf(chosen).evaluation)[7], `${s} authentications`);
      const calc = calculated(x.basis, GRAPH());
      for (const k of [47, 48]) {
        const c = calculationInstruction(calc, 0, k);
        const e = runInstruction(r, k);
        assert.ok(c.executed && c.operation === "project" && e.executed);
        assert.equal(enc(c.value), enc(e.operation!.result), `${s} ${k}`);
      }
      assert.equal(verifyOn(x, s).r.ok, true);
    });
  }

  test("09 at E revision 02 and 03: the same results; four questions are reused at 03", () => {
    const a = itemsOf(run("09").p);
    const { p } = run("09r3");
    const b = itemsOf(p);
    assert.deepEqual([a.answer, a.candidates], [b.answer, b.candidates]);
    assert.deepEqual([sourcesOf("09").join(","), sourcesOf("09r3").join(","), offersOf("09r3").map((o) => o.mapping).join(",")], ["s", "e,s", "n"]);
    assert.ok(p.r.outcome.ok);
    const keys = usedKeys(p.r.outcome.run);
    const before = keys.slice(0, keys.length - 8);
    const reused = keys.slice(keys.length - 8).filter((k) => before.includes(k));
    assert.deepEqual(reused.sort(), [at("E", F("body", "e")), at("S", F("body", "e")), at("E", F("proof", "e")), at("S", F("proof", "e"))]
      .map((ask) => keyOfUseOf("09r3", { site: 0, ask })).sort());
  });

  test("Answer and Candidates at 05 return exactly the model's projections", () => {
    const m = model(7);
    for (const level of ["answer", "candidates"] as const) {
      const o = signedInputs("05");
      const r = runCalls(o.selection(), connectArgs(), ["ordered", "distinct"], ["eligible"], level, false, null, tableOf(o.lab, []), bindOf(), [], () => true);
      assert.ok(r.outcome.ok);
      assert.equal(hex(resultBytes(encodeObservation(r.outcome.observation))), m[level]);
    }
  });
});

// ---------------------------------------------------------------------------------------------
// Both sides at 05

interface Sites {
  op(k: number): OperationRun;
  read(site: number, row: number): unknown;
}
const execSites = (r: ProgramRun): Sites => ({
  op: (k) => {
    const e = runInstruction(r, k);
    assert.ok(e.executed && e.operation !== null);
    return e.operation;
  },
  read: (site, row) => {
    const e = runInstruction(r, site);
    assert.ok(e.executed && e.read !== null);
    return contributorsAt(e.read, row);
  },
});
const calcSites = (calc: BasisCalculation): Sites => ({
  op: (k) => {
    const c = calculationInstruction(calc, 0, k);
    assert.ok(c.executed && (c.operation === "project" || c.operation === "join" || c.operation === "match" || c.operation === "where"));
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
  readonly author: string;
  readonly signers: readonly string[];
  readonly bodyFrom: unknown;
  readonly proofFrom: readonly unknown[];
}
/** One item of one row of 47 or 48, through its pair and the join at 45, to the offer at 44 and on to 38, 40, 41 and 42. */
function follow(x: Sites, k: 47 | 48, row: number, element: number): Reached[] {
  const links = x.op(k).links();
  assert.ok(links.kind === "project");
  const kept = x.op(46).links();
  assert.ok(kept.kind === "where");
  const ol = x.op(44).links();
  const sl = x.op(42).links();
  assert.ok(ol.kind === "project" && sl.kind === "match");
  return links.contributors[row]!.flatMap((pair) => {
    const ins = inspectItems(x.op(k), pair);
    const [left, right] = x.op(45).pairSources(kept.kept[pair]!);
    // Both constructors write L then R: item 0 reads the left offer and item 1 the right.
    return ins.items(0, element).map((j) => {
      const offer = j === 0 ? left : right;
      const pi = ol.contributors[offer]!;
      assert.equal(pi.length, 1);
      const [kk, sg] = x.op(43).pairSources(pi[0]!);
      const mapping = kept05.indexOf(arrayItems(enc(x.op(38).resultRow(kk)))[4]!);
      assert.ok(mapping >= 0);
      const h = sl.kept[sg]!;
      const proofs = x.op(42).group(sl.groups[h]!);
      const body = bodies05.indexOf(arrayItems(enc(x.op(42).inputRow(h)))[4]!);
      assert.ok(body >= 0);
      return {
        offer, mapping: ["m", "p", "n"][mapping]!, source: ["e", "s"][body]!,
        body: h, proofs, author: ["K", "L"][body]!,
        signers: proofs.map((g) => {
          const proof = proofs05.indexOf(arrayItems(enc(x.op(42).rightRow(g)))[4]!);
          assert.ok(proof >= 0);
          return ["K", "L"][proof]!;
        }),
        bodyFrom: x.read(40, h), proofFrom: proofs.map((g) => x.read(41, g)),
      };
    });
  });
}

describe("§29: both sides lead to the same signed assertion at 05", () => {
  test("[ship,ship] and {ship} each reach m and p, one e and K's proof; both blocks of {block,ship} reach n, s and L's proof; on execution and after transport", () => {
    const { p } = run("05");
    assert.ok(p.r.outcome.ok);
    const x = itemsOf(p);
    const calc = calculated(basisItem(x.basis), GRAPH());
    const all = [execSites(p.r.outcome.run), calcSites(calc)].map((sites) => ({
      list: [0, 1].flatMap((pos) => follow(sites, 47, 2, pos)),
      set: follow(sites, 48, 1, 0),
      blocks: follow(sites, 48, 0, 0),
      mixed: follow(sites, 48, 0, 1),
    }));
    for (const [label, t] of [["run", all[0]!], ["Basis", all[1]!]] as const) {
      for (const [what, ship] of [["List positions", t.list], ["Set expressions", t.set], ["mixed Set", t.mixed]] as const) {
        assert.deepEqual(ship.map((r) => [r.offer, r.mapping, r.source, r.author, r.signers]),
          [[0, "m", "e", "K", ["K"]], [2, "p", "e", "K", ["K"]]], `${label} ${what}`);
        // Different mappings, the same body and its single proof.
        assert.equal(ship[0]!.body, ship[1]!.body, `${label} ${what}`);
        assert.deepEqual(ship[0]!.proofs, ship[1]!.proofs, `${label} ${what}`);
        assert.deepEqual(ship[0]!.bodyFrom, ship[1]!.bodyFrom, `${label} ${what}`);
      }
      assert.deepEqual(t.blocks.map((r) => [r.offer, r.mapping, r.source, r.author, r.signers]), [[1, "n", "s", "L", ["L"]], [1, "n", "s", "L", ["L"]]], label);
      assert.notEqual(t.blocks[0]!.body, t.list[0]!.body, label);
      // Uses 25–28 read bodies and 29–32 read proofs, each in order E(e), S(e), E(s), S(s).
      for (const r of [...t.list, ...t.set, ...t.mixed, ...t.blocks]) {
        const e = r.source === "e";
        const from = (use: number, entry: number) =>
          label === "run" ? [{ demand: e ? 0 : 3, row: 0 }] : [{ use, row: 0, entry }];
        assert.deepEqual(r.bodyFrom, e ? from(25, 13) : from(28, 24), label);
        assert.deepEqual(r.proofFrom, [e ? from(29, 21) : from(32, 32)], label);
      }
    }
  });

  test("an equal collection with no constructor supplies no item: 44's offers and an expansion of a supplied relation have no sites", () => {
    const { p } = run("05");
    assert.ok(p.r.outcome.ok);
    const offers = runInstruction(p.r.outcome.run, 44);
    assert.ok(offers.executed && offers.operation !== null);
    for (let i = 0; i < offers.operation.inputSize; i += 1) assert.equal(inspectItems(offers.operation, i).count, 0);
  });
});

// ---------------------------------------------------------------------------------------------
// Withheld deliveries

describe("§29: withheld deliveries", () => {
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

  test("05: a reported {ship} row removed, kept canonical, fails calculation and verification under a new address", () => {
    const x = itemsOf(run("05").p);
    const m = model(7);
    const items = arrayItems(x.basis);
    const [type] = arrayItems(items[10]!);
    const withDistinct = (h: string) => {
      const copy = items.slice();
      copy[10] = ar(type!, ar(split(h)[1], split(m.orderedHex)[1]));
      return ar(...copy);
    };
    assert.equal(withDistinct(m.distinctHex), x.basis);
    const edited = withDistinct(model(3).distinctHex);
    assert.equal(stage(edited, GRAPH()), "fail");
    const claim = claimOf(x.evaluation, edited, x.invocation);
    assert.notEqual(sha(claim.replay), sha(x.replay));
    assert.equal(verifyOn(claim, "05").r.ok, false);
  });
});
