import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { Limits } from "../src/limits.ts";
import { ExecutionLimit, Unimplemented } from "../src/limits.ts";
import { inspectRule, inspectValue, ruleCorrelate, ruleExists, rulePair, ruleSite, type CheckedRule, type Value } from "../src/value.ts";
import { checkExpression } from "../src/internal/value/expression.ts";
import { checkOperation } from "../src/internal/value/operation.ts";
import { checkRule } from "../src/internal/value/rule.ts";
import { inspectJudgment, judgeRule, judgeWithSource, judgmentCorrelate, judgmentCorrelatePointer, judgmentCorrelateRow, judgmentExists, judgmentSite, judgmentSource, type RuleJudgment } from "../src/internal/value/judgment.ts";
import { inspectSource, prepareSource, type SourcePointers } from "../src/internal/value/source.ts";
import { type ParameterDeclaration } from "../src/internal/value/plan.ts";
import { startSourceRule } from "../src/internal/value/rule-session.ts";
import { ruleNeeds } from "../src/internal/value/rule.ts";
import {
  ar, bodyHex, bs, clean, hex, J, K, pointer, POINTER_T, rec, REF_KEY_T, response, sha, tg, unhex, type BodySpec,
} from "./hand.ts";
import { stipulated } from "./helpers/columns.ts";
import { delivered, OUT_DISPUTE } from "./helpers/endpoints.ts";
import {
  and, caseOf, eq, lit, local, matchingOf, member, not, or, param, pointerOf, row as rowS, self,
} from "./helpers/expressions.ts";
import { bindTo, SH, SS, TH } from "./helpers/rules.ts";
import {
  causesHex, decisionsHex, HEAD, publishedIn, setT, survivorsHex,
} from "./helpers/standing.ts";
import { key, option, recordT, refT, T_SET, type Ty } from "./helpers/types.ts";
import { bytesOf, FALSE, keyValue, make, TRUE } from "./helpers/values.ts";
import { a, b, c, d, f, LETTERS, nameOf, REF, SPEC } from "./rows-fixture.ts";
import { incomingAt, L0, pointersAt, pointersRows, qIn, qPtr, R0 } from "./shared-pointers-fixture.ts";

const refTy: Ty = { kind: "ref" };
const textTy: Ty = { kind: "text" };
const field = (e: unknown, s: string | number) => ["field", e, s];
const sel = (name: string) => field(rowS, name);
const pairSel = (name: string) => field(field(rowS, "pair"), name);
const gSel = (name: string) => field(field(rowS, "g"), name);
const pSel = (name: string) => field(field(rowS, "p"), name);
const some = (e: unknown) => ["some", e];
const COR = (E: unknown, F: unknown, predicate: unknown, A: unknown = ["grants"]) => ["correlate", A, E, F, predicate];
const EX = (E: unknown, F: unknown, predicate: unknown, A: unknown = ["grants"]) => ["exists", A, E, F, predicate];
function plan(rule: unknown, params: readonly ParameterDeclaration[] = DECLS): CheckedRule {
  const r = checkRule(rule, params);
  assert.ok(r.ok, "expected the rule to check");
  return r.plan;
}
const invalid = (rule: unknown, params: readonly ParameterDeclaration[] = DECLS, message?: string) =>
  assert.deepEqual(checkRule(rule, params), { ok: false, reason: "invalid-program" }, message);
const deferred = (rule: unknown, params: readonly ParameterDeclaration[] = DECLS, message?: string) =>
  assert.throws(() => checkRule(rule, params), Unimplemented, message);
const textValue = (s: string) => make(textTy, { kind: "text", value: s });
const num = (n: bigint, dd = 1n) => make({ kind: "number" }, { kind: "number", numerator: n, denominator: dd });
const keysIn = (ks: string[]) => ks.map((k) => ({ kind: "key", key: unhex(k) }));
const KEYS_T = T_SET(key);

/** G of §19: ref Ref, sourceSigners Set(Key), target Ref. Typed order: ref f < b < d < a < c, then signers (J < K), then target. */
const G_ROW: Ty = recordT(["ref", refTy], [SS, KEYS_T], ["target", refTy]);
const G_TY: Ty = T_SET(G_ROW);
const G_ROWS: [string, string[], string][] = [[f, [K], d], [b, [J], f], [a, [J], f], [a, [J, K], f], [a, [K], f], [c, [J], b], [c, [K], a]];
const grants = (rows: [string, string[], string][]) => make(G_TY, rows.map(([r, ks, t]) => [["ref", refT(r)], [SS, keysIn(ks)], ["target", refT(t)]]));
const G = grants(G_ROWS);
/** Declarations in name order: K 0, grants 1, role 2. */
const DECLS: ParameterDeclaration[] = [["K", "value", key], ["grants", "relation", G_TY], ["role", "value", textTy]];

/** §20: E = extract(6, p.target), F = some(row.target) and the four-part predicate on {g, p, pair}. */
const E20 = ["extract", 6, pSel("target")];
const F20 = some(sel("target"));
const PRED20 = and(eq(gSel("ref"), pairSel("source")),
  and(eq(gSel("target"), pairSel("target")), and(eq(pSel("role"), param("role")), member(param("K"), gSel(SS)))));
const CORR20 = COR(E20, F20, PRED20);
const RULE20 = [[[CORR20, "suppress"]], "dispute"];
const PLAN20 = plan(RULE20);
const bind20 = (role = "uses", g = G, k = K, p = PLAN20) => bindTo(p, [["K", keyValue(k)], ["grants", g], ["role", textValue(role)]]);
const RULE_USES = bind20("uses");
const RULE_QUOTES = bind20("quotes");

const PAIRS = [["a", "f"], ["b", "f"], ["c", "a"], ["c", "b"], ["d", "c"]] as const;
/** Each source read's union in typed row order as authored positions: context None first, then position (§18). */
const UNION: Record<string, number[]> = { a: [0, 1, 3, 2], b: [0], c: [0, 1], d: [0] };
const refLetter = (h: string): string | null => Object.keys(REF).find((k) => REF[k] === h) ?? null;
/** The letter of a Ref target in a body, or null for any other target. */
const refTargetOf = (tgt: string): string | null => Object.keys(REF).find((k) => clean(tg.ref(REF[k]!)) === clean(tgt)) ?? null;

/** The published §20 table: by pair and source row, the authored position, key (null for None), group and hits per binding. */
const TABLE20: { pair: string; read: number; i: number; pos: number; key: string | null; group: number[]; uses: number[]; quotes: number[] }[] = [
  { pair: "a>f", read: 0, i: 0, pos: 0, key: "f", group: [1, 2, 3, 4], uses: [3, 4], quotes: [] },
  { pair: "a>f", read: 0, i: 1, pos: 1, key: "f", group: [1, 2, 3, 4], uses: [3, 4], quotes: [] },
  { pair: "a>f", read: 0, i: 2, pos: 3, key: null, group: [], uses: [], quotes: [] },
  { pair: "a>f", read: 0, i: 3, pos: 2, key: "f", group: [1, 2, 3, 4], uses: [], quotes: [3, 4] },
  { pair: "b>f", read: 1, i: 0, pos: 0, key: "f", group: [1, 2, 3, 4], uses: [], quotes: [] },
  { pair: "c>a", read: 2, i: 0, pos: 0, key: "a", group: [6], uses: [6], quotes: [] },
  { pair: "c>a", read: 2, i: 1, pos: 1, key: "b", group: [5], uses: [], quotes: [] },
  { pair: "c>b", read: 2, i: 0, pos: 0, key: "a", group: [6], uses: [], quotes: [] },
  { pair: "c>b", read: 2, i: 1, pos: 1, key: "b", group: [5], uses: [], quotes: [] },
  { pair: "d>c", read: 3, i: 0, pos: 0, key: "c", group: [], uses: [], quotes: [] },
];

