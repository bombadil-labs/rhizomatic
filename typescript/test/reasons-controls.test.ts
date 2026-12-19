// Slice 3.55 (docs/alg2/3-55-rule-items.md), evidence 3: a supplied judgment and both program paths.
// Every expected item, decision and output is derived in the comment before each test from
// discovery §§8, 16 and 18–20, chapter 08 §§3–6 and the hand model of ./reasons-fixture.ts, never
// from the witness. These private controls are recorded for the Rust export:
//
// 1. A supplied judgment (judgeWithSource) at a → f under uses with K, the seven grants of discovery
//    §19 and a pair that selects targetSigners = {K}. Test 0 is member(true, {M1, M2}) with two
//    equal matching forms whose predicate is checks(case(Some(p.role), false, r, r = role), K ∈
//    pair.targetSigners): members 0 and 1 (uses) give [true, true], member 2 (quotes) [false, true].
//    Test 1 is §20's correlate form, a predicate without constructors (count 0 at every opened
//    combination). With targetSigners = {} every member gives [x, false]: test 0 fails and test 1
//    wins. With an empty source for b → f, C has no row i and F still opens every grant.
// 2. The other-arm control (§34): the Set at [2, 2] holds the site Bools M, P, X. Under uses and K:
//    a → f and c → a [true, true, true], b → f [false, false, false], c → b and d → c
//    [true, true, false]. Decisions: a → f suppress (not effective: c stands and suppresses a),
//    b → f dispute (effective), c → a suppress (effective), c → b and d → c ignore (never
//    effective). d is unreached; survivors {f}; causes for f, a, b and c only: f disputed by b, a
//    suppressed by c. Requests: the 28 of §22 less the four incoming at d: 24 and 48 proofs.
// 3. Empty grants: both indexes are empty. Every key E still opens; no j exists; every decision
//    disputes (no hit at C, the else arm at test 1).
// 4. An unused earlier value parameter A (Text, named before K): the root Basis omits it, so the
//    calculation binds the rule sparsely with a hole at A; every inspection equals the full case.
// 5. One child called twice: judge runs Reasons in its own slot v = u. one passes all seven grants,
//    two omits grant 3, so grant 6 moves to position 5. At c → b, one's (0,6) and two's (0,5) give
//    [true, false, true, true]; alternating queries never mix the instances.
// 6. An empty source on the calculation: R's pointers(b) answer loses its one row in the claimed
//    Basis (entry 24). In (R,L) the first pair is b → f: its C has no row, F opens every grant (the
//    index is built after the empty loop) and X keeps its group {1}. Its decision stays dispute.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { runCalls } from "../src/calls.ts";
import {
  calculationCorrection, calculationCorrelate, calculationDecision, calculationPair, calculationSiteItems, calculationTestItems,
} from "../src/calculation.ts";
import { encodeObservation, projectResult, resultBytes } from "../src/result.ts";
import { correctionJudgment } from "../src/correct.ts";
import { runCall, runCandidate, runCorrection, runResults, type ProgramRun } from "../src/program.ts";
import {
  bindRule, checkRule, encodeValue, inspectRule, judgeWithSource, judgmentSiteItems, judgmentTestItems, makeValue, prepareSource, ValueWork,
  type BoundRule, type ParameterDeclaration, type RuleJudgment, type SourcePointers, type Value, type ValueInput, type ValueType,
} from "../src/value.ts";
import { calculated, stage } from "./calculation-fixture.ts";
import { graphOf, refusal } from "./restrictions-helpers.ts";
import { arrayItems, evaluationOf, expectedSpec, retain, textOf, valueOf } from "./retain-fixture.ts";
import { selectionOf } from "./root-fixture.ts";
import { arg, call, iface, imp, port, src } from "./calls-fixture.ts";
import { decl, opd, program, X } from "./policy-fixture.ts";
import { causesHex, decisionsHex, L0, qIn, R0, SPEC, survivorsHex, tg } from "./rows-fixture.ts";
import {
  accordInputs, accordRun, accordTable, accordUses, ar, argHexes, bs, claimOfItems, G_T, grantsHex, hex, I_T, itemsOf, J, K, PARAM_NAMES, PARAMS, REF,
  sha, slotOf, storesOf, T_T, tx, unhex, verifyAccord, type AccordRun,
} from "./accord-fixture.ts";
import { accord } from "./accord-fixture.ts";
import { OTHER_ARM, REASONS, REASONS_RULE, reasonsModel, type ReasonsRun } from "./reasons-fixture.ts";
import { calculationRuleSide, checkSide, enc, inModelOrder, opened, pairLetters, runRuleSide } from "./reasons-sides.ts";

