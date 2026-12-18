// Slice 4.3 (docs/alg2/4-3-support.md), evidence 2 and 3: observations §§1–3 through portable
// results of real runs, every combination of the six side tags with independent null pins, the
// Connect and Loose contrast, the two calls of result bytes §8, and the schema and label cases.
// Every expected report is assembled by the hand encoder of ./support-fixture.ts from hand result
// items before the witness computes anything.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { makeValue, type Value } from "../src/value.ts";
import { checkProgram, runProgramObserved, type ProgramPlan } from "../src/program.ts";
import { encodeObservation, projectResult, resultBytes, type PortableResult } from "../src/result.ts";
import { compareSupport, SupportWork } from "../src/support.ts";
import { answerItem, candidatesItem, refusalItem, type HandField } from "./result-fixture.ts";
import { rec } from "./hand.ts";
import { decl, I_, opd, program, X } from "./policy-fixture.ts";
import { answer as toolAnswer, contributors as toolContributors, CONNECT_05, LOOSE_01, PIN_CONNECT, PIN_LOOSE } from "./loose-fixture.ts";
import { field } from "./result-fixture.ts";
import {
  ar, bs, clean, hex, obs, outcome, pinOf, reportHex, sha, sixSets, tripleRow, tx, unhex, verdictRow, type HandSide, type Part,
} from "./support-fixture.ts";
import { check, received, sideInput } from "./support-check.ts";

const go = (b: HandSide, bo: PortableResult | "missing" | "withheld" | "interrupted", a: HandSide, ao: PortableResult | "missing" | "withheld" | "interrupted", m?: SupportWork) =>
  compareSupport(sideInput(b, bo), sideInput(a, ao), m);
const statusOf = (b: HandSide, a: HandSide) => ({ item: reportHex(b, a, outcome.status()), before: b, after: a, outcome: "status" as const });
const insufficient = (b: HandSide, a: HandSide) => ({ item: reportHex(b, a, outcome.insufficient()), before: b, after: a, outcome: "insufficient-observation" as const });
const incompatible = (b: HandSide, a: HandSide) => ({ item: reportHex(b, a, outcome.incompatible()), before: b, after: a, outcome: "incompatible-comparison" as const });

// ---------------------------------------------------------------------------------------------
// Observations §§1–3 from the runs of 4.1's program (observation §1)

