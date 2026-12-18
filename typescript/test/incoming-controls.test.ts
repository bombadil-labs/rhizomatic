// Slice 4.13 (docs/alg2/4-13-incoming.md), evidence 2–4: controls within scope. Programs and claims
// come from the hand encoders of ./incoming-fixture.ts, ./policy-fixture.ts, ./calls-fixture.ts and
// ./handoff-fixture.ts. Expected reached sets, pairs, decisions and standing come from the hand
// model or from the published figures of vectors/alg2/discovery.md §10, never from the witness.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  calculateBasis, calculationCause, calculationCorrection, calculationCorrections, calculationDecision, calculationEntryUses,
  calculationHits, calculationInputs, calculationIncomingRow, calculationIncomingUse, calculationInstruction, calculationMember, calculationPair,
  calculationQuestion, calculationRead, calculationReads, calculationUse, calculationUseKind, calculationUses, calculationVertex, CalculationWork,
  isBasisCalculation, type BasisCalculation,
} from "../src/calculation.ts";
import { inputsComponent, inputsMember } from "../src/inputs.ts";
import { Unimplemented } from "../src/restricted.ts";
import { bindRule, checkRule, encodeValue, judgeRule, makeValue, RuleWork, setSize, type Value } from "../src/value.ts";
import { ar, bs, hex, INCOMING_T, K, sha, tg, tx } from "./hand.ts";
import { calculated, fresh, inputsOf } from "./calculation-fixture.ts";
import { graphOf, lazyValue } from "./restrictions-helpers.ts";
import { pair, type Component4, type Entry } from "./basis-fixture.ts";
import { item, record } from "./inputs-fixture.ts";
import { decl, I_, opd, program, X } from "./policy-fixture.ts";
import { arg, call, iface, imp, port, src } from "./calls-fixture.ts";
import { CAUSES_T, correctOp, DECISIONS_T, ROLES_T, RX, ruleOf, SEEDS_T } from "./handoff-fixture.ts";
import { BOTH, bothClaim, KEYS_T } from "./incoming-fixture.ts";
import {
  A, AA, B, C, cmp, gridCase, gridPointers, hText, incomingEntry, keyHex, model, ports, REVIEW, REVIEW_RULE, reviewClaim, reviewDecide,
  reviewModel, RESP_T, roleTest, tableOrder, Z, type Ptr, type ReviewCase,
} from "./incoming-fixture.ts";

const GRAPH = lazyValue(() => graphOf(REVIEW, []));
const enc = (v: Value) => hex(encodeValue(v).bytes);
const p = (source: string, target: string, role: string, over: Partial<Ptr> = {}): Ptr => ({ source, target, role, n: 0n, d: 1n, context: null, ...over });

// ---------------------------------------------------------------------------------------------
// discovery §10 Fork through Review: s suppresses, d disputes, i is ignored

const letter = (c: string) => "00".repeat(31) + c.charCodeAt(0).toString(16);
const [d, e, f, k, n, q, w, x, y] = ["d", "e", "f", "k", "n", "q", "w", "x", "y"].map(letter) as [string, string, string, string, string, string, string, string, string];
const FORK_GROUPS: [string, string[], string[], string[]][] = [
  [d, [x, y], [k, n], [q]], [e, [n], [w], []], [f, [w], [], [n]], [n, [], [k], []], [w, [x], [], []],
];
const forkPointers = (changed: boolean) => FORK_GROUPS.flatMap(([t, sup, dis, ign]) => [
  ...sup.map((s) => p(s, t, changed && s === y && t === d ? "i" : "s")), ...dis.map((s) => p(s, t, "d")), ...ign.map((s) => p(s, t, "i")),
]);
const forkCase = (changed: boolean): ReviewCase => ({ act: true, D: [d, e, f], roles: ["d", "i", "s"], components: [forkPointers(changed)] });
const standaloneDigest = (v: Value) => [encodeValue(v).bytes.length, sha(enc(v))];

