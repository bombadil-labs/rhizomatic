// Slice 4.3 (docs/alg2/4-3-support.md), evidence 2 and 3: result bytes §§3–4 and 9–12 through
// calculation and receipt. Every expected item, set, length and digest is assembled first by the
// hand encoders of ./support-fixture.ts and ./result-fixture.ts and checked against the published
// octets and digests in "by hand" tests that make no witness call. The witness then computes each
// report from portable results decoded from the hand result items, and each report is decoded
// again and inspected field by field.

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { describe, test } from "node:test";
import { projectResult, type PortableResult } from "../src/result.ts";
import { compareSupport, decodeSupport, supportBytes, SupportWork } from "../src/support.ts";
import { answerItem, candidatesItem, refusalItem } from "./result-fixture.ts";
import { rec } from "./hand.ts";
import {
  ar, bs, clean, int, measure, obs, outcome, pinOf, reportHex, sha, sixSets, tripleRow, tx, unhex, verdictRow, type HandSide, type Part,
} from "./support-fixture.ts";
import { check, received, sideInput, type Expect } from "./support-check.ts";

// ---------------------------------------------------------------------------------------------
// §3: same answer, one fewer witness

const P1 = pinOf("01");
const T3 = { v: ar("0d", rec(["question", "02"], ["verdict", "00"])), s: ar("0d", rec(["question", "02"], ["verdict", "00"], ["witness", "02"])) };
const z = { key: "z", hex: tx("z") };
const TRUE = { key: "1", hex: "f5" };
const FALSE = { key: "0", hex: "f4" };
const J = { key: "J", hex: tx("J") };
const K = { key: "K", hex: tx("K") };
const V3 = [verdictRow(z, TRUE)];
const S3 = [tripleRow(z, TRUE, J), tripleRow(z, TRUE, K)];
const T3rows = [tripleRow(z, TRUE, K)];
const ITEM3 = {
  answer: answerItem([["v", T3.v, ar(...V3.map((r) => r.hex))]]),
  before: candidatesItem([["v", T3.v, ar(...V3.map((r) => r.hex))]], [["s", T3.s, ar(...S3.map((r) => r.hex))]]),
  after: candidatesItem([["v", T3.v, ar(...V3.map((r) => r.hex))]], [["s", T3.s, ar(...T3rows.map((r) => r.hex))]]),
  zero: candidatesItem([["v", T3.v, ar(...V3.map((r) => r.hex))]], [["s", T3.s, ar()]]),
  none: candidatesItem([["v", T3.v, ar(...V3.map((r) => r.hex))]], []),
  inspect: refusalItem("incomplete", [["instructions", 0], ["instructions", 2]]),
};
const base = (o: string): HandSide => ({ expected: P1, verdict: "v", support: "s", unit: "label", actual: P1, observation: o });
const B3 = base(obs.candidates(sha(ITEM3.before)));
const A3 = base(obs.candidates(sha(ITEM3.after)));
const CH3 = (sets: string[]) => outcome.changes("02", "00", "02", sets);
const REPORT3 = reportHex(B3, A3, CH3(sixSets(V3, S3, V3, T3rows)));

