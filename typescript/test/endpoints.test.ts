// Slice 3.32 (docs/alg2/3-32-endpoints.md): resolve the pair type of the whole rule before typing,
// then judge one ordered pair on supplied headers and signer sets.
//
// Expected values come from vectors/alg2/discovery.md §§12 and 14, vectors/alg2/program-bytes.md
// ("Endpoint or earlier row", "Binder scope"), spec/alg2/11-program-bytes.md §4, 08 §§3–4, 04 §2
// and 05. Byte strings are written by hand with the encoder of ./hand.ts and must reproduce the §14
// octet counts and digests. The 32 verdicts come from the policy text of 08 §4 written as a
// separate truth function. Every count of checked and executed occurrences, predicate runs and
// comparison components is derived by hand beside its assertion. Nothing is read back from the
// witness to form an expectation.

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { describe, test } from "node:test";
import { ExecutionLimit, type Target } from "../src/assertion.ts";
import { correctByRule } from "../src/correct.ts";
import { DemandsWork } from "../src/demands.ts";
import { runFollow } from "../src/internal/decisions.ts";
import { Unimplemented } from "../src/restricted.ts";
import {
  bindRule,
  BoundRule,
  checkExpression,
  checkRule,
  CheckedRule,
  encodeValue,
  inspectJudgment,
  inspectRule,
  judgeRule,
  judgmentEntry,
  judgmentPair,
  judgmentRule,
  judgmentSite,
  makeValue,
  MAX_EXPRESSION_OCCURRENCES,
  RULE_LIMITS,
  rulePair,
  RuleWork,
  startRule,
  Value,
  ValueWork,
  type Binding,
  type ParameterDeclaration,
  type RuleDisposition,
  type ValueType,
} from "../src/value.ts";
import { ar, bodyHex, bs, HEADER_T, int, J, K, opt, POINTER_T, rec, tg, tx } from "./hand.ts";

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

/** 04 §2 Header. */
const headerTy = record(["author", key], ["authored", option(time)], ["generation", num], ["lower", option(time)],
  ["profile", text], ["ref", ref], ["upper", option(time)]);
const keys = set(key);
const pointerTy = record(["context", option(text)], ["position", num], ["ref", ref], ["role", text], ["target", target]);

const SH = "sourceHeader", SS = "sourceSigners", TH = "targetHeader", TS = "targetSigners";
/** Weights 1, 2, 4 and 8 of §14. */
const WEIGHTED = [SH, SS, TH, TS] as const;
const namesOf = (mask: number) => WEIGHTED.filter((_, e) => (mask & (1 << e)) !== 0);

/** The pair type of 11 §4 for a subset, fields in Text order: source, SH, SS, target, TH, TS. */
function pairTy(mask: number): Ty {
  const fields: [string, Ty][] = [["source", ref]];
  if (mask & 1) fields.push([SH, option(headerTy)]);
  if (mask & 2) fields.push([SS, keys]);
  fields.push(["target", ref]);
  if (mask & 4) fields.push([TH, option(headerTy)]);
  if (mask & 8) fields.push([TS, keys]);
  return record(...fields);
}

function make(type: Ty, input: unknown): Value {
  const r = makeValue(type, input, new ValueWork());
  assert.ok(r.ok, "makeValue refused a test input");
  return r.value;
}
const unhex = (h: string) => Uint8Array.from(Buffer.from(h, "hex"));
const hexOf = (b: Uint8Array) => Buffer.from(b).toString("hex");
const sha = (b: Uint8Array | string) => createHash("sha256").update(typeof b === "string" ? unhex(b) : b).digest("hex");

const RefT = (h: string): Target => ({ kind: "ref", address: unhex(h) });
const KeyT = (h: string): Target => ({ kind: "key", key: unhex(h) });
const TextT = (value: string): Target => ({ kind: "text", value });
const NumT = (n: bigint | number, d: bigint | number = 1n): Target => ({ kind: "number", numerator: BigInt(n), denominator: BigInt(d) });
const TimeT = (t: bigint): Target => ({ kind: "time", microseconds: t });
const none = { kind: "none" } as const;
const some = (value: unknown) => ({ kind: "some", value });

// discovery §8 "Two roles and two paths".
const A = "6f42211d68b5711fbcf8baf97047eae2af0f1addc6fc2bca647b89c26cbe7a65";
const F = "21062aaee092a24b81ec054a41d2819704810201e0ed72af0cd34f602555cbe5";
/** §14: a with K replaced by J as claimed author, keeping its four pointers. */
const AJ = "751700459872c7bc4e67ecf821c1a18040291b8a0b9dea889141db0a7921316a";
/** A symbolic Ref for the self-pair. */
const X = Buffer.alloc(32, 0x5a).toString("hex");

/** One endpoint input: a header's claimed author (null for None) or a signer list. */
interface Ends {
  sh?: string | null;
  ss?: readonly string[];
  th?: string | null;
  ts?: readonly string[];
  /** The source header's authored time, if any. */
  authored?: bigint;
  /** Replace a header's ref. */
  shRef?: string;
  thRef?: string;
}
const maskOf = (e: Ends) => (e.sh !== undefined ? 1 : 0) | (e.ss !== undefined ? 2 : 0) | (e.th !== undefined ? 4 : 0) | (e.ts !== undefined ? 8 : 0);
const headerInput = (r: string, author: string, authored?: bigint) => [
  ["author", KeyT(author)], ["authored", authored === undefined ? none : some(TimeT(authored))], ["generation", NumT(2)],
  ["lower", none], ["profile", TextT("preview.1")], ["ref", RefT(r)], ["upper", none],
];
function pairInput(s: string, t: string, e: Ends): unknown {
  const out: unknown[] = [["source", RefT(s)], ["target", RefT(t)]];
  if (e.sh !== undefined) out.push([SH, e.sh === null ? none : some(headerInput(e.shRef ?? s, e.sh, e.authored))]);
  if (e.ss !== undefined) out.push([SS, e.ss.map(KeyT)]);
  if (e.th !== undefined) out.push([TH, e.th === null ? none : some(headerInput(e.thRef ?? t, e.th))]);
  if (e.ts !== undefined) out.push([TS, e.ts.map(KeyT)]);
  return out;
}
const pairOf = (s: string, t: string, e: Ends = {}) => make(pairTy(maskOf(e)), pairInput(s, t, e));

const pointerInput = (s: string, position: number, role: string, t: string, context: string | null) => [
  ["context", context === null ? none : some(TextT(context))],
  ["position", NumT(position)],
  ["ref", RefT(s)],
  ["role", TextT(role)],
  ["target", RefT(t)],
];
const ptr = (s: string, position: number, role: string, t: string, context: string | null = null) =>
  make(pointerTy, pointerInput(s, position, role, t, context));
/** §12: the group of a → f, for a and for the J-authored a. */
const groupOf = (s: string) => [ptr(s, 0, "uses", F), ptr(s, 1, "uses", F), ptr(s, 2, "quotes", F, "c")];
const GROUP_A = groupOf(A);
const GROUP_AJ = groupOf(AJ);

const TRUE = make(bool, { kind: "bool", value: true });
const FALSE = make(bool, { kind: "bool", value: false });
const txt = (s: string) => make(text, TextT(s));
const n = (z: number) => make(num, NumT(z));
const keyValue = (h: string) => make(key, KeyT(h));
const NO_KEYS = make(keys, []);

// ---------------------------------------------------------------------------------------------
// Syntax

