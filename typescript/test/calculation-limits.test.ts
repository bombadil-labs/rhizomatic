import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  BasisCalculation, calculateBasis, calculationArgument, calculationContributors, calculationEntryUses, calculationField,
  calculationInputs, calculationInstruction, calculationQuestion, calculationRange, calculationRead, calculationReads, calculationResult,
  calculationUse, calculationUses, isBasisCalculation,
} from "../src/calculation.ts";
import { freshBudget } from "../src/internal/budget.ts";
import { programEvaluator } from "../src/internal/value/evaluator.ts";
import { ExecutionLimit } from "../src/restricted.ts";
import { checkOperation, makeValue, runOperation } from "../src/value.ts";
import { entry, inspectedSpec, pair, S_SPEC, withdrawalMember, type Component4, type Entry } from "./basis-fixture.ts";
import { calculated, calculateLowered, fresh, inputsOf, stage } from "./calculation-fixture.ts";
import { arg, call, iface, imp, port, src } from "./calls-fixture.ts";
import { a as A_REF, A_SPEC as BODY_A, ar, header, hex, int, K, mb, n as N_REF, POINTER_T, pointer, rec, REF_KEY_T, refKey, sha, tg, tx } from "./hand.ts";
import { item, record } from "./inputs-fixture.ts";
import { decl, I_, I_T, opd, program, X } from "./policy-fixture.ts";
import { A_T, aPair, boolPair, GATE, GATE_PIN, num, numberPair, R_PROGRAM } from "./produce-fixture.ts";
import { graphOf, lazyValue } from "./restrictions-helpers.ts";
import { COMPARE, H_T } from "./slots-fixture.ts";

const REFS_T = ar("0d", REF_KEY_T);
const L_C: Component4 = ["L", "53", "01", []];
const emptyBody = (name: string, ref: string): Entry => ({
  name, index: "body", key: pair(REF_KEY_T, refKey(ref)), issuers: [[K, true]], qualification: "01", response: pair(H_T, "80"),
});

const EIGHT_PARAMS = [decl.param("k", "relation", REFS_T)];
const EIGHT = program({
  params: EIGHT_PARAMS, slots: [decl.slot("s")],
  instructions: Array.from({ length: 8 }, (_, i) => decl.ins(`r${i}`, I_.read("s", "body", opd("k")))),
  outputs: Array.from({ length: 8 }, (_, i) => decl.out(`p${i}`, H_T, opd(`r${i}`, "rows"))),
});
const EIGHT_IFACE = iface(EIGHT_PARAMS, [decl.slot("s")], Array.from({ length: 8 }, (_, i) => port(`p${i}`, H_T)));
const callEight = (name: string) =>
  decl.ins(name, call("eight", [arg("k", "relation", opd("keys"))], [src("s", "s")], Array.from({ length: 8 }, (_, i) => `p${i}`)));
const SEVENTEEN = program({
  params: [decl.param("keys", "relation", REFS_T)], slots: [decl.slot("s")],
  imports: [imp("eight", sha(EIGHT), EIGHT_IFACE)],
  instructions: [decl.ins("r", I_.read("s", "body", opd("keys"))), callEight("c1"), callEight("c2")],
  outputs: [decl.out("x", H_T, opd("r", "rows")), decl.out("y1", H_T, opd("c1", "p0")), decl.out("y2", H_T, opd("c2", "p0"))],
});
const SEVENTEEN_GRAPH = lazyValue(() => graphOf(SEVENTEEN, [EIGHT]));
const seventeen = (labels: readonly string[], entries: readonly Entry[] = [emptyBody("L", A_REF)]) => item({
  pin: sha(SEVENTEEN), publications: [], at: null, args: [[0, pair(REFS_T, ar(refKey(A_REF)))]], slots: [[L_C]], restrictions: [], requests: entries,
  outputs: record(labels.map((l) => [l, H_T, "80"] as const)), candidates: record([]),
});

