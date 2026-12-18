// Slice 4.14 (docs/alg2/4-14-endpoints.md), evidence 3–4: controls. Programs and claims come from
// the hand encoders of ./headers-fixture.ts, ./policy-fixture.ts, ./calls-fixture.ts and
// ./handoff-fixture.ts; every expected field, read, pair, decision and standing comes from the hand
// world model there, never from the witness.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { describe, test } from "node:test";
import {
  calculateBasis, calculationCorrection, calculationCorrections, calculationEndpointContributor, calculationEndpointElement, calculationEndpointRead, calculationEndpointReads,
  calculationEndpointRow, calculationEndpointUse, calculationEntryUses, calculationIncomingRow, calculationIncomingUse, calculationInstruction,
  calculationMember, calculationPair, calculationPairField, calculationUse, calculationUseKind, calculationUses, calculationVertex, CalculationWork,
  type BasisCalculation,
} from "../src/calculation.ts";
import { projectCalculationRead, projectEndpoints, EndpointWork, decodeValue, encodeValue, setSize, ValueWork, type Value } from "../src/value.ts";
import { ar, bs, header, HEADER_T, hex, J, K, PROOF_T, proofRow, REF_KEY_T, refKey, response, sha, tx, unhex } from "./hand.ts";
import { calculated, fresh, inputsOf } from "./calculation-fixture.ts";
import { graphOf } from "./restrictions-helpers.ts";
import { pair, type Component4 } from "./basis-fixture.ts";
import { item, record } from "./inputs-fixture.ts";
import { decl, I_, opd, program, X } from "./policy-fixture.ts";
import { arg, call, iface, imp, port, src } from "./calls-fixture.ts";
import { CAUSES_T, correctOp, DECISIONS_T, ROLES_T, RX, ruleOf, SEEDS_T } from "./handoff-fixture.ts";
import { RESP_T, tableOrder } from "./incoming-fixture.ts";
import {
  A, B, BODY_RESP_T, C, CHECK, CHECK_OUTPUTS, HOST, KID, KID_PORTS, KID_SLOTS, CHECK_PARAMS, CHECK_RULE, checkDecide, checkPorts, checkProgram, headerOf, pairHex, worldClaim,
  worldEntries, worldModel, type CheckSlots, type HandFields, type World, type WorldModel,
} from "./headers-fixture.ts";

const enc = (v: Value) => hex(encodeValue(v).bytes);
const s = (source: string, target: string, n: bigint) => ({ source, target, role: "s", n, d: 1n, context: null });
const SLOTS: CheckSlots = { u: ["z"], h: ["aa", "z"], p: ["z", "aa"] };
/** Each Ref has a Header in aa and proofs 00 K, 01 J in z and 00 K, 02 K in aa: digit 7 of §26. */
const SEVEN = (refs: readonly string[]) => ({
  bodies: { aa: refs, z: [] as string[] },
  proofs: { z: Object.fromEntries(refs.map((r) => [r, [["00", K], ["01", J]] as const])), aa: Object.fromEntries(refs.map((r) => [r, [["00", K], ["02", K]] as const])) },
});
const field = (f: string) => RX.field(RX.row, f);
const selfEq = (e: string) => RX.bin("eq", e, e);
const lit = (b: boolean) => RX.bool(b);
const FIELDS = ["sourceHeader", "sourceSigners", "targetHeader", "targetSigners"] as const;