type S = unknown[];
const lit = (v: Value): S => ["literal", v];
const row: S = ["row"];
const param = (name: string): S => ["param", name];
const field = (e: unknown, s: string | number): S => ["field", e, s];
const eq = (e: unknown, f: unknown): S => ["eq", e, f];
const member = (e: unknown, f: unknown): S => ["member", e, f];
const and = (e: unknown, f: unknown): S => ["and", e, f];
const or = (e: unknown, f: unknown): S => ["or", e, f];
const not = (e: unknown): S => ["not", e];
const ifThen = (c: unknown, a: unknown, b: unknown): S => ["if", c, a, b];
const caseOf = (o: unknown, absent: unknown, name: string, present: unknown): S => ["case", o, absent, name, present];
const local = (name: string): S => ["local", name];
const M = (predicate: unknown): S => ["matching", predicate];
const someOf = (e: unknown): S => ["some", e];
const noneOf = (t: unknown): S => ["none", t];

const P = field(row, "p");
const PAIR = field(row, "pair");
/** A direct selection on the current pair in a test. */
const sel = (name: string) => field(row, name);
/** A direct selection on the predicate's pair. */
const pairSel = (name: string) => field(PAIR, name);
const self = (e: unknown) => eq(e, e);
/** discovery §12 Q. */
const Q = eq(field(P, "role"), lit(txt("quotes")));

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
const one = (e: unknown, d: RuleDisposition = "ignore", fallback: RuleDisposition = "dispute") => [[[e, d]], fallback];
const isType = (fn: () => unknown, message?: string) => assert.throws(fn, TypeError, message);

// ---------------------------------------------------------------------------------------------
// §14 bytes by hand (05 §1: [domain, 2, profile, type, payload])

const value = (type: string, payload: string) => ar(tx("rhizomatic.value"), "02", tx("preview.1"), type, payload);
const KEYS_T = ar("0d", "07");
/** A header payload: author, three absent times, generation [2,1], profile, ref (05 §2). */
const headerP = (r: string, author: string) => ar(bs(author), "80", ar("02", "01"), "80", tx("preview.1"), bs(r), "80");
function pairHex(s: string, t: string, e: Ends): string {
  const types: [string, string][] = [["source", "06"]];
  const items = [bs(s)];
  if (e.sh !== undefined) { types.push([SH, opt(HEADER_T)]); items.push(e.sh === null ? "80" : ar(headerP(s, e.sh))); }
  if (e.ss !== undefined) { types.push([SS, KEYS_T]); items.push(ar(...e.ss.map(bs))); }
  types.push(["target", "06"]);
  items.push(bs(t));
  if (e.th !== undefined) { types.push([TH, opt(HEADER_T)]); items.push(e.th === null ? "80" : ar(headerP(t, e.th))); }
  if (e.ts !== undefined) { types.push([TS, KEYS_T]); items.push(ar(...e.ts.map(bs))); }
  return value(rec(...types), ar(...items));
}

/** The verified self-retraction of §14, with J,K in key order. */
const START: Ends = { sh: K, ss: [J, K], th: K };
const ROWS: { change: string; source: string; ends: Ends; tests: [boolean, boolean]; winner: number | null; decision: RuleDisposition; octets: number; digest: string; steps: number }[] = [
  { change: "none", source: A, ends: START, tests: [false, true], winner: 1, decision: "suppress", octets: 558, digest: "ffcf17bce42792fbeee4d1bdd646574a10ac3a6191bc1978bf33fb44830aaefc", steps: 23 },
  { change: "SS = {J}", source: A, ends: { ...START, ss: [J] }, tests: [true, true], winner: 0, decision: "ignore", octets: 524, digest: "a8feead24dac8f12c335b41e11852d21ba38e55874c6a93c2884f71776bffcf6", steps: 23 },
  { change: "SS empty", source: A, ends: { ...START, ss: [] }, tests: [true, true], winner: 0, decision: "ignore", octets: 490, digest: "eab3c6cf6c6e5f66887a4a5e823f792c50d8c75d0da21635c9c41004ffce6977", steps: 23 },
  { change: "SH absent", source: A, ends: { ...START, sh: null }, tests: [true, false], winner: 0, decision: "ignore", octets: 473, digest: "26db671f0bd5e4f2744e6277ad57657d5c5d6e634a5ba971527b6ce8b577e265", steps: 8 },
  { change: "TH absent", source: A, ends: { ...START, th: null }, tests: [true, false], winner: 0, decision: "ignore", octets: 473, digest: "b84c4d53e63e7f8937da95f3d1fb3f12e0a14957c95e62a9f604fb3c25c84f2d", steps: 14 },
  { change: "source by J", source: AJ, ends: { ...START, sh: J }, tests: [false, false], winner: null, decision: "dispute", octets: 558, digest: "2ee55557ced78122426df469cf140c2c3c78fe0e8e930ccfc1970c251b7b2817", steps: 23 },
];

/** §14 tests 0 and 1. Test 0: 14 occurrences; test 1: 13. */
const T0 = caseOf(sel(SH), lit(TRUE), "s", caseOf(sel(TH), lit(TRUE), "t", not(member(field(local("s"), "author"), sel(SS)))));
const T1 = caseOf(sel(SH), lit(FALSE), "s", caseOf(sel(TH), lit(FALSE), "t", eq(field(local("s"), "author"), field(local("t"), "author"))));
const SRR = [[[T0, "ignore"], [T1, "suppress"]], "dispute"];

