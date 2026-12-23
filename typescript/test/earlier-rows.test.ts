import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { freshBudget } from "../src/internal/budget.ts";
import type { Limits } from "../src/limits.ts";
import { ExecutionLimit, Unimplemented } from "../src/limits.ts";
import { inspectRule, inspectValue, ruleExists, rulePair, ruleSite, type CheckedRule, type Value, type ValueType } from "../src/value.ts";
import { bindRule, checkRule, type BoundRule } from "../src/internal/value/rule.ts";
import { checkExpression } from "../src/internal/value/expression.ts";
import { checkOperation } from "../src/internal/value/operation.ts";
import { inspectJudgment, judgeRule, judgmentExists, judgmentExistsRow, judgmentSite, type RuleJudgment } from "../src/internal/value/judgment.ts";
import { type ParameterDeclaration } from "../src/internal/value/plan.ts";
import { startSourceRule } from "../src/internal/value/rule-session.ts";
import { ruleNeeds } from "../src/internal/value/rule.ts";
import { ar, bs, clean, hex, J, K, qHex, rec, sha, tx, unhex } from "./hand.ts";
import { OUT_DISPUTE } from "./helpers/endpoints.ts";
import {
  and, caseOf, eq, lit, local, matchingOf, member, not, or, param, pointerOf, row as rowS, self,
} from "./helpers/expressions.ts";
import { SH, SS, TH } from "./helpers/rules.ts";
import {
  causesHex, decisionsHex, HEAD, publishedIn, roleKey, RT, setT, survivorsHex,
} from "./helpers/standing.ts";
import { key, recordT, refT, T_SET } from "./helpers/types.ts";
import { bytesOf, FALSE, keyValue, make, TRUE } from "./helpers/values.ts";
import { a, b, c, d, f, LETTERS, nameOf, REF, type Holdings } from "./rows-fixture.ts";

/** §16: L has a,c and K on a and c; R has a,b,d, J and K on a, K on b and d; E has f,b,d. */
const L0: Holdings = { source: "4c", rev: "01", boundary: "01", holds: ["a", "c"], signs: { a: ["K"], c: ["K"] } };
const R0: Holdings = { source: "52", rev: "01", boundary: "01", holds: ["a", "b", "d"], signs: { a: ["J", "K"], b: ["K"], d: ["K"] } };

const qOf = (h: Holdings, index: string, keyT: string, key: string) => clean(qHex(h.source, h.rev, h.boundary, null, index, keyT, key, []));
const qIn = (h: Holdings, role: string, t: string) => qOf(h, "incoming", RT, roleKey(role, t));

const refTy: ValueType = { kind: "ref" };
const field = (e: unknown, s: string | number) => ["field", e, s];
const sel = (name: string) => field(rowS, name);
const gSel = (name: string) => field(field(rowS, "g"), name);
const pairSel = (name: string) => field(field(rowS, "pair"), name);
const EX = (E: unknown, F: unknown, predicate: unknown, A: unknown = ["grants"]) => ["exists", A, E, F, predicate];

/** G of §19: ref Ref, sourceSigners Set(Key), target Ref. */
const G_ROW: ValueType = recordT(["ref", refTy], ["sourceSigners", T_SET(key)], ["target", refTy]);
const G_TY: ValueType = T_SET(G_ROW);
const keysIn = (ks: string[]) => ks.map((k) => ({ kind: "key", key: unhex(k) }));
/** The seven grants in typed order: ref first (f < b < d < a < c), then signer sets, then target. */
const G_ROWS: [string, string[], string][] = [[f, [K], d], [b, [J], f], [a, [J], f], [a, [J, K], f], [a, [K], f], [c, [J], b], [c, [K], a]];
const grants = (rows: [string, string[], string][]) => make(G_TY, rows.map(([r, ks, t]) => [["ref", refT(r)], [SS, keysIn(ks)], ["target", refT(t)]]));
const G = grants(G_ROWS);
const DECLS: ParameterDeclaration[] = [["K", "value", key], ["grants", "relation", G_TY]];

/** §19 test 0: suppress if some grant g with g.ref = pair.source has g.target = pair.target and K in g.sourceSigners. */
const TEST0 = EX(sel("source"), sel("ref"), and(eq(gSel("target"), pairSel("target")), member(param("K"), gSel(SS))));
/** §19 test 1: ignore if false and some grant g with g.target = pair.target has g.ref = pair.source. */
const EX1 = EX(sel("target"), sel("target"), eq(gSel("ref"), pairSel("source")));
const TEST1 = and(lit(FALSE), EX1);
const RULE19 = [[[TEST0, "suppress"], [TEST1, "ignore"]], "dispute"];

function plan(rule: unknown, params: readonly ParameterDeclaration[] = DECLS): CheckedRule {
  const r = checkRule(rule, params);
  assert.ok(r.ok, "expected the rule to check");
  return r.plan;
}
const invalid = (rule: unknown, params: readonly ParameterDeclaration[] = DECLS, message?: string) =>
  assert.deepEqual(checkRule(rule, params), { ok: false, reason: "invalid-program" }, message);
