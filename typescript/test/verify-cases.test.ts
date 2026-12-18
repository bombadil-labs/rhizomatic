// Slice 4.4 (docs/alg2/4-4-verify-support.md), evidence 3: result bytes §9 with different programs,
// labels, records and levels; §10's typed witnesses; §8's large ordinals in a status; and every side
// field changed alone in the expectation. Every report and its exact compared octets are derived by
// hand from the published rows before the witness verifies.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { VerifyWork } from "../src/verify.ts";
import { answerItem, refusalItem } from "./result-fixture.ts";
import { measure } from "./support-fixture.ts";
import {
  A10, A9, B10, B9, bs, CH10, CH9, ITEM, ITEM10, ITEM9, JK, outcome, P1, P2, parts9, pinOf, report, reportOf, S9, sixSets, sorted, ST9,
  success, T10, T9, table, tripleRow, tx, unhex, V10, verdictRow, verify, X9, Y9, type Intent, type Part,
} from "./verify-fixture.ts";

const firstDifference = (a: string, b: string) => {
  const x = unhex(a);
  const y = unhex(b);
  if (x.length !== y.length) return -1;
  let i = 0;
  while (i < x.length && x[i] === y[i]) i += 1;
  return i;
};
/** The octets compared: none on unequal lengths, else up to and including the first difference. */
const compared = (a: string, b: string) => {
  const i = firstDifference(a, b);
  return i < 0 ? 0 : i === unhex(a).length ? i : i + 1;
};

// ---------------------------------------------------------------------------------------------
// §9

const { u, x, y, Jk, Kk, Lk, hold, review, ship } = parts9;
const PROJ_Y = answerItem([["backing", ST9, sorted(T9)]]);
const SETS = { XY: sixSets(A9, S9, B9, T9), YX: sixSets(B9, T9, A9, S9), XX: sixSets(A9, S9, A9, S9) };
const pY: Intent = { ...Y9, obs: success("answer", PROJ_Y) };
const nX: Intent = { ...X9, actual: null };
const rY: Intent = { ...Y9, obs: { reason: "incomplete", site: [["instructions", 1], ["instructions", 9007199254740993n]] } };
const REPORTS: [string, Intent, Intent, string, number, number][] = [
  ["X to Y", X9, Y9, reportOf(X9, Y9, CH9(SETS.XY)), 847, 2],
  ["Y to X", Y9, X9, reportOf(Y9, X9, CH9(SETS.YX)), 847, 2],
  ["X to X", X9, X9, reportOf(X9, X9, CH9(SETS.XX)), 597, 1],
  ["X to projected Y", X9, pY, reportOf(X9, pY, outcome.insufficient()), 324, 2],
  ["X to Y with empty unit after", X9, { ...Y9, unit: "" }, reportOf(X9, { ...Y9, unit: "" }, outcome.incompatible()), 316, 2],
  ["X to Y with null actual pin before", nX, Y9, reportOf(nX, Y9, outcome.insufficient()), 295, 2],
  ["same null pin, replace Y with the refusal", nX, rY, reportOf(nX, rY, outcome.status()), 289, 1],
];
const ALL9 = [ITEM9.X, ITEM9.Y, PROJ_Y];
const nudge = (p: Part): Part => {
  const h = p.key.slice(0, -2) + (parseInt(p.key.slice(-2), 16) + 1).toString(16).padStart(2, "0");
  return { key: h, hex: bs(h) };
};
const t = (s: string): Part => ({ key: s, hex: tx(s) });
/** Each of the six sets of X to Y with one row altered, strict order preserved. */
const ALTERED = [
  [verdictRow(x, t("shiq"))],
  [verdictRow(x, t("hole"))],
  [tripleRow(y, review, nudge(Lk))],
  [tripleRow(x, review, nudge(Kk))],
  [tripleRow(u, hold, Jk), tripleRow(x, ship, nudge(Lk))],
  [tripleRow(u, hold, Jk), tripleRow(x, hold, nudge(Jk))],
].map((rows, i) => SETS.XY.map((h, j) => (j === i ? sorted(rows) : h)));