const REF = (c: string) => c.repeat(32);
const E_T = { kind: "set", of: { kind: "record", fields: [["act", { kind: "ref" }], ["author", { kind: "key" }], ["link", { kind: "ref" }]] } } as const;
const eRows = (rows: readonly [string, string, string][]): Value => {
  const m = makeValue(E_T, rows.map(([link, act, author]) => [["link", { kind: "ref", address: unhex(REF(link)) }], ["act", { kind: "ref", address: unhex(REF(act)) }], ["author", { kind: "key", key: unhex(REF(author)) }]]));
  assert.ok(m.ok, "a hand E");
  return m.value;
};
const E_TH = ar("0d", ar("0e", ar(ar(tx("act"), "06"), ar(tx("author"), "07"), ar(tx("link"), "06"))));
const ACC_TH = ar("0d", rec(["question", "06"], ["verdict", "00"]));
const KEYS_TH = (w: string) => ar("0d", rec(["question", "06"], ["verdict", "00"], ["witness", w]));
const ONE_ACTS = (witness: "author" | "act") => clean(program({
  params: [decl.param("E", "relation", E_TH)],
  instructions: [
    decl.ins("keys", I_.project(opd("E"), X.record(["question", X.field(X.row, "link")], ["verdict", X.literal("00", "f5")], ["witness", X.field(X.row, witness)]))),
    decl.ins("accepted", I_.project(opd("keys", "rows"), X.record(["question", X.field(X.row, "question")], ["verdict", X.field(X.row, "verdict")]))),
  ],
  outputs: [decl.out("accepted", ACC_TH, opd("accepted", "rows")), decl.out("keys", KEYS_TH(witness === "author" ? "07" : "06"), opd("keys", "rows"))],
}));
const planOf = (h: string): ProgramPlan => {
  const c = checkProgram(unhex(h));
  assert.ok(c.ok, "the hand program checks");
  return c.plan;
};
// z = 01, q = 02, r = 03, s = 04; K = 0a, J = 0b. Key order puts K before J.
const RUNS: Record<string, [string, string, string][]> = {
  A: [["01", "02", "0a"], ["01", "03", "0b"]],
  B: [["01", "02", "0a"], ["01", "04", "0a"]],
  C: [["01", "02", "0a"]],
  D: [],
};
const ref = (o: string): Part => ({ key: REF(o), hex: bs(REF(o)) });
const TRUE = { key: "1", hex: "f5" };
/** The hand verdict and support rows of one run: witness author (Key) or act (Ref); payloads are bstr either way. */
const rowsOf = (run: string, witness: "author" | "act") => {
  const e = RUNS[run]!;
  const keys = [...new Map(e.map(([link, act, author]) => {
    const t = tripleRow(ref(link), TRUE, ref(witness === "author" ? author : act));
    return [t.key, t] as const;
  })).values()];
  const verdicts = [...new Map(e.map(([link]) => [link, verdictRow(ref(link), TRUE)] as const)).values()];
  return { verdicts, keys };
};
const sortedHex = (rows: readonly { key: string; hex: string }[]) => ar(...rows.slice().sort((a, b) => (a.key < b.key ? -1 : 1)).map((r) => r.hex));
const itemOf = (run: string, witness: "author" | "act") => {
  const { verdicts, keys } = rowsOf(run, witness);
  const fields: [HandField, HandField] = [["accepted", ACC_TH, sortedHex(verdicts)], ["keys", KEYS_TH(witness === "author" ? "07" : "06"), sortedHex(keys)]];
  return { candidates: candidatesItem([fields[0]], [fields[1]]), answer: answerItem([fields[0]]) };
};

