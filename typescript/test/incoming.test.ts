// Slice 4.13 (docs/alg2/4-13-incoming.md), evidence 1: vectors/alg2/basis.md §§21–24. Every
// program, claim, length, digest, count and concatenation below is assembled by the hand encoders
// of ./incoming-fixture.ts and compared with the published figures before any calculation; every
// expected reached set, pair, decision, standing and cycle comes from the hand model there.
//
// The opening questions of the brief.
// A survives in two explanations. Which one needs an answer at C? In true 2020 C suppresses B,
//   so both entries at C are needed. In false 2020 the rule ignores B → A and stops at A.
//   Removing just the d miss at C defeats the first explanation.
// Can a second role change a decision when the first role already claimed the same position? Yes
//   (§23): the d and s Pointers at position zero are two distinct members of one group; the s
//   member makes the first test true, so B suppresses A, where d alone would only dispute.
// Why does the reader need A's empty answer at n even after seeing M's? (§24) Each component of
//   the slot answers its own question; M's empty response at n says nothing about A, and the
//   claim of 1,740 octets that drops A's entry fails at the last use.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  calculateBasis, calculationCause, calculationCorrection, calculationCorrections, calculationDecision, calculationEntryUses,
  calculationHits, calculationIncomingRow, calculationIncomingUse, calculationInstruction, calculationMember, calculationPair,
  calculationUseKind, calculationUses, calculationVertex, CalculationWork, type BasisCalculation,
} from "../src/calculation.ts";
import { checkBasisInputs } from "../src/inputs.ts";
import { encodeValue, setSize, type Value } from "../src/value.ts";
import { ar, bs, hex, ma, mb, n as N_REF, sha, tx } from "./hand.ts";
import { calculated, concatenation, fresh } from "./calculation-fixture.ts";
import { graphOf, lazyValue } from "./restrictions-helpers.ts";
import { inspectedSpec, withdrawalMember } from "./basis-fixture.ts";
import { item, record } from "./inputs-fixture.ts";
import { CAUSES_T, DECISIONS_T, labOf, ROLES_T, SEEDS_T, tableOf as labTableOf } from "./handoff-fixture.ts";
import { basisBytes } from "../src/basis.ts";
import { runCorrection, runShared } from "../src/program.ts";
import { sharedEntries, sharedUses } from "../src/shared.ts";
import { linkPosition } from "../src/produce.ts";
import { selectionGraph } from "../src/publication.ts";
import { produce } from "./calculation-fixture.ts";
import { checkItem, runOf, type Inputs } from "./produce-fixture.ts";
import { selectionOf } from "./root-fixture.ts";
import { value } from "./restrictions-helpers.ts";
import { standalone, type Call } from "./policy-fixture.ts";
import {
  A, AA, B, C, cmp, EMPTY_PORTS, gridCase, gridDigits, hRef, hSet, NEGATES, NEGATES_PIN, ports, REVIEW, REVIEW_PIN, reachedEntries,
  reviewClaim, reviewModel, tableOrder, Z, type HV, type Model, type Ptr, type ReviewCase,
} from "./incoming-fixture.ts";

const GRAPH = lazyValue(() => graphOf(REVIEW, []));
const NEGATES_GRAPH = lazyValue(() => graphOf(NEGATES, []));
const enc = (v: Value) => hex(encodeValue(v).bytes);
const digestOf = (h: string) => [h.length / 2, sha(h)] as const;

/** Every use's table position, in global use order. */
const positions = (c: BasisCalculation) => Array.from({ length: calculationUses(c) }, (_, u) => calculationIncomingUse(c, u).entry);

/** The witness's three ports, re-encoded as payload hex: compare them with the hand model. */
const portHex = (c: BasisCalculation) => calculationCorrection(c, 0).ports.map(enc);