describe("result bytes §§3–4 by hand", () => {
  test("the four result items, the 305-octet report and the 311-octet zero-witness report", () => {
    assert.deepEqual(measure(ITEM3.answer), [76, "09277c48de2a5648fdd1b9e4c653f81d1e7a890788ba4803e667bd25f82a726e"]);
    assert.deepEqual(measure(ITEM3.before), [137, "2941926369ba56098dc0cc54548b8fe9954a76ce8cdaff60eac2f2e425f9ed72"]);
    assert.deepEqual(measure(ITEM3.after), [131, "cedd29dd57369cc4eedb7bc5eaa1888d74b4553593806dd7bd1d448a33ca65b5"]);
    assert.deepEqual(measure(ITEM3.zero), [125, "24315f0f6fc1370565f4d4679e4be410268af15eceb35a325fee7b71743eef0f"]);
    assert.deepEqual(measure(ITEM3.inspect), [80, "dfb031f7214ba0266562085ef40ddff061ecc20948c6c980c749af5fa0780b47"]);
    // Only removedSupport, the fourth set, is nonempty: (z,true,J).
    assert.deepEqual(sixSets(V3, S3, V3, T3rows), ["80", "80", "80", ar(ar(tx("z"), "f5", tx("J"))), "80", "80"]);
    assert.equal(REPORT3, clean(`
      86727268697a6f6d617469632e737570706f72740269707265766965772e3186
      5820010101010101010101010101010101010101010101010101010101010101
      010161766173656c6162656c5820010101010101010101010101010101010101
      0101010101010101010101010101826a63616e64696461746573582029419263
      69ba56098dc0cc54548b8fe9954a76ce8cdaff60eac2f2e425f9ed7286582001
      0101010101010101010101010101010101010101010101010101010101010161
      766173656c6162656c5820010101010101010101010101010101010101010101
      0101010101010101010101826a63616e646964617465735820cedd29dd57369c
      c4eedb7bc5eaa1888d74b4553593806dd7bd1d448a33ca65b58a676368616e67
      65730200028080808183617af5614a8080`));
    assert.deepEqual(measure(REPORT3), [305, "c5c09719ac87bf23ac415acd684714e87192529e4e4bf5f199313791bf053283"]);
    const zero = reportHex(B3, base(obs.candidates(sha(ITEM3.zero))), CH3(sixSets(V3, S3, V3, [])));
    assert.equal(sixSets(V3, S3, V3, [])[3], clean("82 83 617a f5 614a 83 617a f5 614b"));
    assert.deepEqual(measure(zero), [311, "38f1bb29d538b992df914184786ecbbe23739c68aa1aaa6a92222b97c84f9ee9"]);
  });
});

describe("result bytes §3: the 305-octet report computed, received and inspected", () => {
  test("before to after: only removedSupport (z,true,J); decoded again with and without its digest", () => {
    const m = new SupportWork();
    const r = compareSupport(sideInput(B3, received(ITEM3.before)), sideInput(A3, received(ITEM3.after)), m);
    check(r, { item: REPORT3, before: B3, after: A3, outcome: "changes", types: ["02", "00", "02"], sets: sixSets(V3, S3, V3, T3rows) });
    const d = decodeSupport(supportBytes(r));
    assert.ok(d.ok);
    // Work: four labels found; rows 1 + 2 + 1 + 1; pair comparisons: before split 2, after split 1, merge 1;
    // witness comparisons in the one continuing pair: J against K (J removed), then K against K.
    assert.deepEqual([m.comparisons, m.rows, m.pairComparisons, m.witnessComparisons, m.outputRows], [1, 5, 4, 2, [0, 0, 0, 1, 0, 0]]);
    assert.equal(m.outputOctets, 305);
    assert.equal(m.value.work.hashed, 305);
  });
});