const deferred = (rule: unknown, params: readonly ParameterDeclaration[] = DECLS, message?: string) =>
  assert.throws(() => checkRule(rule, params), Unimplemented, message);
function bindTo(p: CheckedRule, bindings: [string, Value][]): BoundRule {
  const r = bindRule(p, bindings);
  assert.ok(r.ok, "the rule binds");
  return r.rule;
}
const PLAN19 = plan(RULE19);
const bind19 = (k = K, g = G, p = PLAN19) => bindTo(p, [["K", keyValue(k)], ["grants", g]]);
const RULE_G = bind19();

const PAIRS = [["a", "f"], ["b", "f"], ["c", "a"], ["c", "b"], ["d", "c"]] as const;
const G_ROW_T = rec(["ref", "06"], ["sourceSigners", setT("07")], ["target", "06"]);
const gRowHex = ([r, ks, t]: [string, string[], string]) => ar(bs(r), ar(...ks.map(bs)), bs(t));
const G_HEX = clean(HEAD + setT(G_ROW_T) + ar(...G_ROWS.map(gRowHex)));
const refHex = (h: string) => clean(HEAD + "06" + bs(h));
const TEN_KEYS = PAIRS.flatMap(([s, t]) => [REF[s]!, REF[t]!]).map(refHex).join("");
const PRED_ROW = clean(HEAD + rec(["g", G_ROW_T], ["pair", rec(["source", "06"], ["target", "06"])]) + ar(gRowHex(G_ROWS[3]!), ar(bs(a), bs(f))));
/** Test 0 wins at a → f and c → a; the fallback disputes elsewhere. d stands, c stands, a falls, b and f stand. */
const OUT19 = {
  survivors: survivorsHex([f]),
  causes: causesHex([[d, [], []], [a, [c], []], [f, [], [b]], [c, [], [d]], [b, [], [c]]]),
  decisions: decisionsHex([[b, f, "dispute", true], [d, c, "dispute", true], [c, b, "dispute", true], [a, f, "suppress", false], [c, a, "suppress", true]]),
};

const PUBLISHED: Record<string, [number, string]> = {
  "G": [830, "29a11b31c1457e3ecdcc09f54567955cc1f54505db0292c2d099bd65090b337a"],
  "Ten requested keys": [640, "19814dd8ea3f05d5952a5158054aacea18726c167b92b3de4738ce4c673112f9"],
  "Predicate row": [306, "4dda5a60958da3d8753ff61a81eb2f56628023783400e93ff6fe8ba099d70e53"],
  "Survivors": [76, "7db8d023bc5a5265aca3c875f54e2fd42e105363c0e55aa0fc17533c2990cb1a"],
  "Causes": [394, "b337eadc9769f94f557929ee7500de2320ad8792f4e56f2d645cf0e257062583"],
  "Decisions": [471, "d6891ad7d0ed66af74a90741cf767e01761a1a8ef31385f1f5ac69bb6724a131"],
  // §11 two roles under dispute, and §8's questions.
  "dispute causes": [428, "0a780e860d775a5d9150d34d7943d1c451c92bd5aac114059375f401becfcba1"],
  "dispute decisions": [469, "7e8877a43a92c4cf34f7c5bee3464b1ba997c7656841cfb6c95453eee376859b"],
  "Questions": [2_220, "ea2141d44dfd02de0d5ca93c5a1727f1022132e8f5d39f016e114fb54b14cde2"],
};
const published = publishedIn(PUBLISHED);
const INCOMING20 = LETTERS.flatMap((v) => ["quotes", "uses"].flatMap((role) => [L0, R0].map((h) => qIn(h, role, REF[v]!))));

describe("§19 bytes by hand, before any witness call", () => {
  test("G, the ten requested keys, the predicate row, the three outputs, §11's dispute outputs and §8's questions", () => {
    assert.ok(f < b && b < d && d < a && a < c, "f, b, d, a, c in Ref order");
    published("G", G_HEX);
    published("Ten requested keys", TEN_KEYS);
    published("Predicate row", PRED_ROW);
    published("Survivors", OUT19.survivors);
    published("Causes", OUT19.causes);
    published("Decisions", OUT19.decisions);
    published("Survivors", OUT_DISPUTE.survivors);
    published("dispute causes", OUT_DISPUTE.causes);
    published("dispute decisions", OUT_DISPUTE.decisions);
    published("Questions", INCOMING20.join(""));
    // The witness's own typed G is the published Set.
    assert.equal(bytesOf(G), G_HEX);
  });
});