/** The calculation's verdict and where it stopped, by counters: a cycle, a missing triple, an unused entry or a field. */
function verdictOf(h: string, graph = GRAPH()) {
  const r = checkBasisInputs(fresh(h), graph);
  if (!r.ok) return { stage: "inputs" } as const;
  const meter = new CalculationWork();
  const out = calculateBasis(r.inputs, meter);
  return {
    stage: out.ok ? "pass" : "fail", cycles: meter.cycles, misses: meter.misses, lookups: meter.lookups, fields: meter.fields,
    visits: meter.visits, meter,
  } as const;
}

describe("Review and its §24 variant: program bytes", () => {
  test("Review is 478 octets at its pin; replacing the literal s by negates gives 484 at its pin; both resolve", () => {
    assert.deepEqual(digestOf(REVIEW), [478, REVIEW_PIN]);
    assert.deepEqual(digestOf(NEGATES), [484, NEGATES_PIN]);
    GRAPH();
    NEGATES_GRAPH();
  });
});

// ---------------------------------------------------------------------------------------------
// §21

const PUBLISHED_21 = {
  "true 2020": [2043, "a757ceaa79f499c7632aa64e41a25ee1c1d57de5b94910a855e6403dcc84d498"],
  "true 2000": [1385, "3974b2efbfe0d0bd9c0d86689a23e301e7ecc49b43c3460d9bb543b61be21c97"],
  "true 3020": [2160, "5d0cf0ae5eb8db026663574048ee6e99d47816083a7540105940f4a959f8ffe2"],
  "false 2020": [957, "c256918153cfbf366afff875fdc25c2a7db9de73d83af60a86b57a94be826c8b"],
} as const;