describe("result bytes §9 by hand: the seven reports and six single-row alterations", () => {
  test("octets and SHA-256 as published; each alteration keeps its strict order and differs from X to Y", () => {
    const digests = [
      "8b5450b84a93c6398f8ae3c5be56e1bd26194534c968e95c5c518593bdef17b1", "ea763be54c2dfb850ce9ad13666352f1f281aaba8f7c4aa372b09923c99ff04b",
      "068e66ed0d7a7a3b1708ae6f39c45375654cceec984f3d72bab51a97dbdbaf25", "36879fa1c524260afd588736c6f03bd76e56c55866e68b188ac8dae6f1a8f84f",
      "db4c6f492ddf850fa2b4582d7a64eec71213eb8aad4a2600d65341e0e9ce7641", "14d067cfef96a96b0126e342c2b5e0e7d1722f1f0e3dd0f5aa3a9e6f3495f9c9",
      "212e9173c8a5cc444ef45b3fe66232bd3657652a43cd52f63fd1b08f518a4a7c",
    ];
    REPORTS.forEach(([, , , h, n], i) => assert.deepEqual(measure(h), [n, digests[i]]));
    const xy = REPORTS[0]![3];
    ALTERED.forEach((sets, i) => {
      const h = reportOf(X9, Y9, CH9(sets));
      assert.equal(unhex(h).length, 847, `alteration ${i} keeps the length`);
      assert.notEqual(h, xy);
    });
    // The last alteration changes only the final octet of the report: the last unmatched Key, 33 to 34.
    assert.equal(firstDifference(xy, reportOf(X9, Y9, CH9(ALTERED[5]!))), 846);
  });
});

describe("result bytes §9 verified: different programs, labels, records and levels", () => {
  test("each of the seven reports verifies against its intended sides; compared octets are the whole item", () => {
    for (const [what, b, a, h, n, requests] of REPORTS) {
      const tab = table([...ALL9, ITEM9.refusal]);
      const m = new VerifyWork();
      assert.equal(verify(report(h), b, a, tab, m), "verified", what);
      assert.deepEqual([tab.log.length, m.decodes, m.recomputations, m.comparedOctets], [requests, requests, 1, n], what);
    }
  });
  test("X to X claiming both unmatched sets empty fails on the bytes; one copy of X suffices for the true one", () => {
    const empty = reportOf(X9, X9, CH9(["80", "80", "80", "80", "80", "80"]));
    const m = new VerifyWork();
    assert.equal(verify(report(empty), X9, X9, table([ITEM9.X]), m), "failed");
    assert.deepEqual([m.views, m.decodes, m.recomputations, m.comparedOctets], [1, 1, 1, compared(empty, REPORTS[2]![3])]);
    assert.equal(m.comparedOctets, 0, "unequal lengths compare no octet");
    assert.equal(verify(report(REPORTS[2]![3]), X9, X9, table([ITEM9.X])), "verified");
  });
  test("a single row altered in each of the six sets fails; the compared octets stop at the first difference", () => {
    const xy = REPORTS[0]![3];
    ALTERED.forEach((sets, i) => {
      const h = reportOf(X9, Y9, CH9(sets));
      const m = new VerifyWork();
      assert.equal(verify(report(h), X9, Y9, table(ALL9), m), "failed", `set ${i}`);
      assert.equal(m.comparedOctets, compared(h, xy), `set ${i}`);
    });
    const m = new VerifyWork();
    verify(report(reportOf(X9, Y9, CH9(ALTERED[5]!))), X9, Y9, table(ALL9), m);
    assert.equal(m.comparedOctets, 847, "a last-octet difference compares every octet");
  });
  test("both relations of X in outputs with an empty candidate record, at its own digest: the new side verifies, the Answer side fails", () => {
    const x2Item = ITEM9.X.replace(/^85/, "86").slice(0, 2) + ITEM9.X.slice(2).replace(tx("answer"), tx("candidates")) + "82820e8080";
    const X2: Intent = { ...X9, obs: success("candidates", x2Item) };
    const h = reportOf(X2, X9, CH9(SETS.XX));
    assert.equal(verify(report(h), X2, X9, table([x2Item, ITEM9.X])), "verified");
    assert.equal(verify(report(h), X9, X9, table([x2Item, ITEM9.X])), "failed");
  });
});

// ---------------------------------------------------------------------------------------------
// §10 and §8

describe("result bytes §10: typed witnesses", () => {
  const SETS10 = sixSets(V10, [], V10, T10);
  const REPORT10 = reportOf(B10, A10, CH10(SETS10));
  test("by hand 341 octets; verified; a false first witness that still decodes fails", () => {
    assert.deepEqual(measure(REPORT10), [341, "4e6a1cbee6b8bee01342ed4ccf10ba30e6525abe1a575aec555d7cee0d3e7e23"]);
    assert.equal(verify(report(REPORT10), B10, A10, table([ITEM10.before, ITEM10.after])), "verified");
    // Replace the first witness ["aa"] by the empty set; [] precedes ["z"] in Set(Text) order.
    const third = SETS10[2]!;
    const altered = third.replace("838201038081626161", "838201038080");
    assert.notEqual(altered, third);
    const h = reportOf(B10, A10, CH10(SETS10.map((s, i) => (i === 2 ? altered : s))));
    const m = new VerifyWork();
    assert.equal(verify(report(h), B10, A10, table([ITEM10.before, ITEM10.after]), m), "failed");
    assert.deepEqual([m.decodes, m.recomputations], [2, 1]);
    assert.equal(verify(report(h), B10, A10, table([ITEM10.before])), "unverified");
  });
});

