// Discovery §§11, 13, 16 and 21 (correction traversal, endpoint pairs, shared reuse) through public runBasis and calculateBasis.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { selectPublications, selectionGraph } from "../src/program.ts";
import {
  calculateBasis, calculationCorrection, calculationPair, calculationUseKind, calculationUses,
  checkBasisInputs, runBasis,
} from "../src/replay.ts";
import { observationField } from "../src/result.ts";
import { encodeValue } from "../src/value.ts";
import {
  ar, bs, clean, HEADER_T, hex, J, K, ma, mb, n, PROOF_T, qHex, REF_KEY_T, refKey, sha, tx, unhex,
} from "./hand.ts";
import { responseT } from "./basis-fixture.ts";
import { calls, column, coords, offer, stipulated, store, type Call, type Store } from "./helpers/columns.ts";
import { runPublicCorrect, type PublicColumn } from "./helpers/public-reads.ts";
import { dOf, NEG_EMPTY, publishedIn, roleKey, ROLES2, rolesOf, RT } from "./helpers/standing.ts";
import { keys, refK, SCHEMA } from "./helpers/strict.ts";
import { bytesOf } from "./helpers/values.ts";
import { CAUSES_T, correctOp, DECISIONS_T, ROLES_T, RX, ruleOf, SEEDS_T } from "./handoff-fixture.ts";
import { decl, I_, opd, program } from "./policy-fixture.ts";
import {
  ENDPOINT20, f, INCOMING20, lab as lab16, W, W0,
} from "./shared-pointers-fixture.ts";
import { BODY0, columnsOf, FIRST, OUT1, OUT3, PROOF2, QUESTION, USES, withdraw as withdraw21 } from "./shared-fixture.ts";

function colOf(name: string, cs: ReturnType<typeof coords>, s: Store, log: Call[] = [], choice = 1): PublicColumn {
  const c = column(name, cs, s, log);
  return { ...c, trust: { authority: Uint8Array.of(0x54), choice: Uint8Array.of(choice) } };
}

const PUB = publishedIn({
  "Start questions b then a": [452, "3cd5983ec1f872c8c8bb5eff07835b4ed5ddac2e8f9269d17b7fc43277c8e13f"],
  "quotes Questions": [1_776, "ac3a3cf74725baa44c6bb010191f208be5172e356331d6854ce7844fd34c3fa4"],
  "quotes Pins": [512, "a13ef02520799191e703ecb90b213eb4d7d6a3142cda446a415e74be98c17745"],
  "Endpoint questions": [1_790, "e7e3a974f77dc4dce7466d56ab09442447e2d489fc7f5ef7c6135c6ce6ef1671"],
  "Endpoint pins": [640, "8d8841f6c212692c2fb05ef0f791d216911d77660bdb2829411c1857aa89893c"],
  "Endpoint responses": [4_477, "d029876daf3c42f64f2a2ceeba7ab949e229a5eccc317678468407f57e1bba53"],
  "Pairs with expected W": [2_885, "009455e55825c33637a9a74fa644974dcfb2c1ed865592255ec33681a7391b52"],
  "Pairs with expected W0": [2_274, "1daa07354e3413c409f1013348f3c9a960905ebfd70438d6c9e84f28a6d70772"],
  "All uses": [2_560, "2846cbf0cec0c8a85acc6cd586fbda8ce2ac52cb36d44f9890c319fbb5b87413"],
  "First uses": [1_393, "6245ecfd2c346088c3672a649b9fd481dedf375659c2ff3f85fc82c7844e6597"],
  "Observation Refs": [448, "73a2ba0276ed18ae4be4a7a6117786c47f4dbea88fe1499d746dd642c3869317"],
  "Responses": [2_656, "3c58494395383eccc940555158ca74fbbdb7af271539e19b2fb06ec5f6888aff"],
  "2 proof": [666, "c9d59ab1bb05c6db078d620e3bb182ec84db8fd0f231dd657ac5eac125dba330"],
});