describe("result bytes §4: direction, disclosure and status", () => {
  const before = () => received(ITEM3.before);
  const after = () => received(ITEM3.after);
  const go = (b: HandSide, bo: PortableResult | "missing" | "withheld" | "interrupted", a: HandSide, ao: PortableResult | "missing" | "withheld" | "interrupted") =>
    compareSupport(sideInput(b, bo), sideInput(a, ao));
  test("swap both sides: addedSupport (z,true,J) alone", () => {
    const item = reportHex(A3, B3, CH3(sixSets(V3, T3rows, V3, S3)));
    assert.equal(sixSets(V3, T3rows, V3, S3)[2], ar(ar(tx("z"), "f5", tx("J"))));
    check(go(A3, after(), B3, before()), { item, before: A3, after: B3, outcome: "changes", types: ["02", "00", "02"], sets: sixSets(V3, T3rows, V3, S3) });
  });
  test("the after observation on both sides: changes with all six empty, not skipped", () => {
    const item = reportHex(A3, A3, CH3(["80", "80", "80", "80", "80", "80"]));
    const m = new SupportWork();
    check(compareSupport(sideInput(A3, after()), sideInput(A3, after()), m), { item, before: A3, after: A3, outcome: "changes", types: ["02", "00", "02"], sets: ["80", "80", "80", "80", "80", "80"] });
    assert.deepEqual([m.pairComparisons, m.witnessComparisons], [3, 1], "split 1 + 1, merge 1; K against K");
  });
  test("the after Answer alone, or no actual pin: insufficient-observation", () => {
    const ans = base(obs.answer(sha(ITEM3.answer)));
    check(go(B3, before(), ans, projectResult(after())), { item: reportHex(B3, ans, outcome.insufficient()), before: B3, after: ans, outcome: "insufficient-observation" });
    const nopin = { ...A3, actual: null };
    check(go(B3, before(), nopin, after()), { item: reportHex(B3, nopin, outcome.insufficient()), before: B3, after: nopin, outcome: "insufficient-observation" });
  });
  test("a unit of \"person\" on one side, or the expected pin alone changed on one side: incompatible-comparison", () => {
    const person = { ...A3, unit: "person" };
    check(go(B3, before(), person, after()), { item: reportHex(B3, person, outcome.incompatible()), before: B3, after: person, outcome: "incompatible-comparison" });
    const pinned = { ...B3, expected: pinOf("09") };
    check(go(pinned, before(), A3, after()), { item: reportHex(pinned, A3, outcome.incompatible()), before: pinned, after: A3, outcome: "incompatible-comparison" });
  });
  test("missing (framing or admission), interrupted, missing then withheld: status with the side tags", () => {
    for (const status of ["missing", "interrupted"] as const) {
      const a = base(obs[status]());
      check(go(B3, before(), a, status), { item: reportHex(B3, a, outcome.status()), before: B3, after: a, outcome: "status" });
    }
    const b = base(obs.missing());
    const a = base(obs.withheld());
    check(go(b, "missing", a, "withheld"), { item: reportHex(b, a, outcome.status()), before: b, after: a, outcome: "status" });
  });
  test("after refuses as in §2 with the Inspect run's own pin: status with the nested site and the before digest", () => {
    const a: HandSide = { ...base(obs.refusal("incomplete", [["instructions", 0], ["instructions", 2]])), actual: pinOf("0c") };
    check(go(B3, before(), a, received(ITEM3.inspect)), { item: reportHex(B3, a, outcome.status()), before: B3, after: a, outcome: "status" });
  });
  test("after interrupted and before with no actual pin: status, decided before the missing pin", () => {
    const b = { ...B3, actual: null };
    const a = base(obs.interrupted());
    check(go(b, before(), a, "interrupted"), { item: reportHex(b, a, outcome.status()), before: b, after: a, outcome: "status" });
  });
  test("zero witnesses after: 311 octets, both J and K removed; no designation after: insufficient", () => {
    const a = base(obs.candidates(sha(ITEM3.zero)));
    const sets = sixSets(V3, S3, V3, []);
    check(go(B3, before(), a, received(ITEM3.zero)), { item: reportHex(B3, a, CH3(sets)), before: B3, after: a, outcome: "changes", types: ["02", "00", "02"], sets });
    const n = base(obs.candidates(sha(ITEM3.none)));
    check(go(B3, before(), n, received(ITEM3.none)), { item: reportHex(B3, n, outcome.insufficient()), before: B3, after: n, outcome: "insufficient-observation" });
  });
});

// ---------------------------------------------------------------------------------------------
// §9: where did the witness go?

