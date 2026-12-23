import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { freshBudget } from "../src/internal/budget.ts";
import { readResultRecord, writeResultRecords } from "../src/internal/value/bytes.ts";
import { DEFAULT_LIMITS } from "../src/limits.ts";
import { compareObservations, observationFields, type Observation } from "../src/observation.ts";
import { runProgramObserved, type ProgramGraph } from "../src/program.ts";
import { ExecutionLimit } from "../src/restricted.ts";
import {
  decodeResult, encodeObservation, isPortableResult, PortableResult, projectResult, resultBytes, resultDigest, resultField, resultFields,
  resultForm, resultLabels, resultLength, resultRefusal,
} from "../src/result.ts";
import { encodeValuePair, type Value } from "../src/value.ts";
import { INSPECT, x } from "./calls-fixture.ts";
import { rec } from "./hand.ts";
import { observed } from "./helpers/programs.ts";
import { value } from "./observed-fixture.ts";
import { OK_T, qValue, standalone } from "./policy-fixture.ts";
import {
  answerItem, ar, candidatesItem, catalog, clean, envelope, exposer, hex, INSPECT_PARENT, int, pair, refusalItem, sha, tx, unhex,
  type HandField,
} from "./result-fixture.ts";
import { graphOf } from "./restrictions-helpers.ts";

const observe = (g: ProgramGraph, args: [string, Value][], labels: string[], candidates: string[] = [], level: "answer" | "candidates" = "candidates") =>
  runProgramObserved(g, args, labels, level, null, [], [], [], () => true, candidates);
const itemOf = (r: PortableResult) => hex(resultBytes(r));
const decoded = (h: string | Uint8Array, expected?: Uint8Array) => {
  const d = decodeResult(typeof h === "string" ? unhex(h) : h, expected);
  assert.ok(d.ok, `decodes: ${d.ok ? "" : d.reason}`);
  return d.result;
};

const V_T = ar("0d", rec(["question", "02"], ["verdict", "00"]));
const W_T = ar("0d", rec(["question", "02"], ["verdict", "00"], ["witness", "02"]));
const V_ROWS = ar(ar(tx("z"), "f5"));
const W_ROWS = ar(ar(tx("z"), "f5", tx("J")), ar(tx("z"), "f5", tx("K")));
const BEFORE = candidatesItem([["v", V_T, V_ROWS]], [["s", W_T, W_ROWS]]);
const SYNTH = exposer([["v", V_T], ["s", W_T]]);
const before = () => observed(observe(SYNTH, [["p0", value(standalone(V_T, V_ROWS))], ["p1", value(standalone(W_T, W_ROWS))]], ["v"], ["s"]));

