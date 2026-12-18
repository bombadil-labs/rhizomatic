// Slice 4.4 (docs/alg2/4-4-verify-support.md), evidence 1, 2 and 4: result bytes §13 outside the
// handoff, the symbolic identity conflict and §14's 1,216 decisions. Every report, digest, request
// log and answer is derived by hand first, in "by hand" tests that make no witness call; then the
// witness verifies each report against expectations built from the same hand intents.

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { describe, test } from "node:test";
import { compareSupport, supportBytes, type SupportReport } from "../src/support.ts";
import { VerifyWork } from "../src/verify.ts";
import { resolveSymbolically, VerifyWork as InternalWork } from "../src/internal/verify.ts";
import {
  CH3, expectation, hex, ITEM, JK, JK_ROWS, K, K_ROWS, outcome, P1, received, report, REPORT3, reportOf, SETS3, sha, side3, SITE2,
  sixSets, success, table, unhex, V3, verify, type Intent, type IntentObservation,
} from "./verify-fixture.ts";
import { measure } from "./support-fixture.ts";

const PERSON = (i: Intent): Intent => ({ ...i, unit: "person" });
const R13 = {
  original: REPORT3,
  kLeft: reportOf(JK, K, CH3(["80", "80", "80", `81${K_ROWS[0]!.hex}`, "80", "80"])),
  swapped: reportOf(side3(K.obs), side3(JK.obs), CH3(SETS3)),
  reversed: reportOf(K, JK, CH3(sixSets(V3, K_ROWS, V3, JK_ROWS))),
  person: reportOf(PERSON(JK), PERSON(K), CH3(SETS3)),
  answerAtK: reportOf(JK, side3({ level: "answer", digest: sha(ITEM.K) }), outcome.insufficient()),
};

describe("result bytes §13 by hand", () => {
  test("the four alternatives and the Answer at K's digest: octets and SHA-256", () => {
    assert.deepEqual(measure(R13.original), [305, "c5c09719ac87bf23ac415acd684714e87192529e4e4bf5f199313791bf053283"]);
    assert.deepEqual(measure(R13.kLeft), [305, "923ffe58bbad42ec2cc8f280e4bf532760c1049c273c6368da321179deba03b0"]);
    assert.deepEqual(measure(R13.swapped), [305, "1895002d95a3984bab5d622840283f93a8ce22750ddbcda18922034806045360"]);
    assert.deepEqual(measure(R13.reversed), [305, "b4ace1cb87cbcf74f8ce84e3fce2b3d2bd08116ad43a18fcaf50fcefd1661e72"]);
    assert.deepEqual(measure(R13.person), [307, "7a12217494e52c7aa46659a5594818af51e9191b71e5ffe1373a3159598bce5e"]);
    assert.deepEqual(measure(R13.answerAtK), [304, "6ed329f5a68e959a0d6e8e8f4a96887781f74bcbd35c0e2ef6acaa7a0c899f81"]);
    // The reverse calculation moves J to addedSupport, the third set.
    assert.deepEqual(sixSets(V3, K_ROWS, V3, JK_ROWS), ["80", "80", `81${JK_ROWS[0]!.hex}`, "80", "80", "80"]);
  });
});