describe("discovery §11 and §13 through public runBasis", () => {
  test("§11 Start: questions for b then a across M and A match the published digest", () => {
    const log: Call[] = [];
    const sM = store();
    const sA = store();
    const qStart = (src: string, t: string) => qHex(src, "01", "01", null, "incoming", RT, roleKey("negates", t));
    for (const t of [mb, ma]) {
      offer(sM, qStart("4d", t), stipulated(qStart("4d", t), NEG_EMPTY), NEG_EMPTY, []);
      offer(sA, qStart("41", t), stipulated(qStart("41", t), NEG_EMPTY), NEG_EMPTY, []);
    }
    const r = runPublicCorrect({
      ruleHex: ruleOf([], "suppress"),
      seeds: dOf(mb, ma),
      roles: rolesOf("negates"),
      at: null,
      columns: [colOf("M", coords("4d", "01"), sM, log), colOf("A", coords("41", "01"), sA, log, 2)],
      S: [0, 1], H: [0, 1], P: [0, 1],
    });
    assert.ok(r.ok);
    PUB("Start questions b then a", calls(log, "pins").map((c) => c.arg).join(""));
    assert.equal(bytesOf(r.survivors), bytesOf(dOf(mb, ma)));
  });

  test("§13 quotes matching rule: observation pins match the published digest and ignore a → f", () => {
    const x = lab16();
    const someC = ar(tx("literal"), ar(ar("0b", "02"), ar(tx("c"))));
    const pF = (name: string) => RX.field(RX.field(RX.row, "p"), name);
    const quotesRule = ruleOf([[RX.matching(RX.bin("and", RX.bin("eq", pF("role"), RX.text("quotes")), RX.bin("eq", pF("context"), someC))), "ignore"]], "suppress");
    const cols: PublicColumn[] = x.columns.map((c, i) => ({
      ...c, trust: { authority: Uint8Array.of(0x54), choice: Uint8Array.of(i + 1) },
    }));
    const r = runPublicCorrect({
      ruleHex: quotesRule,
      seeds: dOf(f),
      roles: ROLES2(),
      at: null,
      columns: cols,
      S: x.S, H: x.H, P: x.P,
    });
    assert.ok(r.ok);
    const quotePins = INCOMING20.filter((e) => e.v !== "a").map((e) => stipulated(e.q, e.resp).pin).join("");
    PUB("quotes Pins", quotePins);
    PUB("quotes Questions", calls(x.log, "pins").map((c) => c.arg).join(""));
    // Every observation lookup in the live run hits the exact published pins.
    const livePins = calls(x.log, "lookup").filter((_, i) => i % 2 === 0).map((c) => c.arg).join("");
    PUB("quotes Pins", livePins);
    assert.equal(calculationCorrection(r.calculation, 0).pairs, 4);

    // Sibling blocking under a matching rule: withholding one incoming question at f blocks f's visit, so b is never followed.
    const first = clean(INCOMING20[0]!.q);
    const blocked = lab16({ vary: (stores) => { for (const st of Object.values(stores)) if (st.pins.has(first)) st.pins.set(first, () => []); } });
    const blockedCols: PublicColumn[] = blocked.columns.map((c, i) => ({
      ...c, trust: { authority: Uint8Array.of(0x54), choice: Uint8Array.of(i + 1) },
    }));
    const rb = runPublicCorrect({
      ruleHex: quotesRule,
      seeds: dOf(f),
      roles: ROLES2(),
      at: null,
      columns: blockedCols,
      S: blocked.S, H: blocked.H, P: blocked.P,
    });
    assert.equal(rb.ok, false);
    if (!rb.ok) assert.equal(rb.reason, "incomplete");
    assert.equal(calls(blocked.log, "pins").length, 4, "only f's four incoming questions are asked");
  });
});

