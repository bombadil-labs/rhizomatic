// Slice 3.51 (docs/alg2/3-51-program-means.md), evidence 2: Weigh of vectors/alg2/replay.md §27. The
// hand model of ./choose-fixture.ts derives each snapshot's mask, uses, entries and callbacks from the
// case data before any witness call; the expected Answer and Candidates of each run are §26's at that
// mask from the exact model of ./tally-fixture.ts, which ./tally.test.ts checks against the published
// digests. Every run is retained at Replay, its Basis calculated after the bytes travel, and verified
// offline on the recipient's own holdings with every original route closed.
//
// The trace at 05 (hand). bySource (47) has one row at t whose group is distinct's [0, 1]: (t, e, ship)
// then (t, s, block) by source Ref (e c9… < s f3…). distinct (45) projects offers m, n, p (44, typed
// order by mapping Ref) so (t, e, ship) has contributors [0, 2] and (t, s, block) [1]. Each offer is a
// projection of one paired row (43) that joins one kept contributor (38) to one signed body (42); m and
// p reach the same body of e and its one matching proof, by K; n reaches s and L's proof.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { basisRequest } from "../src/basis.ts";
import { calculationContributors, calculationInstruction, calculationUse, type BasisCalculation } from "../src/calculation.ts";
import { runCalls } from "../src/calls.ts";
import { encodeObservation, resultBytes } from "../src/result.ts";
import { runInstruction, runShared, type ProgramGraph, type ProgramRun } from "../src/program.ts";
import { sharedEntries, sharedUseCount } from "../src/shared.ts";
import { contributorsAt } from "../src/strict.ts";
import type { OperationRun, SummaryRun } from "../src/value.ts";
import { calculated, stage } from "./calculation-fixture.ts";
import { graphOf } from "./restrictions-helpers.ts";
import { arrayItems, retain } from "./retain-fixture.ts";
import { answersOf, transport, verifyClaim } from "./reproduce-fixture.ts";
import { claimOf, basisItem } from "./question-fixture.ts";
import { tableOf, usedKeys } from "./loose-fixture.ts";
import { bindOf, answerOf, BODIES, proofBy, qOf } from "./connect-fixture.ts";
import { clean, J, PROOF_T, proofRow, REF_KEY_T, refKey, response, row, unhex } from "./hand.ts";
import { fresh } from "./computed-fixture.ts";
import { pinOf } from "./policy-fixture.ts";
import { split } from "./result-fixture.ts";
import type { Call } from "./policy-fixture.ts";
import { ar, claimOfItems, enc, hex, itemsOf, K, keyP, L, REFS, tx, type Items6 } from "./prefer-fixture.ts";
import {
  at, callsOf, chooseUses, connectName, entriesOf, F, I, keyOfUseOf, offersOf, SNAPSHOT, sourcesOf, withheldKey, type Snapshot,
} from "./choose-fixture.ts";
import { CREDITS, MEAN_T, model, numP, q, show, type MeanRow, type Q } from "./tally-fixture.ts";
import { standalone } from "./policy-fixture.ts";
import { maskOf, sha, WEIGH, WEIGH_BYTES, WEIGH_FILE, WEIGH_OCTETS, WEIGH_PIN, weighArgs, weighInputs } from "./weigh-fixture.ts";

/** §27's table: mask, mean per mapping, mean per source, with credit 1. */
const TABLE: Record<Snapshot, readonly [number, string, string]> = {
  "01": [3, "Some(0)", "Some(0)"],
  "02": [1, "Some(1)", "Some(1)"],
  "03": [0, "None", "None"],
  "05": [7, "Some(1/3)", "Some(0)"],
  "09": [2, "Some(-1)", "Some(-1)"],
  "09r3": [2, "Some(-1)", "Some(-1)"],
  "04": [2, "Some(-1)", "Some(-1)"],
};
let graph: ProgramGraph | undefined;
const GRAPH = () => (graph ??= graphOf(WEIGH, []));

const run = (s: Snapshot, credit: Q = CREDITS[0]!, withhold: ReadonlySet<string> = new Set()) => {
  const o = weighInputs(s, credit, withhold);
  return { o, p: retain(o) };
};
function verifyOn(x: Items6 | ReturnType<typeof claimOf>, s: Snapshot, credit: Q = CREDITS[0]!, withhold: ReadonlySet<string> = new Set()) {
  const o = weighInputs(s, credit, withhold);
  const t = transport([o.lab.C, o.lab.E, o.lab.S], ["C", "E", "S"], x.evaluation);
  const claim = "answer" in x ? claimOfItems(x) : x;
  return verifyClaim(claim, o, { rosters: t.rosters, bodies: t.bodies, held: t.held });
}
const groups = (rows: readonly MeanRow[]) => rows.map((r) => [r.request, r.group]);
function inspect(sr: SummaryRun, rows: readonly MeanRow[], what: string) {
  assert.deepEqual(Array.from({ length: sr.resultSize }, (_, j) => [sr.request(j), sr.group(j)]), groups(rows), what);
  assert.equal(sr.numericVisits(), 2 * rows.reduce((t, r) => t + r.group.length, 0), what);
}

