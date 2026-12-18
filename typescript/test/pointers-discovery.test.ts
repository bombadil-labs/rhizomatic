// Slice 4.15 (docs/alg2/4-15-source-pointers.md), evidence 2: vectors/alg2/discovery.md §17 through
// received Basis items. The graph is a → f of §8 with the incoming group of §12, both roles, L and R
// each supplying all four rows of pointers(a). Claims carry exactly the requests and results of the
// chosen graph (f, a and b only; nothing cites a), assembled by the hand encoders and model of
// ./pointers-fixture.ts. The union and environment bytes are checked against the published digests
// before any calculation. Every expected hit and decision is derived by hand from §17's text.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { calculateBasis, calculationPair, calculationSite, calculationSourceRead, calculationSourceRow, CalculationWork, type BasisCalculation } from "../src/calculation.ts";
import { checkBasisInputs } from "../src/inputs.ts";
import { encodeValue, makeValue, prepareSource, ValueWork, type Value } from "../src/value.ts";
import { ar, bs, hex, POINTER_T, rec, sha, tg, tx, unhex } from "./hand.ts";
import { calculated, fresh } from "./calculation-fixture.ts";
import { graphOf } from "./restrictions-helpers.ts";
import { a, b, f } from "./shared-pointers-fixture.ts";
import { checkProgram } from "./headers-fixture.ts";
import { ruleOf } from "./handoff-fixture.ts";
import type { Ptr } from "./incoming-fixture.ts";
import {
  pClaim, pEntries, pModel, PX, srcHex, tOcc, tRef, tText, unionHex, type Judged, type PairCtx, type PWorld, type SrcRow,
} from "./pointers-fixture.ts";

const enc = (v: Value) => hex(encodeValue(v).bytes);
const digestOf = (h: string) => [h.length / 2, sha(h)] as const;
const STANDALONE = "85" + tx("rhizomatic.value") + "02" + tx("preview.1");
const range = (n: number) => Array.from({ length: n }, (_, i) => i);

// ---------------------------------------------------------------------------------------------
// §8's a → f: the pointers of a, the incoming rows of §12 and b's one quotes citation

const ROW: readonly SrcRow[] = [
  { pos: 0n, role: "uses", target: tRef(f), ctx: null },
  { pos: 1n, role: "uses", target: tRef(f), ctx: null },
  { pos: 2n, role: "quotes", target: tRef(f), ctx: "c" },
  { pos: 3n, role: "uses", target: tOcc(f, 0), ctx: null },
];
const inc = (source: string, n: bigint, role: string, context: string | null): Ptr => ({ source, target: f, role, n, d: 1n, context });
/** L holds a (and c); R holds a and b. §12's demands: quotes L, quotes R, uses L, uses R. */
const INCOMING = {
  L: [inc(a, 2n, "quotes", "c"), inc(a, 0n, "uses", null), inc(a, 1n, "uses", null)],
  R: [inc(b, 0n, "quotes", null), inc(a, 2n, "quotes", "c"), inc(a, 0n, "uses", null), inc(a, 1n, "uses", null)],
};
const B_ROWS: readonly SrcRow[] = [{ pos: 0n, role: "quotes", target: tRef(f), ctx: null }];

// The literal forms O, C and U of §17 on the predicate's Pointer p.
const O = PX.eq(PX.pf("target"), PX.lit("0a", tg.occ(f, 0)));
const Cx = PX.eq(PX.pf("context"), PX.lit(ar("0b", "02"), ar(tx("c"))));
const U = PX.eq(PX.pf("role"), PX.text("uses"));
const RULE17 = ruleOf([
  [PX.matching(O), "ignore"],
  [PX.pointer(PX.and(O, Cx)), "ignore"],
  [PX.and(PX.pointer(O), PX.matching(Cx)), "dispute"],
  [PX.or(PX.matching(U), PX.pointer(U)), "suppress"],
  [PX.and(PX.pointer(Cx), PX.pointer(O)), "ignore"],
], "ignore");
const NEG = ruleOf([[PX.not(PX.pointer(Cx)), "suppress"]], "ignore");
const P17 = checkProgram(RULE17);
const PNEG = checkProgram(NEG);

