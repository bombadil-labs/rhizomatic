// Slice 4.3 (docs/alg2/4-3-support.md), evidence 5: host inputs, ownership, handles and meters,
// every reachable ceiling fitted and crossed in both directions, and the linear comparison bound.
// Each node, level, octet, step and fraction count below is worked out by hand in the comments
// before any witness call; every item is assembled by the hand encoder.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { ExecutionLimit, FRACTION_BUDGET, Work } from "../src/restricted.ts";
import * as values from "../src/value.ts";
import { ValueWork } from "../src/value.ts";
import { PortableResult, resultField, ResultWork } from "../src/result.ts";
import {
  compareSupport, decodeSupport, isSupportReport, supportBytes, supportChange, supportDigest, supportLength, supportOutcome, SupportReport,
  supportSide, supportTypes, SupportWork, type SupportSideInput,
} from "../src/support.ts";
import { compareSupportWith, decodeSupportWith, loweredSupport, SUPPORT_LIMITS } from "../src/internal/support.ts";
import { answerItem, candidatesItem, refusalItem } from "./result-fixture.ts";
import { rec } from "./hand.ts";
import { ar, bs, hd, hex, int, obs, outcome, pinOf, reportHex, sha, tx, unhex, type HandSide } from "./support-fixture.ts";
import { check, received, sideInput } from "./support-check.ts";

const P1 = pinOf("01");
const T3 = { v: ar("0d", rec(["question", "02"], ["verdict", "00"])), s: ar("0d", rec(["question", "02"], ["verdict", "00"], ["witness", "02"])) };
const zrow = ar(tx("z"), "f5");
const Jrow = ar(tx("z"), "f5", tx("J"));
const Krow = ar(tx("z"), "f5", tx("K"));
const ITEM = {
  answer: answerItem([["v", T3.v, ar(zrow)]]),
  before: candidatesItem([["v", T3.v, ar(zrow)]], [["s", T3.s, ar(Jrow, Krow)]]),
  after: candidatesItem([["v", T3.v, ar(zrow)]], [["s", T3.s, ar(Krow)]]),
};
const base = (o: string): HandSide => ({ expected: P1, verdict: "v", support: "s", unit: "label", actual: P1, observation: o });
const B = base(obs.candidates(sha(ITEM.before)));
const A = base(obs.candidates(sha(ITEM.after)));
const SETS = ["80", "80", "80", ar(Jrow), "80", "80"];
const REPORT = reportHex(B, A, outcome.changes("02", "00", "02", SETS));
const lim = (o: Partial<typeof SUPPORT_LIMITS>) => loweredSupport({ ...SUPPORT_LIMITS, ...o });
const inputs = () => [sideInput(B, received(ITEM.before)), sideInput(A, received(ITEM.after))] as const;

// ---------------------------------------------------------------------------------------------
// Host inputs and ownership