const ref = (o: string): Part => ({ key: o.repeat(32), hex: bs(o.repeat(32)) });
const text = (s: string): Part => ({ key: s, hex: tx(s) });
const [u, x, y] = [ref("00"), ref("11"), ref("22")];
const [Jk, Kk, Lk] = [ref("33"), ref("44"), ref("55")];
const [hold, review, ship] = [text("hold"), text("review"), text("ship")];
const VT9 = ar("0d", rec(["question", "06"], ["verdict", "02"]));
const ST9 = ar("0d", rec(["question", "06"], ["verdict", "02"], ["witness", "07"]));
const A9 = [verdictRow(x, review), verdictRow(x, hold), verdictRow(y, review)];
const B9 = [verdictRow(x, review), verdictRow(x, ship), verdictRow(y, review)];
const S9 = [tripleRow(x, review, Kk), tripleRow(x, hold, Jk), tripleRow(x, ship, Lk), tripleRow(u, hold, Jk)];
const T9 = [tripleRow(x, ship, Jk), tripleRow(x, hold, Jk), tripleRow(y, review, Lk), tripleRow(u, hold, Jk)];
const sorted = (rows: readonly { key: string; hex: string }[]) => ar(...rows.slice().sort((a, b) => (a.key < b.key ? -1 : 1)).map((r) => r.hex));
const ITEM9 = {
  X: answerItem([["v", VT9, sorted(A9)], ["s", ST9, sorted(S9)]]),
  Y: candidatesItem([["backing", ST9, sorted(T9)]], [["decisions", VT9, sorted(B9)]]),
  projY: answerItem([["backing", ST9, sorted(T9)]]),
  X2: candidatesItem([["v", VT9, sorted(A9)], ["s", ST9, sorted(S9)]], []),
  refusal: refusalItem("incomplete", [["instructions", 1], ["instructions", 9007199254740993n]]),
};
const P2 = pinOf("02");
const X9: HandSide = { expected: P1, verdict: "v", support: "s", unit: "signer Key", actual: P1, observation: obs.answer(sha(ITEM9.X)) };
const Y9: HandSide = { expected: P2, verdict: "decisions", support: "backing", unit: "signer Key", actual: P2, observation: obs.candidates(sha(ITEM9.Y)) };
const CH9 = (sets: string[]) => outcome.changes("06", "02", "07", sets);
const SETS9 = { XY: sixSets(A9, S9, B9, T9), YX: sixSets(B9, T9, A9, S9), XX: sixSets(A9, S9, A9, S9) };
const REPORT9 = {
  XY: reportHex(X9, Y9, CH9(SETS9.XY)),
  YX: reportHex(Y9, X9, CH9(SETS9.YX)),
  XX: reportHex(X9, X9, CH9(SETS9.XX)),
  XprojY: reportHex(X9, { ...Y9, observation: obs.answer(sha(ITEM9.projY)) }, outcome.insufficient()),
  XYempty: reportHex(X9, { ...Y9, unit: "" }, outcome.incompatible()),
  XnullY: reportHex({ ...X9, actual: null }, Y9, outcome.insufficient()),
  XnullR: reportHex({ ...X9, actual: null }, { ...Y9, observation: obs.refusal("incomplete", [["instructions", 1], ["instructions", 9007199254740993n]]) }, outcome.status()),
};

describe("result bytes §9 by hand", () => {
  test("X, Y and the seven reports: octets and digests; the six sets of the continuing verdicts", () => {
    assert.deepEqual(measure(ITEM9.X), [534, "ec74c7d46f418fb12bc43b9b75e17da3c706857545dd752c9700e03cf9c77d0e"]);
    assert.deepEqual(measure(ITEM9.Y), [557, "b2ea7a932473509141fdd71c2d7061cfc0ae7009cbfb81bfe6343ead73c349fe"]);
    assert.deepEqual(SETS9.XY, [
      ar(ar(x.hex, ship.hex)), ar(ar(x.hex, hold.hex)), ar(ar(y.hex, review.hex, Lk.hex)), ar(ar(x.hex, review.hex, Kk.hex)),
      ar(ar(u.hex, hold.hex, Jk.hex), ar(x.hex, ship.hex, Lk.hex)), ar(ar(u.hex, hold.hex, Jk.hex), ar(x.hex, hold.hex, Jk.hex)),
    ], "observations §2's table");
    assert.deepEqual(SETS9.YX, [SETS9.XY[1], SETS9.XY[0], SETS9.XY[3], SETS9.XY[2], SETS9.XY[5], SETS9.XY[4]], "reverse swaps additions, removals and unmatched");
    assert.deepEqual(SETS9.XX, ["80", "80", "80", "80", SETS9.XY[4], SETS9.XY[4]]);
    assert.deepEqual(measure(REPORT9.XY), [847, "8b5450b84a93c6398f8ae3c5be56e1bd26194534c968e95c5c518593bdef17b1"]);
    assert.deepEqual(measure(REPORT9.YX), [847, "ea763be54c2dfb850ce9ad13666352f1f281aaba8f7c4aa372b09923c99ff04b"]);
    assert.deepEqual(measure(REPORT9.XX), [597, "068e66ed0d7a7a3b1708ae6f39c45375654cceec984f3d72bab51a97dbdbaf25"]);
    assert.deepEqual(measure(REPORT9.XprojY), [324, "36879fa1c524260afd588736c6f03bd76e56c55866e68b188ac8dae6f1a8f84f"]);
    assert.deepEqual(measure(REPORT9.XYempty), [316, "db4c6f492ddf850fa2b4582d7a64eec71213eb8aad4a2600d65341e0e9ce7641"]);
    assert.deepEqual(measure(REPORT9.XnullY), [295, "14d067cfef96a96b0126e342c2b5e0e7d1722f1f0e3dd0f5aa3a9e6f3495f9c9"]);
    assert.deepEqual(measure(REPORT9.XnullR), [289, "212e9173c8a5cc444ef45b3fe66232bd3657652a43cd52f63fd1b08f518a4a7c"]);
  });
});

