// Slice 3.35 (docs/alg2/3-35-source-pointers.md): ["pointer", predicate] beside ["matching", predicate]
// in one correction rule, judged on a prepared pointers(source) input beside the incoming group.
//
// Expected values come from vectors/alg2/discovery.md §§5, 8, 12, 14 and 17, spec/alg2/08-discovery.md
// §§3–5, 11 §4, 04 §2, 01 §2 and 05. Byte strings are written by hand with the encoder of ./hand.ts and
// must reproduce the §17 octet counts and digests. Row orders, indices, outcomes, witness lists and
// every count of checked and executed occurrences, predicate runs, hits, components and arithmetic
// units are derived by hand beside their assertions. Nothing is read back from the witness to form an
// expectation.

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { describe, test } from "node:test";
import { ExecutionLimit, type Target } from "../src/assertion.ts";
import { correctByRule, correctEndpoints } from "../src/correct.ts";
import { compareEndpoints, compareFollow, DemandsWork } from "../src/demands.ts";
import { runEndpoints, runFollow } from "../src/internal/decisions.ts";
import { Unimplemented } from "../src/restricted.ts";
import {
  bindRule,
  BoundRule,
  checkRule,
  CheckedRule,
  encodeValue,
  inspectJudgment,
  inspectRule,
  inspectSource,
  isSourcePointers,
  judgeRule,
  judgeWithSource,
  judgmentEntry,
  judgmentPair,
  judgmentRule,
  judgmentSite,
  judgmentSiteKind,
  judgmentSource,
  makeValue,
  prepareSource,
  RULE_LIMITS,
  RuleJudgment,
  ruleNeeds,
  rulePair,
  ruleSite,
  RuleWork,
  SourcePointers,
  sourcePointer,
  sourceRow,
  SourceWork,
  startEndpointRule,
  startRule,
  Value,
  ValueWork,
  type Binding,
  type ParameterDeclaration,
  type RuleDisposition,
  type ValueType,
} from "../src/value.ts";
import { ar, bs, HEADER_T, int, J, K, opt, pointer, POINTER_T, rec, REF_KEY_T, refKey, response, row as rowHex, tg, tx } from "./hand.ts";

// ---------------------------------------------------------------------------------------------
// Types and values

type Ty = ValueType;
const bool: Ty = { kind: "bool" };
const num: Ty = { kind: "number" };
const text: Ty = { kind: "text" };
const ref: Ty = { kind: "ref" };
const key: Ty = { kind: "key" };
const time: Ty = { kind: "time" };
const target: Ty = { kind: "target" };
const option = (of: Ty): Ty => ({ kind: "option", of });
const set = (of: Ty): Ty => ({ kind: "set", of });
const list = (of: Ty): Ty => ({ kind: "list", of });
const record = (...fields: [string, Ty][]): Ty => ({ kind: "record", fields });

const pointerTy = record(["context", option(text)], ["position", num], ["ref", ref], ["role", text], ["target", target]);
const pairTy0 = record(["source", ref], ["target", ref]);
const envTy = record(["p", pointerTy], ["pair", pairTy0]);
/** 04 §2: the pointers response row {key {ref Ref}, value Pointer} and its Set. */
const sourceRowTy = record(["key", record(["ref", ref])], ["value", pointerTy]);
const sourceTy = set(sourceRowTy);
const headerTy = record(["author", key], ["authored", option(time)], ["generation", num], ["lower", option(time)],
  ["profile", text], ["ref", ref], ["upper", option(time)]);
const keys = set(key);

function make(type: Ty, input: unknown): Value {
  const r = makeValue(type, input, new ValueWork());
  assert.ok(r.ok, "makeValue refused a test input");
  return r.value;
}
const unhex = (h: string) => Uint8Array.from(Buffer.from(h, "hex"));
const hexOf = (b: Uint8Array) => Buffer.from(b).toString("hex");
const sha = (b: Uint8Array | string) => createHash("sha256").update(typeof b === "string" ? unhex(b) : b).digest("hex");
const bytesOf = (v: Value) => hexOf(encodeValue(v).bytes);

// discovery §8 "Two roles and two paths".
const A = "6f42211d68b5711fbcf8baf97047eae2af0f1addc6fc2bca647b89c26cbe7a65";
const B = "575f58bf90fd1adfcb91679bc0df85605399e4b4b486c164c4222e034a767843";
const F = "21062aaee092a24b81ec054a41d2819704810201e0ed72af0cd34f602555cbe5";
// §5 letters are local and symbolic: any distinct addresses give the same judgments.
const sym = (byte: number) => Buffer.alloc(32, byte).toString("hex");
const D5 = sym(0xd0), E5 = sym(0xe0), F5 = sym(0xf0), N5 = sym(0x10);

const RefT = (h: string): Target => ({ kind: "ref", address: unhex(h) });
const OccT = (h: string, position: bigint): Target => ({ kind: "occurrence", address: unhex(h), position } as Target);
const EntityT = (h: string): Target => ({ kind: "entity", name: unhex(h) } as Target);
const TextT = (value: string): Target => ({ kind: "text", value });
const KeyT = (h: string): Target => ({ kind: "key", key: unhex(h) });
const NumT = (n: bigint | number, d: bigint | number = 1n): Target => ({ kind: "number", numerator: BigInt(n), denominator: BigInt(d) });
const none = { kind: "none" } as const;
const some = (value: unknown) => ({ kind: "some", value });

const pointerInput = (s: string, position: bigint | number, role: string, at: Target, context: string | null, d: bigint | number = 1n) => [
  ["context", context === null ? none : some(TextT(context))],
  ["position", NumT(position, d)],
  ["ref", RefT(s)],
  ["role", TextT(role)],
  ["target", at],
];
const ptr = (s: string, position: number, role: string, t: string, context: string | null = null) =>
  make(pointerTy, pointerInput(s, position, role, RefT(t), context));
const pairInput = (s: string, t: string) => [["source", RefT(s)], ["target", RefT(t)]];
const pair = (s: string, t: string) => make(pairTy0, pairInput(s, t));

/** One source row: the attached key {ref keyRef} and a Pointer input. */
const rowInput = (keyRef: string, p: unknown) => [["key", [["ref", RefT(keyRef)]]], ["value", p]];
/** A pointers(n) answer from Pointer inputs at n. makeValue puts the rows in typed row order. */
const sourceSet = (n: string, pointers: readonly unknown[]) => make(sourceTy, pointers.map((p) => rowInput(n, p)));
const refValue = (h: string) => make(ref, RefT(h));

/** §17: the four pointers of a by authored position. Position 3 targets Occurrence(f, 0). */
const A_POINTERS = [
  pointerInput(A, 0, "uses", RefT(F), null),
  pointerInput(A, 1, "uses", RefT(F), null),
  pointerInput(A, 2, "quotes", RefT(F), "c"),
  pointerInput(A, 3, "uses", OccT(F, 0n), null),
];
const aRows = (positions: readonly number[]) => sourceSet(A, positions.map((p) => A_POINTERS[p]!));
const prepare = (n: string, rows: Value, m?: SourceWork) => prepareSource(refValue(n), rows, m);
const SRC_FULL = prepare(A, aRows([0, 1, 2, 3]));
const SRC_EMPTY = prepare(A, aRows([]));

/** §12: the group of a → f under both roles, and the single-role groups of §17. */
const groupAF = [ptr(A, 0, "uses", F), ptr(A, 1, "uses", F), ptr(A, 2, "quotes", F, "c")];
const groupUses = [groupAF[0]!, groupAF[1]!];
const groupQuotes = [groupAF[2]!];
const AF = pair(A, F);

const TRUE = make(bool, { kind: "bool", value: true });
const FALSE = make(bool, { kind: "bool", value: false });
const txt = (s: string) => make(text, TextT(s));
const n = (z: number) => make(num, NumT(z));

// ---------------------------------------------------------------------------------------------
// Syntax

