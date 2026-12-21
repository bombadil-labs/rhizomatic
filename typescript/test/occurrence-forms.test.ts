// Slice 3.57 (docs/alg2/3-57-occurrences.md), evidence 3: every static edit of vectors/alg2/replay.md
// §38, standalone, resolved and on empty input, with one faulty import's prefixed site; the controls of
// the brief: one Occurrence from a checked value, a literal, construction and Target extraction, the
// round trip through tag 9 and a's position 3 followed to (f,0); homonymous record fields; adjacent
// large positions, fractions, negatives, a quotient through case, 2⁸¹⁸⁴ and (a,0); the form in a
// supplied rule and a program rule inside pointer predicates, with a collection operand, an endpoint
// selection in an unchosen arm and the item paths; the constructor as a call argument and its
// components in a child, with a sparse caller; demand on skipped arms and empty input; one read per
// appearance; the local stop order; fresh process loads and reused meters.
//
// Expected results are derived from the text: 01 §3 forms Some((r,n)) exactly for a nonnegative
// integer n, whatever the body; Occurrence orders by its Ref octets, then the integer (01 §1).

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { describe, test } from "node:test";
import type { Target } from "../src/assertion.ts";
import { calculationArgument, calculationArgumentItems, calculationInstruction, calculationSiteItems, calculationDecision, calculationPair } from "../src/calculation.ts";
import { checkProgram, resolveProgram, runArgumentItems, runCorrection, runInstruction } from "../src/program.ts";
import { correctionJudgment } from "../src/correct.ts";
import {
  bindRule, checkExpression, checkOperation, checkRule, decodeValue, encodeValuePair, ExpressionWork, inspectJudgment, judgeRule, judgeWithSource,
  judgmentPair, judgmentSite, judgmentSiteItems, makeValue, prepareSource, recordField, rulePair, setElement,
  runExpression, ValueWork, type ItemInspection, type ParameterDeclaration, type RuleJudgment, type Value, type ValueType,
} from "../src/value.ts";
import { calculated, stage } from "./calculation-fixture.ts";
import { arg, call, iface, imp, port, table } from "./calls-fixture.ts";
import { decl, opd, program, X } from "./policy-fixture.ts";
import { graphOf, refusal } from "./restrictions-helpers.ts";
import { arrayItems, retain } from "./retain-fixture.ts";
import { selectionOf } from "./root-fixture.ts";
import {
  A_REF, ADDRESSES, addresses, addressesInputs, ar, bs, clean, expand, F_REF, f1, f2, FORMED, FORMED_E, hex, int,
  itemsOf, NUMBER_T, OCCURRENCE, OPENED, OUTPUTS, OWNERS, PARAMS, PARTS, PLACES_T, REFS_T, sha, tx, U, unhex, valueOf,
} from "./addresses-fixture.ts";
import { K, pointedRun, QUESTIONS, itemsOf as pointedItems, PREDICATE as POINTED_PREDICATE, pointed, keysHex, whoHex, atHex } from "./pointed-fixture.ts";
import { verifyRole, accordItems, itemsOf as itemsOfRole, roleRun, ROLE_PREFIX, RULE, ROLE_PARAMS, P_FORM } from "./role-series-fixture.ts";
import { L0, pointersAt } from "./rows-fixture.ts";
import { accord, claimOfItems } from "./accord-fixture.ts";
import { pairLetters } from "./reasons-sides.ts";
import { NO } from "./reasons-fixture.ts";

// ---------------------------------------------------------------------------------------------
// Shared helpers

type Ty = ValueType;
const bool: Ty = { kind: "bool" };
const num: Ty = { kind: "number" };
const text: Ty = { kind: "text" };
const ref: Ty = { kind: "ref" };
const occ: Ty = { kind: "occurrence" };
const target: Ty = { kind: "target" };
const record = (...fields: [string, Ty][]): Ty => ({ kind: "record", fields });
function make(type: Ty, input: unknown): Value {
  const r = makeValue(type, input, new ValueWork());
  assert.ok(r.ok, "a test input");
  return r.value;
}
const R = (h: string): Target => ({ kind: "ref", address: unhex(h) });
const N = (n: bigint | number, d: bigint | number = 1): Target => ({ kind: "number", numerator: BigInt(n), denominator: BigInt(d) });
const O = (h: string, p: bigint | number): Target => ({ kind: "occurrence", address: unhex(h), position: BigInt(p) });
const lit = (v: Value) => ["literal", v];
const refL = (h: string) => lit(make(ref, R(h)));
const numL = (n: bigint | number, d: bigint | number = 1) => lit(make(num, N(n, d)));
const TRUE = lit(make(bool, { kind: "bool", value: true }));
const FALSE = lit(make(bool, { kind: "bool", value: false }));
const occX = (e: unknown, f: unknown) => ["occurrence", e, f];
const fld = (e: unknown, s: unknown) => ["field", e, s];
const pairHex = (v: Value) => hex(encodeValuePair(v).bytes);
const shown = (v: Value) => arrayItems(pairHex(v))[1]!;
const MEDIA = fld(lit(make({ kind: "bytes" }, { kind: "bytes", media: "text/plain", contents: new Uint8Array() })), "media");
/** The payload of Some(Occurrence(r, n)) and of None. */
const someOcc = (r: string, n: bigint | number) => ar(ar(bs(r), int(n)));
const NONE_P = ar();
function evaluate(syntax: unknown, params: readonly ParameterDeclaration[] = [], bindings: readonly [string, Value][] = [], row?: [Ty, Value]) {
  const c = checkExpression(syntax, row?.[0], params);
  assert.ok(c.ok, "checks");
  const meter = new ExpressionWork();
  const r = runExpression(c.expression, row?.[1], bindings, meter);
  assert.ok(r.ok, "runs");
  return { value: shown(r.value), pair: pairHex(r.value), meter };
}
const invalidX = (syntax: unknown, params: readonly ParameterDeclaration[] = [], row?: Ty, m?: string) =>
  assert.deepEqual(checkExpression(syntax, row, params), { ok: false, reason: "invalid-program" }, m);