describe("discovery §16 endpoint pairs through public runBasis and calculateBasis", () => {
  // The §16 four-test rule in program CBOR syntax.
  const keyLit = (h: string) => ar(tx("literal"), ar("07", bs(h)));
  const pairF = (name: string) => RX.field(RX.row, name);
  const pF = (name: string) => RX.field(RX.field(RX.row, "p"), name);
  const pairInP = (name: string) => RX.field(RX.field(RX.row, "pair"), name);
  const T0 = RX.kase(pairF("sourceHeader"), RX.bool(true), "sh",
    RX.kase(pairF("targetHeader"), RX.bool(true), "th", RX.not(RX.bin("member", RX.field(RX.local("sh"), "author"), pairF("sourceSigners")))));
  const T1 = RX.kase(pairF("sourceHeader"), RX.bool(false), "sh",
    RX.kase(pairF("targetHeader"), RX.bool(false), "th", RX.bin("eq", RX.field(RX.local("sh"), "author"), RX.field(RX.local("th"), "author"))));
  const TEST3 = RX.bin("or", RX.bool(true),
    RX.matching(RX.bin("and", RX.bin("eq", pF("role"), RX.text("quotes")), RX.bin("member", keyLit(J), pairInP("targetSigners")))));
  const RULE16 = ruleOf([
    [RX.bin("eq", RX.row, RX.param("expected")), "ignore"],
    [T0, "ignore"],
    [T1, "suppress"],
    [TEST3, "dispute"],
  ], "dispute");
  const PAIR15_T = ar("0e", ar(
    ar(tx("source"), "06"),
    ar(tx("sourceHeader"), ar("0b", HEADER_T)),
    ar(tx("sourceSigners"), ar("0d", "07")),
    ar(tx("target"), "06"),
    ar(tx("targetHeader"), ar("0b", HEADER_T)),
    ar(tx("targetSigners"), ar("0d", "07")),
  ));

  test("endpoint pins and live pair-record concatenations under expected W and W0 match §16", () => {
    PUB("Endpoint questions", ENDPOINT20.map((e) => e.q).join(""));
    PUB("Endpoint pins", ENDPOINT20.map((e) => stipulated(e.q, e.resp).pin).join(""));
    PUB("Endpoint responses", ENDPOINT20.map((e) => e.resp).join(""));
    for (const [label, expected, wantPairs] of [
      ["Pairs with expected W", W, 5],
      ["Pairs with expected W0", W0, 4],
    ] as const) {
      const x = lab16();
      const cols: PublicColumn[] = x.columns.map((c, i) => ({
        ...c, trust: { authority: Uint8Array.of(0x54), choice: Uint8Array.of(i + 1) },
      }));
      const r = runPublicCorrect({
        ruleHex: RULE16,
        extraParams: [["expected", "value", PAIR15_T, expected]],
        seeds: dOf(f),
        roles: ROLES2(),
        at: null,
        columns: cols,
        S: x.S, H: x.H, P: x.P,
      });
      assert.ok(r.ok, label);
      const corr = calculationCorrection(r.calculation, 0);
      assert.equal(corr.pairs, wantPairs);
      const pairBytes = Array.from({ length: corr.pairs }, (_, p) => hex(encodeValue(calculationPair(r.calculation, 0, p).pair).bytes)).join("");
      PUB(label, pairBytes);
    }
  });
});