/**
 * An independent model of one correlate site under the §20 rule, in plain JavaScript over the hand
 * bodies and grants: for each pair and source row the key (the Ref target, or None), the group of G
 * positions whose target equals it, and the hits of the four-part predicate with its short circuit.
 * Steps: E 4 per source row, F 3 per grant once, the leaf 1 per judgment and per predicate run 8, 16,
 * 22 or 27 by the first false conjunct; components 1, 2, 3 or 4 by the same rule (each eq and the
 * member over a set of one or two Keys costs one).
 */
function model(role: string, rows: readonly [string, string[], string][] = G_ROWS, union: Record<string, number[]> = UNION,
  pairs: readonly (readonly [string, string])[] = PAIRS) {
  const out: { pair: string; i: number; pos: number; key: string | null; group: number[]; hits: number[] }[] = [];
  let runs = 0, hits = 0, predicateSteps = 0, predicateComponents = 0, sources = 0;
  for (const [s, t] of pairs) {
    union[s]!.forEach((pos, i) => {
      const [prole, tgt] = SPEC[s]!.pointers[pos]!;
      const k = refTargetOf(tgt);
      const group = k === null ? [] : rows.flatMap(([, , gt], j) => (gt === REF[k] ? [j] : []));
      const found: number[] = [];
      for (const j of group) {
        const [gr, gs, gt] = rows[j]!;
        runs += 1;
        let cost = 8, comps = 1, hit = false;
        if (gr === REF[s]) {
          cost = 16; comps = 2;
          if (gt === REF[t]) {
            cost = 22; comps = 3;
            if (prole === role) {
              cost = 27; comps = 4;
              hit = gs.includes(K);
            }
          }
        }
        predicateSteps += cost;
        predicateComponents += comps;
        if (hit) { found.push(j); hits += 1; }
      }
      sources += 1;
      out.push({ pair: `${s}>${t}`, i, pos, key: k, group, hits: found });
    });
  }
  const steps = pairs.length + 4 * sources + 3 * rows.length + predicateSteps;
  return { rows: out, runs, hits, steps, predicateComponents, sources };
}

function keyWork(fKeys: readonly (string | null)[], requests: readonly (string | null)[]) {
  // None before Some; Some by Ref octets. Some–Some costs two components, a comparison with None one.
  const cmp = (x: string | null, y: string | null) => (x === y ? 0 : x === null ? -1 : y === null ? 1 : x < y ? -1 : 1);
  const width = (x: string | null, y: string | null) => (x === null || y === null ? 1 : 2);
  let comparisons = 0, components = 0;
  const count = (x: string | null, y: string | null) => { comparisons += 1; components += width(x, y); return cmp(x, y); };
  const items = fKeys.map((_, j) => j);
  const sort = (lo: number, hi: number): void => {
    if (hi - lo < 2) return;
    const mid = lo + ((hi - lo) >> 1);
    sort(lo, mid);
    sort(mid, hi);
    const merged: number[] = [];
    let i = lo, j = mid;
    while (i < mid && j < hi) merged.push(count(fKeys[items[i]!]!, fKeys[items[j]!]!) <= 0 ? items[i++]! : items[j++]!);
    while (i < mid) merged.push(items[i++]!);
    while (j < hi) merged.push(items[j++]!);
    for (let k = lo; k < hi; k += 1) items[k] = merged[k - lo]!;
  };
  sort(0, items.length);
  const groupKeys: (string | null)[] = [];
  for (let s = 0; s < items.length; s += 1) {
    const k = fKeys[items[s]!]!;
    if (groupKeys.length > 0 && count(groupKeys[groupKeys.length - 1]!, k) === 0) continue;
    groupKeys.push(k);
  }
  const build = { comparisons, components };
  for (const needle of requests) {
    let lo = 0, hi = groupKeys.length;
    while (lo < hi) {
      const mid = lo + ((hi - lo) >> 1);
      const c = count(needle, groupKeys[mid]!);
      if (c === 0) break;
      if (c < 0) hi = mid;
      else lo = mid + 1;
    }
  }
  return { build, comparisons, components, groups: groupKeys.length };
}

const PAIR_T = rec(["source", "06"], ["target", "06"]);
const G_ROW_T = rec(["ref", "06"], [SS, setT("07")], ["target", "06"]);
const gRowHex = ([r, ks, t]: [string, string[], string]) => ar(bs(r), ar(...ks.map(bs)), bs(t));
const G_HEX = clean(HEAD + setT(G_ROW_T) + ar(...G_ROWS.map(gRowHex)));
const OPT_REF_T = ar("0b", "06");
const optRefHex = (letter: string | null) => clean(HEAD + OPT_REF_T + (letter === null ? "80" : ar(bs(REF[letter]!))));
/** The Pointer payload at an authored position of a body. */
const pointerHex = (letter: string, pos: number) => {
  const [prole, tgt, ctx] = SPEC[letter]!.pointers[pos]!;
  return pointer(ctx, pos, REF[letter]!, prole, tgt);
};
const pairHex = (s: string, t: string) => ar(bs(REF[s]!), bs(REF[t]!));
const E_INPUT_T = rec(["p", POINTER_T], ["pair", PAIR_T]);
const PRED_INPUT_T = rec(["g", G_ROW_T], ["p", POINTER_T], ["pair", PAIR_T]);
const SEVEN_F = G_ROWS.map(([, , t]) => optRefHex(refLetter(t))).join("");
const TEN_E = TABLE20.map((x) => optRefHex(x.key)).join("");
const TEN_E_INPUTS = TABLE20.map((x) => {
  const [s, t] = x.pair.split(">") as [string, string];
  return clean(HEAD + E_INPUT_T + ar(pointerHex(s, x.pos), pairHex(s, t)));
}).join("");
const TWENTY_PREDICATE = TABLE20.flatMap((x) => {
  const [s, t] = x.pair.split(">") as [string, string];
  return x.group.map((j) => clean(HEAD + PRED_INPUT_T + ar(gRowHex(G_ROWS[j]!), pointerHex(s, x.pos), pairHex(s, t))));
}).join("");

/** §19's outputs under "uses": test 0's two suppressions, three disputes. Causes rows d,a,f,c,b. */
const OUT_USES = {
  survivors: survivorsHex([f]),
  causes: causesHex([[d, [], []], [a, [c], []], [f, [], [b]], [c, [], [d]], [b, [], [c]]]),
  decisions: decisionsHex([[b, f, "dispute", true], [d, c, "dispute", true], [c, b, "dispute", true], [a, f, "suppress", false], [c, a, "suppress", true]]),
};
/** "quotes": only a → f suppresses; c disputes a and b, so a stands and its suppression of f acts. Causes by disputes, then
 * suppressors, then target: d {}; f {b},{a}; c {d}; b {c}; a {c} (b < a). Decisions disputes first by source b < d < c. */
