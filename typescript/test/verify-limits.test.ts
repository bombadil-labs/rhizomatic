// Slice 4.4 (docs/alg2/4-4-verify-support.md), evidence 4, 5 and 6: the remaining retrieval cases,
// host inputs, the new limits and result bytes §15. Each lowered limit is fitted and crossed with a
// small input. Every expected item, digest and count is derived by hand before the witness runs.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { ExecutionLimit } from "../src/restricted.ts";
import { compareSupport, SupportReport } from "../src/support.ts";
import { verifySupport, VerifyWork, type ExpectedSide } from "../src/verify.ts";
import { loweredVerify, verifySupportWith } from "../src/internal/verify.ts";
import { answerItem, candidatesItem } from "./result-fixture.ts";
import { rec } from "./hand.ts";
import { measure } from "./support-fixture.ts";
import {
  ar, CH3, expectation, hex, int, ITEM, JK, K, outcome, P1, received, report, REPORT3, reportOf, SETS3, sha, side3, sixSets, success, table,
  tripleRow, tx, unhex, verdictRow, verify, type Intent, type Part,
} from "./verify-fixture.ts";

const lowered = (o: { texts?: number; views?: number; view?: number; supplied?: number; support?: { octets: number; steps: number } }) =>
  loweredVerify({ texts: 16_777_216, views: 64, view: 16_777_216, supplied: 33_554_432, ...o });
const withLimits = (limits: ReturnType<typeof lowered>, r: SupportReport, b: Intent, a: Intent, lookup: (d: Uint8Array) => unknown, m = new VerifyWork()) =>
  verifySupportWith(r, expectation(b), expectation(a), lookup, m, limits);

// A 65-field Answer: labels f00…f64 in Text order, each an empty Set({ok Bool}).
const OK_T = ar("0d", rec(["ok", "00"]));
const WIDE = answerItem(Array.from({ length: 65 }, (_, i) => [`f${String(i).padStart(2, "0")}`, OK_T, "80"] as const));
const OTHER_PROFILE = ITEM.K.replace(Buffer.from("preview.1").toString("hex"), Buffer.from("preview.2").toString("hex"));

// ---------------------------------------------------------------------------------------------
// Evidence 4: retrieval

describe("retrieval: unusable matches, absence and the order of uses", () => {
  test("a refusal, another profile or a 65-field item at one digest while the other is absent: unverified, no decode, no ExecutionLimit", () => {
    for (const [what, bytes] of [["refusal", ITEM.inspect], ["profile", OTHER_PROFILE], ["65 fields", WIDE]] as const) {
      const named = side3(success("candidates", bytes));
      for (const [b, a] of [[named, K], [JK, named]] as const) {
        const r = report(reportOf(b, a, outcome.incompatible()));
        const m = new VerifyWork();
        assert.equal(verify(r, b, a, table([bytes]), m), "unverified", what);
        assert.deepEqual([m.lookups, m.views, m.decodes, m.recomputations], [2, 1, 0, 0], what);
      }
    }
  });
  test("V where Candidates is named before and the 65-field item after: failed with one decode; reversed: ExecutionLimit", () => {
    const vb = side3(success("candidates", ITEM.V));
    const wa = side3(success("candidates", WIDE));
    const m = new VerifyWork();
    assert.equal(verify(report(reportOf(vb, wa, outcome.incompatible())), vb, wa, table([ITEM.V, WIDE]), m), "failed");
    assert.deepEqual([m.decodes, m.recomputations], [1, 0]);
    const n = new VerifyWork();
    assert.throws(() => verify(report(reportOf(wa, vb, outcome.incompatible())), wa, vb, table([ITEM.V, WIDE]), n), ExecutionLimit);
    assert.deepEqual([n.checks, n.decodes, n.recomputations], [1, 1, 0]);
    assert.equal(n.results.decodings, 1, "the reader's counts are kept when it stops");
  });
  test("one digest named at both levels: one request, one decode, each use's level checked", () => {
    const asCand = side3(success("candidates", ITEM.JK));
    const asAns = side3(success("answer", ITEM.JK));
    for (const [b, a] of [[asCand, asAns], [asAns, asCand]] as const) {
      const tab = table([ITEM.JK]);
      const m = new VerifyWork();
      assert.equal(verify(report(reportOf(b, a, outcome.insufficient())), b, a, tab, m), "failed");
      assert.deepEqual([tab.log, m.decodes, m.recomputations], [[sha(ITEM.JK)], 1, 0]);
    }
    // At the same level on both sides it verifies: JK against JK.
    const same = report(reportOf(asCand, asCand, CH3(sixSets([], [], [], []).map(() => "80"))));
    assert.equal(verify(same, asCand, asCand, table([ITEM.JK])), "verified");
  });
  test("both items in one reply, in either order, among unrelated and equal copies", () => {
    for (const order of [[ITEM.JK, ITEM.K], [ITEM.K, ITEM.JK], [ITEM.V, ITEM.K, ITEM.zero, ITEM.JK, ITEM.K, ITEM.inspect]]) {
      for (const at of [sha(ITEM.JK), sha(ITEM.K)]) {
        const m = new VerifyWork();
        assert.equal(verify(report(REPORT3), JK, K, table([], { [at]: order }), m), "verified");
        assert.equal(m.views, order.length);
        assert.equal(m.hashes, order.length, "every snapshot is hashed, related or not");
      }
    }
  });
});

