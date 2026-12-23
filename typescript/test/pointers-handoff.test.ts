import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { basisBytes, basisRequest } from "../src/replay.ts";
import { calculateBasis } from "../src/replay.ts";
import { correctionStanding } from "./helpers/correct.ts";
import { checkBasisInputs } from "../src/replay.ts";

import { linkPosition } from "../src/replay.ts";
import { selectionGraph } from "../src/program.ts";

import { inspectStanding, standingTarget } from "../src/internal/standing-handle.ts";
import { ruleTest, type Value } from "../src/value.ts";

import { ar, bodyHex, bs, J, pointer, POINTER_T, REF_KEY_T, refKey, response, row, sha, tg, tx, unhex, type BodySpec } from "./hand.ts";
import { calculated, concatenation, fresh, produce } from "./calculation-fixture.ts";
import { checkItem, runOf, type Inputs } from "./produce-fixture.ts";
import { selectionOf } from "./root-fixture.ts";
import { declared } from "./threshold-fixture.ts";
import { decl, opd, program } from "./policy-fixture.ts";
import { CAUSES_T, correctOp, DECISIONS_T, ROLES_T, RX, ruleOf, SEEDS_T } from "./handoff-fixture.ts";
import { inspectedSpec } from "./basis-fixture.ts";
import { item } from "./inputs-fixture.ts";
import {
  a, b, c as C_REF, column, d, dOf, f, hex, lab, offerFresh, qIn, qPtr, R0, rolesOf, ROLES2, UNION_HEX, W, W0, type Holdings, type Store,
} from "./shared-pointers-fixture.ts";
import { PX } from "./pointers-fixture.ts";
import { trace, useOf } from "./helpers/calculations.ts";
import { PAIR15_T } from "./helpers/relay.ts";
import { SH, SS, TH, TS } from "./helpers/rules.ts";
import { RT } from "./helpers/standing.ts";
import { enc } from "./helpers/values.ts";
import { inspectJudgment, judgmentEntry, judgmentSite, judgmentSiteKind } from "./helpers/value-runners.ts";
import { correctionJudgment, correctionOccurrences, correctionSourceContributors, correctionSourceRead, correctionSources, inspectCorrection } from "./helpers/correct.ts";
import { sharedUse, sharedUseCount } from "./helpers/shared.ts";
import { runCorrection, runShared } from "./helpers/program-run.ts";

const sel = (n: string) => RX.field(RX.row, n);
const T0_16 = RX.kase(sel(SH), RX.bool(true), "s", RX.kase(sel(TH), RX.bool(true), "t", RX.not(RX.bin("member", RX.field(RX.local("s"), "author"), sel(SS)))));
const T1_16 = RX.kase(sel(SH), RX.bool(false), "s", RX.kase(sel(TH), RX.bool(false), "t", PX.eq(RX.field(RX.local("s"), "author"), RX.field(RX.local("t"), "author"))));
const QQ = PX.eq(PX.pf("role"), PX.text("quotes"));
const TEST3 = PX.or(RX.bool(true), PX.matching(PX.and(QQ, RX.bin("member", PX.lit("07", bs(J)), PX.pairf(TS)))));
const O = PX.eq(PX.pf("target"), PX.lit("0a", tg.occ(f, 0)));
const Cx = PX.eq(PX.pf("context"), PX.lit(ar("0b", "02"), ar(tx("c"))));
const X = PX.eq(PX.extract(6, PX.pf("target")), PX.some(PX.pairf("target")));
const TEST0 = PX.and(PX.eq(sel("source"), PX.lit("06", bs(a))), RX.not(PX.and(PX.pointer(O), PX.matching(Cx))));
const TEST5 = PX.or(RX.bool(true), PX.pointer(X));
const RULE18 = ruleOf([[TEST0, "ignore"], [PX.eq(RX.row, RX.param("expected")), "ignore"], [T0_16, "ignore"], [T1_16, "suppress"], [TEST3, "dispute"],
  [TEST5, "dispute"]], "dispute");
const OUTPUTS = [
  decl.out("survivors", SEEDS_T, opd("fix", "survivors")), decl.out("causes", CAUSES_T, opd("fix", "causes")),
  decl.out("decisions", DECISIONS_T, opd("fix", "decisions")),
];
const programOf = (rule: string, params = [decl.param("D", "relation", SEEDS_T), decl.param("expected", "value", PAIR15_T), decl.param("roles", "relation", ROLES_T)]) =>
  program({
    params, slots: [decl.slot("u"), decl.slot("h"), decl.slot("p")],
    instructions: [decl.ins("fix", correctOp(opd("D"), "u", opd("roles"), "h", "p", rule))], outputs: OUTPUTS,
  });