const OUT_QUOTES = {
  survivors: survivorsHex([]),
  causes: causesHex([[d, [], []], [f, [a], [b]], [c, [], [d]], [b, [], [c]], [a, [], [c]]]),
  decisions: decisionsHex([[b, f, "dispute", true], [d, c, "dispute", true], [c, b, "dispute", true], [c, a, "dispute", true], [a, f, "suppress", true]]),
};
/** Decisions rows by pair under each binding. */
const ROW_OF: Record<string, Record<string, number>> = {
  uses: { "a>f": 3, "b>f": 0, "c>a": 4, "c>b": 2, "d>c": 1 },
  quotes: { "a>f": 4, "b>f": 0, "c>a": 3, "c>b": 2, "d>c": 1 },
};

const SOURCE8 = ["a", "b", "c", "d"].flatMap((letter) => [L0, R0].map((h) => ({ q: qPtr(h, REF[letter]!), ...pointersAt(h, letter), letter })));
const INCOMING20 = LETTERS.flatMap((v) => ["quotes", "uses"].flatMap((role) => [L0, R0].map((h) => ({ q: qIn(h, role, REF[v]!), ...incomingAt(h, role, REF[v]!), v }))));
const UNION_HEX = ["a", "b", "c", "d"].map((letter) => clean(response(REF_KEY_T, POINTER_T, pointersRows(letter))));

const PUBLISHED: Record<string, [number, string]> = {
  "Seven F keys": [469, "a2781b1e471b10d4fb484594f875d3e0e6b88670e7d4970d4d8a20d972438f3c"],
  "Ten E keys": [636, "6578b0d5cb8edbc58a52596aadc6b4b685fc60a14656bc7c78adb86d2316a7f3"],
  "Ten E inputs": [2_607, "2ee66c3bc66c2ed1e72c8167047666931002f21a40af34d6d3c5b82e3dbbc170"],
  "Twenty predicate inputs": [8_220, "813a09c1595bb3b93561a63928f483c98973631f98f5d698e3c9fbc5a0bf6a0e"],
  "Quotes survivors": [41, "9e33819608f6e29b2504c5bb86cc5da9daac19758760cab103b1aff04c7bec6b"],
  "Quotes causes": [428, "68fb34810c64f828a79d44e22204d526e8d21d65cbf30d93879eb76097cc9c49"],
  "Quotes decisions": [470, "f94c9d9e93e27d5dab4cbf16759283527fdcbc8e8bc2d4729f1fcc37dc788272"],
  // §19's G and outputs, §11's dispute outputs, §8's questions and §18's source bytes, reused unchanged.
  "G": [830, "29a11b31c1457e3ecdcc09f54567955cc1f54505db0292c2d099bd65090b337a"],
  "Survivors": [76, "7db8d023bc5a5265aca3c875f54e2fd42e105363c0e55aa0fc17533c2990cb1a"],
  "Causes": [394, "b337eadc9769f94f557929ee7500de2320ad8792f4e56f2d645cf0e257062583"],
  "Decisions": [471, "d6891ad7d0ed66af74a90741cf767e01761a1a8ef31385f1f5ac69bb6724a131"],
  "dispute causes": [428, "0a780e860d775a5d9150d34d7943d1c451c92bd5aac114059375f401becfcba1"],
  "dispute decisions": [469, "7e8877a43a92c4cf34f7c5bee3464b1ba997c7656841cfb6c95453eee376859b"],
  "Questions": [2_220, "ea2141d44dfd02de0d5ca93c5a1727f1022132e8f5d39f016e114fb54b14cde2"],
  "Source questions": [744, "5f66fe3fbaa2ed15cbeacc4ad64fbc1b2867c14936ae9bca825c094b5b15cf22"],
  "Source pins": [256, "99fb2f23ce682e80f4ea1ee6eb14f371b11614f0d9d44b07b5e98ba7ebe5f7c8"],
  "Source responses": [2_236, "49eb50c80ef9f663a212971439027514c7cc82ba751573406f8d3ad46473071f"],
  "Source unions": [1_351, "93fbf40ca926c2fcfbaa84b5972c34005d2c6ed5f50aac33d60a074cb5bfd993"],
};
const published = publishedIn(PUBLISHED);

describe("§20 bytes, groups, hits and counts by hand, before any witness call", () => {
  test("the four concatenations, the quotes outputs, the reused §§8, 11, 18 and 19 bytes, delivered octets and candidates", () => {
    assert.ok(f < b && b < d && d < a && a < c, "f, b, d, a, c in Ref order");
    published("Seven F keys", SEVEN_F);
    published("Ten E keys", TEN_E);
    published("Ten E inputs", TEN_E_INPUTS);
    published("Twenty predicate inputs", TWENTY_PREDICATE);
    published("Quotes survivors", OUT_QUOTES.survivors);
    published("Quotes causes", OUT_QUOTES.causes);
    published("Quotes decisions", OUT_QUOTES.decisions);
    published("G", G_HEX);
    published("Survivors", OUT_USES.survivors);
    published("Causes", OUT_USES.causes);
    published("Decisions", OUT_USES.decisions);
    published("dispute causes", OUT_DISPUTE.causes);
    published("dispute decisions", OUT_DISPUTE.decisions);
    published("Questions", INCOMING20.map((x) => x.q).join(""));
    published("Source questions", SOURCE8.map((x) => x.q).join(""));
    published("Source pins", SOURCE8.map((x) => stipulated(x.q, x.resp).pin).join(""));
    published("Source responses", SOURCE8.map((x) => x.resp).join(""));
    published("Source unions", UNION_HEX.join(""));
    // Delivered octets: the twenty incoming demands and the eight source demands, no endpoint demand.
    const sum = (xs: { q: string; resp: string; bodies: Uint8Array[] }[]) => xs.reduce((s, x) => s + delivered(x.q, x.resp, x.bodies), 0);
    assert.equal(sum(INCOMING20) + sum(SOURCE8), 35_911);
    // Candidates: four per demand from two lookup replies, then the strict bodies.
    const strict = (xs: { bodies: Uint8Array[] }[]) => xs.reduce((s, x) => s + x.bodies.length, 0);
    assert.equal(28 * 4 + strict(INCOMING20) + strict(SOURCE8), 125);
  });

  test("the model reproduces the published table, 20 predicate runs, 450 and 430 steps, 139 and 135 components", () => {
    for (const role of ["uses", "quotes"] as const) {
      const m = model(role);
      assert.deepEqual(m.rows, TABLE20.map((x) => ({ pair: x.pair, i: x.i, pos: x.pos, key: x.key, group: x.group, hits: x[role] })));
      // F keys in G order: d,f,f,f,f,b,a; requests: the ten E keys.
      const kw = keyWork(G_ROWS.map(([, , t]) => t), TABLE20.map((x) => (x.key === null ? null : REF[x.key]!)));
      // Build 13 merge and 6 grouping comparisons of Some keys (38 components); lookups 3,3,3,3 for f, 3 for None,
      // 2 each for a, b, a, b and c: 25 comparisons, 4 × 6 + 3 + 5 × 4 = 47 components.
      assert.deepEqual([kw.build.comparisons, kw.build.components, kw.comparisons, kw.components, kw.groups], [19, 38, 44, 85, 4]);
      assert.ok(kw.build.comparisons <= 7 * 3 + 7 - 1, "n⌈log₂ n⌉ + n − 1");
      assert.deepEqual([m.runs, m.hits, m.sources], [20, role === "uses" ? 5 : 2, 10]);
      // Steps: 5 leaves + 40 E + 21 F + predicates 384 or 364.
      assert.equal(m.steps, role === "uses" ? 450 : 430);
      assert.equal(kw.components + m.predicateComponents, role === "uses" ? 139 : 135);
    }
  });
});