// ---------------------------------------------------------------------------------------------
// Evidence 5: host inputs

describe("host inputs", () => {
  const exp = () => [expectation(JK), expectation(K)] as const;
  const r = () => report(REPORT3);
  const views = () => table([ITEM.JK, ITEM.K]).lookup;
  test("forged and proxied reports, meters and refusal handles, a non-function lookup and a sealed success throw TypeError", () => {
    const [b, a] = exp();
    assert.throws(() => verifySupport(Object.create(SupportReport.prototype), b, a, views()), TypeError);
    assert.throws(() => verifySupport(new Proxy(r(), {}), b, a, views()), TypeError);
    assert.throws(() => verifySupport(r(), b, a, views(), {} as VerifyWork), TypeError);
    assert.throws(() => verifySupport(r(), b, a, views(), new Proxy(new VerifyWork(), {})), TypeError);
    assert.throws(() => verifySupport(r(), b, a, {} as never), TypeError);
    assert.throws(() => verifySupport(r(), { ...b, observation: received(ITEM.JK) }, a, views()), TypeError);
    assert.throws(() => verifySupport(r(), b, { ...a, observation: new Proxy(received(ITEM.inspect), {}) }, views()), TypeError);
    assert.throws(() => verifySupport(r(), b, { ...a, observation: { level: "refusal", digest: unhex(sha(ITEM.inspect)) } as never }, views()), TypeError);
    assert.throws(() => verifySupport(r(), b, { ...a, observation: "status" as never }, views()), TypeError);
    assert.throws(() => verifySupport(r(), b, { ...a, actualPin: undefined as never }, views()), TypeError, "no implicit null");
    assert.throws(() => verifySupport(r(), b, { ...a, expectedPin: new Uint8Array(31) }, views()), TypeError);
    assert.throws(() => verifySupport(r(), b, { ...a, unit: "\ud800" }, views()), TypeError);
  });
  test("each property is read once, in order; a changing getter cannot present two values", () => {
    const reads: string[] = [];
    const counting = (e: ExpectedSide, tag: string) => {
      const o: Record<string, unknown> = {};
      for (const k of ["expectedPin", "verdictLabel", "supportLabel", "unit", "actualPin", "observation"] as const) {
        let n = 0;
        Object.defineProperty(o, k, { get: () => { reads.push(`${tag}.${k}`); n += 1; return k === "verdictLabel" && n > 1 ? "w" : e[k]; } });
      }
      return o as unknown as ExpectedSide;
    };
    const [b, a] = exp();
    const success = { get level() { reads.push("after.level"); return "candidates"; }, get digest() { reads.push("after.digest"); return unhex(sha(ITEM.K)); } };
    assert.equal(verifySupport(r(), counting(b, "before"), counting({ ...a, observation: success as never }, "after"), views()), "verified");
    const fields = ["expectedPin", "verdictLabel", "supportLabel", "unit", "actualPin", "observation"];
    assert.deepEqual(reads, [...fields.map((f) => `before.${f}`), ...fields.map((f) => `after.${f}`), "after.level", "after.digest"]);
  });
  test("host exceptions escape unchanged, from an expectation or the lookup", () => {
    const boom = new Error("host");
    const [b, a] = exp();
    assert.throws(() => verifySupport(r(), { ...b, get unit(): string { throw boom; } }, a, views()), (e) => e === boom);
    assert.throws(() => verifySupport(r(), b, a, () => { throw boom; }), (e) => e === boom);
  });
  test("holes, inherited entries, non-arrays and non-views throw TypeError", () => {
    const [b, a] = exp();
    const jk = unhex(ITEM.JK);
    const inherited: Uint8Array[] = [];
    inherited.length = 1;
    Object.setPrototypeOf(inherited, Object.assign(Object.create(Array.prototype), { 0: jk }));
    for (const reply of [[, jk], new Array(1), inherited, { length: 1, 0: jk }, [jk.buffer], [Buffer.from(jk).toString("hex")], [new DataView(jk.buffer)]]) {
      assert.throws(() => verifySupport(r(), b, a, () => reply as never), TypeError);
    }
    const detached = unhex(ITEM.JK);
    (detached.buffer as ArrayBuffer).transfer();
    assert.throws(() => verifySupport(r(), b, a, () => [detached]), TypeError);
  });
  test("shadowed, shared and offset views are read through their true extent; a later change to an earlier view or the digest argument changes nothing", () => {
    const [b, a] = exp();
    const shadowed = unhex(ITEM.JK);
    Object.defineProperty(shadowed, "length", { value: 3 });
    Object.defineProperty(shadowed, "byteOffset", { value: 5 });
    const sab = new SharedArrayBuffer(200);
    const shared = new Uint8Array(sab, 7, 131);
    shared.set(unhex(ITEM.K));
    const big = new Uint8Array(400);
    big.set(unhex(ITEM.K), 100);
    const offset = big.subarray(100, 231);
    let calls = 0;
    const lookup = (d: Uint8Array) => {
      calls += 1;
      const want = hex(d);
      d.fill(0);
      if (want === sha(ITEM.JK)) return [shadowed];
      const reply: Uint8Array[] = [shared];
      Object.defineProperty(reply, 1, { enumerable: true, get: () => { shared.fill(0); return offset; } });
      return reply;
    };
    const m = new VerifyWork();
    assert.equal(verifySupport(r(), b, a, lookup, m), "verified");
    assert.deepEqual([calls, m.views, m.equalities, m.suppliedOctets], [2, 3, 1, 137 + 131 + 131]);
  });
  test("meter snapshots are independent and callers cannot submit work to the verifier", () => {
    const m = new VerifyWork();
    const [b, a] = exp();
    assert.equal(verifySupport(r(), b, a, views(), m), "verified");
    const rows = [0, 0, 0, 1, 0, 0];
    assert.deepEqual(m.support.outputRows, rows);
    const snapshot = m.toJSON();
    (snapshot.support.outputRows as number[]).fill(20);
    (m.results.work as { hashes: number }).hashes = 20;
    assert.deepEqual(m.support.outputRows, rows);
    assert.equal((m.results.work as { hashes: number }).hashes, 2);
    assert.equal((m.support.work as { hashes: number }).hashes, 1);
    for (const name of ["addSupport", "addResults", "recomputation", "compared"]) {
      assert.equal(Object.hasOwn(VerifyWork, name), false, name);
    }
  });
  test("each pin and digest is owned before reading the next property", () => {
    const [b, a] = exp();
    const pin = b.expectedPin;
    const actual = b.actualPin!;
    const digest = unhex(sha(ITEM.JK));
    const before = {
      ...b,
      get verdictLabel() { pin.fill(0); return b.verdictLabel; },
      get observation() { actual.fill(0); return { level: "candidates" as const, digest }; },
    };
    const after = { ...a, get expectedPin() { digest.fill(0); return a.expectedPin; } };
    assert.equal(verifySupport(r(), before, after, views()), "verified");
  });
  test("nested calls on one meter accumulate; neither check sees the other's allowance", () => {
    const m = new VerifyWork();
    const [b, a] = exp();
    let inner: string | null = null;
    const lookup = (d: Uint8Array) => {
      if (inner === null) inner = verifySupport(r(), expectation(JK), expectation(K), views(), m);
      return views()(d);
    };
    assert.equal(verifySupportWith(r(), b, a, lookup, m, lowered({ views: 2 })), "verified");
    assert.equal(inner, "verified");
    assert.deepEqual([m.checks, m.lookups, m.views, m.decodes, m.recomputations], [2, 4, 4, 4, 2]);
  });
});