describe("observations §§1–3 through portable results of the runs", () => {
  const plans = { author: planOf(ONE_ACTS("author")), act: planOf(ONE_ACTS("act")) };
  const pins = { author: sha(ONE_ACTS("author")), act: sha(ONE_ACTS("act")) };
  const units = { author: "verified claimed author Key", act: "endorsement Ref" };
  const run = (witness: "author" | "act", r: string, level: "answer" | "candidates" = "candidates") => {
    const o = runProgramObserved(plans[witness], [["E", eRows(RUNS[r]!)]], ["accepted"], level, null, [], [], [], () => true, level === "candidates" ? ["keys"] : []);
    assert.ok(o.ok, "the run succeeds");
    const p = encodeObservation(o.observation);
    const want = itemOf(r, witness)[level];
    assert.equal(hex(resultBytes(p)), want, "the portable result is the hand item");
    return p;
  };
  const side = (witness: "author" | "act", r: string, o: Partial<HandSide> = {}): HandSide => ({
    expected: pins[witness], verdict: "accepted", support: "keys", unit: units[witness], actual: pins[witness],
    observation: obs.candidates(sha(itemOf(r, witness).candidates)), ...o,
  });
  const changesOf = (witness: "author" | "act", b: string, a: string, bs_: HandSide = side(witness, b), as_: HandSide = side(witness, a)) => {
    const x = rowsOf(b, witness);
    const y = rowsOf(a, witness);
    const sets = sixSets(x.verdicts, x.keys, y.verdicts, y.keys);
    const w = witness === "author" ? "07" : "06";
    return { item: reportHex(bs_, as_, outcome.changes("06", "00", w, sets)), before: bs_, after: as_, outcome: "changes" as const, types: ["06", "00", w] as const, sets };
  };
  test("by hand: A to B removes (z,true,J); B to C none; C to D removes the verdict; B to A adds J; the act fork turns over r for s", () => {
    const nonempty = (w: "author" | "act", b: string, a: string) => {
      const x = rowsOf(b, w);
      const y = rowsOf(a, w);
      return sixSets(x.verdicts, x.keys, y.verdicts, y.keys).map((h, i) => (h === "80" ? null : [i, h])).filter((e) => e !== null);
    };
    const zt = (w: string) => ar(ar(bs(REF("01")), "f5", bs(REF(w))));
    assert.deepEqual(nonempty("author", "A", "B"), [[3, zt("0b")]]);
    assert.deepEqual(nonempty("author", "B", "C"), []);
    assert.deepEqual(nonempty("author", "C", "D"), [[1, ar(ar(bs(REF("01")), "f5"))]]);
    assert.deepEqual(nonempty("author", "B", "A"), [[2, zt("0b")]]);
    assert.deepEqual(nonempty("act", "A", "B"), [[2, zt("04")], [3, zt("03")]]);
  });
  test("§1 computed from the runs, both directions where published, and the act fork", () => {
    for (const [b, a] of [["A", "B"], ["B", "C"], ["C", "D"], ["B", "A"]] as const) {
      check(go(side("author", b), run("author", b), side("author", a), run("author", a)), changesOf("author", b, a));
    }
    check(go(side("act", "A"), run("act", "A"), side("act", "B"), run("act", "B")), changesOf("act", "A", "B"));
  });
  test("§1: the fork's act triples against the original's author triples are incompatible, whatever the unit names", () => {
    const b = side("act", "A");
    for (const unit of ["endorsement Ref", "verified claimed author Key"]) {
      const bb = { ...b, unit };
      const a = side("author", "B", { unit });
      check(go(bb, run("act", "A"), a, run("author", "B")), incompatible(bb, a));
    }
    check(go(b, run("act", "A"), side("author", "B"), run("author", "B")), incompatible(b, side("author", "B")));
  });
  test("§3: each unavailable or invalid alignment, none with six empty relations", () => {
    const B = side("author", "B");
    const ansB = side("author", "B", { observation: obs.answer(sha(itemOf("B", "author").answer)) });
    const A = side("author", "A");
    // Only Answer after.
    check(go(A, run("author", "A"), ansB, projectResult(run("author", "B"))), insufficient(A, ansB));
    check(go(A, run("author", "A"), ansB, run("author", "B", "answer")), insufficient(A, ansB));
    // No actual root pin before.
    const nopin = { ...A, actual: null };
    check(go(nopin, run("author", "A"), B, run("author", "B")), insufficient(nopin, B));
    // A wrong pin in the contract.
    const wrong = { ...B, expected: pins.act };
    check(go(A, run("author", "A"), wrong, run("author", "B")), incompatible(A, wrong));
    // Two unit names over the same Key type.
    const signer = { ...B, unit: "signer Key" };
    check(go(A, run("author", "A"), signer, run("author", "B")), incompatible(A, signer));
    // Equal unit names, a Text witness on one side.
    const textItem = candidatesItem([["accepted", ACC_TH, ar(ar(bs(REF("01")), "f5"))]], [["keys", KEYS_TH("02"), ar(ar(bs(REF("01")), "f5", tx("K")))]]);
    const T = { ...B, observation: obs.candidates(sha(textItem)) };
    check(go(A, run("author", "A"), T, received(textItem)), incompatible(A, T));
    // Withhold keys and declare incompatible unit names: insufficient first.
    const both = { ...ansB, unit: "signer Key" };
    check(go(A, run("author", "A"), both, projectResult(run("author", "B"))), insufficient(A, both));
    // After refuses incomplete at instructions[2]; at [3] the side differs too.
    for (const at of [2, 3]) {
      const ref = refusalItem("incomplete", [["instructions", at]]);
      const R = { ...B, observation: obs.refusal("incomplete", [["instructions", at]]) };
      check(go(A, run("author", "A"), R, received(ref)), statusOf(A, R));
    }
    // Before withheld, after interrupted.
    const W = { ...A, observation: obs.withheld() };
    const I = { ...B, observation: obs.interrupted() };
    check(go(W, "withheld", I, "interrupted"), statusOf(W, I));
  });
});