describe("discovery §14: a co-signer and a missing header", () => {
  test("a with J as author has the §14 Ref; every pair has the §14 bytes and digest", () => {
    const pointers = [["uses", tg.ref(F), null], ["uses", tg.ref(F), null], ["quotes", tg.ref(F), "c"], ["uses", tg.occ(F, 0), null]] as const;
    assert.equal(sha(bodyHex({ author: K, pointers })), A);
    const aj = bodyHex({ author: J, pointers });
    assert.equal(aj.length / 2, 247);
    assert.equal(sha(aj), AJ);
    for (const r of ROWS) {
      const hand = pairHex(r.source, F, r.ends);
      assert.equal(hand.length / 2, r.octets, r.change);
      assert.equal(sha(hand), r.digest, r.change);
      const encoded = encodeValue(pairOf(r.source, F, r.ends));
      assert.equal(hexOf(encoded.bytes), hand, r.change);
      assert.equal(hexOf(encoded.digest), r.digest, r.change);
    }
  });

  test("the plan has source, SH, SS, target, TH and no targetSigners; 14 + 13 checked occurrences", () => {
    const m = new RuleWork();
    const p = plan(SRR, [], m);
    assert.equal(m.expressions.checked, 27);
    assert.equal(m.resolved, 27, "resolution reads each occurrence once, counted apart");
    assert.equal(m.expressions.executed, 0);
    assert.deepEqual(rulePair(p), { type: pairTy(7), endpoints: [SH, SS, TH] });
    assert.deepEqual(inspectRule(p), { tests: 2, dispositions: ["ignore", "suppress"], fallback: "dispute", sites: [0, 0], matching: false, parameters: [] });
  });

  test("the six rows: outcomes, winners, decisions and 23, 8 or 14 executed occurrences", () => {
    // Both headers: test 0 = case 1 + SH 2 + case 1 + TH 2 + not 1 + member 1 + s.author 2 + SS 2 = 12;
    // test 1 = 1 + 2 + 1 + 2 + eq 1 + 2 + 2 = 11. SH None: 4 + 4. TH None only: 7 + 7.
    const r = bind(plan(SRR));
    for (const row of ROWS) {
      const m = new RuleWork();
      const pair = pairOf(row.source, F, row.ends);
      const group = row.source === A ? GROUP_A : GROUP_AJ;
      const j = judgeRule(r, pair, group, m);
      assert.deepEqual(inspectJudgment(j), { disposition: row.decision, winner: row.winner, tests: row.tests, entries: 3 }, row.change);
      assert.equal(m.expressions.executed, row.steps, row.change);
      assert.equal(m.headers, (row.ends.sh === null ? 0 : 1) + (row.ends.th === null ? 0 : 1), row.change);
      assert.equal(m.entries, 3);
      assert.equal(m.predicateRuns, 0);
      assert.equal(judgmentPair(j), pair, "the exact pair is retained");
      for (let i = 0; i < 3; i += 1) assert.equal(judgmentEntry(j, i), group[i], "every group entry is retained");
    }
  });

  test("all 32 combinations under one plan: 28 ignore, 2 suppress, 2 dispute; two ignores also pass test 1", () => {
    // 08 §4 policy text, written separately: ignore if a header is None or the claimed author of the
    // source is not a signer; suppress if both headers claim the same author; otherwise dispute.
    const verdict = (author: string, shP: boolean, thP: boolean, signers: readonly string[]) => {
      const t0 = !shP || !thP || !signers.includes(author);
      const t1 = shP && thP && author === K;
      return { tests: [t0, t1], decision: t0 ? "ignore" : t1 ? "suppress" : "dispute", steps: !shP ? 8 : !thP ? 14 : 23 };
    };
    const r = bind(plan(SRR));
    const tally: Record<string, number> = {};
    let ignoredWithTest1 = 0;
    for (const [source, author] of [[A, K], [AJ, J]] as const) {
      for (const shP of [false, true]) {
        for (const thP of [false, true]) {
          for (const signers of [[], [J], [K], [J, K]]) {
            const m = new RuleWork();
            const want = verdict(author, shP, thP, signers);
            const j = judgeRule(r, pairOf(source, F, { sh: shP ? author : null, ss: signers, th: thP ? K : null }), groupOf(source), m);
            const got = inspectJudgment(j);
            assert.deepEqual(got.tests, want.tests);
            assert.equal(got.disposition, want.decision);
            assert.equal(m.expressions.executed, want.steps);
            tally[got.disposition] = (tally[got.disposition] ?? 0) + 1;
            if (got.disposition === "ignore" && got.tests[1]) ignoredWithTest1 += 1;
          }
        }
      }
    }
    assert.deepEqual(tally, { ignore: 28, suppress: 2, dispute: 2 });
    assert.equal(ignoredWithTest1, 2);
  });
});

// ---------------------------------------------------------------------------------------------
// §14 W: a later test changes the first test's type

const W_ENDS: Ends = { sh: K, ss: [J, K], th: K, ts: [J] };
const W0_ENDS: Ends = { ...W_ENDS, ts: [] };
const W = pairOf(A, F, W_ENDS);
const W0 = pairOf(A, F, W0_ENDS);
const EXPECTED_W: ParameterDeclaration = ["expected", "value", pairTy(15)];
const EXPECTED_5: ParameterDeclaration = ["expected", "value", pairTy(7)];
const TEST0 = eq(row, param("expected"));
/** Test 3: true or M(Q and member(J, pair.targetSigners)). 14 occurrences. */
const TEST3 = or(lit(TRUE), M(and(Q, member(lit(keyValue(J)), pairSel(TS)))));
const RULE_W = [[[TEST0, "ignore"], [T0, "ignore"], [T1, "suppress"], [TEST3, "dispute"]], "dispute"];

describe("discovery §14: a later test changes the first test's type", () => {
  test("W, W0 and the environment of group index 2 have the §14 bytes", () => {
    const w = pairHex(A, F, W_ENDS);
    const w0 = pairHex(A, F, W0_ENDS);
    const pointer2 = ar(ar(tx("c")), ar(int(2), int(1)), bs(A), tx("quotes"), tg.ref(F));
    const wTypes: [string, string][] = [["source", "06"], [SH, opt(HEADER_T)], [SS, KEYS_T], ["target", "06"], [TH, opt(HEADER_T)], [TS, KEYS_T]];
    const wPayload = ar(bs(A), ar(headerP(A, K)), ar(bs(J), bs(K)), bs(F), ar(headerP(F, K)), ar(bs(J)));
    assert.equal(w, value(rec(...wTypes), wPayload));
    const env = value(rec(["p", POINTER_T], ["pair", rec(...wTypes)]), ar(pointer2, wPayload));
    for (const [v, hand, octets, digest] of [
      [W, w, 611, "e1bcaf061d269961ad6a70c6110b9eb768d852164469684896c27a9191c4c1b8"],
      [W0, w0, 577, "778ea3199ae5b6da91508307e05501b50a218a726cf1c443f1e68bc9cc94e3eb"],
      [make(record(["p", pointerTy], ["pair", pairTy(15)]), [["p", pointerInput(A, 2, "quotes", F, "c")], ["pair", pairInput(A, F, W_ENDS)]]),
        env, 756, "fed560d080f99e26afe38e5691a8abd2265ec9dcb93bae9e7003595f524c1bf7"],
    ] as const) {
      assert.equal(hand.length / 2, octets);
      assert.equal(sha(hand), digest);
      assert.equal(hexOf(encodeValue(v).bytes), hand);
    }
  });

  test("one plan: 44 checked occurrences and all four endpoints; only test 3 selects targetSigners", () => {
    // Test 0: 3. Tests 1 and 2: 14 + 13. Test 3: or 1 + true 1 + M 1 + and 1 + Q 5 + member 1 + J 1 + 3 = 14.
    const m = new RuleWork();
    const p = plan(RULE_W, [EXPECTED_W], m);
    assert.equal(m.expressions.checked, 44);
    assert.equal(m.resolved, 44);
    assert.equal(m.sites, 1);
    assert.deepEqual(rulePair(p), { type: pairTy(15), endpoints: [SH, SS, TH, TS] });
    assert.deepEqual(inspectRule(p).sites, [0, 0, 0, 1]);
    assert.equal(inspectRule(p).matching, true);
  });

  const CASES: [string, Value, Value, boolean[], number | null, RuleDisposition, number[]][] = [
    ["W, W", W, W, [true, false, true, true], 0, "ignore", [2]],
    ["W0, W", W0, W, [false, false, true, true], 2, "suppress", []],
    ["W, W0", W, W0, [false, false, true, true], 2, "suppress", [2]],
    ["W0, W0", W0, W0, [true, false, true, true], 0, "ignore", []],
  ];
  test("the four cases on one plan: 51 steps, three predicate runs, each witness and its Pointer", () => {
    // Outside: test 0 eq, row, param = 3; tests 1 and 2 with both headers 12 + 11; test 3 or + true = 2.
    // Inside, per entry: and 1 + Q 5 on the two uses entries = 6 each; on quotes and 1 + Q 5 + member 5 = 11.
    const p = plan(RULE_W, [EXPECTED_W]);
    for (const [label, pair, expected, tests, winner, disposition, witnesses] of CASES) {
      const m = new RuleWork();
      const r = bind(p, [["expected", expected]]);
      const j = judgeRule(r, pair, GROUP_A, m);
      assert.deepEqual(inspectJudgment(j), { disposition, winner, tests, entries: 3 }, label);
      assert.deepEqual(judgmentSite(j, 3, 0), { matched: witnesses.length > 0, witnesses }, label);
      for (const w of witnesses) assert.equal(judgmentEntry(j, w), GROUP_A[w], "the witness leads to the original Pointer");
      assert.equal(m.expressions.executed, 51, label);
      assert.equal(m.predicateRuns, 3, label);
      assert.equal(judgmentPair(j), pair);
      assert.equal(judgmentRule(j), r);
    }
  });

  test("51 steps fit and 50 stop; a second binding on one meter judges afresh", () => {
    const p = plan(RULE_W, [EXPECTED_W]);
    const r = bind(p, [["expected", W]]);
    judgeRule(r, W, GROUP_A, new RuleWork(), { ...RULE_LIMITS, steps: 51 });
    assert.throws(() => judgeRule(r, W, GROUP_A, new RuleWork(), { ...RULE_LIMITS, steps: 50 }), ExecutionLimit);
    const m = new RuleWork();
    const first = judgeRule(r, W, GROUP_A, m);
    const second = judgeRule(bind(p, [["expected", W0]], m), W, GROUP_A, m);
    assert.deepEqual(inspectJudgment(first).tests, [true, false, true, true]);
    assert.deepEqual(inspectJudgment(second).tests, [false, false, true, true]);
    assert.equal(inspectJudgment(second).winner, 2);
    assert.equal(m.expressions.executed, 102, "two judgments of 51 steps on one meter");
    assert.equal(m.predicateRuns, 6);
  });

  test("removing test 3 makes the whole-row comparison ill-typed; the five-field type checks until test 3 returns", () => {
    const shortened = [[[TEST0, "ignore"], [T0, "ignore"], [T1, "suppress"]], "dispute"];
    invalid(shortened, [EXPECTED_W]);
    const p = plan(shortened, [EXPECTED_5]);
    assert.deepEqual(rulePair(p), { type: pairTy(7), endpoints: [SH, SS, TH] });
    invalid(RULE_W, [EXPECTED_5]);
    // Mistyped expected bindings and pairs are refused before any judgment.
    const r = bind(plan(RULE_W, [EXPECTED_W]), [["expected", W]]);
    for (const e of [0, 1, 2, 3]) {
      const narrower: Ends = { ...W_ENDS };
      delete (narrower as Record<string, unknown>)[["sh", "ss", "th", "ts"][e]!];
      assert.deepEqual(bindRule(plan(RULE_W, [EXPECTED_W]), [["expected", pairOf(A, F, narrower)]]), { ok: false, reason: "invalid-binding" });
      const m = new RuleWork();
      isType(() => judgeRule(r, pairOf(A, F, narrower), GROUP_A, m), `missing ${WEIGHTED[e]}`);
      assert.equal(m.expressions.executed, 0);
      assert.equal(m.entries, 0, "the pair is refused before the group is read");
    }
    assert.deepEqual(bindRule(plan(RULE_W, [EXPECTED_W]), []), { ok: false, reason: "invalid-binding" });
    assert.deepEqual(bindRule(plan(RULE_W, [EXPECTED_W]), [["expected", txt("W")]]), { ok: false, reason: "invalid-binding" });
  });
});