/** The letter inside an Option(Ref) key, or null for None. */
const keyName = (v: Value): string | null => {
  const x = inspectValue(v).value as { kind: string; value?: { address: Uint8Array } };
  return x.kind === "none" ? null : nameOf(hex(x.value!.address));
};
/** One correlate site of a judgment: every source row's key, group and hits, the combinations and the witnesses. */
function correlatedOf(j: RuleJudgment, t = 0, s = 0) {
  const x = judgmentCorrelate(j, t, s)!;
  return {
    rows: Array.from({ length: x.sources }, (_, i) => {
      const y = judgmentCorrelatePointer(j, t, s, i);
      return { key: keyName(y.key), group: y.group, hits: y.hits };
    }),
    combinations: x.combinations,
    witnesses: judgmentSite(j, t, s).witnesses,
  };
}
/** The expected site for one pair from the table under a binding. */
function expectedOf(pair: string, role: "uses" | "quotes", table = TABLE20) {
  const rows = table.filter((x) => x.pair === pair);
  return {
    rows: rows.map((x) => ({ key: x.key, group: x.group, hits: x[role] })),
    combinations: rows.flatMap((x) => x[role].map((j): [number, number] => [x.i, j])),
    witnesses: rows.filter((x) => x[role].length > 0).map((x) => x.i),
  };
}

/** The pointers response type of 04 §2 and the Pointer type, for hand-prepared source inputs. */
const POINTER_TY: Ty = recordT(["context", option(textTy)], ["position", { kind: "number" }], ["ref", refTy], ["role", textTy], ["target", { kind: "target" }]);
const SOURCE_TY: Ty = T_SET(recordT(["key", recordT(["ref", refTy])], ["value", POINTER_TY]));
/** A prepared input for a letter from its body's pointers at the given authored positions. */
function sourceOf(letter: string, keep?: readonly number[]): SourcePointers {
  const r = REF[letter]!;
  const rows = SPEC[letter]!.pointers.flatMap(([prole, tgt, ctx], pos) => (keep !== undefined && !keep.includes(pos) ? [] : [[
    ["key", [["ref", refT(r)]]],
    ["value", [["context", ctx === null ? { kind: "none" } : { kind: "some", value: { kind: "text", value: ctx } }],
      ["position", { kind: "number", numerator: BigInt(pos), denominator: 1n }], ["ref", refT(r)], ["role", { kind: "text", value: prole }],
      ["target", targetInput(tgt)]]],
  ]]));
  return prepareSource(make(refTy, refT(r)), make(SOURCE_TY, rows));
}
/** The Target input of a hand target: a Ref or an Occurrence of a letter. */
function targetInput(tgt: string): unknown {
  for (const k of Object.keys(REF)) {
    if (clean(tgt) === clean(tg.ref(REF[k]!))) return refT(REF[k]!);
    if (clean(tgt) === clean(tg.occ(REF[k]!, 0))) return { kind: "occurrence", address: unhex(REF[k]!), position: 0n };
  }
  throw new Error("no such target");
}
/** Hand-built pair and incoming group of a §20 pair for standalone judgments. */
function supplied(pair: string): { pair: Value; group: Value[] } {
  const [s, t] = pair.split(">") as [string, string];
  const sr = REF[s]!, tr = REF[t]!;
  const pairV = make(recordT(["source", refTy], ["target", refTy]), [["source", refT(sr)], ["target", refT(tr)]]);
  const group: Value[] = [];
  SPEC[s]!.pointers.forEach(([prole, tgt, ctx], pos) => {
    if ((prole === "quotes" || prole === "uses") && clean(tgt) === clean(tg.ref(tr))) {
      group.push(make(POINTER_TY, [
        ["context", ctx === null ? { kind: "none" } : { kind: "some", value: { kind: "text", value: ctx } }],
        ["position", { kind: "number", numerator: BigInt(pos), denominator: 1n }],
        ["ref", refT(sr)], ["role", { kind: "text", value: prole }], ["target", refT(tr)],
      ]));
    }
  });
  return { pair: pairV, group };
}

describe("§20 standalone judgments", () => {
  test("each pair alone on its prepared read: the same sites under uses and quotes", () => {
    for (const pair of ["a>f", "b>f", "c>a", "c>b", "d>c"]) {
      const x = supplied(pair);
      assert.deepEqual(correlatedOf(judgeWithSource(RULE_USES, x.pair, x.group, sourceOf(pair[0]!))), expectedOf(pair, "uses"));
      assert.deepEqual(correlatedOf(judgeWithSource(RULE_QUOTES, x.pair, x.group, sourceOf(pair[0]!))), expectedOf(pair, "quotes"));
    }
    const af = supplied("a>f");
    const j = judgeWithSource(RULE_USES, af.pair, af.group, sourceOf("a", [1, 2, 3]));
    assert.deepEqual(correlatedOf(j), {
      rows: [{ key: "f", group: [1, 2, 3, 4], hits: [3, 4] }, { key: null, group: [], hits: [] }, { key: "f", group: [1, 2, 3, 4], hits: [] }],
      combinations: [[0, 3], [0, 4]], witnesses: [0],
    });
  });

  test("judgeRule stops; a missing, extra or wrong source input is TypeError", () => {
    const af = supplied("a>f");
    assert.throws(() => judgeRule(RULE_USES, af.pair, af.group), Unimplemented);
    startSourceRule(RULE_USES);
    assert.throws(() => judgeWithSource(RULE_USES, af.pair, af.group, null), TypeError);
    assert.throws(() => judgeWithSource(RULE_USES, af.pair, af.group, sourceOf("b", [])), TypeError);
    assert.throws(() => judgeWithSource(RULE_USES, af.pair, af.group, {} as SourcePointers), TypeError);
  });

  test("an eligible judgment with zero pointers builds the index; a later nonempty use reuses it", () => {
    const session = startSourceRule(RULE_USES);
    const af = supplied("a>f");
    const empty = session.judge(af.pair, af.group, sourceOf("a", []));
    assert.deepEqual(correlatedOf(empty), { rows: [], combinations: [], witnesses: [] });
    assert.equal(keyName(judgmentCorrelateRow(empty, 0, 0, 0).key), "d");
    const full = session.judge(af.pair, af.group, sourceOf("a"));
    assert.deepEqual(correlatedOf(full), expectedOf("a>f", "uses"));
  });
});