const P18 = programOf(RULE18);

/** The §16 binding of columns L, R, E: S = L,R (or reversed), H = E,L, P = R,L. The slot S is named u:
 * a slot name cannot also be a local binder, and §16's tests bind s and t. */
function inputs18(expected: Value, o: { S?: number[]; roles?: Value; vary?: Parameters<typeof lab>[0] } = {}): Inputs {
  return {
    selection: () => selectionOf(P18, []),
    args: () => [["D", dOf(f)], ["expected", expected], ["roles", o.roles ?? ROLES2()]],
    answers: ["survivors"], candidates: ["causes", "decisions"], level: "replay",
    table: () => lab(o.vary ?? {}).columns.map(declared),
    assignments: [["u", o.S ?? [0, 1]], ["h", [2, 0]], ["p", [1, 0]]],
  };
}

const byKind = (xs: readonly [string, number][], kind: string) => xs.filter(([k]) => k === kind).map(([, e]) => e);
const sortedPairs = (xs: readonly [string, number][]) => xs.map(([k, e]) => `${k} ${e}`).sort();

/**
 * Produce, transport, calculate with routes closed, and compare with the run by site, request and
 * row: per kind the same entries in the same order, the same multiset overall; per pair the same
 * judgment, source Ref, union and pointer hits; matching hits by their actual Pointers; per read
 * the same contributors as (source demand, local row); every vertex's standing and all three ports.
 */