// ---------------------------------------------------------------------------------------------
// Evidence 5: the new limits, fitted and crossed

describe("the new limits", () => {
  // The six Texts of JK and K: v, s, label twice: 1 + 1 + 5, twice.
  test("Texts: 14 octets fit, 13 cross; the UTF-16 length is checked before well-formedness", () => {
    assert.equal(withLimits(lowered({ texts: 14 }), report(REPORT3), JK, K, table([ITEM.JK, ITEM.K]).lookup), "verified");
    assert.throws(() => withLimits(lowered({ texts: 13 }), report(REPORT3), JK, K, table([ITEM.JK, ITEM.K]).lookup), ExecutionLimit);
    // A lone surrogate longer than the remaining allowance stops on its length; a short one is malformed.
    assert.throws(() => verifySupportWith(report(REPORT3), { ...expectation(JK), unit: "\ud800".repeat(9) }, expectation(K), () => [], new VerifyWork(), lowered({ texts: 8 })), ExecutionLimit);
    assert.throws(() => verifySupportWith(report(REPORT3), { ...expectation(JK), unit: "\ud800" }, expectation(K), () => [], new VerifyWork(), lowered({ texts: 8 })), TypeError);
    // Multibyte: "é" is one UTF-16 unit and two UTF-8 octets.
    const e = { ...JK, unit: "é" };
    const f = { ...K, unit: "é" };
    const h = report(reportOf(e, f, CH3(SETS3)));
    assert.equal(withLimits(lowered({ texts: 8 }), h, e, f, table([ITEM.JK, ITEM.K]).lookup), "verified");
    assert.throws(() => withLimits(lowered({ texts: 7 }), h, e, f, table([ITEM.JK, ITEM.K]).lookup), ExecutionLimit);
  });
  test("views: the count is checked before any entry, across both replies", () => {
    const tab = table([ITEM.JK, ITEM.K]);
    assert.equal(withLimits(lowered({ views: 2 }), report(REPORT3), JK, K, tab.lookup), "verified");
    const untouchable = (d: Uint8Array) => {
      const reply = tab.lookup(d);
      return new Proxy(reply, { get: (o, k) => { if (k !== "length") throw new Error("an entry was read"); return Reflect.get(o, k); } });
    };
    assert.throws(() => withLimits(lowered({ views: 0 }), report(REPORT3), JK, K, untouchable), ExecutionLimit);
    // One view each: the second reply crosses the remaining count of one.
    let second = false;
    const lookup = (d: Uint8Array) => {
      const reply = tab.lookup(d);
      if (!second) { second = true; return reply; }
      return new Proxy(reply, { getOwnPropertyDescriptor: () => { throw new Error("an entry was read"); } });
    };
    assert.throws(() => withLimits(lowered({ views: 1 }), report(REPORT3), JK, K, lookup), ExecutionLimit);
  });
  test("one view: 137 octets fit, 136 cross; the extent is checked before copying", () => {
    assert.equal(withLimits(lowered({ view: 137 }), report(REPORT3), JK, K, table([ITEM.JK, ITEM.K]).lookup), "verified");
    const m = new VerifyWork();
    assert.throws(() => withLimits(lowered({ view: 136 }), report(REPORT3), JK, K, table([ITEM.JK, ITEM.K]).lookup, m), ExecutionLimit);
    assert.deepEqual([m.views, m.copiedOctets], [0, 32 * 7], "no snapshot: the four pins, two digests and the first request's copy");
  });
  test("supplied octets across both replies: 268 fit, 267 cross on the second reply", () => {
    assert.equal(withLimits(lowered({ supplied: 268 }), report(REPORT3), JK, K, table([ITEM.JK, ITEM.K]).lookup), "verified");
    const m = new VerifyWork();
    assert.throws(() => withLimits(lowered({ supplied: 267 }), report(REPORT3), JK, K, table([ITEM.JK, ITEM.K]).lookup, m), ExecutionLimit);
    assert.deepEqual([m.lookups, m.views], [2, 1]);
  });
  test("an expected refusal's steps: the lowered support limit applies", () => {
    const after = side3({ reason: "incomplete", site: [["instructions", 0], ["instructions", 2]] });
    const h = report(reportOf(JK, after, outcome.status()));
    assert.equal(withLimits(lowered({ support: { octets: 16_777_216, steps: 2 } }), h, JK, after, table([ITEM.JK]).lookup), "verified");
    assert.throws(() => withLimits(lowered({ support: { octets: 16_777_216, steps: 1 } }), h, JK, after, table([ITEM.JK]).lookup), ExecutionLimit);
  });
  test("a large unrelated table costs nothing; repeated equal views cost linear byte work", () => {
    const small = new VerifyWork();
    verify(report(REPORT3), JK, K, table([ITEM.JK, ITEM.K]), small);
    // 2,000 unrelated items, each filed under its own digest; none is requested.
    const unrelated = Array.from({ length: 2_000 }, (_, i) => ar(tx("unrelated"), int(i)));
    const large = new VerifyWork();
    verify(report(REPORT3), JK, K, table([ITEM.JK, ITEM.K, ...unrelated]), large);
    assert.deepEqual(large.toJSON(), small.toJSON());
    for (let k = 1; k <= 8; k += 1) {
      const m = new VerifyWork();
      assert.equal(verify(report(REPORT3), JK, K, table([ITEM.JK, ...Array.from({ length: k }, () => ITEM.K)]), m), "verified");
      assert.deepEqual([m.views, m.equalities, m.equalOctets, m.hashedOctets, m.suppliedOctets], [1 + k, k - 1, 131 * (k - 1), 137 + 131 * k, 137 + 131 * k]);
    }
  });
  test("counts: one check of §3 by hand", () => {
    const m = new VerifyWork();
    verify(report(REPORT3), JK, K, table([ITEM.JK, ITEM.K]), m);
    assert.deepEqual([m.checks, m.textOctets, m.copiedOctets, m.sideFields, m.lookups, m.views, m.suppliedOctets, m.hashes, m.hashedOctets, m.decodes, m.recomputations, m.comparedOctets],
      // pins 4 × 32, digests 2 × 32, request copies 2 × 32, snapshots 137 + 131
      [1, 14, 32 * 8 + 268, 12, 2, 2, 268, 2, 268, 2, 1, 305]);
    // The readers' own work: each item copied and hashed once more; the recomputation hashes its 305 octets.
    const work = (c: unknown) => (c as { work: { copied: number; hashed: number } }).work;
    assert.deepEqual([m.results.decodings, m.results.inputOctets, work(m.results).hashed], [2, 268, 268]);
    assert.deepEqual([m.support.comparisons, m.support.outputOctets, work(m.support).hashed], [1, 305, 305]);
  });
});