describe("calculation limits stop when lowered and pass by default", () => {
  test("reads and keyColumns: 17 reads pass by default; lowered keyColumns and steps stop", () => {
    const fits = calculated(seventeen(["x", "y1", "y2"]), SEVENTEEN_GRAPH());
    assert.deepEqual([calculationReads(fits), calculationUses(fits), calculationEntryUses(fits, 0).length], [17, 17, 17]);
    const two = inputsOf(seventeen(["y1", "y2"]), SEVENTEEN_GRAPH());
    assert.equal(calculateLowered(two, { keyColumns: 16 }).ok, true);
    assert.throws(() => calculateLowered(two, { keyColumns: 15 }), ExecutionLimit);
    assert.throws(() => calculateLowered(two, { steps: 10 }), ExecutionLimit);
  });
  test("an earlier missing triple returns ok: false; a zero step budget stops before lookup", () => {
    assert.equal(calculateBasis(inputsOf(seventeen(["x", "y1", "y2"], []), SEVENTEEN_GRAPH())).ok, false);
    assert.throws(() => calculateLowered(inputsOf(seventeen(["x"], []), SEVENTEEN_GRAPH()), { steps: 0 }), ExecutionLimit);
  });
  test("keyColumns stops before lookup when keys × columns exceeds the limit", () => {
    const R = graphOf(R_PROGRAM, []);
    const refs = (k: number) => Array.from({ length: k }, (_, i) => (i + 1).toString(16).padStart(4, "0") + "ab".repeat(30));
    const claim = (k: number, entries: boolean) => item({
      ...S_SPEC, args: [[0, pair(REFS_T, ar(...refs(k).map(refKey)))]], slots: [[["L", "53", "50", []]]],
      requests: entries ? refs(k).map((r) => entry({ key: pair(REF_KEY_T, refKey(r)), response: pair(H_T, "80") })) : [],
    });
    const c = calculated(claim(10, true), R);
    assert.equal(calculationUses(c), 10);
    assert.throws(() => calculateLowered(inputsOf(claim(11, false), R), { keyColumns: 10 }), ExecutionLimit);
  });
  test("outputOctets: key octets across logical uses fit at 6 × 45 and stop one below", () => {
    const pairOctets = pair(REF_KEY_T, refKey(mb)).length / 2;
    assert.equal(pairOctets, 45);
    assert.equal(pairOctets, pair(REF_KEY_T, refKey(N_REF)).length / 2);
    const spec = compareSpec();
    const inputs = inputsOf(item(spec), graphOf(COMPARE, []));
    assert.equal(calculateLowered(inputs, { outputOctets: 6 * pairOctets }).ok, true);
    assert.throws(() => calculateLowered(inputs, { outputOctets: 6 * pairOctets - 1 }), ExecutionLimit);
    assert.throws(() => calculateLowered(inputs, { outputOctets: pairOctets - 1 }), ExecutionLimit);
  });
});

describe("4.12 regressions carried forward", () => {
  test("212021: the projected component of each use is 0,1,0,1 then 1,2; time 5 and the full schema of each question", () => {
    const spec = compareSpec();
    const c = calculated(item({ ...(spec as object), at: 5 } as never), graphOf(COMPARE, []));
    assert.deepEqual(Array.from({ length: 6 }, (_, u) => calculationUse(c, u).component), [0, 1, 0, 1, 1, 2]);
    assert.deepEqual(Array.from({ length: 6 }, (_, u) => calculationUse(c, u).member), [0, 1, 0, 1, 0, 1]);
    const q = calculationQuestion(c, 0);
    assert.equal(q.at, 5n);
    assert.deepEqual(q.schema, {
      kind: "set", of: { kind: "record", fields: [["key", { kind: "record", fields: [["ref", { kind: "ref" }]] }], ["value", {
        kind: "record", fields: [["author", { kind: "key" }], ["authored", { kind: "option", of: { kind: "time" } }], ["generation", { kind: "number" }],
          ["lower", { kind: "option", of: { kind: "time" } }], ["profile", { kind: "text" }], ["ref", { kind: "ref" }], ["upper", { kind: "option", of: { kind: "time" } }]],
      }]] },
    });
  });
});

function compareSpec() {
  const r = inspectedSpec(fresh(hex(withdrawalMember(52)))).requests;
  const e = (name: string, i: number) => ({ ...r[i]!, name, issuers: [[K, true]] as const, qualification: "01" });
  const comp = (name: string): Component4 => [name, "4d", "01", []];
  const hit = r[7]!.response.slice(2 + H_T.length + 2);
  return {
    pin: sha(COMPARE), publications: [], at: null, args: [[0, pair(I_T, ar(refKey(mb), refKey(N_REF)))]] as const,
    slots: [[comp("z"), comp("aa")], [comp("aa"), comp("x")]], restrictions: [],
    requests: [e("aa", 7), e("aa", 1), e("x", 7), e("z", 7), e("z", 1)],
    outputs: record([["again", H_T, ar(hit)]]), candidates: record([["seen", H_T, ar(hit)]]),
  } as never;
}