describe("discovery §10 Fork and Changed, through supplied rows", () => {
  test("the published standalone results, decisions by causes row and source rows by decision", () => {
    const published = {
      false: [[76, "b37829beaf084ddfc4c7389d2827a6924b6133efc583f6bdc3b9fc650c4cac0a"], [607, "8a136e005f3fb7bb18d37dd92cf2d439190e7febeb81d87b555c262457a39406"],
        [940, "bc1c2ec27218264cdfa407852535ce49c502369ef16f28e15bfdab4df378743b"]],
      true: [[76, "b37829beaf084ddfc4c7389d2827a6924b6133efc583f6bdc3b9fc650c4cac0a"], [536, "17f721f5cef4df0c11787700a2f3604efd63b53b11d067a8be2db2ccb0cb10ab"],
        [938, "fb9a346effbe43a8c3f86142e3c4e491c7bb9f88ca192d1f7ea70f3e972378f8"]],
    };
    const byRow = {
      false: { decisions: [[4, 6], [], [], [], [0, 7], [9], [2], [1, 3, 5, 8, 10]], sources: [5, 1, 1, 6, 6, null, 5, 6, 2, 2, 3] },
      true: { decisions: [[4, 7], [], [], [0, 8], [10], [2], [1, 3, 5, 6, 9]], sources: [4, 1, 1, 5, 5, null, null, 4, 5, 2, 2] },
    };
    for (const changed of [false, true]) {
      const c = calculated(reviewClaim(forkCase(changed)), GRAPH());
      const kx = calculationCorrection(c, 0);
      assert.deepEqual(kx.ports.map(standaloneDigest), published[String(changed) as "true" | "false"], `changed ${changed}`);
      const rows = byRow[String(changed) as "true" | "false"];
      assert.deepEqual(rows.decisions.map((_, r) => calculationCause(c, 0, r).decisions), rows.decisions);
      // The source's causes row of each decision, null when never reached (q, and y in Changed).
      const sources = rows.sources.map((_, r) => {
        const pr = calculationPair(c, 0, calculationDecision(c, 0, r));
        return pr.sourceVertex === null ? null : calculationVertex(c, 0, pr.sourceVertex).cause;
      });
      assert.deepEqual(sources, rows.sources);
      // n → f is ignored even though n is reached elsewhere; w → e is admitted and ineffective.
      for (let r = 0; r < kx.pairs; r += 1) {
        const pr = calculationPair(c, 0, r);
        if (hex(pr.source) === n && hex(pr.target) === f) assert.deepEqual([pr.disposition, pr.sourceVertex !== null], ["ignore", true]);
        if (hex(pr.source) === w && hex(pr.target) === e) assert.deepEqual([pr.disposition, pr.effective], ["dispute", false]);
      }
    }
  });

  test("withholding y's question at d fails Fork at that use; Changed asks the same question of the i role", () => {
    const c = forkCase(false);
    const m = reviewModel(c);
    // y's s Pointer at d lives in the entry (s, d); remove it.
    const entries = tableOrder(m.visited.flatMap((t) => c.roles.map((r) => incomingEntry("z", r, t, c.components[0]!))));
    const without = entries.filter((x) => x.key !== pair(INCOMING_T.rt, keyHex("s", d)));
    const meter = new CalculationWork();
    assert.equal(calculateBasis(inputsOf(reviewClaim({ ...c, entries: without }), GRAPH()), meter).ok, false);
    assert.deepEqual([meter.misses, meter.cycles], [1, 0]);
  });
});

// ---------------------------------------------------------------------------------------------
// Grouping controls