// ---------------------------------------------------------------------------------------------
// §14: sixteen subsets

describe("discovery §14: every subset of the four endpoints", () => {
  /** Test 0: the whole row against expected; then each selected field compared to itself. */
  const subsetRule = (mask: number, inside: boolean) => [[
    [TEST0, "ignore"],
    ...namesOf(mask).map((name) => [inside ? M(self(pairSel(name))) : self(sel(name)), "ignore"]),
  ], "dispute"];
  const endsOf = (mask: number): Ends => ({
    ...(mask & 1 ? { sh: W_ENDS.sh } : {}), ...(mask & 2 ? { ss: W_ENDS.ss } : {}),
    ...(mask & 4 ? { th: W_ENDS.th } : {}), ...(mask & 8 ? { ts: W_ENDS.ts } : {}),
  });

  test("both locations: exact plan fields, matching flag, whole-row equality, outcomes and witnesses [0,1,2]", () => {
    for (let mask = 0; mask < 16; mask += 1) {
      const names = namesOf(mask);
      const pair = pairOf(A, F, endsOf(mask));
      for (const inside of [false, true]) {
        const label = `${mask} ${inside ? "inside" : "outside"}`;
        const p = plan(subsetRule(mask, inside), [["expected", "value", pairTy(mask)]]);
        assert.deepEqual(rulePair(p), { type: pairTy(mask), endpoints: names }, label);
        assert.equal(inspectRule(p).matching, inside && names.length > 0, label);
        const j = judgeRule(bind(p, [["expected", pair]]), pair, GROUP_A);
        assert.deepEqual(inspectJudgment(j), { disposition: "ignore", winner: 0, tests: Array(names.length + 1).fill(true), entries: 3 }, label);
        if (inside) for (let t = 1; t <= names.length; t += 1) assert.deepEqual(judgmentSite(j, t, 0).witnesses, [0, 1, 2], label);
        for (let i = 0; i < 3; i += 1) assert.equal(judgmentEntry(j, i), GROUP_A[i]);
      }
    }
  });

  test("the sixteen pairs concatenated by weight have 5,840 octets and the §14 digest", () => {
    // 16 × 119 for source and target, each header 176 when present and the signer sets 87 and 53.
    let hand = "";
    let witness = "";
    for (let mask = 0; mask < 16; mask += 1) {
      hand += pairHex(A, F, endsOf(mask));
      witness += hexOf(encodeValue(pairOf(A, F, endsOf(mask))).bytes);
    }
    assert.equal(hand.length / 2, 5_840);
    assert.equal(16 * 119 + 8 * (176 + 176 + 87 + 53), 5_840);
    assert.equal(sha(hand), "977319a057e7035954ba315051e52f412fa599288b44c3832d9cbed771f9c7e1");
    assert.equal(witness, hand);
  });

  test("a pair with one extra or one missing field is refused for every subset", () => {
    for (let mask = 0; mask < 16; mask += 1) {
      const r = bind(plan(subsetRule(mask, false), [["expected", "value", pairTy(mask)]]), [["expected", pairOf(A, F, endsOf(mask))]]);
      for (let e = 0; e < 4; e += 1) isType(() => judgeRule(r, pairOf(A, F, endsOf(mask ^ (1 << e))), GROUP_A), `${mask} ^ ${1 << e}`);
    }
  });
});

// ---------------------------------------------------------------------------------------------
// Direct selections and aliases