describe("result bytes §13: whose choice of direction and unit?", () => {
  const both = () => table([ITEM.JK, ITEM.K]);
  const D = { JK: sha(ITEM.JK), K: sha(ITEM.K) };
  test("the original verifies; all four alternatives fail under the original expectation; only K-left asks for the results", () => {
    const run = (h: string) => {
      const t = both();
      const m = new VerifyWork();
      return [verify(report(h), JK, K, t, m), t.log, m.decodes, m.recomputations] as const;
    };
    assert.deepEqual(run(R13.original), ["verified", [D.JK, D.K], 2, 1]);
    assert.deepEqual(run(R13.kLeft), ["failed", [D.JK, D.K], 2, 1]);
    for (const h of [R13.swapped, R13.reversed, R13.person]) assert.deepEqual(run(h), ["failed", [], 0, 0], "a wrong side makes no request");
  });
  test("expect the reverse: the exchanged digests fail on the calculation; the reversal verifies", () => {
    const t = both();
    assert.equal(verify(report(R13.swapped), K, JK, t), "failed");
    assert.deepEqual(t.log, [D.K, D.JK]);
    assert.equal(verify(report(R13.reversed), K, JK, both()), "verified");
  });
  test("\"person\" chosen independently on both sides verifies the fourth; the unit names no person", () => {
    assert.equal(verify(report(R13.person), PERSON(JK), PERSON(K), both()), "verified");
    assert.equal(verify(report(R13.original), PERSON(JK), PERSON(K), both()), "failed");
  });
  test("omit K: unverified, even with V, the zero-witness item or a second JK; equal copies of K in either order suffice", () => {
    for (const h of [R13.original, R13.kLeft]) {
      for (const extra of [[], [ITEM.V], [ITEM.zero], [ITEM.JK]]) {
        const m = new VerifyWork();
        assert.equal(verify(report(h), JK, K, table([ITEM.JK, ...extra]), m), "unverified");
        assert.equal(m.decodes, 0);
      }
      // Fill K's request with the other items, by bucket: still not K.
      assert.equal(verify(report(h), JK, K, table([ITEM.JK], { [D.K]: [ITEM.V, ITEM.zero, ITEM.JK] })), "unverified");
    }
    assert.equal(verify(report(R13.original), JK, K, table([ITEM.JK, ITEM.K, ITEM.K])), "verified");
    // Both copies of K in JK's reply, JK in K's reply: matched by actual digest, either order.
    for (const order of [[ITEM.K, ITEM.JK, ITEM.K], [ITEM.JK, ITEM.K, ITEM.K]]) {
      const m = new VerifyWork();
      assert.equal(verify(report(R13.original), JK, K, table([], { [D.JK]: order })), "verified");
      assert.equal(verify(report(R13.original), JK, K, table([], { [D.K]: order }), m), "verified");
      assert.deepEqual([m.views, m.equalities, m.equalOctets, m.decodes], [3, 1, 131, 2], "both replies, one equal copy compared once");
    }
  });
  test("an Answer claimed at K's Candidates digest: failed with K even when the intent repeats it, unverified without K", () => {
    const after = side3({ level: "answer", digest: D.K });
    const m = new VerifyWork();
    assert.equal(verify(report(R13.answerAtK), JK, after, both(), m), "failed");
    assert.deepEqual([m.decodes, m.recomputations], [2, 0], "the level fails after decoding K");
    assert.equal(verify(report(R13.answerAtK), JK, after, table([ITEM.JK])), "unverified");
    assert.equal(verify(report(R13.answerAtK), JK, K, both()), "failed", "the intended Candidates differs at once");
  });
});

describe("result bytes §13: a status still names a success", () => {
  const refused = side3({ reason: "incomplete", site: SITE2 });
  const missing = side3("missing");
  const STATUS = reportOf(JK, refused, outcome.status());
  const MISSING = reportOf(JK, missing, outcome.status());
  test("by hand: 294 and 252 octets", () => {
    assert.deepEqual(measure(STATUS), [294, "5c2815584920d9e07ec1610656620ecc25c7b8d1c078ad50831ebf11812fe44d"]);
    assert.deepEqual(measure(MISSING), [252, "590269e1328b41e8fcf611d6f9a2d6b171db398ef0199f690a357d7da2529f48"]);
  });
  test("one JK suffices; without JK unverified; a changed first call ordinal fails before any request", () => {
    for (const [h, after] of [[STATUS, refused], [MISSING, missing]] as const) {
      const t = table([ITEM.JK]);
      const m = new VerifyWork();
      assert.equal(verify(report(h), JK, after, t, m), "verified");
      assert.deepEqual([t.log, m.decodes, m.recomputations], [[sha(ITEM.JK)], 1, 1]);
      assert.equal(verify(report(h), JK, after, table([ITEM.K, ITEM.V])), "unverified");
    }
    const t = table([ITEM.JK]);
    assert.equal(verify(report(STATUS), JK, side3({ reason: "incomplete", site: [["instructions", 1], ["instructions", 2]] }), t), "failed");
    assert.deepEqual(t.log, []);
    assert.equal(verify(report(MISSING), JK, refused, table([ITEM.JK])), "failed", "a missing evaluation is not a refusal");
    assert.equal(verify(report(STATUS), JK, missing, table([ITEM.JK])), "failed");
    for (const other of ["withheld", "interrupted"] as const) {
      const u = table([ITEM.JK]);
      assert.equal(verify(report(MISSING), JK, side3(other), u), "failed", `missing is not ${other}`);
      assert.deepEqual(u.log, []);
    }
  });
});