const isO = (t: { tag: number; hex: string }) => t.tag === 9 && t.hex === tg.occ(f, 0);
/** §17's tests by hand: each site's satisfying indices in its own domain. */
function decide17(x: PairCtx): Judged {
  const u = x.union!;
  const m = x.members;
  const P = (fn: (r: SrcRow) => boolean) => range(u.length).filter((i) => fn(u[i]!.row));
  const M = (fn: (p: Ptr) => boolean) => range(m.length).filter((i) => fn(m[i]!.ptr));
  const pO = P((r) => isO(r.target));
  const pOC = P((r) => isO(r.target) && r.ctx === "c");
  const mO = M(() => false); // a matching Pointer targets Ref(t), never an Occurrence
  const mC = M((p) => p.context === "c");
  const mU = M((p) => p.role === "uses");
  const pU = P((r) => r.role === "uses");
  const pC = P((r) => r.ctx === "c");
  const hits = [mO, pOC, pO, mC, mU, pU, pC, pO];
  const tests = [mO.length > 0, pOC.length > 0, pO.length > 0 && mC.length > 0, mU.length > 0 || pU.length > 0, pC.length > 0 && pO.length > 0];
  return { tests, hits };
}
const KINDS17 = ["matching", "pointer", "pointer", "matching", "matching", "pointer", "pointer", "pointer"] as const;
const SITES17: readonly (readonly [number, number])[] = [[0, 0], [1, 0], [2, 0], [2, 1], [3, 0], [3, 1], [4, 0], [4, 1]];
const decideNeg = (x: PairCtx): Judged => {
  const pC = range(x.union!.length).filter((i) => x.union![i]!.row.ctx === "c");
  return { tests: [pC.length === 0], hits: [pC] };
};

function world(o: { roles?: readonly string[]; L?: readonly SrcRow[]; R?: readonly SrcRow[]; neg?: boolean } = {}): PWorld {
  return {
    D: [f], roles: o.roles ?? ["quotes", "uses"], slots: { u: ["L", "R"], h: ["L"], p: ["L"] }, incoming: INCOMING,
    sources: { L: { [a]: o.L ?? ROW }, R: { [a]: o.R ?? ROW, [b]: B_ROWS } }, mask: 0, pointers: true,
    kinds: o.neg ? ["pointer"] : KINDS17, dispositions: o.neg ? ["suppress"] : ["ignore", "ignore", "dispute", "suppress", "ignore"], fallback: "ignore",
    decide: o.neg ? decideNeg : decide17,
  };
}
function run(w: PWorld, program = P17): { c: BasisCalculation; m: ReturnType<typeof pModel> } {
  const m = pModel(w);
  const c = calculated(pClaim(w, program), graphOf(program, []));
  // Every pair and site against the model.
  m.pairs.forEach((p, i) => {
    const x = calculationPair(c, 0, i);
    assert.deepEqual([hex(x.source), hex(x.target), x.tests, x.winner, x.disposition, x.sourceRead], [p.source, p.target, p.tests, p.winner, p.disposition, p.sourceRead]);
    const sites = w.kinds.length === 1 ? [[0, 0] as const] : SITES17;
    sites.forEach(([t, s], k) => assert.deepEqual(calculationSite(c, 0, i, t, s), { kind: w.kinds[k], hits: p.hits[k] }, `pair ${i} site ${k}`));
  });
  return { c, m };
}
/** The a → f pair of a calculation and model. */
const af = (m: ReturnType<typeof pModel>) => m.pairs.findIndex((p) => p.source === a && p.target === f);
const sorted = (rows: readonly SrcRow[]) => rows.slice().sort((x, y) => (x.ctx === null ? 0 : 1) - (y.ctx === null ? 0 : 1) || Number(x.pos - y.pos));

describe("§17 by hand first: the four unions and the environment at position 3", () => {
  test("published lengths and digests", () => {
    const subsets: [readonly number[], number, string][] = [
      [[0, 1, 3, 2], 573, "aca5a7d1547df8aaf019e7edaa0ddcfea765d32ebfe6921961e7199fc6d23765"],
      [[0, 1, 2], 456, "f910374af2b3d2dedb47843828fb1c8afb0a518b0ba660b412d2fb817e706243"],
      [[3], 221, "3275742f5c27906493e851793736226c5309b1b0460cb58bdb3b9f4554d6a75b"],
      [[], 104, "5e34da3baeba06bc890376e7304737b53fcf09e08dbe3ffb78d88f2f82636616"],
    ];
    for (const [order, octets, digest] of subsets) {
      // The typed row order of the subset is the published row order.
      assert.deepEqual(sorted(order.map((i) => ROW[i]!)).map((r) => Number(r.pos)), order);
      assert.deepEqual(digestOf(unionHex(a, order.map((i) => ROW[i]!))), [octets, digest]);
    }
    const env = STANDALONE + rec(["p", POINTER_T], ["pair", rec(["source", "06"], ["target", "06"])]) + ar(srcHex(a, ROW[3]!), ar(bs(a), bs(f)));
    assert.deepEqual(digestOf(env), [261, "a9bbd698a2f01c650e22a8cb3c6ffac634ad93f16dd08aa5897627dbdb4e07d0"]);
  });
});