const at = (k: number) => `invalid-program [["instructions",${k}]]`;
function both(h: string, items: readonly string[] = []): string {
  const s = refusal(checkProgram(unhex(h)));
  assert.equal(refusal(resolveProgram(unhex(sha(h)), table([h, ...items]).lookup)), s, "the resolved root agrees");
  return s;
}

// ---------------------------------------------------------------------------------------------
// §38 static edits

const KEY0 = X.literal("07", bs("00".repeat(32)));
const ENTITY0 = X.literal("05", bs("01"));
const TRUE_H = X.literal("00", "f5");
const formedWith = (e: string) => addresses({ formed: X.record(["address", e]) });
const partsWith = (owner: string, position = f2("value", "position")) => addresses({ parts: X.record(["owner", owner], ["position", position]) });
/** §38's static table: [edit, program, instruction]. */
const EDITS: readonly (readonly [string, string, number])[] = [
  ["drop the left operand", formedWith(ar(tx("occurrence"), f1("position"))), 0],
  ["drop the right operand", formedWith(ar(tx("occurrence"), f1("ref"))), 0],
  ["add an operand", formedWith(ar(tx("occurrence"), f1("ref"), f1("position"), f1("position"))), 0],
  ["the tag Occurrence", formedWith(ar(tx("Occurrence"), f1("ref"), f1("position"))), 0],
  ["swap the operands", formedWith(OCCURRENCE(f1("position"), f1("ref"))), 0],
  ["a literal Key on the left", formedWith(OCCURRENCE(KEY0, f1("position"))), 0],
  ["a literal Entity on the left", formedWith(OCCURRENCE(ENTITY0, f1("position"))), 0],
  ["an injected Ref Target on the left", formedWith(OCCURRENCE(ar(tx("inject"), "06", f1("ref")), f1("position"))), 0],
  ["a literal Time on the right", formedWith(OCCURRENCE(f1("ref"), X.literal("04", "00"))), 0],
  ["a literal Bool on the right", formedWith(OCCURRENCE(f1("ref"), TRUE_H)), 0],
  ["a literal Text on the right", formedWith(OCCURRENCE(f1("ref"), X.literal("02", tx("1")))), 0],
  ["Some(Number) on the right", formedWith(OCCURRENCE(f1("ref"), X.some(f1("position")))), 0],
  ["Some(row.ref) on the left", formedWith(OCCURRENCE(X.some(f1("ref")), f1("position"))), 0],
  ["a one-operand occurrence on the skipped arm of if true", formedWith(X.if(TRUE_H, OCCURRENCE(f1("ref"), f1("position")), ar(tx("occurrence"), f1("ref")))), 0],
  ["a position selection directly on row.address", addresses({ opened: expand(opd("formed", "rows"), X.field(f1("address"), "position")) }), 1],
  ...["address", "Ref", "role"].map((s) => [`ref replaced by ${s}`, partsWith(f2("value", s)), 2] as const),
  ["ref replaced by integer 0", partsWith(X.field(f1("value"), 0)), 2],
  ...["index", "Position"].map((s) => [`position replaced by ${s}`, partsWith(f2("value", "ref"), f2("value", s)), 2] as const),
  ["position replaced by integer 1", partsWith(f2("value", "ref"), X.field(f1("value"), 1)), 2],
  ["ref on the Target injecting row.value at tag 9", partsWith(X.field(ar(tx("inject"), "09", f1("value")), "ref")), 2],
  ["an unused spare copy of formed with a literal Bool on the right", addresses({ after: [decl.ins("spare", ar(tx("project"), opd("asked"), FORMED_E(f1("ref"), TRUE_H)))] }), 4],
];