// ---------------------------------------------------------------------------------------------
// Every combination of the six side tags, null actual pins independently

const P1 = pinOf("01");
const T3 = { v: ar("0d", rec(["question", "02"], ["verdict", "00"])), s: ar("0d", rec(["question", "02"], ["verdict", "00"], ["witness", "02"])) };
const zrow = ar(tx("z"), "f5");
const ITEM3 = {
  answer: answerItem([["v", T3.v, ar(zrow)]]),
  before: candidatesItem([["v", T3.v, ar(zrow)]], [["s", T3.s, ar(ar(tx("z"), "f5", tx("J")), ar(tx("z"), "f5", tx("K")))]]),
  after: candidatesItem([["v", T3.v, ar(zrow)]], [["s", T3.s, ar(ar(tx("z"), "f5", tx("K")))]]),
  refusal: refusalItem("incomplete", [["instructions", 0], ["instructions", 2]]),
};
const base = (o: string): HandSide => ({ expected: P1, verdict: "v", support: "s", unit: "label", actual: P1, observation: o });

describe("every combination of the six side tags with independent null pins: 144 calculations", () => {
  type Tag = "candidates" | "answer" | "refusal" | "missing" | "withheld" | "interrupted";
  const TAGS: Tag[] = ["candidates", "answer", "refusal", "missing", "withheld", "interrupted"];
  const handObs = (t: Tag, before: boolean) =>
    t === "candidates" ? obs.candidates(sha(before ? ITEM3.before : ITEM3.after))
      : t === "answer" ? obs.answer(sha(ITEM3.answer))
        : t === "refusal" ? obs.refusal("incomplete", [["instructions", 0], ["instructions", 2]]) : obs[t]();
  const input = (t: Tag, before: boolean): PortableResult | "missing" | "withheld" | "interrupted" =>
    t === "candidates" ? received(before ? ITEM3.before : ITEM3.after)
      : t === "answer" ? received(ITEM3.answer)
        : t === "refusal" ? received(ITEM3.refusal) : t;
  test("status iff a side lacks a success; then any null pin or an Answer side is insufficient; else the 305-octet changes", () => {
    let n = 0;
    const counts = { status: 0, insufficient: 0, changes: 0 };
    for (const bt of TAGS) for (const bp of [true, false]) for (const at of TAGS) for (const ap of [true, false]) {
      const b = { ...base(handObs(bt, true)), actual: bp ? P1 : null };
      const a = { ...base(handObs(at, false)), actual: ap ? P1 : null };
      const success = (t: Tag) => t === "candidates" || t === "answer";
      const m = new SupportWork();
      const r = go(b, input(bt, true), a, input(at, false), m);
      if (!success(bt) || !success(at)) {
        check(r, statusOf(b, a));
        assert.deepEqual([m.fields, m.rows], [0, 0], "no successful row or field inspected for status");
        counts.status += 1;
      } else if (!bp || !ap || bt === "answer" || at === "answer") {
        check(r, insufficient(b, a));
        assert.equal(m.rows, 0);
        counts.insufficient += 1;
      } else {
        const sets = ["80", "80", "80", ar(ar(tx("z"), "f5", tx("J"))), "80", "80"];
        check(r, { item: reportHex(b, a, outcome.changes("02", "00", "02", sets)), before: b, after: a, outcome: "changes", types: ["02", "00", "02"], sets });
        counts.changes += 1;
      }
      n += 1;
    }
    assert.deepEqual([n, counts.status, counts.insufficient, counts.changes], [144, 128, 15, 1]);
  });
});