describe("calculation: host reads, pins and handles", () => {
  test("each property is read once per side, in order; a reused side object is read once for each side", () => {
    const reads: string[] = [];
    const counted = (s: SupportSideInput, tag: string) => new Proxy(s, { get(t, k, r) { reads.push(`${tag}.${String(k)}`); return Reflect.get(t, k, r); } });
    const [b, a] = inputs();
    const r = compareSupport(counted(b, "b"), counted(a, "a"));
    assert.equal(hex(supportBytes(r)), REPORT);
    const order = ["expectedPin", "verdictLabel", "supportLabel", "unit", "actualPin", "observation"];
    assert.deepEqual(reads, [...order.map((k) => `b.${k}`), ...order.map((k) => `a.${k}`)]);
    reads.length = 0;
    const same = counted(a, "x");
    const r2 = compareSupport(same, same);
    assert.equal(supportOutcome(r2), "changes");
    assert.equal(reads.length, 12);
  });
  test("changing getters: the first value read is the one used; the pin's octets are taken when read", () => {
    const [b, a] = inputs();
    let n = 0;
    const pin = unhex(P1);
    const changing = {
      get expectedPin() { return pin; },
      get verdictLabel() { n += 1; return n === 1 ? "v" : "s"; },
      supportLabel: "s", unit: "label",
      get actualPin() { pin.fill(9); return unhex(P1); },
      observation: b.observation,
    };
    const r = compareSupport(changing, a);
    assert.equal(hex(supportBytes(r)), REPORT, "expectedPin copied before actualPin's getter mutated it");
    assert.equal(n, 1);
  });
  test("offset, shared and shadowed pin views; a later edit changes nothing; inspection gives copies", () => {
    const [b, a] = inputs();
    const slab = Buffer.alloc(100, 0xa5);
    slab.set(unhex(P1), 40);
    const sab = new SharedArrayBuffer(32);
    new Uint8Array(sab).set(unhex(P1));
    class Sly extends Uint8Array { override get length(): number { throw new Error("a caller getter ran"); } }
    const shadow = unhex(P1);
    Object.defineProperty(shadow, "length", { value: 3 });
    const before = { ...b, expectedPin: slab.subarray(40, 72), actualPin: new Uint8Array(sab) };
    const after = { ...a, expectedPin: new Sly(unhex(P1)), actualPin: shadow };
    const r = compareSupport(before, after);
    slab.fill(0);
    new Uint8Array(sab).fill(0);
    shadow.fill(0);
    check(r, { item: REPORT, before: B, after: A, outcome: "changes", types: ["02", "00", "02"], sets: SETS });
    // Inspection copies.
    const bytes = supportBytes(r);
    bytes.fill(0);
    supportDigest(r).fill(0);
    const s = supportSide(r, "before");
    s.expectedPin.fill(0);
    s.actualPin!.fill(0);
    if (s.observation.form === "candidates") s.observation.digest.fill(0);
    check(r, { item: REPORT, before: B, after: A, outcome: "changes", types: ["02", "00", "02"], sets: SETS });
    assert.ok(Object.isFrozen(supportChange(r, "removedSupport")));
    // A refusal site copy.
    const rr = compareSupport(b, { ...a, observation: received(refusalItem("incomplete", [["instructions", 1], ["instructions", 2]])) });
    const site = supportSide(rr, "after").observation;
    assert.equal(site.form, "refusal");
    if (site.form === "refusal") (site.site as unknown as unknown[]).length = 0;
    const again = supportSide(rr, "after").observation;
    assert.ok(again.form === "refusal" && again.site.length === 2);
  });
  test("malformed host replies throw TypeError; a host exception escapes", () => {
    const [b, a] = inputs();
    const bad: [string, Partial<Record<keyof SupportSideInput, unknown>>][] = [
      ["a 31-octet expected pin", { expectedPin: new Uint8Array(31) }],
      ["a 33-octet actual pin", { actualPin: new Uint8Array(33) }],
      ["an array pin", { expectedPin: Array.from(unhex(P1)) }],
      ["a hex pin", { expectedPin: P1 }],
      ["an undefined actual pin", { actualPin: undefined }],
      ["a DataView pin", { expectedPin: new DataView(new ArrayBuffer(32)) }],
      ["a proxied pin", { expectedPin: new Proxy(unhex(P1), {}) }],
      ["a lone surrogate label", { verdictLabel: "\uD800" }],
      ["a lone low surrogate unit", { unit: "a\uDC00" }],
      ["a numeric label", { supportLabel: 1 }],
      ["a String object", { unit: new String("label") }],
      ["a capitalized status", { observation: "Missing" }],
      ["a null observation", { observation: null }],
      ["a digest for an observation", { observation: unhex(sha(ITEM.before)) }],
      ["a plain object observation", { observation: {} }],
      ["a proxied result", { observation: new Proxy(received(ITEM.before), {}) }],
      ["a forged result", { observation: Object.create(PortableResult.prototype) }],
    ];
    for (const [name, o] of bad) {
      assert.throws(() => compareSupport({ ...b, ...o } as SupportSideInput, a), TypeError, name);
      assert.throws(() => compareSupport(b, { ...a, ...o } as SupportSideInput), TypeError, `after: ${name}`);
    }
    const detach = (u: Uint8Array) => { structuredClone(u.buffer, { transfer: [u.buffer as ArrayBuffer] }); return u; };
    assert.throws(() => compareSupport({ ...b, expectedPin: detach(unhex(P1)) }, a), TypeError);
    for (const x of [null, undefined, "side", 1]) assert.throws(() => compareSupport(x as unknown as SupportSideInput, a), TypeError);
    class Boom extends Error {}
    assert.throws(() => compareSupport({ ...b, get unit(): string { throw new Boom(); } }, a), Boom);
  });
  test("forged and proxied meters and handles; bad side names and change names", () => {
    const [b, a] = inputs();
    for (const meter of [{}, new ValueWork(), new ResultWork(), new Proxy(new SupportWork(), {}), new Work()]) {
      assert.throws(() => compareSupport(b, a, meter as SupportWork), TypeError);
      assert.throws(() => decodeSupport(unhex(REPORT), undefined, meter as SupportWork), TypeError);
    }
    assert.throws(() => new SupportWork({} as ValueWork), TypeError);
    const r = compareSupport(b, a);
    const fakes: unknown[] = [{}, null, new Proxy(r, {}), Object.create(SupportReport.prototype), received(ITEM.before)];
    for (const f of fakes) {
      assert.equal(isSupportReport(f), false);
      for (const inspect of [supportBytes, supportDigest, supportLength, supportOutcome, supportTypes, (x: SupportReport) => supportSide(x, "before")]) {
        assert.throws(() => inspect(f as SupportReport), TypeError);
      }
    }
    assert.throws(() => supportSide(r, "middle" as "before"), TypeError);
    assert.throws(() => supportChange(r, "changes" as "addedSupport"), TypeError);
  });
  test("nested and successive calls on one meter add up", () => {
    const [b, a] = inputs();
    const m = new SupportWork();
    let inner: SupportReport | null = null;
    const nesting = { ...b, get unit() { inner = compareSupport(b, a, m); return "label"; } };
    const outer = compareSupport(nesting, a, m);
    assert.equal(hex(supportBytes(outer)), REPORT);
    assert.equal(hex(supportBytes(inner!)), REPORT);
    assert.deepEqual([m.comparisons, m.outputOctets, m.rows, m.outputRows], [2, 610, 10, [0, 0, 0, 2, 0, 0]]);
    decodeSupport(unhex(REPORT), undefined, m);
    assert.deepEqual([m.decodings, m.inputOctets, m.outputRows], [1, 305, [0, 0, 0, 3, 0, 0]]);
  });
});