describe("discovery §14: direct selections and aliases", () => {
  const indirect = eq(field(ifThen(lit(TRUE), row, row), SS), lit(NO_KEYS));
  const direct = self(sel(SS));
  const viaLocal = caseOf(someOf(row), lit(FALSE), "r", eq(field(local("r"), SS), lit(NO_KEYS)));
  const jk = pairOf(A, F, { ss: [J, K] });

  test("an indirect use needs a direct selection somewhere; either test order", () => {
    for (const alias of [indirect, viaLocal]) {
      invalid(one(alias));
      const forward = plan([[[alias, "ignore"], [direct, "suppress"]], "dispute"]);
      assert.deepEqual(rulePair(forward).endpoints, [SS]);
      assert.deepEqual(inspectJudgment(judgeRule(bind(forward), jk, GROUP_A)), { disposition: "suppress", winner: 1, tests: [false, true], entries: 3 });
      const reverse = plan([[[direct, "suppress"], [alias, "ignore"]], "dispute"]);
      assert.deepEqual(inspectJudgment(judgeRule(bind(reverse), jk, GROUP_A)), { disposition: "suppress", winner: 0, tests: [true, false], entries: 3 });
    }
  });

  test("a later pointer form selecting sourceSigners makes the indirect use check in either order; inside matching it is invalid", () => {
    // docs/alg2/3-35-source-pointers.md replaces the 3.32 deferral of pointer. A selection hidden in a
    // deferred correlate form still stops before ordinary typing.
    const pointer = ["pointer", self(pairSel(SS))];
    assert.deepEqual(rulePair(plan([[[indirect, "ignore"], [pointer, "ignore"]], "dispute"])).endpoints, [SS]);
    assert.deepEqual(rulePair(plan([[[pointer, "ignore"], [indirect, "ignore"]], "dispute"])).endpoints, [SS]);
    invalid([[[indirect, "ignore"]], "dispute"]);
    invalid([[[indirect, "ignore"], [M(pointer), "ignore"]], "dispute"]);
    invalid([[[direct, "ignore"], [M(pointer), "ignore"]], "dispute"]);
    // Superseded by slice 3.57 (docs/alg2/3-57-occurrences.md, item 3): no expression tag stops in the syntax pass, so an earlier
    // type fault decides over occurrence of Bools, itself a type fault, and over the Bytes selection.
    const fault = eq(lit(TRUE), lit(n(1)));
    const occurred = ["occurrence", lit(TRUE), lit(TRUE)];
    invalid([[[fault, "ignore"], [eq(occurred, occurred), "ignore"]], "dispute"]);
    invalid([[[fault, "ignore"], [M(eq(occurred, occurred)), "ignore"]], "dispute"]);
    invalid([[[M(eq(occurred, occurred)), "ignore"]], "dispute"]);
    const MEDIA = ["field", ["literal", make({ kind: "bytes" }, { kind: "bytes", media: "text/plain", contents: new Uint8Array() })], "media"];
    invalid([[[fault, "ignore"], [eq(MEDIA, MEDIA), "ignore"]], "dispute"]);
    invalid([[[fault, "ignore"], [M(eq(MEDIA, MEDIA)), "ignore"]], "dispute"]);
    // Superseded by slice 3.58 (docs/alg2/3-58-bytes.md, item 4): the selection checks, so the later
    // fault is reached and decides; alone the matching test checks.
    invalid([[[M(eq(MEDIA, MEDIA)), "ignore"], [fault, "ignore"]], "dispute"]);
    assert.ok(checkRule([[[M(eq(MEDIA, MEDIA)), "ignore"]], "dispute"], []).ok);
    // Superseded deferral (docs/alg2/3-56-reference-prefixes.md, item 4): prefix resolves and checks
    // now, so the earlier type fault decides, and Bool operands are a type fault of their own.
    const prefixed = ["prefix", lit(TRUE), lit(TRUE)];
    invalid([[[fault, "ignore"], [eq(prefixed, prefixed), "ignore"]], "dispute"]);
    invalid([[[M(eq(prefixed, prefixed)), "ignore"]], "dispute"]);
    // Superseded deferrals (docs/alg2/3-52-collection-items.md): the List and Set constructors resolve
    // and check now. The two malformed spellings are resolution faults, and a well-formed one leaves
    // the earlier type fault to decide.
    for (const malformed of [["list", []], ["set", 0, []]]) {
      invalid([[[eq(malformed, malformed), "ignore"]], "dispute"]);
      invalid([[[M(eq(malformed, malformed)), "ignore"]], "dispute"]);
    }
    for (const formed of [["list", { kind: "bool" }, [lit(TRUE)]], ["set", { kind: "bool" }, []]]) {
      invalid([[[fault, "ignore"], [eq(formed, formed), "ignore"]], "dispute"]);
      assert.ok(checkRule([[[eq(formed, formed), "ignore"], [M(eq(formed, formed)), "ignore"]], "dispute"], []).ok);
    }
    // docs/alg2/3-37-earlier-rows.md implements exists and docs/alg2/3-38-correlate.md correlate: their
    // malformed spellings are now invalid-program.
    invalid([[[fault, "ignore"], [["correlate", lit(TRUE)], "ignore"]], "dispute"]);
    invalid([[[fault, "ignore"], [["exists", lit(TRUE)], "ignore"]], "dispute"]);
  });

  test("inside matching only pair.targetHeader adds it; row and p do not; a Header local's field is the Header's", () => {
    const some = caseOf(pairSel(TH), lit(FALSE), "h", eq(field(local("h"), "ref"), field(PAIR, "target")));
    const p = plan(one(M(some)));
    assert.deepEqual(rulePair(p).endpoints, [TH]);
    invalid(one(M(self(field(row, TH)))));
    invalid(one(M(self(field(P, TH)))));
    const j = judgeRule(bind(p), pairOf(A, F, { th: K }), GROUP_A);
    assert.deepEqual(judgmentSite(j, 0, 0).witnesses, [0, 1, 2]);
    // Selecting ref or author on a header local adds nothing more.
    assert.deepEqual(rulePair(plan(one(caseOf(sel(SH), lit(FALSE), "h", eq(field(local("h"), "ref"), sel("source")))))).endpoints, [SH]);
  });

  test("a constructed record or value parameter named sourceSigners adds nothing; a selection inside a constructed field does", () => {
    const constructed = self(field(["record", [[SS, lit(NO_KEYS)]]], SS));
    assert.deepEqual(rulePair(plan(one(constructed))), { type: pairTy(0), endpoints: [] });
    const lookalike: ParameterDeclaration = ["x", "value", record([SS, keys])];
    assert.deepEqual(rulePair(plan(one(self(field(param("x"), SS))), [lookalike])).endpoints, []);
    // Even a parameter of a wide pair type keeps the rule's own pair at source and target.
    assert.deepEqual(rulePair(plan(one(self(field(param("x"), SS))), [["x", "value", pairTy(2)]])).endpoints, []);
    const wrapped = field(["record", [["inner", sel(SS)]]], "inner");
    assert.deepEqual(rulePair(plan(one(self(wrapped)))).endpoints, [SS]);
  });

  test("selections in a tuple, an untaken case arm and a test after a true literal all count", () => {
    const inTuple = eq(field(["tuple", [sel(TH)]], 0), field(["tuple", [sel(TH)]], 0));
    assert.deepEqual(rulePair(plan(one(inTuple))).endpoints, [TH]);
    const untaken = caseOf(noneOf(bool), lit(TRUE), "b", self(sel(TS)));
    assert.deepEqual(rulePair(plan(one(untaken))).endpoints, [TS]);
    const afterTrue = [[[lit(TRUE), "ignore"], [self(sel(SH)), "suppress"]], "dispute"];
    const p = plan(afterTrue);
    assert.deepEqual(rulePair(p).endpoints, [SH]);
    // The pair still needs the field, even though test 1 never wins.
    isType(() => judgeRule(bind(p), pairOf(A, F), GROUP_A));
    assert.deepEqual(inspectJudgment(judgeRule(bind(p), pairOf(A, F, { sh: null }), GROUP_A)).tests, [true, true]);
  });

  test("one eq(row, row) array serves the outer test and a predicate; an outer-only selection is refused inside", () => {
    const shared = eq(row, row);
    const p = plan([[[shared, "ignore"], [M(shared), "ignore"]], "dispute"]);
    assert.deepEqual(rulePair(p).endpoints, []);
    const outerOnly = self(sel(SS));
    plan(one(outerOnly));
    invalid([[[outerOnly, "ignore"], [M(outerOnly), "ignore"]], "dispute"]);
  });

  test("program-bytes binder scope: disjoint header binders pass; nested ones fail, also inside matching", () => {
    const sh = (inner: unknown) => caseOf(sel(SH), lit(FALSE), "h", inner);
    const p = plan([[[sh(lit(TRUE)), "ignore"], [caseOf(sel(TH), lit(FALSE), "h", lit(TRUE)), "ignore"]], "dispute"]);
    assert.deepEqual(rulePair(p).endpoints, [SH, TH]);
    invalid(one(sh(caseOf(sel(TH), lit(FALSE), "h", lit(TRUE)))));
    invalid(one(sh(M(caseOf(pairSel(TH), lit(FALSE), "h", lit(TRUE))))));
    assert.deepEqual(rulePair(plan(one(sh(M(caseOf(pairSel(TH), lit(FALSE), "g", lit(TRUE))))))).endpoints, [SH, TH]);
  });

  test("a time inside a present header is compared exactly", () => {
    const at = 1_700_000_000_000_000n;
    const authored = caseOf(sel(SH), lit(FALSE), "s", eq(field(local("s"), "authored"), lit(make(option(time), some(TimeT(at))))));
    const r = bind(plan(one(authored)));
    assert.deepEqual(inspectJudgment(judgeRule(r, pairOf(A, F, { sh: K, authored: at }), GROUP_A)).tests, [true]);
    assert.deepEqual(inspectJudgment(judgeRule(r, pairOf(A, F, { sh: K, authored: at + 1n }), GROUP_A)).tests, [false]);
    assert.deepEqual(inspectJudgment(judgeRule(r, pairOf(A, F, { sh: K }), GROUP_A)).tests, [false]);
  });

  test("a symbolic self-pair: headers are checked against their own endpoint and never against each other", () => {
    const r = bind(plan(SRR));
    const group = [ptr(X, 0, "negates", X)];
    const same = judgeRule(r, pairOf(X, X, { sh: K, ss: [K], th: K }), group);
    assert.deepEqual(inspectJudgment(same), { disposition: "suppress", winner: 1, tests: [false, true], entries: 1 });
    // Unequal headers at one Ref are the caller's consistency duty; the helper judges as given.
    const unequal = judgeRule(r, pairOf(X, X, { sh: K, ss: [K], th: J }), group);
    assert.deepEqual(inspectJudgment(unequal), { disposition: "dispute", winner: null, tests: [false, false], entries: 1 });
  });

  test("wrong Header schema, List(Key), Set(Ref), wrong Header refs and a wrong group target are TypeErrors", () => {
    const all = bind(plan([[[self(sel(SH)), "ignore"], [self(sel(SS)), "ignore"], [self(sel(TH)), "ignore"], [self(sel(TS)), "ignore"]], "dispute"]));
    const good = pairInput(A, F, W_ENDS) as [string, unknown][];
    const swap = (name: string, type: Ty, input: unknown) => {
      const fields = (pairTy(15) as unknown as { fields: [string, Ty][] }).fields.map(([f, t]): [string, Ty] => [f, f === name ? type : t]);
      return make(record(...fields), good.map(([f, v]) => [f, f === name ? input : v]));
    };
    judgeRule(all, W, GROUP_A);
    const shortHeader = record(["author", key], ["ref", ref]);
    isType(() => judgeRule(all, swap(SH, option(shortHeader), some([["author", KeyT(K)], ["ref", RefT(A)]])), GROUP_A), "a wrong Header schema");
    isType(() => judgeRule(all, swap(SS, list(key), [KeyT(J), KeyT(K)]), GROUP_A), "List(Key)");
    isType(() => judgeRule(all, swap(TS, set(ref), [RefT(A)]), GROUP_A), "Set(Ref)");
    const m = new RuleWork();
    isType(() => judgeRule(all, pairOf(A, F, { ...W_ENDS, shRef: F }), GROUP_A, m), "a source header at the target");
    isType(() => judgeRule(all, pairOf(A, F, { ...W_ENDS, thRef: A }), GROUP_A, m), "a target header at the source");
    assert.equal(m.entries, 0, "headers are checked before the group");
    isType(() => judgeRule(all, pairOf(A, A, { ...W_ENDS, thRef: A }), GROUP_A), "the group targets f, not a");
    isType(() => judgeRule(all, pairOf(F, F, { ...W_ENDS, shRef: F }), GROUP_A), "the group is from a, not f");
    // None headers and empty signer sets are ordinary supplied values.
    judgeRule(all, pairOf(A, F, { sh: null, ss: [], th: null, ts: [] }), GROUP_A);
  });
});