describe("result bytes §9 computed: where did the witness go?", () => {
  const X = () => received(ITEM9.X);
  const Y = () => received(ITEM9.Y);
  const go = (b: HandSide, bo: PortableResult, a: HandSide, ao: PortableResult) => compareSupport(sideInput(b, bo), sideInput(a, ao));
  const changes = (item: string, b: HandSide, a: HandSide, sets: string[]): Expect => ({ item, before: b, after: a, outcome: "changes", types: ["06", "02", "07"], sets });
  test("X to Y, Y to X and X to X", () => {
    check(go(X9, X(), Y9, Y()), changes(REPORT9.XY, X9, Y9, SETS9.XY));
    check(go(Y9, Y(), X9, X()), changes(REPORT9.YX, Y9, X9, SETS9.YX));
    // Equal digests never skip the comparison: both unmatched rows repeat in both unmatched sets.
    const m = new SupportWork();
    check(compareSupport(sideInput(X9, X()), sideInput(X9, X()), m), changes(REPORT9.XX, X9, X9, SETS9.XX));
    assert.deepEqual(m.outputRows, [0, 0, 0, 0, 2, 2]);
  });
  test("projected Y, an empty unit after, a null actual pin before and the refusal: the four other outcomes", () => {
    const pY = { ...Y9, observation: obs.answer(sha(ITEM9.projY)) };
    check(go(X9, X(), pY, projectResult(Y())), { item: REPORT9.XprojY, before: X9, after: pY, outcome: "insufficient-observation" });
    const eY = { ...Y9, unit: "" };
    check(go(X9, X(), eY, Y()), { item: REPORT9.XYempty, before: X9, after: eY, outcome: "incompatible-comparison" });
    // The empty unit combined with the projection: the missing relation wins.
    check(go(X9, X(), { ...pY, unit: "" }, projectResult(Y())),
      { item: reportHex(X9, { ...pY, unit: "" }, outcome.insufficient()), before: X9, after: { ...pY, unit: "" }, outcome: "insufficient-observation" });
    const nX = { ...X9, actual: null };
    check(go(nX, X(), Y9, Y()), { item: REPORT9.XnullY, before: nX, after: Y9, outcome: "insufficient-observation" });
    const rY = { ...Y9, observation: obs.refusal("incomplete", [["instructions", 1], ["instructions", 9007199254740993n]]) };
    check(go(nX, X(), rY, received(ITEM9.refusal)), { item: REPORT9.XnullR, before: nX, after: rY, outcome: "status" });
  });
  test("both relations of X in outputs with an empty candidate record, against X: the same six sets, the new side names Candidates", () => {
    const X2: HandSide = { ...X9, observation: obs.candidates(sha(ITEM9.X2)) };
    check(go(X2, received(ITEM9.X2), X9, X()), changes(reportHex(X2, X9, CH9(SETS9.XX)), X2, X9, SETS9.XX));
  });
  test("v twice is incompatible; an empty label is unavailable; each again with a pin mismatch", () => {
    for (const mismatch of [false, true]) {
      const pin = mismatch ? { expected: pinOf("0f") } : {};
      const twice = { ...X9, support: "v", ...pin };
      check(go(twice, X(), X9, X()), { item: reportHex(twice, X9, outcome.incompatible()), before: twice, after: X9, outcome: "incompatible-comparison" });
      const empty = { ...X9, verdict: "", ...pin };
      check(go(empty, X(), X9, X()), { item: reportHex(empty, X9, outcome.insufficient()), before: empty, after: X9, outcome: "insufficient-observation" });
    }
  });
});