describe("decoding: host arguments and ownership", () => {
  test("offset, shadowed and shared views; a digest overlapping the input; later edits change nothing", () => {
    const item = unhex(REPORT);
    const slab = Buffer.alloc(item.length + 100, 0xa5);
    slab.set(item, 50);
    const d1 = decodeSupport(slab.subarray(50, 50 + item.length));
    slab.fill(0);
    assert.ok(d1.ok && hex(supportBytes(d1.report)) === REPORT);
    const shadow = unhex(REPORT);
    Object.defineProperty(shadow, "length", { value: 3 });
    Object.defineProperty(shadow, "buffer", { value: new ArrayBuffer(2) });
    const d2 = decodeSupport(shadow);
    assert.ok(d2.ok && hex(supportBytes(d2.report)) === REPORT);
    const sab = new SharedArrayBuffer(item.length + 32);
    const both = new Uint8Array(sab);
    both.set(item, 0);
    both.set(unhex(sha(REPORT)), item.length);
    const d3 = decodeSupport(new Uint8Array(sab, 0, item.length), new Uint8Array(sab, item.length, 32));
    both.fill(0);
    assert.ok(d3.ok && hex(supportBytes(d3.report)) === REPORT && hex(supportDigest(d3.report)) === sha(REPORT));
    const overlap = Buffer.from(item);
    assert.deepEqual(decodeSupport(overlap, overlap.subarray(0, 32)), { ok: false, reason: "address-mismatch" });
  });
  test("detached, proxied and other inputs and digests throw TypeError; host arguments before the octet ceiling", () => {
    const detach = (u: Uint8Array) => { structuredClone(u.buffer, { transfer: [u.buffer as ArrayBuffer] }); return u; };
    for (const x of [detach(unhex(REPORT)), new Proxy(unhex(REPORT), {}), Array.from(unhex(REPORT)), unhex(REPORT).buffer, REPORT, null]) {
      assert.throws(() => decodeSupport(x as Uint8Array), TypeError);
    }
    for (const e of [new Uint8Array(31), new Uint8Array(33), new Uint8Array(0), detach(unhex(sha(REPORT))), sha(REPORT), null]) {
      assert.throws(() => decodeSupport(unhex(REPORT), e as Uint8Array), TypeError);
    }
    const big = new Uint8Array(SUPPORT_LIMITS.octets + 1);
    assert.throws(() => decodeSupport(big, new Uint8Array(31)), TypeError);
    const m = new SupportWork();
    assert.throws(() => decodeSupport(big, undefined, m), ExecutionLimit);
    assert.deepEqual([m.inputOctets, m.value.work.copied, m.value.work.framed], [0, 0, 0], "bounded before copying");
  });
});