function compared(o: Inputs) {
  const p = produce(o);
  const b = checkItem(p.r, null, null);
  const calls = p.log.length;
  const transported = hex(basisBytes(b));
  const c = calculated(transported, selectionGraph(o.selection()));
  assert.equal(p.log.length, calls, "no route after production");
  const run = runOf(p.r);
  const shared = runShared(run);
  const theirs: [string, number][] = [];
  for (let u = 0; u < sharedUseCount(shared); u += 1) {
    const x = sharedUse(shared, u);
    theirs.push([x.kind, linkPosition(p.r.links!, x.entry)]);
  }
  const mine = trace(c);
  for (const kind of ["incoming", "endpoint", "source"]) assert.deepEqual(byKind(mine, kind), byKind(theirs, kind), `${kind} uses in order`);
  assert.deepEqual(sortedPairs(mine), sortedPairs(theirs), "the same requests");
  const k = c.corrections[0]!;
  const r = runCorrection(run, k.instance, k.instruction);
  assert.ok(r.executed);
  const x = r.correction;
  assert.deepEqual(k.ports.map(enc), r.ports.map((v) => enc(v.value)), "ports");
  assert.deepEqual([k.visits, k.pairs.length, k.sourceReads.length], [inspectCorrection(x).visits, inspectCorrection(x).pairs, correctionSources(x)!.reads]);
  // Standing at every vertex, by its causes row on both sides.
  const st = correctionStanding(x);
  for (let row = 0; row < inspectStanding(st).targets; row += 1) {
    const ours = c.corrections[0]!.causes[row]!;
    const t = standingTarget(st, row);
    assert.deepEqual([hex(ours.target), ours.standing], [hex(t.target), t.standing]);
    assert.equal(c.corrections[0]!.vertices[ours.vertex]!.standing, t.standing);
  }
  // Source reads in the same first-need order, with the same Ref, union and contributors.
  for (let read = 0; read < k.sourceReads.length; read += 1) {
    const ours = k.sourceReads[read]!;
    const run2 = correctionSourceRead(x, read);
    assert.deepEqual([hex(ours.ref), enc(ours.union), ours.rows.length], [hex(run2.ref), enc(run2.union), run2.rows]);
    for (let row = 0; row < ours.rows.length; row += 1) {
      const local = c.corrections[0]!.sourceReads[read]!.rows[row]!.contributors.map(({ use, row: rr }) => {
        const su = useOf(c.uses[use], "source");
        return { demand: 2 * su.read + su.member, row: rr };
      });
      assert.deepEqual(local, correctionSourceContributors(x, read, row).map((q) => ({ demand: q.demand, row: q.row })));
    }
  }
  // Each pair: the same judgment; pointer hits equal; matching hits by the actual Pointers behind them.
  for (let q = 0; q < k.pairs.length; q += 1) {
    const ours = c.corrections[0]!.pairs[q]!;
    const j = correctionJudgment(x, ours.decision);
    assert.ok(j !== null);
    const jf = inspectJudgment(j);
    assert.deepEqual([ours.tests, ours.winner, ours.disposition], [jf.tests, jf.winner, jf.disposition]);
    for (let t = 0; t < ours.tests.length; t += 1) {
      const { sites } = ruleTest(k.rule, t);
      for (let s = 0; s < sites; s += 1) {
        const site = c.corrections[0]!.pairs[q]!.sites[t]![s]!;
        assert.equal(site.kind, judgmentSiteKind(j, t, s));
        const { witnesses } = judgmentSite(j, t, s);
        if (site.kind === "pointer") assert.deepEqual(site.hits, witnesses);
        else {
          const producedPointers: string[] = witnesses.map((i) => enc(judgmentEntry(j, i))).sort();
          const received = site.hits.map((i) => enc(c.corrections[0]!.pairs[q]!.members[i]!.pointer)).sort();
          assert.deepEqual(received, producedPointers);
        }
      }
    }
  }
  return { p, b, c, x, transported };
}
describe("§18 one source read behind two judgments, produced by 4.10 and calculated after transport", () => {
  test("W: visits f,a,b,c,d; reads a,b,c,d; decisions rows, hits, unions, contributors and misses as published", () => {
    const { c } = compared(inputs18(W));
    const k = c.corrections[0]!;
    assert.deepEqual([k.visits, k.pairs.length, k.sourceReads.length], [5, 5, 4]);
    assert.deepEqual(Array.from({ length: 5 }, (_, v) => hex(c.corrections[0]!.vertices[v]!.ref)), [f, a, b, C_REF, d]);
    const table: [string, string, number, number, number[], number[], number[]][] = [
      [a, f, 4, 0, [2], [2], [0, 1, 3]],
      [b, f, 2, 1, [], [], [0]],
      [C_REF, a, 1, 2, [], [], [0]],
      [C_REF, b, 0, 2, [], [], [1]],
      [d, C_REF, 3, 3, [], [], [0]],
    ];
    table.forEach(([source, target, decision, read, pO, mC, pX], q) => {
      const x = c.corrections[0]!.pairs[q]!;
      assert.deepEqual([hex(x.source), hex(x.target), x.decision, x.sourceRead], [source, target, decision, read], `pair ${q}`);
      assert.deepEqual([c.corrections[0]!.pairs[q]!.sites[0]![0]!.hits, c.corrections[0]!.pairs[q]!.sites[0]![1]!.hits, c.corrections[0]!.pairs[q]!.sites[5]![0]!.hits], [pO, mC, pX], `pair ${q}`);
      assert.equal(c.corrections[0]!.decisions[decision]!, q);
      // Test 4's matching list is empty everywhere.
      assert.deepEqual(c.corrections[0]!.pairs[q]!.sites[4]![0]!, { kind: "matching", hits: [] });
    });
    assert.deepEqual([c.corrections[0]!.pairs[0]!.tests.map((t, i) => (t ? i : -1)).filter((i) => i >= 0), c.corrections[0]!.pairs[0]!.winner], [[3, 4, 5], 3]);
    // Decisions 1 and 0 keep read 2 though both suppressions are ineffective.
    assert.deepEqual(c.corrections[0]!.sourceReads[2]!.pairs, [2, 3]);
    // At a → f the two hits at index 2: union row 2 is position 3, member 2 is position 2.
    const rowOf = (read: number, rowAt: number) => c.corrections[0]!.sourceReads[read]!.rows[rowAt]!;
    const r0 = c.corrections[0]!.sourceReads[0]!;
    // Contributors per row as (source demand, local row): (0,i) and (1,i) for each row i of read 0.
    for (let i = 0; i < 4; i += 1) assert.deepEqual(rowOf(0, i).contributors.map((x) => [x.use - r0.first, x.row]), [[0, i], [1, i]]);
    // Position 3's copy at source row 3 of each store, and the incoming quotes of position 2 at (0,0) and (1,1).
    const quotes = c.corrections[0]!.pairs[0]!.members[2]!.contributors.map((x) => [x.use - c.corrections[0]!.vertices[0]!.first, x.row]);
    assert.deepEqual(quotes, [[0, 0], [1, 1]]);
    // Read union positions, and the published concatenation of the four unions in read order.
    assert.deepEqual([0, 1, 2, 3].map((i) => enc(c.corrections[0]!.sourceReads[i]!.union)), UNION_HEX);
    assert.deepEqual(concatenation(UNION_HEX), [1351, "93fbf40ca926c2fcfbaa84b5972c34005d2c6ed5f50aac33d60a074cb5bfd993"]);
    // Source misses 2, 5 and 6 as source demands.
    const misses = [0, 1, 2, 3].flatMap((i) => c.corrections[0]!.sourceReads[i]!.misses.map((u) => 2 * useOf(c.uses[u], "source").read + c.uses[u]!.member));
    assert.deepEqual(misses, [2, 5, 6]);
    // Each source copy's address leads back to its read and row.
    for (let i = 0; i < 4; i += 1) {
      const r = c.corrections[0]!.sourceReads[i]!;
      for (let row = 0; row < r.rows.length; row += 1) {
        for (const q of rowOf(i, row).contributors) assert.deepEqual({ correction: useOf(c.uses[q.use], "source").correction, read: useOf(c.uses[q.use], "source").read, unionRow: useOf(c.uses[q.use], "source").rows[q.row]! }, { correction: 0, read: i, unionRow: row });
      }
    }
  });

  test("the source responses as published, from the transported table", () => {
    const { b, c } = compared(inputs18(W));
    const responses: string[] = [];
    for (let i = 0; i < 4; i += 1) {
      const r = c.corrections[0]!.sourceReads[i]!;
      for (let j = 0; j < 2; j += 1) {
        const e = c.uses[r.first + j]!.entry;
        const q = basisRequest(b, e);
        assert.ok(q.response.form === "rows");
        responses.push(enc(q.response.rows));
      }
    }
    assert.deepEqual(concatenation(responses), [2236, "49eb50c80ef9f663a212971439027514c7cc82ba751573406f8d3ad46473071f"]);
  });

  test("W0: visits f,b,c,d; read 2 first at b for c → b alone with P(X) [1]; decisions rows 0,2,1,3", () => {
    const { c } = compared(inputs18(W0));
    const k = c.corrections[0]!;
    assert.deepEqual(Array.from({ length: k.visits }, (_, v) => hex(c.corrections[0]!.vertices[v]!.ref)), [f, b, C_REF, d]);
    assert.deepEqual(k.pairs.map((p) => p.decision), [0, 2, 1, 3]);
    // a → f passes test 1 and ignores, keeping its source use and every witness.
    const af = c.corrections[0]!.pairs[0]!;
    assert.deepEqual([af.winner, af.disposition, af.sourceRead, c.corrections[0]!.pairs[0]!.sites[0]![0]!.hits, c.corrections[0]!.pairs[0]!.sites[5]![0]!.hits], [1, "ignore", 0, [2], [0, 1, 3]]);
    const cb = c.corrections[0]!.pairs[2]!;
    assert.deepEqual([hex(cb.source), hex(cb.target), cb.sourceRead, c.corrections[0]!.pairs[2]!.sites[5]![0]!.hits, c.corrections[0]!.sourceReads[2]!.pairs], [C_REF, b, 2, [1], [2]]);
  });

  test("S reversed reads b,a,c,d; only quotes reads a,b with M(C) [0] at a → f", () => {
    const rev = compared(inputs18(W, { S: [1, 0] })).c;
    assert.deepEqual([0, 1, 2, 3].map((i) => hex(rev.corrections[0]!.sourceReads[i]!.ref)), [b, a, C_REF, d]);
    const uses = rev.corrections[0]!.sourceReads[2]!.pairs.map((q) => [hex(rev.corrections[0]!.pairs[q]!.target), rev.corrections[0]!.pairs[q]!.sites[5]![0]!.hits]);
    assert.deepEqual(uses, [[b, [1]], [a, [0]]]);
    assert.deepEqual(rev.corrections[0]!.sourceReads[2]!.pairs.map((q) => rev.corrections[0]!.pairs[q]!.decision), [0, 1]);
    const quotes = compared(inputs18(W, { roles: rolesOf("quotes") })).c;
    assert.deepEqual(quotes.corrections[0]!.sourceReads.map((r) => hex(r.ref)), [a, b]);
    const p = quotes.corrections[0]!.pairs.findIndex((pr) => hex(pr.source) === a);
    assert.deepEqual([quotes.corrections[0]!.pairs[p]!.sites[0]![0]!.hits, quotes.corrections[0]!.pairs[p]!.sites[0]![1]!.hits, quotes.corrections[0]!.pairs[p]!.sites[5]![0]!.hits], [[2], [0], [0, 1, 3]]);
  });

  test("drop one nonempty and one empty source entry separately: the input check passes, the calculation fails at that use", () => {
    const { b, c } = compared(inputs18(W));
    const spec = inspectedSpec(b);
    const graph = selectionGraph(inputs18(W).selection());
    // L's pointers(a) (nonempty, use first of read 0) and L's pointers(b) (empty, first of read 1).
    for (const [read, j] of [[0, 0], [1, 0]] as const) {
      const use = c.corrections[0]!.sourceReads[read]!.first + j;
      const drop = c.uses[use]!.entry;
      const r = checkBasisInputs(fresh(item({ ...spec, requests: spec.requests.filter((_, e) => e !== drop) })), graph);
      assert.ok(r.ok, "the prerequisites pass");
      assert.equal(calculateBasis(r.inputs).ok, false);
    }
  });
});