// ---------------------------------------------------------------------------------------------
// §10: witness order inside a continuing verdict

const P3 = pinOf("03");
const third = { key: "a", hex: ar(int(1), int(3)) };
const half = { key: "b", hex: ar(int(1), int(2)) };
const none = { key: "0", hex: ar() };
const someOk = { key: "1ok", hex: ar(tx("ok")) };
const wAA = { key: "aa", hex: ar(tx("aa")) };
const wZ = { key: "z", hex: ar(tx("z")) };
const VT10 = ar("0d", rec(["question", "01"], ["verdict", ar("0b", "02")]));
const ST10 = ar("0d", rec(["question", "01"], ["verdict", ar("0b", "02")], ["witness", ar("0d", "02")]));
const V10 = [verdictRow(third, none), verdictRow(half, someOk)];
const T10 = [tripleRow(third, none, wAA), tripleRow(third, none, wZ), tripleRow(half, someOk, wAA), tripleRow(half, someOk, wZ)];
const ITEM10 = {
  before: candidatesItem([["v", VT10, sorted(V10)]], [["s", ST10, ar()]]),
  after: candidatesItem([["v", VT10, sorted(V10)]], [["s", ST10, sorted(T10)]]),
};
const B10: HandSide = { expected: P3, verdict: "v", support: "s", unit: "tags", actual: P3, observation: obs.candidates(sha(ITEM10.before)) };
const A10: HandSide = { ...B10, observation: obs.candidates(sha(ITEM10.after)) };
const SETS10 = sixSets(V10, [], V10, T10);
const REPORT10 = reportHex(B10, A10, outcome.changes("01", ar("0b", "02"), ar("0d", "02"), SETS10));

describe("result bytes §10", () => {
  test("by hand: the typed order of the third set, 140, 180 and 341 octets", () => {
    assert.equal(SETS10[2], clean(ar(
      ar(ar("01", "03"), "80", ar(tx("aa"))), ar(ar("01", "03"), "80", ar(tx("z"))),
      ar(ar("01", "02"), ar(tx("ok")), ar(tx("aa"))), ar(ar("01", "02"), ar(tx("ok")), ar(tx("z"))),
    )));
    assert.ok(REPORT10.includes(clean(`8a${tx("changes")} 01 820b02 820d02`)));
    assert.deepEqual(measure(ITEM10.before), [140, "0b19945e382ffd1f8a406120089804df0ba5751390b0eb343f9e541d24a1fb24"]);
    assert.deepEqual(measure(ITEM10.after), [180, "f88430b23fd45af306665a317db40e88ae0d994d3a80723db99f34ca1e0a5884"]);
    assert.deepEqual(measure(REPORT10), [341, "4e6a1cbee6b8bee01342ed4ccf10ba30e6525abe1a575aec555d7cee0d3e7e23"]);
  });
  test("a continuing pair whose witnesses' encoded order is the reverse of their typed order: only {\"aa\"} removed", () => {
    // Before (1/3,None) with {"aa"} and {"z"}; after the same verdict with {"z"} alone. Typed: "aa" < "z".
    // Encoded, ["z"] (81 61 7a) precedes ["aa"] (81 62 6161): a merge in that order would add {"z"} and remove both.
    const b = candidatesItem([["v", VT10, sorted([V10[0]!])]], [["s", ST10, sorted([T10[0]!, T10[1]!])]]);
    const a = candidatesItem([["v", VT10, sorted([V10[0]!])]], [["s", ST10, sorted([T10[1]!])]]);
    const bs_ = { ...B10, observation: obs.candidates(sha(b)) };
    const as_ = { ...B10, observation: obs.candidates(sha(a)) };
    const sets = sixSets([V10[0]!], [T10[0]!, T10[1]!], [V10[0]!], [T10[1]!]);
    assert.deepEqual(sets, ["80", "80", "80", ar(T10[0]!.hex), "80", "80"]);
    check(compareSupport(sideInput(bs_, received(b)), sideInput(as_, received(a))),
      { item: reportHex(bs_, as_, outcome.changes("01", ar("0b", "02"), ar("0d", "02"), sets)), before: bs_, after: as_, outcome: "changes", types: ["01", ar("0b", "02"), ar("0d", "02")], sets });
  });
  test("computed: only addedSupport, numeric then Text order inside each row", () => {
    check(compareSupport(sideInput(B10, received(ITEM10.before)), sideInput(A10, received(ITEM10.after))),
      { item: REPORT10, before: B10, after: A10, outcome: "changes", types: ["01", ar("0b", "02"), ar("0d", "02")], sets: SETS10 });
  });
});