describe("checking the exists form", () => {
  test("§19's rule: 32 occurrences, two exists sites, neither requirement, the pair alone, the key types and declarations", () => {
    const p = plan(RULE19, DECLS);
    // Test 0: exists 1 + E 2 + F 2 + predicate (and, eq, 3 + 3, member, param, 3) 13 = 18. Test 1: and, literal,
    // exists, E 2, F 2, predicate (eq, 3 + 3) 7 = 14. The relation operand is no occurrence.
    assert.deepEqual(inspectRule(p), { tests: 2, dispositions: ["suppress", "ignore"], fallback: "dispute", sites: [1, 1], matching: false, parameters: ["K", "grants"] });
    assert.deepEqual(ruleNeeds(p), { matching: false, pointers: false }, "an exists site by itself requires neither");
    assert.deepEqual(rulePair(p).endpoints, []);
    assert.deepEqual([ruleSite(p, 0, 0), ruleSite(p, 1, 0)], ["exists", "exists"]);
    for (const t of [0, 1]) assert.deepEqual(ruleExists(p, t, 0), { relation: "grants", position: 1, key: refTy });
    assert.throws(() => ruleExists(p, 2, 0), RangeError);
    assert.throws(() => ruleExists(p, 0, 1), RangeError);
    assert.throws(() => ruleExists({} as CheckedRule, 0, 0), TypeError);
    // A matching or pointer site gives null.
    const mixed = plan([[[or(matchingOf(lit(TRUE)), or(pointerOf(lit(TRUE)), TEST0)), "ignore"]], "dispute"]);
    assert.deepEqual([0, 1, 2].map((s) => ruleSite(mixed, 0, s)), ["matching", "pointer", "exists"]);
    assert.deepEqual([ruleExists(mixed, 0, 0), ruleExists(mixed, 0, 1)], [null, null]);
    assert.deepEqual(ruleNeeds(mixed), { matching: true, pointers: true });
  });
});

const refOf = (v: Value) => nameOf(hex((inspectValue(v).value as { address: Uint8Array }).address));
/** Both exists sites of a judgment: group, hits, and the requested key by letter. */
function sitesOf(j: RuleJudgment) {
  const e0 = judgmentExists(j, 0, 0)!;
  const e1 = judgmentExists(j, 1, 0)!;
  return { g0: e0.group, h0: e0.hits, g1: e1.group, h1: e1.hits, k0: refOf(e0.key), k1: refOf(e1.key) };
}

/** Test 0 with pair.sourceSigners in place of g.sourceSigners: every pair now needs proof(n) in P. */
const TEST0_PAIR = EX(sel("source"), sel("ref"), and(eq(gSel("target"), pairSel("target")), member(param("K"), pairSel(SS))));

const KEYS_T = T_SET(key);
const NO_KEYS = make(KEYS_T, []);
const num = (n: bigint, dd = 1n) => make({ kind: "number" }, { kind: "number", numerator: n, denominator: dd });
const txt = (v: string) => make({ kind: "text" }, { kind: "text", value: v });

describe("endpoint selection through exists", () => {
  const SK: ParameterDeclaration[] = [["S2", "relation", T_SET(recordT(["signers", KEYS_T]))]];
  test("E selects on the pair, the predicate only on row.pair, F never; behind a short circuit too", () => {
    assert.deepEqual(rulePair(plan([[[EX(sel(SS), sel("signers"), lit(TRUE), ["S2"]), "ignore"]], "dispute"], SK)).endpoints, [SS]);
    assert.deepEqual(rulePair(plan([[[TEST0_PAIR, "ignore"]], "dispute"])).endpoints, [SS]);
    assert.deepEqual(rulePair(plan([[[EX(sel("source"), sel("ref"), self(pairSel(TH))), "ignore"]], "dispute"])).endpoints, [TH]);
    // Only behind false, and only behind true: still required.
    assert.deepEqual(rulePair(plan([[[and(lit(FALSE), EX(sel(SS), sel("signers"), lit(TRUE), ["S2"])), "ignore"]], "dispute"], SK)).endpoints, [SS]);
    assert.deepEqual(rulePair(plan([[[or(lit(TRUE), EX(sel("source"), sel("ref"), self(pairSel(SH)))), "ignore"]], "dispute"])).endpoints, [SH]);
    // In the predicate the row is {g, pair}: field(row, sourceSigners) is no field and no selection.
    invalid([[[EX(sel("source"), sel("ref"), self(sel(SS))), "ignore"]], "dispute"]);
    // In E the row is the pair: field(row.pair, ...) is no field.
    invalid([[[EX(pairSel(SS), sel("signers"), lit(TRUE), ["S2"]), "ignore"]], "dispute"], SK);
  });

  test("F on row.sourceSigners and on row.pair.sourceSigners in a G with its own pair field adds no endpoint", () => {
    const GP: ParameterDeclaration[] = [["GP", "relation", T_SET(recordT(["pair", recordT([SS, KEYS_T])], [SS, KEYS_T]))], ["ks", "value", KEYS_T]];
    for (const F of [sel(SS), field(sel("pair"), SS)]) {
      const p = plan([[[EX(param("ks"), F, self(gSel(SS)), ["GP"]), "ignore"]], "dispute"], GP);
      assert.deepEqual(rulePair(p).endpoints, []);
    }
    // The predicate's g.pair is the grant's own field, not the pair.
    assert.deepEqual(rulePair(plan([[[EX(param("ks"), sel(SS), self(field(gSel("pair"), SS)), ["GP"]), "ignore"]], "dispute"], GP)).endpoints, []);
  });

  test("a later selection fixes an earlier whole-pair equality in either test order; without it the key types differ", () => {
    const GP: ParameterDeclaration[] = [["GW", "relation", T_SET(recordT(["p", recordT(["source", refTy], [SS, KEYS_T], ["target", refTy])]))]];
    const whole = EX(rowS, sel("p"), lit(TRUE), ["GW"]);
    const later = self(sel(SS));
    assert.deepEqual(rulePair(plan([[[whole, "ignore"], [later, "ignore"]], "dispute"], GP)).endpoints, [SS]);
    assert.deepEqual(rulePair(plan([[[later, "ignore"], [whole, "ignore"]], "dispute"], GP)).endpoints, [SS]);
    invalid([[[whole, "ignore"]], "dispute"], GP);
  });
});