const gate = (on: boolean, a: readonly number[], limit: number, kept: readonly number[]) => item({
  pin: GATE_PIN, publications: [], at: null, args: [[0, boolPair(on)], [1, aPair(a)], [2, numberPair(limit)]], slots: [], restrictions: [], requests: [],
  outputs: record([["kept", A_T, ar(...kept.map((n) => ar(num(n))))]]), candidates: record([]),
});

describe("shared run budgets in calculateBasis", () => {
  test("steps stops expression evaluation when lowered and passes by default", () => {
    const graph = graphOf(GATE, []);
    const on = inputsOf(gate(true, [5, 6], 5, [6]), graph);
    assert.equal(calculateBasis(on).ok, true);
    assert.throws(() => calculateLowered(on, { steps: 5 }), ExecutionLimit);
  });
  test("arithmetic stops wide comparisons and multiplications when lowered and passes by default", () => {
    const D = (1n << 2048n) + 1n;
    const cmpClaim = item({
      pin: GATE_PIN, publications: [], at: null,
      args: [[0, boolPair(true)], [1, pair(A_T, ar(ar(ar(int(1n << 2048n), "01"))))], [2, ar("01", ar("01", int(D)))]], slots: [], restrictions: [], requests: [],
      outputs: record([["kept", A_T, ar(ar(ar(int(1n << 2048n), "01")))]]), candidates: record([]),
    });
    const gateGraph = graphOf(GATE, []);
    assert.equal(stage(cmpClaim, gateGraph), "pass");
    assert.throws(() => calculateLowered(inputsOf(cmpClaim, gateGraph), { arithmetic: 10_000 }), ExecutionLimit);

    const SQUARE = program({
      params: [decl.param("x", "value", "01")],
      instructions: [decl.ins("v", ar(tx("values"), rec(["n", "01"]), ar(X.record(["n", X.bin("mul", X.param("x"), X.param("x"))]))))],
      outputs: [decl.out("o", A_T, opd("v", "rows"))],
    });
    const sqGraph = graphOf(SQUARE, []);
    const x = 1n << 2048n;
    const sqClaim = item({
      pin: sha(SQUARE), publications: [], at: null, args: [[0, ar("01", ar(int(x), "01"))]], slots: [], restrictions: [], requests: [],
      outputs: record([["o", A_T, ar(ar(ar(int(x * x), "01")))]]), candidates: record([]),
    });
    assert.equal(stage(sqClaim, sqGraph), "pass");
    assert.throws(() => calculateLowered(inputsOf(sqClaim, sqGraph), { arithmetic: 10_000 }), ExecutionLimit);
  });
  test("wide fractions compare exactly in the result: equal reduced pairs pass; a last octet of the denominator differs and fails", () => {
    const x = 3n ** 600n;
    const y = 1n << 4000n;
    const row = (n: bigint, d: bigint) => ar(ar(int(n), int(d)));
    const claim = (d: bigint) => item({
      pin: GATE_PIN, publications: [], at: null, args: [[0, boolPair(false)], [1, pair(A_T, ar(row(x, y)))], [2, numberPair(5)]], slots: [], restrictions: [], requests: [],
      outputs: record([["kept", A_T, ar(row(x, d))]]), candidates: record([]),
    });
    const graph = graphOf(GATE, []);
    assert.equal(stage(claim(y), graph), "pass");
    assert.equal(stage(claim(y + (1n << 8n)), graph), "fail");
  });
  test("runNodes and valueNodes stop across root and child calls when lowered and pass by default", () => {
    const inputs = inputsOf(formsClaim(), FORMS_GRAPH());
    assert.equal(calculateBasis(inputs).ok, true);
    assert.throws(() => calculateLowered(inputs, { runNodes: 20 }), ExecutionLimit);
    assert.throws(() => calculateLowered(inputs, { valueNodes: 10 }), ExecutionLimit);
  });
  test("typed union stops under a lowered valueNodes limit and passes by default", () => {
    const PTRS = program({
      params: [decl.param("q", "relation", REFS_T)], slots: [decl.slot("s")],
      instructions: [decl.ins("h", I_.read("s", "pointers", opd("q"))), decl.ins("v", I_.project(opd("h", "rows"), X.record()))],
      outputs: [decl.out("o", ar("0d", rec()), opd("v", "rows"))],
    });
    const PTR_T = ar("0d", rec(["key", REF_KEY_T], ["value", POINTER_T]));
    const rows = (from: number) => Array.from({ length: 20 }, (_, i) => ar(refKey(A_REF), pointer(null, 0, A_REF, `r${String(from + i).padStart(5, "0")}`, tg.text("t"))));
    const e = (name: string, from: number): Entry => ({
      name, index: "pointers", key: pair(REF_KEY_T, refKey(A_REF)), issuers: [[K, true]], qualification: "01", response: pair(PTR_T, ar(...rows(from))),
    });
    const h = item({
      pin: sha(PTRS), publications: [], at: null, args: [[0, pair(REFS_T, ar(refKey(A_REF)))]], slots: [[["aa", "53", "01", []], ["z", "53", "01", []]]],
      restrictions: [], requests: [e("aa", 0), e("z", 20)], outputs: record([["o", ar("0d", rec()), ar("80")]]), candidates: record([]),
    });
    const inputs = inputsOf(h, graphOf(PTRS, []));
    assert.equal(calculateBasis(inputs).ok, true);
    assert.throws(() => calculateLowered(inputs, { valueNodes: 300 }), ExecutionLimit);
  });
});