const G_SPEC: BodySpec = { pointers: [["finding", tg.text("x"), null]] };
const g = sha(unhex(bodyHex(G_SPEC)));
const H_SPEC: BodySpec = { pointers: [["uses", tg.ref(g), "c"], ["uses", tg.ref(g), null]] };
const h = sha(unhex(bodyHex(H_SPEC)));

describe("a matching group whose typed order differs from authored order", () => {
  test("the producer indexes by authored position, the recipient by typed Pointer order; the actual Pointers agree", () => {
    const L: Holdings = { ...R0, source: "4c", holds: [], signs: {} };
    const s: Store = { pins: new Map(), held: new Map(), answers: new Map() };
    const hBody = unhex(bodyHex(H_SPEC));
    const key = (role: string, t: string) => ar(tx(role), tg.ref(t));
    // incoming uses at g: h's positions 1 (None) then 0 (Some "c") in Pointer order; nothing at h.
    offerFresh(s, qIn(L, "uses", g), response(RT, POINTER_T, [row(key("uses", g), pointer(null, 1, h, "uses", tg.ref(g))), row(key("uses", g), pointer("c", 0, h, "uses", tg.ref(g)))]), [hBody]);
    offerFresh(s, qIn(L, "uses", h), response(RT, POINTER_T, []));
    offerFresh(s, qPtr(L, h), response(REF_KEY_T, POINTER_T, [row(refKey(h), pointer(null, 1, h, "uses", tg.ref(g))), row(refKey(h), pointer("c", 0, h, "uses", tg.ref(g)))]), [hBody]);
    const C = PX.eq(PX.pf("context"), PX.lit(ar("0b", "02"), ar(tx("c"))));
    const rule = ruleOf([[PX.and(PX.matching(C), PX.pointer(C)), "dispute"]], "ignore");
    const prog = programOf(rule, [decl.param("D", "relation", SEEDS_T), decl.param("roles", "relation", ROLES_T)]);
    const o: Inputs = {
      selection: () => selectionOf(prog, []), args: () => [["D", dOf(g)], ["roles", rolesOf("uses")]], answers: ["survivors"], candidates: ["causes", "decisions"],
      level: "replay", table: (log) => [declared(column("L", L, s, log as never, { on: false }))], assignments: [["u", [0]], ["h", [0]], ["p", [0]]],
    };
    const { c, x } = compared(o);
    const q = c.corrections[0]!.pairs[0]!;
    const j = correctionJudgment(x, q.decision)!;
    // Ours: member 0 is position 1 (None), member 1 is position 0 (Some "c"): M(C) hits [1]. Theirs: occurrence 0 is position 0: [0].
    assert.deepEqual([c.corrections[0]!.pairs[0]!.sites[0]![0]!.hits, judgmentSite(j, 0, 0).witnesses], [[1], [0]]);
    assert.deepEqual(correctionOccurrences(x, q.decision).map((oc) => oc.position), [0, 1]);
    assert.ok(enc(c.corrections[0]!.pairs[0]!.members[1]!.pointer).endsWith(pointer("c", 0, h, "uses", tg.ref(g))));
    // P(C) indexes the same source union on both sides: row 1.
    assert.deepEqual([c.corrections[0]!.pairs[0]!.sites[0]![1]!.hits, judgmentSite(j, 0, 1).witnesses], [[1], [1]]);
    assert.equal(q.disposition, "dispute");
  });
});