const ranOf = (o: AccordRun): ProgramRun => {
  const p = accordRun(o);
  assert.ok(p.r.outcome.ok, refusal(p.r.outcome));
  return p.r.outcome.run;
};
const bothSides = (o: ReasonsRun, program: string, children: string[] = []) => {
  const p = accordRun({ ...o, program, children });
  assert.ok(p.r.outcome.ok, refusal(p.r.outcome));
  const x = itemsOf(p);
  return { run: p.r.outcome.run, x, calc: calculated(x.basis, graphOf(program, children)) };
};

// ---------------------------------------------------------------------------------------------
// 1. A supplied judgment

const key: ValueType = { kind: "key" };
const refTy: ValueType = { kind: "ref" };
const textTy: ValueType = { kind: "text" };
const bool: ValueType = { kind: "bool" };
const setOf = (of: ValueType): ValueType => ({ kind: "set", of });
const recordT = (...fields: [string, ValueType][]): ValueType => ({ kind: "record", fields });
const optionOf = (of: ValueType): ValueType => ({ kind: "option", of });
function make(type: ValueType, input: unknown): Value {
  const r = makeValue(type, input as ValueInput, new ValueWork());
  assert.ok(r.ok, "fixture value");
  return r.value;
}
const refIn = (h: string) => ({ kind: "ref", address: unhex(h) });
const TRUE = make(bool, { kind: "bool", value: true });
const FALSE = make(bool, { kind: "bool", value: false });
const lit = (v: Value) => ["literal", v];
const f2 = (a: string, b: string) => ["field", ["field", ["row"], a], b];
const G_ROW: ValueType = recordT(["ref", refTy], ["sourceSigners", setOf(key)], ["target", refTy]);
const G_ROWS: [string, string[], string][] = [
  [REF.f!, [K], REF.d!], [REF.b!, [J], REF.f!], [REF.a!, [J], REF.f!], [REF.a!, [J, K], REF.f!], [REF.a!, [K], REF.f!], [REF.c!, [J], REF.b!], [REF.c!, [K], REF.a!],
];
const GRANTS = make(setOf(G_ROW), G_ROWS.map(([r, ks, t]) => [["ref", refIn(r)], ["sourceSigners", ks.map((k) => ({ kind: "key", key: unhex(k) }))], ["target", refIn(t)]]));
const DECLS: ParameterDeclaration[] = [["K", "value", key], ["grants", "relation", setOf(G_ROW)], ["role", "value", textTy]];
const MPRED = ["not", ["member", lit(FALSE), ["set", bool, [
  ["case", ["some", f2("p", "role")], lit(FALSE), "r", ["eq", ["local", "r"], ["param", "role"]]],
  ["member", ["param", "K"], f2("pair", "targetSigners")],
]]]];
const E20 = ["extract", 6, f2("p", "target")];
const F20 = ["some", ["field", ["row"], "target"]];
const PRED20 = ["and", ["eq", f2("g", "ref"), f2("pair", "source")], ["and", ["eq", f2("g", "target"), f2("pair", "target")],
  ["and", ["eq", f2("p", "role"), ["param", "role"]], ["member", ["param", "K"], f2("g", "sourceSigners")]]]];
const SUPPLIED_RULE = [[
  [["member", lit(TRUE), ["set", bool, [["matching", MPRED], ["matching", MPRED]]]], "suppress"],
  [["correlate", ["grants"], E20, F20, PRED20], "dispute"],
], "ignore"];
const POINTER_TY: ValueType = recordT(["context", optionOf(textTy)], ["position", { kind: "number" }], ["ref", refTy], ["role", textTy], ["target", { kind: "target" }]);
const pointerIn = (letter: string, pos: number) => {
  const [role, tgt, ctx] = SPEC[letter]!.pointers[pos]!;
  const target = Object.keys(REF).find((k) => tg.ref(REF[k]!) === tgt);
  return [["context", ctx === null ? { kind: "none" } : { kind: "some", value: { kind: "text", value: ctx } }],
    ["position", { kind: "number", numerator: BigInt(pos), denominator: 1n }], ["ref", refIn(REF[letter]!)], ["role", { kind: "text", value: role }],
    ["target", target === undefined ? { kind: "occurrence", address: unhex(REF.f!), position: 0n } : refIn(REF[target]!)]];
};
const SOURCE_TY: ValueType = setOf(recordT(["key", recordT(["ref", refTy])], ["value", POINTER_TY]));
const sourceOf = (letter: string, positions: readonly number[]): SourcePointers =>
  prepareSource(make(refTy, refIn(REF[letter]!)), make(SOURCE_TY, positions.map((p) => [["key", [["ref", refIn(REF[letter]!)]]], ["value", pointerIn(letter, p)]])));