describe("§38: static edits, standalone, resolved and on empty input", () => {
  test("each edit gives invalid-program at its instruction; a run with no proposals refuses too", () => {
    for (const [what, h, k] of EDITS) {
      assert.notEqual(h, ADDRESSES, what);
      assert.equal(both(h), at(k), what);
      assert.throws(() => retain({ ...addressesInputs({ program: h, asked: [] }) }), /invalid-program/, what);
    }
  });
  test("one faulty import: the child's site behind the import prefix", () => {
    const child = EDITS[0]![1];
    const parent = clean(program({
      params: PARAMS, imports: [imp("c", sha(child), iface(PARAMS, [], [port("refs", REFS_T), port("places", PLACES_T)]))],
      instructions: [FORMED(), OPENED(), PARTS(), OWNERS()], outputs: OUTPUTS,
    }));
    const items = new Map([[sha(parent), [unhex(parent)]], [sha(child), [unhex(child)]]]);
    assert.equal(refusal(resolveProgram(unhex(sha(parent)), (pin) => items.get(hex(pin)) ?? [])), `invalid-program [["imports",0],["instructions",0]]`);
    assert.equal(refusal(checkProgram(unhex(parent))), "ok", "the declared interface alone checks");
  });
});

// ---------------------------------------------------------------------------------------------
// One Occurrence, many routes

describe("one Occurrence from a checked value, a literal, construction and extraction", () => {
  const params: ParameterDeclaration[] = [["v", "value", occ], ["t", "value", target]];
  const bindings: [string, Value][] = [["v", make(occ, O(A_REF, 3))], ["t", make(target, O(A_REF, 3))]];
  test("all four agree under eq, give the same payload and the same components; the round trip through tag 9", () => {
    const viaValue = ["some", ["param", "v"]];
    const viaLiteral = ["some", lit(make(occ, O(A_REF, 3)))];
    const viaConstruction = occX(refL(A_REF), numL(3));
    const viaTarget = ["extract", 9, ["param", "t"]];
    const roundTrip = ["extract", 9, ["case", viaConstruction, ["inject", 9, lit(make(occ, O(F_REF, 0)))], "x", ["inject", 9, ["local", "x"]]]];
    const routes = [viaValue, viaLiteral, viaConstruction, viaTarget, roundTrip];
    for (const r of routes) assert.equal(evaluate(r, params, bindings).value, someOcc(A_REF, 3));
    for (let i = 0; i < routes.length; i += 1) {
      for (let j = 0; j < routes.length; j += 1) assert.equal(evaluate(["eq", routes[i], routes[j]], params, bindings).value, "f5", `${i} ${j}`);
    }
    for (const r of routes) {
      const parts = ["case", r, ["record", [["position", numL(9)], ["ref", refL(F_REF)]]], "x", ["record", [["position", fld(["local", "x"], "position")], ["ref", fld(["local", "x"], "ref")]]]];
      assert.equal(evaluate(parts, params, bindings).value, ar(ar("03", "01"), bs(A_REF)));
    }
  });
  test("a's position 3 in Pointed's seen rows: its target is Occurrence(f,0), whose components are f and 0", () => {
    const p = pointedRun({ question: QUESTIONS[3]! });
    assert.ok(p.r.outcome.ok);
    const kept = runInstruction(p.r.outcome.run, 1);
    assert.ok(kept.executed && kept.operation !== null);
    const row = kept.operation.resultRow(0);
    const rowTy: Ty = record(["key", record(["ref", ref])], ["value", record(["context", { kind: "option", of: text }], ["position", num], ["ref", ref], ["role", text], ["target", target])]);
    const v = (n: string) => fld(fld(["row"], "value"), n);
    const follow = ["case", ["extract", 9, v("target")], ["record", [["position", numL(9)], ["ref", refL(A_REF)]]], "x",
      ["record", [["position", fld(["local", "x"], "position")], ["ref", fld(["local", "x"], "ref")]]]];
    assert.equal(evaluate(follow, [], [], [rowTy, row]).value, ar(ar("00", "01"), bs(F_REF)));
    // The pointer itself sits at (a,3): a different address from its target.
    assert.equal(evaluate(occX(v("ref"), v("position")), [], [], [rowTy, row]).value, someOcc(A_REF, 3));
  });
  test("record fields named ref and position keep their own types and positions; neither Target nor Option exposes them", () => {
    const ROW = record(["position", bool], ["ref", text]);
    const rowValue = make(ROW, [["position", { kind: "bool", value: true }], ["ref", { kind: "text", value: "f" }]]);
    assert.equal(evaluate(fld(["row"], "ref"), [], [], [ROW, rowValue]).value, tx("f"));
    assert.equal(evaluate(fld(["row"], "position"), [], [], [ROW, rowValue]).value, "f5");
    invalidX(occX(fld(["row"], "ref"), fld(["row"], "position")), [], ROW, "Text and Bool are no operands");
    invalidX(fld(["param", "t"], "ref"), params, undefined, "a Target");
    invalidX(fld(["some", ["param", "v"]], "position"), params, undefined, "an Option");
    invalidX(fld(["param", "v"], "address"), params, undefined, "the host spelling");
    for (const s of ["Ref", "Position", "kind", "media", "locator", "", 0, 1]) invalidX(fld(["param", "v"], s), params, undefined, String(s));
  });
});