describe("discovery §21 shared reads and corrections through public runBasis", () => {
  test("all §21 digests and cross-step reuse in one four-instruction program", () => {
    PUB("All uses", USES.map((u) => QUESTION[u]!.q).join(""));
    PUB("First uses", FIRST.map((u) => QUESTION[u]!.q).join(""));
    PUB("Observation Refs", FIRST.map((u) => stipulated(QUESTION[u]!.q, QUESTION[u]!.resp).pin).join(""));
    PUB("Responses", FIRST.map((u) => QUESTION[u]!.resp).join(""));
    PUB("2 proof", PROOF2);

    // Build a 4-instruction program: step 0 body read [b, a] on M; step 1 correct [b, a] on M, A (suppress if source signed by J & target header present);
    // step 2 proof read [b, n] on M; step 3 correct [b, a] on A, M (always ignore).
    const pairF = (name: string) => RX.field(RX.row, name);
    const rule1 = ruleOf([[
      RX.bin("and",
        RX.kase(pairF("sourceHeader"), RX.bool(false), "h", RX.bin("member", RX.field(RX.local("h"), "author"), pairF("sourceSigners"))),
        RX.kase(pairF("targetHeader"), RX.bool(false), "_t", RX.bool(true))),
      "suppress",
    ]], "ignore");
    const rule3 = ruleOf([[
      RX.bin("and",
        RX.bin("eq", pairF("sourceHeader"), pairF("targetHeader")),
        RX.bin("eq", pairF("sourceSigners"), pairF("sourceSigners"))),
      "ignore",
    ]], "ignore");
    const progHex = program({
      params: [
        decl.param("k0", "relation", ar("0d", REF_KEY_T)),
        decl.param("k2", "relation", ar("0d", REF_KEY_T)),
        decl.param("D", "relation", SEEDS_T),
        decl.param("roles", "relation", ROLES_T),
      ],
      slots: [decl.slot("m"), decl.slot("ma"), decl.slot("am")],
      instructions: [
        decl.ins("r0", I_.read("m", "body", opd("k0"))),
        decl.ins("c1", correctOp(opd("D"), "ma", opd("roles"), "ma", "ma", rule1)),
        decl.ins("r2", I_.read("m", "proof", opd("k2"))),
        decl.ins("c3", correctOp(opd("D"), "am", opd("roles"), "am", "am", rule3)),
      ],
      outputs: [
        decl.out("o0", responseT(REF_KEY_T, HEADER_T), opd("r0", "rows")),
        decl.out("o1s", SEEDS_T, opd("c1", "survivors")),
        decl.out("o1c", CAUSES_T, opd("c1", "causes")),
        decl.out("o1d", DECISIONS_T, opd("c1", "decisions")),
        decl.out("o2", responseT(REF_KEY_T, PROOF_T), opd("r2", "rows")),
        decl.out("o3s", SEEDS_T, opd("c3", "survivors")),
        decl.out("o3c", CAUSES_T, opd("c3", "causes")),
        decl.out("o3d", DECISIONS_T, opd("c3", "decisions")),
      ],
    });
    const bytes = unhex(progHex);
    const sel = selectPublications(unhex(sha(progHex)), () => [bytes], []);
    assert.ok(sel.ok);
    const log: Call[] = [];
    const lab = withdraw21();
    const table = columnsOf(lab, log).map((c, i) => ({
      ...c, generation: 2, profile: "preview.1", trust: { authority: Uint8Array.of(0x54), choice: Uint8Array.of(i + 1) },
    }));
    const res = runBasis(
      sel.selection,
      [
        ["k0", keys(SCHEMA.ref, [refK(mb), refK(ma)])],
        ["k2", keys(SCHEMA.ref, [refK(mb), refK(n)])],
        ["D", dOf(mb, ma)],
        ["roles", rolesOf("negates")],
      ],
      ["o0", "o1s", "o1c", "o1d", "o2", "o3s", "o3c", "o3d"],
      [], "basis", false, null, table as never,
      [["m", [0]], ["ma", [0, 1]], ["am", [1, 0]]],
      [], () => true,
    );
    assert.ok(res.outcome.ok);
    const obs = res.outcome.observation;
    assert.equal(bytesOf(observationField(obs, "answer", 0).value), BODY0);
    assert.equal(bytesOf(observationField(obs, "answer", 1).value), OUT1.survivors);
    assert.equal(bytesOf(observationField(obs, "answer", 2).value), OUT1.causes);
    assert.equal(bytesOf(observationField(obs, "answer", 3).value), OUT1.decisions);
    assert.equal(bytesOf(observationField(obs, "answer", 4).value), PROOF2);
    assert.equal(bytesOf(observationField(obs, "answer", 5).value), OUT3.survivors);
    assert.equal(bytesOf(observationField(obs, "answer", 6).value), OUT3.causes);
    assert.equal(bytesOf(observationField(obs, "answer", 7).value), OUT3.decisions);
    // Reuse: 26 logical uses across the 4 instructions hit only 14 distinct questions on the wire.
    assert.equal(calls(log, "pins").length, 14);
    assert.equal(calls(log, "pins").map((c) => c.arg).join(""), FIRST.map((u) => QUESTION[u]!.q).join(""));
    const inputs = checkBasisInputs(res.basis!, selectionGraph(sel.selection));
    assert.ok(inputs.ok);
    const calc = calculateBasis(inputs.inputs);
    assert.ok(calc.ok);
    assert.equal(calculationUses(calc.calculation), USES.length);
    assert.equal(calculationUseKind(calc.calculation, 0), "read");
  });
});
