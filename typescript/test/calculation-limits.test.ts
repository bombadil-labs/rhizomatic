// Slice 4.12 (docs/alg2/4-12-calculation.md), evidence 5: allowances, orders of faults, handles,
// copies, positions and direct helper imports. Each allowance is fitted and crossed by one, at the
// default where the claim stays small and under a private lowering otherwise. Every need is
// counted by hand from the program text and the claim before the witness runs.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { describe, test } from "node:test";
import {
  BasisCalculation, calculateBasis, CALCULATION_LIMITS, calculationArgument, calculationContributors, calculationEntryUses, calculationField,
  calculationInputs, calculationInstruction, calculationQuestion, calculationRange, calculationRead, calculationReads, calculationResult,
  calculationUse, calculationUses, CalculationWork, isBasisCalculation,
} from "../src/calculation.ts";
import { calculateWith, loweredCalculation } from "../src/internal/calculation.ts";
import { inputsStateFor } from "../src/internal/inputs.ts";
import { ExecutionLimit } from "../src/restricted.ts";
import { calculationEvaluator, checkOperation, ExpressionWork, makeValue, programEvaluator, runOperation } from "../src/value.ts";
import { entry, inspectedSpec, pair, S_SPEC, withdrawalMember, type Component4, type Entry } from "./basis-fixture.ts";
import { a as A_REF, A_SPEC as BODY_A, ar, header, hex, int, K, mb, n as N_REF, POINTER_T, pointer, rec, REF_KEY_T, refKey, sha, tg, tx } from "./hand.ts";
import { item, record } from "./inputs-fixture.ts";
import { graphOf, lazyValue } from "./restrictions-helpers.ts";
import { decl, I_, I_T, opd, program, X } from "./policy-fixture.ts";
import { arg, call, iface, imp, port, src } from "./calls-fixture.ts";
import { A_T, aPair, boolPair, GATE, GATE_PIN, num, numberPair, R_PROGRAM } from "./produce-fixture.ts";
import { calculated, calculateLowered, fresh, inputsOf, stage } from "./calculation-fixture.ts";
import { COMPARE, H_T } from "./slots-fixture.ts";

const REFS_T = ar("0d", REF_KEY_T);
const L_C: Component4 = ["L", "53", "01", []];
const emptyBody = (name: string, ref: string): Entry => ({
  name, index: "body", key: pair(REF_KEY_T, refKey(ref)), issuers: [[K, true]], qualification: "01", response: pair(H_T, "80"),
});
const throwsLimit = (f: () => unknown, what: RegExp) => assert.throws(f, (e: unknown) => e instanceof ExecutionLimit && what.test(e.message));

// ---------------------------------------------------------------------------------------------
// Reads: 16 in total, crossed in a later instance

const EIGHT_PARAMS = [decl.param("k", "relation", REFS_T)];
const EIGHT = program({
  params: EIGHT_PARAMS, slots: [decl.slot("s")],
  instructions: Array.from({ length: 8 }, (_, i) => decl.ins(`r${i}`, I_.read("s", "body", opd("k")))),
  outputs: Array.from({ length: 8 }, (_, i) => decl.out(`p${i}`, H_T, opd(`r${i}`, "rows"))),
});
const EIGHT_IFACE = iface(EIGHT_PARAMS, [decl.slot("s")], Array.from({ length: 8 }, (_, i) => port(`p${i}`, H_T)));
const callEight = (name: string) =>
  decl.ins(name, call("eight", [arg("k", "relation", opd("keys"))], [src("s", "s")], Array.from({ length: 8 }, (_, i) => `p${i}`)));
/** r reads once, then c1 and c2 each read eight times: y1 and y2 need 16 reads, with x 17. */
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