// ---------------------------------------------------------------------------------------------
// Positions

describe("positions: exact integers only, every bit kept", () => {
  const big = [2n ** 53n, 2n ** 53n + 1n, 2n ** 64n - 1n, 2n ** 64n, U];
  test("2⁵³, 2⁵³+1, 2⁶⁴−1, 2⁶⁴ and U form in order; each projected position equals its input; the next integer by add", () => {
    for (let i = 0; i < big.length; i += 1) {
      const n = big[i]!;
      assert.equal(evaluate(occX(refL(A_REF), numL(n))).value, someOcc(A_REF, n), String(n));
      const projected = ["case", occX(refL(A_REF), numL(n)), numL(-1), "x", fld(["local", "x"], "position")];
      assert.equal(evaluate(projected).pair, pairHex(make(num, N(n))), `the exact Number ${n}`);
      assert.equal(evaluate(["add", projected, numL(1)]).value, ar(int(n + 1n), "01"));
      assert.equal(evaluate(["eq", projected, numL(n)]).value, "f5");
      // The projected Number keeps the stored width: comparison widths and arithmetic units equal
      // those of the original checked Number, with the formation's own work subtracted.
      // Both sides form the same Some under the same case, so only the compared operand differs.
      const via = (e: unknown) => evaluate(["case", occX(refL(A_REF), numL(n)), FALSE, "x", e]).meter;
      const direct = via;
      const w = (m: ExpressionWork) => [m.values.widths, m.arithmeticUnits];
      assert.deepEqual(w(via(["eq", fld(["local", "x"], "position"), numL(n)])), w(direct(["eq", numL(n), numL(n)])), `widths ${n}`);
      assert.deepEqual(w(via(["eq", ["add", fld(["local", "x"], "position"), numL(1)], numL(n + 1n)])),
        w(direct(["eq", ["add", numL(n), numL(1)], numL(n + 1n)])), `units ${n}`);
      if (i + 1 < big.length) {
        assert.equal(evaluate(["lt", occX(refL(A_REF), numL(n)), occX(refL(A_REF), numL(big[i + 1]!))]).value, "f5", `${n} < next`);
        assert.equal(evaluate(["lt", occX(refL(A_REF), numL(big[i + 1]!)), occX(refL(A_REF), numL(n))]).value, "f4");
      }
    }
  });
  test("fractions and negatives form None; an exact quotient through case forms Some; (a,0) separately; 2⁸¹⁸⁴", () => {
    for (const [n, d] of [[-1, 2], [1, 2], [3, 2], [-5, 1], [-1, 1]] as const) assert.equal(evaluate(occX(refL(A_REF), numL(n, d))).value, NONE_P, `${n}/${d}`);
    const quotient = ["case", ["div", numL(6), numL(3)], ["none", occ], "q", occX(refL(A_REF), ["local", "q"])];
    assert.equal(evaluate(quotient).value, someOcc(A_REF, 2));
    const halves = ["case", ["div", numL(3), numL(2)], ["none", occ], "q", occX(refL(A_REF), ["local", "q"])];
    assert.equal(evaluate(halves).value, NONE_P);
    const zero = evaluate(occX(refL(A_REF), numL(0)));
    assert.equal(zero.value, someOcc(A_REF, 0));
    assert.equal(evaluate(["case", occX(refL(A_REF), numL(0)), numL(9), "x", fld(["local", "x"], "position")]).pair, pairHex(make(num, N(0))));
    assert.equal(zero.meter.constructedNodes, 4);
    const huge = 2n ** 8184n;
    assert.equal(evaluate(occX(refL(F_REF), numL(huge))).value, someOcc(F_REF, huge));
    const projected = ["case", occX(refL(F_REF), numL(huge)), numL(0), "x", fld(["local", "x"], "position")];
    assert.equal(evaluate(projected).pair, pairHex(make(num, N(huge))));
    assert.equal(evaluate(["sub", projected, numL(huge)]).value, ar("00", "01"));
  });
});

// ---------------------------------------------------------------------------------------------
// Rules

