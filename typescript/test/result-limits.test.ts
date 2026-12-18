// Slice 4.2 (docs/alg2/4-2-result-bytes.md), evidence 5: ownership, handles, meters and the
// private ceilings in both directions. Every item is assembled by the hand encoder of
// ./result-fixture.ts; each node, level, field, step, octet and fraction count below is worked out
// by hand in the comments before any witness call.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { ExecutionLimit, FRACTION_BUDGET, Work } from "../src/restricted.ts";
import { encodeValuePair, readResultRecord, ValueWork, writeResultRecords, type Value } from "../src/value.ts";
import { runProgramObserved, type ObservedResult, type ProgramGraph } from "../src/program.ts";
import { compareObservations, observationFields, type Observation } from "../src/observation.ts";
import {
  decodeResult, encodeObservation, isPortableResult, PortableResult, projectResult, resultBytes, resultDigest, resultField, resultFields,
  resultForm, resultLabels, resultLength, resultRefusal, ResultWork,
} from "../src/result.ts";
import { decodeResultWith, encodeObservationWith, loweredResult, RESULT_LIMITS } from "../src/internal/result.ts";
import { INSPECT } from "./calls-fixture.ts";
import { graphOf } from "./restrictions-helpers.ts";
import { OK_T, qValue, standalone } from "./policy-fixture.ts";
import { rec } from "./hand.ts";
import { x } from "./calls-fixture.ts";
import { value } from "./observed-fixture.ts";
import {
  answerItem, ar, candidatesItem, catalog, clean, envelope, exposer, hex, INSPECT_PARENT, int, pair, refusalItem, sha, tx, unhex,
  type HandField,
} from "./result-fixture.ts";

const observe = (g: ProgramGraph, args: [string, Value][], labels: string[], candidates: string[] = [], level: "answer" | "candidates" = "candidates") =>
  runProgramObserved(g, args, labels, level, null, [], [], [], () => true, candidates);
const observed = (r: ObservedResult): Observation => {
  assert.ok(r.ok, `observed run succeeds: ${r.ok ? "" : `${r.reason} ${JSON.stringify(r.site)}`}`);
  return r.observation;
};
const itemOf = (r: PortableResult) => hex(resultBytes(r));
const decoded = (h: string | Uint8Array, expected?: Uint8Array, meter?: ResultWork) => {
  const d = decodeResult(typeof h === "string" ? unhex(h) : h, expected, meter);
  assert.ok(d.ok, `decodes: ${d.ok ? "" : d.reason}`);
  return d.result;
};
const lim = (o: Partial<typeof RESULT_LIMITS>) => loweredResult({ ...RESULT_LIMITS, ...o });

// §3's synthetic labels: v through the call, s designated.
const V_T = ar("0d", rec(["question", "02"], ["verdict", "00"]));
const W_T = ar("0d", rec(["question", "02"], ["verdict", "00"], ["witness", "02"]));
const V_ROWS = ar(ar(tx("z"), "f5"));
const W_ROWS = ar(ar(tx("z"), "f5", tx("J")), ar(tx("z"), "f5", tx("K")));
const BEFORE = candidatesItem([["v", V_T, V_ROWS]], [["s", W_T, W_ROWS]]);
const SYNTH = exposer([["v", V_T], ["s", W_T]]);
const before = () => observed(observe(SYNTH, [["p0", value(standalone(V_T, V_ROWS))], ["p1", value(standalone(W_T, W_ROWS))]], ["v"], ["s"]));

// ---------------------------------------------------------------------------------------------
// Ownership and handles