const PAIR_TY = recordT(["source", refTy], ["target", refTy], ["targetSigners", setOf(key)]);
const pairOf = (s: string, t: string, signers: string[]) =>
  make(PAIR_TY, [["source", refIn(REF[s]!)], ["target", refIn(REF[t]!)], ["targetSigners", signers.map((k) => ({ kind: "key", key: unhex(k) }))]]);
function supplied(signers: string[], s = "a", members: number[] = [0, 1, 2], source: readonly number[] = [0, 1, 2, 3]): RuleJudgment {
  const c = checkRule(SUPPLIED_RULE, DECLS);
  assert.ok(c.ok);
  const b = bindRule(c.plan, [["K", make(key, { kind: "key", key: unhex(K) })], ["grants", GRANTS], ["role", make(textTy, { kind: "text", value: "uses" })]]);
  assert.ok(b.ok);
  const group = members.map((m) => make(POINTER_TY, pointerIn(s, m)));
  return judgeWithSource(b.rule as BoundRule, pairOf(s, "f", signers), group, sourceOf(s, source));
}

describe("control 1: a supplied judgment with an endpoint field, a local case binder and equal sibling sites", () => {
  test("targetSigners {K}: both equal sites give each member's Set; test 0's Set at [2] links both items to true; test 1's predicate has no constructor", () => {
    const j = supplied([K]);
    for (const site of [0, 1]) {
      const m0 = judgmentSiteItems(j, 0, site, "predicate", [0])!;
      assert.deepEqual([m0.ruleSite, m0.form, m0.count, m0.site(0).path, m0.site(0).elements, m0.items(0, 0)], [site, "matching", 1, [1, 2], 1, [0, 1]]);
      const m2 = judgmentSiteItems(j, 0, site, "predicate", [2])!;
      assert.deepEqual([m2.site(0).elements, m2.elements(0)], [2, [0, 1]], "quotes: the case arm runs and gives false");
    }
    const t0 = judgmentTestItems(j, 0);
    assert.deepEqual([t0.site(0).path, t0.site(0).items, t0.site(0).elements, t0.items(0, 0)], [[2], 2, 1, [0, 1]]);
    // The correlate predicate of §20 has no List or Set: a root with zero sites, not a skipped arm.
    const p = judgmentSiteItems(j, 1, 0, "predicate", [0, 3])!;
    assert.deepEqual([p.count, p.form, p.coordinates()], [0, "correlate", [0, 3]]);
    assert.equal(judgmentSiteItems(j, 1, 0, "predicate", [2, 3]), null, "an Occurrence row has no group");
  });
  test("targetSigners {}: every member's Set holds false; test 0 fails though both sites ran; an empty source keeps F", () => {
    const j = supplied([]);
    const m0 = judgmentSiteItems(j, 0, 0, "predicate", [0])!;
    assert.deepEqual([m0.site(0).elements, m0.elements(0)], [2, [1, 0]]);
    const t0 = judgmentTestItems(j, 0);
    assert.deepEqual([t0.site(0).elements, t0.elements(0)], [1, [0, 0]]);
    // b → f with an empty source: no row i exists; every grant's F still opens.
    const e = supplied([K], "b", [0], []);
    assert.throws(() => judgmentSiteItems(e, 1, 0, "E", [0]), RangeError);
    assert.throws(() => judgmentSiteItems(e, 1, 0, "predicate", [0, 1]), RangeError);
    for (let g = 0; g < 7; g += 1) {
      const F = judgmentSiteItems(e, 1, 0, "F", [g])!;
      assert.deepEqual([F.count, F.coordinates()], [0, [g]], "F = some(row.target): no constructor");
    }
  });
});