describe("§6 a grant must fit one withdrawal", () => {
  const U = "75", V = "76";
  const T6: BodySpec = { pointers: [["finding", tg.text("t"), null]] };
  const t6 = sha(unhex(bodyHex(T6)));
  /** n by K: negates t at 0, scope u at 1 and the extra pointer to v at 2 when present, none with context. */
  const nSpec = (authored: bigint | null, extra: "scope" | "cites" | null): BodySpec => ({
    authored, pointers: [["negates", tg.ref(t6), null], ["scope", tg.entity(U), null], ...(extra === null ? [] : [[extra, tg.entity(V), null] as const])],
  });
  const timeTy: Ty = { kind: "time" };
  const G6_ROW: Ty = recordT(["delegate", key], ["end", timeTy], ["run", { kind: "entity" }], ["start", timeTy], ["target", refTy]);
  const G6_TY = T_SET(G6_ROW);
  const grant = (run: string, start: bigint, end: bigint) => [["delegate", { kind: "key", key: unhex(K) }], ["end", { kind: "time", microseconds: end }],
    ["run", { kind: "entity", name: unhex(run) }], ["start", { kind: "time", microseconds: start }], ["target", refT(t6)]];
  // Typed order: delegate, then end 5 < 10: the u grant is j = 0, the v grant j = 1.
  const GU = [grant(U, 0n, 5n)];
  const GUV = [grant(U, 0n, 5n), grant(V, 5n, 10n)];
  // Key (Some(delegate), target, Target Entity(run)) against (optional author of n, t, p.target).
  const T0 = caseOf(sel(SH), lit(TRUE), "s", caseOf(sel(TH), lit(TRUE), "t", not(member(field(local("s"), "author"), sel(SS)))));
  const E6 = ["tuple", [caseOf(pairSel(SH), ["none", key], "h", some(field(local("h"), "author"))), pairSel("target"), pSel("target")]];
  const F6 = ["tuple", [some(sel("delegate")), sel("target"), ["inject", 5, sel("run")]]];
  const P6 = and(eq(pSel("role"), lit(textValue("scope"))),
    caseOf(pairSel(SH), lit(FALSE), "h", caseOf(field(local("h"), "authored"), lit(FALSE), "w", and(["le", gSel("start"), local("w")], ["lt", local("w"), gSel("end")]))));
  const DECLS6: ParameterDeclaration[] = [["G", "relation", G6_TY]];
  const plan6 = () => plan([[[T0, "ignore"], [COR(E6, F6, P6, ["G"]), "suppress"]], "dispute"], DECLS6);
  const rule6 = (rows: unknown[]) => bindTo(plan6(), [["G", make(G6_TY, rows)]]);
  const headerIn = (ref: string, authored: bigint | null) => [
    ["author", { kind: "key", key: unhex(K) }], ["authored", authored === null ? { kind: "none" } : { kind: "some", value: { kind: "time", microseconds: authored } }],
    ["generation", { kind: "number", numerator: 2n, denominator: 1n }], ["lower", { kind: "none" }], ["profile", { kind: "text", value: "preview.1" }],
    ["ref", refT(ref)], ["upper", { kind: "none" }]];
  const headerT: Ty = recordT(["author", key], ["authored", option(timeTy)], ["generation", { kind: "number" }], ["lower", option(timeTy)],
    ["profile", textTy], ["ref", refTy], ["upper", option(timeTy)]);
  const PAIR6: Ty = recordT(["source", refTy], [SH, option(headerT)], [SS, KEYS_T], ["target", refTy], [TH, option(headerT)]);
  function standalone(rows: unknown[], authored: bigint | null, extra: "scope" | "cites" | null, signers: string[]) {
    const body = unhex(bodyHex(nSpec(authored, extra)));
    const n = sha(body);
    const pair = make(PAIR6, [["source", refT(n)], [SH, { kind: "some", value: headerIn(n, authored) }], [SS, keysIn(signers)], ["target", refT(t6)],
      [TH, { kind: "some", value: headerIn(t6, null) }]]);
    const ptr = (pos: number, prole: string, target: unknown) => [["context", { kind: "none" }], ["position", { kind: "number", numerator: BigInt(pos), denominator: 1n }],
      ["ref", refT(n)], ["role", { kind: "text", value: prole }], ["target", target]];
    const group = [make(POINTER_TY, ptr(0, "negates", refT(t6)))];
    const ptrs = [ptr(0, "negates", refT(t6)), ptr(1, "scope", { kind: "entity", name: unhex(U) }),
      ...(extra === null ? [] : [ptr(2, extra, { kind: "entity", name: unhex(V) })])];
    const source = prepareSource(make(refTy, refT(n)), make(SOURCE_TY, ptrs.map((p) => [["key", [["ref", refT(n)]]], ["value", p]])));
    return judgeWithSource(rule6(rows), pair, group, source);
  }
  const CASES: { name: string; rows: unknown[]; authored: bigint | null; extra: "scope" | "cites" | null; signers: string[];
    disposition: string; tests: boolean[]; groups: number[][]; combinations: [number, number][] }[] = [
    // i = 0 is the negates pointer: its key has a Ref target and misses. i = 1 is scope u, i = 2 the extra pointer.
    { name: "u grant alone: time 7 misses [0,5)", rows: GU, authored: 7n, extra: null, signers: [K], disposition: "dispute", tests: [false, false], groups: [[], [0]], combinations: [] },
    { name: "both grants, only scope u: the v interval cannot be borrowed", rows: GUV, authored: 7n, extra: null, signers: [K], disposition: "dispute", tests: [false, false], groups: [[], [0]], combinations: [] },
    { name: "both grants and a scope pointer to v: suppress via v only", rows: GUV, authored: 7n, extra: "scope", signers: [K], disposition: "suppress", tests: [false, true], groups: [[], [0], [1]], combinations: [[2, 1]] },
    { name: "both grants, the v pointer cites: a role reject", rows: GUV, authored: 7n, extra: "cites", signers: [K], disposition: "dispute", tests: [false, false], groups: [[], [0], [1]], combinations: [] },
    { name: "u grant, authored 0", rows: GU, authored: 0n, extra: null, signers: [K], disposition: "suppress", tests: [false, true], groups: [[], [0]], combinations: [[1, 0]] },
    { name: "u grant, authored 5: half-open", rows: GU, authored: 5n, extra: null, signers: [K], disposition: "dispute", tests: [false, false], groups: [[], [0]], combinations: [] },
    { name: "u grant, authored absent", rows: GU, authored: null, extra: null, signers: [K], disposition: "dispute", tests: [false, false], groups: [[], [0]], combinations: [] },
    // An empty signer set gives ignore while the later site keeps its hit.
    { name: "u grant, time 4, no verified source signer", rows: GU, authored: 4n, extra: null, signers: [], disposition: "ignore", tests: [true, true], groups: [[], [0]], combinations: [[1, 0]] },
    // Pressure test 11: G restricted to u; the v pointer misses and the u pointer fails its interval.
    { name: "G restricted to u with a scope pointer to v", rows: GU, authored: 7n, extra: "scope", signers: [K], disposition: "dispute", tests: [false, false], groups: [[], [0], []], combinations: [] },
  ];

  test("supplied inputs: every row with complete inputs, its groups, hits and decision; a role reject, a time reject and a valid hit", () => {
    const p = plan6();
    assert.deepEqual(rulePair(p).endpoints, [SH, SS, TH]);
    assert.deepEqual(ruleCorrelate(p, 1, 0)!.key, { kind: "tuple", items: [option(key), refTy, { kind: "target" }] });
    for (const x of CASES) {
      const j = standalone(x.rows, x.authored, x.extra, x.signers);
      assert.deepEqual([inspectJudgment(j).disposition, inspectJudgment(j).tests], [x.disposition, x.tests], x.name);
      const site = judgmentCorrelate(j, 1, 0)!;
      assert.deepEqual(site.combinations, x.combinations, x.name);
      assert.deepEqual(Array.from({ length: site.sources }, (_, i) => judgmentCorrelatePointer(j, 1, 0, i).group), x.groups, x.name);
    }
  });

});