type X = unknown[];
const lit = (v: Value): X => ["literal", v];
const row: X = ["row"];
const param = (name: string): X => ["param", name];
const field = (e: unknown, s: string | number): X => ["field", e, s];
const eq = (e: unknown, f: unknown): X => ["eq", e, f];
const and = (e: unknown, f: unknown): X => ["and", e, f];
const or = (e: unknown, f: unknown): X => ["or", e, f];
const not = (e: unknown): X => ["not", e];
const ifThen = (c: unknown, a: unknown, b: unknown): X => ["if", c, a, b];
const caseOf = (o: unknown, absent: unknown, name: string, present: unknown): X => ["case", o, absent, name, present];
const local = (name: string): X => ["local", name];
const add = (e: unknown, f: unknown): X => ["add", e, f];
const M = (predicate: unknown): X => ["matching", predicate];
const Pt = (predicate: unknown): X => ["pointer", predicate];

const P = field(row, "p");
const PAIR = field(row, "pair");
const self = (e: unknown) => eq(e, e);
const SOME_C = make(option(text), some(TextT("c")));
const OCC_F0 = make(target, OccT(F, 0n));
/** §17 O, C and U: five occurrences each (eq, field, field, row, literal). */
const O = eq(field(P, "target"), lit(OCC_F0));
const C = eq(field(P, "context"), lit(SOME_C));
const U = eq(field(P, "role"), lit(txt("uses")));

/** §17: five tests, eight sites, fallback ignore. */
const RULE17 = [
  [
    [M(O), "ignore"],
    [Pt(and(O, C)), "ignore"],
    [and(Pt(O), M(C)), "dispute"],
    [or(M(U), Pt(U)), "suppress"],
    [and(Pt(C), Pt(O)), "ignore"],
  ],
  "ignore",
];

function plan(rule: unknown, params: readonly ParameterDeclaration[] = [], m?: RuleWork): CheckedRule {
  const r = checkRule(rule, params, m);
  assert.ok(r.ok, "expected the rule to check");
  return r.plan;
}
function bind(p: CheckedRule, bindings: readonly Binding[] = [], m?: RuleWork): BoundRule {
  const r = bindRule(p, bindings, m);
  assert.ok(r.ok, "expected the rule to bind");
  return r.rule;
}
const invalid = (rule: unknown, params: readonly ParameterDeclaration[] = [], message?: string) =>
  assert.deepEqual(checkRule(rule, params), { ok: false, reason: "invalid-program" }, message);
const one = (e: unknown, d: RuleDisposition = "suppress", fallback: RuleDisposition = "ignore") => [[[e, d]], fallback];
const witnesses = (j: RuleJudgment, test: number, site: number) => judgmentSite(j, test, site).witnesses;

const PLAN17 = plan(RULE17);
const R17 = bind(PLAN17);
const judge17 = (group: readonly Value[], source: SourcePointers, m?: RuleWork, limits = RULE_LIMITS) =>
  judgeWithSource(R17, AF, group, source, m, limits);

// ---------------------------------------------------------------------------------------------
// §17 bytes by hand (05 §1: [domain, 2, profile, type, payload])

const value = (type: string, payload: string) => ar(tx("rhizomatic.value"), "02", tx("preview.1"), type, payload);
const PAIR_T = rec(["source", "06"], ["target", "06"]);
const handTargets = [tg.ref(F), tg.ref(F), tg.ref(F), tg.occ(F, 0)];
const handPointer = (position: number) =>
  pointer(position === 2 ? "c" : null, position, A, position === 2 ? "quotes" : "uses", handTargets[position]!);
/** The keyed Set in the typed row order derived below. */
const handSet = (order: readonly number[]) => response(REF_KEY_T, POINTER_T, order.map((p) => rowHex(refKey(A), handPointer(p))));

describe("discovery §17: bytes of the source inputs", () => {
  test("the four keyed Sets and the environment at position 3 have the §17 octets and digests", () => {
    // Row order: every key is {ref a}, so rows compare by Pointer: context first (None before Some),
    // then position. None rows are positions 0, 1, 3; then Some("c") at 2. Order 0,1,3,2.
    // Prefix: 29 octets of header and 74 of type (Set 1 + code 1 + record 72), so 103.
    // Rows: array 1 + key 35 + Pointer. Pointer: array 1 + context 1 (None) or 3 (Some "c") + position 3
    // + ref 34 + role 5 ("uses") or 7 ("quotes") + target 36 (Ref) or 37 (Occurrence(f,0)).
    // Positions 0 and 1: 116 each. Position 3: 117. Position 2: 120.
    // 0,1,3,2: 103 + 1 + 469 = 573. 0,1,2: 103 + 1 + 352 = 456. 3: 103 + 1 + 117 = 221. Empty: 104.
    // Environment {p, pair}: 29 + type 81 + payload 1 + 81 + 69 = 261.
    const env = value(rec(["p", POINTER_T], ["pair", PAIR_T]), ar(handPointer(3), ar(bs(A), bs(F))));
    const cases: [Value, string, number, string][] = [
      [aRows([0, 1, 2, 3]), handSet([0, 1, 3, 2]), 573, "aca5a7d1547df8aaf019e7edaa0ddcfea765d32ebfe6921961e7199fc6d23765"],
      [aRows([0, 1, 2]), handSet([0, 1, 2]), 456, "f910374af2b3d2dedb47843828fb1c8afb0a518b0ba660b412d2fb817e706243"],
      [aRows([3]), handSet([3]), 221, "3275742f5c27906493e851793736226c5309b1b0460cb58bdb3b9f4554d6a75b"],
      [aRows([]), handSet([]), 104, "5e34da3baeba06bc890376e7304737b53fcf09e08dbe3ffb78d88f2f82636616"],
      [make(envTy, [["p", A_POINTERS[3]], ["pair", pairInput(A, F)]]), env, 261, "a9bbd698a2f01c650e22a8cb3c6ffac634ad93f16dd08aa5897627dbdb4e07d0"],
    ];
    for (const [v, hand, octets, digest] of cases) {
      assert.equal(hand.length / 2, octets);
      assert.equal(sha(hand), digest);
      const encoded = encodeValue(v);
      assert.equal(hexOf(encoded.bytes), hand);
      assert.equal(hexOf(encoded.digest), digest);
    }
  });

  test("a prepared input keeps the caller's Ref and Set, and each row and Pointer in typed row order", () => {
    const m = new SourceWork();
    const r = refValue(A);
    const rows = aRows([0, 1, 2, 3]);
    const s = prepareSource(r, rows, m);
    assert.ok(isSourcePointers(s));
    assert.deepEqual(inspectSource(s), { ref: r, rows, count: 4 });
    assert.deepEqual(m.toJSON().preparations, 1);
    assert.equal(m.rows, 4);
    // P index 0,1,2,3 is authored position 0,1,3,2.
    [0, 1, 3, 2].forEach((position, index) => {
      assert.equal(bytesOf(sourcePointer(s, index)), bytesOf(make(pointerTy, A_POINTERS[position])), `index ${index}`);
      assert.equal(bytesOf(sourceRow(s, index)), bytesOf(make(sourceRowTy, rowInput(A, A_POINTERS[position]))), `row ${index}`);
    });
  });
});

// ---------------------------------------------------------------------------------------------
// §17 one index, two witnesses