// ---------------------------------------------------------------------------------------------
// 2. The other arm

describe("control 2: the other arm of test 1 (§34)", () => {
  test("every root on both paths; the Set at [2, 2] holds the three actual site results, mixed included", () => {
    const o: ReasonsRun = { arm: "yes", program: OTHER_ARM };
    const m = reasonsModel(o);
    assert.deepEqual(m.map((p) => p.sites.slice(1)), [[true, true, true], [false, false, false], [true, true, true], [true, true, false], [true, true, false]]);
    assert.deepEqual(m.map((p) => p.disposition), ["suppress", "dispute", "suppress", "ignore", "ignore"]);
    const { run, calc } = bothSides(o, OTHER_ARM);
    const a = checkSide(runRuleSide(run), m, { arm: "yes" });
    assert.deepEqual(checkSide(calculationRuleSide(calc), m, { arm: "yes" }), a);
    // c → a: three true items even after test 0 won.
    for (const side of [runRuleSide(run), calculationRuleSide(calc)]) {
      const [ca, cb] = [inModelOrder(side, m)[2]!, inModelOrder(side, m)[3]!];
      assert.deepEqual([ca.winner, ca.tests], [0, [true, true]]);
      assert.deepEqual([ca.test(1).items(0, 0), ca.test(1).elements(0)], [[0, 1, 2], [0, 0, 0]]);
      assert.deepEqual([cb.winner, cb.test(1).elements(0)], [1, [1, 1, 0]]);
    }
  });
  test("the changed decisions, standing, causes and requests: d unreached, 24 entries and 48 authentications", () => {
    const { run, x, calc } = bothSides({ arm: "yes" }, OTHER_ARM);
    const { a, b, c, d, f } = REF as Record<string, string>;
    const outputs = [runResults(run)[0]!.value, runCandidate(run, 0).value, runCandidate(run, 1).value].map((v) => hex(encodeValue(v).bytes));
    // causes in typed order: by disputes, then suppressors, then target (b and c have both empty).
    const causeRows: [string, string[], string[]][] = [[b!, [], []], [c!, [], []], [a!, [c!], []], [f!, [], [b!]]];
    const empties = causeRows.slice(0, 2).sort((x, y) => Buffer.compare(unhex(x[0]), unhex(y[0])));
    const decisionRows: [string, string, string, boolean][] = [
      [b!, f!, "dispute", true], [c!, b!, "ignore", false], [d!, c!, "ignore", false], [a!, f!, "suppress", false], [c!, a!, "suppress", true],
    ];
    const sortD = [...decisionRows].sort((x, y) => Buffer.compare(Buffer.from(x[2]), Buffer.from(y[2])) || Number(x[3]) - Number(y[3]) ||
      Buffer.compare(unhex(x[0]), unhex(y[0])) || Buffer.compare(unhex(x[1]), unhex(y[1])));
    assert.deepEqual(outputs, [survivorsHex([f!]), causesHex([...empties, causeRows[2]!, causeRows[3]!]), decisionsHex(sortD)]);
    const k = calculationCorrection(calc, 0);
    assert.deepEqual([k.reached, k.visits, k.pairs], [4, 4, 5]);
    const ev = arrayItems(x.evaluation);
    assert.deepEqual([arrayItems(ev[6]!).length, arrayItems(ev[7]!).length], [24, 48]);
    const atD = [L0, R0].flatMap((h) => ["quotes", "uses"].map((role) => qIn(h, role, d!)));
    const uses = accordUses().filter((u) => !atD.includes(u.q));
    assert.equal(x.evaluation, evaluationOf(expectedSpec({ invocation: sha(x.invocation), revisions: [["L", "01"], ["R", "01"]], uses })));
    assert.equal(verifyAccord(claimOfItems(x), { program: OTHER_ARM }).r.ok, true);
    // Judging d → c still read pointers(d) in both stores.
    const pr = calculationPair(calc, 0, calculationDecision(calc, 0, sortD.findIndex((r) => r[0] === d)));
    assert.deepEqual(pairLetters(pr.pair), ["d", "c"]);
    assert.notEqual(pr.sourceRead, null);
  });
});

// ---------------------------------------------------------------------------------------------
// 3. Empty grants