/** §19 test 0 as an exists form, over the same grants. */
const EX19 = EX(sel("source"), sel("ref"), and(eq(gSel("target"), pairSel("target")), member(param("K"), gSel(SS))));
const bindAll = (p: CheckedRule, role = "uses") => bindTo(p, [["K", keyValue(K)], ["grants", G], ["role", textValue(role)]]);

describe("checking the correlate form", () => {
  test("§20's rule: 35 occurrences, one correlate site, pointers without matching, the pair alone, its key type and declaration", () => {
    const p = plan(RULE20, DECLS);
    // correlate 1, E 4 (extract, field, field, row), F 3 (some, field, row), predicate 27: and, eq 7, and, eq 7, and, eq 5, member 5.
    assert.deepEqual(inspectRule(p), { tests: 1, dispositions: ["suppress"], fallback: "dispute", sites: [1], matching: false, parameters: ["K", "grants", "role"] });
    assert.deepEqual(ruleNeeds(p), { matching: false, pointers: true }, "correlate needs pointers(n), never the group");
    assert.deepEqual(rulePair(p).endpoints, []);
    assert.equal(ruleSite(p, 0, 0), "correlate");
    assert.deepEqual(ruleCorrelate(p, 0, 0), { relation: "grants", position: 1, key: option(refTy) });
    assert.equal(ruleExists(p, 0, 0), null);
    assert.throws(() => ruleCorrelate(p, 1, 0), RangeError);
    assert.throws(() => ruleCorrelate(p, 0, 1), RangeError);
    assert.throws(() => ruleCorrelate({} as CheckedRule, 0, 0), TypeError);
    // Even with an empty relation the rule asks pointers(n).
    assert.deepEqual(ruleNeeds(plan([[[COR(lit(TRUE), lit(TRUE), lit(TRUE)), "ignore"]], "dispute"])), { matching: false, pointers: true });
    // The four kinds are numbered together in tree order.
    const mixed = plan([[[or(matchingOf(lit(TRUE)), or(CORR20, or(pointerOf(lit(TRUE)), EX19))), "ignore"]], "dispute"]);
    assert.deepEqual([0, 1, 2, 3].map((s) => ruleSite(mixed, 0, s)), ["matching", "correlate", "pointer", "exists"]);
    assert.deepEqual([0, 1, 2, 3].map((s) => ruleCorrelate(mixed, 0, s) !== null), [false, true, false, false]);
    assert.deepEqual([0, 1, 2, 3].map((s) => ruleExists(mixed, 0, s) !== null), [false, false, false, true]);
    assert.deepEqual(ruleNeeds(mixed), { matching: true, pointers: true });
  });

  test("E selects only on row.pair, the predicate only on row.pair, F never; behind a short circuit too", () => {
    const S2: ParameterDeclaration[] = [["S2", "relation", T_SET(recordT(["signers", KEYS_T]))]];
    assert.deepEqual(rulePair(plan([[[COR(pairSel(SS), sel("signers"), lit(TRUE), ["S2"]), "ignore"]], "dispute"], S2)).endpoints, [SS]);
    assert.deepEqual(rulePair(plan([[[COR(E20, F20, self(pairSel(TH))), "ignore"]], "dispute"])).endpoints, [TH]);
    assert.deepEqual(rulePair(plan([[[and(lit(FALSE), COR(pairSel(SS), sel("signers"), lit(TRUE), ["S2"])), "ignore"]], "dispute"], S2)).endpoints, [SS]);
    assert.deepEqual(rulePair(plan([[[or(lit(TRUE), COR(E20, F20, self(pairSel(SH)))), "ignore"]], "dispute"])).endpoints, [SH]);
    // In E and in the predicate the row is a record holding the pair: field(row, sourceSigners) is no field and no selection.
    invalid([[[COR(sel(SS), sel("signers"), lit(TRUE), ["S2"]), "ignore"]], "dispute"], S2);
    invalid([[[COR(E20, F20, self(sel(SS))), "ignore"]], "dispute"]);
    // p.ref is the pointer's own Ref.
    assert.deepEqual(rulePair(plan([[[COR(E20, F20, self(pSel("ref"))), "ignore"]], "dispute"])).endpoints, []);
  });

  test("F on row.sourceSigners and on row.pair.sourceSigners in a G with its own pair field adds no endpoint", () => {
    const GP: ParameterDeclaration[] = [["GP", "relation", T_SET(recordT(["pair", recordT([SS, KEYS_T])], [SS, KEYS_T]))], ["ks", "value", KEYS_T]];
    for (const F of [sel(SS), field(sel("pair"), SS)]) {
      assert.deepEqual(rulePair(plan([[[COR(param("ks"), F, self(gSel(SS)), ["GP"]), "ignore"]], "dispute"], GP)).endpoints, []);
    }
    assert.deepEqual(rulePair(plan([[[COR(param("ks"), sel(SS), self(field(gSel("pair"), SS)), ["GP"]), "ignore"]], "dispute"], GP)).endpoints, []);
  });

  test("a later selection fixes an earlier whole-pair equality in either test order; without it the key types differ", () => {
    const GW: ParameterDeclaration[] = [["GW", "relation", T_SET(recordT(["w", recordT(["source", refTy], [SS, KEYS_T], ["target", refTy])]))]];
    const whole = COR(field(rowS, "pair"), sel("w"), lit(TRUE), ["GW"]);
    const later = self(sel(SS));
    assert.deepEqual(rulePair(plan([[[whole, "ignore"], [later, "ignore"]], "dispute"], GW)).endpoints, [SS]);
    assert.deepEqual(rulePair(plan([[[later, "ignore"], [whole, "ignore"]], "dispute"], GW)).endpoints, [SS]);
    invalid([[[whole, "ignore"]], "dispute"], GW);
  });

  test("missing, wrong-kind and wrong-type operands, malformed arrays, unequal keys and non-Bool predicates are invalid; a two-name operand defers early", () => {
    const decls: ParameterDeclaration[] = [...DECLS, ["V", "value", G_TY]];
    for (const A of [["nope"], ["K"], ["V"], [], [5], "grants", ["grants", "rows", "x"], ["", "rows"], ["grants", ""], [["grants"]]]) {
      invalid([[[COR(E20, F20, lit(TRUE), A), "ignore"]], "dispute"], decls, JSON.stringify(A));
    }
    // Two valid nonempty names stay deferred, before any later fault and even after an earlier type fault.
    deferred([[[COR(E20, F20, lit(num(1n)), ["grants", "rows"]), "ignore"]], "dispute"]);
    deferred([[[eq(lit(TRUE), lit(num(1n))), "ignore"], [COR(E20, F20, lit(TRUE), ["prior", "rows"]), "ignore"]], "dispute"]);
    invalid([[[["correlate", ["grants"], E20, F20], "ignore"]], "dispute"]);
    invalid([[[["correlate", ["grants"], E20, F20, lit(TRUE), lit(TRUE)], "ignore"]], "dispute"]);
    const hole = ["correlate", ["grants"], E20, F20, lit(TRUE)];
    delete hole[3];
    invalid([[[hole, "ignore"]], "dispute"], DECLS, "a hole");
    invalid([[[COR(E20, sel("target"), lit(TRUE)), "ignore"]], "dispute"], DECLS, "Option(Ref) against Ref");
    invalid([[[COR(E20, F20, gSel("ref")), "ignore"]], "dispute"], DECLS, "a Ref predicate");
    invalid([[[COR(sel("source"), sel("ref"), lit(TRUE)), "ignore"]], "dispute"], DECLS, "E sees {p, pair}, not the pair");
    invalid([[[COR(E20, field(rowS, "g"), lit(TRUE)), "ignore"]], "dispute"], DECLS, "F sees the grant itself");
    invalid([[[COR(E20, F20, eq(sel("ref"), pairSel("source"))), "ignore"]], "dispute"], DECLS, "the predicate sees {g, p, pair}");
    invalid([[[COR(param("grants"), F20, lit(TRUE)), "ignore"]], "dispute"]);
    // correlate is no expression outside a rule.
    assert.deepEqual(checkExpression(CORR20, recordT(["source", refTy], ["target", refTy]), DECLS), { ok: false, reason: "invalid-program" });
    assert.deepEqual(checkOperation(["where", ["grants"], CORR20], DECLS), { ok: false, reason: "invalid-program" });
  });

  test("no correction form inside any argument of correlate, nor correlate inside any argument of another form", () => {
    const forms = [matchingOf(lit(TRUE)), pointerOf(lit(TRUE)), EX19, CORR20];
    for (const form of forms) {
      invalid([[[COR(form, lit(TRUE), lit(TRUE)), "ignore"]], "dispute"]);
      invalid([[[COR(lit(TRUE), form, lit(TRUE)), "ignore"]], "dispute"]);
      invalid([[[COR(E20, F20, form), "ignore"]], "dispute"]);
      invalid([[[COR(E20, F20, ["if", lit(TRUE), lit(TRUE), form]), "ignore"]], "dispute"], DECLS, "even in an unused arm");
    }
    invalid([[[matchingOf(CORR20), "ignore"]], "dispute"]);
    invalid([[[pointerOf(CORR20), "ignore"]], "dispute"]);
    invalid([[[EX(CORR20, lit(TRUE), lit(TRUE)), "ignore"]], "dispute"]);
    invalid([[[EX(lit(TRUE), CORR20, lit(TRUE)), "ignore"]], "dispute"]);
    invalid([[[EX(sel("source"), sel("ref"), CORR20), "ignore"]], "dispute"]);
  });

  test("an outer binder is reserved and unreadable in each argument; disjoint arguments may reuse a name", () => {
    const someA = lit(make(option(refTy), { kind: "some", value: refT(a) }));
    const outer = (inner: unknown) => caseOf(someA, lit(FALSE), "x", inner);
    const rebind = (absent: unknown, body: unknown) => caseOf(someA, absent, "x", body);
    invalid([[[outer(COR(some(local("x")), F20, lit(TRUE))), "ignore"]], "dispute"], DECLS, "capture in E");
    invalid([[[outer(COR(E20, some(local("x")), lit(TRUE))), "ignore"]], "dispute"], DECLS, "capture in F");
    invalid([[[outer(COR(E20, F20, eq(local("x"), gSel("ref")))), "ignore"]], "dispute"], DECLS, "capture in the predicate");
    invalid([[[outer(COR(rebind(E20, some(local("x"))), F20, lit(TRUE))), "ignore"]], "dispute"], DECLS, "shadow in E");
    invalid([[[outer(COR(E20, rebind(F20, some(local("x"))), lit(TRUE))), "ignore"]], "dispute"], DECLS, "shadow in F");
    invalid([[[outer(COR(E20, F20, rebind(lit(FALSE), lit(TRUE)))), "ignore"]], "dispute"], DECLS, "shadow in the predicate");
    invalid([[[COR(caseOf(someA, E20, "grants", some(local("grants"))), F20, lit(TRUE)), "ignore"]], "dispute"], DECLS, "a parameter name");
    // y in all three arguments, and x read outside the form in the Some arm, which executes. Every key is Some(a),
    // so each of a's four source rows meets the whole relation; three grants have ref a.
    const y = (absent: unknown) => caseOf(someA, absent, "y", some(local("y")));
    const yp = caseOf(someA, lit(FALSE), "y", eq(local("y"), gSel("ref")));
    const p = plan([[[outer(and(eq(local("x"), sel("source")), COR(y(E20), y(F20), yp))), "ignore"]], "dispute"]);
    const af = supplied("a>f");
    const j = judgeWithSource(bindAll(p), af.pair, af.group, sourceOf("a"));
    assert.deepEqual(inspectJudgment(j).tests, [true]);
    assert.deepEqual(judgmentCorrelatePointer(j, 0, 0, 2), { key: judgmentCorrelatePointer(j, 0, 0, 2).key, group: [0, 1, 2, 3, 4, 5, 6], hits: [2, 3, 4] });
    assert.equal(judgmentCorrelate(j, 0, 0)!.combinations.length, 12);
  });
});