describe("discovery §17: one index, two witnesses", () => {
  test("the plan checks 57 occurrences and eight sites of both kinds; both requirements by flag", () => {
    // Test 0: M 1 + O 5 = 6. Test 1: P 1 + and 1 + 5 + 5 = 12. Tests 2, 3, 4: op 1 + (1 + 5) × 2 = 13.
    const m = new RuleWork();
    const p = plan(RULE17, [], m);
    assert.equal(m.expressions.checked, 57);
    assert.equal(m.resolved, 57);
    assert.equal(m.sites, 8);
    assert.equal(m.expressions.executed, 0);
    assert.deepEqual(inspectRule(p), {
      tests: 5,
      dispositions: ["ignore", "ignore", "dispute", "suppress", "ignore"],
      fallback: "ignore",
      sites: [1, 1, 2, 2, 2],
      matching: true,
      parameters: [],
    });
    assert.deepEqual(ruleNeeds(p), { matching: true, pointers: true });
    const kinds = [["matching"], ["pointer"], ["pointer", "matching"], ["matching", "pointer"], ["pointer", "pointer"]];
    kinds.forEach((own, t) => own.forEach((k, s) => assert.equal(ruleSite(p, t, s), k, `${t}.${s}`)));
    assert.deepEqual(rulePair(p).endpoints, []);
  });

  test("both roles: test 2 wins after 29 runs, nine hits and 164 steps", () => {
    // Runs: three matching sites on 3 entries and five pointer sites on 4 rows: 9 + 20 = 29.
    // Steps per run of O, C or U: 5. and(O, C): 6, or 11 when O holds (row 2 only).
    // Test 0: 15 + E 1 = 16. Test 1: 6 + 6 + 11 + 6 + 1 = 30. Test 2: 20 + 15 + and 1 + P 1 + M 1 = 38.
    // Test 3: 15 + 20 + or 1 + M 1 = 37. Test 4: 20 + 20 + and 1 + P 1 + P 1 = 43. Total 164.
    // Hits: test 2 [2], [2]; test 3 [0,1], [0,1,2]; test 4 [3], [2]: 9.
    const m = new RuleWork();
    const j = judge17(groupAF, SRC_FULL, m);
    assert.deepEqual(inspectJudgment(j), { disposition: "dispute", winner: 2, tests: [false, false, true, true, true], entries: 3 });
    assert.deepEqual(witnesses(j, 0, 0), []);
    assert.deepEqual(witnesses(j, 1, 0), []);
    assert.deepEqual([witnesses(j, 2, 0), witnesses(j, 2, 1)], [[2], [2]]);
    assert.deepEqual([witnesses(j, 3, 0), witnesses(j, 3, 1)], [[0, 1], [0, 1, 2]]);
    assert.deepEqual([witnesses(j, 4, 0), witnesses(j, 4, 1)], [[3], [2]]);
    assert.equal(m.predicateRuns, 29);
    assert.equal(m.hits, 9);
    assert.equal(m.expressions.executed, 164);
    assert.equal(m.entries, 3);
    assert.equal(m.tests, 5);
    assert.equal(m.sites, 8);
  });

  test("index 2 at test 2 names two different occurrences, with the same environment bytes at position 2", () => {
    const j = judge17(groupAF, SRC_FULL);
    assert.equal(judgmentSiteKind(j, 2, 0), "pointer");
    assert.equal(judgmentSiteKind(j, 2, 1), "matching");
    assert.equal(judgmentSource(j), SRC_FULL);
    // P [2] is row 2 of the Set: authored position 3, the Occurrence target.
    assert.equal(bytesOf(sourcePointer(judgmentSource(j)!, 2)), bytesOf(make(pointerTy, A_POINTERS[3])));
    // M [2] is group entry 2: authored position 2, the quote.
    assert.equal(judgmentEntry(j, 2), groupAF[2]);
    // Position 2 is P index 3 and M index 2, with identical Pointer bytes, so identical {p, pair}.
    assert.equal(bytesOf(sourcePointer(SRC_FULL, 3)), bytesOf(groupAF[2]!));
    assert.equal(sha(value(rec(["p", POINTER_T], ["pair", PAIR_T]), ar(handPointer(2), ar(bs(A), bs(F))))),
      "28e7333d6439091bce6d36dddbcaae0ad57da30d24c6d76037b2da1b2ffbea0f");
  });

  test("both repeated uses pointers stay separate rows; the skipped P(U) list is kept in full", () => {
    const j = judge17(groupAF, SRC_FULL);
    assert.notEqual(bytesOf(sourcePointer(SRC_FULL, 0)), bytesOf(sourcePointer(SRC_FULL, 1)));
    // M(U) is true, so or skips P(U), whose three hits remain.
    assert.deepEqual(judgmentSite(j, 3, 1), { matched: true, witnesses: [0, 1, 2] });
    assert.equal(judgmentSiteKind(j, 3, 1), "pointer");
  });

  test("request only uses: test 3 wins, test 2 loses its C witness, P(C) still [3]", () => {
    // Test 2: P(O) [2], M(C) [] → false. Test 3: M(U) [0,1] → true. Test 4: [3] and [2] → true.
    const j = judge17(groupUses, SRC_FULL);
    assert.deepEqual(inspectJudgment(j), { disposition: "suppress", winner: 3, tests: [false, false, false, true, true], entries: 2 });
    assert.deepEqual([witnesses(j, 2, 0), witnesses(j, 2, 1)], [[2], []]);
    assert.deepEqual([witnesses(j, 3, 0), witnesses(j, 3, 1)], [[0, 1], [0, 1, 2]]);
    assert.deepEqual(witnesses(j, 4, 0), [3]);
  });

  test("request only quotes: test 2 wins with P [2] and M [0]; M(U) empty, P(U) three", () => {
    const j = judge17(groupQuotes, SRC_FULL);
    assert.deepEqual(inspectJudgment(j), { disposition: "dispute", winner: 2, tests: [false, false, true, true, true], entries: 1 });
    assert.deepEqual([witnesses(j, 2, 0), witnesses(j, 2, 1)], [[2], [0]]);
    assert.deepEqual([witnesses(j, 3, 0), witnesses(j, 3, 1)], [[], [0, 1, 2]]);
    assert.equal(judgmentEntry(j, 0), groupAF[2]);
  });
});

// ---------------------------------------------------------------------------------------------
// §17 decide on the supplied rows

describe("discovery §17: decide on the supplied rows", () => {
  // Expected by hand from the rows in typed row order. P(O) is site (2,0), P(C) site (4,0) and P(U)
  // site (3,1). Runs 9 + 5p. Steps: test 0 16; test 1 6 per row, 11 when O holds, + 1; test 2 5p + 15 +
  // 2, or 3 when P(O) holds; test 3 15 + 5p + 2; test 4 10p + 2, or 3 when P(C) holds.
  const TABLE: { positions: number[]; tests: boolean[]; winner: number; o: number[]; c: number[]; u: number[]; steps: number; hits: number }[] = [
    { positions: [0, 1, 2, 3], tests: [false, false, true, true, true], winner: 2, o: [2], c: [3], u: [0, 1, 2], steps: 164, hits: 9 },
    // 16 + 19 + 32 + 32 + 33.
    { positions: [0, 1, 2], tests: [false, false, false, true, false], winner: 3, o: [], c: [2], u: [0, 1], steps: 132, hits: 6 },
    // 16 + 12 + 23 + 22 + 12.
    { positions: [3], tests: [false, false, true, true, false], winner: 2, o: [0], c: [], u: [0], steps: 85, hits: 6 },
    // 16 + 1 + 17 + 17 + 2.
    { positions: [], tests: [false, false, false, true, false], winner: 3, o: [], c: [], u: [], steps: 53, hits: 3 },
  ];
  for (const r of TABLE) {
    test(`source positions {${r.positions.join(",")}}: winner ${r.winner}`, () => {
      const m = new RuleWork();
      const s = prepare(A, aRows(r.positions));
      const j = judge17(groupAF, s, m);
      const p = r.positions.length;
      assert.deepEqual(inspectJudgment(j).tests, r.tests);
      assert.equal(inspectJudgment(j).winner, r.winner);
      assert.deepEqual([witnesses(j, 2, 0), witnesses(j, 4, 0), witnesses(j, 3, 1)], [r.o, r.c, r.u]);
      assert.deepEqual(witnesses(j, 2, 1), [2], "M(C) keeps [2] whatever the source rows");
      assert.equal(m.predicateRuns, 9 + 5 * p);
      assert.equal(m.expressions.executed, r.steps);
      assert.equal(m.hits, r.hits);
      assert.equal(inspectSource(judgmentSource(j)!).count, p);
    });
  }

  test("just quotes on an empty source Set: every test loses and the fallback ignores", () => {
    const j = judge17(groupQuotes, SRC_EMPTY);
    assert.deepEqual(inspectJudgment(j), { disposition: "ignore", winner: null, tests: [false, false, false, false, false], entries: 1 });
  });

  test("not P(C): the empty Set wins test 0 with no hits; the full Set falls back", () => {
    const r = bind(plan(one(not(Pt(C)), "suppress", "ignore")));
    const empty = judgeWithSource(r, AF, groupAF, SRC_EMPTY);
    assert.deepEqual(inspectJudgment(empty), { disposition: "suppress", winner: 0, tests: [true], entries: 3 });
    assert.deepEqual(judgmentSite(empty, 0, 0), { matched: false, witnesses: [] });
    const full = judgeWithSource(r, AF, groupAF, SRC_FULL);
    assert.deepEqual(inspectJudgment(full), { disposition: "ignore", winner: null, tests: [false], entries: 3 });
    assert.deepEqual(judgmentSite(full, 0, 0), { matched: true, witnesses: [3] });
  });

  test("no source input, an empty input and no hits on a nonempty input stay distinct", () => {
    const without = judgeWithSource(bind(plan(one(M(C)))), AF, groupAF, null);
    assert.equal(judgmentSource(without), null);
    const r = bind(plan(one(Pt(eq(field(P, "role"), lit(txt("cites")))))));
    const empty = judgeWithSource(r, AF, groupAF, SRC_EMPTY);
    const miss = judgeWithSource(r, AF, groupAF, SRC_FULL);
    assert.equal(inspectSource(judgmentSource(empty)!).count, 0);
    assert.equal(inspectSource(judgmentSource(miss)!).count, 4);
    assert.deepEqual(witnesses(empty, 0, 0), []);
    assert.deepEqual(witnesses(miss, 0, 0), []);
    assert.equal(judgmentSource(empty), SRC_EMPTY);
    assert.equal(judgmentSource(miss), SRC_FULL);
  });
});