// ---------------------------------------------------------------------------------------------
// Ceilings

describe("the octet ceiling in both directions (lowered privately)", () => {
  test("the 305-octet changes report fits at 305 and stops at 304 when computing and receiving", () => {
    const [b, a] = inputs();
    assert.equal(hex(supportBytes(compareSupportWith(b, a, new SupportWork(), lim({ octets: 305 })))), REPORT);
    const m = new SupportWork();
    assert.throws(() => compareSupportWith(b, a, m, lim({ octets: 304 })), ExecutionLimit);
    assert.deepEqual([m.outputOctets, m.value.work.hashed], [0, 0]);
    assert.ok(decodeSupportWith(unhex(REPORT), undefined, new SupportWork(), lim({ octets: 305 })).ok);
    const n = new SupportWork();
    assert.throws(() => decodeSupportWith(unhex(REPORT), undefined, n, lim({ octets: 304 })), ExecutionLimit);
    assert.deepEqual([n.value.work.copied, n.value.work.framed], [0, 0]);
  });
  test("a status report fits at its own length; host Text is bounded by its UTF-16 length before it is measured", () => {
    const [b] = inputs();
    const a = base(obs.missing());
    const item = reportHex(B, a, outcome.status());
    const n = unhex(item).length;
    assert.equal(hex(supportBytes(compareSupportWith(b, sideInput(a, "missing"), new SupportWork(), lim({ octets: n })))), item);
    assert.throws(() => compareSupportWith(b, sideInput(a, "missing"), new SupportWork(), lim({ octets: n - 1 })), ExecutionLimit);
    // A unit of 306 code units cannot fit 305 octets, even one that is not well-formed.
    assert.throws(() => compareSupportWith({ ...b, unit: "u".repeat(306) }, sideInput(a, "missing"), new SupportWork(), lim({ octets: 305 })), ExecutionLimit);
    assert.throws(() => compareSupportWith({ ...b, unit: "\uD800".repeat(306) }, sideInput(a, "missing"), new SupportWork(), lim({ octets: 305 })), ExecutionLimit);
    assert.throws(() => compareSupportWith({ ...b, unit: "\uD800" }, sideInput(a, "missing"), new SupportWork(), lim({ octets: 305 })), TypeError);
    // Three-octet scalars: 102 of them fit a 305-octet bound by length, but their 306 octets do not.
    assert.throws(() => compareSupportWith({ ...b, unit: "€".repeat(102) }, sideInput(a, "missing"), new SupportWork(), lim({ octets: 305 })), ExecutionLimit);
  });
});

describe("the site ceiling", () => {
  const steps = (n: number) => Array.from({ length: n }, (_, i) => ["instructions", i] as const);
  const report = (n: number, profile = "preview.1") =>
    ar(tx("rhizomatic.support"), "02", tx(profile), ar(bs(P1), tx("v"), tx("s"), tx("label"), bs(P1), obs.refusal("incomplete", steps(n))),
      ar(bs(P1), tx("v"), tx("s"), tx("label"), bs(P1), obs.missing()), outcome.status());
  test("1,024 steps fit on receipt; 1,025 stop; under a wrong profile the shape limit never applies", () => {
    assert.ok(decodeSupport(unhex(report(1024))).ok);
    assert.throws(() => decodeSupport(unhex(report(1025))), ExecutionLimit);
    assert.deepEqual(decodeSupport(unhex(report(1025, "preview.0"))), { ok: false, reason: "unsupported" });
  });
  test("lowered: two steps stop at one in both directions", () => {
    const [b] = inputs();
    const r = received(refusalItem("incomplete", steps(2)));
    const a = sideInput(base(obs.refusal("incomplete", steps(2))), r);
    assert.ok(isSupportReport(compareSupportWith(b, a, new SupportWork(), lim({ steps: 2 }))));
    assert.throws(() => compareSupportWith(b, a, new SupportWork(), lim({ steps: 1 })), ExecutionLimit);
    assert.ok(decodeSupportWith(unhex(report(2)), undefined, new SupportWork(), lim({ steps: 2 })).ok);
    assert.throws(() => decodeSupportWith(unhex(report(2)), undefined, new SupportWork(), lim({ steps: 1 })), ExecutionLimit);
    assert.deepEqual(decodeSupportWith(unhex(report(2, "preview.0")), undefined, new SupportWork(), lim({ steps: 1 })), { ok: false, reason: "unsupported" });
  });
});