describe("occurrence in a supplied rule and in program rules", () => {
  const pairTy = record(["source", ref], ["target", ref]);
  const pairOf = make(pairTy, [["source", R(A_REF)], ["target", R(F_REF)]]);
  const pointerTy = record(["context", { kind: "option", of: text }], ["position", num], ["ref", ref], ["role", text], ["target", target]);
  const member = (position: number) => make(pointerTy, [["context", { kind: "none" }], ["position", N(position)], ["ref", R(A_REF)], ["role", { kind: "text", value: "uses" }], ["target", R(F_REF)]]);
  const params: ParameterDeclaration[] = [["who", "value", ref], ["at", "value", num]];
  const p = (n: string) => fld(fld(["row"], "p"), n);
  const PRED = ["eq", occX(p("ref"), p("position")), occX(["param", "who"], ["param", "at"])];
  test("a matching predicate: (a,1) selects the second of two identical members; (a,−1) and (f,1) select none", () => {
    const c = checkRule([[[["matching", PRED], "suppress"]], "dispute"], params);
    assert.ok(c.ok);
    for (const [who, atN, disposition] of [[A_REF, 1, "suppress"], [A_REF, 0, "suppress"], [A_REF, 2, "dispute"], [A_REF, -1, "dispute"], [F_REF, 1, "dispute"]] as const) {
      const b = bindRule(c.plan, [["who", make(ref, R(who))], ["at", make(num, N(atN))]]);
      assert.ok(b.ok);
      const judgment = judgeRule(b.rule, pairOf, [member(0), member(1)]);
      assert.equal(inspectJudgment(judgment).disposition, disposition, `${atN}`);
      assert.deepEqual(judgmentSite(judgment, 0, 0).witnesses, disposition === "suppress" ? [atN] : []);
    }
  });
  test("a pointer predicate with a Set operand and an endpoint selection on the unchosen arm: the pair keeps the hidden field", () => {
    const set = ["set", { kind: "option", of: occ }, [occX(p("ref"), p("position"))]];
    const hidden = (signer: string) => ["if", TRUE, ["member", occX(["param", "who"], ["param", "at"]), set], ["member", ["param", signer], fld(fld(["row"], "pair"), "sourceSigners")]];
    const keyed: ParameterDeclaration[] = [...params, ["k", "value", { kind: "key" }]];
    const c = checkRule([[[["pointer", hidden("k")], "suppress"]], "dispute"], keyed);
    assert.ok(c.ok);
    assert.deepEqual(rulePair(c.plan).endpoints, ["sourceSigners"]);
    // Discovery §17. All four pointers are in the source, including position 3 targeting
    // Occurrence(f,0). Only the three Ref(f) pointers are in the incoming group, in authored order.
    const rows = decodeValue(unhex(pointersAt(L0, "a").resp));
    assert.ok(rows.ok);
    const source = prepareSource(make(ref, R(A_REF)), rows.value);
    const group = [0, 1, 3].map((i) => recordField(setElement(rows.value, i), "value", new ValueWork()));
    const signer = { kind: "key", key: unhex(K) };
    const pair = make(rulePair(c.plan).type, [["source", R(A_REF)], ["sourceSigners", [signer]], ["target", R(F_REF)]]);
    const positions = [0, 1, 3, 2]; // Some("c") sorts after None.
    for (const n of [0, 1, 2, 3, 4, -1]) {
      const b = bindRule(c.plan, [["who", make(ref, R(A_REF))], ["at", make(num, N(n))], ["k", make({ kind: "key" }, signer)]]);
      assert.ok(b.ok);
      const j = judgeWithSource(b.rule, pair, group, source);
      const hit = positions.indexOf(n);
      assert.deepEqual(judgmentSite(j, 0, 0).witnesses, hit < 0 ? [] : [hit], `position ${n}`);
      assert.equal(inspectJudgment(j).disposition, hit < 0 ? "dispute" : "suppress");
      for (const [i, position] of positions.entries()) {
        const ins = judgmentSiteItems(j, 0, 0, "predicate", [i]);
        assert.ok(ins);
        assert.deepEqual(ins.site(0).path, [2, 2]);
        assert.deepEqual(ins.items(0, 0), [0]);
        assert.equal(shown(ins.collection(0)!), ar(someOcc(A_REF, position)));
      }
    }
    // A Ref is no Key: the unchosen arm still types.
    assert.deepEqual(checkRule([[[["pointer", hidden("who")], "suppress"]], "dispute"], keyed), { ok: false, reason: "invalid-program" });
  });

  // RoleSeries (§37) with the role condition and(prefix(p.role, role.locator), member(occurrence(p.ref, p.position), {it})).
  const OCC_P = X.bin("occurrence", X.field(X.field(X.row, "p"), "ref"), X.field(X.field(X.row, "p"), "position"));
  const OCC_SET = ar(tx("set"), ar("0b", "09"), ar(OCC_P));
  const ROLE_OCC = X.bin("and", ROLE_PREFIX(), X.bin("member", OCC_P, OCC_SET));
  const ROLE_OCC_PROGRAM = accord({ rule: RULE(ROLE_OCC), params: ROLE_PARAMS });
  test("a program rule: the extra member always holds, so §37's use v1 Answer and Candidates are unchanged; it checks, calculates and verifies", () => {
    assert.equal(both(ROLE_OCC_PROGRAM), "ok");
    const base = accordItems("uses");
    const p = roleRun({ stem: "use", version: "v1", program: ROLE_OCC_PROGRAM });
    assert.ok(p.r.outcome.ok, refusal(p.r.outcome));
    const x = itemsOfRole(p);
    assert.equal(x.answer, base.answer);
    assert.equal(x.candidates, base.candidates);
    assert.equal(stage(x.basis, graphOf(ROLE_OCC_PROGRAM, [])), "pass");
    assert.ok(verifyRole(claimOfItems(x), { stem: "use", version: "v1", program: ROLE_OCC_PROGRAM }).r.ok);
    // Bool operands of occurrence in the same place: invalid at the correction.
    const bad = accord({ rule: RULE(X.bin("and", ROLE_PREFIX(), X.bin("member", X.bin("occurrence", NO, NO), OCC_SET))), params: ROLE_PARAMS });
    assert.equal(both(bad), at(0));
  });
  test("P's item paths on both paths: the inner Set at [1,2,2,0,2,2] is reached exactly where the role prefix holds", () => {
    const p = roleRun({ stem: "use", version: "v1", program: ROLE_OCC_PROGRAM });
    assert.ok(p.r.outcome.ok);
    const run = p.r.outcome.run;
    const step = runCorrection(run, 0, 0);
    assert.ok(step.executed);
    let j: RuleJudgment | undefined;
    for (let row = 0; row < 5; row += 1) {
      const x = correctionJudgment(step.correction, row)!;
      if (pairLetters(judgmentPair(x)).join("") === "af") j = x;
    }
    assert.ok(j !== undefined);
    const calc = calculated(itemsOfRole(p).basis, graphOf(ROLE_OCC_PROGRAM, []));
    let e = -1;
    for (let row = 0; row < 5; row += 1) {
      const d = calculationDecision(calc, 0, row);
      if (pairLetters(calculationPair(calc, 0, d).pair).join("") === "af") e = d;
    }
    // P's source rows: 0 and 1 uses Ref(f), 2 the uses Occurrence, 3 quotes.
    for (const [i, reached] of [[0, true], [1, true], [2, true], [3, false]] as const) {
      for (const ins of [judgmentSiteItems(j, 1, 1, "predicate", [i]), calculationSiteItems(calc, 0, e, 1, 1, "predicate", [i])] as (ItemInspection | null)[]) {
        assert.ok(ins !== null);
        assert.equal(ins.count, 2);
        assert.deepEqual(ins.site(0).path, [1, 2]);
        const inner = ins.site(1);
        assert.deepEqual([inner.path, inner.kind, inner.items, inner.reached], [[1, 2, 2, 0, 2, 2], "set", 1, reached], `row ${i}`);
        assert.equal(atPath(P_FORM(ROLE_OCC), [1, ...inner.path]), OCC_SET, "the written Set");
        if (reached) assert.equal(shown(ins.collection(1)!), ar(ar(ar(bs(A_REF), int(rowPositionP(i))))), `row ${i}`);
      }
    }
  });
});
/** Authored positions of P's source rows 0–3 (discovery §17). */
const rowPositionP = (i: number) => [0, 1, 3, 2][i]!;
const atPath = (h: string, path: readonly number[]) => path.reduce((x, k) => arrayItems(x)[k]!, h);