// ---------------------------------------------------------------------------------------------
// §11: two verdicts for one question, all 4,096 directions

const ROWS11 = [
  verdictRow(text("x"), FALSE), verdictRow(text("x"), TRUE),
  tripleRow(text("x"), FALSE, J), tripleRow(text("x"), FALSE, K), tripleRow(text("x"), TRUE, J), tripleRow(text("x"), TRUE, K),
];
const masks11 = Array.from({ length: 64 }, (_, mask) => {
  const v = ROWS11.slice(0, 2).filter((_, i) => (mask >> i) & 1);
  const s = ROWS11.slice(2).filter((_, i) => (mask >> (i + 2)) & 1);
  const item = candidatesItem([["v", T3.v, ar(...v.map((r) => r.hex))]], [["s", T3.s, ar(...s.map((r) => r.hex))]]);
  return { v, s, item, side: base(obs.candidates(sha(item))) };
});
const reports11 = () => {
  const out: string[] = [];
  const totals = [0, 0, 0, 0, 0, 0];
  let empty = 0;
  for (const b of masks11) {
    for (const a of masks11) {
      const sets = sixSets(b.v, b.s, a.v, a.s);
      sets.forEach((h, i) => { totals[i]! += unhex(h)[0]! & 0x1f; });
      if (sets.every((h) => h === "80")) empty += 1;
      out.push(reportHex(b.side, a.side, CH3(sets)));
    }
  }
  return { out, totals, empty };
};

describe("result bytes §11", () => {
  test("by hand: 1,302,528 octets, the published SHA-256, the totals and 25 empty reports", () => {
    const { out, totals, empty } = reports11();
    const all = unhex(out.join(""));
    assert.equal(all.length, 1_302_528);
    assert.equal(createHash("sha256").update(all).digest("hex"), "2fa69244487acec07700edde759ce009f9f0310262f4a852ee029af55910581f");
    assert.deepEqual(totals, [2048, 2048, 1024, 1024, 4096, 4096]);
    assert.equal(empty, 25);
  });
  test("computed: every report of the 4,096 directions equals its hand item; the outputs total as published", () => {
    const { out } = reports11();
    const results = masks11.map((mk) => received(mk.item));
    const m = new SupportWork();
    const hash = createHash("sha256");
    let k = 0;
    for (let i = 0; i < 64; i += 1) {
      for (let j = 0; j < 64; j += 1) {
        const r = compareSupport(sideInput(masks11[i]!.side, results[i]!), sideInput(masks11[j]!.side, results[j]!), m);
        const bytes = supportBytes(r);
        assert.equal(Buffer.from(bytes).toString("hex"), out[k], `masks ${i} to ${j}`);
        hash.update(bytes);
        k += 1;
      }
    }
    assert.equal(hash.digest("hex"), "2fa69244487acec07700edde759ce009f9f0310262f4a852ee029af55910581f");
    assert.deepEqual(m.outputRows, [2048, 2048, 1024, 1024, 4096, 4096]);
    assert.equal(m.outputOctets, 1_302_528);
    // Linear bound per report (n rows): pairs ≤ 2(|A| + |B|) + |S| + |T|, witnesses ≤ |S| + |T|.
    // Summed over all 4,096: rows per mask average 3, so n totals 4,096 × 6 = 24,576.
    assert.equal(m.rows, 24_576);
    assert.ok(m.pairComparisons + m.witnessComparisons <= 2 * m.rows, `${m.pairComparisons} + ${m.witnessComparisons}`);
  });
});