const POINTER_TY_19: ValueType = recordT(["context", { kind: "option", of: { kind: "text" } }], ["position", { kind: "number" }], ["ref", refTy],
  ["role", { kind: "text" }], ["target", { kind: "target" }]);
const PAIR_TY_19: ValueType = recordT(["source", refTy], ["target", refTy]);
const mkPtr = (src: string, pos: number, role: string, tgt: string, ctx: string | null = null) =>
  make(POINTER_TY_19, [
    ["context", ctx === null ? { kind: "none" } : { kind: "some", value: { kind: "text", value: ctx } }],
    ["position", { kind: "number", numerator: BigInt(pos), denominator: 1n }],
    ["ref", refT(src)],
    ["role", { kind: "text", value: role }],
    ["target", refT(tgt)],
  ]);
const AF = {
  pair: make(PAIR_TY_19, [["source", refT(a)], ["target", refT(f)]]),
  group: [mkPtr(a, 0, "uses", f), mkPtr(a, 1, "uses", f), mkPtr(a, 2, "quotes", f, "c")],
};
const BF = {
  pair: make(PAIR_TY_19, [["source", refT(b)], ["target", refT(f)]]),
  group: [mkPtr(b, 0, "quotes", f)],
};

describe("typed keys", () => {
  test("a composite key with an Option and a Set: full typed equality picks the one equal group", () => {
    const KT = recordT(["o", { kind: "option", of: { kind: "number" } }], ["s", T_SET({ kind: "text" })]);
    const CK = T_SET(recordT(["k", KT], ["tag", { kind: "text" }]));
    const rowIn = (o: bigint | null, s: string[], tag: string) => [
      ["k", [["o", o === null ? { kind: "none" } : { kind: "some", value: { kind: "number", numerator: o, denominator: 1n } }],
        ["s", s.map((v) => ({ kind: "text", value: v }))]]], ["tag", { kind: "text", value: tag }]];
    // Typed order: None before Some, {} before {x} before {x,y}, then tag.
    const rel = make(CK, [rowIn(null, [], "a"), rowIn(null, ["x"], "b"), rowIn(1n, ["x"], "c"), rowIn(1n, ["x"], "d"), rowIn(1n, ["x", "y"], "e")]);
    const E = ["record", [["o", ["some", lit(num(1n))]], ["s", lit(make(T_SET({ kind: "text" }), [{ kind: "text", value: "x" }]))]]];
    const p = plan([[[EX(E, sel("k"), eq(gSel("tag"), lit(txt("d"))), ["CK"]), "ignore"]], "dispute"], [["CK", "relation", CK]]);
    assert.deepEqual(ruleExists(p, 0, 0)!.key, KT);
    const j = judgeRule(bindTo(p, [["CK", rel]]), AF.pair, AF.group);
    assert.deepEqual([judgmentExists(j, 0, 0)!.group, judgmentExists(j, 0, 0)!.hits], [[2, 3], [3]]);
    assert.deepEqual(inspectValue(judgmentExists(j, 0, 0)!.key).value, [["o", { kind: "some", value: { kind: "number", numerator: 1n, denominator: 1n } }], ["s", [{ kind: "text", value: "x" }]]]);
  });

  test("exact rational keys: 1 − 1/2 finds both rows at 1/2 and neither neighbour", () => {
    const RK = T_SET(recordT(["k", { kind: "number" }], ["tag", { kind: "text" }]));
    const rowIn = (n: bigint, dd: bigint, tag: string) => [["k", { kind: "number", numerator: n, denominator: dd }], ["tag", { kind: "text", value: tag }]];
    const rel = make(RK, [rowIn(1n, 3n, "a"), rowIn(1n, 2n, "b"), rowIn(1n, 2n, "c"), rowIn(2n, 3n, "d")]);
    const p = plan([[[EX(["sub", lit(num(1n)), lit(num(1n, 2n))], sel("k"), lit(TRUE), ["RK"]), "ignore"]], "dispute"], [["RK", "relation", RK]]);
    const j = judgeRule(bindTo(p, [["RK", rel]]), AF.pair, AF.group);
    assert.deepEqual([judgmentExists(j, 0, 0)!.group, judgmentExists(j, 0, 0)!.hits], [[1, 2], [1, 2]]);
    // One subtraction of four one-octet widths: 1 + 1 + 1 + 3 + 3 × 2 = 12 units.
  });

  test("positional grants keep the original tuple positions across a gap in the group", () => {
    // Chapter 01 §1 gives tuples positional fields. The first Ref orders these rows f, b, d.
    const tuple: ValueType = { kind: "tuple", items: [refTy, refTy, refTy] };
    const ty = T_SET(tuple);
    const rows = [[d, a, f], [f, a, b], [b, b, f]].map(row => row.map(refT));
    const rel = make(ty, rows);
    const test = EX(sel("source"), field(rowS, 1), eq(field(sel("g"), 2), pairSel("target")), ["T"]);
    const p = plan([[[test, "suppress"]], "dispute"], [["T", "relation", ty]]);
    const j = judgeRule(bindTo(p, [["T", rel]]), AF.pair, AF.group);
    const site = judgmentExists(j, 0, 0)!;
    assert.deepEqual([site.group, site.hits], [[0, 2], [2]]);
    const hit = judgmentExistsRow(j, 0, 0, site.hits[0]!);
    assert.equal(bytesOf(hit.row), bytesOf(make(tuple, rows[0]!)));
    assert.equal(refOf(hit.key), "a");
    invalid([[[EX(sel("source"), sel("1"), lit(TRUE), ["T"]), "ignore"]], "dispute"], [["T", "relation", ty]]);
  });

  test("the empty record key: one group of every row, tested at every judgment", () => {
    const rule = bind19(K, G, plan([[[EX(["record", []], ["record", []], lit(TRUE)), "ignore"]], "dispute"]));
    for (const x of [AF, BF]) {
      const j = judgeRule(rule, x.pair, x.group);
      assert.deepEqual(judgmentExists(j, 0, 0)!.hits, [0, 1, 2, 3, 4, 5, 6]);
    }
  });

  test("two names bound to one Value stay two sites, two declarations and two indexes", () => {
    const decls: ParameterDeclaration[] = [["G1", "relation", G_TY], ["G2", "relation", G_TY], ["K", "value", key]];
    const site = (A: string) => EX(sel("source"), sel("ref"), member(param("K"), gSel(SS)), [A]);
    const p = plan([[[and(site("G1"), site("G2")), "ignore"]], "dispute"], decls);
    assert.deepEqual([ruleExists(p, 0, 0), ruleExists(p, 0, 1)], [{ relation: "G1", position: 0, key: refTy }, { relation: "G2", position: 1, key: refTy }]);
    const j = judgeRule(bindTo(p, [["G1", G], ["G2", G], ["K", keyValue(K)]]), AF.pair, AF.group);
    const [x, y] = [judgmentExists(j, 0, 0)!, judgmentExists(j, 0, 1)!];
    assert.deepEqual([x.relation, x.position, y.relation, y.position], ["G1", 0, "G2", 1]);
    assert.ok(x.rows === G && y.rows === G);
    assert.deepEqual([x.group, x.hits, y.group, y.hits], [[2, 3, 4], [3, 4], [2, 3, 4], [3, 4]]);
  });

  test("one syntax array twice gives separate sites with separate indexes and separate results", () => {
    const p = plan([[[or(TEST0, TEST0), "suppress"], [TEST0, "ignore"]], "dispute"]);
    assert.deepEqual(inspectRule(p).sites, [2, 1]);
    const j = judgeRule(bind19(K, G, p), AF.pair, AF.group);
    assert.deepEqual([judgmentSite(j, 0, 0), judgmentSite(j, 0, 1), judgmentSite(j, 1, 0)].map((s) => s.witnesses), [[3, 4], [3, 4], [3, 4]]);
  });

  test("a key depending on a rebound value parameter: the same plan, fresh results for each binding", () => {
    const decls: ParameterDeclaration[] = [["grants", "relation", G_TY], ["x", "value", refTy]];
    // E reads the parameter; F compares each grant's ref with it.
    const pe = plan([[[EX(param("x"), sel("ref"), lit(TRUE)), "ignore"]], "dispute"], decls);
    const pf = plan([[[EX(lit(TRUE), eq(sel("ref"), param("x")), lit(TRUE)), "ignore"]], "dispute"], decls);
    for (const p of [pe, pf]) {
      const groups: number[][] = [a, c, d].map((x): number[] => judgmentExists(judgeRule(bindTo(p, [["grants", G], ["x", make(refTy, refT(x))]]), AF.pair, AF.group), 0, 0)!.group);
      assert.deepEqual(groups, [[2, 3, 4], [5, 6], []]);
    }
    // The same through one session per binding.
    for (const x of [a, c]) {
      const s = startSourceRule(bindTo(pf, [["grants", G], ["x", make(refTy, refT(x))]]));
      assert.deepEqual(judgmentExists(s.judge(BF.pair, BF.group, null), 0, 0)!.group, x === a ? [2, 3, 4] : [5, 6]);
    }
  });
});