describe("grouping, roles and contexts", () => {
  test("a missed role is never asked: its Pointer is not seen and asks no question", () => {
    const c: ReviewCase = { act: true, D: [A], roles: ["d"], components: [gridPointers("2020")] };
    const calc = calculated(reviewClaim(c), GRAPH());
    const kx = calculationCorrection(calc, 0);
    assert.deepEqual([kx.reached, kx.pairs, kx.uses], [1, 0, 1]);
  });

  test("context alone distinguishes members; several matches at one site are all kept", () => {
    const c: ReviewCase = {
      act: true, D: [A], roles: ["d", "s"],
      components: [[p(B, A, "s"), p(B, A, "s", { context: "c" }), p(B, A, "s", { n: 3n }), p(B, A, "d", { context: "" })]],
    };
    const m = reviewModel(c);
    assert.equal(m.pairs[0]!.members.length, 4);
    const calc = calculated(reviewClaim(c), GRAPH());
    const pr = calculationPair(calc, 0, 0);
    assert.equal(pr.members, 4);
    // Pointer order: context None first (s at 0, s at 3), then Some("") d, then Some("c") s.
    const roles = [0, 1, 2, 3].map((i) => calculationMember(calc, 0, 0, i).pointer);
    const want = m.pairs[0]!.members.map((x) => x.role);
    assert.deepEqual(want, ["s", "s", "d", "s"]);
    assert.equal(roles.length, 4);
    assert.deepEqual(calculationHits(calc, 0, 0, 0, 0), [0, 1, 3]);
    assert.deepEqual(calculationHits(calc, 0, 0, 1, 0), [2]);
  });

  test("a repeated seed reached as a source joins no queue twice; two suppressors both act", () => {
    const c: ReviewCase = { act: true, D: [A, B], roles: ["s"], components: [[p(B, A, "s"), p(C, A, "s")]] };
    const m = reviewModel(c);
    assert.deepEqual(m.reached, [A, B, C]);
    const meter = new CalculationWork();
    const calc = calculated(reviewClaim(c), GRAPH(), meter);
    const kx = calculationCorrection(calc, 0);
    assert.deepEqual([kx.reached, kx.seedCount, kx.pairs, meter.reachedRefs, meter.reserved], [3, 2, 2, 1, 3]);
    assert.deepEqual([calculationPair(calc, 0, 0).reaches, calculationPair(calc, 0, 1).reaches], [false, true]);
    const causeA = calculationCause(calc, 0, calculationVertex(calc, 0, 0).cause);
    assert.equal(causeA.suppressors.length, 2);
  });

  test("a target lists all decisions in result order even when the pairs arrive in reverse order", () => {
    // At A, position zero gives C before B. B also disputes a second
    // target. Disputes precede suppressions in the decisions record.
    const c: ReviewCase = { act: true, D: [A, C], roles: ["d", "s"], components: [[
      p(C, A, "s"), p(B, A, "s", { n: 1n }), p(B, C, "d"),
    ]] };
    const calc = calculated(reviewClaim(c), GRAPH());
    const at = (v: number) => calculationCause(calc, 0, calculationVertex(calc, 0, v).cause);
    assert.deepEqual([0, 1, 2].map((i) => calculationPair(calc, 0, i).decision), [2, 1, 0]);
    const first = at(0);
    first.decisions.fill(-1);
    assert.deepEqual([at(0).decisions, at(1).decisions, at(2).decisions], [[1, 2], [0], []]);
  });

  test("a matching site in an untaken arm, with a parameter used only there: evaluated on every member and bound", () => {
    // Test 0: if act then matching(role = "s") else matching(role = alt); suppress. Fallback ignore.
    const arm = RX.matching(RX.bin("eq", RX.field(RX.field(RX.row, "p"), "role"), RX.param("alt")));
    const rule = ruleOf([[ar(tx("if"), RX.param("act"), roleTest("s"), arm), "suppress"]], "ignore");
    const prog = program({
      params: [decl.param("D", "relation", SEEDS_T), decl.param("act", "value", "00"), decl.param("alt", "value", "02"), decl.param("roles", "relation", ROLES_T)],
      slots: [decl.slot("u")],
      instructions: [decl.ins("fix", correctOp(opd("D"), "u", opd("roles"), "u", "u", rule))],
      outputs: [decl.out("survivors", SEEDS_T, opd("fix", "survivors"))],
    });
    const graph = graphOf(prog, []);
    const ptrs = [p(B, A, "d"), p(B, A, "s", { n: 1n })];
    const c: ReviewCase = { act: true, D: [A], roles: ["d", "s"], components: [ptrs] };
    const m = reviewModel(c);
    const claim = item({
      pin: sha(prog), publications: [], at: 5,
      args: [[0, pair(SEEDS_T, ar(ar(bs(A))))], [1, pair("00", "f5")], [2, pair("02", tx("d"))], [3, pair(ROLES_T, ar(ar(tx("d")), ar(tx("s"))))]],
      slots: [[Z]], restrictions: [], requests: tableOrder(m.visited.flatMap((t) => c.roles.map((r) => incomingEntry("z", r, t, ptrs)))),
      outputs: record([["survivors", SEEDS_T, "80"]]), candidates: record([]),
    });
    const calc = calculated(claim, graph);
    const kx = calculationCorrection(calc, 0);
    assert.deepEqual(kx.parameters.map(([nm]) => nm), ["act", "alt"]);
    // Two sites in tree order: the taken arm hits s (member 1), the untaken arm hits d (member 0).
    assert.deepEqual([calculationHits(calc, 0, 0, 0, 0), calculationHits(calc, 0, 0, 0, 1)], [[1], [0]]);
  });

  test("ordinary rule and judgment entries still reject incomplete bindings and invalid groups", () => {
    const bool = { kind: "bool" } as const;
    const ref = { kind: "ref" } as const;
    const text = { kind: "text" } as const;
    const pointerTy = { kind: "record", fields: [["context", { kind: "option", of: text }], ["position", { kind: "number" }], ["ref", ref], ["role", text], ["target", { kind: "target" }]] } as const;
    const make = (t: unknown, input: unknown): Value => {
      const r = makeValue(t, input);
      assert.ok(r.ok, "a hand input");
      return r.value;
    };
    const R = (h: string) => ({ kind: "ref", address: Uint8Array.from(Buffer.from(h, "hex")) });
    const checked = checkRule([[[["param", "act"], "suppress"]], "ignore"], [["act", "value", bool], ["other", "value", bool]]);
    assert.ok(checked.ok);
    const t = make(bool, { kind: "bool", value: true });
    assert.deepEqual(bindRule(checked.plan, [["act", t]]), { ok: false, reason: "invalid-binding" }, "a missing binding refuses");
    const bound = bindRule(checked.plan, [["act", t], ["other", t]]);
    assert.ok(bound.ok);
    const ptr = (role: string, num: bigint, den: bigint) => make(pointerTy, [
      ["context", { kind: "none" }], ["position", { kind: "number", numerator: num, denominator: den }], ["ref", R(B)], ["role", { kind: "text", value: role }],
      ["target", R(A)],
    ]);
    const pairV = make({ kind: "record", fields: [["source", ref], ["target", ref]] }, [["source", R(B)], ["target", R(A)]]);
    assert.ok(judgeRule(bound.rule, pairV, [ptr("s", 0n, 1n)]));
    // A negative fractional position, an empty role and two entries at one position all refuse.
    assert.throws(() => judgeRule(bound.rule, pairV, [ptr("s", -1n, 2n)]), TypeError);
    assert.throws(() => judgeRule(bound.rule, pairV, [ptr("", 0n, 1n)]), TypeError);
    assert.throws(() => judgeRule(bound.rule, pairV, [ptr("d", 0n, 1n), ptr("s", 0n, 1n)]), TypeError);
    void RuleWork;
  });
});