// ---------------------------------------------------------------------------------------------
// Evidence 6: result bytes §15

const NUM_T = { v: ar("0d", rec(["question", "01"], ["verdict", "00"])), s: ar("0d", rec(["question", "01"], ["verdict", "00"], ["witness", "02"])) };
const WIT_T = { v: ar("0d", rec(["question", "02"], ["verdict", "00"])), s: ar("0d", rec(["question", "02"], ["verdict", "00"], ["witness", "01"])) };
const num = (n: bigint, d: bigint) => ar(int(n), int(d));
const E8184 = 1n << 8184n;
const Q = { before: { key: "lo", hex: num(1n, E8184) }, after: { key: "hi", hex: num(1n << 8192n, 1n) } };
const TRUE = { key: "1", hex: "f5" };
const W = { key: "w", hex: num(E8184, E8184 + 1n) };
const QA: Part = { key: "a", hex: tx("a") };
const QB: Part = { key: "b", hex: tx("b") };
const ITEM15 = {
  qBefore: candidatesItem([["v", NUM_T.v, ar(verdictRow(Q.before, TRUE).hex)]], [["s", NUM_T.s, ar()]]),
  qAfter: candidatesItem([["v", NUM_T.v, ar(verdictRow(Q.after, TRUE).hex)]], [["s", NUM_T.s, ar()]]),
  wBefore: candidatesItem([["v", WIT_T.v, ar(verdictRow(QA, TRUE).hex)]], [["s", WIT_T.s, ar(tripleRow(QA, TRUE, W).hex)]]),
  wAfter: candidatesItem([["v", WIT_T.v, ar(verdictRow(QB, TRUE).hex)]], [["s", WIT_T.s, ar(tripleRow(QB, TRUE, W).hex)]]),
};
const S15 = {
  qb: side3(success("candidates", ITEM15.qBefore)), qa: side3(success("candidates", ITEM15.qAfter)),
  wb: side3(success("candidates", ITEM15.wBefore)), wa: side3(success("candidates", ITEM15.wAfter)),
};
const REPORT15 = {
  q: reportOf(S15.qb, S15.qa, outcome.changes("01", "00", "02", [ar(verdictRow(Q.after, TRUE).hex), ar(verdictRow(Q.before, TRUE).hex), "80", "80", "80", "80"])),
  w: reportOf(S15.wb, S15.wa, outcome.changes("02", "00", "01", [ar(verdictRow(QB, TRUE).hex), ar(verdictRow(QA, TRUE).hex), "80", "80", "80", "80"])),
};