/** Every use's kind and table position, in global use order. */
function trace(c: BasisCalculation): [string, number][] {
  return Array.from({ length: calculationUses(c) }, (_, u) => {
    const kind = calculationUseKind(c, u);
    const entry = kind === "read" ? calculationUse(c, u).entry : kind === "incoming" ? calculationIncomingUse(c, u).entry : calculationEndpointUse(c, u).entry;
    return [kind, entry];
  });
}
/** Calculate a world under a program and compare every pair, field, read and port with the hand model. */
function checked(w: World, prog: string, actArg = true): { c: BasisCalculation; m: WorldModel; meter: CalculationWork } {
  const m = worldModel(w);
  assert.equal(m.cycle, false);
  const meter = new CalculationWork();
  const c = calculated(worldClaim(w, prog, { actArg }), graphOf(prog, []), meter);
  const k = calculationCorrection(c, 0);
  assert.deepEqual([k.mask, k.pairs, k.endpointReads, k.visits], [w.mask, m.pairs.length, m.reads.length, m.visited.length]);
  m.reads.forEach(([index, ref], r) => {
    const x = calculationEndpointRead(c, 0, r);
    assert.deepEqual([x.index, hex(x.ref)], [index, ref]);
  });
  m.pairs.forEach((p, i) => {
    const x = calculationPair(c, 0, i);
    assert.deepEqual([hex(x.source), hex(x.target), x.tests, x.disposition, x.effective], [p.source, p.target, p.tests, p.disposition, p.effective]);
    assert.deepEqual(x.reads, m.fieldReads[i]!.map((r) => (r < 0 ? null : r)));
    assert.equal(enc(x.pair), pairHex(w.mask, p.source, p.target, m.fields[i]!), "the resolved pair has exactly the selected fields");
  });
  assert.deepEqual(k.ports.map(enc).map((h) => h.slice(-checkPorts(m)[0].length)).slice(0, 1), [checkPorts(m)[0]]);
  return { c, m, meter };
}
const ruleProgram = (rule: string) => checkProgram(rule);

// ---------------------------------------------------------------------------------------------
// Evidence 3: selections, controls and odd inputs

describe("all sixteen field subsets on a witnessed pair", () => {
  test("each mask reads exactly its fields; the pair has exactly its type; dispute wins", () => {
    for (let mask = 0; mask < 16; mask += 1) {
      const sel = FIELDS.filter((_, e) => mask & (1 << e));
      const expr = sel.length === 0 ? lit(true) : sel.map((f) => selfEq(field(f))).reduce((a, b) => RX.bin("and", a, b));
      const prog = ruleProgram(ruleOf([[expr, "dispute"]], "ignore"));
      const w: World = {
        D: [A], act: true, slots: SLOTS, pointers: { z: [s(B, A, 1n)] }, ...SEVEN([A, B]), mask,
        decide: () => ({ tests: [true], disposition: "dispute" }),
      };
      const { c, meter } = checked(w, prog, false);
      assert.equal(meter.fieldUses, sel.length, `mask ${mask}`);
      for (let f = 0; f < 4; f += 1) assert.equal(calculationPairField(c, 0, 0, f).selected, (mask & (1 << f)) !== 0);
    }
  });

  test("an indirect use after a direct selection, a constructed name, a skipped arm, a parameter only there and a hidden matching site", () => {
    const cases: [string, string, number][] = [
      // A direct selection in test 0 and the same field through a local bound to the row in test 1.
      ["indirect after direct", ruleOf([[selfEq(field("targetHeader")), "ignore"],
        [RX.kase(ar(tx("some"), RX.row), lit(false), "r", selfEq(RX.field(RX.local("r"), "targetHeader"))), "dispute"]], "ignore"), 4],
      // A field named sourceHeader on a constructed record adds nothing.
      ["constructed name", ruleOf([[selfEq(RX.field(ar(tx("record"), ar(ar(tx("sourceHeader"), lit(true)))), "sourceHeader")), "dispute"]], "ignore"), 0],
      // A selection only in the arm never taken.
      ["skipped arm", ruleOf([[ar(tx("if"), lit(true), lit(true), selfEq(field("targetSigners"))), "dispute"]], "ignore"), 8],
      // A parameter used only in that arm, beside a selection.
      ["parameter only there", ruleOf([[ar(tx("if"), lit(true), lit(true), RX.bin("and", RX.param("act"), selfEq(field("sourceHeader")))), "dispute"]], "ignore"), 1],
      // A matching site in an untaken arm, reading the predicate row's pair.
      ["hidden matching", ruleOf([[ar(tx("if"), lit(true), lit(true), RX.matching(selfEq(RX.field(RX.field(RX.row, "pair"), "sourceSigners")))), "dispute"]], "ignore"), 2],
    ];
    for (const [name, rule, mask] of cases) {
      const w: World = {
        D: [A], act: true, slots: SLOTS, pointers: { z: [s(B, A, 1n)] }, ...SEVEN([A, B]), mask,
        decide: () => (name === "indirect after direct" ? { tests: [true, true], disposition: "ignore" } : { tests: [true], disposition: "dispute" }),
      };
      const { c } = checked(w, ruleProgram(rule), name === "parameter only there");
      if (name === "parameter only there") assert.deepEqual(calculationCorrection(c, 0).parameters.map(([n]) => n), ["act"]);
      if (name === "hidden matching") assert.equal(calculationPair(c, 0, 0).members, 1);
    }
  });
});

