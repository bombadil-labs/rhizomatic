// Slice 3.30 (docs/alg2/3-30-matching.md): check one correction rule once, bind it, then judge one
// ordered pair on a supplied matching group, keeping every test Bool and every site's witnesses.
//
// Expected values come from vectors/alg2/discovery.md §§5, 8 and 12, vectors/alg2/program-bytes.md
// "Binder scope", spec/alg2/08-discovery.md §§3–4, 11 §4 and 05. Byte strings are written by hand
// with the encoder of ./hand.ts and must reproduce the §12 octet counts and digests. Every count of
// checked and executed occurrences, predicate runs, components and arithmetic units is derived by
// hand beside its assertion. Nothing is read back from the witness.

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { describe, test } from "node:test";
import { ExecutionLimit, type Target } from "../src/assertion.ts";
import { Work } from "../src/restricted.ts";
import {
  bindRule,
  BoundRule,
  checkExpression,
  checkOperation,
  checkRule,
  CheckedRule,
  encodeValue,
  ExpressionWork,
  inspectJudgment,
  inspectRule,
  judgeRule,
  judgmentEntry,
  judgmentPair,
  judgmentRule,
  judgmentSite,
  judgmentTest,
  makeValue,
  MAX_GROUP_ENTRIES,
  MAX_RULE_TESTS,
  RULE_LIMITS,
  RuleJudgment,
  rulePair,
  ruleParameter,
  ruleTest,
  RuleWork,
  Value,
  ValueWork,
  type Binding,
  type ParameterDeclaration,
  type RuleDisposition,
  type RuleLimits,
  type ValueType,
} from "../src/value.ts";
import { ar, bs, int, rec, opt, tg, tx } from "./hand.ts";

// ---------------------------------------------------------------------------------------------
// Values

type Ty = ValueType;
const bool: Ty = { kind: "bool" };
const num: Ty = { kind: "number" };
const text: Ty = { kind: "text" };
const ref: Ty = { kind: "ref" };
const target: Ty = { kind: "target" };
const option = (of: Ty): Ty => ({ kind: "option", of });
const set = (of: Ty): Ty => ({ kind: "set", of });
const record = (...fields: [string, Ty][]): Ty => ({ kind: "record", fields });

const pairTy = record(["source", ref], ["target", ref]);
const pointerTy = record(["context", option(text)], ["position", num], ["ref", ref], ["role", text], ["target", target]);
const envTy = record(["p", pointerTy], ["pair", pairTy]);

function make(type: Ty, input: unknown): Value {
  const r = makeValue(type, input, new ValueWork());
  assert.ok(r.ok, "makeValue refused a test input");
  return r.value;
}
const unhex = (h: string) => Uint8Array.from(Buffer.from(h, "hex"));
const hexOf = (b: Uint8Array) => Buffer.from(b).toString("hex");
const sha = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");

// §8 "Two roles and two paths".
const A = "6f42211d68b5711fbcf8baf97047eae2af0f1addc6fc2bca647b89c26cbe7a65";
const B = "575f58bf90fd1adfcb91679bc0df85605399e4b4b486c164c4222e034a767843";
const F = "21062aaee092a24b81ec054a41d2819704810201e0ed72af0cd34f602555cbe5";
// §5 letters are local and symbolic: any distinct addresses give the same judgments.
const sym = (byte: number) => Buffer.alloc(32, byte).toString("hex");
const D = sym(0xd0), E = sym(0xe0), N = sym(0x10), N2 = sym(0x12), K = sym(0x40);

const RefT = (h: string): Target => ({ kind: "ref", address: unhex(h) });
const TextT = (value: string): Target => ({ kind: "text", value });
const NumT = (n: bigint | number, d: bigint | number = 1n): Target => ({ kind: "number", numerator: BigInt(n), denominator: BigInt(d) });
const none = { kind: "none" } as const;
const some = (value: unknown) => ({ kind: "some", value });

const pairInput = (s: string, t: string) => [["source", RefT(s)], ["target", RefT(t)]];
const pair = (s: string, t: string) => make(pairTy, pairInput(s, t));
const pointerInput = (s: string, position: bigint | number, role: string, at: Target, context: string | null, d: bigint | number = 1n) => [
  ["context", context === null ? none : some(TextT(context))],
  ["position", NumT(position, d)],
  ["ref", RefT(s)],
  ["role", TextT(role)],
  ["target", at],
];
const ptr = (s: string, position: bigint | number, role: string, t: string, context: string | null = null) =>
  make(pointerTy, pointerInput(s, position, role, RefT(t), context));

/** §12: the group of a → f and the group of b → f. */
const groupAF = [ptr(A, 0, "uses", F), ptr(A, 1, "uses", F), ptr(A, 2, "quotes", F, "c")];
const groupBF = [ptr(B, 0, "quotes", F)];
const AF = pair(A, F);
const BF = pair(B, F);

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
const M = (predicate: unknown): X => ["matching", predicate];
const add = (e: unknown, f: unknown): X => ["add", e, f];

const P = field(row, "p");
const PAIR = field(row, "pair");
const WANTED: ParameterDeclaration = ["wanted", "value", text];
const SOME_C = make(option(text), some(TextT("c")));
const NONE_TEXT = make(option(text), none);
/** U, C and Q of §12: five occurrences each. */
const U = eq(field(P, "role"), param("wanted"));
const C = eq(field(P, "context"), lit(SOME_C));
const Q = eq(field(P, "role"), lit(txt("quotes")));