describe("host arguments, ownership and handles", () => {
  test("an offset Buffer, a shadowed view, shared storage and a digest sharing the input's buffer: the result owns its snapshot", () => {
    const item = unhex(BEFORE);
    const digest = unhex(sha(BEFORE));
    const slab = Buffer.alloc(item.length + 100, 0xa5);
    slab.set(item, 50);
    const r1 = decoded(slab.subarray(50, 50 + item.length));
    slab.fill(0);
    assert.equal(itemOf(r1), clean(BEFORE));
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
    const sab = new SharedArrayBuffer(item.length + 32);
    const both = new Uint8Array(sab);
    both.set(item, 0);
    both.set(digest, item.length);
    const r2 = decoded(new Uint8Array(sab, 0, item.length), new Uint8Array(sab, item.length, 32));
    both.fill(0);
    assert.deepEqual([itemOf(r2), hex(resultDigest(r2))], [clean(BEFORE), sha(BEFORE)]);
    const overlap = Buffer.alloc(item.length);
    overlap.set(item);
    const d = decodeResult(overlap, overlap.subarray(0, 32));
    assert.deepEqual(d, { ok: false, reason: "address-mismatch" });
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
    const big = new Uint8Array(DEFAULT_LIMITS.itemOctets + 1);
    assert.throws(() => decodeResult(big, new Uint8Array(31)), TypeError);
    assert.throws(() => decodeResult(big), ExecutionLimit);
  });
  test("forged handles throw TypeError; bad positions throw RangeError; inspection returns copies", () => {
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
    for (const i of [-1, 1, 0.5, Number.NaN, Infinity]) assert.throws(() => resultField(r, "answer", i), RangeError);
    assert.throws(() => resultField(r, "answer", "0" as unknown as number), RangeError);
    assert.throws(() => resultField(r, "other" as "answer", 0), TypeError);
    assert.throws(() => resultRefusal(r), TypeError);
    const a = projectResult(r);
    assert.throws(() => resultFields(a, "candidates"), TypeError);
    const refusal = decoded(refusalItem("incomplete", [["instructions", 0], ["instructions", 2]]));
    for (const rec of ["answer", "candidates"] as const) assert.throws(() => resultFields(refusal, rec), TypeError);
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
    const checked = readResultRecord(bytes, 0, 1);
    assert.ok(checked);
    bytes.fill(0);
    const fields = [...checked.fields];
    Object.defineProperty(fields, "map", { value() { throw new Error("called the sender's map"); } });
    const sent = writeResultRecords(new Uint8Array(), [fields], freshBudget());
    assert.equal(hex(sent.bytes), pair([["a", t, rows]]));
    assert.equal(hex(encodeValuePair(fields[0]!.value).bytes), ar(t, rows));
    const bad = unhex(pair([["a", t, ar(ar("580101"))]])); // nonminimal byte string length
    assert.equal(readResultRecord(bad, 0, 1), null);
  });
  test("projection: a fresh item; the candidates are gone; the original is unchanged", () => {
    for (const r of [decoded(BEFORE), encodeObservation(before())]) {
      const p = projectResult(r);
      const pairLength = clean(pair([["v", V_T, V_ROWS]])).length / 2;
      assert.deepEqual([resultForm(p), resultLength(p)], ["answer", 37 + pairLength]);
      assert.equal(itemOf(p), answerItem([["v", V_T, V_ROWS]]));
      assert.throws(() => resultFields(p, "candidates"), TypeError);
      assert.equal(projectResult(p), p, "never upgraded, the Answer projects to itself");
      assert.deepEqual([resultForm(r), itemOf(r)], ["candidates", clean(BEFORE)]);
      const bytes = resultBytes(p);
      assert.equal(bytes.buffer.byteLength, bytes.length);
    }
  });
  test("sorting labels: 64 labels across answer and candidates round-trip in sorted order", () => {
    const labels = Array.from({ length: 64 }, (_, i) => `f${String((i * 37) % 64).padStart(2, "0")}`);
    const g = exposer(labels.map((l) => [l, OK_T]));
    const args = labels.map((_, i): [string, Value] => [`p${i}`, value(standalone(OK_T, ar()))]);
    const r = encodeObservation(observed(observe(g, args, labels.slice(0, 32), labels.slice(32))));
    assert.deepEqual(resultLabels(r, "answer"), labels.slice(0, 32).sort());
    decoded(resultBytes(r));
  });
});

const LIST_T = ar("0d", ar("0f", ar(ar("0c", "00"))));
const listRows = (n: number) => ar(ar(ar(...Array.from({ length: n }, (_, i) => (i % 2 === 0 ? "f5" : "f4")))));
const deepT = (k: number) => {
  let t = "00";
  for (let i = 0; i < k; i += 1) t = ar("0c", t);
  return ar("0d", ar("0f", ar(t)));
};
const okFields = (prefix: string, n: number): HandField[] => Array.from({ length: n }, (_, i) => [`${prefix}${String(i).padStart(2, "0")}`, OK_T, ar()]);