// ---------------------------------------------------------------------------------------------
// §5 with one prepared n

describe("discovery §5 and §17: one prepared n at d and e", () => {
  // n: 0 negates Ref(d) "draft", 1 negates Ref(e), 2 cites Ref(f), 3 negates Text("f"),
  // 4 negates Occurrence(f, 0). Typed row order: None contexts by position 1,2,3,4, then 0.
  const N_POINTERS = [
    pointerInput(N5, 0, "negates", RefT(D5), "draft"),
    pointerInput(N5, 1, "negates", RefT(E5), null),
    pointerInput(N5, 2, "cites", RefT(F5), null),
    pointerInput(N5, 3, "negates", TextT("f"), null),
    pointerInput(N5, 4, "negates", OccT(F5, 0n), null),
  ];
  const ND = pair(N5, D5);
  const NE = pair(N5, E5);
  const groupD = [make(pointerTy, N_POINTERS[0])];
  const groupE = [make(pointerTy, N_POINTERS[1])];
  const DRAFT = eq(field(P, "context"), lit(make(option(text), some(TextT("draft")))));

  test("the relation orders positions 1,2,3,4,0", () => {
    const s = prepare(N5, sourceSet(N5, N_POINTERS));
    [1, 2, 3, 4, 0].forEach((position, index) =>
      assert.equal(bytesOf(sourcePointer(s, index)), bytesOf(make(pointerTy, N_POINTERS[position])), `index ${index}`));
  });

  test("matching and source policies; a Target parameter rebinding from Ref(d) to Ref(e); extract(6, p.target)", () => {
    const sm = new SourceWork();
    const s = prepare(N5, sourceSet(N5, N_POINTERS), sm);
    // Matching: [0] at d, [] at e.
    const matching = bind(plan([[[M(DRAFT), "ignore"]], "dispute"]));
    const md = judgeWithSource(matching, ND, groupD, null);
    const me = judgeWithSource(matching, NE, groupE, null);
    assert.deepEqual([inspectJudgment(md).disposition, witnesses(md, 0, 0)], ["ignore", [0]]);
    assert.deepEqual([inspectJudgment(me).disposition, witnesses(me, 0, 0)], ["dispute", []]);
    // Source: [4] at both, so both pairs are ignored, though the draft occurrence cites only d.
    const source = bind(plan([[[Pt(DRAFT), "ignore"]], "dispute"]));
    const sd = judgeWithSource(source, ND, groupD, s);
    const se = judgeWithSource(source, NE, groupE, s);
    assert.deepEqual([inspectJudgment(sd).disposition, witnesses(sd, 0, 0)], ["ignore", [4]]);
    assert.deepEqual([inspectJudgment(se).disposition, witnesses(se, 0, 0)], ["ignore", [4]]);
    // A Target parameter on one plan, rebound: [4] for Ref(d) at d, [0] for Ref(e) at e.
    const byParam = plan(one(Pt(eq(field(P, "target"), param("t"))), "ignore", "dispute"), [["t", "value", target]]);
    const rd = bind(byParam, [["t", make(target, RefT(D5))]]);
    const re = bind(byParam, [["t", make(target, RefT(E5))]]);
    const m = new RuleWork();
    const pd = judgeWithSource(rd, ND, groupD, s, m);
    assert.equal(m.predicateRuns, 5);
    const pe = judgeWithSource(re, NE, groupE, s, m);
    assert.equal(m.predicateRuns, 10, "fresh runs for the second pair");
    assert.deepEqual(witnesses(pd, 0, 0), [4]);
    assert.deepEqual(witnesses(pe, 0, 0), [0]);
    // extract(6, p.target) = Some(pair.target) on the same input.
    const extract = bind(plan(one(Pt(eq(["extract", 6, field(P, "target")], ["some", field(PAIR, "target")])))));
    const xd = judgeWithSource(extract, ND, groupD, s);
    const xe = judgeWithSource(extract, NE, groupE, s);
    assert.deepEqual([witnesses(xd, 0, 0), witnesses(xe, 0, 0)], [[4], [0]]);
    // One preparation for all of it; the earlier results are unchanged.
    assert.equal(sm.preparations, 1);
    assert.equal(sm.rows, 5);
    assert.deepEqual([witnesses(sd, 0, 0), witnesses(se, 0, 0), witnesses(pd, 0, 0)], [[4], [4], [4]]);
    assert.equal(judgmentPair(pd), ND);
    assert.equal(judgmentPair(pe), NE);
    assert.equal(judgmentSource(pd), s);
    assert.equal(judgmentSource(pe), s);
  });
});

// ---------------------------------------------------------------------------------------------
// §14 sixteen subsets inside pointer

const SH = "sourceHeader", SS = "sourceSigners", TH = "targetHeader", TS = "targetSigners";
const WEIGHTED = [SH, SS, TH, TS] as const;
const namesOf = (mask: number) => WEIGHTED.filter((_, e) => (mask & (1 << e)) !== 0);
function pairTy(mask: number): Ty {
  const fields: [string, Ty][] = [["source", ref]];
  if (mask & 1) fields.push([SH, option(headerTy)]);
  if (mask & 2) fields.push([SS, keys]);
  fields.push(["target", ref]);
  if (mask & 4) fields.push([TH, option(headerTy)]);
  if (mask & 8) fields.push([TS, keys]);
  return record(...fields);
}
const headerInput = (r: string, author: string) => [
  ["author", KeyT(author)], ["authored", none], ["generation", NumT(2)], ["lower", none], ["profile", TextT("preview.1")], ["ref", RefT(r)], ["upper", none],
];
/** §14 W: both headers by K, source signers {J,K}, target signers {J}. */
function wPair(mask: number): Value {
  const out: unknown[] = [["source", RefT(A)], ["target", RefT(F)]];
  if (mask & 1) out.push([SH, some(headerInput(A, K))]);
  if (mask & 2) out.push([SS, [J, K].map(KeyT)]);
  if (mask & 4) out.push([TH, some(headerInput(F, K))]);
  if (mask & 8) out.push([TS, [J].map(KeyT)]);
  return make(pairTy(mask), out);
}
const KEYS_T = ar("0d", "07");
const headerP = (r: string) => ar(bs(K), "80", ar("02", "01"), "80", tx("preview.1"), bs(r), "80");
function wHex(mask: number): string {
  const types: [string, string][] = [["source", "06"]];
  const items = [bs(A)];
  if (mask & 1) { types.push([SH, opt(HEADER_T)]); items.push(ar(headerP(A))); }
  if (mask & 2) { types.push([SS, KEYS_T]); items.push(ar(bs(J), bs(K))); }
  types.push(["target", "06"]);
  items.push(bs(F));
  if (mask & 4) { types.push([TH, opt(HEADER_T)]); items.push(ar(headerP(F))); }
  if (mask & 8) { types.push([TS, KEYS_T]); items.push(ar(bs(J))); }
  return value(rec(...types), ar(...items));
}