describe("result bytes §13: checking a digest", () => {
  const otherProfile = ITEM.K.replace(Buffer.from("preview.1").toString("hex"), Buffer.from("preview.2").toString("hex"));
  const cases = [
    ["the §2 refusal", ITEM.inspect],
    ["the §3 report", REPORT3],
    ["the first 130 octets of K", ITEM.K.slice(0, 260)],
    ["K under another profile", otherProfile],
  ] as const;
  const at = (bytes: string) => side3({ level: "candidates", digest: sha(bytes) });
  const reportAt = (bytes: string) => reportOf(JK, at(bytes), CH3(SETS3));
  test("a refusal, another domain, a truncated item or another profile cannot supply a success", () => {
    for (const [what, bytes] of cases) {
      const m = new VerifyWork();
      assert.equal(verify(report(reportAt(bytes)), JK, at(bytes), table([ITEM.JK, bytes]), m), "failed", what);
      assert.deepEqual([m.decodes, m.recomputations], [2, 0], what);
      const n = new VerifyWork();
      assert.equal(verify(report(reportAt(bytes)), JK, at(bytes), table([ITEM.JK]), n), "unverified", `${what} omitted`);
      assert.equal(n.decodes, 0);
      const o = new VerifyWork();
      assert.equal(verify(report(reportAt(bytes)), JK, at(bytes), table([bytes]), o), "unverified", `${what} without JK`);
      assert.equal(o.decodes, 0, "an absent success decides before a supplied match is read");
    }
  });
});

describe("the identity conflict, symbolically, through the same resolution", () => {
  const BOUND = new Map([[ITEM.JK, "JK"], [ITEM.V, "JK"], [ITEM.JK.slice(0, -2), "JK"], [ITEM.K, "K"]]);
  const go = (replies: Record<string, string[]>) => {
    const m = new InternalWork();
    const asked: string[] = [];
    const d = resolveSymbolically(["JK", "K"], BOUND, (l) => { asked.push(l); return (replies[l] ?? []).map(unhex); }, m);
    return [d, asked, m.views, m.equalities] as const;
  };
  test("V and JK, then JK and its truncation, in either order, with or without K: identity-conflict", () => {
    for (const pair of [[ITEM.V, ITEM.JK], [ITEM.JK, ITEM.V], [ITEM.JK, ITEM.JK.slice(0, -2)], [ITEM.JK.slice(0, -2), ITEM.JK]]) {
      assert.deepEqual(go({ JK: pair, K: [ITEM.K] }), ["identity-conflict", ["JK", "K"], 3, 1]);
      assert.deepEqual(go({ JK: pair }), ["identity-conflict", ["JK", "K"], 2, 1], "a conflict, then a miss");
      assert.deepEqual(go({ K: pair }), ["identity-conflict", ["JK", "K"], 2, 1], "a miss, then a conflict delivered in K's reply");
      assert.deepEqual(go({ JK: [pair[0]!], K: [pair[1]!] }), ["identity-conflict", ["JK", "K"], 2, 1], "one copy in each reply");
    }
  });
  test("equal lengths with a different final octet still conflict before a missing item", () => {
    // Replace K with L in the last witness. Both items are 137 octets.
    const jl = ITEM.JK.slice(0, -2) + "4c";
    const bound = new Map(BOUND).set(jl, "JK");
    for (const [first, last] of [[ITEM.JK, jl], [jl, ITEM.JK]] as const) {
      const m = new VerifyWork();
      const decision = resolveSymbolically(["JK", "K"], bound, (label) => [unhex(label === "JK" ? first : last)], m);
      assert.equal(decision, "identity-conflict");
      assert.deepEqual([m.lookups, m.equalities, m.equalOctets, m.decodes], [2, 1, 137, 0]);
    }
  });
  test("equal copies never conflict; unrelated items are ignored; a conflict needs a second unequal match", () => {
    assert.deepEqual(go({ JK: [ITEM.JK, ITEM.JK], K: [ITEM.K, ITEM.zero] }), ["decode", ["JK", "K"], 4, 1]);
    assert.deepEqual(go({ JK: [ITEM.JK, ITEM.JK] }), ["unverified", ["JK", "K"], 2, 1]);
    assert.deepEqual(go({ JK: [ITEM.zero, ITEM.V], K: [ITEM.K] }), ["decode", ["JK", "K"], 3, 0]);
    // Three matches: the representative, an equal copy and an unequal one.
    assert.deepEqual(go({ JK: [ITEM.JK, ITEM.JK, ITEM.V], K: [ITEM.K] }), ["identity-conflict", ["JK", "K"], 4, 2]);
  });
});