describe("discovery §§14–16 controls in the calculation", () => {
  const world = (over: Partial<World>): World => ({
    D: [A], act: true, slots: SLOTS, pointers: { z: [s(B, A, 1n)] }, ...SEVEN([A, B]), mask: 15, decide: checkDecide(true), ...over,
  });
  test("a co-signer and a repeated proof: the Set holds each signer once, an element keeps every proof and copy", () => {
    const { c, m } = checked(world({}), CHECK);
    assert.deepEqual(m.fields[0]!.sourceSigners, [J, K]);
    // Read 1 is the proof read at B: K from rows 0 and 2, J from row 1; row 0 has both copies.
    assert.deepEqual([calculationEndpointElement(c, 0, 1, 0), calculationEndpointElement(c, 0, 1, 1)], [[1], [0, 2]]);
    assert.equal(calculationEndpointRow(c, 0, 1, 0).contributors.length, 2);
    // Without K's proofs only the co-signer J remains: the source no longer passes.
    const jOnly = world({ proofs: { z: { [A]: [["01", J]], [B]: [["01", J]] }, aa: {} } });
    const { m: mj } = checked(jOnly, CHECK);
    assert.deepEqual([mj.fields[0]!.sourceSigners, mj.pairs[0]!.disposition], [[J], "ignore"]);
  });
  test("a missing Header gives None, never a miss; a missing proof gives the empty Set", () => {
    const w = world({ bodies: { aa: [A], z: [] }, proofs: { z: { [A]: [["00", K]] }, aa: {} } });
    const { c, m } = checked(w, CHECK);
    assert.deepEqual([m.fields[0]!.sourceHeader, m.fields[0]!.sourceSigners, m.pairs[0]!.disposition], [null, [], "dispute"]);
    const sh = calculationPairField(c, 0, 0, 0);
    assert.ok(sh.selected);
    assert.equal(setSize(calculationEndpointRead(c, 0, 1).value), 0);
    assert.deepEqual(calculationEndpointRead(c, 0, 0).misses.length, 2, "both components answered complete misses");
  });
  test("two sources, one target at one visit: the target reads are shared", () => {
    const w = world({ pointers: { z: [s(B, A, 1n), s(C, A, 3n)] }, ...SEVEN([A, B, C]) });
    const { c, m } = checked(w, CHECK);
    assert.deepEqual(m.fieldReads, [[0, 1, 2, 3], [4, 5, 2, 3]]);
    assert.deepEqual(calculationEndpointRead(c, 0, 2).answers, [{ pair: 0, field: "targetHeader" }, { pair: 1, field: "targetHeader" }]);
    assert.deepEqual([calculationPair(c, 0, 0).visit, calculationPair(c, 0, 1).visit], [0, 0]);
  });
  test("unequal H and P slots, reversed: component uses follow each slot's own order", () => {
    for (const slots of [{ u: ["z"], h: ["aa"], p: ["z", "aa"] }, { u: ["z"], h: ["z", "aa"], p: ["aa"] }]) {
      const w = world({ slots, bodies: { aa: [A, B], z: [A, B] } });
      const { c, m } = checked(w, CHECK);
      for (let r = 0; r < m.reads.length; r += 1) {
        const x = calculationEndpointRead(c, 0, r);
        assert.equal(x.width, x.index === "body" ? slots.h.length : slots.p.length);
        for (let j = 0; j < x.width; j += 1) assert.equal(calculationEndpointUse(c, x.first + j).member, j);
      }
      assert.deepEqual(trace(c).length, m.questions.length);
    }
  });
  test("a Header of generation 1/2 and proof Bytes holding no proof item are calculated as supplied", () => {
    const odd = (ref: string) => header(ref, { pointers: [] }, { generation: ar("01", "02") });
    const w = world({ header: odd });
    const { c, m } = checked(w, CHECK);
    assert.equal(m.fields[0]!.sourceHeader, odd(B));
    assert.equal(enc(calculationEndpointRead(c, 0, 0).value), "85" + tx("rhizomatic.value") + "02" + tx("preview.1") + ar("0b", HEADER_T) + ar(odd(B)));
  });
  test("a self-pair: under ignore both uses of each read are kept; under dispute the reached cycle defeats it after the reads", () => {
    const self = (digit7: boolean): World => world({
      pointers: { z: [s(A, A, 0n)] }, ...(digit7 ? SEVEN([A]) : { bodies: { aa: [], z: [] }, proofs: { z: {}, aa: {} } }),
    });
    const { c, meter } = checked(self(false), CHECK);
    assert.deepEqual([meter.fieldUses, meter.endpointReads, meter.endpointUses], [4, 2, 4]);
    assert.deepEqual(calculationEndpointRead(c, 0, 0).answers, [{ pair: 0, field: "sourceHeader" }, { pair: 0, field: "targetHeader" }]);
    assert.deepEqual(calculationEndpointRead(c, 0, 1).answers, [{ pair: 0, field: "sourceSigners" }, { pair: 0, field: "targetSigners" }]);
    assert.equal(calculationPair(c, 0, 0).disposition, "ignore");
    // Under dispute (act false, A passes): the self-loop is admitted; the reads happen, then the cycle.
    const w = { ...self(true), act: false, decide: checkDecide(false) };
    const m = worldModel(w);
    assert.equal(m.cycle, true);
    const meter2 = new CalculationWork();
    const r = calculateBasis(inputsOf(worldClaim(w, CHECK), graphOf(CHECK, [])), meter2);
    assert.deepEqual([r.ok, meter2.cycles, meter2.fieldUses, meter2.endpointReads, meter2.misses], [false, 1, 4, 2, 0]);
  });
  test("the verified path keeps its signer check on direct calls; the calculation projection is keyed", () => {
    const rowB = (contents: string, signer: string) => ar(refKey(B), proofRow(contents, B, signer));
    const union = decodeValue(unhex(response(REF_KEY_T, PROOF_T, [rowB("00", K), rowB("01", J)])));
    assert.ok(union.ok);
    // K then J within one key: the 3.33 fast path refuses an order that verified inputs cannot have.
    assert.throws(() => projectEndpoints("proof", union.value, [0, 2], new EndpointWork()), TypeError);
    assert.throws(() => projectCalculationRead(Symbol("basis calculation"), "proof", union.value, new ValueWork(), { elements: 0, signerComparisons: 0 }), TypeError);
  });
});