describe("§27: Weigh, rebuilt", () => {
  test("Choose through 44, credit for preferred, §26's three instructions as 45–47: exactly weigh.cbor, 7,088 octets and the published pin", () => {
    assert.deepEqual([WEIGH_BYTES.length, sha(WEIGH_FILE)], [WEIGH_OCTETS, WEIGH_PIN]);
    assert.equal(WEIGH, WEIGH_FILE);
    assert.deepEqual([45, 46, 47].map((k) => arrayItems(arrayItems(arrayItems(WEIGH)[6]!)[k]!)[0]), ["distinct", "byMapping", "bySource"].map(tx));
  });
  test("the hand models give §27's table", () => {
    for (const [s, [mask, mapping, source]] of Object.entries(TABLE) as [Snapshot, (typeof TABLE)["01"]][]) {
      assert.equal(maskOf(s), mask, s);
      const m = model({ requests: ["t"], mask });
      assert.deepEqual([show(m.mappings.rows[0]!.avg), show(m.sources.rows[0]!.avg)], [mapping, source], s);
    }
  });
});

describe("§27: every snapshot through Replay", () => {
  for (const s of Object.keys(TABLE) as Snapshot[]) {
    test(`${s}: §26's Answer and Candidates at mask ${maskOf(s)}; §25's uses, entries and callbacks; the Basis calculates; verifies offline`, () => {
      const m = model({ requests: ["t"], mask: maskOf(s) });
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
      const calc = calculated(x.basis, GRAPH());
      for (const [k, rows] of [[46, m.mappings.rows], [47, m.sources.rows]] as const) {
        const e = runInstruction(r, k);
        assert.ok(e.executed && e.summary !== null);
        inspect(e.summary, rows, `${s} run ${k}`);
        const c = calculationInstruction(calc, 0, k);
        assert.ok(c.executed && c.operation === "summarize");
        inspect(c.run, rows, `${s} Basis ${k}`);
      }
      assert.equal(verifyOn(x, s).r.ok, true);
    });
  }

  test("05 at the last two credits of §26: every total and mean present and exact, on the same holdings", () => {
    const want: [Q, string, string, string, string][] = [
      [CREDITS[1]!, "Some(0)", "Some(0)", "Some(-1/2)", "Some(-1/4)"],
      [CREDITS[2]!, show(q((1n << 59n) + 1n, 1n << 59n)), show(q((1n << 59n) + 1n, 3n << 59n)), show(q(1n, 1n << 60n)), show(q(1n, 1n << 61n))],
    ];
    for (const [credit, mt, ma, st, sa] of want) {
      const m = model({ requests: ["t"], mask: 7, credit });
      assert.deepEqual([show(m.mappings.rows[0]!.total), show(m.mappings.rows[0]!.avg), show(m.sources.rows[0]!.total), show(m.sources.rows[0]!.avg)],
        [mt, ma, st, sa]);
      const { p } = run("05", credit);
      const x = itemsOf(p);
      assert.deepEqual([x.answer, x.candidates], [m.answer, m.candidates], show(credit));
      assert.equal(verifyOn(x, "05", credit).r.ok, true, show(credit));
    }
  });

  test("09 and 09 at E revision 03: identical means from different sets of questions", () => {
    const a = itemsOf(run("09").p);
    const b = itemsOf(run("09r3").p);
    assert.equal(a.answer, b.answer);
    const ka = new Set(chooseUses("09").map((u) => keyOfUseOf("09", u)));
    const kb = new Set(chooseUses("09r3").map((u) => keyOfUseOf("09r3", u)));
    assert.notDeepEqual(ka, kb);
    // 09r3 asks both components about e at 40 and 41 and finds no author proof.
    assert.deepEqual([sourcesOf("09").join(","), sourcesOf("09r3").join(",")], ["s", "e,s"]);
    assert.deepEqual(offersOf("09r3").map((o) => o.mapping), ["n"]);
  });

  test("Answer and Candidates at 05 return exactly the model's projections", () => {
    const m = model({ requests: ["t"], mask: 7 });
    for (const level of ["answer", "candidates"] as const) {
      const o = weighInputs("05");
      const r = runCalls(o.selection(), weighArgs(), ["mappings", "sources"], ["eligible", "evidence"], level, false, null, tableOf(o.lab, []), bindOf(), [], () => true);
      assert.ok(r.outcome.ok);
      assert.equal(hex(resultBytes(encodeObservation(r.outcome.observation))), m[level]);
    }
  });
});