describe("host arguments, ownership and handles", () => {
  test("an offset Buffer, a shadowed view, shared storage and a digest sharing the input's buffer: the result owns its snapshot", () => {
    const item = unhex(BEFORE);
    const digest = unhex(sha(BEFORE));
    // Offset inside a larger Buffer.
    const slab = Buffer.alloc(item.length + 100, 0xa5);
    slab.set(item, 50);
    const r1 = decoded(slab.subarray(50, 50 + item.length));
    slab.fill(0);
    assert.equal(itemOf(r1), clean(BEFORE));
    // Shadowed length, offset and buffer: the intrinsic extent decides.
    const shadow = unhex(BEFORE);
    Object.defineProperty(shadow, "length", { value: 3 });
    Object.defineProperty(shadow, "byteOffset", { value: 7 });
    Object.defineProperty(shadow, "buffer", { value: new ArrayBuffer(2) });
    assert.equal(itemOf(decoded(shadow)), clean(BEFORE));
    class Sly extends Uint8Array {
      override get length(): number { throw new Error("a caller getter ran"); }
    }
    const sly = new Sly(unhex(BEFORE));
    assert.equal(itemOf(decoded(sly)), clean(BEFORE));
    // Shared storage holding the item and then its digest.
    const sab = new SharedArrayBuffer(item.length + 32);
    const both = new Uint8Array(sab);
    both.set(item, 0);
    both.set(digest, item.length);
    const r2 = decoded(new Uint8Array(sab, 0, item.length), new Uint8Array(sab, item.length, 32));
    both.fill(0);
    assert.deepEqual([itemOf(r2), hex(resultDigest(r2))], [clean(BEFORE), sha(BEFORE)]);
    // The digest view overlapping the input's own bytes: snapshotted before either is read.
    const overlap = Buffer.alloc(item.length);
    overlap.set(item);
    const d = decodeResult(overlap, overlap.subarray(0, 32));
    assert.deepEqual(d, { ok: false, reason: "address-mismatch" });
    // A caller's later edit of either view changes nothing.
    const input = unhex(BEFORE);
    const want = unhex(sha(BEFORE));
    const r3 = decoded(input, want);
    input.fill(0);
    want.fill(0);
    assert.deepEqual([itemOf(r3), hex(resultDigest(r3))], [clean(BEFORE), sha(BEFORE)]);
  });
  test("detached, proxied and other non-Uint8Array inputs and digests throw TypeError; a digest of 31 or 33 octets too", () => {
    const detach = (u: Uint8Array) => { structuredClone(u.buffer, { transfer: [u.buffer as ArrayBuffer] }); return u; };
    const good = () => unhex(BEFORE);
    const bad: unknown[] = [detach(good()), new Proxy(good(), {}), Array.from(good()), good().buffer, new DataView(good().buffer), BEFORE, null];
    for (const b of bad) assert.throws(() => decodeResult(b as Uint8Array), TypeError);
    for (const e of [detach(unhex(sha(BEFORE))), new Uint8Array(0), new Uint8Array(31), new Uint8Array(33), new Proxy(new Uint8Array(32), {}),
      Array.from(new Uint8Array(32)), new Uint8Array(32).buffer, null, sha(BEFORE)]) {
      assert.throws(() => decodeResult(good(), e as Uint8Array), TypeError);
    }
    // Host arguments before the octet ceiling: an oversized input with a bad digest is TypeError.
    const big = new Uint8Array(RESULT_LIMITS.octets + 1);
    assert.throws(() => decodeResult(big, new Uint8Array(31)), TypeError);
    const m = new ResultWork();
    assert.throws(() => decodeResult(big, undefined, m), ExecutionLimit);
    assert.deepEqual([m.inputOctets, m.value.work.copied, m.value.work.framed], [0, 0, 0], "bounded before copying");
  });
  test("forged meters and handles throw TypeError; bad positions throw RangeError; inspection returns copies", () => {
    for (const meter of [new ValueWork(), {}, new Proxy(new ResultWork(), {}), new Work()]) {
      assert.throws(() => decodeResult(unhex(BEFORE), undefined, meter as ResultWork), TypeError);
      assert.throws(() => encodeObservation(before(), meter as ResultWork), TypeError);
    }
    assert.throws(() => new ResultWork({} as ValueWork), TypeError);
    assert.throws(() => new ResultWork(new Proxy(new ValueWork(), {})), TypeError);
    const r = decoded(BEFORE);
    const fakes: unknown[] = [{}, null, new Proxy(r, {}), Object.create(PortableResult.prototype), before()];
    for (const f of fakes) {
      assert.equal(isPortableResult(f), false);
      for (const inspect of [resultForm, resultBytes, resultDigest, resultLength, resultRefusal, projectResult]) {
        assert.throws(() => (inspect as (x: unknown) => unknown)(f), TypeError);
      }
      assert.throws(() => resultFields(f as PortableResult, "answer"), TypeError);
    }
    assert.throws(() => new (PortableResult as unknown as new (...a: unknown[]) => unknown)(), TypeError);
    for (const o of [null, {}, r, new Proxy(before(), {})]) assert.throws(() => encodeObservation(o as Observation), TypeError);
    // Positions and records.
    for (const i of [-1, 1, 0.5, Number.NaN, Infinity]) assert.throws(() => resultField(r, "answer", i), RangeError);
    assert.throws(() => resultField(r, "answer", "0" as unknown as number), RangeError);
    assert.throws(() => resultField(r, "other" as "answer", 0), TypeError);
    assert.throws(() => resultRefusal(r), TypeError);
    const a = projectResult(r);
    assert.throws(() => resultFields(a, "candidates"), TypeError);
    const refusal = decoded(refusalItem("incomplete", [["instructions", 0], ["instructions", 2]]));
    for (const rec of ["answer", "candidates"] as const) assert.throws(() => resultFields(refusal, rec), TypeError);
    // Copies.
    const bytes = resultBytes(r);
    bytes.fill(0);
    const dg = resultDigest(r);
    dg.fill(0);
    const labels = resultLabels(r, "answer");
    labels.push("x");
    const site = resultRefusal(refusal);
    (site.site as unknown as unknown[][])[0]![1] = 9n;
    (site.site as unknown as unknown[]).push(["slots", 0n]);
    assert.deepEqual([itemOf(r), hex(resultDigest(r)), resultLabels(r, "answer")], [clean(BEFORE), sha(BEFORE), ["v"]]);
    assert.deepEqual(resultRefusal(refusal).site, [["instructions", 0n], ["instructions", 2n]]);
    assert.deepEqual(Object.keys(r), []);
    assert.ok(Object.isFrozen(r));
    assert.deepEqual(Object.getOwnPropertyNames(resultField(r, "candidates", 0)).sort(), ["label", "value"]);
  });
  test("direct pair helpers keep checked bytes private and require restricted framing", () => {
    const t = ar("0d", rec(["id", "05"]));
    const rows = ar(ar("4101"));
    const bytes = Buffer.from(pair([["a", t, rows]]), "hex");
    const meter = new ValueWork();
    const checked = readResultRecord(bytes, 0, 1, 1, meter, () => {});
    assert.ok(checked);
    bytes.fill(0);
    const fields = [...checked.fields];
    // A caller's map method could otherwise capture its callback's private return value.
    Object.defineProperty(fields, "map", { value() { throw new Error("called the sender's map"); } });
    const sent = writeResultRecords(new Uint8Array(), [fields], 128, meter);
    assert.equal(hex(sent.bytes), pair([["a", t, rows]]));
    assert.equal(hex(encodeValuePair(fields[0]!.value).bytes), ar(t, rows));
    const bad = unhex(pair([["a", t, ar(ar("580101"))]])); // nonminimal byte string length
    assert.equal(readResultRecord(bad, 0, 1, 1, meter, () => {}), null);
  });
  test("a shadowed budget cannot call out or divert charges", () => {
    const v = new ValueWork();
    const work = v.work;
    Object.defineProperty(v, "work", { get() { throw new Error("called a host getter"); } });
    const m = new ResultWork(v);
    const sent = encodeObservation(before(), m);
    const received = decoded(resultBytes(sent), resultDigest(sent), m);
    projectResult(received, m);
    assert.equal(work.hashed, 137 + 137 + 76);
    assert.equal(m.toJSON().work.hashed, work.hashed);
  });
  test("private encoders and decoders cannot raise a ceiling", () => {
    const limits = { ...RESULT_LIMITS, fields: 65 };
    assert.throws(() => encodeObservationWith(before(), new ResultWork(), limits), TypeError);
    assert.throws(() => decodeResultWith(unhex(BEFORE), undefined, new ResultWork(), limits), TypeError);
  });
  test("projection: a fresh item; the candidates are gone; the original is unchanged; only the outputs pair is copied", () => {
    for (const r of [decoded(BEFORE), encodeObservation(before())]) {
      const m = new ResultWork();
      const p = projectResult(r, m);
      // The Answer envelope is 37 octets: 85, "rhizomatic.result" (18), 02, "preview.1" (10), "answer" (7).
      const pairLength = clean(pair([["v", V_T, V_ROWS]])).length / 2;
      assert.deepEqual([resultForm(p), resultLength(p), m.value.work.copied, m.value.work.hashed, m.outputOctets], [
        "answer", 37 + pairLength, pairLength, 37 + pairLength, 37 + pairLength,
      ]);
      assert.equal(itemOf(p), answerItem([["v", V_T, V_ROWS]]));
      assert.throws(() => resultFields(p, "candidates"), TypeError);
      assert.equal(projectResult(p), p, "never upgraded, the Answer projects to itself");
      assert.deepEqual([resultForm(r), itemOf(r)], ["candidates", clean(BEFORE)]);
      const bytes = resultBytes(p);
      assert.equal(bytes.buffer.byteLength, bytes.length);
    }
  });
  test("one meter across decoding, encoding and projection: every counter shown", () => {
    const m = new ResultWork();
    decoded(BEFORE, unhex(sha(BEFORE)), m);
    // 137 octets, including a 41-octet envelope. Each pair also has its own framing pass.
    assert.deepEqual(m.toJSON().work, { ...m.toJSON().work, framed: 137 + (137 - 41), copied: 137 + 32, hashed: 137 });
    assert.deepEqual([m.decodings, m.inputOctets, m.fields, m.siteSteps, m.labelComparisons], [1, 137, 2, 0, 1]);
    const o = before();
    const r = encodeObservation(o, m);
    assert.deepEqual([m.encodings, m.outputOctets, m.fields, m.labelComparisons, m.value.work.hashed], [1, 137, 4, 2, 274]);
    projectResult(r, m);
    assert.deepEqual([m.projections, m.outputOctets, m.value.work.hashed], [1, 137 + 76, 274 + 76]);
    const refusalItemHex = refusalItem("incomplete", [["instructions", 0], ["instructions", 2]]);
    decoded(refusalItemHex, undefined, m);
    assert.deepEqual([m.decodings, m.siteSteps, m.inputOctets], [2, 2, 137 + 80]);
    // Typed work is on the ValueWork: the payload nodes of both received records, then of the written ones.
    assert.ok(m.value.valueNodes > 0 && m.value.typeNodes > 0);
  });
  test("sorting labels: at most f·⌈log₂(f+1)⌉ comparisons plus one per neighbouring pair and the merge", () => {
    const labels = Array.from({ length: 64 }, (_, i) => `f${String((i * 37) % 64).padStart(2, "0")}`);
    const g = exposer(labels.map((l) => [l, OK_T]));
    const args = labels.map((_, i): [string, Value] => [`p${i}`, value(standalone(OK_T, ar()))]);
    const m = new ResultWork();
    const r = encodeObservation(observed(observe(g, args, labels.slice(0, 32), labels.slice(32))), m);
    const bound = (f: number) => f * Math.ceil(Math.log2(f + 1)) + (f - 1);
    assert.ok(m.labelComparisons <= 2 * bound(32) + 64, `${m.labelComparisons}`);
    assert.deepEqual(resultLabels(r, "answer"), labels.slice(0, 32).sort());
    const d = new ResultWork();
    decoded(resultBytes(r), undefined, d);
    // Received: 31 + 31 neighbouring pairs and a merge of at most 63 steps.
    assert.ok(d.labelComparisons >= 62 && d.labelComparisons <= 62 + 63, `${d.labelComparisons}`);
  });
});