// ---------------------------------------------------------------------------------------------
// Robustness

describe("handles, single reads and the 3.31 route", () => {
  test("ordinary none reads its declared type once outside rule resolution", () => {
    const expression = ["none"];
    let reads = 0;
    Object.defineProperty(expression, 1, { get() {
      reads += 1;
      return reads === 1 ? bool : null;
    } });
    assert.ok(checkExpression(expression, undefined, []).ok);
    assert.equal(reads, 1);
  });

  test("forged plans and pairs are TypeErrors; inspection copies are fresh", () => {
    isType(() => rulePair({} as CheckedRule));
    isType(() => rulePair(Object.create(CheckedRule.prototype) as CheckedRule));
    const p = plan(SRR);
    isType(() => judgeRule(bind(p), Object.create(Value.prototype) as Value, GROUP_A));
    const shown = rulePair(p);
    shown.endpoints.push(TS);
    ((shown.type as unknown as { fields: unknown[] }).fields).pop();
    assert.deepEqual(rulePair(p), { type: pairTy(7), endpoints: [SH, SS, TH] });
  });

  test("each syntax index and nested type is read once per appearance; later mutation changes nothing", () => {
    const reads = new Map<string, number>();
    const watch = <T extends object>(name: string, o: T): T => new Proxy(o, {
      get(t, k, r) {
        const key = `${name}.${String(k)}`;
        reads.set(key, (reads.get(key) ?? 0) + 1);
        return Reflect.get(t, k, r);
      },
    });
    const selection = watch("sel", field(watch("pair", field(row, "pair")), TS));
    const boolType = watch("type", { kind: "option", of: watch("of", { kind: "bool" }) });
    const e = watch("e", or(M(eq(selection, selection)), eq(noneOf(boolType), noneOf(boolType))));
    const rule = watch("rule", [watch("tests", [watch("test", [e, "ignore"])]), "dispute"]);
    const m = new RuleWork();
    const p = plan(rule, [], m);
    for (const k of ["rule.0", "rule.1", "rule.length", "tests.0", "tests.length", "test.0", "test.1", "test.length", "e.0", "e.1", "e.2", "e.length"]) {
      assert.equal(reads.get(k), 1, k);
    }
    for (const k of ["sel.0", "sel.1", "sel.2", "pair.1", "pair.2", "type.kind", "type.of", "of.kind"]) assert.equal(reads.get(k), 2, `${k} per appearance`);
    // Option(Bool) twice: four declaration nodes, charged once by the resolution pass.
    assert.equal(m.expressions.declarationNodes, 4);
    assert.deepEqual(rulePair(p).endpoints, [TS]);
    (selection as unknown[])[2] = SH;
    (boolType as { of: unknown }).of = { kind: "text" };
    assert.deepEqual(rulePair(p).endpoints, [TS]);
    assert.deepEqual(inspectJudgment(judgeRule(bind(p), pairOf(A, F, { ts: [] }), GROUP_A)).tests, [true]);
  });

  test("typing uses what resolution read, not a later state of the caller's arrays", () => {
    // Reading the disposition rewrites the already read E. Typing must not see the rewrite.
    const e = self(sel(SS));
    const test0: unknown[] = [e];
    Object.defineProperty(test0, 1, {
      enumerable: true,
      get() {
        e[1] = lit(TRUE);
        e[2] = lit(n(1));
        return "ignore";
      },
    });
    const p = plan([[test0], "dispute"]);
    assert.deepEqual(rulePair(p).endpoints, [SS]);
    // A nested type rewritten after its read is kept as read.
    const type: { kind: string; of: unknown } = { kind: "option", of: { kind: "bool" } };
    const test1: unknown[] = [eq(noneOf(type), noneOf({ kind: "option", of: { kind: "bool" } }))];
    Object.defineProperty(test1, 1, { enumerable: true, get() { type.of = { kind: "text" }; return "ignore"; } });
    plan([[test1], "dispute"]);
  });

  test("a cycle through a field selection is invalid; host errors propagate; nested checks on one meter stay separate", () => {
    const loop: S = ["field", null, SS];
    loop[1] = loop;
    invalid(one(eq(loop, loop)));
    const boom = new Error("host");
    const hostile: unknown[] = [self(sel(SS))];
    Object.defineProperty(hostile, 1, { enumerable: true, get() { throw boom; } });
    assert.throws(() => checkRule([[hostile], "dispute"], []), (x) => x === boom);
    const m = new RuleWork();
    let inner: CheckedRule | undefined;
    const outerTest: unknown[] = [self(sel(TS))];
    Object.defineProperty(outerTest, 1, { enumerable: true, get() { inner = plan(one(self(sel(SH))), [], m); return "ignore"; } });
    const outer = plan([[outerTest], "dispute"], [], m);
    assert.deepEqual(rulePair(outer).endpoints, [TS]);
    assert.deepEqual(rulePair(inner!).endpoints, [SH]);
    assert.equal(m.resolved, 10);
    assert.equal(m.expressions.checked, 10);
  });

  // The 3.31 entry points have no H or P route yet.
  const SEEDS_T = set(record(["ref", ref]));
  const ROLES_T = set(record(["role", text]));
  const boom = new Error("slot read");
  const armed = () => new Proxy([], { get: () => { throw boom; }, has: () => { throw boom; }, getOwnPropertyDescriptor: () => { throw boom; } });
  test("an endpoint rule stops with Unimplemented before 3.31 reads the slot, even on empty operands; direct calls too", () => {
    const empty = [make(SEEDS_T, []), make(ROLES_T, [])] as const;
    const full = [make(SEEDS_T, [[["ref", RefT(F)]]]), make(ROLES_T, [[["role", TextT("uses")]]])] as const;
    for (let mask = 1; mask < 16; mask += 1) {
      const r = bind(plan([namesOf(mask).map((name) => [self(sel(name)), "ignore"]), "dispute"]));
      for (const [d, roles] of [empty, full]) {
        assert.throws(() => correctByRule(d, roles, r, null, armed() as never), Unimplemented, String(mask));
        assert.throws(() => runFollow(d, roles, r, null, armed(), new DemandsWork()), Unimplemented);
      }
      assert.throws(() => startRule(r), Unimplemented);
      assert.throws(() => startRule(r, armed()), Unimplemented, "before the limits are read");
    }
    // An endpoint selection only inside matching is still an endpoint rule.
    assert.throws(() => startRule(bind(plan(one(M(self(pairSel(SS))))))), Unimplemented);
    // Endpoint-free rules keep the group-only route.
    const free = startRule(bind(plan(one(M(Q)))));
    assert.equal(inspectJudgment(free.judge(GROUP_A, new RuleWork())).disposition, "ignore");
    assert.equal(startRule(bind(plan([[], "suppress"]))).fallback, "suppress");
  });
});