// ---------------------------------------------------------------------------------------------
// §14: which of the reports can be verified?

type Choice = { name: string; obs: (before: boolean) => IntentObservation; success: boolean; item?: (before: boolean) => string };
const CHOICES: Choice[] = [
  { name: "candidates", obs: (b) => success("candidates", b ? ITEM.JK : ITEM.K), success: true, item: (b) => (b ? ITEM.JK : ITEM.K) },
  { name: "answer", obs: () => success("answer", ITEM.V), success: true, item: () => ITEM.V },
  { name: "refusal", obs: () => ({ reason: "incomplete", site: SITE2 }), success: false },
  { name: "missing", obs: () => "missing", success: false },
  { name: "withheld", obs: () => "withheld", success: false },
  { name: "interrupted", obs: () => "interrupted", success: false },
];
type Choose = { intent: Intent; choice: Choice; pin: boolean; item: string | null };
const sides = (before: boolean): Choose[] => CHOICES.flatMap((c) => [true, false].map((pin) => ({
  intent: side3(c.obs(before), { actual: pin ? P1 : null }), choice: c, pin, item: c.item?.(before) ?? null,
})));
const OUTCOMES = ["status", "insufficient-observation", "incompatible-comparison", "changes"] as const;
const outcomeItem = (k: number) => [outcome.status(), outcome.insufficient(), outcome.incompatible(), CH3(SETS3)][k]!;
/** The rule of 12 §4 step 3 (§12's table). */
const decodes = (b: Choose, a: Choose, k: number) => {
  if (!b.choice.success || !a.choice.success) return k === 0;
  if (!b.pin || !a.pin) return k === 1;
  return k !== 0;
};
/** What 10 §4 gives on the intended records with every item available (the §§3–4 rules by hand). */
const trueOutcome = (b: Choose, a: Choose) => {
  if (!b.choice.success || !a.choice.success) return 0;
  if (!b.pin || !a.pin) return 1;
  // An Answer carries only v; s is unavailable.
  if (b.choice.name === "answer" || a.choice.name === "answer") return 1;
  return 3;
};
const SUBSETS = [[], ["JK"], ["K"], ["V"], ["JK", "K"], ["JK", "V"], ["K", "V"], ["JK", "K", "V"]] as const;
const ITEMS: Record<string, string> = { JK: ITEM.JK, K: ITEM.K, V: ITEM.V };
const reports14 = () => {
  const out: { b: Choose; a: Choose; k: number; item: string }[] = [];
  for (const b of sides(true)) for (const a of sides(false)) for (let k = 0; k < 4; k += 1) {
    if (decodes(b, a, k)) out.push({ b, a, k, item: reportOf(b.intent, a.intent, outcomeItem(k)) });
  }
  return out;
};
/** The hand decision: the requested digests in first-use order, then the answer. */
const handDecision = (b: Choose, a: Choose, k: number, available: readonly string[]) => {
  const requested = [...new Set([b.item, a.item].filter((i): i is string => i !== null))];
  const have = new Set(available.map((n) => ITEMS[n]!));
  const log = requested.map((i) => sha(i));
  if (requested.some((i) => !have.has(i))) return { answer: "unverified", log, views: requested.filter((i) => have.has(i)).length, decodes: 0, recomputations: 0 };
  return { answer: trueOutcome(b, a) === k ? "verified" : "failed", log, views: requested.length, decodes: requested.length, recomputations: 1 };
};