const N_R = rec(["n", "01"]);
const E_T = ar("0d", rec(["left", N_R], ["value", "01"]));
const J_T = ar("0d", rec(["left", N_R], ["right", N_R]));
const FORMS_CHILD = program({
  params: [decl.param("x", "relation", A_T)],
  instructions: [decl.ins("e", ar(tx("expand"), opd("x"), X.some(X.field(X.row, "n"))))],
  outputs: [decl.out("opened", E_T, opd("e", "rows"))],
});
const FORMS_ROOT = program({
  params: [decl.param("lim", "value", "01"), decl.param("a", "relation", A_T)],
  imports: [imp("child", sha(FORMS_CHILD), iface([decl.param("x", "relation", A_T)], [], [port("opened", E_T)]))],
  instructions: [
    decl.ins("w", I_.where(opd("a"), X.bin("gt", X.field(X.row, "n"), X.param("lim")))),
    decl.ins("j", ar(tx("join"), opd("a"), opd("a"), X.field(X.row, "n"), X.field(X.row, "n"))),
    decl.ins("c1", call("child", [arg("x", "relation", opd("w", "rows"))], [], ["opened"])),
  ],
  outputs: [decl.out("pairs", J_T, opd("j", "rows")), decl.out("opened", E_T, opd("c1", "opened"))],
});
const FORMS_GRAPH = lazyValue(() => graphOf(FORMS_ROOT, [FORMS_CHILD]));
function formsClaim(): string {
  const n = (x: number) => ar(num(x));
  return item({
    pin: sha(FORMS_ROOT), publications: [], at: null, args: [[0, ar("01", num(5))], [1, aPair([5, 6, 7])]], slots: [], restrictions: [], requests: [],
    outputs: record([["opened", E_T, ar(ar(n(6), num(6)), ar(n(7), num(7)))], ["pairs", J_T, ar(...[5, 6, 7].map((x) => ar(n(x), n(x))))]]),
    candidates: record([]),
  });
}