describe("numeric limits on the report a fresh reader receives", () => {
  const verdict = (q: string) => ar("0d", rec(["question", q], ["verdict", "00"]));
  const support = (q: string, w: string) => ar("0d", rec(["question", q], ["verdict", "00"], ["witness", w]));
  const number = (n: bigint, d: bigint = 1n) => ar(int(n), int(d));
  const side = (q: string, w: string, v: string, s: string) =>
    sideInput(B, received(candidatesItem([["v", verdict(q), v]], [["s", support(q, w), s]])));

  test("an unmatched triple travels twice, even for identical sides", () => {
    // A Number inside List(Target). Each side alone costs 512 × 1,024. One extra 0/1 costs one.
    const target = ar("01", int(2n ** 4088n), int(2n ** 8184n + 1n));
    const triple = (...extra: string[]) => ar(ar(tx("q"), "f5", ar(target, ...extra)));
    const input = (...extra: string[]) => side("02", "820c0a", ar(), triple(...extra));
    const fit = input();
    const over = input(ar("01", "00", "01"));
    const m = new SupportWork();
    for (let i = 0; i < 2; i++) {
      const report = compareSupport(fit, fit, m);
      const reader = new SupportWork();
      assert.ok(decodeSupport(supportBytes(report), supportDigest(report), reader).ok);
      assert.equal(reader.value.work.fractions, FRACTION_BUDGET);
    }
    assert.equal(m.value.work.fractions, 0, "sizing predicts the next read without spending the caller's decode budget");
    for (const [b, a] of [[fit, over], [over, fit], [over, over]] as const) {
      const stop = new SupportWork();
      assert.throws(() => compareSupport(b, a, stop), /fraction check exceeds/);
      assert.deepEqual([stop.outputOctets, stop.value.valueNodes, stop.value.work.hashed], [0, 0, 0]);
    }
  });

  test("only fractions that travel count, across both verdict deltas", () => {
    const d = 2n ** 8184n + 1n;
    const input = (n: bigint) => side("01", "00", ar(ar(number(n, d), "f5")), ar());
    const b = input(2n ** 4088n);
    // The two distinct fractions compare within the width guard but together cost 1,025 × 1,024.
    const a = input(2n ** 4096n);
    assert.throws(() => compareSupport(b, a), /fraction check exceeds/);
    const same = compareSupport(a, a);
    const m = new SupportWork();
    assert.ok(decodeSupport(supportBytes(same), supportDigest(same), m).ok);
    assert.equal(m.value.work.fractions, 0);
  });

  test("dropping a middle verdict makes a new pair of adjacent Numbers", () => {
    // The small and large values each compare cheaply with 1. As neighbours their cross
    // product costs 1,024 × 1,024 at the limit or 1,025 × 1,024 just over it.
    const small = number(1n, 2n ** 8184n);
    const one = number(1n);
    const input = (...ns: string[]) => side("01", "02", ar(...ns.map(n => ar(n, "f5"))), ar());
    const mid = input(one);
    const fit = compareSupport(input(small, one, number(2n ** 8184n)), mid);
    assert.ok(decodeSupport(supportBytes(fit), supportDigest(fit)).ok);
    const wide = input(small, one, number(2n ** 8192n));
    for (const [b, a] of [[wide, mid], [mid, wide]] as const) {
      const m = new SupportWork();
      assert.throws(() => compareSupport(b, a, m), /Number comparison exceeds/);
      assert.deepEqual([m.outputOctets, m.value.valueNodes, m.value.work.hashed], [0, 0, 0]);
    }
    // The same extreme widths are fine with the middle row still present.
    const all = compareSupport(wide, input());
    assert.ok(decodeSupport(supportBytes(all), supportDigest(all)).ok);
  });
});