// ---------------------------------------------------------------------------------------------
// §12: what can the recipient reject before recomputing?

describe("result bytes §12: 576 reports, 152 decode", () => {
  type Choice = { name: string; obs: (beforeSide: boolean) => string; success: boolean };
  const CHOICES: Choice[] = [
    { name: "candidates", obs: (b) => obs.candidates(sha(b ? ITEM3.before : ITEM3.after)), success: true },
    { name: "answer", obs: () => obs.answer(sha(ITEM3.answer)), success: true },
    { name: "refusal", obs: () => obs.refusal("incomplete", [["instructions", 0], ["instructions", 2]]), success: false },
    { name: "missing", obs: () => obs.missing(), success: false },
    { name: "withheld", obs: () => obs.withheld(), success: false },
    { name: "interrupted", obs: () => obs.interrupted(), success: false },
  ];
  const sides = (isBefore: boolean) => CHOICES.flatMap((c) => [true, false].map((pin) => ({
    side: { ...base(c.obs(isBefore)), actual: pin ? P1 : null } as HandSide, success: c.success, pin,
  })));
  const OUTCOMES = [outcome.status(), outcome.insufficient(), outcome.incompatible(), CH3(sixSets(V3, S3, V3, T3rows))];
  const expectDecodes = (b: { success: boolean; pin: boolean }, a: { success: boolean; pin: boolean }, k: number) => {
    if (!b.success || !a.success) return k === 0;
    if (!b.pin || !a.pin) return k === 1;
    return k !== 0;
  };
  test("by hand: 144 pairs, 576 reports, 152 decodable by the rule", () => {
    let pairs = 0;
    let ok = 0;
    for (const b of sides(true)) for (const a of sides(false)) {
      pairs += 1;
      for (let k = 0; k < 4; k += 1) if (expectDecodes(b, a, k)) ok += 1;
    }
    assert.deepEqual([pairs, pairs * 4, ok], [144, 576, 152]);
  });
  test("each decodes exactly as the rule says; a decoded success keeps its own outcome and sides", () => {
    let ok = 0;
    for (const b of sides(true)) for (const a of sides(false)) {
      OUTCOMES.forEach((o, k) => {
        const h = reportHex(b.side, a.side, o);
        const d = decodeSupport(unhex(h));
        const want = expectDecodes(b, a, k);
        if (want) {
          assert.ok(d.ok, `decodes: ${JSON.stringify([b.side.observation.slice(0, 20), b.pin, a.side.observation.slice(0, 20), a.pin, k])}`);
          ok += 1;
          check(d.report, {
            item: h, before: b.side, after: a.side,
            outcome: (["status", "insufficient-observation", "incompatible-comparison", "changes"] as const)[k]!,
            ...(k === 3 ? { types: ["02", "00", "02"] as const, sets: sixSets(V3, S3, V3, T3rows) } : {}),
          });
        } else {
          assert.deepEqual(d, { ok: false, reason: "invalid-comparison" });
        }
      });
    }
    assert.equal(ok, 152);
  });
  test("two Answer sides with pins and a claim that J was removed decode; computing on those inputs is insufficient", () => {
    const ans = base(obs.answer(sha(ITEM3.answer)));
    const h = reportHex(ans, ans, CH3(sixSets(V3, S3, V3, T3rows)));
    assert.ok(decodeSupport(unhex(h)).ok);
    const a = received(ITEM3.answer);
    check(compareSupport(sideInput(ans, a), sideInput(ans, a)), { item: reportHex(ans, ans, outcome.insufficient()), before: ans, after: ans, outcome: "insufficient-observation" });
  });
});