// ---------------------------------------------------------------------------------------------
// Evidence 4: reads, instances, offsets, links and stops

describe("an ordinary read before the correction on a shared answer", () => {
  test("the body read of A takes its own uses; the correction's targetHeader read takes new uses of the same entries", () => {
    const prog = program({
      params: CHECK_PARAMS, slots: [decl.slot("u"), decl.slot("h"), decl.slot("p")],
      instructions: [decl.ins("r", I_.read("h", "body", opd("D"))), decl.ins("fix", correctOp(opd("D"), "u", opd("roles"), "h", "p", CHECK_RULE))],
      outputs: [...CHECK_OUTPUTS, decl.out("r", BODY_RESP_T, opd("r", "rows"))],
    });
    const w: World = { D: [A], act: true, slots: SLOTS, pointers: { z: [s(B, A, 1n)] }, ...SEVEN([A, B]), mask: 15, decide: checkDecide(true) };
    const m = worldModel(w);
    const entries = worldEntries(w, m);
    const [sv, cs, ds] = checkPorts(m);
    const rRows = ar(ar(refKey(A), headerOf(A)));
    const claim = item({
      pin: sha(prog), publications: [], at: 5,
      args: [[1, pair(SEEDS_T, ar(ar(bs(A))))], [2, pair("00", "f5")], [3, pair(ROLES_T, ar(ar(tx("s"))))]],
      slots: [[["z", "4d", "01", []]], [["aa", "4d", "01", []], ["z", "4d", "01", []]], [["z", "4d", "01", []], ["aa", "4d", "01", []]]],
      restrictions: [], requests: tableOrder(entries),
      outputs: record([["r", BODY_RESP_T, rRows], ["survivors", SEEDS_T, sv]]),
      candidates: record([["causes", CAUSES_T, cs], ["decisions", DECISIONS_T, ds]]),
    });
    const c = calculated(claim, graphOf(prog, []));
    const t = trace(c);
    assert.throws(() => calculationEndpointContributor(c, 0, 0), TypeError);
    assert.deepEqual(calculationEndpointContributor(c, 7, 0), { correction: 0, read: 2, unionRow: 0, element: 0 });
    assert.deepEqual(t.slice(0, 2).map(([k]) => k), ["read", "read"]);
    const k = calculationCorrection(c, 0);
    assert.equal(k.first, 2);
    // targetHeader at A is read 2 of the correction: its two uses are new uses of the ordinary read's entries.
    const r2 = calculationEndpointRead(c, 0, 2);
    assert.deepEqual([r2.index, hex(r2.ref)], ["body", A]);
    for (let j = 0; j < 2; j += 1) {
      const e = calculationEndpointUse(c, r2.first + j).entry;
      assert.equal(e, calculationUse(c, j).entry);
      assert.deepEqual(calculationEntryUses(c, e), [j, r2.first + j]);
    }
    // Nonzero offsets: the vertex A's incoming block starts at 2, B's after the endpoint uses.
    assert.deepEqual([calculationVertex(c, 0, 0).first, calculationVertex(c, 0, 1).first], [2, 2 + 1 + 8]);
    // A later incoming hit in both directions: B → A's member, its use and row, and back.
    const member = calculationMember(c, 0, 0, 0);
    assert.deepEqual(member.contributors, [{ use: 2, row: 0 }]);
    assert.deepEqual(calculationIncomingRow(c, 2, 0), { correction: 0, pair: 0, member: 0 });
    // A wrong use kind throws TypeError in every direction.
    assert.throws(() => calculationIncomingUse(c, 0), TypeError);
    assert.throws(() => calculationEndpointUse(c, 0), TypeError);
    assert.throws(() => calculationUse(c, r2.first), TypeError);
    assert.throws(() => calculationIncomingRow(c, r2.first, 0), TypeError);
    assert.throws(() => calculationIncomingUse(c, r2.first), TypeError);
    assert.throws(() => calculationEndpointUse(c, 2), TypeError);
  });
});