// ---------------------------------------------------------------------------------------------
// Two corrections, reads before and after, an idle sibling and downstream consumers

describe("two corrections share one answer; ordinary reads of the same key before and after", () => {
  test("every use of the shared entry in execution order; separate judgments; the idle sibling never runs", () => {
    const graph = graphOf(BOTH, []);
    const claim = bothClaim();
    const meter = new CalculationWork();
    const c = calculated(claim, graph, meter);
    assert.equal(calculationInstruction(c, 0, 4).executed, false, "the idle sibling");
    assert.deepEqual([calculationReads(c), calculationCorrections(c), calculationUses(c)], [2, 2, 10]);
    assert.deepEqual(Array.from({ length: 10 }, (_, u) => calculationUseKind(c, u)),
      ["read", "incoming", "incoming", "incoming", "incoming", "incoming", "incoming", "incoming", "incoming", "read"]);
    // (d, A) is table position 0: asked by r0, each correction's first use, then r1.
    assert.deepEqual(calculationEntryUses(c, 0), [0, 1, 5, 9]);
    // Global uses include r0 and r1. Pair and member numbers start over in each correction.
    for (const [correction, first] of [[0, 1], [1, 5]] as const) {
      const fix = calculationCorrection(c, correction);
      assert.deepEqual([fix.first, fix.uses], [first, 4]);
      const ranges = [0, 1].map((v) => {
        const vertex = calculationVertex(c, correction, v);
        return [vertex.first, vertex.uses, vertex.pairsStart, vertex.pairsEnd];
      });
      assert.deepEqual(ranges, [[first, 2, 0, 1], [first + 2, 2, 1, 1]]);
      const member = calculationMember(c, correction, 0, 0);
      assert.deepEqual(member.contributors, [{ use: first, row: 0 }]);
      const { use, row } = member.contributors[0]!;
      assert.deepEqual(calculationIncomingRow(c, use, row), { correction, pair: 0, member: 0 });
      for (let i = 0; i < 4; i++) {
        const u = calculationIncomingUse(c, first + i);
        assert.deepEqual([u.correction, u.visit, u.role, u.rows], [correction, i >> 1, i % 2, i === 0 ? 1 : 0]);
        assert.throws(() => calculationIncomingRow(c, first + i, u.rows), RangeError);
      }
    }
    for (const u of [0, 9]) assert.throws(() => calculationIncomingRow(c, u, 0), TypeError);
    assert.deepEqual([calculationRead(c, 0).instruction, calculationRead(c, 1).instruction, calculationRead(c, 1).first], [0, 3, 9]);
    assert.throws(() => calculationUse(c, 1), TypeError);
    assert.throws(() => calculationIncomingUse(c, 0), TypeError);
    assert.deepEqual([calculationPair(c, 0, 0).disposition, calculationPair(c, 1, 0).disposition], ["dispute", "suppress"]);
    assert.deepEqual([meter.hits, meter.reuses, meter.corrections, meter.reads], [4, 6, 2, 2]);
  });
});