// ---------------------------------------------------------------------------------------------
// A call argument, a child's components and a sparse caller

describe("the constructor as a call argument; its components in a child; a sparse caller", () => {
  const ROWS_T = ar("0d", ar("0e", ar(ar(tx("ref"), "06"))));
  const OPT_OCC_T = ar("0b", "09");
  // The child keeps r's rows whose Ref is o's Ref, when o's position is zero.
  const CHILD = clean(program({
    params: [decl.param("r", "relation", ROWS_T), decl.param("o", "value", OPT_OCC_T)],
    instructions: [decl.ins("w", ar(tx("where"), opd("r"), X.kase(X.param("o"), X.literal("00", "f4"), "x",
      X.bin("and", X.bin("eq", X.field(X.local("x"), "ref"), X.field(X.row, "ref")), X.bin("eq", X.field(X.local("x"), "position"), X.literal(NUMBER_T, ar("00", "01")))))))],
    outputs: [decl.out("kept", ROWS_T, opd("w", "rows"))],
  }));
  const CHILD_IFACE = iface([decl.param("r", "relation", ROWS_T), decl.param("o", "value", OPT_OCC_T)], [], [port("kept", ROWS_T)]);
  const PARENT = (o: { argument?: string } = {}) => clean(program({
    params: [decl.param("spare", "value", "00"), decl.param("rows", "relation", ROWS_T), decl.param("who", "value", "06"), decl.param("at", "value", NUMBER_T)],
    imports: [imp("child", sha(CHILD), CHILD_IFACE)],
    instructions: [decl.ins("c", call("child", [arg("r", "relation", opd("rows")), arg("o", "value", o.argument ?? X.bin("occurrence", X.param("who"), X.param("at")))], [], ["kept"]))],
    outputs: [decl.out("kept", ROWS_T, opd("c", "kept"))],
  }));
  const rowsHex = (refs: readonly string[]) => ar(ROWS_T, ar(...refs.map((r) => ar(bs(r)))));
  const runParent = (prog: string, refs: readonly string[], who: string, atN: bigint | number, d: bigint | number = 1) => retain({
    selection: () => selectionOf(prog, [CHILD]), answers: ["kept"], candidates: [], table: () => [], assignments: [],
    args: () => [["spare", valueOf(ar("00", "f5"))], ["rows", valueOf(rowsHex(refs))], ["who", valueOf(ar("06", bs(who)))], ["at", valueOf(ar("01", ar(int(atN), int(d))))]],
  });
  const argsEntries = (basis: string) => arrayItems(arrayItems(basis)[6]!);
  test("Some((a,0)) keeps a; (a,1) and (a,−1) keep nothing; inspection on the run and the calculation; the spare parameter stays out", () => {
    const prog = PARENT();
    assert.equal(both(prog, [CHILD]), "ok");
    const graph = graphOf(prog, [CHILD]);
    for (const [atN, d, keep, nodes] of [[0, 1, [A_REF], 4], [1, 1, [], 4], [-1, 1, [], 3], [1, 2, [], 3]] as const) {
      const p = runParent(prog, [F_REF, A_REF], A_REF, atN, d);
      assert.ok(p.r.outcome.ok, refusal(p.r.outcome));
      const x = itemsOf(p);
      assert.equal(arrayItems(x.answer).length > 0, true);
      const calc = calculated(x.basis, graph);
      const c = calculationInstruction(calc, 0, 0);
      assert.ok(c.executed && c.operation === "call");
      assert.equal(pairHex(c.ports[0]!), rowsHex(keep), `${atN}/${d}`);
      assert.deepEqual(calculationArgument(calc, 0, 0), { present: false }, "the unused earlier parameter stays unbound");
      assert.deepEqual(argsEntries(x.basis).map((e) => arrayItems(e)[0]), ["01", "02", "03"]);
      for (const [where, inspect] of [["run", (m: ExpressionWork) => runArgumentItems(p.r.outcome.ok ? p.r.outcome.run : (undefined as never), 0, 0, 1, m)],
        ["calculation", (m: ExpressionWork) => calculationArgumentItems(calc, 0, 0, 1, m)]] as const) {
        const m = new ExpressionWork();
        const ins = inspect(m);
        assert.ok(ins !== null, where);
        assert.equal(ins.count, 0, "no collection site");
        assert.deepEqual([m.executed, m.constructedNodes], [3, nodes], `${where} ${atN}/${d}`);
      }
    }
  });
  test("parameters needed only on a skipped arm or on empty input stay demanded and in the Basis", () => {
    const skipped = PARENT({ argument: X.if(X.literal("00", "f4"), X.bin("occurrence", X.param("who"), X.param("at")), X.none("09")) });
    assert.equal(both(skipped, [CHILD]), "ok");
    for (const [prog, refs] of [[PARENT(), []], [skipped, [A_REF]], [skipped, []]] as const) {
      const p = runParent(prog, refs, A_REF, 0);
      assert.ok(p.r.outcome.ok, refusal(p.r.outcome));
      const x = itemsOf(p);
      assert.deepEqual(argsEntries(x.basis).map((e) => arrayItems(e)[0]), ["01", "02", "03"]);
      assert.equal(stage(x.basis, graphOf(prog, [CHILD])), "pass");
    }
    // Pointed with the whole predicate on a skipped arm: who and at stay in its Basis.
    const idle = pointed({ predicate: X.if(X.literal("00", "f4"), POINTED_PREDICATE, X.literal("00", "f4")) });
    const p = pointedRun({ program: idle });
    assert.ok(p.r.outcome.ok);
    assert.deepEqual(argsEntries(pointedItems(p).basis), [ar("00", keysHex()), ar("01", whoHex("a")), ar("02", atHex({ n: 0n, d: 1n }))]);
  });
});