// ---------------------------------------------------------------------------------------------
// The trace at 05

interface Traced {
  readonly offers: readonly number[];
  readonly mappings: readonly string[];
  readonly bodies: readonly number[];
  readonly proofs: readonly (readonly number[])[];
  readonly authors: readonly string[];
  readonly signers: readonly string[];
  readonly bodyFrom: readonly unknown[];
  readonly proofFrom: readonly unknown[];
}
interface Sites {
  summary(k: number): SummaryRun;
  op(k: number): OperationRun;
  read(site: number, row: number): unknown;
}
/** Trace one term of bySource (47) through distinct (45), or of byMapping (46) directly, to the offers at 44 and beyond. */
function traceTerm(x: Sites, term: number, at: 46 | 47 = 47): Traced {
  let offers: readonly number[];
  if (at === 47) {
    const d = x.summary(47).group(0)[term]!;
    const dl = x.op(45).links();
    assert.ok(dl.kind === "project");
    offers = dl.contributors[d]!;
  } else {
    offers = [x.summary(46).group(0)[term]!];
  }
  const ol = x.op(44).links();
  assert.ok(ol.kind === "project");
  const sl = x.op(42).links();
  assert.ok(sl.kind === "match");
  const out = { offers, mappings: [] as string[], bodies: [] as number[], proofs: [] as number[][], authors: [] as string[], signers: [] as string[],
    bodyFrom: [] as unknown[], proofFrom: [] as unknown[] };
  for (const o of offers) {
    const pi: readonly number[] = ol.contributors[o]!;
    assert.equal(pi.length, 1);
    const [k, sg] = x.op(43).pairSources(pi[0]!);
    const keptRow = enc(x.op(38).resultRow(k));
    out.mappings.push(["m", "n", "p"].find((y) => keptRow.includes(REFS[y]!))!);
    const h = sl.kept[sg]!;
    const proofs = x.op(42).group(sl.groups[h]!);
    out.bodies.push(h);
    out.proofs.push(proofs);
    const author = enc(x.op(42).inputRow(h));
    out.authors.push(author.includes(K) ? "K" : author.includes(L) ? "L" : "?");
    for (const g of proofs) {
      const signer = enc(x.op(42).rightRow(g));
      out.signers.push(signer.includes(K) ? "K" : signer.includes(L) ? "L" : "?");
      out.proofFrom.push(x.read(41, g));
    }
    out.bodyFrom.push(x.read(40, h));
  }
  return out;
}
const execSites = (r: ProgramRun): Sites => ({
  summary: (k) => {
    const e = runInstruction(r, k);
    assert.ok(e.executed && e.summary !== null);
    return e.summary;
  },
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
  summary: (k) => {
    const c = calculationInstruction(calc, 0, k);
    assert.ok(c.executed && c.operation === "summarize");
    return c.run;
  },
  op: (k) => {
    const c = calculationInstruction(calc, 0, k);
    assert.ok(c.executed && (c.operation === "project" || c.operation === "join" || c.operation === "match" || c.operation === "where"));
    return c.run;
  },
  read: (site, row) => {
    const c = calculationInstruction(calc, 0, site);
    assert.ok(c.executed && c.operation === "read");
    return calculationContributors(calc, c.read, row).map((u) => {
      const source = calculationUse(calc, u.use);
      return { use: u.use, row: u.row, entry: source.entry };
    });
  },
});