describe("control 3: empty grants", () => {
  test("both indexes are empty: E opens, no F or predicate coordinate exists; every pair disputes", () => {
    const o: ReasonsRun = { grants: [] };
    const m = reasonsModel(o);
    assert.deepEqual(m.map((p) => p.disposition), ["dispute", "dispute", "dispute", "dispute", "dispute"]);
    const { run, calc } = bothSides(o, REASONS);
    for (const side of [runRuleSide(run), calculationRuleSide(calc)]) {
      for (const x of inModelOrder(side, m)) {
        assert.equal(x.grants, 0);
        for (let i = 0; i < x.sources; i += 1) assert.equal(x.site(0, 0, "E", [i])!.site(0).elements, 1);
        assert.equal(x.site(1, 2, "E", [])!.site(0).elements, 1);
        assert.throws(() => x.site(0, 0, "F", [0]), RangeError);
        assert.throws(() => x.site(1, 2, "F", [0]), RangeError);
        assert.throws(() => x.site(1, 2, "predicate", [0]), RangeError);
        if (x.sources > 0) assert.throws(() => x.site(0, 0, "predicate", [0, 0]), RangeError);
      }
      assert.equal(checkSide(side, m).length > 0, true);
    }
  });
});

// ---------------------------------------------------------------------------------------------
// 4. An earlier hole in the value bindings

describe("control 4: an unused earlier value parameter is a hole of the sparse calculation", () => {
  test("A (Text) precedes K by name; the Basis omits it; every inspection matches the full case on both paths", () => {
    const params = [...PARAMS(), decl.param("A", "value", "02")];
    const holed = accord({ rule: REASONS_RULE(), params });
    const args = [...argHexes(), ar("02", tx("unused"))];
    const inputs = { ...accordInputs({ program: holed }), args: () => [...PARAM_NAMES, "A"].map((name, i) => [name, valueOf(args[i]!)] as const) };
    const p = retain(inputs);
    assert.ok(p.r.outcome.ok, refusal(p.r.outcome));
    const x = itemsOf(p);
    const basisArgs = arrayItems(arrayItems(x.basis)[6]!).map((e) => arrayItems(e)[0]);
    assert.deepEqual(basisArgs, ["00", "01", "02", "03", "04"], "A (ordinal 5) is absent");
    const m = reasonsModel();
    const calc = calculated(x.basis, graphOf(holed, []));
    // The rule declares A, K and role in name order; the calculation binds K and role alone.
    const k = calculationCorrection(calc, 0);
    assert.deepEqual(inspectRule(k.rule).parameters, ["A", "K", "role"]);
    assert.deepEqual(k.parameters.map(([name]) => name), ["K", "role"]);
    const a = checkSide(runRuleSide(p.r.outcome.run), m);
    assert.deepEqual(checkSide(calculationRuleSide(calc), m), a);
  });
});

// ---------------------------------------------------------------------------------------------
// 5. One child called with different grants

const JUDGE = program({
  params: PARAMS(), slots: [decl.slot("v")],
  instructions: [decl.ins("fix", ar(tx("correct"), opd("D"), tx("v"), opd("roles"), tx("v"), tx("v"), REASONS_RULE()))],
  outputs: [decl.out("survivors", I_T, opd("fix", "survivors"))],
});
const judgeCall = (grants: string) => call("judge",
  [arg("D", "relation", opd("D")), arg("roles", "relation", opd("roles")), arg("grants", "relation", opd(grants)), arg("K", "value", X.param("K")),
    arg("role", "value", X.param("role"))], [src("v", "u")], ["survivors"]);
const TWICE = program({
  params: [...PARAMS(), decl.param("some", "relation", G_T)], slots: [decl.slot("u")],
  imports: [imp("judge", sha(JUDGE), iface(PARAMS(), [decl.slot("v")], [port("survivors", I_T)]))],
  instructions: [decl.ins("one", judgeCall("grants")), decl.ins("two", judgeCall("some"))],
  outputs: [decl.out("one", I_T, opd("one", "survivors")), decl.out("two", I_T, opd("two", "survivors"))],
});