describe("discovery §14 and §17: every endpoint subset selected inside pointer", () => {
  const subsetRule = (mask: number) => [[
    [eq(row, param("expected")), "ignore"],
    ...namesOf(mask).map((name) => [Pt(self(field(PAIR, name))), "ignore"]),
  ], "dispute"];

  test("sixteen subsets: exact pair, requirement flags, every equality and witnesses [0,1,2,3]", () => {
    for (let mask = 0; mask < 16; mask += 1) {
      const names = namesOf(mask);
      const w = wPair(mask);
      const p = plan(subsetRule(mask), [["expected", "value", pairTy(mask)]]);
      assert.deepEqual(rulePair(p), { type: pairTy(mask), endpoints: names }, String(mask));
      assert.deepEqual(ruleNeeds(p), { matching: false, pointers: names.length > 0 }, String(mask));
      assert.equal(inspectRule(p).matching, false);
      const source = names.length > 0 ? SRC_FULL : null;
      const m = new RuleWork();
      const j = judgeWithSource(bind(p, [["expected", w]]), w, groupAF, source, m);
      assert.deepEqual(inspectJudgment(j), { disposition: "ignore", winner: 0, tests: Array(names.length + 1).fill(true), entries: 3 }, String(mask));
      for (let t = 1; t <= names.length; t += 1) {
        assert.deepEqual(witnesses(j, t, 0), [0, 1, 2, 3], `${mask}.${t}`);
        assert.equal(judgmentSiteKind(j, t, 0), "pointer");
      }
      assert.equal(m.predicateRuns, 4 * names.length);
      assert.equal(judgmentPair(j), w);
    }
  });

  test("the sixteen pairs concatenated by weight have 5,840 octets and the §14 digest", () => {
    let hand = "";
    let witness = "";
    for (let mask = 0; mask < 16; mask += 1) {
      hand += wHex(mask);
      witness += bytesOf(wPair(mask));
    }
    // 16 × 119 for source and target, each header 176 when present and the signer sets 87 and 53.
    assert.equal(16 * 119 + 8 * (176 + 176 + 87 + 53), 5_840);
    assert.equal(hand.length / 2, 5_840);
    assert.equal(sha(hand), "977319a057e7035954ba315051e52f412fa599288b44c3832d9cbed771f9c7e1");
    assert.equal(witness, hand);
  });

  test("a later pointer selecting sourceSigners makes the indirect comparison check in either order", () => {
    const indirect = eq(field(ifThen(lit(TRUE), row, row), SS), lit(make(keys, [])));
    const later = Pt(self(field(PAIR, SS)));
    invalid(one(indirect));
    const w = wPair(2);
    const forward = plan([[[indirect, "ignore"], [later, "suppress"]], "dispute"]);
    const reverse = plan([[[later, "suppress"], [indirect, "ignore"]], "dispute"]);
    assert.deepEqual(rulePair(forward).endpoints, [SS]);
    assert.deepEqual(rulePair(reverse).endpoints, [SS]);
    const f = judgeWithSource(bind(forward), w, groupAF, SRC_FULL);
    assert.deepEqual(inspectJudgment(f), { disposition: "suppress", winner: 1, tests: [false, true], entries: 3 });
    assert.deepEqual(witnesses(f, 1, 0), [0, 1, 2, 3]);
    const r = judgeWithSource(bind(reverse), w, groupAF, SRC_FULL);
    assert.deepEqual(inspectJudgment(r), { disposition: "suppress", winner: 0, tests: [true, false], entries: 3 });
  });
});

// ---------------------------------------------------------------------------------------------
// Checking rules with pointer

describe("checking pointer forms", () => {
  test("a constructed field adds nothing; a hidden selection inside pointer adds its field", () => {
    const constructed = Pt(eq(field(["record", [[SH, lit(TRUE)]]], SH), lit(TRUE)));
    assert.deepEqual(rulePair(plan(one(constructed))).endpoints, []);
    const hidden = or(lit(TRUE), Pt(self(field(PAIR, TH))));
    assert.deepEqual(rulePair(plan(one(hidden))).endpoints, [TH]);
    // A test after a winning true literal still adds its selection.
    const after = plan([[[lit(TRUE), "ignore"], [Pt(self(field(PAIR, TS))), "ignore"]], "dispute"]);
    assert.deepEqual(rulePair(after).endpoints, [TS]);
    const j = judgeWithSource(bind(after), wPair(8), groupAF, SRC_FULL);
    assert.deepEqual(inspectJudgment(j).tests, [true, true]);
    assert.deepEqual(witnesses(j, 1, 0), [0, 1, 2, 3]);
    // A selection on the predicate row itself or on p is not on the pair.
    invalid(one(Pt(self(field(row, SH)))));
    invalid(one(Pt(self(field(P, SH)))));
  });

  test("one syntax array under both forms keeps two sites of two kinds", () => {
    const shared = self(field(PAIR, SS));
    const p = plan(one(or(M(shared), Pt(shared))));
    assert.deepEqual(inspectRule(p).sites, [2]);
    assert.deepEqual([ruleSite(p, 0, 0), ruleSite(p, 0, 1)], ["matching", "pointer"]);
    assert.deepEqual(rulePair(p).endpoints, [SS]);
    const w = wPair(2);
    const j = judgeWithSource(bind(p), w, groupAF, SRC_FULL);
    assert.deepEqual([witnesses(j, 0, 0), witnesses(j, 0, 1)], [[0, 1, 2], [0, 1, 2, 3]]);
  });

  test("nested correction forms, wrong types, arity and cycles are invalid", () => {
    invalid(one(Pt(Pt(lit(TRUE)))));
    invalid(one(Pt(M(lit(TRUE)))));
    invalid(one(M(Pt(lit(TRUE)))));
    invalid(one(Pt(and(lit(TRUE), Pt(lit(TRUE))))));
    invalid(one(Pt(ifThen(lit(TRUE), lit(TRUE), M(lit(TRUE))))), [], "even in an unused arm");
    for (const tag of ["exists", "correlate"]) invalid(one(Pt([tag, lit(TRUE)])));
    invalid(one(Pt(lit(n(1)))), [], "a non-Bool predicate");
    invalid(one(Pt(field(row, "source"))), [], "the predicate row has only p and pair");
    invalid(one(["pointer", lit(TRUE), lit(TRUE)]));
    invalid(one(["pointer"]));
    const loop: X = ["not", null];
    loop[1] = loop;
    invalid(one(Pt(loop)));
    const selfRef: X = ["pointer", null];
    selfRef[1] = selfRef;
    invalid(one(selfRef));
    // correlate still waits in a test, with the early 3.32 rule. docs/alg2/3-37-earlier-rows.md
    // implements exists, so this malformed spelling is invalid.
    assert.throws(() => checkRule(one(["correlate", lit(TRUE)]), []), Unimplemented);
    invalid(one(["exists", lit(TRUE)]));
  });

  test("binder scope: an outer name is reserved and unreadable inside pointer; disjoint sites may reuse a name", () => {
    const outer = (inner: unknown) => caseOf(lit(SOME_C), lit(FALSE), "x", inner);
    invalid(one(outer(Pt(eq(local("x"), lit(txt("c")))))), [], "reading x inside");
    invalid(one(outer(Pt(caseOf(field(P, "context"), lit(FALSE), "x", lit(TRUE))))), [], "binding x again inside");
    // A distinct inner name, and x read outside the form in the Some arm, which executes.
    const inner = Pt(caseOf(field(P, "context"), lit(FALSE), "y", eq(local("y"), lit(txt("c")))));
    const p = plan(one(outer(and(eq(local("x"), lit(txt("c"))), inner))));
    const j = judgeWithSource(bind(p), AF, groupAF, SRC_FULL);
    assert.deepEqual(inspectJudgment(j).tests, [true]);
    assert.deepEqual(witnesses(j, 0, 0), [3], "the inner Some arm executes on row 3 only");
    // The same inner name at two disjoint sites of both kinds.
    plan(one(and(Pt(caseOf(field(P, "context"), lit(FALSE), "y", lit(TRUE))), M(caseOf(field(P, "context"), lit(FALSE), "y", lit(TRUE))))));
  });

  test("the four combinations of requirement flags, including a lone source site behind true", () => {
    const cases: [unknown, boolean, boolean][] = [
      [lit(TRUE), false, false],
      [M(U), true, false],
      [or(lit(TRUE), Pt(C)), false, true],
      [and(M(U), Pt(U)), true, true],
    ];
    for (const [e, matching, pointers] of cases) {
      const p = plan(one(e));
      assert.deepEqual(ruleNeeds(p), { matching, pointers });
      assert.equal(inspectRule(p).matching, matching);
      const r = bind(p);
      if (pointers) {
        assert.throws(() => judgeWithSource(r, AF, groupAF, null), TypeError);
        const j = judgeWithSource(r, AF, groupAF, SRC_FULL);
        assert.equal(inspectJudgment(j).disposition, "suppress");
        assert.throws(() => judgeRule(r, AF, groupAF), Unimplemented);
      } else {
        assert.throws(() => judgeWithSource(r, AF, groupAF, SRC_FULL), TypeError);
        assert.equal(inspectJudgment(judgeWithSource(r, AF, groupAF, null)).disposition, "suppress");
        assert.equal(inspectJudgment(judgeRule(r, AF, groupAF)).disposition, "suppress");
      }
    }
  });

  test("each syntax field is read once per appearance", () => {
    const reads = new Map<string, number>();
    const watch = <T extends object>(name: string, o: T): T => new Proxy(o, {
      get(t, k, r) {
        const id = `${name}.${String(k)}`;
        reads.set(id, (reads.get(id) ?? 0) + 1);
        return Reflect.get(t, k, r);
      },
    });
    const predicate = watch("pred", eq(field(P, "role"), lit(txt("quotes"))));
    const e = watch("e", or(watch("pt", Pt(predicate)), M(predicate)));
    plan([[[e, "suppress"]], "ignore"]);
    for (const k of ["e.0", "e.1", "e.2", "pt.0", "pt.1", "pt.length"]) assert.equal(reads.get(k), 1, k);
    assert.equal(reads.get("pred.0"), 2, "one read per appearance");
  });
});

