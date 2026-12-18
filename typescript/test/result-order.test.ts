// Slice 4.2 (docs/alg2/4-2-result-bytes.md), evidence 3 and 4: result bytes §7 (which order
// survives?) and §8 (which declaration refused?), with the label, type and site cases of the
// brief. Every expected item is assembled by the hand encoder of ./result-fixture.ts; each wire
// order below is written out by hand from the UTF-8 octets of its labels, and each site verdict
// from the table of 12 §1, before any witness call.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { type Value } from "../src/value.ts";
import { checkProgram, runProgramObserved, type ContextColumn, type Decision, type ObservedResult, type ProgramGraph, type ProgramPlan } from "../src/program.ts";
import { compareObservations, observationLabels, type Observation } from "../src/observation.ts";
import {
  decodeResult, encodeObservation, projectResult, resultBytes, resultDigest, resultLabels, resultLength, resultRefusal, type PortableResult,
} from "../src/result.ts";
import { INSPECT } from "./calls-fixture.ts";
import { graphOf } from "./restrictions-helpers.ts";
import { OK_T, qValue, standalone } from "./policy-fixture.ts";
import { rec } from "./hand.ts";
import { x } from "./calls-fixture.ts";
import { value } from "./observed-fixture.ts";
import {
  answerItem, ar, bs, candidatesItem, catalog, clean, envelope, exposer, INSPECT_PARENT, INSPECT_TWINNED, hd, hex, int, measure, pair, refusalItem, sha, tx, unhex,
  type HandField,
} from "./result-fixture.ts";


const itemOf = (r: PortableResult) => hex(resultBytes(r));
const observe = (p: ProgramPlan | ProgramGraph, o: {
  args?: [string, Value][]; labels?: readonly string[]; candidates?: readonly string[]; level?: "answer" | "candidates";
  table?: ContextColumn[]; bind?: [string, number[]][]; decide?: (d: Decision) => boolean | undefined;
} = {}): ObservedResult =>
  runProgramObserved(p, o.args ?? [], o.labels ?? [], o.level ?? "candidates", null, o.table ?? [], o.bind ?? [], [], o.decide ?? (() => true),
    o.candidates ?? []);
const observed = (r: ObservedResult): Observation => {
  assert.ok(r.ok, `observed run succeeds: ${r.ok ? "" : `${r.reason} ${JSON.stringify(r.site)}`}`);
  return r.observation;
};
function sent(o: Observation, h: string): PortableResult {
  const r = encodeObservation(o);
  assert.deepEqual([itemOf(r), resultLength(r), hex(resultDigest(r))], [clean(h), unhex(h).length, sha(h)]);
  const d = decodeResult(unhex(h), unhex(sha(h)));
  assert.ok(d.ok, `decodes: ${d.ok ? "" : d.reason}`);
  assert.equal(itemOf(d.result), clean(h));
  return r;
}
const refuse = (h: string) => {
  const d = decodeResult(unhex(h));
  return d.ok ? "ok" : d.reason;
};
const permutations = <T>(xs: readonly T[]): T[][] =>
  xs.length <= 1 ? [xs.slice()] : xs.flatMap((v, i) => permutations([...xs.slice(0, i), ...xs.slice(i + 1)]).map((p) => [v, ...p]));

// ---------------------------------------------------------------------------------------------
// §7 Which order survives?

const U10000 = "\u{10000}";
const UE000 = "";
const ROWS: Record<string, string> = {
  [U10000]: ar(ar("f4"), ar("f5")),
  z: ar(ar("f5")),
  [UE000]: ar(),
  aa: ar(ar("f4")),
};
const DECLARED = [U10000, "z", UE000, "aa"];
// By hand: aa = 61 61, z = 7a, U+E000 = ee 80 80, U+10000 = f0 90 80 80.
const WIRE = ["aa", "z", UE000, U10000];
const fieldOf = (label: string): HandField => [label, OK_T, ROWS[label]!];
/** The item with the fields written in exactly the given order, no sorting. */
const inOrder = (labels: readonly string[], payloadOf: (l: string) => string = (l) => ROWS[l]!) =>
  envelope(5, "answer") + ar(ar("0e", ar(...labels.map((l) => ar(tx(l), OK_T)))), ar(...labels.map(payloadOf)));