describe("result bytes §14 by hand", () => {
  test("152 reports, 34,540 octets; the eight rows of the table; 848 lookups, 424 views, 352 decodes and 828 recomputations", () => {
    const all = reports14();
    assert.equal(all.length, 152);
    const joined = unhex(all.map((r) => r.item).join(""));
    assert.equal(joined.length, 34_540);
    assert.equal(createHash("sha256").update(joined).digest("hex"), "5c963ab0a1b975b16103979cb4f277eb9a1005d3b03de58f917063c1a6b7c57e");
    const rows: number[][] = [];
    const totals = [0, 0, 0, 0];
    for (const s of SUBSETS) {
      const row = [0, 0, 0];
      for (const r of all) {
        const d = handDecision(r.b, r.a, r.k, s);
        row[["verified", "failed", "unverified"].indexOf(d.answer)]! += 1;
        totals[0]! += d.log.length;
        totals[1]! += d.views;
        totals[2]! += d.decodes;
        totals[3]! += d.recomputations;
      }
      rows.push(row);
    }
    assert.deepEqual(rows, [[64, 0, 88], [80, 0, 72], [80, 0, 72], [100, 2, 50], [100, 2, 50], [120, 4, 28], [120, 4, 28], [144, 8, 0]]);
    assert.deepEqual(totals, [848, 424, 352, 828]);
    // The example: V on both sides with pins and the claim that J left, 297 octets.
    const vv = all.find((r) => r.b.choice.name === "answer" && r.b.pin && r.a.choice.name === "answer" && r.a.pin && r.k === 3)!;
    assert.deepEqual(measure(vv.item), [297, "da694af5d3cfaf0dede6c068a11ef727ce86e89495f1360c6442dd1cb56f5acc"]);
  });
});

describe("result bytes §14: each of the 1,216 decisions and its lookup log", () => {
  test("every decision against the hand table; one received report checked successively with eight tables", () => {
    const m = new VerifyWork();
    let n = 0;
    for (const r of reports14()) {
      const rep = report(r.item);
      for (const s of SUBSETS) {
        const want = handDecision(r.b, r.a, r.k, s);
        const t = table(s.map((name) => ITEMS[name]!));
        const before = [m.lookups, m.views, m.decodes, m.recomputations];
        assert.equal(verify(rep, r.b.intent, r.a.intent, t, m), want.answer, `${r.b.choice.name}/${r.b.pin} ${r.a.choice.name}/${r.a.pin} ${OUTCOMES[r.k]} with ${s.join("+")}`);
        assert.deepEqual(t.log, want.log);
        assert.deepEqual([m.lookups - before[0]!, m.views - before[1]!, m.decodes - before[2]!, m.recomputations - before[3]!],
          [want.log.length, want.views, want.decodes, want.recomputations]);
        n += 1;
      }
    }
    assert.equal(n, 1_216);
    assert.deepEqual([m.checks, m.lookups, m.views, m.decodes, m.recomputations], [1_216, 848, 424, 352, 828]);
    // One view per available digest, each hashed once; every decoded item was also read by its fresh reader.
    assert.equal(m.hashes, 424);
    assert.equal(m.results.decodings, 352);
    assert.equal(m.support.comparisons, 828);
  });
  test("different expectations on one report: only the intended alignment verifies", () => {
    const rep = report(REPORT3);
    const t = () => table([ITEM.JK, ITEM.K, ITEM.V]);
    assert.equal(verify(rep, JK, K, t()), "verified");
    for (const [b, a] of [[K, JK], [JK, JK], [K, K], [side3(success("answer", ITEM.V)), K], [JK, side3("missing")], [JK, { ...K, actual: null }]] as const) {
      assert.equal(verify(rep, b, a, t()), "failed");
    }
  });
  test("the local reports: each of the 144 pairs computed from the results and verified like a received one", () => {
    const results: Record<string, ReturnType<typeof received>> = { JK: received(ITEM.JK), K: received(ITEM.K), V: received(ITEM.V), refusal: received(ITEM.inspect) };
    const resultOf = (c: Choose) => (c.choice.name === "candidates" ? (c.item === ITEM.JK ? results.JK! : results.K!)
      : c.choice.name === "answer" ? results.V! : c.choice.name === "refusal" ? results.refusal! : c.choice.name as "missing");
    let n = 0;
    for (const b of sides(true)) for (const a of sides(false)) {
      const e = [expectation(b.intent), expectation(a.intent)] as const;
      const local: SupportReport = compareSupport({ ...e[0], observation: resultOf(b) }, { ...e[1], observation: resultOf(a) });
      assert.equal(hex(supportBytes(local)), reportOf(b.intent, a.intent, outcomeItem(trueOutcome(b, a))));
      assert.equal(verify(local, b.intent, a.intent, table([ITEM.JK, ITEM.K, ITEM.V])), "verified");
      n += 1;
    }
    assert.equal(n, 144);
  });
});