// ---------------------------------------------------------------------------------------------
// One read per appearance and the local stop order

/** An array whose listed indexes may each be read `allowed` times; every read is counted. */
function guarded(items: readonly unknown[], indexes: readonly number[], allowed: number) {
  const reads = new Map<number, number>();
  const out: unknown[] = [...items];
  for (const i of indexes) {
    Object.defineProperty(out, i, {
      enumerable: true,
      get() {
        const n = (reads.get(i) ?? 0) + 1;
        reads.set(i, n);
        if (n > allowed) throw new Error(`index ${i} read ${n} times`);
        return items[i];
      },
    });
  }
  return { syntax: out, reads };
}

describe("one read of each operand and selector per appearance; the local stop order", () => {
  const params: ParameterDeclaration[] = [["v", "value", occ], ["who", "value", ref], ["at", "value", num]];
  test("checkExpression, a where predicate and a rule read each index once per appearance, a repeated subtree included", () => {
    for (const appearances of [1, 2, 3]) {
      const sel = guarded(["field", ["param", "v"], "position"], [1, 2], appearances);
      const o = guarded(["occurrence", ["param", "who"], sel.syntax], [1, 2], appearances);
      const one = ["eq", o.syntax, ["none", occ]];
      const tree = appearances === 1 ? one : appearances === 2 ? ["and", one, one] : ["and", one, ["or", one, one]];
      // Each `one` holds o once: appearances of o equal appearances of one.
      const c = checkExpression(tree, undefined, params);
      assert.ok(c.ok);
      assert.deepEqual([sel.reads.get(1), sel.reads.get(2), o.reads.get(1), o.reads.get(2)], [appearances, appearances, appearances, appearances]);
    }
    const rowTy = record(["address", occ]);
    const sel = guarded(["field", ["field", ["row"], "address"], "ref"], [1, 2], 1);
    const o = guarded(["occurrence", sel.syntax, ["param", "at"]], [1, 2], 1);
    assert.ok(checkOperation(["where", ["A"], ["eq", o.syntax, ["none", occ]]], [["A", "relation", { kind: "set", of: rowTy }], ["at", "value", num]]).ok);
    assert.deepEqual([sel.reads.get(1), sel.reads.get(2), o.reads.get(1), o.reads.get(2)], [1, 1, 1, 1]);
    // A rule: the syntax pass reads each index once; typing reads its snapshot.
    const ro = guarded(["occurrence", ["field", ["field", ["row"], "p"], "ref"], ["field", ["field", ["row"], "p"], "position"]], [1, 2], 1);
    assert.ok(checkRule([[[["matching", ["eq", ro.syntax, ["none", occ]]], "ignore"]], "dispute"], params).ok);
    assert.deepEqual([ro.reads.get(1), ro.reads.get(2)], [1, 1]);
  });
  test("operands check before the tag test: a Bytes selection on the right is a checked Text (3.58), so the tag test decides", () => {
    // Superseded stop (docs/alg2/3-58-bytes.md, item 4): the Bytes selection no longer stops, so a
    // Bool or Ref left with a Text right reaches the tag test and is a type fault in an expression
    // and in a rule; a malformed left is still the first fault.
    invalidX(occX(["nope"], MEDIA));
    invalidX(occX(TRUE, MEDIA));
    invalidX(occX(refL(A_REF), MEDIA));
    assert.deepEqual(checkRule([[[["eq", occX(TRUE, MEDIA), ["none", occ]], "ignore"]], "dispute"], []), { ok: false, reason: "invalid-program" });
    assert.deepEqual(checkRule([[[["eq", occX(["not"], MEDIA), ["none", occ]], "ignore"]], "dispute"], []), { ok: false, reason: "invalid-program" });
    // The type fault with a Number right: a Bool left, a Number right.
    invalidX(occX(TRUE, numL(0)));
    invalidX(occX(refL(A_REF), TRUE));
  });
});