describe("result bytes §8: large ordinals in a status", () => {
  const big = (o: bigint): Intent => ({ ...JK, actual: null, obs: { reason: "incomplete", site: [["instructions", o]] } });
  for (const [o, near] of [[9007199254740993n, [9007199254740992n, 9007199254740994n]], [18446744073709551619n, [18446744073709551618n, 18446744073709551615n]]] as const) {
    test(`instructions[${o}]: exact verifies with JK; ${near.join(" and ")} fail before any request`, () => {
      assert.deepEqual(measure(refusalItem("incomplete", [["instructions", o]])), o === 9007199254740993n
        ? [73, "88be1deb1e0ca4bb977bfd190aa5350e8d6b42ad5a0e98b8082abd5a113397be"]
        : [75, "2df3f8875b41b76e22a066eca821d01881f6a5252646930759a95f8a9c161110"]);
      const h = reportOf(JK, big(o), outcome.status());
      assert.equal(verify(report(h), JK, big(o), table([ITEM.JK])), "verified");
      for (const w of near) {
        const tab = table([ITEM.JK]);
        assert.equal(verify(report(h), JK, big(w), tab), "failed");
        assert.deepEqual(tab.log, []);
      }
    });
  }
});

// ---------------------------------------------------------------------------------------------
// Each side field alone

describe("each side field of the expectation changed alone: failed with no request, at the first difference", () => {
  // Before: JK at Candidates with a composed unit; after: invalid-binding at a call prefix and a large ordinal, no actual pin.
  const SITE = [["instructions", 1], ["instructions", 9007199254740993n]] as const;
  const B: Intent = { ...JK, unit: "café" };
  const A: Intent = { expected: P2, verdict: "decisions", support: "backing", unit: "café", actual: null, obs: { reason: "invalid-binding", site: SITE } };
  const H = reportOf(B, A, outcome.status());
  const lastOctet = (h: string) => h.slice(0, -2) + ((parseInt(h.slice(-2), 16) ^ 1).toString(16).padStart(2, "0"));
  const cases: [string, Intent, Intent, number][] = [
    ["before expected pin, last octet", { ...B, expected: lastOctet(P1) }, A, 1],
    ["before verdict label", { ...B, verdict: "w" }, A, 2],
    ["before support label", { ...B, support: "t" }, A, 3],
    ["before unit, decomposed", { ...B, unit: "café" }, A, 4],
    ["before actual pin null", { ...B, actual: null }, A, 5],
    ["before actual pin other", { ...B, actual: pinOf("09") }, A, 5],
    ["before level", { ...B, obs: { level: "answer", digest: (B.obs as { digest: string }).digest } }, A, 6],
    ["before digest, last octet", { ...B, obs: { level: "candidates", digest: lastOctet((B.obs as { digest: string }).digest) } }, A, 6],
    ["before status", { ...B, obs: "missing" }, A, 6],
    ["after expected pin", B, { ...A, expected: P1 }, 7],
    ["after verdict label, empty", B, { ...A, verdict: "" }, 8],
    ["after support label equal to the verdict label", B, { ...A, support: "decisions" }, 9],
    ["after unit, empty", B, { ...A, unit: "" }, 10],
    ["after actual pin present", B, { ...A, actual: P2 }, 11],
    ["after reason", B, { ...A, obs: { reason: "incomplete", site: SITE } }, 12],
    ["after call prefix", B, { ...A, obs: { reason: "invalid-binding", site: [["instructions", 0], SITE[1]] } }, 12],
    ["after section", B, { ...A, obs: { reason: "invalid-binding", site: [SITE[0], ["parameters", SITE[1][1]]] } }, 12],
    ["after ordinal above 2^53", B, { ...A, obs: { reason: "invalid-binding", site: [SITE[0], ["instructions", 9007199254740992n]] } }, 12],
    ["after one step fewer", B, { ...A, obs: { reason: "invalid-binding", site: [SITE[0]] } }, 12],
    ["after a status", B, { ...A, obs: "withheld" }, 12],
    ["after a success", B, { ...A, obs: success("candidates", ITEM.K) }, 12],
    ["sides swapped", A, B, 1],
  ];
  test("the base verifies with JK alone", () => {
    const tab = table([ITEM.JK]);
    const m = new VerifyWork();
    assert.equal(verify(report(H), B, A, tab, m), "verified");
    assert.deepEqual([m.sideFields, m.siteSteps, tab.log.length], [12, 2, 1]);
  });
  for (const [what, b, a, fields] of cases) {
    test(what, () => {
      const tab = table([ITEM.JK, ITEM.K]);
      const m = new VerifyWork();
      assert.equal(verify(report(H), b, a, tab, m), "failed");
      assert.deepEqual([m.sideFields, tab.log, m.decodes], [fields, [], 0]);
    });
  }
});