describe("control 5: one child called with different grants", () => {
  test("alternating queries on the two instances: one's (0,6) and two's (0,5) at c → b both fail at targetOK; positions stay apart", () => {
    const SOME = [0, 1, 2, 4, 5, 6];
    const recipient = {
      ...accordInputs(), selection: () => selectionOf(TWICE, [JUDGE]),
      args: () => [...PARAM_NAMES.map((nm, i) => [nm, valueOf(argHexes()[i]!)] as const), ["some", valueOf(grantsHex(SOME))] as const],
      answers: ["one", "two"], candidates: [],
    };
    const p = retain(recipient);
    assert.ok(p.r.outcome.ok, refusal(p.r.outcome));
    const run = p.r.outcome.run;
    const x = itemsOf(p);
    assert.ok(verifyAccord(claimOfItems(x), {}, recipient as never).r.ok);
    const calc = calculated(x.basis, graphOf(TWICE, [JUDGE]));
    const [one, two] = [runCall(run, 0, 0), runCall(run, 0, 1)];
    assert.ok(one.executed && two.executed);
    const sides = [
      [runRuleSide(run, one.child), runRuleSide(run, two.child)],
      [calculationRuleSide(calc, 0), calculationRuleSide(calc, 1)],
    ] as const;
    const models = [reasonsModel(), reasonsModel({ grants: SOME })];
    for (const [s1, s2] of sides) {
      // Each instance against its own model.
      checkSide(s1, models[0]!);
      checkSide(s2, models[1]!);
      const cb1 = inModelOrder(s1, models[0]!)[3]!;
      const cb2 = inModelOrder(s2, models[1]!)[3]!;
      for (let k = 0; k < 4; k += 1) {
        const ins = k % 2 === 0 ? opened(cb1.site(0, 0, "predicate", [0, 6]), "cb1") : opened(cb2.site(0, 0, "predicate", [0, 5]), "cb2");
        assert.deepEqual([ins.coordinates(), ins.items(0, 0)], [k % 2 === 0 ? [0, 6] : [0, 5], [1]]);
      }
      assert.throws(() => cb2.site(0, 0, "predicate", [0, 6]), RangeError, "two has six grants");
      assert.equal(cb1.site(0, 0, "predicate", [0, 5]), null, "grant 5 of one names b: outside a's group");
    }
    const c0 = calculationCorrection(calc, 0);
    const c1 = calculationCorrection(calc, 1);
    assert.notEqual(c0.instance, c1.instance);
    const t = calculationTestItems(calc, 1, 3, 0);
    assert.deepEqual([t.correction, t.pair, t.instance, t.instruction], [1, 3, c1.instance, 0]);
  });
});

// ---------------------------------------------------------------------------------------------
// 6. An empty source on the calculation path

describe("control 6: an empty source union in the claimed Basis", () => {
  test("(R,L): R's pointers(b) without its row; b → f is the first pair: no C row, every F, X's group {1}; the calculation passes", () => {
    const x = itemsOf(accordRun({ S: "RL", program: REASONS }));
    const top = arrayItems(x.basis);
    const table = arrayItems(top[9]!);
    const e24 = arrayItems(table[24]!);
    assert.deepEqual([textOf(e24[0]!), textOf(e24[1]!), e24[2]], ["R", "pointers", ar(ar("0e", ar(ar(tx("ref"), "06"))), ar(bs(REF.b!)))]);
    const [type, rows] = arrayItems(e24[5]!) as [string, string];
    assert.equal(arrayItems(rows).length, 1);
    e24[5] = ar(type, ar());
    table[24] = ar(...e24);
    top[9] = ar(...table);
    const basis = ar(...top);
    const graph = graphOf(REASONS, []);
    assert.equal(stage(basis, graph), "pass");
    const calc = calculated(basis, graph);
    const pr = calculationPair(calc, 0, 0);
    assert.deepEqual([pairLetters(pr.pair), pr.disposition], [["b", "f"], "dispute"]);
    const site = calculationCorrelate(calc, 0, 0, 0, 0)!;
    assert.deepEqual([site.sources, site.size], [0, 7]);
    assert.throws(() => calculationSiteItems(calc, 0, 0, 0, 0, "E", [0]), RangeError);
    assert.throws(() => calculationSiteItems(calc, 0, 0, 1, 1, "predicate", [0]), RangeError);
    for (let g = 0; g < 7; g += 1) assert.equal(calculationSiteItems(calc, 0, 0, 0, 0, "F", [g])!.site(0).elements, 1);
    const xp = calculationSiteItems(calc, 0, 0, 1, 2, "predicate", [1])!;
    // Grant 1 is (b, {J}, f): targetOK holds, signerOK fails under K.
    assert.deepEqual(xp.elements(0), [1, 0]);
    // The member b → f (quotes) still opens.
    assert.deepEqual(calculationSiteItems(calc, 0, 0, 1, 0, "predicate", [0])!.elements(0), [0, 1]);
  });
});