describe("two corrections in two instances, the child narrowed", () => {
  test("the child's H is narrowed to aa: slot position 0, component distinct; both corrections share entries with their own uses", () => {
    const host = HOST();
    const graph = graphOf(host, [KID]);
    const w: World = { D: [A], act: true, slots: SLOTS, pointers: { z: [s(B, A, 1n)] }, ...SEVEN([A, B]), mask: 15, decide: checkDecide(true) };
    // The child sees h = (aa) only, the first component of the caller's h = (aa, z).
    const wk: World = { ...w, slots: { u: ["z"], h: ["aa"], p: ["z", "aa"] } };
    const m = worldModel(w);
    const mk = worldModel(wk);
    const entries = tableOrder([...new Map([...worldEntries(w, m), ...worldEntries(wk, mk)].map((e) => [e.name + e.index + e.key, e])).values()]);
    const [root] = checkPorts(m);
    const [, kidCauses] = checkPorts(mk);
    const z4: Component4 = ["z", "4d", "01", []];
    const aa4: Component4 = ["aa", "4d", "01", []];
    const claim = item({
      pin: sha(host), publications: [], at: 5,
      args: [[1, pair(SEEDS_T, ar(ar(bs(A))))], [2, pair("00", "f5")], [3, pair(ROLES_T, ar(ar(tx("s"))))]],
      slots: [[z4], [aa4, z4], [z4, aa4]], restrictions: [[[1], 1, [[0]]]], requests: entries,
      outputs: record([["kid", CAUSES_T, kidCauses], ["root", SEEDS_T, root]]), candidates: record([]),
    });
    const c = calculated(claim, graph);
    assert.equal(calculationCorrections(c), 2);
    const [k0, k1] = [calculationCorrection(c, 0), calculationCorrection(c, 1)];
    assert.deepEqual([k0.instance, k1.instance, k1.first, k0.first + k0.uses], [0, 1, k0.uses, k0.uses]);
    assert.equal(k1.components.H.length, 1);
    const r0 = calculationEndpointRead(c, 1, 0);
    assert.equal(r0.index, "body");
    const u = calculationEndpointUse(c, r0.first);
    assert.deepEqual([u.correction, u.instance, u.member, u.component], [1, 1, 0, k1.components.H[0]]);
    assert.notEqual(u.component, u.member);
    // The same proof in two corrections has two distinct addresses. The narrower H shifts P.
    assert.deepEqual(calculationEndpointContributor(c, 4, 1), { correction: 0, read: 1, unionRow: 2, element: 1 });
    assert.deepEqual(calculationEndpointContributor(c, 13, 1), { correction: 1, read: 1, unionRow: 2, element: 1 });
    // Every entry of the child's reads also served the root's correction: each has uses from both.
    for (let j = 0; j < calculationEndpointRead(c, 1, 1).width; j += 1) {
      const e = calculationEndpointUse(c, calculationEndpointRead(c, 1, 1).first + j).entry;
      const owners = calculationEntryUses(c, e).map((x) => calculationEndpointUse(c, x).correction);
      assert.deepEqual(owners, [0, 1]);
    }
    const ins = calculationInstruction(c, 0, 1);
    assert.ok(ins.executed && ins.operation === "call");
    assert.equal(enc(ins.ports[1]!), enc(k1.ports[1]!));
  });

  test("no roles after an earlier use: no visit, no endpoint question; the correction's first use and count zero", () => {
    // The root correction takes roles from an empty where over roles; the child still runs with s.
    const host = program({
      params: CHECK_PARAMS, slots: KID_SLOTS,
      imports: [imp("kid", sha(KID), iface(CHECK_PARAMS.slice(1), KID_SLOTS, KID_PORTS))],
      instructions: [
        decl.ins("c", call("kid", [arg("D", "relation", opd("D")), arg("act", "value", X.param("act")), arg("roles", "relation", opd("roles"))],
          [src("u", "u"), src("h", "h"), src("p", "p")], ["survivors", "causes", "decisions"])),
        decl.ins("none", I_.where(opd("roles"), X.literal("00", "f4"))),
        decl.ins("fix", correctOp(opd("D"), "u", opd("none", "rows"), "h", "p", CHECK_RULE)),
      ],
      outputs: [decl.out("root", SEEDS_T, opd("fix", "survivors")), decl.out("kid", CAUSES_T, opd("c", "causes"))],
    });
    const w: World = { D: [A], act: true, slots: SLOTS, pointers: { z: [s(B, A, 1n)] }, ...SEVEN([A, B]), mask: 15, decide: checkDecide(true) };
    const m = worldModel(w);
    const [, kidCauses] = checkPorts(m);
    const claim = item({
      pin: sha(host), publications: [], at: 5,
      args: [[1, pair(SEEDS_T, ar(ar(bs(A))))], [2, pair("00", "f5")], [3, pair(ROLES_T, ar(ar(tx("s"))))]],
      slots: [[["z", "4d", "01", []]], [["aa", "4d", "01", []], ["z", "4d", "01", []]], [["z", "4d", "01", []], ["aa", "4d", "01", []]]],
      restrictions: [], requests: worldEntries(w, m),
      outputs: record([["kid", CAUSES_T, kidCauses], ["root", SEEDS_T, ar(ar(bs(A)))]]), candidates: record([]),
    });
    const c = calculated(claim, graphOf(host, [KID]));
    const k = calculationCorrection(c, 1);
    assert.deepEqual([k.instance, k.visits, k.pairs, k.endpointReads, k.uses, k.first], [0, 0, 0, 0, 0, calculationUses(c)]);
    const v = calculationVertex(c, 1, 0);
    assert.deepEqual([v.visited, v.first, v.uses], [false, k.first, 0]);
  });
});