/** The §12 rule. Test 4 uses one shared syntax array at both sites. */
const MU = M(U);
const RULE12 = [
  [
    [M(and(U, C)), "ignore"],
    [and(M(U), M(C)), "dispute"],
    [or(lit(TRUE), M(Q)), "suppress"],
    [ifThen(lit(FALSE), M(U), eq(field(row, "source"), lit(make(ref, RefT(A))))), "ignore"],
    [or(MU, MU), "suppress"],
  ],
  "dispute",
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
const sites = (j: RuleJudgment, test: number, count: number) =>
  Array.from({ length: count }, (_, s) => judgmentSite(j, test, s).witnesses);

const PLAN12 = plan(RULE12, [WANTED]);
const bound = (wanted: string) => bind(PLAN12, [["wanted", txt(wanted)]]);

// ---------------------------------------------------------------------------------------------
// §12 by hand

describe("discovery §12: must the same occurrence satisfy both conditions?", () => {
  test("the pair and the three environments have the §12 bytes and digests", () => {
    // 05 §1: [domain, 2, profile, type, payload], 29 octets before the type.
    const value = (type: string, payload: string) => ar(tx("rhizomatic.value"), "02", tx("preview.1"), type, payload);
    const PAIR_T = rec(["source", "06"], ["target", "06"]); // 21 octets
    const POINTER_T = rec(["context", opt("02")], ["position", "01"], ["ref", "06"], ["role", "02"], ["target", "0a"]); // 48
    const ENV_T = rec(["p", POINTER_T], ["pair", PAIR_T]); // 81
    const pairP = ar(bs(A), bs(F)); // 69
    // 05 §2: Number 0/1 is [0, 1] in three octets; None is [] (80); Some(x) is the one-item array [x].
    const pointerP = (position: number, role: string, context: string | null) =>
      ar(context === null ? ar() : ar(tx(context)), ar(int(position), int(1)), bs(A), tx(role), tg.ref(F));
    const cases: [Value, string, number, string][] = [
      [AF, value(PAIR_T, pairP), 119, "97afa0702d359d84ae53c8ff62f285b70d43ddff6fc2f15516a954c40d291662"],
      [make(envTy, [["p", pointerInput(A, 0, "uses", RefT(F), null)], ["pair", pairInput(A, F)]]),
        value(ENV_T, ar(pointerP(0, "uses", null), pairP)), 260, "693c16da755b42bb3de05dff0e61243b0c3a6f919f5b2f92836aaeb125eeef21"],
      [make(envTy, [["p", pointerInput(A, 1, "uses", RefT(F), null)], ["pair", pairInput(A, F)]]),
        value(ENV_T, ar(pointerP(1, "uses", null), pairP)), 260, "dc4de7524af4301af5fd7f159d9e450d848a76478a54a4287390834341b8c9dc"],
      [make(envTy, [["p", pointerInput(A, 2, "quotes", RefT(F), "c")], ["pair", pairInput(A, F)]]),
        value(ENV_T, ar(pointerP(2, "quotes", "c"), pairP)), 264, "28e7333d6439091bce6d36dddbcaae0ad57da30d24c6d76037b2da1b2ffbea0f"],
    ];
    for (const [v, hand, octets, digest] of cases) {
      assert.equal(hand.length / 2, octets);
      assert.equal(sha(unhex(hand)), digest);
      const encoded = encodeValue(v);
      assert.equal(hexOf(encoded.bytes), hand);
      assert.equal(hexOf(encoded.digest), digest);
    }
  });

  test("the rule checks 58 occurrences in five tests with seven sites", () => {
    // Test 0: 1 + (1 + 5 + 5) = 12. Test 1: 1 + 6 + 6 = 13. Test 2: 1 + 1 + 6 = 8.
    // Test 3: 1 + 1 + 6 + 4 = 12. Test 4: 1 + 6 + 6 = 13, the shared array counted twice. 58.
    const m = new RuleWork();
    const p = plan(RULE12, [WANTED], m);
    assert.equal(m.expressions.checked, 58);
    assert.equal(m.tests, 5);
    assert.equal(m.sites, 7);
    assert.equal(m.expressions.executed, 0);
    assert.deepEqual(inspectRule(p), {
      tests: 5,
      dispositions: ["ignore", "dispute", "suppress", "ignore", "suppress"],
      fallback: "dispute",
      sites: [1, 2, 1, 1, 2],
      matching: true,
      parameters: ["wanted"],
    });
    assert.deepEqual(ruleTest(p, 4), { disposition: "suppress", sites: 2 });
  });

  test("uses on a → f: test 1 wins over the equal fallback after 21 runs and 132 steps", () => {
    // Per entry U and C cost 5 steps, and(U, C) 11 on a uses entry and 6 on the quotes entry.
    // Test 0: 11 + 11 + 6 + E 1 = 29. Test 1: 15 + 15 + and 3 = 33. Test 2: 15 + or 2 = 17.
    // Test 3: 15 + if(1) lit(1) eq(4) = 21. Test 4: 30 + or 2 = 32. Total 132.
    const m = new RuleWork();
    const j = judgeRule(bound("uses"), AF, groupAF, m);
    assert.deepEqual(inspectJudgment(j), { disposition: "dispute", winner: 1, tests: [false, true, true, true, true], entries: 3 });
    assert.deepEqual(sites(j, 0, 1), [[]]);
    assert.deepEqual(sites(j, 1, 2), [[0, 1], [2]]);
    assert.deepEqual(sites(j, 2, 1), [[2]]);
    assert.deepEqual(sites(j, 3, 1), [[0, 1]]);
    assert.deepEqual(sites(j, 4, 2), [[0, 1], [0, 1]]);
    assert.equal(m.predicateRuns, 21);
    assert.equal(m.expressions.executed, 132);
    assert.equal(m.hits, 10); // 0 + 2 + 1 + 1 + 2 + 2 + 2
    assert.equal(m.entries, 3);
    assert.equal(m.tests, 5);
    assert.equal(m.sites, 7);
  });

  test("quotes: all five pass, every list is [2], test 0 ignores, 127 steps", () => {
    // Test 0's predicate costs 6 + 6 + 11: five fewer than under uses.
    const m = new RuleWork();
    const j = judgeRule(bound("quotes"), AF, groupAF, m);
    assert.deepEqual(inspectJudgment(j), { disposition: "ignore", winner: 0, tests: [true, true, true, true, true], entries: 3 });
    for (const [t, c] of [[0, 1], [1, 2], [2, 1], [3, 1], [4, 2]] as const) {
      for (const w of sites(j, t, c)) assert.deepEqual(w, [2]);
    }
    assert.equal(m.expressions.executed, 127);
  });

  test("absent: tests 2 and 3 pass, only M(C) and M(Q) have [2], test 2 suppresses, 122 steps", () => {
    // Test 0: 18 + 1. Test 1: 30 + and 2. Test 2: 17. Test 3: 21. Test 4: 30 + or 3. Total 122.
    const m = new RuleWork();
    const j = judgeRule(bound("absent"), AF, groupAF, m);
    assert.deepEqual(inspectJudgment(j), { disposition: "suppress", winner: 2, tests: [false, false, true, true, false], entries: 3 });
    assert.deepEqual([...sites(j, 0, 1), ...sites(j, 1, 2), ...sites(j, 2, 1), ...sites(j, 3, 1), ...sites(j, 4, 2)],
      [[], [], [2], [2], [], [], []]);
    assert.equal(m.expressions.executed, 122);
  });

  test("b → f under uses: only test 2 passes with M(Q) at [0], seven runs and 50 steps", () => {
    // Test 0: 6 + 1. Test 1: 10 + 2. Test 2: 5 + 2. Test 3: 5 + 6. Test 4: 10 + 3. Total 50.
    const m = new RuleWork();
    const j = judgeRule(bound("uses"), BF, groupBF, m);
    assert.deepEqual(inspectJudgment(j), { disposition: "suppress", winner: 2, tests: [false, false, true, false, false], entries: 1 });
    assert.deepEqual([...sites(j, 0, 1), ...sites(j, 1, 2), ...sites(j, 2, 1), ...sites(j, 3, 1), ...sites(j, 4, 2)],
      [[], [], [], [0], [], [], []]);
    assert.equal(m.predicateRuns, 7);
    assert.equal(m.expressions.executed, 50);
  });

  test("only test 0 leaves the dispute fallback with no winner; no tests act alone", () => {
    const first = (RULE12[0] as unknown[])[0];
    const j = judgeRule(bind(plan([[first], "dispute"], [WANTED]), [["wanted", txt("uses")]]), AF, groupAF);
    assert.deepEqual(inspectJudgment(j), { disposition: "dispute", winner: null, tests: [false], entries: 3 });
    const m = new RuleWork();
    const empty = plan([[], "dispute"], [], m);
    assert.deepEqual(inspectRule(empty), { tests: 0, dispositions: [], fallback: "dispute", sites: [], matching: false, parameters: [] });
    const k = judgeRule(bind(empty), AF, groupAF, m);
    assert.deepEqual(inspectJudgment(k), { disposition: "dispute", winner: null, tests: [], entries: 3 });
    assert.equal(m.predicateRuns, 0);
    assert.equal(m.expressions.executed, 0);
  });

  test("one plan serves every binding and both pairs, and keeps each judgment's inputs", () => {
    const uses = bound("uses");
    const quotes = bound("quotes");
    assert.equal(uses.plan, PLAN12);
    assert.equal(quotes.plan, PLAN12);
    const j = judgeRule(uses, AF, groupAF);
    const k = judgeRule(quotes, AF, groupAF);
    assert.equal(judgmentRule(j), uses);
    assert.equal(judgmentRule(k), quotes);
    assert.equal(ruleParameter(judgmentRule(j), 0), ruleParameter(uses, 0));
    assert.equal(judgmentPair(j), AF);
    for (let i = 0; i < 3; i += 1) assert.equal(judgmentEntry(j, i), groupAF[i]);
    assert.equal(inspectJudgment(j).winner, 1);
    assert.equal(inspectJudgment(k).winner, 0);
  });
});

// ---------------------------------------------------------------------------------------------
// Named faults, each a small test

describe("ordered tests and sites", () => {
  test("the first true test wins, not the last", () => {
    const j = judgeRule(bound("uses"), AF, groupAF);
    assert.equal(inspectJudgment(j).winner, 1);
  });
  test("a winning test with the fallback's disposition is still the winner", () => {
    const j = judgeRule(bind(plan([[[lit(TRUE), "dispute"]], "dispute"])), BF, groupBF);
    assert.deepEqual(inspectJudgment(j), { disposition: "dispute", winner: 0, tests: [true], entries: 1 });
  });
  test("every test runs after the winner", () => {
    const j = judgeRule(bind(plan([[[lit(TRUE), "ignore"], [M(lit(TRUE)), "suppress"], [lit(FALSE), "dispute"]], "dispute"])), BF, groupBF);
    assert.deepEqual(inspectJudgment(j).tests, [true, true, false]);
    assert.deepEqual(judgmentSite(j, 1, 0), { matched: true, witnesses: [0] });
  });
  test("a site in a skipped operand still has its witnesses", () => {
    const j = judgeRule(bind(plan(one(or(lit(TRUE), M(Q))))), AF, groupAF);
    assert.deepEqual(judgmentSite(j, 0, 0), { matched: true, witnesses: [2] });
  });
  test("a hidden site alone makes the whole rule depend on the matching group", () => {
    const before = [lit(TRUE), "ignore"];
    const hidden = [ifThen(lit(FALSE), M(Q), lit(TRUE)), "suppress"];
    const p = plan([[before, hidden], "dispute"]);
    assert.equal(inspectRule(p).matching, true);
    assert.equal(inspectRule(plan([[before], "dispute"])).matching, false);
    assert.deepEqual(judgmentSite(judgeRule(bind(p), AF, groupAF), 1, 0), { matched: true, witnesses: [2] });
  });
  test("shared syntax at two sites keeps two lists", () => {
    const shared = M(Q);
    const p = plan(one(or(shared, shared)));
    assert.deepEqual(inspectRule(p).sites, [2]);
    const j = judgeRule(bind(p), AF, groupAF);
    assert.deepEqual(sites(j, 0, 2), [[2], [2]]);
  });
  test("a site keeps every witness", () => {
    const j = judgeRule(bind(plan(one(M(eq(field(P, "role"), lit(txt("uses"))))))), AF, groupAF);
    assert.deepEqual(judgmentSite(j, 0, 0).witnesses, [0, 1]);
  });
  test("a conjunction inside one predicate needs one occurrence", () => {
    const uses = eq(field(P, "role"), lit(txt("uses")));
    const j = judgeRule(bind(plan(one(M(and(uses, C))))), AF, groupAF);
    assert.deepEqual(inspectJudgment(j).tests, [false]);
    assert.deepEqual(judgmentSite(j, 0, 0).witnesses, []);
  });
  test("two sites may use different occurrences", () => {
    const uses = eq(field(P, "role"), lit(txt("uses")));
    const j = judgeRule(bind(plan(one(and(M(uses), M(C))))), AF, groupAF);
    assert.deepEqual(inspectJudgment(j).tests, [true]);
    assert.deepEqual(sites(j, 0, 2), [[0, 1], [2]]);
  });
  test("rebinding the same plan judges afresh", () => {
    const first = judgeRule(bound("uses"), AF, groupAF);
    const second = judgeRule(bound("quotes"), AF, groupAF);
    assert.equal(inspectJudgment(first).winner, 1);
    assert.equal(inspectJudgment(second).winner, 0);
    assert.deepEqual(judgmentSite(second, 1, 0).witnesses, [2]);
  });
  test("all three dispositions act as a test and as the fallback", () => {
    for (const d of ["ignore", "dispute", "suppress"] as const) {
      const other = d === "ignore" ? "suppress" : "ignore";
      assert.deepEqual(inspectJudgment(judgeRule(bind(plan(one(lit(TRUE), d, other))), BF, groupBF)).disposition, d);
      assert.deepEqual(inspectJudgment(judgeRule(bind(plan(one(lit(FALSE), other, d))), BF, groupBF)).disposition, d);
    }
  });
  test("two true tests with the same disposition: the first wins", () => {
    const j = judgeRule(bind(plan([[[lit(TRUE), "suppress"], [lit(TRUE), "suppress"]], "ignore"])), BF, groupBF);
    assert.deepEqual(inspectJudgment(j), { disposition: "suppress", winner: 0, tests: [true, true], entries: 1 });
  });
});

describe("the pair inside and outside predicates", () => {
  test("the predicate sees the pair: p.ref = pair.source", () => {
    const j = judgeRule(bind(plan(one(M(eq(field(P, "ref"), field(PAIR, "source")))))), AF, groupAF);
    assert.deepEqual(judgmentSite(j, 0, 0).witnesses, [0, 1, 2]);
  });
  test("the extracted Ref of p.target is pair.target; swapped endpoints fail", () => {
    const targetRef = ["extract", 6, field(P, "target")];
    const rule = [[
      [M(eq(targetRef, ["some", field(PAIR, "target")])), "ignore"],
      [M(eq(field(P, "ref"), field(PAIR, "target"))), "ignore"],
      [M(eq(targetRef, ["some", field(PAIR, "source")])), "ignore"],
    ], "dispute"];
    const j = judgeRule(bind(plan(rule)), AF, groupAF);
    assert.deepEqual(inspectJudgment(j).tests, [true, false, false]);
    assert.deepEqual(sites(j, 0, 1), [[0, 1, 2]]);
  });
  test("a whole pair compares with a value parameter of the pair type", () => {
    const p = plan(one(eq(row, param("expected"))), [["expected", "value", pairTy]]);
    assert.deepEqual(inspectJudgment(judgeRule(bind(p, [["expected", AF]]), AF, groupAF)).tests, [true]);
    assert.deepEqual(inspectJudgment(judgeRule(bind(p, [["expected", BF]]), AF, groupAF)).tests, [false]);
  });
  test("matching in a record field, then extracted, and a pair-only test", () => {
    const inField = field(["record", [["hit", M(Q)]]], "hit");
    const pairOnly = eq(field(row, "target"), lit(make(ref, RefT(F))));
    const p = plan([[[inField, "ignore"], [pairOnly, "dispute"]], "suppress"]);
    assert.deepEqual(inspectRule(p).sites, [1, 0]);
    const j = judgeRule(bind(p), AF, groupAF);
    assert.deepEqual(inspectJudgment(j).tests, [true, true]);
    assert.deepEqual(judgmentSite(j, 0, 0).witnesses, [2]);
  });
  test("a constructed sourceHeader field is ordinary; a selection on the pair widens it (3.32)", () => {
    const constructed = field(["record", [["sourceHeader", lit(TRUE)]]], "sourceHeader");
    assert.deepEqual(inspectJudgment(judgeRule(bind(plan(one(constructed))), BF, groupBF)).tests, [true]);
    assert.deepEqual(rulePair(plan(one(constructed))).endpoints, []);
    for (const name of ["sourceHeader", "targetHeader", "sourceSigners", "targetSigners"]) {
      // docs/alg2/3-32-endpoints.md replaces 3.30's deferral: each shape adds exactly its field.
      assert.deepEqual(rulePair(plan(one(eq(field(row, name), field(row, name))))).endpoints, [name]);
      assert.deepEqual(rulePair(plan(one(M(eq(field(PAIR, name), field(PAIR, name)))))).endpoints, [name]);
      // A pointer field, a parameter of the pair type and a constructed record add no endpoint.
      invalid(one(M(eq(field(P, name), field(P, name)))));
      invalid(one(eq(field(param("x"), name), field(param("x"), name))), [["x", "value", pairTy]]);
    }
    // A type fault elsewhere is still invalid-program, now after the selection was resolved.
    invalid(one(and(eq(lit(TRUE), lit(n(1))), eq(field(row, "sourceHeader"), lit(TRUE)))));
  });
});

describe("gaps, scope and skipped branches (§§5 and 12)", () => {
  const draft = M(eq(field(P, "context"), lit(make(option(text), some(TextT("draft"))))));
  const draftRule = [[[draft, "ignore"]], "dispute"];
  test("§5: n → d ignores with witness [0]; n → e disputes with none", () => {
    const r = bind(plan(draftRule));
    const d = judgeRule(r, pair(N, D), [ptr(N, 0, "negates", D, "draft")]);
    assert.deepEqual(inspectJudgment(d), { disposition: "ignore", winner: 0, tests: [true], entries: 1 });
    assert.deepEqual(judgmentSite(d, 0, 0).witnesses, [0]);
    const e = judgeRule(r, pair(N, E), [ptr(N, 1, "negates", E)]);
    assert.deepEqual(inspectJudgment(e), { disposition: "dispute", winner: null, tests: [false], entries: 1 });
  });
  test("witnesses are group indices, not positions", () => {
    // The replacement adds position 5 at e. Its draft witness is index 1, not 5.
    const r = bind(plan(draftRule));
    const e = judgeRule(r, pair(N2, E), [ptr(N2, 1, "negates", E), ptr(N2, 5, "negates", E, "draft")]);
    assert.deepEqual(judgmentSite(e, 0, 0).witnesses, [1]);
    assert.equal(inspectJudgment(e).disposition, "ignore");
    const d = judgeRule(r, pair(N2, D), [ptr(N2, 0, "negates", D, "draft")]);
    assert.deepEqual(judgmentSite(d, 0, 0).witnesses, [0]);
  });
  test("§5 with k: a source test before the fallback suppresses k → e only", () => {
    const withK = bind(plan([[[draft, "ignore"], [eq(field(row, "source"), lit(make(ref, RefT(K)))), "suppress"]], "dispute"]));
    const n = judgeRule(withK, pair(N, E), [ptr(N, 1, "negates", E)]);
    assert.deepEqual(inspectJudgment(n), { disposition: "dispute", winner: null, tests: [false, false], entries: 1 });
    const k = judgeRule(withK, pair(K, E), [ptr(K, 0, "negates", E)]);
    assert.deepEqual(inspectJudgment(k), { disposition: "suppress", winner: 1, tests: [false, true], entries: 1 });
    // Without the source test both sources dispute.
    assert.equal(inspectJudgment(judgeRule(bind(plan(draftRule)), pair(K, E), [ptr(K, 0, "negates", E)])).disposition, "dispute");
  });
  test("false and M(C), not M(C) and a None case each keep [2]", () => {
    const uses = bind(plan([[
      [and(lit(FALSE), M(C)), "ignore"],
      [not(M(C)), "ignore"],
      [caseOf(lit(NONE_TEXT), lit(TRUE), "y", M(C)), "suppress"],
    ], "dispute"]));
    const j = judgeRule(uses, AF, groupAF);
    assert.deepEqual(inspectJudgment(j), { disposition: "suppress", winner: 2, tests: [false, false, true], entries: 3 });
    assert.deepEqual([...sites(j, 0, 1), ...sites(j, 1, 1), ...sites(j, 2, 1)], [[2], [2], [2]]);
  });
  test("a case on p.context inside the predicate keeps the same witness", () => {
    const inner = caseOf(field(P, "context"), lit(FALSE), "v", eq(local("v"), lit(txt("c"))));
    const j = judgeRule(bind(plan(one(M(inner)))), AF, groupAF);
    assert.deepEqual(judgmentSite(j, 0, 0).witnesses, [2]);
  });
  test("an outer binder is unreadable inside matching", () => {
    invalid(one(caseOf(lit(SOME_C), lit(FALSE), "x", M(eq(local("x"), lit(txt("c")))))));
  });
  test("an outer binder's name is reserved inside matching", () => {
    invalid(one(caseOf(lit(SOME_C), lit(FALSE), "x", M(caseOf(field(P, "context"), lit(FALSE), "x", lit(TRUE))))));
  });
  test("a distinct inner name passes, the outer Some arm executes, and disjoint sites reuse a name", () => {
    const inner = (name: string) => M(caseOf(field(P, "context"), lit(FALSE), name, eq(local(name), lit(txt("c")))));
    const rule = one(caseOf(lit(SOME_C), lit(FALSE), "x", and(eq(local("x"), lit(txt("c"))), and(inner("y"), inner("y")))));
    const j = judgeRule(bind(plan(rule)), AF, groupAF);
    assert.deepEqual(inspectJudgment(j).tests, [true]);
    assert.deepEqual(sites(j, 0, 2), [[2], [2]]);
  });
  test("program-bytes binder scope: disjoint h in two tests passes, nested h in a predicate does not", () => {
    // An Option(Text) parameter stands in for a header here; test/endpoints.test.ts uses the real fields.
    const params: ParameterDeclaration[] = [["header", "value", option(text)]];
    invalid(one(caseOf(param("header"), lit(FALSE), "h", M(caseOf(param("header"), lit(FALSE), "h", lit(TRUE))))), params);
    plan([[[caseOf(param("header"), lit(FALSE), "h", lit(TRUE)), "ignore"], [caseOf(param("header"), lit(FALSE), "h", lit(TRUE)), "ignore"]], "dispute"], params);
    // A binder never takes a parameter's name, used or not.
    invalid(one(M(caseOf(field(P, "context"), lit(FALSE), "header", lit(TRUE)))), params);
  });
});

// ---------------------------------------------------------------------------------------------
// Checking

describe("checking a rule", () => {
  test("wrong rows, non-Bool tests and predicates, arities and dispositions are invalid-program", () => {
    invalid(one(eq(field(row, "p"), field(row, "p"))), [], "the pair has no p");
    invalid(one(M(eq(field(row, "source"), field(row, "source")))), [], "the environment has no source");
    invalid(one(lit(txt("yes"))));
    invalid(one(M(lit(txt("yes")))));
    invalid(one(["matching"]));
    invalid(one(["matching", lit(TRUE), lit(TRUE)]));
    invalid([[[lit(TRUE), "ignore", "x"]], "dispute"]);
    invalid([[[lit(TRUE)]], "dispute"]);
    invalid([[[lit(TRUE), "ignore"]]], [], "omitted fallback");
    invalid([[], "dispute", "x"]);
    invalid([[[lit(TRUE), "allow"]], "dispute"]);
    invalid([[], "allow"]);
    invalid([[], new String("dispute")]);
    invalid([[[lit(TRUE), new String("ignore")]], "dispute"]);
    invalid(["not tests", "dispute"]);
    invalid("rule");
    invalid([[undefined], "dispute"], [], "a hole");
    invalid(one(eq(param("G"), param("G"))), [["G", "relation", set(record(["a", bool]))]], "a relation reference");
  });
  test("matching inside a predicate is invalid", () => {
    invalid(one(M(M(lit(TRUE)))));
    invalid(one(M(and(lit(TRUE), M(lit(TRUE))))));
  });
  test("the other three correction forms are invalid inside a predicate; malformed exists and correlate are invalid in a test", () => {
    // docs/alg2/3-35-source-pointers.md implements pointer in a test; it stays invalid inside one.
    for (const tag of ["pointer", "exists", "correlate"]) {
      // docs/alg2/3-37-earlier-rows.md implements exists and docs/alg2/3-38-correlate.md correlate: this
      // malformed spelling is invalid in a test.
      if (tag !== "pointer") invalid(one([tag, lit(TRUE)]));
      invalid(one(M([tag, lit(TRUE)])));
      invalid(one(M(ifThen(lit(TRUE), lit(TRUE), [tag, lit(TRUE)]))), [], "even in an unused arm");
    }
    // Superseded by slice 3.56 (docs/alg2/3-56-reference-prefixes.md, item 4): prefix resolves and
    // checks now, so Bool operands are a type fault. Superseded by slice 3.57
    // (docs/alg2/3-57-occurrences.md, item 3): occurrence resolves and checks too. Superseded by slice
    // 3.58 (docs/alg2/3-58-bytes.md, item 4): the Bytes selections check in a predicate; a wrong
    // selector or a Text against a List(Number) is a fault.
    invalid(one(M(eq(["prefix", lit(TRUE), lit(TRUE)], lit(TRUE)))));
    invalid(one(M(eq(["occurrence", lit(TRUE), lit(TRUE)], lit(TRUE)))));
    const BYTES = ["literal", make({ kind: "bytes" }, { kind: "bytes", media: "text/plain", contents: new Uint8Array() })];
    const MEDIA = ["field", BYTES, "media"];
    const OCTETS = ["field", BYTES, "octets"];
    assert.ok(checkRule(one(M(eq(MEDIA, MEDIA))), []).ok);
    assert.ok(checkRule(one(M(eq(OCTETS, OCTETS))), []).ok);
    invalid(one(M(eq(MEDIA, OCTETS))));
    invalid(one(M(eq(["field", BYTES, "contents"], MEDIA))));
    // Superseded deferral (docs/alg2/3-52-collection-items.md): the List constructor checks now, so
    // this two-item spelling is an arity fault and a typed empty List is valid in a predicate.
    invalid(one(M(eq(["list", []], ["list", []]))));
    assert.ok(checkRule(one(M(eq(["list", { kind: "bool" }, []], ["list", { kind: "bool" }, []]))), []).ok);
  });
  test("ordinary matching stays invalid outside a rule", () => {
    assert.deepEqual(checkExpression(M(lit(TRUE)), pairTy, []), { ok: false, reason: "invalid-program" });
    assert.deepEqual(checkOperation(["where", ["R"], M(lit(TRUE))], [["R", "relation", set(pairTy)]]), { ok: false, reason: "invalid-program" });
  });
  test("a cycle through matching and a bad last test after a true one are invalid", () => {
    const loop: X = ["not", null];
    loop[1] = loop;
    invalid(one(M(loop)));
    const self: X = ["matching", null];
    self[1] = self;
    invalid(one(self));
    invalid([[[lit(TRUE), "ignore"], [lit(n(1)), "ignore"]], "dispute"]);
  });
  test("each syntax field and entry is read once per appearance", () => {
    const reads = new Map<string, number>();
    const watch = <T extends object>(name: string, o: T): T => new Proxy(o, {
      get(t, k, r) {
        const key = `${name}.${String(k)}`;
        reads.set(key, (reads.get(key) ?? 0) + 1);
        return Reflect.get(t, k, r);
      },
    });
    const predicate = watch("pred", eq(field(P, "role"), lit(txt("quotes"))));
    const test0 = watch("test", [watch("e", or(M(predicate), M(predicate))), "suppress"]);
    const rule = watch("rule", [watch("tests", [test0]), "ignore"]);
    plan(rule);
    for (const key of ["rule.0", "rule.1", "rule.length", "tests.0", "tests.length", "test.0", "test.1", "test.length", "e.0", "e.1", "e.2"]) {
      assert.equal(reads.get(key), 1, key);
    }
    assert.equal(reads.get("pred.0"), 2, "one read per appearance");
  });
  test("host errors propagate; a stopped check returns nothing", () => {
    const boom = new Error("host");
    const tests = [[lit(TRUE), "ignore"]];
    Object.defineProperty(tests, 1, { get() { throw boom; }, enumerable: true });
    assert.throws(() => checkRule([tests, "dispute"], []), (e) => e === boom);
  });
  test("mutating the syntax after checking changes nothing", () => {
    const e = M(eq(field(P, "role"), lit(txt("quotes"))));
    const rule = one(e) as unknown[];
    const p = plan(rule);
    (e as unknown[])[1] = lit(FALSE);
    ((rule[0] as unknown[])[0] as unknown[])[1] = "dispute";
    rule[1] = "dispute";
    const j = judgeRule(bind(p), AF, groupAF);
    assert.deepEqual(inspectJudgment(j), { disposition: "suppress", winner: 0, tests: [true], entries: 3 });
  });
});

describe("binding a rule", () => {
  const params: ParameterDeclaration[] = [WANTED, ["spare", "value", num]];
  const p = plan(one(M(U)), params);
  test("an unused parameter still needs its binding", () => {
    assert.deepEqual(bindRule(p, [["wanted", txt("uses")]]), { ok: false, reason: "invalid-binding" });
  });
  test("missing, repeated, extra and mistyped bindings are invalid-binding; parameters by name order", () => {
    const refused = { ok: false, reason: "invalid-binding" };
    assert.deepEqual(bindRule(p, [["wanted", txt("uses")], ["wanted", txt("uses")]]), refused);
    assert.deepEqual(bindRule(p, [["spare", n(1)], ["wanted", txt("uses")], ["other", n(1)]]), refused);
    assert.deepEqual(bindRule(p, [["spare", txt("1")], ["wanted", txt("uses")]]), refused);
    assert.deepEqual(bindRule(p, [["spare", n(1)], ["wanted", n(1)]]), refused);
    assert.deepEqual(bindRule(p, [["spare", n(1)], ["wanted"]] as unknown as Binding[]), refused);
    const m = new RuleWork();
    const spare = n(7);
    const wanted = txt("uses");
    const r = bind(p, [["wanted", wanted], ["spare", spare]], m);
    assert.equal(m.expressions.executed, 0);
    assert.deepEqual(inspectRule(p).parameters, ["spare", "wanted"]);
    assert.equal(ruleParameter(r, 0), spare);
    assert.equal(ruleParameter(r, 1), wanted);
    assert.throws(() => ruleParameter(r, 2), RangeError);
  });
});

// ---------------------------------------------------------------------------------------------
// The supplied group

describe("the supplied group", () => {
  const r = bind(plan(one(M(lit(TRUE)))));
  const misuse = (group: unknown, p: Value = AF) => {
    const m = new RuleWork();
    assert.throws(() => judgeRule(r, p, group as Value[], m), TypeError);
    assert.equal(m.expressions.executed, 0, "nothing runs before the whole group is checked");
  };
  test("a group entry from another source is a TypeError", () => {
    misuse([ptr(B, 0, "uses", F)]);
  });
  test("a repeated position is a TypeError", () => {
    misuse([ptr(A, 1, "uses", F), ptr(A, 1, "quotes", F)]);
  });
  test("wrong target, Entity or Occurrence, empty role or context, empty group and bad positions", () => {
    misuse([ptr(A, 0, "uses", B)]);
    misuse([make(pointerTy, pointerInput(A, 0, "uses", { kind: "entity", name: unhex(F) }, null))]);
    misuse([make(pointerTy, pointerInput(A, 0, "uses", { kind: "occurrence", address: unhex(F), position: 0n } as Target, null))]);
    misuse([make(pointerTy, pointerInput(A, 0, "uses", TextT(F), null))]);
    misuse([ptr(A, 0, "", F)]);
    misuse([ptr(A, 0, "uses", F, "")]);
    misuse([]);
    misuse([ptr(A, 1, "uses", F), ptr(A, 0, "uses", F)]);
    misuse([ptr(A, -1, "uses", F)]);
    misuse([make(pointerTy, pointerInput(A, 1, "uses", RefT(F), null, 2))]);
    misuse([ptr(A, 65_536, "uses", F)]);
    misuse([txt("not a pointer")]);
    misuse([ptr(A, 0, "uses", F)], make(record(["source", ref]), [["source", RefT(A)]]));
    misuse([ptr(A, 0, "uses", F), ptr(A, 1, "uses", F), ptr(A, 2, "uses", B)], AF);
    misuse("not an array");
    const j = judgeRule(r, AF, [ptr(A, 65_535, "uses", F)]);
    assert.deepEqual(inspectJudgment(j).tests, [true]);
  });
  test("holes, inherited entries and forged values are TypeErrors", () => {
    misuse([ptr(A, 0, "uses", F), , ptr(A, 2, "uses", F)]);
    const inherited: Value[] = [];
    inherited.length = 1;
    Object.setPrototypeOf(inherited, Object.assign(Object.create(Array.prototype), { 0: ptr(A, 0, "uses", F) }));
    misuse(inherited);
    misuse([Object.create(Value.prototype)]);
    assert.throws(() => judgeRule(r, Object.create(Value.prototype), groupAF), TypeError);
    assert.throws(() => judgeRule(Object.create(BoundRule.prototype), AF, groupAF), TypeError);
    assert.throws(() => bindRule(Object.create(CheckedRule.prototype), []), TypeError);
    assert.throws(() => inspectRule(Object.create(CheckedRule.prototype)), TypeError);
    assert.throws(() => inspectJudgment(Object.create(RuleJudgment.prototype)), TypeError);
    assert.throws(() => checkRule(one(lit(TRUE)), [], new ExpressionWork() as unknown as RuleWork), TypeError);
    assert.throws(() => judgeRule(r, AF, groupAF, {} as RuleWork), TypeError);
    assert.throws(() => judgeRule(r, AF, groupAF, new RuleWork(), { ...RULE_LIMITS, steps: RULE_LIMITS.steps + 1 }), TypeError);
  });
  test("reject forged nested meters before any binding or group is read", () => {
    assert.throws(() => new RuleWork(Object.create(ExpressionWork.prototype)), TypeError);
    assert.throws(() => new RuleWork(new Proxy(new ExpressionWork(), {})), TypeError);
    assert.throws(() => new RuleWork(new ExpressionWork(Object.create(ValueWork.prototype))), TypeError);
    assert.throws(() => new RuleWork(new ExpressionWork(new ValueWork(Object.create(Work.prototype)))), TypeError);
  });
  test("a constant checks the entire group and rejects a mismatched record schema", () => {
    const constant = bind(plan([[], "dispute"]));
    const wrong = make(record(["other", ref], ["target", ref]), [["other", RefT(A)], ["target", RefT(F)]]);
    assert.throws(() => judgeRule(constant, wrong, groupAF), TypeError);
    assert.throws(() => judgeRule(constant, AF, [groupAF[0]!, ptr(B, 2, "uses", F)]), TypeError);
    assert.throws(() => judgeRule(constant, AF, []), TypeError);
  });
  test("each entry is read once; a hostile length propagates or refuses", () => {
    const reads: number[] = [0, 0, 0];
    const group = new Proxy([...groupAF], {
      get(t, k, rc) {
        if (typeof k === "string" && /^\d+$/.test(k)) reads[Number(k)]! += 1;
        return Reflect.get(t, k, rc);
      },
    });
    judgeRule(r, AF, group);
    assert.deepEqual(reads, [1, 1, 1]);
    const boom = new Error("host");
    assert.throws(() => judgeRule(r, AF, new Proxy([], { get(t, k, rc) { if (k === "length") throw boom; return Reflect.get(t, k, rc); } })), (e) => e === boom);
    assert.throws(() => judgeRule(r, AF, new Proxy([], { get(t, k, rc) { return k === "length" ? 1.5 : Reflect.get(t, k, rc); } })), TypeError);
  });
  test("a nested judgment inside an entry read leaves both answers intact", () => {
    const inner = bound("quotes");
    let nested: RuleJudgment | undefined;
    const group = [...groupAF];
    Object.defineProperty(group, 0, {
      get() {
        nested = judgeRule(inner, AF, groupAF);
        return groupAF[0];
      },
      enumerable: true,
    });
    const j = judgeRule(bound("uses"), AF, group);
    assert.equal(inspectJudgment(j).winner, 1);
    assert.equal(inspectJudgment(nested!).winner, 0);
  });
  test("mutating the group or an inspected copy changes nothing; bad positions are RangeErrors", () => {
    const group = [...groupAF];
    const j = judgeRule(bound("uses"), AF, group);
    group.reverse();
    group.length = 0;
    const fields = inspectJudgment(j);
    fields.tests[1] = false;
    judgmentSite(j, 1, 0).witnesses.push(2);
    inspectRule(PLAN12).dispositions[1] = "ignore";
    assert.deepEqual(inspectJudgment(j), { disposition: "dispute", winner: 1, tests: [false, true, true, true, true], entries: 3 });
    assert.deepEqual(judgmentSite(j, 1, 0).witnesses, [0, 1]);
    assert.equal(judgmentEntry(j, 2), groupAF[2]);
    for (const [t, s] of [[5, 0], [1, 2], [-1, 0], [0.5, 0], [0, 1], ["0", 0]] as const) {
      assert.throws(() => judgmentSite(j, t as number, s), RangeError);
    }
    assert.throws(() => judgmentEntry(j, 3), RangeError);
    assert.throws(() => judgmentTest(j, 5), RangeError);
    assert.throws(() => ruleTest(PLAN12, 5), RangeError);
    assert.equal(judgmentTest(j, 4), true);
  });
});

// ---------------------------------------------------------------------------------------------
// Work and bounds

describe("work and bounds", () => {
  const nest = (k: number, inner: unknown): unknown => (k === 0 ? inner : not(nest(k - 1, inner)));
  test("128 levels through a predicate fit; one more stops", () => {
    // matching at level 1, its predicate at 2: 126 nots reach the literal at 128.
    plan(one(M(nest(126, lit(TRUE)))));
    assert.throws(() => checkRule(one(M(nest(127, lit(TRUE)))), []), ExecutionLimit);
  });
  test("65,536 occurrences split across tests fit; one more stops", () => {
    const tests = Array.from({ length: 32_768 }, () => [M(lit(TRUE)), "ignore"]);
    const m = new RuleWork();
    plan([tests, "dispute"], [], m);
    assert.equal(m.expressions.checked, 65_536);
    tests[32_767] = [M(not(lit(TRUE))), "ignore"];
    assert.throws(() => checkRule([tests, "dispute"], []), ExecutionLimit);
  });
  test("excess tests and entries stop before any is read", () => {
    let reads = 0;
    const counted = (length: number) => new Proxy(new Array(length), {
      get(t, k, r) {
        if (typeof k === "string" && /^\d+$/.test(k)) reads += 1;
        return Reflect.get(t, k, r);
      },
    });
    assert.equal(MAX_RULE_TESTS, 65_536);
    assert.equal(MAX_GROUP_ENTRIES, 65_536);
    assert.throws(() => checkRule([counted(65_537), "dispute"], []), ExecutionLimit);
    assert.throws(() => judgeRule(bind(plan(one(lit(TRUE)))), AF, counted(65_537)), ExecutionLimit);
    assert.equal(reads, 0);
  });
  test("1,024 tests of M(false) on 1,023 positions spend exactly 1,048,576 steps; one more test stops", () => {
    // Each test: 1,023 predicate runs of one step and E's one leaf: 1,024. Times 1,024 tests.
    const group = Array.from({ length: 1_023 }, (_, i) => ptr(A, i, "uses", F));
    const tests = Array.from({ length: 1_024 }, () => [M(lit(FALSE)), "ignore"]);
    const m = new RuleWork();
    const j = judgeRule(bind(plan([tests, "dispute"])), AF, group, m);
    assert.equal(m.expressions.executed, 1_048_576);
    assert.equal(m.predicateRuns, 1_047_552);
    assert.equal(m.hits, 0);
    assert.equal(inspectJudgment(j).winner, null);
    const over = new RuleWork();
    assert.throws(() => judgeRule(bind(plan([[...tests, [lit(FALSE), "ignore"]], "dispute"])), AF, group, over), ExecutionLimit);
    assert.equal(over.expressions.executed, 1_048_576);
  });
  test("steps accumulate across tests", () => {
    // Two tests of M(true) on one entry: 1 + 1 steps each, 4 in all.
    const r = bind(plan([[[M(lit(TRUE)), "ignore"], [M(lit(TRUE)), "ignore"]], "dispute"]));
    judgeRule(r, BF, groupBF, new RuleWork(), { ...RULE_LIMITS, steps: 4 });
    assert.throws(() => judgeRule(r, BF, groupBF, new RuleWork(), { ...RULE_LIMITS, steps: 3 }), ExecutionLimit);
  });
  test("components accumulate across sites", () => {
    // Each Text comparison of a role visits one component. Two sites on three entries: 6.
    const role = M(eq(field(P, "role"), lit(txt("uses"))));
    const r = bind(plan([[[role, "ignore"], [role, "ignore"]], "dispute"]));
    judgeRule(r, AF, groupAF, new RuleWork(), { ...RULE_LIMITS, components: 6 });
    assert.throws(() => judgeRule(r, AF, groupAF, new RuleWork(), { ...RULE_LIMITS, components: 5 }), ExecutionLimit);
  });
  test("arithmetic accumulates across sites", () => {
    // 1/1 + 1/1 with widths a = b = c = d = 1: W = 3, a·d + b·c + b·d + W + W·(b + d) = 12.
    // Two sites on three entries: 72 units.
    const sum = M(eq(add(lit(n(1)), lit(n(1))), lit(n(2))));
    const r = bind(plan(one(and(sum, sum))));
    const m = new RuleWork();
    judgeRule(r, AF, groupAF, m, { ...RULE_LIMITS, units: 72 });
    assert.equal(m.expressions.arithmeticUnits, 72);
    assert.throws(() => judgeRule(r, AF, groupAF, new RuleWork(), { ...RULE_LIMITS, units: 71 }), ExecutionLimit);
  });
  test("a skipped ordinary branch spends no arithmetic, but a predicate inside it can exhaust the allowance", () => {
    const sum = eq(add(lit(n(1)), lit(n(1))), lit(n(2)));
    const r = bind(plan(one(ifThen(lit(TRUE), lit(TRUE), and(sum, M(sum))))));
    const m = new RuleWork();
    judgeRule(r, AF, groupAF, m, { ...RULE_LIMITS, units: 36 });
    assert.equal(m.expressions.arithmeticUnits, 36, "three predicate runs of 12; the skipped sum adds nothing");
    assert.throws(() => judgeRule(r, AF, groupAF, new RuleWork(), { ...RULE_LIMITS, units: 35 }), ExecutionLimit);
  });
  test("a reused meter accumulates counts and gets fresh allowances", () => {
    const r = bind(plan([[[M(lit(TRUE)), "ignore"], [M(lit(TRUE)), "ignore"]], "dispute"]));
    const m = new RuleWork();
    const limits: RuleLimits = { ...RULE_LIMITS, steps: 4 };
    judgeRule(r, BF, groupBF, m, limits);
    judgeRule(r, BF, groupBF, m, limits);
    assert.equal(m.expressions.executed, 8);
    assert.equal(m.predicateRuns, 4);
    assert.equal(m.entries, 2);
  });
});