describe("result bytes §15 by hand", () => {
  test("the six items: octets and SHA-256", () => {
    assert.deepEqual(measure(ITEM15.qBefore), [1_153, "f0dda4ea9adc95f7ae4cc9291e184d357618e2ee4a05582d2993e562948865ea"]);
    assert.deepEqual(measure(ITEM15.qAfter), [1_154, "9f68d480c9101bbf7f0b5d3dab496913cc4bc92704800c42a33cd505003ac137"]);
    assert.deepEqual(measure(REPORT15.q), [2_364, "9ba7958483035c63c7b3ba61a1d5a00156af5a0c513250bb8aa5f99295312856"]);
    assert.deepEqual(measure(ITEM15.wBefore), [2_186, "edcbd0be7ca6f85bb088f461aac8b16fc6cd2b13c8ee6ec67f57fdfd6071c836"]);
    assert.deepEqual(measure(ITEM15.wAfter), [2_186, "f3d54bf1712a5aa2af5ec0f419805632ea65be3bd8d5a9fe4fa9a38bcf5d1d51"]);
    assert.deepEqual(measure(REPORT15.w), [307, "9d6fc7645ef262c3a1bfbed7ee69c13d79885d570d75103593b83e08de781719"]);
  });
});

describe("result bytes §15: the work behind two digests", () => {
  test("two expensive inputs, each filling its own fresh reader's fraction allowance: verified; the heavy rows disappear", () => {
    const m = new VerifyWork();
    assert.equal(verify(report(REPORT15.w), S15.wb, S15.wa, table([ITEM15.wBefore, ITEM15.wAfter]), m), "verified");
    assert.deepEqual([m.decodes, m.recomputations, m.comparedOctets], [2, 1, 307]);
    // 1,024 × 1,024 width units per reduced fraction, once per item: two full allowances.
    assert.equal((m.results.work as { fractions: number }).fractions, 2 * 1_048_576);
    // The local report from the same two results is the same 307 octets and verifies too.
    const local = compareSupport({ ...expectation(S15.wb), observation: received(ITEM15.wBefore) }, { ...expectation(S15.wa), observation: received(ITEM15.wAfter) });
    assert.equal(verify(local, S15.wb, S15.wa, table([ITEM15.wBefore, ITEM15.wAfter])), "verified");
  });
  test("a verdict at 1/2^8184 against one at 2^8192: the report decodes; verification stops at the comparison guard", () => {
    const r = report(REPORT15.q);
    const m = new VerifyWork();
    assert.throws(() => verify(r, S15.qb, S15.qa, table([ITEM15.qBefore, ITEM15.qAfter]), m), ExecutionLimit);
    assert.deepEqual([m.decodes, m.recomputations], [2, 1]);
    assert.equal(m.support.comparisons, 1, "the stopped calculation's counts are kept");
    assert.equal(verify(r, S15.qb, S15.qa, table([ITEM15.qBefore])), "unverified");
    assert.equal(verify(r, S15.qa, S15.qb, table([ITEM15.qBefore, ITEM15.qAfter])), "failed", "mismatched sides fail before lookup");
  });
});