describe("§21 which withdrawal still acts", () => {
  test("the four claims: published lengths and digests by hand; each passes; ports equal the hand model's", () => {
    for (const [name, [octets, digest]] of Object.entries(PUBLISHED_21)) {
      const [act, digits] = name.split(" ") as [string, string];
      const c = gridCase(act === "true", digits);
      const h = reviewClaim(c);
      assert.deepEqual(digestOf(h), [octets, digest], name);
      const calc = calculated(h, GRAPH());
      const [s, cs, ds] = ports(reviewModel(c));
      const types = [SEEDS_T, CAUSES_T, DECISIONS_T];
      const HEAD = "85" + tx("rhizomatic.value") + "02" + tx("preview.1");
      assert.deepEqual(portHex(calc), [s, cs, ds].map((p, i) => HEAD + types[i] + p), name);
    }
  });

  test("true 2020 traced: one step, three slot positions, six uses at 0,3 then 1,4 then 2,5, 354 key octets; B → A loses its effect, C → B acts", () => {
    const meter = new CalculationWork();
    const c = calculated(reviewClaim(gridCase(true, "2020")), GRAPH(), meter);
    assert.deepEqual([meter.corrections, meter.reads, meter.widths, meter.reserved, meter.lookups, meter.keyOctets, meter.keys], [1, 0, 3, 6, 6, 354, 6]);
    assert.deepEqual(positions(c), [0, 3, 1, 4, 2, 5]);
    assert.equal(calculationCorrections(c), 1);
    const k = calculationCorrection(c, 0);
    assert.deepEqual([k.reached, k.seedCount, k.visits, k.pairs, k.first, k.uses], [3, 1, 3, 2, 0, 6]);
    assert.deepEqual(k.parameters.map(([n]) => n), ["act"], "idle is absent from the Basis and stays unbound");
    assert.deepEqual([k.slots, k.components], [{ S: 0, H: 0, P: 0 }, { S: [0], H: [0], P: [0] }]);
    // Reached in traversal order: A (seed), B (through B → A), C (through C → B).
    const refs = [0, 1, 2].map((v) => hex(calculationVertex(c, 0, v).ref));
    assert.deepEqual(refs, [A, B, C]);
    assert.deepEqual([0, 1, 2].map((v) => calculationVertex(c, 0, v).reachedBy), [null, 0, 1]);
    assert.deepEqual([0, 1, 2].map((v) => calculationVertex(c, 0, v).standing), [true, false, true]);
    // Each visit asks d then s, even the last visit with two misses.
    assert.deepEqual([0, 1, 2].map((v) => {
      const visit = calculationVertex(c, 0, v);
      return [visit.first, visit.uses];
    }), [[0, 2], [2, 2], [4, 2]]);
    for (let u = 0; u < 6; u += 1) {
      const f = calculationIncomingUse(c, u);
      assert.deepEqual([f.correction, f.instance, f.instruction, f.slot, f.visit, f.role, f.member, f.component], [0, 0, 0, 0, u >> 1, u & 1, 0, 0]);
      assert.equal(calculationUseKind(c, u), "incoming");
      assert.deepEqual(calculationEntryUses(c, f.entry), [u]);
    }
    // Only s at A (B's Pointer at 1) and s at B (C's at 5) have a row.
    assert.deepEqual(Array.from({ length: 6 }, (_, u) => calculationIncomingUse(c, u).rows), [0, 1, 0, 1, 0, 0]);
    const p0 = calculationPair(c, 0, 0);
    const p1 = calculationPair(c, 0, 1);
    assert.deepEqual([hex(p0.source), hex(p0.target), p0.disposition, p0.winner, p0.tests, p0.admitted, p0.effective, p0.reaches],
      [B, A, "suppress", 0, [true, false], true, false, true]);
    assert.deepEqual([hex(p1.source), hex(p1.target), p1.disposition, p1.effective, p1.reaches], [C, B, "suppress", true, true]);
    assert.deepEqual(calculationMember(c, 0, 0, 0).contributors, [{ use: 1, row: 0 }]);
    assert.deepEqual(calculationMember(c, 0, 1, 0).contributors, [{ use: 3, row: 0 }]);
    assert.deepEqual(calculationIncomingRow(c, 3, 0), { correction: 0, pair: 1, member: 0 });
    assert.deepEqual([calculationHits(c, 0, 0, 0, 0), calculationHits(c, 0, 0, 1, 0)], [[0], []]);
    // Causes in typed order A, C (both empty), then B with suppressor C; decisions in typed order.
    const causes = [0, 1, 2].map((r) => calculationCause(c, 0, r));
    assert.deepEqual(causes.map((x) => hex(x.target)), [A, C, B]);
    assert.deepEqual(causes.map((x) => [x.suppressors, x.disputes, x.decisions]), [[[], [], [p0.decision]], [[], [], []], [[p1.decision], [], [p1.decision]]]);
    // Decisions: (suppress, false, B, A) precedes (suppress, true, C, B).
    assert.deepEqual([calculationDecision(c, 0, 0), calculationDecision(c, 0, 1)], [0, 1]);
    assert.deepEqual([p0.decision, p1.decision], [0, 1]);
    const ins = calculationInstruction(c, 0, 0);
    assert.ok(ins.executed && ins.operation === "correct");
    assert.equal(ins.correction, 0);
  });

  test("true 3020: both tests pass on B → A and the first wins; every hit of both sites is kept", () => {
    const c = calculated(reviewClaim(gridCase(true, "3020")), GRAPH());
    const p0 = calculationPair(c, 0, 0);
    assert.deepEqual([p0.members, p0.tests, p0.winner, p0.disposition], [2, [true, true], 0, "suppress"]);
    // Members in Pointer order: d at 0, then s at 1. Test 0 hits s, test 1 hits d.
    assert.deepEqual([calculationHits(c, 0, 0, 0, 0), calculationHits(c, 0, 0, 1, 0)], [[1], [0]]);
    assert.deepEqual([0, 1].map((x) => calculationMember(c, 0, 0, x).contributors), [[{ use: 0, row: 0 }], [{ use: 1, row: 0 }]]);
  });

  test("false 2020: B → A is ignored, only A is reached and only its two entries are used", () => {
    const meter = new CalculationWork();
    const c = calculated(reviewClaim(gridCase(false, "2020")), GRAPH(), meter);
    const k = calculationCorrection(c, 0);
    assert.deepEqual([k.reached, k.visits, k.pairs, k.uses, meter.reserved, meter.admissions], [1, 1, 1, 2, 2, 0]);
    const p = calculationPair(c, 0, 0);
    assert.deepEqual([p.disposition, p.winner, p.tests, p.sourceVertex, p.reaches], ["ignore", null, [false, false], null, false]);
    assert.deepEqual(calculationCause(c, 0, 0).decisions, [0]);
  });

  test("each change passes the input check and fails the calculation where the hand trace says", () => {
    const base = gridCase(true, "2020");
    const m = reviewModel(base);
    const six = tableOrder(reachedEntries(base, m));
    const truth = ports(m);
    const [, , fd] = ports(reviewModel(gridCase(false, "2020")));
    const changes: [string, ReviewCase, number, string][] = [
      // The d miss at C is table position 2, the fifth use.
      ["remove just the d miss at C", { ...base, entries: six.filter((_, i) => i !== 2) }, 1848, "08a99bd76d19c9849608464d8ba77ae4fcd250f168b0e85ea7e60a0e8b4e3af9"],
      ["empty survivors", { ...base, claim: ["80", truth[1], truth[2]] }, 2008, "3d4e48591d60461c81c11644fe56b1d6f70af9bdafd4ea509c1e428a742e80af"],
      ["empty causes", { ...base, claim: [truth[0], "80", truth[2]] }, 1898, "dadd5a9db09feec614cc7693955c452c48dcb3497e6480b3733b79a2c2ab05dd"],
      ["empty decisions", { ...base, claim: [truth[0], truth[1], "80"] }, 1885, "c90b8e2b8cf670722104d58a802c6b98d65af59d62be6421fc7f8cc2c2161c61"],
      ["four extra entries", { ...gridCase(false, "2020"), entries: six, claim: [ar(ar(bs(A))), ar(ar("80", "80", bs(A))), fd] }, 1854,
        "adeec81b3cb33ceac6b215e574b806e06256e6e6ea9bd1d77ceb18ee9d464fea"],
    ];
    const at: Record<string, [number, number, number]> = {
      // [lookups, misses, fields]
      "remove just the d miss at C": [5, 1, 0],
      "empty survivors": [6, 0, 1],
      "empty causes": [6, 0, 2],
      "empty decisions": [6, 0, 3],
      "four extra entries": [2, 0, 0],
    };
    for (const [name, c, octets, digest] of changes) {
      const h = reviewClaim(c);
      assert.deepEqual(digestOf(h), [octets, digest], name);
      const v = verdictOf(h);
      assert.equal(v.stage, "fail", name);
      assert.deepEqual([v.lookups, v.misses, v.fields, v.cycles], [...at[name]!, 0], name);
    }
    // Removing any one of the six entries fails at its own use: uses visit 0,3,1,4,2,5.
    const order = [0, 3, 1, 4, 2, 5];
    for (let p = 0; p < 6; p += 1) {
      const v = verdictOf(reviewClaim({ ...base, entries: six.filter((_, i) => i !== p) }));
      assert.deepEqual([v.stage, v.lookups, v.misses], ["fail", order.indexOf(p) + 1, 1], `without ${p}`);
    }
  });
});