describe("the former source pointer stop, now controls (4.15)", () => {
  const pointerTest = RX.pointer(lit(true));
  const claimFor = (prog: string, outputs: string, act = false, roles = true) => item({
    pin: sha(prog), publications: [], at: 5,
    args: [[1, pair(SEEDS_T, "80")], ...(act ? [[2, pair("00", "f5")] as const] : []), ...(roles ? [[3, pair(ROLES_T, "80")] as const] : [])],
    slots: [[["z", "4d", "01", []]], [["aa", "4d", "01", []], ["z", "4d", "01", []]], [["z", "4d", "01", []], ["aa", "4d", "01", []]]],
    restrictions: [], requests: [], outputs, candidates: record([]),
  });
  test("alone and with endpoint fields, with no seeds: the correction runs, no pair, no source question", () => {
    for (const rule of [ruleOf([[pointerTest, "dispute"]], "ignore"), ruleOf([[selfEq(field("sourceHeader")), "ignore"], [pointerTest, "dispute"]], "ignore")]) {
      const prog = checkProgram(rule);
      const meter = new CalculationWork();
      const c = calculated(claimFor(prog, record([["survivors", SEEDS_T, "80"]])), graphOf(prog, []), meter);
      assert.deepEqual([meter.stops, meter.lookups, meter.instructions, meter.corrections, meter.sourcePairs, meter.sourceReads], [0, 0, 1, 1, 0, 0]);
      assert.deepEqual([calculationCorrection(c, 0).pointers, calculationCorrection(c, 0).sourceReads], [true, 0]);
    }
  });
  test("a marked child after an earlier read runs with no seeds; an idle child does not run", () => {
    const kid = program({
      params: CHECK_PARAMS.slice(1), slots: KID_SLOTS,
      instructions: [decl.ins("fix", correctOp(opd("D"), "u", opd("roles"), "h", "p", ruleOf([[pointerTest, "dispute"]], "ignore")))],
      outputs: CHECK_OUTPUTS,
    });
    const host = program({
      params: CHECK_PARAMS, slots: KID_SLOTS,
      imports: [imp("kid", sha(kid), iface(CHECK_PARAMS.slice(1), KID_SLOTS, KID_PORTS))],
      instructions: [
        decl.ins("r", I_.read("u", "body", opd("D"))),
        decl.ins("c", call("kid", [arg("D", "relation", opd("D")), arg("act", "value", X.param("act")), arg("roles", "relation", opd("roles"))],
          [src("u", "u"), src("h", "h"), src("p", "p")], ["survivors"])),
      ],
      outputs: [decl.out("kid", SEEDS_T, opd("c", "survivors")), decl.out("direct", SEEDS_T, opd("D"))],
    });
    const graph = graphOf(host, [kid]);
    const meter = new CalculationWork();
    // The earlier body read feeds no selected output and stays idle; the call and the child's
    // correction run (two instructions), with no seed and so no source question.
    assert.ok(calculateBasis(inputsOf(claimFor(host, record([["kid", SEEDS_T, "80"]]), true), graph), meter).ok);
    assert.deepEqual([meter.stops, meter.lookups, meter.instructions, meter.corrections, meter.calls, meter.sourceReads], [0, 0, 2, 1, 1, 0]);
    // Selecting only the direct export leaves the call idle: the calculation passes.
    const c = calculated(claimFor(host, record([["direct", SEEDS_T, "80"]]), false, false), graph);
    assert.equal(calculationInstruction(c, 0, 1).executed, false);
  });
});