// ---------------------------------------------------------------------------------------------
// Work and bounds

describe("work and bounds", () => {
  test("13,107 direct sourceSigners comparisons and one true literal fill 65,536 occurrences; one more stops", () => {
    // Each comparison: eq 1 + field 1 + row 1, twice = 5. 13,107 × 5 + 1 = 65,536.
    const tests: unknown[] = Array.from({ length: 13_107 }, () => [self(sel(SS)), "ignore"]);
    tests.push([lit(TRUE), "ignore"]);
    const m = new RuleWork();
    const p = plan([tests, "dispute"], [], m);
    assert.equal(m.expressions.checked, 65_536);
    assert.equal(m.resolved, 65_536);
    assert.deepEqual(rulePair(p).endpoints, [SS]);
    tests[13_107] = [not(lit(TRUE)), "ignore"];
    const stopped = new RuleWork();
    assert.throws(() => checkRule([tests, "dispute"], [], stopped), ExecutionLimit);
    assert.equal(stopped.expressions.checked, 0, "the resolution pass stops before typing");
  });

  test("65,536 fields behind one record node stop before field zero is read", () => {
    const fields: unknown[] = [];
    fields.length = 65_536;
    Object.defineProperty(fields, 0, { enumerable: true, get() { throw new Error("field zero was read"); } });
    assert.throws(() => checkRule(one(field(["record", fields], "a")), []), ExecutionLimit);
  });

  test("128 levels through matching and an endpoint selection fit; 129 stop", () => {
    // M at 1, predicate at 2; k nots; eq at 2 + k, field at 3 + k, field at 4 + k, row at 5 + k.
    const nest = (k: number, inner: unknown): unknown => (k === 0 ? inner : not(nest(k - 1, inner)));
    const deep = (k: number) => one(M(nest(k, self(pairSel(SS)))));
    assert.deepEqual(rulePair(plan(deep(123))).endpoints, [SS]);
    assert.throws(() => checkRule(deep(124), []), ExecutionLimit);
  });

  test("16,384 tests of two None(Option(Bool)) fill 65,536 declaration nodes; one unused Bool parameter stops", () => {
    // Option(Bool) has two type nodes: 16,384 × 2 × 2 = 65,536.
    const tests = Array.from({ length: 16_384 }, () => [eq(noneOf(option(bool)), noneOf(option(bool))), "ignore"]);
    const m = new RuleWork();
    plan([tests, "dispute"], [], m);
    assert.equal(m.expressions.declarationNodes, 65_536);
    assert.throws(() => checkRule([tests, "dispute"], [["spare", "value", bool]]), ExecutionLimit);
  });

  test("W: two whole-row and four field comparisons fit 75 components and stop at 74, validation excluded", () => {
    // W against itself: record 1 + source 1 + SH 9 + SS 3 + target 1 + TH 9 + TS 2 = 26. A present
    // header: Option 1 + record 1 + seven fields. {J,K}: Set 1 + 2; {J}: Set 1 + 1. 52 + 9 + 3 + 9 + 2 = 75.
    const r = bind(plan([[[self(row), "ignore"], [self(row), "ignore"], ...WEIGHTED.map((name) => [self(sel(name)), "ignore"])], "dispute"]));
    const m = new RuleWork();
    judgeRule(r, W, GROUP_A, m, { ...RULE_LIMITS, components: 75 });
    assert.equal(m.headers, 2);
    assert.equal(m.entries, 3);
    assert.throws(() => judgeRule(r, W, GROUP_A, new RuleWork(), { ...RULE_LIMITS, components: 74 }), ExecutionLimit);
  });
});