describe("checking operands, arguments and binders", () => {
  test("missing, wrong-kind and wrong-type operands, malformed arrays, unequal keys and non-Bool predicates are invalid", () => {
    const pred = lit(TRUE);
    const decls: ParameterDeclaration[] = [...DECLS, ["V", "value", G_TY]];
    for (const A of [["nope"], ["K"], ["V"], [], [5], "grants", ["grants", "rows", "x"], ["", "rows"], ["grants", ""], [["grants"]]]) {
      invalid([[[EX(sel("source"), sel("ref"), pred, A), "ignore"]], "dispute"], decls, JSON.stringify(A));
    }
    // Two valid nonempty names stay deferred, before any later fault.
    deferred([[[EX(sel("source"), sel("ref"), lit(num(1n)), ["grants", "rows"]), "ignore"]], "dispute"]);
    invalid([[[["exists", ["grants"], sel("source"), sel("ref")], "ignore"]], "dispute"]);
    invalid([[[["exists", ["grants"], sel("source"), sel("ref"), pred, pred], "ignore"]], "dispute"]);
    const hole = ["exists", ["grants"], sel("source"), sel("ref"), pred];
    delete hole[3];
    invalid([[[hole, "ignore"]], "dispute"], DECLS, "a hole");
    invalid([[[EX(sel("source"), sel(SS), pred), "ignore"]], "dispute"], DECLS, "Ref against Set(Key)");
    invalid([[[EX(sel("source"), sel("ref"), gSel("ref")), "ignore"]], "dispute"], DECLS, "a Ref predicate");
    invalid([[[EX(sel("nope"), sel("ref"), pred), "ignore"]], "dispute"]);
    invalid([[[EX(sel("source"), field(rowS, "g"), pred), "ignore"]], "dispute"], DECLS, "F sees the grant itself");
    // A relation is never an expression, and exists is no expression outside a rule.
    invalid([[[EX(param("grants"), sel("ref"), pred), "ignore"]], "dispute"]);
    assert.deepEqual(checkExpression(TEST0, recordT(["source", refTy], ["target", refTy]), DECLS), { ok: false, reason: "invalid-program" });
    assert.deepEqual(checkOperation(["where", ["grants"], TEST0], DECLS), { ok: false, reason: "invalid-program" });
    // An unused declaration and an empty relation still check and bind by their whole types.
    const extra: ParameterDeclaration[] = [...DECLS, ["unused", "relation", T_SET(recordT(["z", { kind: "bool" }]))]];
    const pu = plan(RULE19, extra);
    assert.deepEqual(bindRule(pu, [["K", keyValue(K)], ["grants", G]]), { ok: false, reason: "invalid-binding" });
    assert.ok(bindRule(pu, [["K", keyValue(K)], ["grants", G], ["unused", make(T_SET(recordT(["z", { kind: "bool" }])), [])]]).ok);
    assert.deepEqual(bindRule(PLAN19, [["K", keyValue(K)], ["grants", NO_KEYS]]), { ok: false, reason: "invalid-binding" });
  });

  test("no correction form inside E, F or the predicate; exists never inside matching or pointer; an earlier-instruction operand of correlate waits", () => {
    const forms = [matchingOf(lit(TRUE)), pointerOf(lit(TRUE)), TEST0, ["correlate", ["grants"], lit(TRUE), lit(TRUE), lit(TRUE)]];
    for (const form of forms) {
      invalid([[[EX(form, lit(TRUE), lit(TRUE)), "ignore"]], "dispute"]);
      invalid([[[EX(lit(TRUE), form, lit(TRUE)), "ignore"]], "dispute"]);
      invalid([[[EX(sel("source"), sel("ref"), form), "ignore"]], "dispute"]);
      invalid([[[EX(sel("source"), sel("ref"), ["if", lit(TRUE), lit(TRUE), form]), "ignore"]], "dispute"], DECLS, "even in an unused arm");
    }
    invalid([[[matchingOf(TEST0), "ignore"]], "dispute"]);
    invalid([[[pointerOf(TEST0), "ignore"]], "dispute"]);
    const fault = eq(lit(TRUE), lit(num(1n)));
    deferred([[[fault, "ignore"], [and(TEST0, ["correlate", ["prior", "rows"], lit(TRUE), lit(TRUE), lit(TRUE)]), "ignore"]], "dispute"]);
  });

  test("an outer binder is reserved and unreadable in each argument; disjoint arguments may reuse a name", () => {
    const someA = lit(make({ kind: "option", of: refTy }, { kind: "some", value: refT(a) }));
    const outer = (inner: unknown) => caseOf(someA, lit(FALSE), "x", inner);
    const rebind = (absent: unknown, body: unknown) => caseOf(someA, absent, "x", body);
    invalid([[[outer(EX(local("x"), sel("ref"), lit(TRUE))), "ignore"]], "dispute"], DECLS, "capture in E");
    invalid([[[outer(EX(sel("source"), local("x"), lit(TRUE))), "ignore"]], "dispute"], DECLS, "capture in F");
    invalid([[[outer(EX(sel("source"), sel("ref"), eq(local("x"), gSel("ref")))), "ignore"]], "dispute"], DECLS, "capture in the predicate");
    invalid([[[outer(EX(rebind(sel("source"), local("x")), sel("ref"), lit(TRUE))), "ignore"]], "dispute"], DECLS, "shadow in E");
    invalid([[[outer(EX(sel("source"), rebind(sel("ref"), local("x")), lit(TRUE))), "ignore"]], "dispute"], DECLS, "shadow in F");
    invalid([[[outer(EX(sel("source"), sel("ref"), rebind(lit(FALSE), lit(TRUE)))), "ignore"]], "dispute"], DECLS, "shadow in the predicate");
    invalid([[[EX(caseOf(someA, sel("source"), "grants", local("grants")), sel("ref"), lit(TRUE)), "ignore"]], "dispute"], DECLS, "a parameter name");
    // y in all three arguments, and x read outside the form in the Some arm, which executes.
    const y = (absent: unknown) => caseOf(someA, absent, "y", local("y"));
    const yp = caseOf(someA, lit(FALSE), "y", eq(local("y"), gSel("ref")));
    const p = plan([[[outer(and(eq(local("x"), sel("source")), EX(y(sel("source")), y(sel("ref")), yp))), "ignore"]], "dispute"]);
    // Every key is a, so the group is all seven grants and three have ref a.
    const j = judgeRule(bind19(K, G, p), AF.pair, AF.group);
    assert.deepEqual([inspectJudgment(j).tests, judgmentExists(j, 0, 0)!.group, judgmentExists(j, 0, 0)!.hits], [[true], [0, 1, 2, 3, 4, 5, 6], [2, 3, 4]]);
  });
});