const FOUR = inOrder(WIRE);

describe("result bytes §7: which order survives?", () => {
  test("by hand: aa, z, U+E000, U+10000; 112 octets", () => {
    assert.deepEqual(WIRE.map((l) => Buffer.from(l).toString("hex")), ["6161", "7a", "ee8080", "f0908080"]);
    assert.equal(answerItem(DECLARED.map(fieldOf)), FOUR);
    assert.deepEqual(measure(FOUR), [112, "9f64df20444e76e90f9e73716db89bc2fdd15c13bd14522f10bd922b894933dd"]);
  });
  test("every declaration order and every selection order sends the same 112 octets", () => {
    const sel = DECLARED.slice().reverse();
    for (const declared of permutations(DECLARED)) {
      const g = exposer(declared.map((l) => [l, OK_T]));
      const args = declared.map((l, i): [string, Value] => [`p${i}`, value(standalone(OK_T, ROWS[l]!))]);
      for (const labels of [sel, declared, permutations(DECLARED)[7]!]) {
        const o = observed(observe(g, { args, labels, level: "answer" }));
        assert.deepEqual(observationLabels(o, "answer"), declared, "the local observation keeps declaration order");
        const r = sent(o, FOUR);
        assert.deepEqual(resultLabels(r, "answer"), WIRE);
      }
    }
  });
  test("shorter encoded text first, UTF-16 order or declaration order: invalid-result even with the payloads moved", () => {
    const byLength = ["z", "aa", UE000, U10000];
    const utf16 = ["aa", "z", U10000, UE000];
    for (const order of [byLength, utf16, DECLARED, DECLARED.slice().reverse()]) {
      assert.equal(refuse(inOrder(order)), "invalid-result", order.join(","));
    }
    // Exchanging only the payloads of aa and z gives a different, well-formed answer.
    const swapped = inOrder(WIRE, (l) => ROWS[l === "aa" ? "z" : l === "z" ? "aa" : l]!);
    assert.equal(refuse(swapped), "ok");
    assert.notEqual(sha(swapped), sha(FOUR));
  });
});

// ---------------------------------------------------------------------------------------------
// Labels and types

const FEFF_A = "﻿a";
const E_ACUTE = "é";
const E_COMBINING = "é";
// By hand: __proto__ = 5f…, a = 61, ab = 61 62, e + U+0301 = 65 cc 81, é = c3 a9, U+FEFF a = ef bb bf 61.
const LABELS_WIRE = ["__proto__", "a", "ab", E_COMBINING, E_ACUTE, FEFF_A];

const TUPLE_T = ar("0d", ar("0f", ar("00", "02")));
const EMPTY_ROW_T = ar("0d", ar("0e", ar()));
const TEXT_OK_T = ar("0d", rec(["ok", "02"]));
const TARGET_T = ar("0d", rec(["x", "0a"]));
const BOOL_X_T = ar("0d", rec(["x", "00"]));
const NESTED_T = ar("0d", rec(["s", ar("0d", "02")]));
const NUMS_T = ar("0d", rec(["n", ar("0d", "01")]));
const LIST_T = ar("0d", rec(["l", ar("0c", "00")]));
const num = (n: number) => ar(int(n), "01");