describe("hazards when decoding", () => {
  test("itemOctets: the whole item, envelope included; fits at its length, stops one below", () => {
    const n = unhex(BEFORE).length;
    assert.ok(decodeResult(unhex(BEFORE), undefined, { itemOctets: n }).ok);
    assert.throws(() => decodeResult(unhex(BEFORE), undefined, { itemOctets: n - 1 }), ExecutionLimit);
    const huge = envelope(5, "answer").slice(0, -tx("answer").length) + "7b" + "00000000ffffffff" + "61";
    assert.deepEqual(decodeResult(unhex(huge)), { ok: false, reason: "invalid-encoding" });
  });
  test("steps: stops on fields and refusal steps when lowered; unsupported and invalid-encoding still decide first", () => {
    const many = answerItem(okFields("a", 20));
    assert.ok(decodeResult(unhex(many)).ok);
    assert.throws(() => decodeResult(unhex(many), undefined, { steps: 5 }), ExecutionLimit);
    const g3 = candidatesItem(okFields("a", 10), okFields("c", 10)).replace("7402697072", "7403697072");
    assert.deepEqual(decodeResult(unhex(g3), undefined, { steps: 5 }), { ok: false, reason: "unsupported" });

    const site = (k: number) => Array.from({ length: k }, (_, i) => ["instructions", i] as const);
    assert.ok(decodeResult(unhex(refusalItem("incomplete", site(20)))).ok);
    assert.throws(() => decodeResult(unhex(refusalItem("incomplete", site(20))), undefined, { steps: 5 }), ExecutionLimit);
    const p2 = refusalItem("incomplete", site(20)).replace(tx("preview.1"), tx("preview.2"));
    assert.deepEqual(decodeResult(unhex(p2), undefined, { steps: 5 }), { ok: false, reason: "unsupported" });
    assert.deepEqual(decodeResult(unhex(p2).subarray(0, unhex(p2).length - 1), undefined, { steps: 5 }), { ok: false, reason: "invalid-encoding" });
  });
  test("depth: 128 in a pair fit (124 lists), 129 stop, in either record", () => {
    assert.ok(decodeResult(unhex(answerItem([["d", deepT(124), ar()]]))).ok);
    assert.throws(() => decodeResult(unhex(answerItem([["d", deepT(125), ar()]]))), ExecutionLimit);
    assert.ok(decodeResult(unhex(candidatesItem([["a", OK_T, ar()]], [["d", deepT(124), ar()]]))).ok);
    assert.throws(() => decodeResult(unhex(candidatesItem([["a", OK_T, ar()]], [["d", deepT(125), ar()]]))), ExecutionLimit);
  });
  test("valueNodes and runNodes stop when lowered and pass by default", () => {
    const h = candidatesItem([["a", LIST_T, listRows(20)]], [["c", LIST_T, listRows(20)]]);
    assert.ok(decodeResult(unhex(h)).ok);
    assert.throws(() => decodeResult(unhex(h), undefined, { valueNodes: 15 }), ExecutionLimit);
    assert.throws(() => decodeResult(unhex(h), undefined, { runNodes: 35 }), ExecutionLimit);
  });
  test("arithmetic: one budget across both records stops when lowered and passes by default", () => {
    const N_T = ar("0d", rec(["x", "01"]));
    const d = 2n ** 1024n + 1n;
    const row = (n: bigint) => ar(ar(ar(int(n), int(d))));
    const both = candidatesItem([["a", N_T, row(2n ** 512n)]], [["b", N_T, row(2n ** 512n)]]);
    assert.ok(decodeResult(unhex(both)).ok);
    assert.throws(() => decodeResult(unhex(both), undefined, { arithmetic: 10_000 }), ExecutionLimit);
    assert.ok(decodeResult(unhex(answerItem([["a", N_T, row(3n)]]))).ok);
  });
});