// ---------------------------------------------------------------------------------------------
// §22

describe("§22 which cycles are reached", () => {
  test("all 512 pass the input check; 329 pass the calculation; every failure is a reached admitted cycle by counters", () => {
    const all: string[] = [];
    const passing: string[] = [];
    const failures = { false: 0, true: 0 };
    const totals = { visits: 0, uses: 0, empty: 0, rows: 0, pairs: 0, ignored: 0, effective: 0, a: 0 };
    for (const act of [false, true]) {
      for (const digits of gridDigits()) {
        const c = gridCase(act, digits);
        const h = reviewClaim(c);
        all.push(h);
        const m = reviewModel(c);
        const v = verdictOf(h);
        assert.notEqual(v.stage, "inputs");
        if (m.cycle) {
          assert.deepEqual([v.stage, v.cycles, v.misses, v.fields], ["fail", 1, 0, 0], `${act} ${digits}`);
          failures[String(act) as "true" | "false"] += 1;
          continue;
        }
        assert.deepEqual([v.stage, v.cycles], ["pass", 0], `${act} ${digits}`);
        passing.push(h);
        const calc = calculated(h, GRAPH());
        const k = calculationCorrection(calc, 0);
        totals.visits += k.visits;
        totals.uses += k.uses;
        for (let u = 0; u < k.uses; u += 1) {
          const f = calculationIncomingUse(calc, u);
          totals.rows += f.rows;
          if (f.rows === 0) totals.empty += 1;
        }
        totals.pairs += k.pairs;
        for (let p = 0; p < k.pairs; p += 1) {
          const f = calculationPair(calc, 0, p);
          const mp = m.pairs[p]!;
          assert.deepEqual([hex(f.source), hex(f.target), f.disposition, f.effective], [mp.source, mp.target, mp.disposition, mp.effective]);
          if (f.disposition === "ignore") totals.ignored += 1;
          if (f.effective) totals.effective += 1;
        }
        totals.a += setSize(k.ports[0]!);
      }
    }
    assert.deepEqual([all.length, ...concatenation(all)], [512, 972374, "3250ba98436a72a588d89ef744f58bef5b65137e1b96609e52c70a63b36257d3"]);
    assert.deepEqual([passing.length, ...concatenation(passing)], [329, 597413, "68b69276a7e38225e49bcea8594cbf522ee2394d40e7c1687c7ca547adb376fc"]);
    // (16 − 4) × 2 × 2 = 48 with act false and (16 − 1) × 3 × 3 = 135 with act true.
    assert.deepEqual(failures, { false: 48, true: 135 });
    assert.deepEqual(totals, { visits: 739, uses: 1478, empty: 738, rows: 896, pairs: 688, ignored: 192, effective: 448, a: 261 });
  });

  test("false 1011 fails on disputes alone; the two all-standing claims and their empty controls fail by the answer alone", () => {
    const f1011 = gridCase(false, "1011");
    assert.deepEqual(digestOf(reviewClaim(f1011)), [1822, "b7d736d67bdc0519bc5f06889b5ff4703cb05310c643e3c2a50c852936707b39"]);
    const m = reviewModel(f1011);
    assert.ok(m.cycle);
    const standingAll = (mm: Model): Model => {
      const standing = new Map(mm.reached.map((r) => [r, true] as const));
      return { ...mm, cycle: false, standing, survivors: [A], pairs: mm.pairs.map((p) => ({ ...p, effective: p.disposition !== "ignore" })) };
    };
    const selfLoop = (role: string): ReviewCase => ({
      act: true, D: [A], roles: [role],
      components: [[{ source: A, target: A, role, n: 0n, d: 1n, context: null }]],
    });
    const controls: [string, ReviewCase, number, string][] = [
      ["false 1011, all standing", { ...f1011, claim: ports(standingAll(m)) }, 2304, "1e701e0106de02cd98195141c6d70ce4a58910fe65e826faf656cf766bf6e3ae"],
      ["role d self-loop, standing", { ...selfLoop("d"), claim: ports(standingAll(reviewModel(selfLoop("d")))) }, 794,
        "0640ce7a7ea2f0fa022adbfb88b66ee97f799f32ca03e1b52a21636c985d5361"],
    ];
    for (const [name, c, octets, digest] of controls) {
      const h = reviewClaim(c);
      assert.deepEqual(digestOf(h), [octets, digest], name);
      const v = verdictOf(h);
      assert.deepEqual([v.stage, v.cycles, v.fields, v.misses], ["fail", 1, 0, 0], name);
    }
    // Their empty controls: the same rows with the empty results also fail at the cycle.
    for (const c of [f1011, selfLoop("d")]) assert.deepEqual([verdictOf(reviewClaim({ ...c, claim: EMPTY_PORTS })).cycles], [1]);
  });

  test("zero role rows, the empty Text, d and s at a self-loop on A", () => {
    const selfLoop = (roles: string[]): ReviewCase => ({
      act: true, D: [A], roles, components: [roles.map((role) => ({ source: A, target: A, role, n: 0n, d: 1n, context: null }))],
    });
    const cases: [string, string[], string, number, string][] = [
      ["no rows", [], "pass", 367, "03e5f15a53a84ed24ea3222a56751df55d032abf26dfaca6c20b32b6d38ce4b2"],
      ["empty Text", [""], "pass", 755, "9b52b70a4a537e56d52268921e8ef21e18ad2dd9224435df451aee1c0b3505b3"],
      ["d", ["d"], "fail", 610, "ee08a7a0e78857134e4a5421acc29c6eba0944b14422c8ed6cca4051cb6798f2"],
      ["s", ["s"], "fail", 610, "b268152d90a6b673742c759e2d906c1452471e36f748885c49b07c65585ca252"],
    ];
    for (const [name, roles, expected, octets, digest] of cases) {
      const h = reviewClaim(selfLoop(roles));
      assert.deepEqual(digestOf(h), [octets, digest], name);
      const v = verdictOf(h);
      assert.equal(v.stage, expected, name);
      if (expected === "fail") assert.equal(v.cycles, 1, name);
    }
    // No rows: no entry, no visit, no decision; A keeps its empty cause sets and survives.
    const none = calculated(reviewClaim(selfLoop([])), GRAPH());
    const k = calculationCorrection(none, 0);
    assert.deepEqual([k.reached, k.visits, k.pairs, k.uses, calculationUses(none)], [1, 0, 0, 0, 0]);
    assert.deepEqual([setSize(k.ports[0]!), setSize(k.ports[1]!), setSize(k.ports[2]!)], [1, 1, 0]);
    assert.deepEqual(calculationVertex(none, 0, 0).visited, false);
    // The empty Text: one ignored self-loop, kept as a decision; its member has the empty role.
    const empty = calculated(reviewClaim(selfLoop([""])), GRAPH());
    const p = calculationPair(empty, 0, 0);
    assert.deepEqual([hex(p.source), hex(p.target), p.disposition, p.effective, p.members, p.tests], [A, A, "ignore", false, 1, [false, false]]);
  });
});