describe("type levels, nodes and fractions on receipt (each implied relation separately)", () => {
  // Q Text, V Bool, W List(Bool). The support relation's type: Set, Record, Text, Bool, List, Bool = 6 nodes.
  // One triple of k Bools: Set 1 + row 1 + q 1 + v 1 + list 1 + k payload nodes. 6 + 5 + 65,525 = 65,536.
  const W_LIST = ar("0c", "00");
  const triple = (k: number) => ar(tx("q"), "f5", hd(4, k) + "f4".repeat(k));
  const changes = (sets: string[], w = W_LIST, b: HandSide = B, a: HandSide = A) => reportHex(b, a, outcome.changes("02", "00", w, sets));
  const at = (i: number, s: string) => ["80", "80", "80", "80", "80", "80"].map((e, k) => (k === i ? s : e));
  test("one triple of 65,525 Bools fills a set exactly; 65,526 crosses; two fitting sets fit together", () => {
    assert.ok(decodeSupport(unhex(changes(at(2, ar(triple(65_525)))))).ok);
    assert.throws(() => decodeSupport(unhex(changes(at(2, ar(triple(65_526)))))), ExecutionLimit);
    const two = at(2, ar(triple(65_525)));
    two[3] = ar(triple(65_525));
    assert.ok(decodeSupport(unhex(changes(two))).ok, "each relation has its own allowance");
    two[5] = ar(triple(65_526));
    assert.throws(() => decodeSupport(unhex(changes(two))), ExecutionLimit);
  });
  test("with two successes and one null actual pin, the oversize changes claim is invalid-comparison before the set limit", () => {
    const nb = { ...B, actual: null };
    assert.deepEqual(decodeSupport(unhex(changes(at(2, ar(triple(65_526))), W_LIST, nb))), { ok: false, reason: "invalid-comparison" });
    const na = { ...A, observation: obs.missing() };
    assert.deepEqual(decodeSupport(unhex(changes(at(2, ar(triple(65_526))), W_LIST, B, na))), { ok: false, reason: "invalid-comparison" });
  });
  test("128 levels: 125 Lists around Bool in W fit; 126 cross, even with empty sets", () => {
    const deep = (n: number) => "820c".repeat(n) + "00";
    assert.ok(decodeSupport(unhex(changes(["80", "80", "80", "80", "80", "80"], deep(125)))).ok);
    assert.throws(() => decodeSupport(unhex(changes(["80", "80", "80", "80", "80", "80"], deep(126)))), ExecutionLimit);
    // A deep Q stops just the same: Q starts at level 3 too.
    const q = (n: number) => reportHex(B, A, outcome.changes(deep(n), "00", "00", ["80", "80", "80", "80", "80", "80"]));
    assert.ok(decodeSupport(unhex(q(125))).ok);
    assert.throws(() => decodeSupport(unhex(q(126))), ExecutionLimit);
  });
  test("fractions: one budget split across two sets, and with any earlier use of the Work", () => {
    // Q Number. 2^4088 has 512 octets and 2^8184 + 1 has 1,024: 524,288 units each, together the budget exactly.
    const d = 2n ** 8184n + 1n;
    const row = (n: bigint) => ar(ar(int(n), int(d)), "f5");
    assert.equal(512 * 1024 * 2, FRACTION_BUDGET);
    const report = (n2: bigint) => reportHex(B, A, outcome.changes("01", "00", "00", [ar(row(2n ** 4088n)), ar(row(n2)), "80", "80", "80", "80"]));
    assert.throws(() => decodeSupport(unhex(report(2n ** 4096n))), ExecutionLimit, "513 × 1,024 in the second set crosses");
    const m = new SupportWork();
    assert.ok(decodeSupport(unhex(report(2n ** 4088n)), undefined, m).ok);
    assert.equal(m.value.work.fractions, FRACTION_BUDGET);
    // A reused Work keeps its landed behaviour: the budget is already spent.
    const small = reportHex(B, A, outcome.changes("01", "00", "00", [ar(ar(ar(int(1), int(3)), "f5")), "80", "80", "80", "80", "80"]));
    assert.throws(() => decodeSupport(unhex(small), undefined, m), ExecutionLimit);
    assert.ok(decodeSupport(unhex(small), undefined, new SupportWork()).ok);
  });
});