describe("§27: what the source mean counted at 05", () => {
  test("the e term leads through 45 to offers 0 and 2, to m and p at 38, to one body of e by K and K's proof; the s term to n, s and L's proof; byMapping's three terms", () => {
    const { p } = run("05");
    assert.ok(p.r.outcome.ok);
    const x = itemsOf(p);
    const basis = basisItem(x.basis);
    const calc = calculated(basis, GRAPH());
    const traced = [execSites(p.r.outcome.run), calcSites(calc)].map((sites) => [traceTerm(sites, 0), traceTerm(sites, 1)] as const);
    for (const [e, s] of traced) {
      assert.deepEqual([e.offers, e.mappings, s.offers, s.mappings], [[0, 2], ["m", "p"], [1], ["n"]]);
      // Both e offers reach the same body row and its single matching proof; the author and signer are K.
      assert.equal(e.bodies[0], e.bodies[1]);
      assert.deepEqual(e.proofs[0], e.proofs[1]);
      assert.equal(e.proofs[0]!.length, 1);
      assert.deepEqual([e.authors, e.signers], [["K", "K"], ["K", "K"]]);
      assert.deepEqual([s.authors, s.signers, s.proofs[0]!.length], [["L"], ["L"], 1]);
      assert.notEqual(s.bodies[0], e.bodies[0]);
    }
    // byMapping's three terms are the offers themselves: m, n, p, reaching e, s and e.
    for (const [sites, label] of [[execSites(p.r.outcome.run), "run"], [calcSites(calc), "Basis"]] as const) {
      const terms = [0, 1, 2].map((t) => traceTerm(sites, t, 46));
      assert.deepEqual(terms.map((t) => [t.offers, t.mappings, t.authors, t.signers]),
        [[[0], ["m"], ["K"], ["K"]], [[1], ["n"], ["L"], ["L"]], [[2], ["p"], ["K"], ["K"]]], label);
      assert.equal(terms[0]!.bodies[0], terms[2]!.bodies[0]);
      assert.notEqual(terms[0]!.bodies[0], terms[1]!.bodies[0]);
    }
    // On execution each read row comes from one component row. The demands of 40 and 41 are key-major
    // over sources [e, s], each to E then S: e at E is demand 0, s at S is demand 3.
    const ex = traced[0]!;
    assert.deepEqual([ex[0].bodyFrom[0], ex[0].proofFrom[0]], [[{ demand: 0, row: 0 }], [{ demand: 0, row: 0 }]]);
    assert.deepEqual([ex[1].bodyFrom[0], ex[1].proofFrom[0]], [[{ demand: 3, row: 0 }], [{ demand: 3, row: 0 }]]);
    // C contributes 13 entries. E and S each contribute ten, with body(e,s) first and proof(e,s)
    // last. The first 25 uses precede the four body and four proof uses, in key-major order.
    const [e, s] = traced[1]!;
    for (const [from, comp, index, y, use, entry] of [
      [e.bodyFrom, "E", "body", "e", 25, 13], [e.proofFrom, "E", "proof", "e", 29, 21],
      [s.bodyFrom, "S", "body", "s", 28, 24], [s.proofFrom, "S", "proof", "s", 32, 32],
    ] as const) {
      const copy = [{ use, row: 0, entry }];
      assert.deepEqual(from, y === "e" ? [copy, copy] : [copy]);
      const qn = basisRequest(basis, entry);
      assert.deepEqual([qn.name, qn.index], [comp, index]);
      assert.ok(qn.response.form === "rows");
      assert.equal(enc(qn.response.rows), answerOf(SNAPSHOT["05"], at(comp, F(index, y))).resp);
    }
  });
});

// ---------------------------------------------------------------------------------------------
// Withheld deliveries and edited reports