describe("hazards when encoding; the observation stays usable", () => {
  const listArgs = (sizes: number[]) => sizes.map((n, i): [string, Value] => [`p${i}`, value(standalone(LIST_T, listRows(n)))]);
  test("a shared fraction stops under a lowered arithmetic budget while the observation stays usable", () => {
    const ty = ar("0d", rec(["x", "01"]));
    const g = exposer([["a", ty], ["b", ty]], { 1: 0 });
    const v = value(standalone(ty, ar(ar(ar(int(2n ** 512n), int(2n ** 1024n + 1n))))));
    for (const both of [false, true]) {
      const obs = observed(observe(g, [["p0", v], ["p1", v]], both ? ["a", "b"] : ["a"], both ? [] : ["b"]));
      const fit = encodeObservation(obs);
      assert.ok(decodeResult(resultBytes(fit), resultDigest(fit)).ok);
      assert.throws(() => encodeObservation(obs, { arithmetic: 10_000 }), ExecutionLimit);
      assert.equal(observationFields(obs, "answer"), both ? 2 : 1);
    }
  });
  test("valueNodes and runNodes stop when lowered while compareObservations keeps working", () => {
    const g = exposer([["a", LIST_T], ["b", LIST_T], ["c", LIST_T], ["d", LIST_T]]);
    const obs = observed(observe(g, listArgs([20, 20, 20, 20]), ["a", "b"], ["c", "d"]));
    const r = encodeObservation(obs);
    assert.equal(itemOf(r), candidatesItem([["a", LIST_T, listRows(20)], ["b", LIST_T, listRows(20)]],
      [["c", LIST_T, listRows(20)], ["d", LIST_T, listRows(20)]]));
    assert.throws(() => encodeObservation(obs, { valueNodes: 25 }), ExecutionLimit);
    assert.throws(() => encodeObservation(obs, { runNodes: 60 }), ExecutionLimit);
    assert.equal(observationFields(obs, "candidates"), 2);
    assert.equal(compareObservations(obs, obs, "candidates"), "equal");
  });
  test("depth: a field of 127 levels fits a pair of 128; a field of 128 levels stops", () => {
    for (const [k, fits] of [[124, true], [125, false]] as const) {
      const g = exposer([["d", deepT(k)]]);
      const o = observed(observe(g, [["p0", value(standalone(deepT(k), ar()))]], ["d"], [], "answer"));
      if (fits) assert.equal(itemOf(encodeObservation(o)), answerItem([["d", deepT(k), ar()]]));
      else assert.throws(() => encodeObservation(o), ExecutionLimit);
    }
  });
  test("itemOctets: the whole item with its envelope; repeated fields stop before writing", () => {
    const o = before();
    const n = unhex(BEFORE).length;
    assert.equal(itemOf(encodeObservation(o, { itemOctets: n })), clean(BEFORE));
    assert.throws(() => encodeObservation(o, { itemOctets: n - 1 }), ExecutionLimit);
    const inspectRefusal = runProgramObserved(graphOf(INSPECT_PARENT, [INSPECT]), [["keys", value(qValue([x]))]], ["queue"], "answer", null,
      [catalog([], { pointers: "withhold" })], [["evidence", [0]]], [], () => true, []);
    assert.ok(!inspectRefusal.ok);
    assert.equal(resultLength(encodeObservation(inspectRefusal.observation, { itemOctets: 80 })), 80);
    assert.throws(() => encodeObservation(inspectRefusal.observation, { itemOctets: 79 }), ExecutionLimit);
    const TEXT_T = ar("0d", rec(["t", "02"]));
    const labels = ["g", ...Array.from({ length: 17 }, (_, i) => `l${String(i).padStart(2, "0")}`)];
    const g = exposer(labels.map((l, i) => [l, i === 0 ? OK_T : TEXT_T]), Object.fromEntries(labels.map((_, i) => [i, i === 0 ? 0 : 1])));
    const args = labels.map((_, i): [string, Value] => [`p${i}`, value(i === 0 ? standalone(OK_T, ar()) : standalone(TEXT_T, ar(ar(tx("y".repeat(4000))))))]);
    const big = observed(observe(g, args, labels.slice(1), [], "answer"));
    assert.throws(() => encodeObservation(big, { itemOctets: 40_000 }), ExecutionLimit);
    assert.equal(resultFields(encodeObservation(big), "answer"), 17);
  });
  test("steps: lowered steps stop encoding of fields and refusal steps", () => {
    const labels = Array.from({ length: 20 }, (_, i) => `f${String(i).padStart(2, "0")}`);
    const g = exposer(labels.map((l) => [l, OK_T]));
    const args = labels.map((_, i): [string, Value] => [`p${i}`, value(standalone(OK_T, ar()))]);
    const o = observed(observe(g, args, labels.slice(0, 10), labels.slice(10)));
    assert.equal(resultFields(encodeObservation(o), "candidates"), 10);
    assert.throws(() => encodeObservation(o, { steps: 5 }), ExecutionLimit);
    const refusal = runProgramObserved(graphOf(INSPECT_PARENT, [INSPECT]), [["keys", value(qValue([x]))]], ["queue"], "answer", null,
      [catalog([], { pointers: "withhold" })], [["evidence", [0]]], [], () => true, []);
    assert.ok(!refusal.ok);
    assert.throws(() => encodeObservation(refusal.observation, { steps: 1 }), ExecutionLimit);
    assert.equal(resultLength(encodeObservation(refusal.observation, { steps: 2 })), 80);
  });
});