// ---------------------------------------------------------------------------------------------
// The linear comparison bound

describe("the comparison bound: many witnesses per pair, either side large", () => {
  const w = (i: number) => `w${String(i).padStart(5, "0")}`;
  const item = (groups: readonly (readonly [string, readonly number[]])[]) => candidatesItem(
    [["v", T3.v, ar(...groups.map(([q]) => ar(tx(q), "f5")))]],
    [["s", T3.s, ar(...groups.flatMap(([q, ws]) => ws.map((i) => ar(tx(q), "f5", tx(w(i))))))]],
  );
  const range = (from: number, n: number, step = 1) => Array.from({ length: n }, (_, i) => from + i * step);
  const run = (b: readonly (readonly [string, readonly number[]])[], a: readonly (readonly [string, readonly number[]])[]) => {
    const bi = item(b);
    const ai = item(a);
    const m = new SupportWork();
    const r = compareSupport(sideInput(base(obs.candidates(sha(bi))), received(bi)), sideInput(base(obs.candidates(sha(ai))), received(ai)), m);
    assert.equal(supportOutcome(r), "changes");
    const n = m.rows;
    // The stated bound: pairs ≤ 2(|A| + |B|) + |S| + |T|, witnesses ≤ |S| + |T|, so at most 2n comparisons.
    assert.ok(m.pairComparisons + m.witnessComparisons <= 2 * n);
    assert.equal(m.value.comparisons, m.pairComparisons + m.witnessComparisons, "no other row comparison");
    return m;
  };
  const N = 2_000;
  test("identical, disjoint-separated, interleaved and overlapping groups: exact counts", () => {
    // One verdict: split costs N and M, the merge 1. Identical groups: N witness comparisons.
    let m = run([["z", range(0, N)]], [["z", range(0, N)]]);
    assert.deepEqual([m.pairComparisons, m.witnessComparisons, m.outputRows], [2 * N + 1, N, [0, 0, 0, 0, 0, 0]]);
    // Separated: every before witness is below every after witness: N comparisons, then the rest added.
    m = run([["z", range(0, N)]], [["z", range(N, N)]]);
    assert.deepEqual([m.pairComparisons, m.witnessComparisons, m.outputRows], [2 * N + 1, N, [0, 0, N, N, 0, 0]]);
    // Interleaved evens and odds: 2N − 1.
    m = run([["z", range(0, N, 2)]], [["z", range(1, N, 2)]]);
    assert.deepEqual([m.pairComparisons, m.witnessComparisons, m.outputRows], [2 * N + 1, 2 * N - 1, [0, 0, N, N, 0, 0]]);
    // Overlapping by half: N/2 removed, N/2 kept with one comparison each, then N/2 added: N comparisons.
    m = run([["z", range(0, N)]], [["z", range(N / 2, N)]]);
    assert.deepEqual([m.pairComparisons, m.witnessComparisons, m.outputRows], [2 * N + 1, N, [0, 0, N / 2, N / 2, 0, 0]]);
  });
  test("a large group on one side only: no witness comparisons", () => {
    let m = run([["z", range(0, N)]], [["z", []]]);
    assert.deepEqual([m.pairComparisons, m.witnessComparisons, m.outputRows], [N + 1, 0, [0, 0, 0, N, 0, 0]]);
    m = run([["z", []]], [["z", range(0, N)]]);
    assert.deepEqual([m.pairComparisons, m.witnessComparisons, m.outputRows], [N + 1, 0, [0, 0, N, 0, 0, 0]]);
  });
  test("many pairs, some continuing, some not, and unmatched rows on both sides", () => {
    // Before: verdicts a, c, e, each with 300 witnesses; support also for b and d (unmatched). After: c, d, e.
    const bi = candidatesItem([["v", T3.v, ar(...["a", "c", "e"].map((q) => ar(tx(q), "f5")))]],
      [["s", T3.s, ar(...["a", "b", "c", "d", "e"].flatMap((q) => range(0, 300).map((i) => ar(tx(q), "f5", tx(w(i))))))]]);
    const ai = candidatesItem([["v", T3.v, ar(...["c", "d", "e"].map((q) => ar(tx(q), "f5")))]],
      [["s", T3.s, ar(...["b", "c", "d", "e"].flatMap((q) => range(q === "e" ? 150 : 0, 300).map((i) => ar(tx(q), "f5", tx(w(i))))))]]);
    const m = new SupportWork();
    const r = compareSupport(sideInput(base(obs.candidates(sha(bi))), received(bi)), sideInput(base(obs.candidates(sha(ai))), received(ai)), m);
    // addedVerdicts d; removedVerdicts a; e loses 0..149 and gains 300..449; c unchanged;
    // unmatchedBefore b and d (600); unmatchedAfter b (300).
    assert.deepEqual(m.outputRows, [1, 1, 150, 150, 600, 300]);
    assert.ok(m.pairComparisons + m.witnessComparisons <= 2 * m.rows);
    assert.equal(supportOutcome(r), "changes");
  });
});