// ---------------------------------------------------------------------------------------------
// §23

describe("§23 two roles claim the same position", () => {
  const ptr = (role: string, over: Partial<Ptr> = {}): Ptr => ({ source: B, target: A, role, n: 0n, d: 1n, context: null, ...over });
  // u = (z, aa), both with z's coordinates. z holds d; aa holds d and s.
  const base: ReviewCase = { act: true, D: [A], roles: ["d", "s"], slot: [Z, AA], components: [[ptr("d")], [ptr("d"), ptr("s")]] };
  const cases: [string, ReviewCase, number, string][] = [
    ["as given", base, 2412, "7411eb2626f4b1b915abe08bcf7df983dbd0d626f314a3cccc8a93db8469ed74"],
    ["supply s in z too", { ...base, components: [[ptr("d"), ptr("s")], [ptr("d"), ptr("s")]] }, 2529,
      "25569dfc572a79917563414afe436b171d5d7fcec5167c7b0d3625c692ce87bb"],
    ["act false, dispute results", { ...base, act: false }, 2446, "099caf7a009548cf4824b13887645a074d9007f28030a0cc733bc1593da6d822"],
    ["position −1/2 and Some(\"\")", {
      ...base, components: base.components.map((ps) => ps.map((p) => ({ ...p, n: -1n, d: 2n, context: "" }))),
    }, 2415, "d8f0fa41ea725a3ea17d5a79a4c6c0757cb89e81661c681b3715808d8f78ec99"],
  ];

  test("the four claims by hand, each passing both checks; one pair with two members and every contribution", () => {
    for (const [name, c, octets, digest] of cases) {
      const h = reviewClaim(c);
      assert.deepEqual(digestOf(h), [octets, digest], name);
      const calc = calculated(h, GRAPH());
      // Table: aa then z, each d at A, d at B, s at A, s at B; uses visit A: d in z, aa; s in z, aa; then B.
      assert.deepEqual(positions(calc), [4, 0, 6, 2, 5, 1, 7, 3], name);
      const k = calculationCorrection(calc, 0);
      assert.deepEqual([k.reached, k.pairs, k.uses], [2, 1, 8], name);
      const p = calculationPair(calc, 0, 0);
      assert.equal(p.members, 2, `${name}: d and s stay distinct members`);
      const expect = c.act ? { tests: [true, true], winner: 0, disposition: "suppress" } : { tests: [false, true], winner: 1, disposition: "dispute" };
      assert.deepEqual([p.tests, p.winner, p.disposition, p.effective], [expect.tests, expect.winner, expect.disposition, true], name);
      // Members in Pointer order: d before s. d has both contributors (z's use 0, aa's use 1).
      const d = calculationMember(calc, 0, 0, 0);
      const s = calculationMember(calc, 0, 0, 1);
      assert.deepEqual(d.contributors, [{ use: 0, row: 0 }, { use: 1, row: 0 }], name);
      assert.deepEqual(s.contributors, name === "supply s in z too" ? [{ use: 2, row: 0 }, { use: 3, row: 0 }] : [{ use: 3, row: 0 }], name);
      for (const { use, row } of [...d.contributors, ...s.contributors]) {
        const back = calculationIncomingRow(calc, use, row);
        assert.equal(back.pair, 0);
      }
      assert.deepEqual(setSize(k.ports[0]!), c.act ? 0 : 1, name);
    }
  });
});