// ---------------------------------------------------------------------------------------------
// The prepared input

describe("preparing a source input", () => {
  const refused = (r: unknown, rows: unknown, message?: string) => {
    const m = new SourceWork();
    assert.throws(() => prepareSource(r as Value, rows as Value, m), TypeError, message);
  };
  const ptrOf = (position: bigint | number, role: string, at: Target, context: string | null, d: bigint | number = 1n, s = A) =>
    pointerInput(s, position, role, at, context, d);
  const one1 = (p: unknown, keyRef = A) => make(sourceTy, [rowInput(keyRef, p)]);

  test("wrong types: the Ref, a bare Set(Pointer), another attached key, a Set of Headers", () => {
    refused(txt(A), aRows([0]), "a Text n");
    refused(make(target, RefT(A)), aRows([0]), "a Target n");
    refused(refValue(A), make(set(pointerTy), [A_POINTERS[0]]), "a bare Set(Pointer)");
    refused(refValue(A), make(set(record(["key", record(["target", target])], ["value", pointerTy])), [[["key", [["target", RefT(A)]]], ["value", A_POINTERS[0]]]]), "an incoming key");
    refused(refValue(A), make(set(record(["key", record(["ref", ref])], ["value", headerTy])), []), "another value schema, even empty");
    refused(refValue(A), make(list(sourceRowTy), []), "a List");
    refused(Object.create(Value.prototype), aRows([0]));
    refused(refValue(A), Object.create(Value.prototype));
  });

  test("another key ref, another Pointer ref, a repeated position across contexts", () => {
    refused(refValue(A), one1(ptrOf(0, "uses", RefT(F), null), B), "key {ref b}");
    refused(refValue(A), one1(ptrOf(0, "uses", RefT(F), null, 1n, B)), "a Pointer at b");
    refused(refValue(B), aRows([0, 1]), "rows of a for n = b");
    refused(refValue(A), make(sourceTy, [rowInput(A, ptrOf(1, "uses", RefT(F), null)), rowInput(A, ptrOf(1, "uses", RefT(F), "c"))]), "position 1 twice");
  });

  test("bad positions, an empty role and invalid contexts", () => {
    refused(refValue(A), one1(ptrOf(1, "uses", RefT(F), null, 2n)), "1/2");
    refused(refValue(A), one1(ptrOf(-1, "uses", RefT(F), null)), "−1");
    refused(refValue(A), one1(ptrOf(65_536, "uses", RefT(F), null)), "65,536");
    refused(refValue(A), one1(ptrOf(0, "", RefT(F), null)), "an empty role");
    refused(refValue(A), one1(ptrOf(0, "uses", RefT(F), "")), "Some empty context");
    refused(refValue(A), one1(ptrOf(0, "uses", TextT("f"), "c")), "context on Text");
    refused(refValue(A), one1(ptrOf(0, "uses", NumT(1), "c")), "context on Number");
    refused(refValue(A), one1(ptrOf(0, "uses", { kind: "key", key: unhex(K) } as Target, "c")), "context on Key");
  });

  test("accepted: 65,535, gaps, absent context on Text and present context on Entity and Occurrence", () => {
    const m = new SourceWork();
    const s = prepareSource(refValue(A), make(sourceTy, [
      rowInput(A, ptrOf(65_535, "uses", RefT(F), null)),
      rowInput(A, ptrOf(7, "says", TextT("f"), null)),
      rowInput(A, ptrOf(9, "names", EntityT(F), "c")),
      rowInput(A, ptrOf(11, "quotes", OccT(F, 4n), "c")),
    ]), m);
    assert.equal(inspectSource(s).count, 4);
    assert.equal(m.rows, 4);
    assert.equal(inspectSource(prepare(A, aRows([]))).count, 0, "the empty Set is an input");
  });

  test("an input prepared for the target, even empty, cannot serve the pair a → f", () => {
    const r = bind(plan(one(Pt(lit(TRUE)))));
    for (const s of [prepare(F, sourceSet(F, [])), prepare(F, sourceSet(F, [pointerInput(F, 0, "finding", TextT("result"), null)]))]) {
      const m = new RuleWork();
      assert.throws(() => judgeWithSource(r, AF, groupAF, s, m), TypeError);
      assert.equal(m.entries, 0, "refused before the group is read");
      assert.equal(m.expressions.executed, 0);
    }
  });

  test("forged and proxied handles and meters", () => {
    const r = bind(plan(one(Pt(lit(TRUE)))));
    assert.throws(() => judgeWithSource(r, AF, groupAF, Object.create(SourcePointers.prototype)), TypeError);
    assert.throws(() => judgeWithSource(r, AF, groupAF, new Proxy(SRC_FULL, {})), TypeError);
    assert.throws(() => judgeWithSource(r, AF, groupAF, {} as SourcePointers), TypeError);
    assert.throws(() => inspectSource(new Proxy(SRC_FULL, {})), TypeError);
    assert.throws(() => prepareSource(refValue(A), aRows([0]), Object.create(SourceWork.prototype)), TypeError);
    assert.throws(() => prepareSource(refValue(A), aRows([0]), new Proxy(new SourceWork(), {})), TypeError);
    assert.throws(() => new SourceWork(Object.create(ValueWork.prototype)), TypeError);
    assert.throws(() => judgeWithSource(r, AF, groupAF, SRC_FULL, {} as RuleWork), TypeError);
    assert.throws(() => judgeWithSource(r, AF, groupAF, SRC_FULL, new RuleWork(), { ...RULE_LIMITS, steps: RULE_LIMITS.steps + 1 }), TypeError);
    assert.throws(() => judgeWithSource(Object.create(BoundRule.prototype), AF, groupAF, SRC_FULL), TypeError);
    assert.throws(() => new (SourcePointers as unknown as new (t: symbol, s: object) => SourcePointers)(Symbol("x"), {}), TypeError);
    assert.equal(isSourcePointers({}), false);
  });

  test("bad inspection positions are RangeErrors; inspected copies are fresh", () => {
    for (const bad of [4, -1, 1.5, "0", Number.NaN]) {
      assert.throws(() => sourcePointer(SRC_FULL, bad as number), RangeError);
      assert.throws(() => sourceRow(SRC_FULL, bad as number), RangeError);
    }
    const j = judge17(groupAF, SRC_FULL);
    assert.throws(() => judgmentSiteKind(j, 5, 0), RangeError);
    assert.throws(() => judgmentSiteKind(j, 0, 1), RangeError);
    assert.throws(() => ruleSite(PLAN17, 1, 1), RangeError);
    const info = inspectSource(SRC_FULL) as { count: number };
    info.count = 0;
    assert.equal(inspectSource(SRC_FULL).count, 4);
    const needs = ruleNeeds(PLAN17) as { pointers: boolean };
    needs.pointers = false;
    assert.equal(ruleNeeds(PLAN17).pointers, true);
    judgmentSite(j, 3, 1).witnesses.push(9);
    assert.deepEqual(witnesses(j, 3, 1), [0, 1, 2]);
  });

  test("a nested judgment inside a group read leaves both answers intact on one meter", () => {
    const m = new RuleWork();
    let nested: RuleJudgment | undefined;
    const group = [...groupAF];
    Object.defineProperty(group, 0, {
      get() {
        nested = judge17(groupQuotes, SRC_EMPTY, m);
        return groupAF[0];
      },
      enumerable: true,
    });
    const j = judge17(group, SRC_FULL, m);
    assert.equal(inspectJudgment(j).winner, 2);
    assert.equal(inspectJudgment(nested!).winner, null);
    // 164 for the outer judgment and, for the nested one on one quote entry and no rows: test 0
    // 5 + 1 = 6, test 1 1, test 2 5 + and 1 + P 1 = 7, test 3 5 + or 1 + M 1 + P 1 = 8, test 4 2: 24.
    assert.equal(m.expressions.executed, 188);
  });

  test("missing and extra inputs are TypeErrors before the pair or group is read", () => {
    const m = new RuleWork();
    const armed = new Proxy([], { get: () => { throw new Error("group read"); } });
    assert.throws(() => judgeWithSource(R17, AF, armed as never, null, m), TypeError);
    assert.throws(() => judgeWithSource(bind(plan(one(M(U)))), AF, armed as never, SRC_FULL, m), TypeError);
    assert.throws(() => judgeWithSource(R17, Object.create(Value.prototype), armed as never, SRC_FULL, m), TypeError);
    assert.equal(m.entries, 0);
    // The nonempty group in increasing position order is still required, even with no matching site.
    const pointerOnly = bind(plan(one(Pt(U))));
    assert.throws(() => judgeWithSource(pointerOnly, AF, [], SRC_FULL), TypeError);
    assert.throws(() => judgeWithSource(pointerOnly, AF, [groupAF[1]!, groupAF[0]!], SRC_FULL), TypeError);
    assert.throws(() => judgeWithSource(pointerOnly, AF, [ptr(B, 0, "uses", F)], SRC_FULL), TypeError);
  });
});