// ---------------------------------------------------------------------------------------------
// Ceilings

/** Set(Tuple(List(Bool))) with one row holding a list of n Bools. Type nodes 4, payload nodes 3 + n. */
const LIST_T = ar("0d", ar("0f", ar(ar("0c", "00"))));
const listRows = (n: number) => ar(ar(ar(...Array.from({ length: n }, (_, i) => (i % 2 === 0 ? "f5" : "f4")))));
/** Set(Tuple(List^k(Bool))): levels in a pair are 1 (record) + 1 (set) + 1 (tuple) + k + 1 (Bool) = k + 4. */
const deepT = (k: number) => {
  let t = "00";
  for (let i = 0; i < k; i += 1) t = ar("0c", t);
  return ar("0d", ar("0f", ar(t)));
};
const okFields = (prefix: string, n: number): HandField[] => Array.from({ length: n }, (_, i) => [`${prefix}${String(i).padStart(2, "0")}`, OK_T, ar()]);

describe("ceilings when decoding", () => {
  test("octets: the whole item, envelope included; fits at its length, stops one below without copying", () => {
    const n = unhex(BEFORE).length;
    assert.ok(decodeResultWith(unhex(BEFORE), undefined, new ResultWork(), lim({ octets: n })).ok);
    const m = new ResultWork();
    assert.throws(() => decodeResultWith(unhex(BEFORE), undefined, m, lim({ octets: n - 1 })), ExecutionLimit);
    assert.deepEqual([m.value.work.copied, m.value.work.framed], [0, 0]);
    // A huge declared length on a short input: framing refuses before any allocation.
    const huge = envelope(5, "answer").slice(0, -tx("answer").length) + "7b" + "00000000ffffffff" + "61";
    assert.deepEqual(decodeResult(unhex(huge)), { ok: false, reason: "invalid-encoding" });
  });
  test("fields: 64 across both records fit; 65 stop, in outputs alone or split 40 and 25", () => {
    assert.ok(decodeResult(unhex(answerItem(okFields("a", 64)))).ok);
    assert.throws(() => decodeResult(unhex(answerItem(okFields("a", 65)))), ExecutionLimit);
    assert.ok(decodeResult(unhex(candidatesItem(okFields("a", 40), okFields("c", 24)))).ok);
    assert.throws(() => decodeResult(unhex(candidatesItem(okFields("a", 40), okFields("c", 25)))), ExecutionLimit);
    assert.throws(() => decodeResult(unhex(candidatesItem(okFields("a", 1), okFields("c", 64)))), ExecutionLimit);
    // Under another generation the field count is never examined.
    const g3 = candidatesItem(okFields("a", 40), okFields("c", 25)).replace("7402697072", "7403697072");
    assert.deepEqual(decodeResult(unhex(g3)), { ok: false, reason: "unsupported" });
  });
  test("steps: 1,024 fit, 1,025 stop, and under generation 3 the 1,025 steps are unsupported", () => {
    const site = (k: number) => Array.from({ length: k }, (_, i) => ["instructions", i] as const);
    assert.ok(decodeResult(unhex(refusalItem("incomplete", site(1024)))).ok);
    assert.throws(() => decodeResult(unhex(refusalItem("incomplete", site(1025)))), ExecutionLimit);
    const g3 = refusalItem("incomplete", site(1025)).replace("7402697072", "7403697072");
    assert.deepEqual(decodeResult(unhex(g3)), { ok: false, reason: "unsupported" });
    const p2 = refusalItem("incomplete", site(1025)).replace(tx("preview.1"), tx("preview.2"));
    assert.deepEqual(decodeResult(unhex(p2)), { ok: false, reason: "unsupported" });
    // A late framing fault under a wrong profile: framing first.
    assert.deepEqual(decodeResult(unhex(p2).subarray(0, unhex(p2).length - 1)), { ok: false, reason: "invalid-encoding" });
  });
  test("levels: 128 in a pair fit (124 lists), 129 stop, in either record", () => {
    assert.ok(decodeResult(unhex(answerItem([["d", deepT(124), ar()]]))).ok);
    assert.throws(() => decodeResult(unhex(answerItem([["d", deepT(125), ar()]]))), ExecutionLimit);
    assert.ok(decodeResult(unhex(candidatesItem([["a", OK_T, ar()]], [["d", deepT(124), ar()]]))).ok);
    assert.throws(() => decodeResult(unhex(candidatesItem([["a", OK_T, ar()]], [["d", deepT(125), ar()]]))), ExecutionLimit);
  });
  test("nodes: two lists of 32,760 cost exactly 65,536 per pair; one more Bool stops; each record has its own allowance", () => {
    // 2 (outer record) + 2 × (4 type + 3 containers + 32,760) = 65,536.
    const fit = [["a", LIST_T, listRows(32_760)], ["b", LIST_T, listRows(32_760)]] as const;
    const over = [["a", LIST_T, listRows(32_760)], ["b", LIST_T, listRows(32_761)]] as const;
    assert.ok(decodeResult(unhex(answerItem(fit))).ok);
    assert.throws(() => decodeResult(unhex(answerItem(over))), ExecutionLimit);
    const both = candidatesItem(fit, [["c", LIST_T, listRows(32_760)], ["d", LIST_T, listRows(32_760)]]);
    assert.ok(decodeResult(unhex(both)).ok, "each pair gets 65,536");
    assert.throws(() => decodeResult(unhex(candidatesItem(fit, [["c", LIST_T, listRows(32_760)], ["d", LIST_T, listRows(32_761)]]))), ExecutionLimit);
    // The same field once in each record: one allowance per pair, nothing shared.
    assert.ok(decodeResult(unhex(candidatesItem([["a", LIST_T, listRows(32_760)]], [["c", LIST_T, listRows(32_760)]]))).ok);
  });
  test("fractions: one budget across both records and with any earlier use of the Work", () => {
    // Each Number costs width(n) × width(d): 2^4088 is 512 octets, 2^8184 + 1 is 1,024, so 524,288 each.
    const N_T = ar("0d", rec(["x", "01"]));
    const d = 2n ** 8184n + 1n;
    const row = (n: bigint) => ar(ar(ar(int(n), int(d))));
    assert.equal(512 * 1024 * 2, FRACTION_BUDGET);
    const fits = candidatesItem([["a", N_T, row(2n ** 4088n)]], [["b", N_T, row(2n ** 4088n)]]);
    const over = candidatesItem([["a", N_T, row(2n ** 4088n)]], [["b", N_T, row(2n ** 4096n)]]);
    const m = new ResultWork();
    assert.ok(decodeResult(unhex(fits), undefined, m).ok);
    assert.equal(m.value.work.fractions, FRACTION_BUDGET);
    assert.throws(() => decodeResult(unhex(over)), ExecutionLimit, "513 × 1,024 in the second record crosses");
    // A reused Work keeps its landed behaviour: the budget is already spent.
    assert.throws(() => decodeResult(unhex(answerItem([["a", N_T, row(3n)]])), undefined, m), ExecutionLimit);
    assert.ok(decodeResult(unhex(answerItem([["a", N_T, row(3n)]])), undefined, new ResultWork()).ok);
  });
});