describe("checked changes across module boundaries", () => {
  test("only a calculation can write changes, even with a received delta in hand", () => {
    const meter = new ValueWork();
    const alleged = outcome.changes("02", "00", "02", ["80", "80", "80", ar(Krow), "80", "80"]);
    const claim = values.readSupportChanges(unhex(alleged), 0, meter);
    assert.ok(claim);
    assert.equal("write" in claim, false);
    assert.equal("write" in claim.delta, false);
    assert.equal("writeSupportChanges" in values, false);

    const pair = (h: string) => {
      const r = received(h);
      return [resultField(r, "answer", 0).value, resultField(r, "candidates", 0).value] as const;
    };
    const calc = values.computeSupportDelta(...pair(ITEM.before), ...pair(ITEM.after), meter);
    assert.ok(calc);
    const actual = outcome.changes("02", "00", "02", SETS);
    const n = unhex(actual).length;
    const bytes = calc.write.call(claim, 3, n + 3);
    assert.equal(hex(bytes), "000000" + actual);
    bytes.fill(0);
    assert.equal(hex(calc.write(0, n)), actual);
    assert.throws(() => calc.write(4, n + 3), ExecutionLimit);
    assert.throws(() => calc.write(-1, n), TypeError);
    assert.throws(() => calc.write(0, SUPPORT_LIMITS.octets + 1), TypeError);
  });

  test("a forged typed meter fails before an early return on a mismatched schema", () => {
    const scalar = values.makeValue({ kind: "bool" }, { kind: "bool", value: false });
    assert.ok(scalar.ok);
    const v = scalar.value;
    assert.equal(values.computeSupportDelta(v, v, v, v, new ValueWork()), null);
    for (const fake of [Object.create(ValueWork.prototype), new Proxy(new ValueWork(), {}), new ValueWork(Object.create(Work.prototype))]) {
      assert.throws(() => values.computeSupportDelta(v, v, v, v, fake), TypeError);
      assert.throws(() => values.readSupportChanges(new Uint8Array(), 0, fake), TypeError);
    }
  });

  test("a standalone changes read owns byte payloads and checks framing at the offset", () => {
    const row = ar(tx("z"), "f5", bs(P1));
    const h = outcome.changes("02", "00", "06", ["80", "80", ar(row), "80", "80", "80"]);
    const pool = Buffer.from("ff" + h + "ff", "hex");
    const m = new ValueWork();
    const read = values.readSupportChanges(pool, 1, m);
    assert.ok(read);
    assert.equal(read.end, pool.length - 1);
    pool.fill(0);
    const set = values.supportDeltaSet(read.delta, 2);
    const ty = ar("0d", rec(["question", "02"], ["verdict", "00"], ["witness", "06"]));
    assert.equal(hex(values.encodeValuePair(set).bytes), ar(ty, ar(row)));
    assert.equal(values.readSupportChanges(unhex("980a" + h.slice(2)), 0, m), null);
    assert.throws(() => values.supportDeltaSet(new Proxy(read.delta, {}), 0), TypeError);
    assert.throws(() => values.supportDeltaSet(read.delta, 6), RangeError);
  });

  test("a missing pin settles availability without inspecting any result fields", () => {
    const [b, a] = inputs();
    for (const [left, right] of [[{ ...b, actualPin: null }, a], [b, { ...a, actualPin: null }]] as const) {
      const m = new SupportWork();
      assert.equal(supportOutcome(compareSupport(left, right, m)), "insufficient-observation");
      assert.deepEqual([m.fields, m.rows, m.value.typeChecks, m.value.comparisons], [0, 0, 0, 0]);
    }
  });
});