// ---------------------------------------------------------------------------------------------
// Connect and Loose (result bytes §§6 and 9) and the two calls of §8

describe("Connect at 05 against Loose at 01: equal answers, contributors in no declared schema", () => {
  const TOOLS = {
    answer: answerItem([field("answer", toolAnswer(CONNECT_05))]),
    connect: candidatesItem([field("answer", toolAnswer(CONNECT_05))], [field("contributors", toolContributors(CONNECT_05))]),
    loose: candidatesItem([field("answer", toolAnswer(LOOSE_01))], [field("contributors", toolContributors(LOOSE_01))]),
    at37: refusalItem("incomplete", [["instructions", 37]]),
  };
  const side = (pin: string, item: string, form: "candidates" | "answer" = "candidates"): HandSide =>
    ({ expected: pin, verdict: "answer", support: "contributors", unit: "tool Ref", actual: pin, observation: obs[form](sha(item)) });
  test("the published items; both Candidates supply the labels but neither has the declared schemas: incompatible", () => {
    assert.equal(sha(TOOLS.connect), "abf698199da827adfd83b5a4839d2c8e050a0d60bccd606f4323ecaef463b211");
    assert.equal(sha(TOOLS.loose), "45bb166e600d672457a3981383c10b80a01d9114960590389e0378263828e043");
    const c = side(PIN_CONNECT, TOOLS.connect);
    const l = side(PIN_LOOSE, TOOLS.loose);
    check(go(c, received(TOOLS.connect), l, received(TOOLS.loose)), incompatible(c, l));
    check(go(l, received(TOOLS.loose), c, received(TOOLS.connect)), incompatible(l, c));
  });
  test("projecting either to Answer is insufficient; withholding either I(b) on Loose gives status", () => {
    const c = side(PIN_CONNECT, TOOLS.connect);
    const pl = side(PIN_LOOSE, TOOLS.answer, "answer");
    check(go(c, received(TOOLS.connect), pl, projectResult(received(TOOLS.loose))), insufficient(c, pl));
    const pc = side(PIN_CONNECT, TOOLS.answer, "answer");
    const l = side(PIN_LOOSE, TOOLS.loose);
    check(go(pc, projectResult(received(TOOLS.connect)), l, received(TOOLS.loose)), insufficient(pc, l));
    const r = { ...l, observation: obs.refusal("incomplete", [["instructions", 37]]) };
    check(go(c, received(TOOLS.connect), r, received(TOOLS.at37)), statusOf(c, r));
  });
});

describe("result bytes §8: the two identical calls refuse at different sites; both travel whole in status", () => {
  test("instructions[0]/[2] and [1]/[2]; the large ordinals; the two invalid-binding sections", () => {
    const B = base(obs.candidates(sha(ITEM3.before)));
    const sites: [string, (readonly [string, bigint | number])[]][] = [
      ["incomplete", [["instructions", 0], ["instructions", 2]]], ["incomplete", [["instructions", 1], ["instructions", 2]]],
      ["invalid-binding", [["parameters", 0]]], ["invalid-binding", [["instructions", 0]]], ["unsupported", [["imports", 0]]],
      ["incomplete", [["instructions", 9007199254740993n]]], ["incomplete", [["instructions", 18446744073709551619n]]],
      ["incomplete", [["instructions", 18446744073709551615n]]], ["incomplete", [["instructions", 18446744073709551616n]]],
    ];
    const items = new Set<string>();
    for (const [reason, site] of sites) {
      const a = base(obs.refusal(reason, site));
      const r = go(B, received(ITEM3.before), a, received(refusalItem(reason, site)));
      check(r, statusOf(B, a));
      items.add(hex(resultBytes(received(refusalItem(reason, site)))));
    }
    assert.equal(items.size, sites.length, "every refusal differs");
  });
});

// ---------------------------------------------------------------------------------------------
// Schemas and labels