// ---------------------------------------------------------------------------------------------
// Fresh loads and meter reuse

describe("fresh process loads and meter reuse", () => {
  test("in a fresh process, whichever module loads first, an occurrence checks and runs alike", () => {
    for (const first of ["value", "program", "calculation", "retain", "reproduce"]) {
      const probe = spawnSync(process.execPath, ["--max-old-space-size=1500", "--input-type=module", "-e", `
        import assert from "node:assert/strict";
        const load = name => import(new URL(name + ".ts", ${JSON.stringify(new URL("../src/", import.meta.url))}));
        await load(${JSON.stringify(first)});
        const { checkExpression, runExpression, makeValue, ExpressionWork } = await load("value");
        const r = makeValue({ kind: "ref" }, { kind: "ref", address: new Uint8Array(32).fill(7) });
        const n = makeValue({ kind: "number" }, { kind: "number", numerator: 3n, denominator: 1n });
        const c = checkExpression(["case", ["occurrence", ["literal", r.value], ["literal", n.value]], ["literal", n.value], "x", ["field", ["local", "x"], "position"]], undefined, []);
        assert.equal(c.ok, true);
        const m = new ExpressionWork();
        const out = runExpression(c.expression, undefined, [], m);
        assert.equal(out.ok, true);
        assert.deepEqual([m.executed, m.constructedNodes], [6, 4]);
      `], { timeout: 60_000, encoding: "utf8" });
      assert.equal(probe.status, 0, `${first}: ${probe.stderr}`);
    }
  });
  test("one meter reused across runs accumulates exactly the sum of fresh meters", () => {
    const cases = [[0, 1, 4], [3, 1, 4], [-1, 1, 3], [1, 2, 3], [2n ** 64n, 1, 4]] as const;
    const reused = new ExpressionWork();
    let nodes = 0;
    for (const [n, d, k] of cases) {
      const c = checkExpression(occX(refL(A_REF), numL(n, d)), undefined, []);
      assert.ok(c.ok);
      const fresh = new ExpressionWork();
      assert.ok(runExpression(c.expression, undefined, [], fresh).ok);
      assert.deepEqual([fresh.executed, fresh.constructedNodes], [3, k]);
      assert.ok(runExpression(c.expression, undefined, [], reused).ok);
      nodes += k;
    }
    assert.deepEqual([reused.executed, reused.constructedNodes], [3 * cases.length, nodes]);
  });
});