describe("misuse and inspection", () => {
  test("mutating correlate syntax after checking changes nothing", () => {
    const A = ["grants"];
    const co: unknown[] = ["correlate", A, E20, F20, PRED20];
    const p = plan([[[co, "suppress"]], "dispute"]);
    const af = supplied("a>f");
    const before = correlatedOf(judgeWithSource(bindAll(p), af.pair, af.group, sourceOf("a")));
    co[2] = some(pairSel("source"));
    A[0] = "K";
    assert.deepEqual(correlatedOf(judgeWithSource(bindAll(p), af.pair, af.group, sourceOf("a"))), before);
  });

  test("cycles through correlate are invalid", () => {
    const loop: unknown[] = ["correlate", ["grants"], null, F20, lit(TRUE)];
    loop[2] = loop;
    invalid([[[loop, "ignore"]], "dispute"]);
    const inner: unknown[] = ["not", null];
    const outer = COR(E20, F20, inner);
    inner[1] = outer;
    invalid([[[outer, "ignore"]], "dispute"]);
  });

  test("a later test finds both grants on the last source row after an earlier site misses", () => {
    const p = plan([[[pointerOf(lit(FALSE)), "ignore"], [CORR20, "suppress"]], "dispute"]);
    const af = supplied("a>f");
    const j = judgeWithSource(bindAll(p, "quotes"), af.pair, af.group, sourceOf("a"));
    assert.equal(inspectJudgment(j).winner, 1);
    assert.deepEqual(judgmentSite(j, 0, 0).witnesses, []);
    assert.deepEqual(judgmentSite(j, 1, 0).witnesses, [3]);
    assert.deepEqual(judgmentCorrelate(j, 1, 0)!.combinations, [[3, 3], [3, 4]]);
  });

  test("forged handles, bad positions, wrong kinds and fresh inspection copies", () => {
    const af = supplied("a>f");
    const j = judgeWithSource(RULE_USES, af.pair, af.group, sourceOf("a"));
    for (const fn of [() => judgmentCorrelate({} as RuleJudgment, 0, 0),
      () => judgmentCorrelatePointer({} as RuleJudgment, 0, 0, 0), () => judgmentCorrelateRow({} as RuleJudgment, 0, 0, 0)]) {
      assert.throws(fn, TypeError);
    }
    for (const [t, s] of [[1, 0], [0, 1], [-1, 0], [0.5, 0]]) assert.throws(() => judgmentCorrelate(j, t!, s!), RangeError, `${t},${s}`);
    for (const i of [4, -1, 1.5, NaN]) assert.throws(() => judgmentCorrelatePointer(j, 0, 0, i), RangeError, String(i));
    for (const p of [7, -1, 1.5, NaN]) assert.throws(() => judgmentCorrelateRow(j, 0, 0, p), RangeError, String(p));
    const x = judgmentCorrelate(j, 0, 0)!;
    x.combinations.push([9, 9]);
    x.combinations[0]![1] = 99;
    const y = judgmentCorrelatePointer(j, 0, 0, 0);
    y.group.push(99);
    y.hits.length = 0;
    assert.deepEqual(correlatedOf(j), expectedOf("a>f", "uses"));
    assert.notEqual(judgmentCorrelatePointer(j, 0, 0, 0).key, judgmentCorrelatePointer(j, 0, 0, 0).key, "a fresh key Value each time");
    assert.equal(bytesOf(judgmentCorrelatePointer(j, 0, 0, 2).key), optRefHex(null), "the None key of a miss");
    assert.equal(judgmentSource(j), x.source);
    assert.equal(inspectSource(x.source).count, 4);
  });

  test("changed bindings on one plan; repeated calls keep fresh allowances", () => {
    const af = supplied("a>f"), bf = supplied("b>f");
    // Bound to J: at a → f grants 2 and 3 for both uses pointers; at b → f grant 1.
    const withJ = bind20("uses", G, J);
    assert.deepEqual(judgmentCorrelate(judgeWithSource(withJ, af.pair, af.group, sourceOf("a")), 0, 0)!.combinations, [[0, 2], [0, 3], [1, 2], [1, 3]]);
    assert.deepEqual(judgmentCorrelate(judgeWithSource(withJ, bf.pair, bf.group, sourceOf("b")), 0, 0)!.combinations, []);
    assert.deepEqual(judgmentCorrelate(judgeWithSource(bind20("quotes", G, J), bf.pair, bf.group, sourceOf("b")), 0, 0)!.combinations, [[0, 1]]);
    judgeWithSource(RULE_USES, af.pair, af.group, sourceOf("a"));
    judgeWithSource(RULE_USES, af.pair, af.group, sourceOf("a"));
    assert.throws(() => judgeWithSource(RULE_USES, af.pair, af.group, sourceOf("a"), { steps: 100 }), ExecutionLimit);
  });
});