describe("orders, handles, copies and positions", () => {
  test("an unused entry fails with the exact negative shape", () => {
    const R = graphOf(R_PROGRAM, []);
    const extra = entry({ key: pair(REF_KEY_T, refKey("ff".repeat(32))), response: pair(H_T, "80") });
    const h = item({ ...S_SPEC, requests: [entry(), extra], outputs: record([["o", ar("0d", rec()), ar("80")]]) });
    assert.equal(stage(h, R), "fail");
    const r = calculateBasis(inputsOf(h, R));
    assert.deepEqual(r, { ok: false });
    assert.deepEqual(Object.keys(r), ["ok"]);
    assert.ok(Object.isFrozen(r));
  });
  test("misuse throws TypeError: forged, proxied or wrong handles, invalid limits; bad positions throw RangeError", () => {
    const c = calculated(item(S_SPEC), graphOf(R_PROGRAM, []));
    const inputs = calculationInputs(c);
    const forged = Object.create(BasisCalculation.prototype) as BasisCalculation;
    for (const bad of [forged, new Proxy(c, {}), inputs, {}, null]) {
      assert.throws(() => calculationReads(bad as never), TypeError);
      assert.equal(isBasisCalculation(bad), false);
    }
    assert.throws(() => calculateBasis(new Proxy(inputs, {}) as never), TypeError);
    assert.throws(() => calculateBasis(c as never), TypeError);
    assert.throws(() => calculateBasis(inputs, { keyColumns: 1.5 }), TypeError);
    assert.equal(isBasisCalculation(c), true);
    for (const bad of [-1, 1, 0.5, NaN, "0"]) {
      assert.throws(() => calculationUse(c, bad as number), RangeError);
      assert.throws(() => calculationRead(c, bad as number), RangeError);
      assert.throws(() => calculationEntryUses(c, bad as number), RangeError);
      assert.throws(() => calculationQuestion(c, bad as number), RangeError);
      assert.throws(() => calculationField(c, "outputs", bad as number), RangeError);
    }
    assert.throws(() => calculationRange(c, 0, 1), RangeError);
    assert.throws(() => calculationContributors(c, 0, 0), RangeError);
    assert.throws(() => calculationInstruction(c, 0, 2), RangeError);
    assert.throws(() => calculationInstruction(c, 1, 0), RangeError);
    assert.throws(() => calculationArgument(c, 0, 1), RangeError);
    assert.throws(() => calculationResult(c, 0, 1), RangeError);
    assert.throws(() => calculationField(c, "answer" as never, 0), TypeError);
  });
  test("inspection returns fresh copies and shares sealed handles; nothing changes the calculation", () => {
    const c = calculated(item(S_SPEC), graphOf(R_PROGRAM, []));
    const q = calculationQuestion(c, 0);
    q.source[0] = 0xff;
    q.boundary[0] = 0xff;
    q.issuers[0]!.key[0] = 0xff;
    q.issuers.pop();
    const again = calculationQuestion(c, 0);
    assert.deepEqual([hex(again.source), hex(again.boundary), again.issuers.length, again.issuers[0]!.key[0]], ["53", "50", 2, 0x3d]);
    const uses = calculationEntryUses(c, 0);
    uses.push(7);
    assert.deepEqual(calculationEntryUses(c, 0), [0]);
    const contributors = calculationContributors(calculated(item({ ...S_SPEC, requests: [entry({ response: pair(H_T, ar(ar(refKey(A_REF), header(A_REF, BODY_A)))) })], outputs: record([["o", ar("0d", rec()), ar("80")]]) }), graphOf(R_PROGRAM, [])), 0, 0);
    assert.deepEqual(contributors, [{ use: 0, row: 0 }]);
    const u = calculationUse(c, 0) as { entry: number };
    u.entry = 5;
    assert.equal(calculationUse(c, 0).entry, 0);
    assert.equal(calculationField(c, "outputs", 0), calculationField(c, "outputs", 0));
    assert.ok(Object.isFrozen(calculationField(c, "outputs", 0)));
  });
  test("no weakened binding check on existing entries: a missing binding still refuses", () => {
    const decls = [["r", "relation", { kind: "set", of: { kind: "record", fields: [["n", { kind: "number" }]] } }], ["lim", "value", { kind: "number" }]] as const;
    const op = checkOperation(["where", ["r"], ["gt", ["field", ["row"], "n"], ["param", "lim"]]], decls as never);
    assert.ok(op.ok);
    const r = makeValue({ kind: "set", of: { kind: "record", fields: [["n", { kind: "number" }]] } }, []);
    assert.ok(r.ok);
    assert.deepEqual(runOperation(op.operation, [["r", r.value]]), { ok: false, reason: "invalid-binding" });
    const ev = programEvaluator(freshBudget({ steps: 100, runNodes: 100 }));
    assert.deepEqual(ev.operation(op.operation, [["r", r.value]]), { ok: false, reason: "invalid-binding" });
  });
});