describe("misuse and inspection", () => {
  test("mutating exists syntax after checking changes nothing", () => {
    const A = ["grants"];
    const ex: unknown[] = ["exists", A, sel("source"), sel("ref"), and(eq(gSel("target"), pairSel("target")), member(param("K"), gSel(SS)))];
    const p = plan([[[ex, "suppress"], [TEST1, "ignore"]], "dispute"]);
    const before = sitesOf(judgeRule(bind19(K, G, p), AF.pair, AF.group));
    ex[2] = sel("target");
    A[0] = "K";
    assert.deepEqual(sitesOf(judgeRule(bind19(K, G, p), AF.pair, AF.group)), before);
  });

  test("cycles through exists are invalid", () => {
    const loop: unknown[] = ["exists", ["grants"], null, sel("ref"), lit(TRUE)];
    loop[2] = loop;
    invalid([[[loop, "ignore"]], "dispute"]);
    const inner: unknown[] = ["not", null];
    const outer = EX(sel("source"), sel("ref"), inner);
    inner[1] = outer;
    invalid([[[outer, "ignore"]], "dispute"]);
  });

  test("forged handles, bad positions, wrong kinds, and fresh inspection copies", () => {
    const j = judgeRule(RULE_G, AF.pair, AF.group);
    assert.throws(() => judgmentExists({} as RuleJudgment, 0, 0), TypeError);
    assert.throws(() => judgmentExistsRow({} as RuleJudgment, 0, 0, 0), TypeError);
    for (const [t, s] of [[2, 0], [0, 1], [-1, 0], [0.5, 0], [0, -0]]) {
      if (Object.is(s, -0)) assert.throws(() => judgmentExists(j, t!, s!), RangeError);
      else assert.throws(() => judgmentExists(j, t!, s!), RangeError, `${t},${s}`);
    }
    for (const p of [7, -1, 1.5, NaN]) assert.throws(() => judgmentExistsRow(j, 0, 0, p), RangeError, String(p));
    assert.throws(() => judgmentExistsRow(j, 1, 1, 0), RangeError);
    const e = judgmentExists(j, 0, 0)!;
    e.group.push(99);
    e.hits.length = 0;
    assert.deepEqual([judgmentExists(j, 0, 0)!.group, judgmentExists(j, 0, 0)!.hits], [[2, 3, 4], [3, 4]]);
    assert.notEqual(judgmentExists(j, 0, 0)!.key, judgmentExists(j, 0, 0)!.key, "a fresh key Value each time");
    assert.equal(bytesOf(judgmentExists(j, 0, 0)!.key), refHex(a));
  });

  test("an invalid last group entry throws; repeated calls keep fresh allowances", () => {
    const bad = [...AF.group.slice(0, 2), BF.group[0]!];
    assert.throws(() => judgeRule(RULE_G, AF.pair, bad), TypeError);
    judgeRule(RULE_G, AF.pair, AF.group);
    judgeRule(RULE_G, AF.pair, AF.group);
    assert.throws(() => judgeRule(RULE_G, AF.pair, AF.group, { steps: 50 }), ExecutionLimit);
  });
});