// ---------------------------------------------------------------------------------------------
// §24

describe("§24 which archive miss finishes the search", () => {
  const spec = lazyValue(() => inspectedSpec(fresh(hex(withdrawalMember(52)))));
  const claimOf = (keep: readonly number[]) => {
    const s = spec();
    const sorted = (refs: string[]) => refs.slice().sort((x, y) => cmp(hRef(x), hRef(y)));
    const causes: { o: HV; h: string }[] = [
      { o: { k: "rec", v: [hSet([]), hSet([]), hRef(ma)] }, h: ar(ar(), ar(), bs(ma)) },
      { o: { k: "rec", v: [hSet([]), hSet([]), hRef(N_REF)] }, h: ar(ar(), ar(), bs(N_REF)) },
      { o: { k: "rec", v: [hSet([]), hSet([hRef(N_REF)]), hRef(mb)] }, h: ar(ar(), ar(bs(N_REF)), bs(mb)) },
    ];
    causes.sort((x, y) => cmp(x.o, y.o));
    return item({
      pin: NEGATES_PIN, publications: [], at: s.at,
      args: [
        [1, ar(SEEDS_T, ar(...sorted([mb, ma]).map((r) => ar(bs(r)))))], [2, ar("00", "f5")], [3, ar(ROLES_T, ar(ar(tx("negates"))))],
      ],
      slots: [s.slots[3]!], restrictions: [], requests: keep.map((i) => s.requests[i]!),
      outputs: record([["survivors", SEEDS_T, ar(ar(bs(ma)))]]),
      candidates: record([["causes", CAUSES_T, ar(...causes.map((x) => x.h))], ["decisions", DECISIONS_T, ar(ar(tx("suppress"), "f5", bs(N_REF), bs(mb)))]]),
    });
  };
  const SIX = [2, 3, 4, 10, 11, 12];

  test("six entries pass: visits b, a, n at positions 3,0 then 4,1 then 5,2; M at b gives n → b; dropping position 2 fails at the last use", () => {
    assert.deepEqual(spec().slots[3]!.map(([name]) => name), ["M", "A"]);
    const h = claimOf(SIX);
    assert.deepEqual(digestOf(h), [1941, "1268366bb05fa60951cdf8c4360e7f1340150f2d68b35885fc21d66d61f4c9dd"]);
    const meter = new CalculationWork();
    const c = calculated(h, NEGATES_GRAPH(), meter);
    assert.deepEqual(positions(c), [3, 0, 4, 1, 5, 2]);
    const k = calculationCorrection(c, 0);
    assert.deepEqual([0, 1, 2].map((v) => hex(calculationVertex(c, 0, v).ref)), [mb, ma, N_REF]);
    assert.deepEqual(Array.from({ length: 6 }, (_, u) => calculationIncomingUse(c, u).rows), [1, 0, 0, 0, 0, 0]);
    assert.deepEqual([k.pairs, calculationPair(c, 0, 0).disposition, calculationPair(c, 0, 0).effective, hex(calculationPair(c, 0, 0).source)],
      [1, "suppress", true, N_REF]);
    const drop = claimOf(SIX.filter((i) => i !== 4));
    assert.deepEqual(digestOf(drop), [1740, "7c9220b5d2e76e7e378f2b6158c5ec8417835aa4322bdff8eab88505d5db9dc2"]);
    const v = verdictOf(drop, NEGATES_GRAPH());
    // The last use asks A at n: position 2 of the six, gone. Every earlier use found its entry.
    assert.deepEqual([v.stage, v.lookups, v.misses, v.fields], ["fail", 6, 1, 0]);
    // The other direction: every entry of the six has exactly one use, so no table answers for another.
    for (let e = 0; e < 6; e += 1) assert.equal(calculationEntryUses(c, e).length, 1);
  });
});