// ---------------------------------------------------------------------------------------------
// The older entry points

describe("older entry points stop on a pointer rule", () => {
  const SEEDS_T = set(record(["ref", ref]));
  const ROLES_T = set(record(["role", text]));
  const boom = new Error("slot read");
  const armed = () => new Proxy([], { get: () => { throw boom; }, has: () => { throw boom; }, getOwnPropertyDescriptor: () => { throw boom; } });
  const empty = [make(SEEDS_T, []), make(ROLES_T, [])] as const;
  const full = [make(SEEDS_T, [[["ref", RefT(F)]]]), make(ROLES_T, [[["role", TextT("uses")]]])] as const;
  const rules = [
    bind(plan(one(Pt(U)))),
    bind(plan(one(or(lit(TRUE), Pt(U))))),
    bind(plan(one(and(M(U), Pt(self(field(PAIR, SS))))))),
  ];

  test("judgeRule stops before the meter, limits or group are read", () => {
    for (const r of rules) {
      assert.throws(() => judgeRule(r, armed() as never, armed() as never, armed() as never, armed() as never), Unimplemented);
    }
  });

  test("3.31: correctByRule, runFollow, compareFollow and startRule stop before any slot, even on empty operands", () => {
    for (const r of rules) {
      for (const [d, roles] of [empty, full]) {
        assert.throws(() => correctByRule(d, roles, r, null, armed() as never), Unimplemented);
        assert.throws(() => runFollow(d, roles, r, null, armed(), new DemandsWork()), Unimplemented);
        assert.throws(() => compareFollow(d, roles, r, null, armed(), new DemandsWork()), Unimplemented);
      }
      assert.throws(() => startRule(r, armed()), Unimplemented);
    }
  });

  // 3.36 (docs/alg2/3-36-acquire-pointers.md) brings pointer rules into correctEndpoints: its
  // preflight now reads the columns. The direct 3.34 session still cannot take a prepared source.
  test("3.34's direct session startEndpointRule stops before the limits; correctEndpoints now reads the columns", () => {
    for (const r of rules) {
      for (const [d, roles] of [empty, full]) {
        const slot = (e: unknown) => e === boom;
        assert.throws(() => correctEndpoints(d, roles, r, null, armed() as never, armed() as never, armed() as never, armed() as never), slot);
        assert.throws(() => runEndpoints(d, roles, r, null, armed(), armed(), armed(), armed(), new DemandsWork()), slot);
        assert.throws(() => compareEndpoints(d, roles, r, null, armed(), armed(), armed(), armed(), new DemandsWork()), slot);
      }
      assert.throws(() => startEndpointRule(r, armed()), Unimplemented);
    }
  });

  test("rules without pointer keep the older routes", () => {
    const free = startRule(bind(plan(one(M(U)))));
    assert.equal(free.matching, true);
    assert.equal(inspectJudgment(free.judge(groupAF, new RuleWork())).disposition, "suppress");
    assert.equal(startEndpointRule(bind(plan(one(M(U))))).matching, true);
    assert.equal(startEndpointRule(bind(plan(one(lit(TRUE))))).matching, false);
  });
});

// ---------------------------------------------------------------------------------------------
// Work and bounds

