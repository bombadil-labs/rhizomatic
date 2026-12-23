import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { freshBudget } from "../src/internal/budget.ts";
import * as support from "../src/internal/value/support.ts";
import { DEFAULT_LIMITS } from "../src/limits.ts";
import { ExecutionLimit } from "../src/restricted.ts";
import { PortableResult, resultField } from "../src/result.ts";
import {
  compareSupport, decodeSupport, isSupportReport, supportBytes, supportChange, supportDigest, supportLength, supportOutcome, SupportReport,
  supportSide, supportTypes, type SupportSideInput,
} from "../src/support.ts";
import { encodeValuePair } from "../src/value.ts";
import { rec } from "./hand.ts";
import { answerItem, candidatesItem, refusalItem } from "./result-fixture.ts";
import { check, received, sideInput } from "./support-check.ts";
import { ar, bs, hd, hex, int, obs, outcome, reportHex, sha, tx, unhex, type HandSide } from "./support-fixture.ts";
import { P1, T3 } from "./verify-fixture.ts";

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
const inputs = () => [sideInput(B, received(ITEM.before)), sideInput(A, received(ITEM.after))] as const;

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
    const bytes = supportBytes(r);
    bytes.fill(0);
    supportDigest(r).fill(0);
    const s = supportSide(r, "before");
    s.expectedPin.fill(0);
    s.actualPin!.fill(0);
    if (s.observation.form === "candidates") s.observation.digest.fill(0);
    check(r, { item: REPORT, before: B, after: A, outcome: "changes", types: ["02", "00", "02"], sets: SETS });
    assert.ok(Object.isFrozen(supportChange(r, "removedSupport")));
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
  test("forged and proxied handles; bad side names and change names", () => {
    const [b, a] = inputs();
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
  test("nested and successive calls both produce the canonical report", () => {
    const [b, a] = inputs();
    let inner: SupportReport | null = null;
    const nesting = { ...b, get unit() { inner = compareSupport(b, a); return "label"; } };
    const outer = compareSupport(nesting, a);
    assert.equal(hex(supportBytes(outer)), REPORT);
    assert.equal(hex(supportBytes(inner!)), REPORT);
    assert.ok(decodeSupport(unhex(REPORT)).ok);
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
  test("detached, proxied and other inputs and digests throw TypeError; host arguments before itemOctets", () => {
    const detach = (u: Uint8Array) => { structuredClone(u.buffer, { transfer: [u.buffer as ArrayBuffer] }); return u; };
    for (const x of [detach(unhex(REPORT)), new Proxy(unhex(REPORT), {}), Array.from(unhex(REPORT)), unhex(REPORT).buffer, REPORT, null]) {
      assert.throws(() => decodeSupport(x as Uint8Array), TypeError);
    }
    for (const e of [new Uint8Array(31), new Uint8Array(33), new Uint8Array(0), detach(unhex(sha(REPORT))), sha(REPORT), null]) {
      assert.throws(() => decodeSupport(unhex(REPORT), e as Uint8Array), TypeError);
    }
    const big = new Uint8Array(DEFAULT_LIMITS.itemOctets + 1);
    assert.throws(() => decodeSupport(big, new Uint8Array(31)), TypeError);
    assert.throws(() => decodeSupport(big), ExecutionLimit);
  });
});

describe("itemOctets in both directions", () => {
  test("the 305-octet changes report fits at 305 and stops at 304 when computing and receiving", () => {
    const [b, a] = inputs();
    assert.equal(hex(supportBytes(compareSupport(b, a, { itemOctets: 305 }))), REPORT);
    assert.throws(() => compareSupport(b, a, { itemOctets: 304 }), ExecutionLimit);
    assert.ok(decodeSupport(unhex(REPORT), undefined, { itemOctets: 305 }).ok);
    assert.throws(() => decodeSupport(unhex(REPORT), undefined, { itemOctets: 304 }), ExecutionLimit);
  });
  test("a status report fits at its own length; oversized host Text stops; lone surrogate throws TypeError", () => {
    const [b] = inputs();
    const a = base(obs.missing());
    const item = reportHex(B, a, outcome.status());
    const n = unhex(item).length;
    assert.equal(hex(supportBytes(compareSupport(b, sideInput(a, "missing"), { itemOctets: n }))), item);
    assert.throws(() => compareSupport(b, sideInput(a, "missing"), { itemOctets: n - 1 }), ExecutionLimit);
    assert.throws(() => compareSupport({ ...b, unit: "u".repeat(306) }, sideInput(a, "missing"), { itemOctets: 305 }), ExecutionLimit);
    assert.throws(() => compareSupport({ ...b, unit: "\uD800".repeat(306) }, sideInput(a, "missing"), { itemOctets: 305 }), ExecutionLimit);
    assert.throws(() => compareSupport({ ...b, unit: "\uD800" }, sideInput(a, "missing"), { itemOctets: 305 }), TypeError);
    assert.throws(() => compareSupport({ ...b, unit: "€".repeat(102) }, sideInput(a, "missing"), { itemOctets: 305 }), ExecutionLimit);
  });
});

describe("steps on refusal sites", () => {
  const steps = (n: number) => Array.from({ length: n }, (_, i) => ["instructions", i] as const);
  const report = (n: number, profile = "preview.1") =>
    ar(tx("rhizomatic.support"), "02", tx(profile), ar(bs(P1), tx("v"), tx("s"), tx("label"), bs(P1), obs.refusal("incomplete", steps(n))),
      ar(bs(P1), tx("v"), tx("s"), tx("label"), bs(P1), obs.missing()), outcome.status());
  test("default passes on a large site; lowered steps stop in both directions; wrong profile stays unsupported", () => {
    assert.ok(decodeSupport(unhex(report(1024))).ok);
    const [b] = inputs();
    const r = received(refusalItem("incomplete", steps(2)));
    const a = sideInput(base(obs.refusal("incomplete", steps(2))), r);
    assert.ok(isSupportReport(compareSupport(b, a, { steps: 2 })));
    assert.throws(() => compareSupport(b, a, { steps: 1 }), ExecutionLimit);
    assert.ok(decodeSupport(unhex(report(2)), undefined, { steps: 2 }).ok);
    assert.throws(() => decodeSupport(unhex(report(2)), undefined, { steps: 1 }), ExecutionLimit);
    assert.deepEqual(decodeSupport(unhex(report(2, "preview.0")), undefined, { steps: 1 }), { ok: false, reason: "unsupported" });
  });
});

describe("arithmetic budget on compareSupport and decodeSupport", () => {
  const verdict = (q: string) => ar("0d", rec(["question", q], ["verdict", "00"]));
  const supportT = (q: string, w: string) => ar("0d", rec(["question", q], ["verdict", "00"], ["witness", w]));
  const number = (n: bigint, d: bigint = 1n) => ar(int(n), int(d));
  const side = (q: string, w: string, v: string, s: string) =>
    sideInput(B, received(candidatesItem([["v", verdict(q), v]], [["s", supportT(q, w), s]])));

  test("unmatched triple, verdict deltas and adjacent Numbers: default passes; lowered arithmetic stops", () => {
    const target = ar("01", int(2n ** 512n), int(2n ** 1024n + 1n));
    const triple = ar(ar(tx("q"), "f5", ar(target)));
    const fit = side("02", "820c0a", ar(), triple);
    const report = compareSupport(fit, fit);
    assert.ok(decodeSupport(supportBytes(report), supportDigest(report)).ok);
    assert.throws(() => compareSupport(fit, fit, { arithmetic: 5_000 }), ExecutionLimit);
    assert.throws(() => decodeSupport(supportBytes(report), undefined, { arithmetic: 5_000 }), ExecutionLimit);

    const small = number(1n, 2n ** 1024n);
    const one = number(1n);
    const input = (...ns: string[]) => side("01", "02", ar(...ns.map((n) => ar(n, "f5"))), ar());
    const wide = input(small, one, number(2n ** 1024n));
    const mid = input(one);
    const cmp = compareSupport(wide, mid);
    assert.ok(decodeSupport(supportBytes(cmp), supportDigest(cmp)).ok);
    assert.throws(() => compareSupport(wide, mid, { arithmetic: 5_000 }), ExecutionLimit);
  });
});

describe("depth, valueNodes and runNodes on receipt", () => {
  const W_LIST = ar("0c", "00");
  const triple = (k: number) => ar(tx("q"), "f5", hd(4, k) + "f4".repeat(k));
  const changes = (sets: string[], w = W_LIST, b: HandSide = B, a: HandSide = A) => reportHex(b, a, outcome.changes("02", "00", w, sets));
  const at = (i: number, s: string) => ["80", "80", "80", "80", "80", "80"].map((e, k) => (k === i ? s : e));
  test("valueNodes and runNodes stop when lowered and pass by default", () => {
    const two = at(2, ar(triple(20)));
    two[3] = ar(triple(20));
    const h = changes(two);
    assert.ok(decodeSupport(unhex(h)).ok);
    assert.throws(() => decodeSupport(unhex(h), undefined, { valueNodes: 20 }), ExecutionLimit);
    assert.throws(() => decodeSupport(unhex(h), undefined, { runNodes: 40 }), ExecutionLimit);
  });
  test("with a null actual pin or missing observation, an oversized changes claim stays invalid-comparison", () => {
    const nb = { ...B, actual: null };
    assert.deepEqual(decodeSupport(unhex(changes(at(2, ar(triple(20))), W_LIST, nb)), undefined, { valueNodes: 10 }), { ok: false, reason: "invalid-comparison" });
    const na = { ...A, observation: obs.missing() };
    assert.deepEqual(decodeSupport(unhex(changes(at(2, ar(triple(20))), W_LIST, B, na)), undefined, { valueNodes: 10 }), { ok: false, reason: "invalid-comparison" });
  });
  test("depth: 125 Lists around Bool in W or Q fit 128 levels; 126 cross", () => {
    const deep = (n: number) => "820c".repeat(n) + "00";
    assert.ok(decodeSupport(unhex(changes(["80", "80", "80", "80", "80", "80"], deep(125)))).ok);
    assert.throws(() => decodeSupport(unhex(changes(["80", "80", "80", "80", "80", "80"], deep(126)))), ExecutionLimit);
    const q = (n: number) => reportHex(B, A, outcome.changes(deep(n), "00", "00", ["80", "80", "80", "80", "80", "80"]));
    assert.ok(decodeSupport(unhex(q(125))).ok);
    assert.throws(() => decodeSupport(unhex(q(126))), ExecutionLimit);
  });
});

describe("checked changes across module boundaries", () => {
  test("only a calculation can write changes, even with a received delta in hand", () => {
    const alleged = outcome.changes("02", "00", "02", ["80", "80", "80", ar(Krow), "80", "80"]);
    const claim = support.readSupportChanges(unhex(alleged), 0);
    assert.ok(claim);
    assert.equal("write" in claim, false);
    assert.equal("write" in claim.delta, false);

    const pair = (h: string) => {
      const r = received(h);
      return [resultField(r, "answer", 0).value, resultField(r, "candidates", 0).value] as const;
    };
    const calc = support.computeSupportDelta(...pair(ITEM.before), ...pair(ITEM.after));
    assert.ok(calc);
    const actual = outcome.changes("02", "00", "02", SETS);
    const n = unhex(actual).length;
    const bytes = calc.write.call(claim, 3, freshBudget({ itemOctets: n + 3 }));
    assert.equal(hex(bytes), "000000" + actual);
    bytes.fill(0);
    assert.equal(hex(calc.write(0, freshBudget({ itemOctets: n }))), actual);
    assert.throws(() => calc.write(4, freshBudget({ itemOctets: n + 3 })), ExecutionLimit);
    assert.throws(() => calc.write(-1, freshBudget({ itemOctets: n })), TypeError);
  });

  test("a standalone changes read owns byte payloads and checks framing at the offset", () => {
    const row = ar(tx("z"), "f5", bs(P1));
    const h = outcome.changes("02", "00", "06", ["80", "80", ar(row), "80", "80", "80"]);
    const pool = Buffer.from("ff" + h + "ff", "hex");
    const read = support.readSupportChanges(pool, 1);
    assert.ok(read);
    assert.equal(read.end, pool.length - 1);
    pool.fill(0);
    const set = support.supportDeltaSet(read.delta, 2);
    const ty = ar("0d", rec(["question", "02"], ["verdict", "00"], ["witness", "06"]));
    assert.equal(hex(encodeValuePair(set).bytes), ar(ty, ar(row)));
    assert.equal(support.readSupportChanges(unhex("980a" + h.slice(2)), 0), null);
    assert.throws(() => support.supportDeltaSet(new Proxy(read.delta, {}), 0), TypeError);
    assert.throws(() => support.supportDeltaSet(read.delta, 6), RangeError);
  });

  test("a missing pin settles availability as insufficient-observation", () => {
    const [b, a] = inputs();
    for (const [left, right] of [[{ ...b, actualPin: null }, a], [b, { ...a, actualPin: null }]] as const) {
      assert.equal(supportOutcome(compareSupport(left, right)), "insufficient-observation");
    }
  });
});