// ---------------------------------------------------------------------------------------------
// A correction in a child: computed seeds, roles from a port, a restriction and a shared name

const KID_PARAMS = [decl.param("D", "relation", SEEDS_T), decl.param("act", "value", "00"), decl.param("roles", "relation", ROLES_T)];
const KID_PORTS = [port("survivors", SEEDS_T), port("causes", CAUSES_T), port("decisions", DECISIONS_T)];
const kidOf = (rule: string) => program({
  params: KID_PARAMS, slots: [decl.slot("u")],
  instructions: [decl.ins("fix", correctOp(opd("D"), "u", opd("roles"), "u", "u", rule))],
  outputs: [
    decl.out("survivors", SEEDS_T, opd("fix", "survivors")), decl.out("causes", CAUSES_T, opd("fix", "causes")),
    decl.out("decisions", DECISIONS_T, opd("fix", "decisions")),
  ],
});
const KID = kidOf(REVIEW_RULE());
const hostOf = (kid: string, before: string[] = []) => program({
  params: [decl.param("D0", "relation", SEEDS_T), decl.param("act", "value", "00"), decl.param("roles0", "relation", ROLES_T), decl.param("keys", "relation", KEYS_T)],
  slots: [decl.slot("u")],
  imports: [imp("kid", sha(kid), iface(KID_PARAMS, [decl.slot("u")], KID_PORTS))],
  instructions: [
    ...before,
    decl.ins("ds", I_.where(opd("D0"), X.literal("00", "f5"))),
    decl.ins("rs", I_.where(opd("roles0"), X.literal("00", "f5"))),
    decl.ins("c", call("kid", [arg("D", "relation", opd("ds", "rows")), arg("act", "value", X.param("act")), arg("roles", "relation", opd("rs", "rows"))],
      [src("u", "u")], ["survivors", "causes", "decisions"])),
    decl.ins("down", I_.where(opd("c", "survivors"), X.literal("00", "f5"))),
  ],
  outputs: [
    decl.out("down", SEEDS_T, opd("down", "rows")), decl.out("cs", CAUSES_T, opd("c", "causes")), decl.out("dd", DECISIONS_T, opd("c", "decisions")),
    ...(before.length === 0 ? [] : [decl.out("r", RESP_T, opd("r", "rows"))]),
  ],
});