// ---------------------------------------------------------------------------------------------
// 7. C and X over different relations

describe("control 7: X reads its own operand appearance", () => {
  // X reads some = grants without grant 3 (six rows: (f,K,d), (b,J,f), (a,J,f), (a,K,f), (c,J,b),
  // (c,K,a)); C still reads all seven. X's groups by source: a 2, 3; b 1; c 4, 5; d none. At c → b
  // X at 4 gives [true, false] and at 5 [false, true]. X's F has no row 6; C's F has. The decisions
  // are Reasons' (X sits in the unchosen arm).
  test("operands 2 and 3 link grants and some; each site opens rows of its own relation on both paths", () => {
    const SOME = [0, 1, 2, 4, 5, 6];
    const program = accord({ rule: REASONS_RULE({ xOver: "some" }), params: [...PARAMS(), decl.param("some", "relation", G_T)] });
    const args = [...argHexes(), grantsHex(SOME)];
    const inputs = { ...accordInputs({ program }), args: () => [...PARAM_NAMES, "some"].map((name, i) => [name, valueOf(args[i]!)] as const) };
    const p = retain(inputs);
    assert.ok(p.r.outcome.ok, refusal(p.r.outcome));
    const x = itemsOf(p);
    assert.ok(verifyAccord(claimOfItems(x), {}, inputs as never).r.ok);
    const calc = calculated(x.basis, graphOf(program, []));
    const full = reasonsModel();
    const some = reasonsModel({ grants: SOME });
    const k = calculationCorrection(calc, 0);
    assert.deepEqual(k.operands.slice(2), [{ kind: "parameter", parameter: 2 }, { kind: "parameter", parameter: 5 }]);
    for (const side of [runRuleSide(p.r.outcome.run), calculationRuleSide(calc)]) {
      inModelOrder(side, full).forEach((pair, e) => {
        assert.equal(pair.grants, 7);
        assert.deepEqual(pair.groupX(), some[e]!.groupX, `${side.name} ${pair.source} → ${pair.target}`);
        assert.ok(pair.site(0, 0, "F", [6]));
        assert.throws(() => pair.site(1, 2, "F", [6]), RangeError);
        assert.throws(() => pair.site(1, 2, "predicate", [6]), RangeError);
        some[e]!.X.forEach((ev) => assert.deepEqual(opened(pair.site(1, 2, "predicate", ev.at), "X").elements(0),
          ev.items.map((b) => [false, true].filter((y) => ev.items.includes(y)).indexOf(b))));
      });
      const cb = inModelOrder(side, full)[3]!;
      assert.deepEqual([cb.site(1, 2, "predicate", [4])!.elements(0), cb.site(1, 2, "predicate", [5])!.elements(0)], [[1, 0], [0, 1]]);
      assert.equal(enc(cb.site(1, 2, "F", [5])!.collection(0)!), enc(cb.site(1, 2, "F", [4])!.collection(0)!), "both name c");
    }
  });
});

// ---------------------------------------------------------------------------------------------
// The actual Answer and Candidates runs

describe("the actual Answer and Candidates runs give the projections of the Replay run", () => {
  test("Reasons, both slot orders", () => {
    for (const S of ["LR", "RL"] as const) {
      const o: AccordRun = { S, program: REASONS };
      const x = itemsOf(accordRun(o));
      const args = argHexes(o);
      for (const level of ["answer", "candidates"] as const) {
        const r = runCalls(selectionOf(REASONS, []), PARAM_NAMES.map((nm, i) => [nm, valueOf(args[i]!)] as const), ["keep"], ["causes", "decisions"],
          level, false, null, accordTable(storesOf(), []) as never, [["u", slotOf(S)]] as never, [], () => true);
        assert.ok(r.outcome.ok);
        const local = encodeObservation(r.outcome.observation);
        assert.equal(hex(resultBytes(level === "answer" ? projectResult(local) : local)), level === "answer" ? x.answer : x.candidates, `${S} ${level}`);
      }
    }
  });
});

export { correctionJudgment, runCorrection, ranOf, T_T };