// ---------------------------------------------------------------------------------------------
// Probe targets: small, named tests for the mutation probes of the brief (item 6).

describe("faults", () => {
  test("fault: fix the pair type from the first test alone", () => {
    assert.deepEqual(rulePair(plan([[[lit(TRUE), "ignore"], [self(sel(TS)), "ignore"]], "dispute"])).endpoints, [TS]);
  });
  test("fault: stop at a true literal", () => {
    assert.deepEqual(rulePair(plan([[[lit(TRUE), "ignore"], [self(sel(SS)), "ignore"]], "dispute"])).endpoints, [SS]);
  });
  test("fault: skip a matching predicate", () => {
    assert.deepEqual(rulePair(plan(one(M(self(pairSel(TS)))))).endpoints, [TS]);
  });
  test("fault: add all four fields for one selection", () => {
    assert.deepEqual(rulePair(plan(one(self(sel(TH))))), { type: pairTy(4), endpoints: [TH] });
  });
  test("fault: infer an endpoint from an indirect selection", () => {
    invalid(one(eq(field(ifThen(lit(TRUE), row, row), SS), lit(NO_KEYS))));
  });
  test("fault: infer an endpoint from a constructed record", () => {
    assert.deepEqual(rulePair(plan(one(self(field(["record", [[SS, lit(NO_KEYS)]]], SS))))).endpoints, []);
  });
  test("fault: infer an endpoint from a parameter", () => {
    assert.deepEqual(rulePair(plan(one(self(field(param("x"), SS))), [["x", "value", record([SS, keys])]])).endpoints, []);
  });
  test("fault: give the predicate a narrower pair", () => {
    const p = plan([[[self(sel(SS)), "ignore"], [M(eq(PAIR, PAIR)), "ignore"]], "dispute"], []);
    const j = judgeRule(bind(p), pairOf(A, F, { ss: [K] }), GROUP_A);
    assert.deepEqual(judgmentSite(j, 1, 0).witnesses, [0, 1, 2]);
    plan([[[self(sel(SS)), "ignore"], [M(eq(PAIR, param("e"))), "ignore"]], "dispute"], [["e", "value", pairTy(2)]]);
  });
  test("fault: use the old target offset in group validation", () => {
    // With sourceHeader present the target is at position 2. A group aimed elsewhere is refused.
    const r = bind(plan(one(self(sel(SH)))));
    judgeRule(r, pairOf(A, F, { sh: K }), GROUP_A);
    isType(() => judgeRule(r, pairOf(A, F, { sh: K }), [ptr(A, 0, "uses", X)]));
  });
  test("fault: skip the source header Ref check", () => {
    isType(() => judgeRule(bind(plan(one(self(sel(SH))))), pairOf(A, F, { sh: K, shRef: F }), GROUP_A));
  });
  test("fault: skip the target header Ref check", () => {
    isType(() => judgeRule(bind(plan(one(self(sel(TH))))), pairOf(A, F, { th: K, thRef: A }), GROUP_A));
  });
  test("fault: accept an extra field", () => {
    isType(() => judgeRule(bind(plan(one(self(sel(SS))))), pairOf(A, F, { ss: [K], ts: [K] }), GROUP_A));
  });
  test("fault: substitute target signers for source signers", () => {
    const r = bind(plan([[[member(lit(keyValue(K)), sel(SS)), "ignore"], [self(sel(TS)), "ignore"]], "dispute"]));
    assert.deepEqual(inspectJudgment(judgeRule(r, pairOf(A, F, { ss: [K], ts: [] }), GROUP_A)).tests, [true, true]);
    assert.deepEqual(inspectJudgment(judgeRule(r, pairOf(A, F, { ss: [], ts: [K] }), GROUP_A)).tests, [false, true]);
  });
  test("fault: discard a witness after a winner", () => {
    const j = judgeRule(bind(plan([[[self(sel(SS)), "ignore"], [M(Q), "ignore"]], "dispute"])), pairOf(A, F, { ss: [] }), GROUP_A);
    assert.equal(inspectJudgment(j).winner, 0);
    assert.deepEqual(judgmentSite(j, 1, 0).witnesses, [2]);
  });
  test("fault: reuse a judgment across bindings", () => {
    const p = plan(RULE_W, [EXPECTED_W]);
    assert.equal(inspectJudgment(judgeRule(bind(p, [["expected", W]]), W, GROUP_A)).winner, 0);
    assert.equal(inspectJudgment(judgeRule(bind(p, [["expected", W0]]), W, GROUP_A)).winner, 2);
  });
  test("fault: read syntax again during typing", () => {
    const e = self(sel(SS));
    const t: unknown[] = [e];
    Object.defineProperty(t, 1, { enumerable: true, get() { e[1] = lit(TRUE); e[2] = lit(n(1)); return "ignore"; } });
    assert.deepEqual(rulePair(plan([[t], "dispute"])).endpoints, [SS]);
  });
  test("fault: reset the occurrence allowance per test", () => {
    // Each test costs five occurrences. Keep the same boundary in a reduced-limit probe.
    const length = Math.floor(MAX_EXPRESSION_OCCURRENCES / 5) + 1;
    const tests = Array.from({ length }, () => [self(sel(SS)), "ignore"]);
    const work = new RuleWork();
    assert.throws(() => checkRule([tests, "dispute"], [], work), ExecutionLimit);
    assert.equal(work.expressions.checked, 0, "resolution must stop before typing");
  });
  test("fault: reset comparison work per test", () => {
    // Each whole row {source, target, TS {J}}: record 1 + 1 + 1 + Set 1 + 1 = 5; TS alone 2. 5 + 5 + 2 = 12.
    const r = bind(plan([[[self(row), "ignore"], [self(row), "ignore"], [self(sel(TS)), "ignore"]], "dispute"]));
    const pair = pairOf(A, F, { ts: [J] });
    judgeRule(r, pair, GROUP_A, new RuleWork(), { ...RULE_LIMITS, components: 12 });
    assert.throws(() => judgeRule(r, pair, GROUP_A, new RuleWork(), { ...RULE_LIMITS, components: 11 }), ExecutionLimit);
  });
  test("fault: let a rule needing endpoints enter 3.31", () => {
    assert.throws(() => startRule(bind(plan(one(self(sel(SS)))))), Unimplemented);
  });
  test("fault: postpone a deferred correction form until ordinary typing", () => {
    // The predicate in each complete 11 §4 form selects sourceSigners. Without that
    // selection the indirect use fails, so typing first would wrongly give invalid-program.
    const indirect = eq(field(ifThen(lit(TRUE), row, row), SS), lit(NO_KEYS));
    const params: ParameterDeclaration[] = [["G", "relation", set(record(["keep", bool]))]];
    for (const tag of ["exists", "correlate"]) {
      const deferred = [tag, ["G"], lit(TRUE), sel("keep"), self(pairSel(SS))];
      for (const order of [[indirect, deferred], [deferred, indirect]]) {
        // docs/alg2/3-37-earlier-rows.md implements exists and docs/alg2/3-38-correlate.md correlate:
        // the predicate's selection now types the indirect use in either order.
        assert.deepEqual(rulePair(plan([order.map(e => [e, "ignore"]), "dispute"], params)).endpoints, [SS]);
      }
    }
  });
});