describe("ceilings when encoding; the observation stays usable", () => {
  const listArgs = (sizes: number[]) => sizes.map((n, i): [string, Value] => [`p${i}`, value(standalone(LIST_T, listRows(n)))]);
  test("a shared fraction counts under both labels before writing either record", () => {
    const ty = ar("0d", rec(["x", "01"]));
    const g = exposer([["a", ty], ["b", ty]], { 1: 0 });
    const run = (n: bigint, both: boolean) => {
      const v = value(standalone(ty, ar(ar(ar(int(n), int(2n ** 8184n + 1n))))));
      return observed(observe(g, [["p0", v], ["p1", v]], both ? ["a", "b"] : ["a"], both ? [] : ["b"]));
    };
    for (const both of [false, true]) {
      // 512 × 1,024 twice fits, 513 × 1,024 twice crosses even when the field is measured once.
      const fit = encodeObservation(run(2n ** 4088n, both));
      const reader = new ResultWork();
      assert.ok(decodeResult(resultBytes(fit), resultDigest(fit), reader).ok);
      assert.equal(reader.value.work.fractions, FRACTION_BUDGET);
      const over = run(2n ** 4096n, both);
      const m = new ResultWork();
      assert.throws(() => encodeObservation(over, m), /fraction check exceeds/);
      assert.deepEqual([m.outputOctets, m.value.valueNodes, m.value.work.hashed], [0, 0, 0]);
      assert.equal(observationFields(over, "answer"), both ? 2 : 1);
    }
  });
  test("nodes: 65,536 per pair fit, one more Bool stops; four fields split across records each fit; a shared field counts per appearance", () => {
    const g = exposer([["a", LIST_T], ["b", LIST_T], ["c", LIST_T], ["d", LIST_T]]);
    const fit = observed(observe(g, listArgs([32_760, 32_760, 32_760, 32_760]), ["a", "b"], ["c", "d"]));
    const r = encodeObservation(fit);
    assert.equal(itemOf(r), candidatesItem([["a", LIST_T, listRows(32_760)], ["b", LIST_T, listRows(32_760)]],
      [["c", LIST_T, listRows(32_760)], ["d", LIST_T, listRows(32_760)]]));
    const over = observed(observe(g, listArgs([32_760, 32_760, 32_760, 32_761]), ["a", "b"], ["c", "d"]));
    const m = new ResultWork();
    assert.throws(() => encodeObservation(over, m), ExecutionLimit);
    assert.deepEqual([m.outputOctets, m.value.work.hashed, m.value.valueNodes], [0, 0, 0], "nothing written");
    assert.equal(observationFields(over, "candidates"), 2);
    assert.equal(compareObservations(over, over, "candidates"), "equal");
    assert.ok(encodeObservation(observed(observe(g, listArgs([32_760, 32_760, 32_760, 32_761]), ["a", "b"], ["c"]))));
    // One Value under two labels: 2 + 2 × 32,767 = 65,536 fits; with 32,761 it stops.
    const shared = exposer([["g", OK_T], ["a", LIST_T], ["b", LIST_T]], { 2: 1 });
    const sargs = (n: number): [string, Value][] => [["p0", value(standalone(OK_T, ar()))], ["p1", value(standalone(LIST_T, listRows(n)))], ["p2", value(standalone(LIST_T, ar()))]];
    const one = observed(observe(shared, sargs(32_760), ["a", "b"], [], "answer"));
    assert.equal(itemOf(encodeObservation(one)), answerItem([["a", LIST_T, listRows(32_760)], ["b", LIST_T, listRows(32_760)]]));
    assert.throws(() => encodeObservation(observed(observe(shared, sargs(32_761), ["a", "b"], [], "answer"))), ExecutionLimit);
  });
  test("levels: a field of 127 levels fits a pair of 128; a field of 128 levels stops", () => {
    // deepT(k) has k + 3 levels on its own.
    for (const [k, fits] of [[124, true], [125, false]] as const) {
      const g = exposer([["d", deepT(k)]]);
      const o = observed(observe(g, [["p0", value(standalone(deepT(k), ar()))]], ["d"], [], "answer"));
      if (fits) assert.equal(itemOf(encodeObservation(o)), answerItem([["d", deepT(k), ar()]]));
      else assert.throws(() => encodeObservation(o), ExecutionLimit);
    }
  });
  test("octets: the whole item with its envelope; a field repeated under many labels stops before anything is written", () => {
    const o = before();
    const n = unhex(BEFORE).length;
    assert.equal(itemOf(encodeObservationWith(o, new ResultWork(), lim({ octets: n }))), clean(BEFORE));
    // The two pairs alone are 96 octets; the envelope makes 137.
    const m = new ResultWork();
    assert.throws(() => encodeObservationWith(o, m, lim({ octets: n - 1 })), ExecutionLimit);
    assert.deepEqual([m.outputOctets, m.value.valueNodes], [0, 0]);
    // A refusal too: 80 octets.
    const inspectRefusal = runProgramObserved(graphOf(INSPECT_PARENT, [INSPECT]), [["keys", value(qValue([x]))]], ["queue"], "answer", null,
      [catalog([], { pointers: "withhold" })], [["evidence", [0]]], [], () => true, []);
    assert.ok(!inspectRefusal.ok);
    assert.equal(resultLength(encodeObservationWith(inspectRefusal.observation, new ResultWork(), lim({ octets: 80 }))), 80);
    assert.throws(() => encodeObservationWith(inspectRefusal.observation, new ResultWork(), lim({ octets: 79 })), ExecutionLimit);
    // 17 labels sharing one field of about 4 KB under a 40,000-octet ceiling.
    const TEXT_T = ar("0d", rec(["t", "02"]));
    const labels = ["g", ...Array.from({ length: 17 }, (_, i) => `l${String(i).padStart(2, "0")}`)];
    const g = exposer(labels.map((l, i) => [l, i === 0 ? OK_T : TEXT_T]), Object.fromEntries(labels.map((_, i) => [i, i === 0 ? 0 : 1])));
    const args = labels.map((_, i): [string, Value] => [`p${i}`, value(i === 0 ? standalone(OK_T, ar()) : standalone(TEXT_T, ar(ar(tx("y".repeat(4000))))))]);
    const big = observed(observe(g, args, labels.slice(1), [], "answer"));
    const mb = new ResultWork();
    assert.throws(() => encodeObservationWith(big, mb, lim({ octets: 40_000 })), ExecutionLimit);
    assert.deepEqual([mb.outputOctets, mb.value.valueNodes, mb.value.work.hashed], [0, 0, 0]);
    assert.equal(resultFields(encodeObservation(big), "answer"), 17);
  });
  test("fields: 64 across both records fit; a lowered allowance of 63 stops; steps: a lowered allowance of 1 stops a two-step site", () => {
    const labels = Array.from({ length: 64 }, (_, i) => `f${String(i).padStart(2, "0")}`);
    const g = exposer(labels.map((l) => [l, OK_T]));
    const args = labels.map((_, i): [string, Value] => [`p${i}`, value(standalone(OK_T, ar()))]);
    const o = observed(observe(g, args, labels.slice(0, 40), labels.slice(40)));
    assert.equal(resultFields(encodeObservation(o), "candidates"), 24);
    assert.throws(() => encodeObservationWith(o, new ResultWork(), lim({ fields: 63 })), ExecutionLimit);
    const refusal = runProgramObserved(graphOf(INSPECT_PARENT, [INSPECT]), [["keys", value(qValue([x]))]], ["queue"], "answer", null,
      [catalog([], { pointers: "withhold" })], [["evidence", [0]]], [], () => true, []);
    assert.ok(!refusal.ok);
    assert.throws(() => encodeObservationWith(refusal.observation, new ResultWork(), lim({ steps: 1 })), ExecutionLimit);
    assert.equal(resultLength(encodeObservationWith(refusal.observation, new ResultWork(), lim({ steps: 2 }))), 80);
  });
});