describe("schemas, label roles and unit spellings", () => {
  const P = pinOf("05");
  const sideFor = (item: string, o: Partial<HandSide> = {}): HandSide =>
    ({ expected: P, verdict: "v", support: "s", unit: "u", actual: P, observation: obs.candidates(sha(item)), ...o });
  const pairItem = (vT: string, vRows: string, sT: string, sRows: string, labels: [string, string] = ["v", "s"]) =>
    candidatesItem([[labels[0], vT, vRows]], [[labels[1], sT, sRows]]);
  const VT = (q: string, v: string) => ar("0d", rec(["question", q], ["verdict", v]));
  const ST = (q: string, v: string, w: string) => ar("0d", rec(["question", q], ["verdict", v], ["witness", w]));
  const good = pairItem(VT("02", "00"), ar(ar(tx("z"), "f5")), ST("02", "00", "02"), ar(ar(tx("z"), "f5", tx("J"))));
  const changesItem = (b: HandSide, a: HandSide, q: string, v: string, w: string, sets: string[]) =>
    ({ item: reportHex(b, a, outcome.changes(q, v, w, sets)), before: b, after: a, outcome: "changes" as const, types: [q, v, w] as const, sets });
  const E6 = ["80", "80", "80", "80", "80", "80"];
  test("empty relations on both sides compare to six empty sets; W still has to agree on empty sets", () => {
    const e1 = pairItem(VT("02", "00"), ar(), ST("02", "00", "02"), ar());
    const e2 = pairItem(VT("02", "00"), ar(), ST("02", "00", "07"), ar());
    check(go(sideFor(e1), received(e1), sideFor(e1), received(e1)), changesItem(sideFor(e1), sideFor(e1), "02", "00", "02", E6));
    check(go(sideFor(e1), received(e1), sideFor(e2), received(e2)), incompatible(sideFor(e1), sideFor(e2)));
  });
  test("unequal, empty, tuple and extended schemas; Q or V mismatched within one result; swapped label roles", () => {
    const bad: [string, string][] = [
      ["Q differs across sides", pairItem(VT("06", "00"), ar(), ST("06", "00", "02"), ar())],
      ["V differs across sides", pairItem(VT("02", "02"), ar(), ST("02", "02", "02"), ar())],
      ["empty verdict record", pairItem(ar("0d", rec()), ar(), ST("02", "00", "02"), ar())],
      ["empty support record", pairItem(VT("02", "00"), ar(), ar("0d", rec()), ar())],
      ["a tuple row for verdicts", pairItem(ar("0d", ar("0f", ar("02", "00"))), ar(), ST("02", "00", "02"), ar())],
      ["a tuple row for support", pairItem(VT("02", "00"), ar(), ar("0d", ar("0f", ar("02", "00", "02"))), ar())],
      ["an extra verdict field", pairItem(ar("0d", rec(["extra", "00"], ["question", "02"], ["verdict", "00"])), ar(), ST("02", "00", "02"), ar())],
      ["an extra support field", pairItem(VT("02", "00"), ar(), ar("0d", rec(["question", "02"], ["verdict", "00"], ["witness", "02"], ["zz", "00"])), ar())],
      ["Q within one result", pairItem(VT("02", "00"), ar(), ST("06", "00", "02"), ar())],
      ["V within one result", pairItem(VT("02", "00"), ar(), ST("02", "02", "02"), ar())],
      ["a misnamed field", pairItem(ar("0d", rec(["question", "02"], ["verdicts", "00"])), ar(), ST("02", "00", "02"), ar())],
      ["Target in place of Text", pairItem(VT("0a", "00"), ar(ar(ar("02", tx("z")), "f5")), ST("0a", "00", "02"), ar(ar(ar("02", tx("z")), "f5", tx("J"))))],
    ];
    for (const [name, item] of bad) {
      const a = sideFor(item);
      const m = new SupportWork();
      check(go(sideFor(good), received(good), a, received(item), m), incompatible(sideFor(good), a));
      assert.equal(m.rows, 0, `${name}: no row compared`);
      // The same fault on the before side.
      check(go(a, received(item), sideFor(good), received(good), m), incompatible(a, sideFor(good)));
      assert.equal(m.rows, 0, `${name} before: no row compared`);
    }
    // Swapped roles on one side: the verdict label names the support relation.
    const swapped = sideFor(good, { verdict: "s", support: "v" });
    check(go(sideFor(good), received(good), swapped, received(good)), incompatible(sideFor(good), swapped));
  });
  test("nested record names and Target as Q work when equal; a nested name changes the schema", () => {
    const N = (name: string) => ar("0e", ar(ar(tx(name), "02")));
    const nested = (name: string) => pairItem(VT(N(name), "00"), ar(ar(ar(tx("z")), "f5")), ST(N(name), "00", "02"), ar(ar(ar(tx("z")), "f5", tx("J"))));
    const n1 = nested("a");
    const n2 = nested("b");
    const sets = ["80", "80", "80", ar(ar(ar(tx("z")), "f5", tx("J"))), "80", "80"];
    const empty = pairItem(VT(N("a"), "00"), ar(ar(ar(tx("z")), "f5")), ST(N("a"), "00", "02"), ar());
    check(go(sideFor(n1), received(n1), sideFor(empty), received(empty)), changesItem(sideFor(n1), sideFor(empty), N("a"), "00", "02", sets));
    check(go(sideFor(n1), received(n1), sideFor(n2), received(n2)), incompatible(sideFor(n1), sideFor(n2)));
    const tg = pairItem(VT("0a", "00"), ar(ar(ar("02", tx("z")), "f5"), ar(ar("06", bs(REF("01"))), "f5")), ST("0a", "00", "02"), ar());
    const tg2 = pairItem(VT("0a", "00"), ar(ar(ar("02", tx("z")), "f5")), ST("0a", "00", "02"), ar());
    check(go(sideFor(tg), received(tg), sideFor(tg2), received(tg2)),
      changesItem(sideFor(tg), sideFor(tg2), "0a", "00", "02", ["80", ar(ar(ar("06", bs(REF("01"))), "f5")), "80", "80", "80", "80"]));
  });
  test("Unicode labels are found by Text order in either record; canonically equivalent unit spellings differ", () => {
    // U+10000 encodes as F0 90 80 80, U+E000 as EE 80 80: UTF-8 puts U+E000 first, UTF-16 the reverse.
    const L1 = "\u{10000}";
    const L2 = "";
    const labels = [["﻿", "a"], [L1, L2], [L2, L1], ["é", "é"]] as const;
    for (const [v, s] of labels) {
      const item = candidatesItem([[v, VT("02", "00"), ar(ar(tx("z"), "f5"))], ["zz", VT("02", "00"), ar()]], [[s, ST("02", "00", "02"), ar()], ["aa", VT("02", "00"), ar()]]);
      const b = sideFor(item, { verdict: v, support: s });
      check(go(b, received(item), b, received(item)), changesItem(b, b, "02", "00", "02", E6));
      // The support label as an output and the verdict label as a candidate.
      const flipped = candidatesItem([[s, ST("02", "00", "02"), ar()]], [[v, VT("02", "00"), ar()]]);
      const f = sideFor(flipped, { verdict: v, support: s });
      check(go(f, received(flipped), f, received(flipped)), changesItem(f, f, "02", "00", "02", E6));
    }
    const nfc = sideFor(good, { unit: "café" });
    const nfd = sideFor(good, { unit: "café" });
    check(go(nfc, received(good), nfd, received(good)), incompatible(nfc, nfd));
    check(go(nfc, received(good), nfc, received(good)), changesItem(nfc, nfc, "02", "00", "02", E6));
    // Both units empty: incompatible even though equal.
    const e = sideFor(good, { unit: "" });
    check(go(e, received(good), e, received(good)), incompatible(e, e));
  });
});