describe("work and bounds across both kinds", () => {
  test("164 steps fit and 163 stop", () => {
    judge17(groupAF, SRC_FULL, new RuleWork(), { ...RULE_LIMITS, steps: 164 });
    const m = new RuleWork();
    assert.throws(() => judge17(groupAF, SRC_FULL, m, { ...RULE_LIMITS, steps: 163 }), ExecutionLimit);
  });

  const UU = bind(plan(one(or(M(U), Pt(U)))));
  test("M(U) or P(U) on three entries and four rows: 37 steps fit and 36 stop", () => {
    // 3 × 5 + 4 × 5 + or 1 + M leaf 1 = 37.
    const m = new RuleWork();
    judgeWithSource(UU, AF, groupAF, SRC_FULL, m, { ...RULE_LIMITS, steps: 37 });
    assert.equal(m.expressions.executed, 37);
    assert.throws(() => judgeWithSource(UU, AF, groupAF, SRC_FULL, new RuleWork(), { ...RULE_LIMITS, steps: 36 }), ExecutionLimit);
  });

  test("seven Text comparisons fit seven components and stop at six", () => {
    judgeWithSource(UU, AF, groupAF, SRC_FULL, new RuleWork(), { ...RULE_LIMITS, components: 7 });
    assert.throws(() => judgeWithSource(UU, AF, groupAF, SRC_FULL, new RuleWork(), { ...RULE_LIMITS, components: 6 }), ExecutionLimit);
  });

  test("1/1 + 1/1 = 2/1 in both kinds: 84 arithmetic units fit and 83 stop; fresh allowances on one meter", () => {
    // 12 units per sum (W = 3: 1 + 1 + 1 + 3 + 3 × 2), seven runs. The pointer site sits behind the
    // true first operand of or and still runs.
    const sum = eq(add(lit(n(1)), lit(n(1))), lit(n(2)));
    const r = bind(plan(one(or(M(sum), Pt(sum)))));
    const m = new RuleWork();
    const j = judgeWithSource(r, AF, groupAF, SRC_FULL, m, { ...RULE_LIMITS, units: 84 });
    assert.deepEqual(witnesses(j, 0, 1), [0, 1, 2, 3]);
    judgeWithSource(r, AF, groupAF, SRC_FULL, m, { ...RULE_LIMITS, units: 84 });
    assert.equal(m.expressions.arithmeticUnits, 168);
    assert.throws(() => judgeWithSource(r, AF, groupAF, SRC_FULL, new RuleWork(), { ...RULE_LIMITS, units: 83 }), ExecutionLimit);
  });

  test("128 levels through pointer fit; 129 stop", () => {
    // pointer at level 1, its predicate at 2: 126 nots reach the literal at 128.
    const nest = (k: number, inner: unknown): unknown => (k === 0 ? inner : not(nest(k - 1, inner)));
    plan(one(Pt(nest(126, lit(TRUE)))));
    assert.throws(() => checkRule(one(Pt(nest(127, lit(TRUE)))), []), ExecutionLimit);
  });

  test("a second pair reuses the prepared input and pays for all its own tests", () => {
    const m = new RuleWork();
    judge17(groupAF, SRC_FULL, m);
    judge17(groupQuotes, SRC_FULL, m);
    // Second: runs 3 × 1 + 5 × 4 = 23; 29 + 23 = 52.
    assert.equal(m.predicateRuns, 52);
    assert.equal(judgmentRule(judge17(groupAF, SRC_FULL)), R17);
  });
});

// ---------------------------------------------------------------------------------------------
// Named faults, each a small test for a probe

describe("named faults", () => {
  test("fault: feed the matching group to pointer", () => {
    assert.deepEqual(witnesses(judge17(groupAF, SRC_FULL), 2, 0), [2]);
  });
  test("fault: feed the source rows to matching", () => {
    assert.deepEqual(witnesses(judge17(groupAF, SRC_FULL), 0, 0), []);
  });
  test("fault: filter source rows by roles seen in the group", () => {
    assert.deepEqual(witnesses(judge17(groupQuotes, SRC_FULL), 3, 1), [0, 1, 2]);
  });
  test("fault: sort source rows by position", () => {
    assert.deepEqual(witnesses(judge17(groupAF, SRC_FULL), 4, 0), [3]);
  });
  test("fault: return authored positions as source indices", () => {
    assert.deepEqual(witnesses(judge17(groupAF, SRC_FULL), 2, 0), [2]);
    assert.deepEqual(witnesses(judge17(groupAF, SRC_FULL), 4, 0), [3]);
  });
  test("fault: merge sites sharing syntax", () => {
    const shared = Pt(C);
    const p = plan(one(and(shared, shared)));
    assert.deepEqual(inspectRule(p).sites, [2]);
    const j = judgeWithSource(bind(p), AF, groupAF, SRC_FULL);
    assert.deepEqual([witnesses(j, 0, 0), witnesses(j, 0, 1)], [[3], [3]]);
  });
  test("fault: stop on the first hit", () => {
    assert.deepEqual(witnesses(judge17(groupAF, SRC_FULL), 3, 1), [0, 1, 2]);
  });
  test("fault: skip a hidden site", () => {
    const j = judgeWithSource(bind(plan(one(or(lit(TRUE), Pt(C))))), AF, groupAF, SRC_FULL);
    assert.deepEqual(judgmentSite(j, 0, 0), { matched: true, witnesses: [3] });
  });
  test("fault: let pointer set the matching flag", () => {
    assert.deepEqual(ruleNeeds(plan(one(Pt(C)))), { matching: false, pointers: true });
  });
  test("fault: miss a hidden source requirement", () => {
    const p = plan(one(or(lit(TRUE), Pt(C))));
    assert.equal(ruleNeeds(p).pointers, true);
    assert.throws(() => judgeWithSource(bind(p), AF, groupAF, null), TypeError);
  });
  test("fault: ignore a later endpoint selection inside pointer", () => {
    const indirect = eq(field(ifThen(lit(TRUE), row, row), SS), lit(make(keys, [])));
    const r = checkRule([[[indirect, "ignore"], [Pt(self(field(PAIR, SS))), "ignore"]], "dispute"], []);
    assert.equal(r.ok, true);
  });
  test("fault: capture an outer binder", () => {
    invalid(one(caseOf(lit(SOME_C), lit(FALSE), "x", Pt(eq(local("x"), lit(txt("c")))))));
  });
  test("fault: permit matching inside pointer", () => {
    invalid(one(Pt(M(lit(TRUE)))));
  });
  test("fault: accept an empty input for another source", () => {
    const r = bind(plan(one(Pt(lit(TRUE)))));
    assert.throws(() => judgeWithSource(r, AF, groupAF, prepare(F, sourceSet(F, []))), TypeError);
  });
  test("fault: accept a wrong attached key", () => {
    const rows = make(sourceTy, [rowInput(B, A_POINTERS[0])]);
    assert.throws(() => prepareSource(refValue(A), rows), TypeError);
  });
  test("fault: allow a repeated position", () => {
    // Context sorts before position. The two copies of position 7 are separated by 8.
    const rows = sourceSet(A, [
      pointerInput(A, 7, "uses", RefT(F), null),
      pointerInput(A, 8, "uses", RefT(F), null),
      pointerInput(A, 7, "uses", RefT(F), "c"),
    ]);
    assert.throws(() => prepareSource(refValue(A), rows), TypeError);
  });
  test("fault: fill an omitted pointer from the incoming group", () => {
    // Position 2 is in the group but absent from a nonempty supplied answer.
    const j = judge17(groupAF, prepare(A, aRows([0, 1, 3])));
    assert.deepEqual(witnesses(j, 2, 1), [2]);
    assert.deepEqual(witnesses(j, 4, 0), []);
  });
  test("fault: reuse a result across pairs", () => {
    const N_ROWS = [pointerInput(N5, 0, "negates", RefT(D5), "draft"), pointerInput(N5, 1, "negates", RefT(E5), null)];
    const s = prepare(N5, sourceSet(N5, N_ROWS));
    const r = bind(plan(one(Pt(eq(["extract", 6, field(P, "target")], ["some", field(PAIR, "target")])))));
    const d = judgeWithSource(r, pair(N5, D5), [make(pointerTy, N_ROWS[0])], s);
    const e = judgeWithSource(r, pair(N5, E5), [make(pointerTy, N_ROWS[1])], s);
    assert.deepEqual([witnesses(d, 0, 0), witnesses(e, 0, 0)], [[1], [0]]);
  });
  test("fault: reset steps between kinds", () => {
    const r = bind(plan(one(or(M(U), Pt(U)))));
    assert.throws(() => judgeWithSource(r, AF, groupAF, SRC_FULL, new RuleWork(), { ...RULE_LIMITS, steps: 36 }), ExecutionLimit);
  });
  test("fault: reset arithmetic between kinds", () => {
    const sum = eq(add(lit(n(1)), lit(n(1))), lit(n(2)));
    const r = bind(plan(one(or(M(sum), Pt(sum)))));
    assert.throws(() => judgeWithSource(r, AF, groupAF, SRC_FULL, new RuleWork(), { ...RULE_LIMITS, units: 83 }), ExecutionLimit);
  });
  test("fault: let a pointer rule enter 3.34", () => {
    const boom = new Error("limits read");
    const armed = new Proxy({}, { get: () => { throw boom; } });
    assert.throws(() => startEndpointRule(bind(plan(one(Pt(U)))), armed), Unimplemented);
  });
});