describe("a correction in a child", () => {
  test("the restricted child shares aa with its ancestor at a different slot position", () => {
    const host = hostOf(KID);
    const graph = graphOf(host, [KID]);
    const ptrs = gridPointers("2020");
    const c: ReviewCase = { act: true, D: [A], roles: ["d", "s"], components: [ptrs] };
    const m = reviewModel(c);
    const [s, cs, ds] = ports(m);
    const claim = item({
      pin: sha(host), publications: [], at: 5,
      args: [[0, pair(SEEDS_T, ar(ar(bs(A))))], [1, pair("00", "f5")], [2, pair(ROLES_T, ar(ar(tx("d")), ar(tx("s"))))]],
      slots: [[Z, AA]], restrictions: [[[2], 0, [[1]]]],
      requests: tableOrder(m.visited.flatMap((t) => c.roles.map((r) => incomingEntry("aa", r, t, ptrs)))),
      outputs: record([["cs", CAUSES_T, cs], ["dd", DECISIONS_T, ds], ["down", SEEDS_T, s]]), candidates: record([]),
    });
    const calc = calculated(claim, graph);
    const kx = calculationCorrection(calc, 0);
    const inputs = calculationInputs(calc);
    const member = inputsMember(inputs, 1, 0, 0);
    assert.deepEqual(member, { component: 1, parent: 1 });
    assert.equal(member.component, inputsMember(inputs, 0, 0, member.parent).component);
    assert.equal(inputsComponent(inputs, member.component).name, "aa");
    assert.deepEqual([kx.instance, kx.components.S, kx.parameters.map(([nm]) => nm)], [1, [1], ["act"]]);
    for (let u = 0; u < kx.uses; u += 1) assert.deepEqual([calculationIncomingUse(calc, u).member, calculationIncomingUse(calc, u).component], [0, 1]);
    const ins = calculationInstruction(calc, 0, 2);
    assert.ok(ins.executed && ins.operation === "call");
    assert.deepEqual(ins.ports.map(enc), kx.ports.map(enc));
  });

  test("the static stop in a child after an earlier read, even under a constant winning test; an endpoint rule now runs (4.14)", () => {
    const endpointRule = ruleOf([[RX.bool(true), "suppress"], [ar(tx("eq"), RX.field(RX.row, "sourceHeader"), RX.field(RX.row, "targetHeader")), "dispute"]], "ignore");
    const pointerRule = ruleOf([[RX.bool(true), "suppress"], [RX.pointer(RX.bool(true)), "dispute"]], "ignore");
    for (const rule of [endpointRule, pointerRule]) {
      const kid = kidOf(rule);
      const host = hostOf(kid, [decl.ins("r", I_.read("u", "incoming", opd("keys")))]);
      const graph = graphOf(host, [kid]);
      const claim = item({
        pin: sha(host), publications: [], at: 5,
        args: [[0, pair(SEEDS_T, "80")], [1, pair("00", "f5")], [2, pair(ROLES_T, "80")], [3, pair(KEYS_T, ar(keyHex("d", A)))]],
        slots: [[Z]], restrictions: [], requests: [incomingEntry("z", "d", A, [])],
        outputs: record([["cs", CAUSES_T, "80"], ["dd", DECISIONS_T, "80"], ["down", SEEDS_T, "80"], ["r", RESP_T, "80"]]), candidates: record([]),
      });
      const inputs = inputsOf(claim, graph);
      const meter = new CalculationWork();
      if (rule === endpointRule) {
        // Positive control: the earlier read takes its one use, the child's correction has no seeds.
        assert.ok(calculateBasis(inputs, meter).ok);
        assert.deepEqual([meter.stops, meter.lookups, meter.corrections, meter.fieldUses], [0, 1, 1, 0]);
        continue;
      }
      assert.throws(() => calculateBasis(inputs, meter), Unimplemented);
      assert.deepEqual([meter.stops, meter.lookups, meter.instructions, meter.corrections], [1, 0, 0, 0]);
    }
  });
});

// ---------------------------------------------------------------------------------------------
// Handles, copies and positions