describe("work and limits", () => {
  test("keys and combinations share one allowance of steps and arithmetic", () => {
    const NT = T_SET(recordT(["k", { kind: "number" }]));
    const rel = make(NT, [[["k", { kind: "number", numerator: 1n, denominator: 1n }]], [["k", { kind: "number", numerator: 2n, denominator: 1n }]]]);
    const one = lit(num(1n));
    const p = plan([[[COR(["add", one, one], ["add", sel("k"), lit(num(0n))], eq(["add", one, one], gSel("k")), ["N"]), "ignore"]], "dispute"],
      [["N", "relation", NT]]);
    const rule = bindTo(p, [["N", rel]]);
    const ca = supplied("c>a");
    const run = (limits: Limits) => {
      const j = judgeWithSource(rule, ca.pair, ca.group, sourceOf("c"), limits);
      return { j };
    };
    const { j } = run({});
    assert.deepEqual(judgmentCorrelate(j, 0, 0)!.combinations, [[0, 1], [1, 1]]);
    for (const l of [{ steps: 15 }, { arithmetic: 50 }]) assert.throws(() => run(l), ExecutionLimit, JSON.stringify(l));
    assert.throws(() => judgeWithSource(rule, ca.pair, ca.group, sourceOf("c"), { arithmetic: 47 }), ExecutionLimit);
  });

  test("128 levels through E and the predicate fit and 129 stop", () => {
    const nots = (k: number, x: unknown): unknown => (k === 0 ? x : not(nots(k - 1, x)));
    // correlate at level 1, each argument root at 2: 126 nots put the literal at 128.
    for (const [E, F] of [[nots(126, lit(TRUE)), lit(TRUE)], [lit(TRUE), nots(126, lit(TRUE))]]) plan([[[COR(E, F, lit(TRUE)), "ignore"]], "dispute"]);
    for (const [E, F] of [[nots(127, lit(TRUE)), lit(TRUE)], [lit(TRUE), nots(127, lit(TRUE))]]) {
      assert.throws(() => checkRule([[[COR(E, F, lit(TRUE)), "ignore"]], "dispute"], DECLS), ExecutionLimit);
    }
    plan([[[COR(E20, F20, nots(126, lit(TRUE))), "ignore"]], "dispute"]);
    assert.throws(() => checkRule([[[COR(E20, F20, nots(127, lit(TRUE))), "ignore"]], "dispute"], DECLS), ExecutionLimit);
  });

  /** n rows {k} with k = 0..n − 1, a source of q pointers at x, and a constant empty-record key on both sides. */
  function product(n: number, q: number, predicate: Value) {
    const NT = T_SET(recordT(["k", { kind: "number" }]));
    const rel = make(NT, Array.from({ length: n }, (_, i) => [["k", { kind: "number", numerator: BigInt(i), denominator: 1n }]]));
    const rule = bindTo(plan([[[COR(["record", []], ["record", []], lit(predicate), ["N"]), "ignore"]], "dispute"], [["N", "relation", NT]]), [["N", rel]]);
    const x = sha("78"), y = sha("79");
    const ptr = (pos: number) => [["context", { kind: "none" }], ["position", { kind: "number", numerator: BigInt(pos), denominator: 1n }], ["ref", refT(x)],
      ["role", { kind: "text", value: "uses" }], ["target", refT(y)]];
    const source = prepareSource(make(refTy, refT(x)), make(SOURCE_TY, Array.from({ length: q }, (_, i) => [["key", [["ref", refT(x)]]], ["value", ptr(i)]])));
    const pair = make(recordT(["source", refTy], ["target", refTy]), [["source", refT(x)], ["target", refT(y)]]);
    return { rule, source, pair, group: [make(POINTER_TY, ptr(0))] };
  }

  test("a modest constant-key product: 16 pointers by 32 grants, all hits and then none; a lowered step limit stops inside it", () => {
    for (const [value, hits] of [[TRUE, 512], [FALSE, 0]] as const) {
      const w = product(32, 16, value);
      const j = judgeWithSource(w.rule, w.pair, w.group, w.source);
      assert.equal(judgmentCorrelate(j, 0, 0)!.combinations.length, hits);
      // Steps: 16 E, 32 F, 512 predicates, one leaf = 561. Comparisons: 32 equal keys merge left runs whole, 16 per level
      // over 5 levels = 80, then 31 grouping and 16 lookups of one comparison: 127, each one component.
      assert.equal(judgmentCorrelatePointer(j, 0, 0, 15).group.length, 32);
      assert.deepEqual(judgmentSite(j, 0, 0).witnesses, hits > 0 ? Array.from({ length: 16 }, (_, i) => i) : []);
    }
    const w = product(32, 16, TRUE);
    assert.throws(() => judgeWithSource(w.rule, w.pair, w.group, w.source, { steps: 300 }), ExecutionLimit);
  });
});