describe("reads, slot positions, uses and key octets when reached", () => {
  test("16 reads fit; the 17th crosses in the second child, at the default; the meter keeps counting and the next calculation starts afresh", () => {
    const meter = new CalculationWork();
    const fits = calculated(seventeen(["y1", "y2"]), SEVENTEEN_GRAPH(), meter);
    assert.deepEqual([calculationReads(fits), calculationUses(fits), calculationEntryUses(fits, 0).length], [16, 16, 16]);
    const all = inputsOf(seventeen(["x", "y1", "y2"]), SEVENTEEN_GRAPH());
    throwsLimit(() => calculateBasis(all, meter), /16 reads/);
    // The crossing read was reached and counted; its lookups were not.
    assert.deepEqual([meter.reads, meter.lookups, meter.described], [16 + 17, 16 + 16, 1]);
    // A reused meter supplies no allowance: the same calculation still fits afresh.
    assert.equal(calculateBasis(inputsOf(seventeen(["y1", "y2"]), SEVENTEEN_GRAPH()), meter).ok, true);
  });
  test("an earlier missing triple decides before a later crossing; an earlier crossing decides before a later missing triple", () => {
    // x then y1, y2: with no entry, r's lookup misses first, before c2 could cross.
    const meter = new CalculationWork();
    assert.equal(calculateBasis(inputsOf(seventeen(["x", "y1", "y2"], []), SEVENTEEN_GRAPH()), meter).ok, false);
    assert.deepEqual([meter.reads, meter.lookups, meter.misses], [1, 1, 1]);
    // Reads lowered to 0: the first read crosses before its lookup could miss.
    throwsLimit(() => calculateLowered(inputsOf(seventeen(["x"], []), SEVENTEEN_GRAPH()), { reads: 0 }), /0 reads/);
  });
  test("uses accumulate across instances: one per read here, 16 fit and the 16th crosses 15 in the second child", () => {
    const two = inputsOf(seventeen(["y1", "y2"]), SEVENTEEN_GRAPH());
    assert.equal(calculateLowered(two, { uses: 16 }).ok, true);
    const meter = new CalculationWork();
    throwsLimit(() => calculateLowered(two, { uses: 15 }, meter), /15 uses/);
    assert.deepEqual([meter.reads, meter.reserved, meter.lookups], [16, 16, 15]);
  });
  test("slot positions: an empty read counts its width; 1,024 fit and 1,025 cross at the default", () => {
    const BIG = Array.from({ length: 512 }, (_, i): Component4 => [`c${String(i).padStart(3, "0")}`, "53", "01", []]);
    const WIDE = program({
      params: [decl.param("keys", "relation", REFS_T)], slots: [decl.slot("big"), decl.slot("one")],
      instructions: [decl.ins("r1", I_.read("big", "body", opd("keys"))), decl.ins("r2", I_.read("big", "body", opd("keys"))), decl.ins("r3", I_.read("one", "body", opd("keys")))],
      outputs: [decl.out("o1", H_T, opd("r1", "rows")), decl.out("o2", H_T, opd("r2", "rows")), decl.out("o3", H_T, opd("r3", "rows"))],
    });
    const claim = (labels: readonly string[]) => item({
      pin: sha(WIDE), publications: [], at: null, args: [[0, pair(REFS_T, "80")]], slots: [BIG, [L_C]], restrictions: [], requests: [],
      outputs: record(labels.map((l) => [l, H_T, "80"] as const)), candidates: record([]),
    });
    const graph = graphOf(WIDE, []);
    const meter = new CalculationWork();
    calculated(claim(["o1", "o2"]), graph, meter);
    assert.deepEqual([meter.widths, meter.reserved, meter.lookups], [1024, 0, 0]);
    throwsLimit(() => calculateBasis(inputsOf(claim(["o1", "o2", "o3"]), graph)), /1024 slot positions/);
    // Lowered: an empty read of width 1 still crosses a ceiling it alone exceeds.
    throwsLimit(() => calculateLowered(inputsOf(claim(["o3"]), graph), { widths: 0 }), /0 slot positions/);
    assert.equal(calculateLowered(inputsOf(claim(["o3"]), graph), { widths: 1 }).ok, true);
  });
  test("uses: 1,024 keys over one component fit, 1,025 cross at the reservation before any lookup", () => {
    const R = graphOf(R_PROGRAM, []);
    const refs = (k: number) => Array.from({ length: k }, (_, i) => (i + 1).toString(16).padStart(4, "0") + "ab".repeat(30));
    const claim = (k: number, entries: boolean) => item({
      ...S_SPEC, args: [[0, pair(REFS_T, ar(...refs(k).map(refKey)))]], slots: [[["L", "53", "50", []]]],
      requests: entries ? refs(k).map((r) => entry({ key: pair(REF_KEY_T, refKey(r)), response: pair(H_T, "80") })) : [],
    });
    const meter = new CalculationWork();
    const c = calculated(claim(1024, true), R, meter);
    assert.deepEqual([calculationUses(c), meter.reserved, meter.lookups], [1024, 1024, 1024]);
    const m2 = new CalculationWork();
    throwsLimit(() => calculateBasis(inputsOf(claim(1025, false), R), m2), /1024 uses/);
    assert.deepEqual([m2.reserved, m2.lookups, m2.keys], [1025, 0, 0]);
  });
  test("key octets per logical use, repeats included: 212021 needs six 45-octet key pairs", () => {
    // Compare at 212021: uses b, b, n, n at 0 and b, b at 2. Each embedded pair is the array head (1),
    // the type [14, [["ref", 6]]] (9) and the payload [Ref] (1 + 2 + 32): 45 octets.
    const pairOctets = pair(REF_KEY_T, refKey(mb)).length / 2;
    assert.equal(pairOctets, 45);
    assert.equal(pairOctets, pair(REF_KEY_T, refKey(N_REF)).length / 2);
    const spec = compareSpec();
    const inputs = inputsOf(item(spec), graphOf(COMPARE, []));
    const fit = new CalculationWork();
    assert.equal(calculateLowered(inputs, { keyOctets: 6 * pairOctets }, fit).ok, true);
    assert.deepEqual([fit.keyOctets, fit.keys, fit.encodedOctets], [6 * pairOctets, 3, 3 * pairOctets]);
    const cross = new CalculationWork();
    throwsLimit(() => calculateLowered(inputs, { keyOctets: 6 * pairOctets - 1 }, cross), /key octets/);
    // The sixth use crossed before its lookup.
    assert.deepEqual([cross.lookups, cross.keyOctets], [5, 6 * pairOctets]);
    // A key larger than what is left stops while it is sized, before its octets are written.
    const early = new CalculationWork();
    throwsLimit(() => calculateLowered(inputs, { keyOctets: pairOctets - 1 }, early), /octets/);
    assert.deepEqual([early.lookups, early.encodedOctets], [0, 0]);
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

/** Compare at 212021 of basis §18, rebuilt here: look = (z, aa), check = (aa, x), q = {b, n}. */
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

// ---------------------------------------------------------------------------------------------
// Program budgets across calls

/** Gate with on true: per row if, on, gt, field, row, limit run; the literal arm does not. */
const gate = (on: boolean, a: readonly number[], limit: number, kept: readonly number[]) => item({
  pin: GATE_PIN, publications: [], at: null, args: [[0, boolPair(on)], [1, aPair(a)], [2, numberPair(limit)]], slots: [], restrictions: [], requests: [],
  outputs: record([["kept", A_T, ar(...kept.map((n) => ar(num(n))))]]), candidates: record([]),
});

describe("program budgets shared by every call", () => {
  test("operand rows: SEVENTEEN with y1 and y2 charges 1 + 8 per child = 18 rows; with x, 19, crossing in the second child", () => {
    const two = inputsOf(seventeen(["y1", "y2"]), SEVENTEEN_GRAPH());
    assert.equal(calculateLowered(two, { operandRows: 18 }).ok, true);
    throwsLimit(() => calculateLowered(two, { operandRows: 17 }), /17 operand rows/);
    const three = inputsOf(seventeen(["x", "y1", "y2"]), SEVENTEEN_GRAPH());
    const meter = new CalculationWork();
    throwsLimit(() => calculateLowered(three, { operandRows: 18 }, meter), /18 operand rows/);
    // r (1), c1's argument (1), its eight reads (8), c2's argument (1), then seven reads of c2 fit: 18. The eighth
    // crosses on its keys, charged before the read is reserved: 16 reads reserved, 16 lookups.
    assert.deepEqual([meter.reads, meter.lookups], [16, 16]);
  });
  test("occurrences: six per row with on true, three with on false; fit and cross by one", () => {
    const graph = graphOf(GATE, []);
    const on = inputsOf(gate(true, [5, 6], 5, [6]), graph);
    assert.equal(calculateLowered(on, { occurrences: 12 }).ok, true);
    throwsLimit(() => calculateLowered(on, { occurrences: 11 }), /11 executed expression occurrences/);
    const off = inputsOf(gate(false, [5, 6], 5, [5, 6]), graph);
    assert.equal(calculateLowered(off, { occurrences: 6 }).ok, true);
    throwsLimit(() => calculateLowered(off, { occurrences: 5 }), /5 executed expression occurrences/);
  });
  test("the Number comparison guard: 1,024 × 1,024 width units fit, 1,025 × 1,024 stop", () => {
    const D = (1n << 8184n) + 1n;
    const claim = (n: bigint) => item({
      pin: GATE_PIN, publications: [], at: null,
      args: [[0, boolPair(true)], [1, pair(A_T, ar(ar(ar(int(n), "01"))))], [2, ar("01", ar("01", int(D)))]], slots: [], restrictions: [], requests: [],
      outputs: record([["kept", A_T, ar(ar(ar(int(n), "01")))]]), candidates: record([]),
    });
    const graph = graphOf(GATE, []);
    assert.equal(stage(claim(1n << 8184n), graph), "pass");
    throwsLimit(() => calculateBasis(inputsOf(claim(1n << 8192n), graph)), /Number comparison/);
  });
  // A product of n/1 by itself reserves w·w + 1·1 + (w + w)(1 + 1) = w² + 4w + 1 units for w octets:
  // 1,048,573 at w = 1,022 fits the 1,048,576 of one run; 1,050,622 at w = 1,023 does not.
  test("arithmetic units: a square of a 1,022-octet Number fits, of a 1,023-octet one stops", () => {
    const SQUARE = program({
      params: [decl.param("x", "value", "01")],
      instructions: [decl.ins("v", ar(tx("values"), rec(["n", "01"]), ar(X.record(["n", X.bin("mul", X.param("x"), X.param("x"))]))))],
      outputs: [decl.out("o", A_T, opd("v", "rows"))],
    });
    const graph = graphOf(SQUARE, []);
    const claim = (x: bigint) => item({
      pin: sha(SQUARE), publications: [], at: null, args: [[0, ar("01", ar(int(x), "01"))]], slots: [], restrictions: [], requests: [],
      outputs: record([["o", A_T, ar(ar(ar(int(x * x), "01")))]]), candidates: record([]),
    });
    assert.equal(stage(claim(1n << 8172n), graph), "pass");
    throwsLimit(() => calculateBasis(inputsOf(claim(1n << 8180n), graph)), /1048576 arithmetic units/);
  });
  test("wide fractions compare exactly in the result: equal reduced pairs pass; a last octet of the denominator differs and fails", () => {
    // Gate with on false keeps a; a's one row is 3^600 / 2^4000, reduced (odd over a power of two).
    const x = 3n ** 600n;
    const y = 1n << 4000n;
    const row = (n: bigint, d: bigint) => ar(ar(int(n), int(d)));
    const claim = (d: bigint) => item({
      pin: GATE_PIN, publications: [], at: null, args: [[0, boolPair(false)], [1, pair(A_T, ar(row(x, y)))], [2, numberPair(5)]], slots: [], restrictions: [], requests: [],
      outputs: record([["kept", A_T, ar(row(x, d))]]), candidates: record([]),
    });
    const graph = graphOf(GATE, []);
    assert.equal(stage(claim(y), graph), "pass");
    // The same width, one octet different: 2^4000 + 2^8 has the same octet count and is still coprime with the odd x.
    assert.equal(stage(claim(y + (1n << 8n)), graph), "fail");
  });
  test("result nodes: the root's join (22) then the child's expand (14) share one allowance; fit at 36, cross at 35 in the child", () => {
    const inputs = inputsOf(formsClaim(), FORMS_GRAPH());
    assert.equal(calculateLowered(inputs, { resultNodes: 36 }).ok, true);
    const meter = new CalculationWork();
    throwsLimit(() => calculateLowered(inputs, { resultNodes: 35 }, meter), /35 result nodes/);
    assert.equal(meter.calls, 1);
    throwsLimit(() => calculateLowered(inputs, { resultNodes: 21 }), /21 result nodes/);
  });
  test("the typed union keeps its 65,536-node bound: two components of 4,000 distinct Pointers each at one key stop", () => {
    const PTRS = program({
      params: [decl.param("q", "relation", REFS_T)], slots: [decl.slot("s")],
      instructions: [decl.ins("h", I_.read("s", "pointers", opd("q"))), decl.ins("v", I_.project(opd("h", "rows"), X.record()))],
      outputs: [decl.out("o", ar("0d", rec()), opd("v", "rows"))],
    });
    const PTR_T = ar("0d", rec(["key", REF_KEY_T], ["value", POINTER_T]));
    const rows = (from: number) => Array.from({ length: 4000 }, (_, i) => ar(refKey(A_REF), pointer(null, 0, A_REF, `r${String(from + i).padStart(5, "0")}`, tg.text("t"))));
    const e = (name: string, from: number): Entry => ({
      name, index: "pointers", key: pair(REF_KEY_T, refKey(A_REF)), issuers: [[K, true]], qualification: "01", response: pair(PTR_T, ar(...rows(from))),
    });
    const h = item({
      pin: sha(PTRS), publications: [], at: null, args: [[0, pair(REFS_T, ar(refKey(A_REF)))]], slots: [[["aa", "53", "01", []], ["z", "53", "01", []]]],
      restrictions: [], requests: [e("aa", 0), e("z", 4000)], outputs: record([["o", ar("0d", rec()), ar("80")]]), candidates: record([]),
    });
    const meter = new CalculationWork();
    throwsLimit(() => calculateBasis(inputsOf(h, graphOf(PTRS, [])), meter), /65536 expanded nodes/);
    assert.deepEqual([meter.lookups, meter.unions], [2, 0]);
  });
});

// The forms root of ./calculation-forms.test.ts in brief: join j over a, and the call c1 whose child expands w.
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
/**
 * a = {5, 6, 7}, lim 5. j: type 6 nodes (Set, record, two records of one Number) + Set payload 1 +
 * 5 per pair × 3 = 22. e over w = {6, 7}: type 5 + payload 1 + 4 per row × 2 = 14.
 */
function formsClaim(): string {
  const n = (x: number) => ar(num(x));
  return item({
    pin: sha(FORMS_ROOT), publications: [], at: null, args: [[0, ar("01", num(5))], [1, aPair([5, 6, 7])]], slots: [], restrictions: [], requests: [],
    outputs: record([["opened", E_T, ar(ar(n(6), num(6)), ar(n(7), num(7)))], ["pairs", J_T, ar(...[5, 6, 7].map((x) => ar(n(x), n(x))))]]),
    candidates: record([]),
  });
}

// ---------------------------------------------------------------------------------------------
// Orders of faults by counters, handles, copies, positions and direct helper imports

describe("orders, handles, copies and positions", () => {
  test("an unused entry is found before a result mismatch: no field is compared", () => {
    const R = graphOf(R_PROGRAM, []);
    const extra = entry({ key: pair(REF_KEY_T, refKey("ff".repeat(32))), response: pair(H_T, "80") });
    const meter = new CalculationWork();
    // o claims one empty record (wrong) and an extra entry for L is supplied.
    const h = item({ ...S_SPEC, requests: [entry(), extra], outputs: record([["o", ar("0d", rec()), ar("80")]]) });
    assert.equal(stage(h, R, meter), "fail");
    assert.deepEqual([meter.visits, meter.fields, meter.negatives], [2, 0, 1]);
    // A negative answer is exactly { ok: false }: no calculation, reason or site.
    const r = calculateBasis(inputsOf(h, R));
    assert.deepEqual(r, { ok: false });
    assert.deepEqual(Object.keys(r), ["ok"]);
    assert.ok(Object.isFrozen(r));
  });
  test("misuse throws TypeError: forged, proxied or wrong handles and meters, raised limits; bad positions throw RangeError", () => {
    const c = calculated(item(S_SPEC), graphOf(R_PROGRAM, []));
    const inputs = calculationInputs(c);
    const forged = Object.create(BasisCalculation.prototype) as BasisCalculation;
    for (const bad of [forged, new Proxy(c, {}), inputs, {}, null]) {
      assert.throws(() => calculationReads(bad as never), TypeError);
      assert.equal(isBasisCalculation(bad), false);
    }
    assert.throws(() => calculateBasis(new Proxy(inputs, {}) as never), TypeError);
    assert.throws(() => calculateBasis(c as never), TypeError);
    assert.throws(() => calculateBasis(inputs, {} as never), TypeError);
    assert.throws(() => calculateBasis(inputs, new Proxy(new CalculationWork(), {})), TypeError);
    assert.throws(() => calculateWith(inputs, new CalculationWork(), { ...CALCULATION_LIMITS, reads: 17 }), TypeError);
    assert.throws(() => loweredCalculation({ ...CALCULATION_LIMITS, uses: 1.5 }), TypeError);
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
    // Values and run handles are sealed and shared: the same Value at every inspection.
    assert.equal(calculationField(c, "outputs", 0), calculationField(c, "outputs", 0));
    assert.ok(Object.isFrozen(calculationField(c, "outputs", 0)));
  });
  test("the key stays private whichever module a direct caller loads first", () => {
    // A prior import by this test file would hide a cycle or a first-caller key claim.
    for (const first of ["value", "internal/inputs", "internal/calculation", "internal/sequence", "invocation"]) {
      const probe = spawnSync(process.execPath, ["--input-type=module", "-e", `
        import assert from "node:assert/strict";
        const load = name => import(new URL(name + ".ts", ${JSON.stringify(new URL("../src/", import.meta.url))}));
        if (${JSON.stringify(first)} === "internal/calculation") {
          const leaf = await load("internal/calculation-key").catch(e => {
            if (e.code !== "ERR_MODULE_NOT_FOUND") throw e;
            return {};
          });
          assert.equal("claimCalculationKey" in leaf, false);
        }
        await load(${JSON.stringify(first)});
        const { calculationEvaluator, ExpressionWork } = await load("value");
        const guard = await load("internal/calculation");
        assert.equal("claimCalculationKey" in guard, false);
        for (const key of [undefined, guard, guard.requireCalculationKey, Symbol("basis calculation")]) {
          assert.throws(() => calculationEvaluator(key, new ExpressionWork(), 1, 1), TypeError);
        }
        assert.equal(typeof (await load("calculation")).calculateBasis, "function");
      `], { timeout: 15_000, encoding: "utf8" });
      assert.equal(probe.status, 0, first + ": " + probe.stderr);
    }
  });
  test("direct helper imports keep the boundary: the key has one holder; the sparse evaluator and the inputs state need it", () => {
    assert.throws(() => calculationEvaluator(Symbol("basis calculation"), new ExpressionWork(), 1, 1), TypeError);
    assert.throws(() => inputsStateFor(Symbol("basis calculation"), calculationInputs(calculated(item(S_SPEC), graphOf(R_PROGRAM, [])))), TypeError);
  });
  test("no weakened binding check on existing entries: a missing binding still refuses", () => {
    const decls = [["r", "relation", { kind: "set", of: { kind: "record", fields: [["n", { kind: "number" }]] } }], ["lim", "value", { kind: "number" }]] as const;
    const op = checkOperation(["where", ["r"], ["gt", ["field", ["row"], "n"], ["param", "lim"]]], decls as never);
    assert.ok(op.ok);
    const r = makeValue({ kind: "set", of: { kind: "record", fields: [["n", { kind: "number" }]] } }, [], undefined);
    assert.ok(r.ok);
    assert.deepEqual(runOperation(op.operation, [["r", r.value]]), { ok: false, reason: "invalid-binding" });
    const ev = programEvaluator(new ExpressionWork(), 100, 100);
    assert.deepEqual(ev.operation(op.operation, [["r", r.value]]), { ok: false, reason: "invalid-binding" });
  });
});