describe("labels and types travel exactly", () => {
  test("U+FEFF, a prefix, two spellings of é and __proto__: distinct labels in UTF-8 order, both records", () => {
    const labels = [FEFF_A, "a", E_ACUTE, "__proto__", "ab", E_COMBINING];
    const rows = (i: number) => (i % 2 === 0 ? ar(ar("f5")) : ar());
    const g = exposer(labels.map((l) => [l, OK_T]));
    const args = labels.map((_, i): [string, Value] => [`p${i}`, value(standalone(OK_T, rows(i)))]);
    const hand = answerItem(labels.map((l, i) => [l, OK_T, rows(i)]));
    assert.equal(hand, inOrderOk(LABELS_WIRE, (l) => rows(labels.indexOf(l))));
    const r = sent(observed(observe(g, { args, labels, level: "answer" })), hand);
    assert.deepEqual(resultLabels(r, "answer"), LABELS_WIRE);
    // Split across records: the first three as answers, the rest designated.
    const c = observed(observe(g, { args, labels: labels.slice(0, 3), candidates: labels.slice(3) }));
    const hc = candidatesItem(labels.slice(0, 3).map((l, i) => [l, OK_T, rows(i)]), labels.slice(3).map((l, i) => [l, OK_T, rows(i + 3)]));
    const rc = sent(c, hc);
    assert.deepEqual([resultLabels(rc, "answer"), resultLabels(rc, "candidates")], [["a", E_ACUTE, FEFF_A], ["__proto__", "ab", E_COMBINING]]);
    assert.equal(Object.getPrototypeOf(resultLabels(rc, "candidates")), Array.prototype);
  });
  test("a tuple row, an empty record row, zero rows, Target and its scalar, nested sets, a list with repeats", () => {
    const cases: [string, string, string][] = [
      ["tuple", TUPLE_T, ar(ar("f4", tx("b")), ar("f5", tx("a")))],
      ["emptyRow", EMPTY_ROW_T, ar(ar())],
      ["noEmptyRow", EMPTY_ROW_T, ar()],
      ["zeroText", TEXT_OK_T, ar()],
      ["zeroBool", OK_T, ar()],
      ["target", TARGET_T, ar(ar(ar("00", "f5")))],
      ["scalar", BOOL_X_T, ar(ar("f5"))],
      // Typed order: {aa} < {z} and inside a row aa < z; their encoded octets order the other way.
      ["nested", NESTED_T, ar(ar(ar(tx("aa"), tx("z"))), ar(ar(tx("z"))))],
      // Typed order: −1 < 1, though 20 > 01 as octets.
      ["numbers", NUMS_T, ar(ar(ar(num(-1), num(1))))],
      ["list", LIST_T, ar(ar(ar("f5", "f5", "f4", "f5")))],
    ];
    const g = exposer(cases.map(([l, t]) => [l, t]));
    const args = cases.map(([, t, p], i): [string, Value] => [`p${i}`, value(standalone(t, p))]);
    const labels = cases.map(([l]) => l);
    const hand = candidatesItem([cases[0]!], cases.slice(1));
    const r = sent(observed(observe(g, { args, labels: [labels[0]!], candidates: labels.slice(1) })), hand);
    assert.deepEqual(resultLabels(r, "candidates"), ["emptyRow", "list", "nested", "noEmptyRow", "numbers", "scalar", "target", "zeroBool", "zeroText"]);
    // The changed empty schema and Target against its scalar give different items.
    const one = (c: [string, string, string]) => answerItem([["f", c[1], c[2]]]);
    assert.notEqual(one(cases[3]!), one(cases[4]!));
    assert.notEqual(one(cases[5]!), one(cases[6]!));
    for (const c of cases) assert.equal(refuse(one(c)), "ok", c[0]);
  });
  test("both records refuse malformed types and payloads, names and arity as invalid-result", () => {
    const good = [["a", OK_T, ar()], ["b", OK_T, ar(ar("f5"))]] as const;
    const bad: [string, string][] = [
      ["an unreduced Number", pair([["n", NUMS_T, ar(ar(ar(ar("02", "04"))))]])],
      ["a nested set out of typed order", pair([["s", NESTED_T, ar(ar(ar(tx("z"), tx("aa"))))]])],
      ["rows out of typed order", pair([["s", NESTED_T, ar(ar(ar(tx("z"))), ar(ar(tx("aa"))))]])],
      ["a row missing a field", pair([["b", OK_T, ar(ar())]])],
      ["a row with an extra field", pair([["b", OK_T, ar(ar("f5", "f5"))]])],
      ["a row of the wrong container", pair([["b", OK_T, ar(ar(ar("f5")))]])],
      ["a row that is not an array", pair([["b", OK_T, ar("f5")]])],
      ["a tuple of no types", pair([["t", ar("0d", ar("0f", ar())), ar()]])],
      ["an unknown type code", pair([["t", ar("0d", rec(["ok", "10"])), ar()]])],
      ["repeated field names in a row type", pair([["t", ar("0d", rec(["ok", "00"], ["ok", "00"])), ar()]])],
      ["descending field names in a row type", pair([["t", ar("0d", rec(["z", "00"], ["a", "00"])), ar()]])],
      ["a List of records", pair([["t", ar("0c", rec(["ok", "00"])), ar()]])],
      ["an Option relation", pair([["t", ar("0b", OK_T), ar()]])],
      ["a payload count short of the fields", ar(ar("0e", ar(ar(tx("a"), OK_T), ar(tx("b"), OK_T))), ar(ar()))],
      ["a payload count over the fields", ar(ar("0e", ar(ar(tx("a"), OK_T))), ar(ar(), ar()))],
      ["a field entry of three items", ar(ar("0e", ar(ar(tx("a"), OK_T, "00"))), ar(ar()))],
      ["a field name of Bytes", ar(ar("0e", ar(ar(bs("61"), OK_T))), ar(ar()))],
      ["descending names", ar(ar("0e", ar(ar(tx("b"), OK_T), ar(tx("a"), OK_T))), ar(ar(), ar()))],
      ["repeated names", ar(ar("0e", ar(ar(tx("a"), OK_T), ar(tx("a"), OK_T))), ar(ar(), ar()))],
      ["an empty name", ar(ar("0e", ar(ar(tx(""), OK_T))), ar(ar()))],
      ["a tuple record type", ar(ar("0f", ar(OK_T)), ar(ar()))],
      ["a pair of three items", ar(ar("0e", ar(ar(tx("a"), OK_T))), ar(ar()), ar())],
      ["a bare type", ar("0e", ar())],
      ["a record type spelled as a scalar", ar("0e", ar())],
    ];
    for (const [what, p] of bad) {
      assert.equal(refuse(envelope(5, "answer") + p), "invalid-result", `outputs: ${what}`);
      assert.equal(refuse(envelope(6, "candidates") + pair([["zz", OK_T, ar()]]) + p), "invalid-result", `candidates: ${what}`);
    }
    // Overlapping names across records, whatever the side.
    assert.equal(refuse(candidatesItem(good, [["b", OK_T, ar()]])), "invalid-result");
    assert.equal(refuse(candidatesItem([["b", OK_T, ar()]], good)), "invalid-result");
    assert.equal(refuse(candidatesItem(good, [["c", OK_T, ar()]])), "ok");
    // A missing candidate record, an empty outputs record at Candidates.
    assert.equal(refuse(envelope(6, "candidates") + pair(good) + "f6"), "invalid-result");
    assert.equal(refuse(envelope(6, "candidates") + pair([]) + pair(good)), "invalid-result");
  });
});
function inOrderOk(labels: readonly string[], payloadOf: (l: string) => string) {
  return envelope(5, "answer") + ar(ar("0e", ar(...labels.map((l) => ar(tx(l), OK_T)))), ar(...labels.map(payloadOf)));
}