describe("work and limits", () => {
  test("a stop inside the first requested key leaves every grant unvisited", () => {
    const session = startSourceRule(RULE_G, freshBudget({ steps: 1 }));
    assert.throws(() => session.judge(AF.pair, AF.group, null), ExecutionLimit);
  });

  test("keys and pairs share one session's steps and arithmetic", () => {
    const NT = T_SET(recordT(["k", { kind: "number" }]));
    const rel = make(NT, [[["k", { kind: "number", numerator: 1n, denominator: 1n }]], [["k", { kind: "number", numerator: 2n, denominator: 1n }]]]);
    const one = lit(num(1n));
    const p = plan([[[EX(["add", one, one], ["add", sel("k"), lit(num(0n))], eq(["add", one, one], gSel("k")), ["N"]), "ignore"]], "dispute"],
      [["N", "relation", NT]]);
    const rule = bindTo(p, [["N", rel]]);
    const session = (limits: Limits) => {
      const s = startSourceRule(rule, freshBudget(limits));
      s.judge(AF.pair, AF.group, null);
      s.judge(BF.pair, BF.group, null);
    };
    session({});
    assert.throws(() => session({ steps: 20 }), ExecutionLimit);
    assert.throws(() => session({ arithmetic: 50 }), ExecutionLimit);
    const alone = (limits: Limits) => judgeRule(rule, AF.pair, AF.group, limits);
    alone({});
    for (const l of [{ steps: 10 }, { arithmetic: 30 }]) assert.throws(() => alone(l), ExecutionLimit, JSON.stringify(l));
  });

  test("128 levels through a key fit and 129 stop; the step limit is shared across sites", () => {
    const nots = (k: number, x: unknown): unknown => (k === 0 ? x : not(nots(k - 1, x)));
    for (const [E, F] of [[nots(126, lit(TRUE)), lit(TRUE)], [lit(TRUE), nots(126, lit(TRUE))]]) plan([[[EX(E, F, lit(TRUE)), "ignore"]], "dispute"]);
    for (const [E, F] of [[nots(127, lit(TRUE)), lit(TRUE)], [lit(TRUE), nots(127, lit(TRUE))]]) {
      assert.throws(() => checkRule([[[EX(E, F, lit(TRUE)), "ignore"]], "dispute"], DECLS), ExecutionLimit);
    }
    plan([[[EX(sel("source"), sel("ref"), nots(126, lit(TRUE))), "ignore"]], "dispute"]);
    assert.throws(() => checkRule([[[EX(sel("source"), sel("ref"), nots(127, lit(TRUE))), "ignore"]], "dispute"], DECLS), ExecutionLimit);
    const N = 16_381;
    const T = ["tuple", Array.from({ length: N }, () => lit(TRUE))];
    const rule = (x: number) => [[[and(EX(T, T, lit(TRUE)), EX(T, T, nots(x, lit(TRUE)))), "ignore"]], "dispute"];
    plan(rule(3), DECLS);
    assert.throws(() => checkRule(rule(4), DECLS, { steps: 65_536 }), ExecutionLimit);
  });

  test("a modest relation with many distinct keys and repeated requests stays within the derived comparison bounds", () => {
    const n = 64;
    const refs = Array.from({ length: n }, (_, i) => sha(unhex(tx(`key ${i}`)))).sort();
    const RG = T_SET(recordT(["ref", refTy]));
    const rel = make(RG, refs.map((r) => [["ref", refT(r)]]));
    const rule = bindTo(plan([[[EX(sel("source"), sel("ref"), lit(TRUE), ["RG"]), "ignore"]], "dispute"], [["RG", "relation", RG]]), [["RG", rel]]);
    const POINTER_TY: ValueType = recordT(["context", { kind: "option", of: { kind: "text" } }], ["position", { kind: "number" }], ["ref", refTy],
      ["role", { kind: "text" }], ["target", { kind: "target" }]);
    const groupFrom = (source: string) => [make(POINTER_TY, [["context", { kind: "none" }], ["position", { kind: "number", numerator: 0n, denominator: 1n }],
      ["ref", refT(source)], ["role", { kind: "text", value: "uses" }], ["target", refT(f)]])];
    // 40 requests: sixteen G keys twice each, then eight keys outside G.
    const sources = [...refs.slice(0, 64).filter((_, i) => i % 4 === 0), ...refs.filter((_, i) => i % 4 === 0), a, b, c, d, sha("00"), sha("ff"), sha("01"), sha("fe")];
    const s = startSourceRule(rule);
    const pairOf = (src: string) => make(PAIR_TY_19, [["source", refT(src)], ["target", refT(f)]]);
    const hits: number[][] = sources.map((src) => judgmentExists(s.judge(pairOf(src), groupFrom(src), null), 0, 0)!.hits);
    assert.deepEqual(hits.slice(0, 32), [...Array.from({ length: 16 }, (_, i) => [4 * i]), ...Array.from({ length: 16 }, (_, i) => [4 * i])]);
    assert.ok(hits.slice(32).every((h) => h.length === 0));
    // Sorted input: each merge takes its left run whole, 6 levels of 32; then 63 grouping comparisons. The bound
    // is 64 × 6 + 63 = 447. Each lookup among 64 groups takes at most ⌈log2 65⌉ = 7.
    const build = 6 * 32 + 63;
    assert.ok(build <= n * 6 + n - 1);
    // An empty index needs no comparisons.
    const e = startSourceRule(bindTo(plan([[[EX(sel("source"), sel("ref"), lit(TRUE), ["RG"]), "ignore"]], "dispute"], [["RG", "relation", RG]]), [["RG", make(RG, [])]]));
    for (const src of [a, b, a]) e.judge(pairOf(src), groupFrom(src), null);
  });
});