// ---------------------------------------------------------------------------------------------
// §24 against a 4.10 run from the signed Withdraw fixture

describe("§24 produced by 4.10 from signed Withdraw deliveries", () => {
  const inputs = (level: "basis" | "replay"): Inputs => ({
    selection: () => selectionOf(NEGATES, []),
    args: () => [
      ["idle", value(standalone("00", "f4"))],
      ["D", value(standalone(SEEDS_T, ar(...[mb, ma].sort((x, y) => cmp(hRef(x), hRef(y))).map((r) => ar(bs(r))))))],
      ["act", value(standalone("00", "f5"))],
      ["roles", value(standalone(ROLES_T, ar(ar(tx("negates")))))],
    ],
    answers: ["survivors"], candidates: ["causes", "decisions"], level,
    table: (log) => labTableOf(labOf("withdraw"), log as Call[]),
    assignments: [["u", [2, 3]]],
  });

  test("Basis and Replay both give the 1,941 octets; after transport with every route closed the calculation reproduces the run", () => {
    for (const level of ["basis", "replay"] as const) {
      const p = produce(inputs(level));
      const b = checkItem(p.r, 1941, "1268366bb05fa60951cdf8c4360e7f1340150f2d68b35885fc21d66d61f4c9dd");
      const calls = p.log.length;
      const transported = fresh(hex(basisBytes(b)));
      const c = calculated(transported, selectionGraph(inputs(level).selection()));
      assert.equal(p.log.length, calls, "no route after production");
      const run = runOf(p.r);
      const theirs = runCorrection(run, 0, 0);
      assert.ok(theirs.executed);
      assert.deepEqual(calculationCorrection(c, 0).ports.map(enc), theirs.ports.map((x) => enc(x.value)));
      // Every incoming use of the run reaches the same table position as the calculation's use.
      const shared = runShared(run);
      const byDemand: number[] = [];
      for (let e = 0; e < sharedEntries(shared); e += 1) {
        for (const u of sharedUses(shared, e)) {
          assert.equal(u.kind, "incoming");
          byDemand[u.demand] = linkPosition(p.r.links!, e);
        }
      }
      assert.deepEqual(byDemand, [3, 0, 4, 1, 5, 2]);
      assert.deepEqual(positions(c), byDemand);
      // idle = false was supplied to the run; the Basis leaves it out, and the calculation never binds it.
      assert.deepEqual(calculationCorrection(c, 0).parameters.map(([n]) => n), ["act"]);
    }
  });
});