describe("§27: withheld deliveries and edited reports", () => {
  test("01: each withheld delivery of §25 gives incomplete at 11 or 41 though the source total was zero; the report fails verification without it", () => {
    const x = itemsOf(run("01").p);
    assert.equal(x.answer, model({ requests: ["t"], mask: 3 }).answer);
    for (const [key, site] of [[withheldKey("01", "C", I("n")), 11], [withheldKey("01", "S", F("proof", "e")), 41]] as const) {
      const w = new Set([key]);
      const { p } = run("01", CREDITS[0]!, w);
      assert.ok(!p.r.outcome.ok);
      assert.deepEqual([p.r.outcome.reason, JSON.stringify(p.r.outcome.site)], ["incomplete", JSON.stringify([["instructions", site]])]);
      assert.equal(verifyOn(x, "01", CREDITS[0]!, w).r.ok, false, `site ${site}`);
    }
    const verified = verifyOn(x, "01");
    assert.equal(verified.r.ok, true);
    assert.deepEqual(answersOf(verified.log).slice(-4), [17, 27, 18, 28]);
  });

  /** The answers pair of a Basis with the sources output replaced by a standalone of the same type. */
  const withOutputs = (basis: string, at: 10 | 11, outputs: readonly string[]) => {
    const items = arrayItems(basis);
    const [type] = arrayItems(items[at]!);
    items[at] = ar(type!, ar(...outputs.map((h) => split(h)[1])));
    return ar(...items);
  };
  test("01: Some(0) as None in the reported sources row fails verification with every delivery present, under a new address", () => {
    const x = itemsOf(run("01").p);
    const m = model({ requests: ["t"], mask: 3 });
    assert.equal(withOutputs(x.basis, 10, [m.mappings.hex, m.sources.hex]), x.basis);
    // The sources row (Some(0), t, 2, Some(0)) rebuilt by hand, then with avg None: well-formed, a fresh address.
    const row = (avg: string) => standalone(MEAN_T, ar(ar(avg, keyP("t"), numP(q(2)), ar(numP(q(0))))));
    assert.equal(row(ar(numP(q(0)))), m.sources.hex);
    const edited = withOutputs(x.basis, 10, [m.mappings.hex, row(ar())]);
    assert.notEqual(sha(edited), sha(x.basis));
    assert.equal(stage(edited, GRAPH()), "fail");
    const claim = claimOf(x.evaluation, edited, x.invocation);
    assert.notEqual(sha(claim.replay), sha(x.replay));
    assert.equal(verifyOn(claim, "01").r.ok, false);
  });

  test("04: a delivered row naming the author K as signer of L's co-signature of e is refused incomplete at 41", () => {
    // The co-signature edit holds L's valid co-signature of e. A component that reports it as K's author
    // proof, under fresh coverage of that response, must not let e reach 42.
    const o = weighInputs("04");
    const lab = o.lab;
    const q = qOf(SNAPSHOT["04"], at("E", F("proof", "e")));
    const forged = clean(response(REF_KEY_T, PROOF_T, [row(refKey(REFS.e!), proofRow(proofBy("L", BODIES.e!), REFS.e!, K))]));
    const ev = fresh(q, forged);
    lab.E.pins.set(q, () => [pinOf(K, J, sha(ev.o))]);
    lab.E.held.set(sha(ev.o), () => ({ bodies: [ev.o], proofs: [ev.po] }));
    lab.E.held.set(sha(ev.z), () => ({ bodies: [ev.z], proofs: [ev.pz] }));
    lab.E.answers.set(q, () => ({ response: unhex(forged), candidates: [BODIES.e!] }));
    const p = retain({ ...o, table: (log) => tableOf(lab, log as Call[]) });
    assert.ok(!p.r.outcome.ok);
    assert.deepEqual([p.r.outcome.reason, JSON.stringify(p.r.outcome.site)], ["incomplete", JSON.stringify([["instructions", 41]])]);
    // The honest 04 run gives n alone.
    assert.equal(itemsOf(run("04").p).answer, model({ requests: ["t"], mask: 2 }).answer);
  });

  test("05: L's signer replaced by K in S's received proof of s, with consistent outputs, passes calculation and fails verification", () => {
    const x = itemsOf(run("05").p);
    const items = arrayItems(x.basis);
    const entries = arrayItems(items[9]!);
    // The S proof entry for s is the last; its rows hold L's key as signer.
    const last = arrayItems(entries[entries.length - 1]!);
    assert.deepEqual([last[0], last[1]], ["6153", "6570726f6f66"]);
    // Change only the row's signer field. L also occurs inside the opaque proof, which stays intact.
    const proof = proofBy("L", BODIES.s!);
    const rows = (signer: string) => ar(...split(response(REF_KEY_T, PROOF_T,
      [row(refKey(REFS.s!), proofRow(proof, REFS.s!, signer))])));
    assert.equal(last[5], rows(L));
    last[5] = rows(K);
    entries[entries.length - 1] = ar(...last);
    items[9] = ar(...entries);
    // Without s's matching proof only m and p reach 44: mask 5. The model gives both pairs of outputs.
    const m5 = model({ requests: ["t"], mask: 5 });
    assert.deepEqual([show(m5.mappings.rows[0]!.avg), show(m5.sources.rows[0]!.avg)], ["Some(1)", "Some(1)"]);
    const consistent = withOutputs(withOutputs(ar(...items), 10, [m5.mappings.hex, m5.sources.hex]), 11, [m5.offersHex, m5.distinctHex]);
    const stale = ar(...items);
    // The calculation is conditional on the recorded inputs: it accepts the consistent package and rejects the stale outputs.
    assert.equal(stage(consistent, GRAPH()), "pass");
    assert.equal(stage(stale, GRAPH()), "fail");
    // Verification repeats the run on the recipient's holdings and refuses both.
    for (const edited of [consistent, stale]) {
      const claim = claimOf(x.evaluation, edited, x.invocation);
      assert.equal(verifyOn(claim, "05").r.ok, false);
    }
    assert.equal(connectName(38), tx("kept"));
  });
});