// ---------------------------------------------------------------------------------------------
// §8 Which declaration refused?

const KX = () => value(qValue([x]));
const INSPECT_PLAN = (() => {
  const c = checkProgram(unhex(INSPECT));
  assert.ok(c.ok);
  return c.plan;
})();
const ITEMS = {
  call1: refusalItem("incomplete", [["instructions", 1], ["instructions", 2]]),
  call0: refusalItem("incomplete", [["instructions", 0], ["instructions", 2]]),
  param0: refusalItem("invalid-binding", [["parameters", 0]]),
  ins0: refusalItem("invalid-binding", [["instructions", 0]]),
  import0: refusalItem("unsupported", [["imports", 0]]),
  big53: refusalItem("incomplete", [["instructions", 2n ** 53n + 1n]]),
  big64: refusalItem("incomplete", [["instructions", 2n ** 64n + 3n]]),
};

describe("result bytes §8: which declaration refused?", () => {
  test("by hand: six items, the spellings of 2^53 + 1 and 2^64 + 3", () => {
    assert.deepEqual(measure(ITEMS.call1), [80, "e727ea2c8af8f60dedadb11295b0b207f7de532ea4a0cb40125b71efb31b8ea3"]);
    assert.deepEqual(measure(ITEMS.param0), [68, "e71c310f1848a69f5d6d0e4f18e477a547f435c3955c4773f86a160baebfab06"]);
    assert.deepEqual(measure(ITEMS.ins0), [70, "2c7acf6d3b08f5363e27b6293af35bf60e9dc6b18b2e7c564a31829a5d776f64"]);
    assert.deepEqual(measure(ITEMS.import0), [61, "73d0f7518ee814e0ce68566a616de3c2a87d2dcc44b461d8926bbb23e8e35ec1"]);
    assert.deepEqual(measure(ITEMS.big53), [73, "88be1deb1e0ca4bb977bfd190aa5350e8d6b42ad5a0e98b8082abd5a113397be"]);
    assert.deepEqual(measure(ITEMS.big64), [75, "2df3f8875b41b76e22a066eca821d01881f6a5252646930759a95f8a9c161110"]);
    assert.ok(ITEMS.big53.endsWith("1b0020000000000001"));
    assert.ok(ITEMS.big64.endsWith("c249010000000000000003"));
  });
  test("a second identical call: the same reason, length and last step, a different call ordinal; the two refusals differ", () => {
    const g = graphOf(INSPECT_TWINNED, [INSPECT]);
    const run = (labels: string[], level: "answer" | "candidates") => observe(g, {
      args: [["keys", KX()]], labels, level, table: [catalog([], { pointers: "withhold" })], bind: [["evidence", [0]]],
    });
    const seconds: Observation[] = [];
    const firsts: Observation[] = [];
    for (const level of ["answer", "candidates"] as const) {
      const r1 = run(["again"], level);
      const r0 = run(["queue"], level);
      assert.ok(!r1.ok && !r0.ok);
      sent(r1.observation, ITEMS.call1);
      sent(r0.observation, ITEMS.call0);
      seconds.push(r1.observation);
      firsts.push(r0.observation);
    }
    for (const level of ["answer", "candidates"] as const) {
      for (const a of seconds) for (const b of firsts) assert.equal(compareObservations(a, b, level), "different");
      for (const a of seconds) for (const b of seconds) assert.equal(compareObservations(a, b, level), "equal");
    }
    assert.notEqual(itemOf(encodeObservation(seconds[0]!)), itemOf(encodeObservation(firsts[0]!)));
    // The parent of §2 refuses with the same bytes as the twinned parent's first call.
    const p = observe(graphOf(INSPECT_PARENT, [INSPECT]), {
      args: [["keys", KX()]], labels: ["queue"], table: [catalog([], { pointers: "withhold" })], bind: [["evidence", [0]]],
    });
    assert.ok(!p.ok);
    assert.equal(itemOf(encodeObservation(p.observation)), ITEMS.call0);
  });
  test("invalid-binding at ordinal zero: a missing parameter and a denied key flow differ only in the section", () => {
    const base = { labels: ["present"], table: [catalog([], { pointers: "supply" })], bind: [["catalog", [0]]] as [string, number[]][] };
    const obs: Record<string, Observation[]> = { param: [], ins: [] };
    for (const level of ["answer", "candidates"] as const) {
      const missing = observe(INSPECT_PLAN, { ...base, level, args: [] });
      const denied = observe(INSPECT_PLAN, { ...base, level, args: [["keys", KX()]], decide: (d) => !(d.kind === "key" && d.ordinal === 0) });
      assert.ok(!missing.ok && !denied.ok);
      const a = sent(missing.observation, ITEMS.param0);
      const b = sent(denied.observation, ITEMS.ins0);
      assert.deepEqual([resultRefusal(a), resultRefusal(b)], [
        { reason: "invalid-binding", site: [["parameters", 0n]] }, { reason: "invalid-binding", site: [["instructions", 0n]] },
      ]);
      obs.param!.push(missing.observation);
      obs.ins!.push(denied.observation);
    }
    for (const level of ["answer", "candidates"] as const) {
      assert.equal(compareObservations(obs.param![0]!, obs.ins![0]!, level), "different");
      assert.equal(compareObservations(obs.param![0]!, obs.param![1]!, level), "equal");
    }
  });
  test("representation alone: an unsupported import is a result; an unknown outer profile is a decoder error", () => {
    const d = decodeResult(unhex(ITEMS.import0));
    assert.ok(d.ok);
    assert.deepEqual(resultRefusal(d.result), { reason: "unsupported", site: [["imports", 0n]] });
    assert.equal(projectResult(d.result), d.result);
    const unknown = ITEMS.import0.replace(tx("preview.1"), tx("preview.9"));
    assert.deepEqual(decodeResult(unhex(unknown)), { ok: false, reason: "unsupported" });
    assert.deepEqual(decodeResult(unhex(ITEMS.import0.replace("7402", "7403"))), { ok: false, reason: "unsupported" });
  });
  test("exact ordinals: 2^53 and 2^53 + 1, 2^64 − 1 and 2^64, 2^64 + 2 and 2^64 + 3 stay distinct", () => {
    const ords = [2n ** 53n, 2n ** 53n + 1n, 2n ** 64n - 1n, 2n ** 64n, 2n ** 64n + 2n, 2n ** 64n + 3n, 10n ** 40n];
    const items = ords.map((o) => refusalItem("incomplete", [["instructions", o]]));
    assert.equal(items[1], ITEMS.big53);
    assert.equal(items[5], ITEMS.big64);
    assert.ok(items[2]!.endsWith("1bffffffffffffffff"));
    assert.ok(items[3]!.endsWith("c249010000000000000000"));
    assert.equal(new Set(items.map(sha)).size, ords.length);
    ords.forEach((o, i) => {
      const r = decodeResult(unhex(items[i]!), unhex(sha(items[i]!)));
      assert.ok(r.ok);
      assert.deepEqual(resultRefusal(r.result).site, [["instructions", o]]);
      assert.equal(itemOf(r.result), items[i]);
    });
    // Nonminimal and leading-zero spellings are framing faults; a bignum below 2^64 likewise.
    const R = (ordinal: string) => envelope(6, "refusal") + tx("incomplete") + ar(ar(tx("instructions"), ordinal));
    assert.equal(refuse(R("1b0000000000000001")), "invalid-encoding");
    assert.equal(refuse(R("c2" + bs("00010000000000000000"))), "invalid-encoding");
    assert.equal(refuse(R("c2" + bs("ffffffffffffffff"))), "invalid-encoding");
    assert.equal(refuse(R("c3" + bs("010000000000000000"))), "invalid-result");
    assert.equal(refuse(R("3b" + "0020000000000000")), "invalid-result");
  });
});