describe("an idle correction with a pointer test beside a demanded one", () => {
  test("the unselected site never runs and never stops; the demanded Check beside it calculates", () => {
    const prog = program({
      params: CHECK_PARAMS, slots: KID_SLOTS,
      instructions: [
        decl.ins("fix", correctOp(opd("D"), "u", opd("roles"), "h", "p", CHECK_RULE)),
        decl.ins("spare", correctOp(opd("D"), "u", opd("roles"), "h", "p", ruleOf([[RX.pointer(lit(true)), "dispute"]], "ignore"))),
      ],
      outputs: [...CHECK_OUTPUTS, decl.out("other", SEEDS_T, opd("spare", "survivors"))],
    });
    const w: World = { D: [A], act: true, slots: SLOTS, pointers: { z: [s(B, A, 1n)] }, ...SEVEN([A, B]), mask: 15, decide: checkDecide(true) };
    const meter = new CalculationWork();
    const c = calculated(worldClaim(w, prog), graphOf(prog, []), meter);
    assert.deepEqual([calculationInstruction(c, 0, 1).executed, calculationCorrections(c), meter.stops, meter.sourcePairs, meter.pointerRuns], [false, 1, 0, 0, 0]);
  });
});

describe("handles, positions, copies and direct imports", () => {
  test("RangeError for bad positions, TypeError for forged handles, fresh copies, shared sealed Values", () => {
    const w: World = { D: [A], act: true, slots: SLOTS, pointers: { z: [s(B, A, 1n)] }, ...SEVEN([A, B]), mask: 15, decide: checkDecide(true) };
    const { c } = checked(w, CHECK);
    const forged = Object.create(Object.getPrototypeOf(c)) as BasisCalculation;
    for (const h of [forged, new Proxy(c, {}), {} as BasisCalculation]) {
      assert.throws(() => calculationEndpointRead(h, 0, 0), TypeError);
      assert.throws(() => calculationEndpointUse(h, 0), TypeError);
      assert.throws(() => calculationEndpointContributor(h, 3, 1), TypeError);
      assert.throws(() => calculationPairField(h, 0, 0, 0), TypeError);
      assert.throws(() => calculationEndpointReads(h, 0), TypeError);
    }
    for (const bad of [-1, 4, 0.5, NaN]) assert.throws(() => calculationEndpointRead(c, 0, bad), RangeError);
    assert.throws(() => calculationPairField(c, 0, 0, 4), RangeError);
    assert.throws(() => calculationPairField(c, 0, 1, 0), RangeError);
    assert.throws(() => calculationEndpointElement(c, 0, 1, 2), RangeError);
    assert.throws(() => calculationEndpointRow(c, 0, 1, 3), RangeError);
    assert.throws(() => calculationEndpointContributor(c, 0, 0), TypeError);
    assert.throws(() => calculationEndpointContributor(c, 2, 0), RangeError);
    assert.throws(() => calculationEndpointContributor(c, 3, 2), RangeError);
    assert.throws(() => calculationEndpointContributor(c, -1, 0), RangeError);
    calculationEndpointRead(c, 0, 0).misses.pop();
    assert.deepEqual(calculationEndpointRead(c, 0, 0).misses, [2]);
    assert.throws(() => calculationEndpointUse(c, calculationUses(c)), RangeError);
    const r = calculationEndpointRead(c, 0, 1);
    r.ref.fill(0);
    r.components.push(9);
    r.answers.pop();
    const again = calculationEndpointRead(c, 0, 1);
    assert.deepEqual([hex(again.ref), again.components.length, again.answers.length], [B, 2, 1]);
    assert.equal(again.value, r.value, "sealed Values are shared");
    const pr = calculationPair(c, 0, 0);
    pr.reads.pop();
    assert.equal(calculationPair(c, 0, 0).reads.length, 4);
    const el = calculationEndpointElement(c, 0, 1, 1);
    el.push(7);
    assert.deepEqual(calculationEndpointElement(c, 0, 1, 1), [0, 2]);
    const row = calculationEndpointRow(c, 0, 1, 0);
    (row.contributors[0] as { use: number }).use = 99;
    assert.equal(calculationEndpointRow(c, 0, 1, 0).contributors[0]!.use, 3);
  });

  test("every source module loads first in a fresh process and the calculation still runs", () => {
    const base = new URL("../src/", import.meta.url);
    const names = [
      ...readdirSync(base).filter((f) => f.endsWith(".ts")).map((f) => f.slice(0, -3)),
      ...readdirSync(new URL("internal/", base)).filter((f) => f.endsWith(".ts")).map((f) => "internal/" + f.slice(0, -3)),
    ];
    assert.ok(names.length > 40);
    for (const first of names) {
      const probe = spawnSync(process.execPath, ["--input-type=module", "-e", `
        const load = name => import(new URL(name + ".ts", ${JSON.stringify(base)}));
        await load(${JSON.stringify(first)});
        const { calculateBasis, CalculationWork, calculationEndpointRead } = await load("calculation");
        if (typeof calculateBasis !== "function" || typeof calculationEndpointRead !== "function") throw new Error("missing entry");
        new CalculationWork();
      `], { timeout: 30_000, encoding: "utf8" });
      assert.equal(probe.status, 0, first + ": " + probe.stderr);
    }
  });
});

void C;
void ({} as HandFields);