describe("handles, copies and positions", () => {
  test("RangeError for bad positions, TypeError for forged or proxied handles; copies are fresh", () => {
    const c = calculated(reviewClaim(gridCase(true, "2020")), GRAPH());
    const forged = Object.create(Object.getPrototypeOf(c)) as BasisCalculation;
    const proxied = new Proxy(c, {});
    for (const h of [forged, proxied, {} as BasisCalculation]) {
      assert.throws(() => calculationCorrection(h, 0), TypeError);
      assert.throws(() => calculationPair(h, 0, 0), TypeError);
      assert.equal(isBasisCalculation(h), false);
    }
    for (const bad of [-1, 1, 0.5, NaN]) assert.throws(() => calculationCorrection(c, bad), RangeError);
    assert.throws(() => calculationPair(c, 0, 2), RangeError);
    assert.throws(() => calculationVertex(c, 0, 3), RangeError);
    assert.throws(() => calculationMember(c, 0, 0, 1), RangeError);
    assert.throws(() => calculationHits(c, 0, 0, 2, 0), RangeError);
    assert.throws(() => calculationHits(c, 0, 0, 0, 1), RangeError);
    assert.throws(() => calculationIncomingRow(c, 1, 1), RangeError);
    assert.throws(() => calculationCause(c, 0, 3), RangeError);
    assert.throws(() => calculationDecision(c, 0, 2), RangeError);
    // Copies: mutating what inspection returned changes nothing.
    const v = calculationVertex(c, 0, 0);
    v.ref.fill(0);
    assert.equal(hex(calculationVertex(c, 0, 0).ref), A);
    const pr = calculationPair(c, 0, 0);
    pr.source.fill(0);
    pr.tests.push(true);
    assert.deepEqual([hex(calculationPair(c, 0, 0).source), calculationPair(c, 0, 0).tests], [B, [true, false]]);
    const kx = calculationCorrection(c, 0);
    kx.ports.pop();
    kx.parameters.pop();
    kx.components.S.push(9);
    assert.deepEqual([calculationCorrection(c, 0).ports.length, calculationCorrection(c, 0).parameters.length, calculationCorrection(c, 0).components.S], [3, 1, [0]]);
    const mem = calculationMember(c, 0, 0, 0);
    (mem.contributors[0] as { use: number }).use = 99;
    assert.deepEqual(calculationMember(c, 0, 0, 0).contributors, [{ use: 1, row: 0 }]);
    assert.ok(Object.isFrozen(c));
    assert.equal(setSize(kx.ports[0]!), 1);
    void K;
    void cmp;
    void hText;
    void C;
  });
});

void ([] as Entry[]);
void ([] as Component4[]);

describe("an idle correction needing endpoints does not stop", () => {
  test("Review beside an unmarked correction whose rule reads sourceHeader: the calculation passes and the site stays idle", () => {
    const endpointRule = ruleOf([[ar(tx("eq"), RX.field(RX.row, "sourceHeader"), RX.field(RX.row, "targetHeader")), "dispute"]], "ignore");
    const prog = program({
      params: [decl.param("idle", "value", "00"), decl.param("D", "relation", SEEDS_T), decl.param("act", "value", "00"), decl.param("roles", "relation", ROLES_T)],
      slots: [decl.slot("u")],
      instructions: [
        decl.ins("fix", correctOp(opd("D"), "u", opd("roles"), "u", "u", REVIEW_RULE())),
        decl.ins("ends", correctOp(opd("D"), "u", opd("roles"), "u", "u", endpointRule)),
      ],
      outputs: [
        decl.out("survivors", SEEDS_T, opd("fix", "survivors")), decl.out("causes", CAUSES_T, opd("fix", "causes")),
        decl.out("decisions", DECISIONS_T, opd("fix", "decisions")), decl.out("other", SEEDS_T, opd("ends", "survivors")),
      ],
    });
    const calc = calculated(reviewClaim({ ...gridCase(true, "2020"), program: prog }), graphOf(prog, []));
    assert.equal(calculationInstruction(calc, 0, 1).executed, false);
    assert.equal(calculationCorrections(calc), 1);
  });
});

describe("4.12 regressions on an incoming question", () => {
  test("time 5 and every field of the incoming response schema, beside the body schema of 212021", () => {
    const c = calculated(reviewClaim(gridCase(true, "2020")), GRAPH());
    const q = calculationQuestion(c, 0);
    assert.deepEqual([q.at, q.index, q.name, q.component, hex(q.source), hex(q.boundary)], [5n, "incoming", "z", 0, "4d", "01"]);
    const text = { kind: "text" } as const;
    assert.deepEqual(q.schema, {
      kind: "set", of: { kind: "record", fields: [["key", { kind: "record", fields: [["role", text], ["target", { kind: "target" }]] }], ["value", {
        kind: "record", fields: [["context", { kind: "option", of: text }], ["position", { kind: "number" }], ["ref", { kind: "ref" }], ["role", text],
          ["target", { kind: "target" }]],
      }]] },
    });
  });
});