// ---------------------------------------------------------------------------------------------
// The site table of 12 §1, every reason, legal and illegal paths

type Step = readonly [string, bigint | number];
const I = (n: number | bigint): Step => ["instructions", n];
const M = (n: number | bigint): Step => ["imports", n];
const PRM = (n: number): Step => ["parameters", n];
const SL = (n: number): Step => ["slots", n];
const O = (n: number): Step => ["outputs", n];

// Each row: the site, then the set of reasons that accept it, written from the table by hand.
const ALL = ["unsupported", "invalid-program", "invalid-binding", "identity-conflict", "incomplete", "ambiguous", "cycle"] as const;
const EXEC = ["identity-conflict", "incomplete", "ambiguous", "cycle"] as const;
const SITES: [string, readonly Step[], readonly string[]][] = [
  ["root", [], ["unsupported", "invalid-program", "invalid-binding"]],
  ["one import", [M(0)], ["unsupported", "invalid-program"]],
  ["an import chain", [M(0), M(3), M(1)], ["unsupported", "invalid-program"]],
  ["an import chain then an instruction", [M(0), M(3), I(4)], ["invalid-program"]],
  ["an import chain then an output", [M(2), O(0)], ["invalid-program"]],
  ["an import chain then a parameter", [M(2), PRM(1)], ["invalid-program"]],
  ["an import chain then a slot", [M(2), SL(0)], ["invalid-program"]],
  ["one output", [O(0)], ["invalid-program"]],
  ["one parameter", [PRM(0)], ["invalid-program", "invalid-binding"]],
  ["one slot", [SL(0)], ["invalid-program", "invalid-binding"]],
  ["one instruction", [I(0)], ["invalid-program", "invalid-binding", ...EXEC]],
  ["a call chain", [I(1), I(0), I(2)], ["invalid-binding", ...EXEC]],
  ["a call chain then a parameter", [I(1), I(0), PRM(2)], ["invalid-binding"]],
  ["a call chain then a slot", [I(1), SL(0)], ["invalid-binding"]],
  ["a call chain then an output", [I(1), O(0)], []],
  ["a call chain then an import", [I(1), M(0)], []],
  ["a wrong middle step under imports", [M(0), I(1), M(2)], []],
  ["a wrong middle step under instructions", [I(0), M(1), I(2)], []],
  ["a parameter in the middle", [I(0), PRM(1), I(2)], []],
  ["an import then an instruction then a slot", [M(0), I(1), SL(0)], []],
  ["an instruction then an import", [I(0), M(1)], []],
  ["two parameters", [PRM(0), PRM(1)], []],
  ["2^53 + 1", [I(2n ** 53n + 1n)], ["invalid-program", "invalid-binding", ...EXEC]],
  ["2^64 + 3 in a chain", [I(2n ** 64n + 3n), I(0)], ["invalid-binding", ...EXEC]],
];

describe("12 §1's site table, received", () => {
  test("every reason against legal and illegal paths, including root, chains and wrong middle steps", () => {
    for (const [what, site, accepts] of SITES) {
      for (const reason of ALL) {
        const h = refusalItem(reason, site);
        const want = accepts.includes(reason) ? "ok" : "invalid-result";
        assert.equal(refuse(h), want, `${reason} at ${what}`);
      }
    }
  });
  test("a negative ordinal is refused at every step position, for every reason", () => {
    for (const reason of ALL) {
      for (const site of [[I(-1)], [I(0), I(-1)], [I(-1), I(0)], [M(-1)], [PRM(-1)]] as Step[][]) {
        assert.equal(refuse(refusalItem(reason, site)), "invalid-result", `${reason} ${JSON.stringify(site, (_, v) => (typeof v === "bigint" ? `${v}` : v))}`);
      }
    }
    assert.ok(hd(1, 0) === "20");
  });
});