describe("§17 one index, two witnesses, through a received item", () => {
  test("both roles: the two hits at index 2 name positions 3 and 2; test 2 wins; every list as published", () => {
    const { c, m } = run(world());
    const p = af(m);
    assert.equal(p, 0, "a → f is encountered first (quotes in L)");
    // Published witness lists, by hand from §17's table.
    assert.deepEqual(m.pairs[p]!.hits, [[], [], [2], [2], [0, 1], [0, 1, 2], [3], [2]]);
    assert.deepEqual([m.pairs[p]!.tests, m.pairs[p]!.winner, m.pairs[p]!.disposition], [[false, false, true, true, true], 2, "dispute"]);
    // The pointer hit at 2 is union row 2 = position 3, from (L, 2) and (R, 2); the matching hit at 2 is member 2 = position 2.
    const read = calculationSourceRead(c, 0, calculationPair(c, 0, p).sourceRead!);
    assert.equal(enc(read.union), unionHex(a, [ROW[0]!, ROW[1]!, ROW[3]!, ROW[2]!]));
    const row2 = calculationSourceRow(c, 0, calculationPair(c, 0, p).sourceRead!, 2);
    assert.ok(enc(row2.pointer).endsWith(srcHex(a, ROW[3]!)));
    assert.deepEqual(row2.contributors, [{ use: read.first, row: 2 }, { use: read.first + 1, row: 2 }]);
    // Environment at position 3: the pair part is the calculation's own pair.
    assert.equal(enc(calculationPair(c, 0, p).pair), STANDALONE + rec(["source", "06"], ["target", "06"]) + ar(bs(a), bs(f)));
    // b → f: pointers(b) is a second read (L's answer empty); the fallback ignores it.
    const q = m.pairs.findIndex((x) => x.source === b);
    assert.deepEqual([m.pairs[q]!.disposition, calculationSourceRead(c, 0, 1).misses.length], ["ignore", 1]);
  });

  test("other role selections: only uses, then only quotes", () => {
    const uses = run(world({ roles: ["uses"] })).m;
    const pu = uses.pairs[af(uses)]!;
    // M has positions 0 and 1; test 2 loses its C witness; test 3 wins; P(C) still [3].
    assert.deepEqual([pu.hits[3], pu.hits[6], pu.winner, pu.disposition], [[], [3], 3, "suppress"]);
    const quotes = run(world({ roles: ["quotes"] })).m;
    const pq = quotes.pairs[af(quotes)]!;
    // M has just position 2 at index 0: test 2 wins with P [2], M [0]; M(U) none, P(U) three.
    assert.deepEqual([pq.hits[2], pq.hits[3], pq.hits[4], pq.hits[5], pq.winner], [[2], [0], [], [0, 1, 2], 2]);
  });

  test("decide on the supplied rows: the four local subsets, and the negated test", () => {
    const cases: [readonly number[], readonly number[], number, readonly number[], readonly number[], readonly number[]][] = [
      [[0, 1, 3, 2], [2, 3, 4], 2, [2], [3], [0, 1, 2]],
      [[0, 1, 2], [3], 3, [], [2], [0, 1]],
      [[3], [2, 3], 2, [0], [], [0]],
      [[], [3], 3, [], [], []],
    ];
    for (const [subset, trueTests, winner, pO, pC, pU] of cases) {
      const rows = subset.map((i) => ROW[i]!);
      const { m } = run(world({ L: rows, R: rows }));
      const p = m.pairs[af(m)]!;
      assert.deepEqual([range(5).filter((t) => p.tests[t]), p.winner, p.hits[2], p.hits[6], p.hits[5]], [trueTests, winner, pO, pC, pU], subset.join(","));
      // Even with the empty Set, M(C) has [2].
      assert.deepEqual(p.hits[3], [2]);
    }
    // Suppress if not P(C): the empty Set wins test 0; the full Set gives P(C) [3] and the fallback.
    const empty = run(world({ L: [], R: [], neg: true }), PNEG).m;
    assert.deepEqual([empty.pairs[af(empty)]!.hits[0], empty.pairs[af(empty)]!.disposition], [[], "suppress"]);
    const full = run(world({ neg: true }), PNEG).m;
    assert.deepEqual([full.pairs[af(full)]!.hits[0], full.pairs[af(full)]!.winner, full.pairs[af(full)]!.disposition], [[3], null, "ignore"]);
    // Either store withholding its required response: the pair gets no judgment, the calculation fails at that use.
    const w = world();
    const all = pEntries(w, pModel(w));
    for (const drop of all.filter((e) => e.index === "pointers" && e.key.includes(bs(a)))) {
      const r = checkBasisInputs(fresh(pClaim(w, P17, { entries: all.filter((e) => e !== drop) })), graphOf(P17, []));
      assert.ok(r.ok);
      const meter = new CalculationWork();
      assert.equal(calculateBasis(r.inputs, meter).ok, false);
      assert.deepEqual([meter.misses, meter.fields, meter.pointerRuns], [1, 0, 0]);
    }
  });

  test("change a context alone, two rows at one position, an empty role and a context no body can carry; the prepared path refuses them", () => {
    // Context of position 2 in the source rows only: M(C) keeps [2]; P(C) loses its hit; test 4 fails.
    const moved = ROW.map((r) => (r.pos === 2n ? { ...r, ctx: "e" } : r));
    const mm = run(world({ L: moved, R: moved })).m;
    const pm = mm.pairs[af(mm)]!;
    assert.deepEqual([pm.hits[3], pm.hits[6], pm.tests[4]], [[2], [], false]);
    // Two distinct rows at position 2 within L's answer, and across answers in R: both kept as rows.
    const twin = { ...ROW[2]!, ctx: "e" };
    const both = run(world({ L: [...ROW, twin], R: [...ROW.slice(0, 2), ROW[3]!, twin] }));
    const pb = both.m.pairs[af(both.m)]!;
    const read = calculationSourceRead(both.c, 0, calculationPair(both.c, 0, af(both.m)).sourceRead!);
    assert.equal(read.rows, 5);
    // Union rows: 0, 1, 3 (None), then Some("c") at 2, Some("e") at 2.
    assert.deepEqual(pb.union!.map((u) => [Number(u.row.pos), u.row.ctx]), [[0, null], [1, null], [3, null], [2, "c"], [2, "e"]]);
    assert.deepEqual([pb.hits[6], calculationSourceRow(both.c, 0, 0, 3).contributors.length, calculationSourceRow(both.c, 0, 0, 4).contributors.length], [[3], 1, 2]);
    // Each of the two rows at position 2 keeps its own Pointer.
    assert.ok(enc(calculationSourceRow(both.c, 0, 0, 3).pointer).endsWith(srcHex(a, ROW[2]!)));
    assert.ok(enc(calculationSourceRow(both.c, 0, 0, 4).pointer).endsWith(srcHex(a, twin)));
    // An empty role and a Some context on a Text target: kept and judged as supplied.
    const odd: SrcRow[] = [{ pos: 4n, role: "", target: tRef(f), ctx: null }, { pos: 5n, role: "uses", target: tText("x"), ctx: "c" }];
    const weird = run(world({ L: [...ROW, ...odd], R: ROW }));
    const pw = weird.m.pairs[af(weird.m)]!;
    // Union order: None rows at positions 0, 1, 3, 4, then Some("c") at 2 and 5.
    assert.deepEqual(pw.union!.map((u) => Number(u.row.pos)), [0, 1, 3, 4, 2, 5]);
    assert.deepEqual([pw.union!.length, pw.hits[5], pw.hits[6]], [6, [0, 1, 2, 5], [4, 5]]);
    // The prepared input path of 3.35 still rejects each fault on the same union.
    const ref = makeValue({ kind: "ref" }, { kind: "ref", address: unhex(a) }, new ValueWork());
    assert.ok(ref.ok);
    const unionOf = (x: { c: BasisCalculation; m: ReturnType<typeof pModel> }) => calculationSourceRead(x.c, 0, calculationPair(x.c, 0, af(x.m)).sourceRead!).union;
    assert.throws(() => prepareSource(ref.value, unionOf(both)), TypeError);
    assert.throws(() => prepareSource(ref.value, unionOf(weird)), TypeError);
    for (const one of odd) {
      const single = run(world({ L: [...ROW, one], R: ROW }));
      assert.throws(() => prepareSource(ref.value, unionOf(single)), TypeError);
    }
    // And accepts the honest union.
    prepareSource(ref.value, unionOf(run(world())));
  });
});
