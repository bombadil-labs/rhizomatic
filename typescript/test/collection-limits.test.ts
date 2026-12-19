// Slice 3.52 (docs/alg2/3-52-collection-items.md), evidence 5: work and stops for the List and Set
// constructors on the run path and on the calculation of a Basis, with private lowerings; crossings
// by one; a later call crossing; a comparison crossing inside a Set; an arithmetic crossing on a
// repeated item; a List size stop before a later expensive item; the exact List and Set size fits;
// the Set allowance where no other comparison allowance exists; a wide shared payload; modest growth.
//
// Hand figures for Compare variant 0 at mask 7.
//   Operand rows: the join reads offers in both roles (3 + 3), the where reads cross (9), each
//   projection reads pairs (3): 6 + 9 + 3 + 3 = 21.
//   Shared result nodes, the join only: its type is Set, {left, right} and two offer rows of eight
//   (record, key record, two Entities, mapping, source, value, writer): 18; the Set's payload node 1;
//   nine pairs of 1 + 2 × 8 = 17: 172.
//   Executed occurrences: join keys field(row, key) on three left and three right rows: 12; the where's
//   lt over two field(field(row)) on nine rows: 7 × 9 = 63; each projection's record, key (3), the
//   constructor and L and R (3 each), 11 per pair: 33 each. 141 in all. Variant 3 adds a third item
//   (3) on three pairs: 9.
//   Combined nodes of the two projections' results (not shared): ordered's type 7 (Set, record, key
//   record, two Entities, List, Text) and payload 1 + 3 × 7 = 22: 29. distinct's type 7 and payload
//   1 + 7 + 6 = 14: 21.
//
// The comparison crossing (brief, evidence 5). One values row, one field: if(C, Set(Bool, [true,
// false]), Set(Bool, [])). C conjoins 1,024 equalities in a balanced tree. Each of the first 1,023
// compares two equal List(Bool) of 1,023: one List component and 1,023 Bools, 1,024 components. The
// last compares two equal Lists of 1,022: 1,023. C spends 1,023 × 1,024 + 1,023 = 1,048,575; the Set's
// one Bool comparison takes the last component. With the last Lists one longer C spends 1,048,576
// and the Set stops before its first component.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { Target } from "../src/assertion.ts";
import { ExecutionLimit } from "../src/restricted.ts";
import { ProgramWork, runInstruction, type ProgramGraph, type RunProgramResult } from "../src/program.ts";
import { checkProgramWith, lowered, PROGRAM_LIMITS, runContextWith, type ProgramLimits } from "../src/internal/program.ts";
import { CalculationWork } from "../src/calculation.ts";
import {
  checkExpression, checkValues, ExpressionWork, inspectValue, makeValue, MAX_SET_COMPONENTS, runExpression, runValues, ValueWork, type ParameterDeclaration,
  type Value, type ValueType,
} from "../src/value.ts";
import { calculateLowered, inputsOf } from "./calculation-fixture.ts";
import { graphOf, refusal, value } from "./restrictions-helpers.ts";
import { retain } from "./retain-fixture.ts";
import { selectionOf } from "./root-fixture.ts";
import { arg, call, iface, imp, port } from "./calls-fixture.ts";
import { standalone } from "./policy-fixture.ts";
import { ar, clean, decl, itemsOf, OFFERS_T, opd, sha, tx, unhex, X } from "./prefer-fixture.ts";
import { argsOf, compare, COMPARE, ctor, DISTINCT_T, ORDERED_T } from "./compare-fixture.ts";

const fits = (r: RunProgramResult) => assert.ok(r.ok, `fits: ${refusal(r as never)}`);
const stops = (f: () => unknown, pattern?: RegExp) => assert.throws(f, pattern === undefined ? ExecutionLimit : pattern);
const graphs = new Map<string, ProgramGraph>();
const G = (h: string, items: string[] = []) => {
  let g = graphs.get(h);
  if (g === undefined) graphs.set(h, (g = graphOf(h, items)));
  return g;
};
const SELECTION = ["ordered", "distinct"];
const run = (h: string, limits: Partial<ProgramLimits>, meter = new ProgramWork(), mask = 7): RunProgramResult =>
  runContextWith(G(h), argsOf(mask), SELECTION, null, [], [], [], () => true, meter, lowered({ ...PROGRAM_LIMITS, ...limits }));
const inputsFor = (h: string) => {
  const p = retain({ selection: () => selectionOf(h, []), args: () => argsOf(7), answers: SELECTION, candidates: ["eligible"], table: () => [] });
  return inputsOf(itemsOf(p).basis, G(h));
};

describe("Compare at mask 7: exact fits and one below on both paths", () => {
  const BASE = { operandRows: 21, occurrences: 141, resultNodes: 172 };
  test("run path: 4 instructions, 21 operand rows, 172 result nodes, 141 occurrences; one below each stops; 29 and 21 combined nodes", () => {
    const m = new ProgramWork();
    const r = run(COMPARE, BASE, m);
    fits(r);
    assert.deepEqual([m.executed, m.expressions.executed], [4, 141]);
    for (const k of Object.keys(BASE) as (keyof typeof BASE)[]) stops(() => run(COMPARE, { [k]: BASE[k] - 1 }));
    assert.ok(checkProgramWith(unhex(COMPARE), new ProgramWork(), lowered({ ...PROGRAM_LIMITS, instructions: 4 })).ok);
    stops(() => checkProgramWith(unhex(COMPARE), new ProgramWork(), lowered({ ...PROGRAM_LIMITS, instructions: 3 })));
    assert.ok(r.ok);
    const nodes = [2, 3].map((k) => {
      const x = runInstruction(r.run, k);
      assert.ok(x.executed && x.operation !== null);
      return x.operation.resultNodes;
    });
    assert.deepEqual(nodes, [29, 21]);
    // The projections' own sizes do not draw on the shared result allowance: 172 is the join alone.
  });
  test("calculation: the same figures from the Basis alone, constructor work included", () => {
    const inputs = inputsFor(COMPARE);
    const meter = new CalculationWork();
    assert.ok(calculateLowered(inputs, BASE, meter).ok);
    assert.deepEqual([meter.instructions, meter.expression.executed], [4, 141]);
    for (const k of Object.keys(BASE) as (keyof typeof BASE)[]) stops(() => calculateLowered(inputs, { ...BASE, [k]: BASE[k] - 1 }));
  });
  test("variant 3 adds nine occurrences on both paths", () => {
    const v3 = compare({ variant: 3 });
    const m = new ProgramWork();
    fits(run(v3, { ...BASE, occurrences: 150 }, m));
    assert.equal(m.expressions.executed, 150);
    stops(() => run(v3, { ...BASE, occurrences: 149 }));
    const c = new CalculationWork();
    assert.ok(calculateLowered(inputsFor(v3), { ...BASE, occurrences: 150 }, c).ok);
    assert.equal(c.expression.executed, 150);
    stops(() => calculateLowered(inputsFor(v3), { ...BASE, occurrences: 149 }));
  });
});

// ---------------------------------------------------------------------------------------------
// A later call crossing

const P = [decl.param("offers", "relation", OFFERS_T)];
const COMPARE_IFACE = iface(P, [], [port("ordered", ORDERED_T), port("distinct", DISTINCT_T), port("eligible", OFFERS_T)]);
const compareCall = () => call("compare", [arg("offers", "relation", opd("offers"))], [], ["ordered", "distinct"]);
const TWICE = clean(ar(tx("rhizomatic.program"), "02", tx("preview.1"), ar(...P), ar(), ar(imp("compare", sha(COMPARE), COMPARE_IFACE)),
  ar(decl.ins("a", compareCall()), decl.ins("b", compareCall())),
  ar(decl.out("ao", ORDERED_T, opd("a", "ordered")), decl.out("bd", DISTINCT_T, opd("b", "distinct")))));
// Each call runs all four of Compare's instructions: 141 occurrences, so 282; the second call's
// distinct projection runs last, so a limit of 281 stops on its very last occurrence.
describe("a later call crossing", () => {
  const runTwice = (limits: Partial<ProgramLimits>, m = new ProgramWork()) =>
    runContextWith(G(TWICE, [COMPARE]), argsOf(7), ["ao", "bd"], null, [], [], [], () => true, m, lowered({ ...PROGRAM_LIMITS, ...limits }));
  test("282 occurrences fit; 281 stops in the second call's last projection, on both paths", () => {
    const m = new ProgramWork();
    fits(runTwice({ occurrences: 282 }, m));
    assert.equal(m.expressions.executed, 282);
    const m2 = new ProgramWork();
    stops(() => runTwice({ occurrences: 281 }, m2));
    assert.equal(m2.expressions.executed, 281);
    const p = retain({ selection: () => selectionOf(TWICE, [COMPARE]), args: () => argsOf(7), answers: ["ao", "bd"], table: () => [] });
    const inputs = inputsOf(itemsOf(p).basis, G(TWICE, [COMPARE]));
    const c = new CalculationWork();
    assert.ok(calculateLowered(inputs, { occurrences: 282 }, c).ok);
    assert.equal(c.expression.executed, 282);
    const c2 = new CalculationWork();
    stops(() => calculateLowered(inputs, { occurrences: 281 }, c2));
    assert.equal(c2.expression.executed, 281);
  });
});

// ---------------------------------------------------------------------------------------------
// Standalone figures

type Ty = ValueType;
const bool: Ty = { kind: "bool" };
const num: Ty = { kind: "number" };
const list = (of: Ty): Ty => ({ kind: "list", of });
const set = (of: Ty): Ty => ({ kind: "set", of });
const record = (...fields: [string, Ty][]): Ty => ({ kind: "record", fields });
function make(type: Ty, input: unknown): Value {
  const r = makeValue(type, input, new ValueWork());
  assert.ok(r.ok);
  return r.value;
}
const B = (value: boolean): Target => ({ kind: "bool", value });
const bools = (n: number, v = true) => make(list(bool), Array.from({ length: n }, () => B(v)));
const TRUE = ["literal", make(bool, B(true))];
const FALSE = ["literal", make(bool, B(false))];
const runOf = (syntax: unknown, params: ParameterDeclaration[] = [], bindings: [string, Value][] = [], m = new ExpressionWork()) => {
  const c = checkExpression(syntax, undefined, params, m);
  assert.ok(c.ok);
  const r = runExpression(c.expression, undefined, bindings, m);
  assert.ok(r.ok);
  return r.value;
};

describe("the size of one constructed value", () => {
  test("a List of 65,533 Bools fits at 65,536 nodes and one more stops; a Set of 65,534 equal Bools fits at four nodes with 65,533 components", () => {
    const items = (n: number) => Array.from({ length: n }, () => TRUE);
    const m = new ExpressionWork();
    runOf(["list", bool, items(65_533)], [], [], m);
    assert.equal(m.constructedNodes, 65_536);
    const c = checkExpression(["list", bool, items(65_534)], undefined, []);
    assert.ok(c.ok);
    stops(() => runExpression(c.expression, undefined, []), /constructed value exceeds 65536/);
    const s = new ExpressionWork();
    const v = runOf(["set", bool, items(65_534)], [], [], s);
    assert.deepEqual(inspectValue(v).value, [B(true)]);
    // Two type nodes and two payload nodes; one comparison per merge, n − 1 merges.
    assert.deepEqual([s.constructedNodes, s.values.comparisons, s.values.components], [4, 65_533, 65_533]);
  });
  test("a wide shared payload counts on every List copy and once on a Set", () => {
    const wide = bools(30_000);
    const params: ParameterDeclaration[] = [["w", "value", list(bool)]];
    const binding: [string, Value][] = [["w", wide]];
    const w = ["param", "w"];
    // Type 3 (List, List, Bool), payload 1 + 2 × 30,001: 60,006; a third copy reaches 90,009.
    const m = new ExpressionWork();
    runOf(["list", list(bool), [w, w]], params, binding, m);
    assert.equal(m.constructedNodes, 60_006);
    const c = checkExpression(["list", list(bool), [w, w, w]], undefined, params);
    assert.ok(c.ok);
    stops(() => runExpression(c.expression, undefined, binding));
    // A Set of four copies has one element: 3 + 1 + 30,001 = 30,005. Its three comparisons visit 30,001 components each.
    const s = new ExpressionWork();
    runOf(["set", list(bool), [w, w, w, w]], params, binding, s);
    assert.deepEqual([s.constructedNodes, s.values.comparisons, s.values.components], [30_005, 3, 3 * 30_001]);
  });
  test("a List size stop comes before a later expensive item runs", () => {
    const big = bools(40_000);
    const x = make(num, { kind: "number", numerator: 256n ** 723n, denominator: 1n });
    const params: ParameterDeclaration[] = [["b", "value", list(bool)], ["x", "value", num]];
    const costly = ["if", ["eq", ["mul", ["param", "x"], ["param", "x"]], ["param", "x"]], ["param", "b"], ["param", "b"]];
    const c = checkExpression(["list", list(bool), [["param", "b"], ["param", "b"], costly]], undefined, params);
    assert.ok(c.ok);
    const m = new ExpressionWork();
    stops(() => runExpression(c.expression, undefined, [["b", big], ["x", x]], m));
    // The two copies already exceed 65,536 nodes; the product never reserves.
    assert.deepEqual([m.executed, m.arithmeticUnits, m.constructedNodes], [3, 0, 0]);
  });
});

describe("arithmetic and comparison crossings", () => {
  // X(w) has a numerator of w octets over 1. X(w) × X(w) reserves w·w + 1·1 + (w + w)·(1 + 1) = w² + 4w + 1.
  const X_ = (w: number) => make(num, { kind: "number", numerator: 256n ** BigInt(w - 1), denominator: 1n });
  const charge = (w: number) => w * w + 4 * w + 1;
  test("a repeated item is charged on each run: the second product crosses with the first kept, in written order", () => {
    assert.ok(charge(724) <= 1_048_576 && 2 * charge(724) > 1_048_576 && charge(724) + charge(800) > 1_048_576 && charge(800) <= 1_048_576);
    const params: ParameterDeclaration[] = [["x", "value", num], ["y", "value", num]];
    const xx = ["mul", ["param", "x"], ["param", "x"]];
    const yy = ["mul", ["param", "y"], ["param", "y"]];
    const binding: [string, Value][] = [["x", X_(724)], ["y", X_(800)]];
    for (const tag of ["set", "list"]) {
      const m = new ExpressionWork();
      const c = checkExpression([tag, num, [xx, xx]], undefined, params);
      assert.ok(c.ok);
      stops(() => runExpression(c.expression, undefined, binding, m));
      assert.equal(m.arithmeticUnits, charge(724), tag);
      // Items run left to right: x first keeps x's charge, y first keeps y's.
      for (const [items, kept] of [[[xx, yy], charge(724)], [[yy, xx], charge(800)]] as const) {
        const k = new ExpressionWork();
        const d = checkExpression([tag, num, items], undefined, params);
        assert.ok(d.ok);
        stops(() => runExpression(d.expression, undefined, binding, k));
        assert.equal(k.arithmeticUnits, kept, `${tag} ${kept}`);
      }
    }
  });

  test("values: the condition spends 1,048,575 components and the Set's one comparison fits; one longer and the Set stops before its first", () => {
    const cond = (n: number): unknown => {
      // A balanced tree of n leaves: leaves 0 .. n − 2 compare x1, x2 and the last y1, y2.
      const leaf = (i: number) => (i === n - 1 ? ["eq", ["param", "y1"], ["param", "y2"]] : ["eq", ["param", "x1"], ["param", "x2"]]);
      const tree = (lo: number, hi: number): unknown => (hi - lo === 1 ? leaf(lo) : ["and", tree(lo, lo + Math.floor((hi - lo) / 2)), tree(lo + Math.floor((hi - lo) / 2), hi)]);
      return tree(0, n);
    };
    const params: ParameterDeclaration[] = [["x1", "value", list(bool)], ["x2", "value", list(bool)], ["y1", "value", list(bool)], ["y2", "value", list(bool)]];
    const R = record(["f", set(bool)]);
    const item = ["values", R, [["record", [["f", ["if", cond(1_024), ["set", bool, [TRUE, FALSE]], ["set", bool, []]]]]]]];
    const checked = checkValues(item, params);
    assert.ok(checked.ok);
    const bind = (last: number): [string, Value][] => [["x1", bools(1_023)], ["x2", bools(1_023)], ["y1", bools(last)], ["y2", bools(last)]];
    const m = new ExpressionWork();
    const ok = runValues(checked.values, bind(1_022), m);
    assert.ok(ok.ok);
    assert.equal(m.values.components, 1_048_576);
    assert.deepEqual(inspectValue(ok.run.result).value, [[["f", [B(false), B(true)]]]]);
    const k = new ExpressionWork();
    stops(() => runValues(checked.values, bind(1_023), k), /operation run exceeds 1048576 component visits/);
    assert.equal(k.values.components, 1_048_576);
    // The Set's comparison was counted but not one of its components.
    assert.equal(k.values.comparisons, 1_025);
  });

  test("no operation allowance: one Set allowance per root evaluation, shared by its Sets, and fresh for each value argument of a call", () => {
    // 33 equal Lists of 32,767 Bools: 32 merges of one comparison of 32,768 components, exactly 1,048,576.
    const L = bools(32_767);
    const params: ParameterDeclaration[] = [["l", "value", list(bool)]];
    const binding: [string, Value][] = [["l", L]];
    const copies = (n: number) => ["set", list(bool), Array.from({ length: n }, () => ["param", "l"])];
    const m = new ExpressionWork();
    runOf(copies(33), params, binding, m);
    assert.deepEqual([m.values.comparisons, m.values.components], [32, MAX_SET_COMPONENTS]);
    const c = checkExpression(copies(34), undefined, params);
    assert.ok(c.ok);
    const k = new ExpressionWork();
    stops(() => runExpression(c.expression, undefined, binding, k), /Set construction exceeds 1048576/);
    assert.equal(k.values.components, MAX_SET_COMPONENTS);
    // Two Sets in one evaluation share the allowance: 16 + 16 merges fit; 16 + 17 do not. The equality
    // between them is not Set construction and has no allowance here.
    const pair = (a: number, b: number) => ["eq", copies(a), copies(b)];
    runOf(pair(17, 17), params, binding);
    const d = checkExpression(pair(17, 18), undefined, params);
    assert.ok(d.ok);
    stops(() => runExpression(d.expression, undefined, binding), /Set construction exceeds/);
    // Each runExpression call starts afresh on the same meter.
    const same = new ExpressionWork();
    runOf(copies(33), params, binding, same);
    runOf(copies(33), params, binding, same);
    assert.equal(same.values.components, 2 * MAX_SET_COMPONENTS);
  });

  test("a call's value arguments: each evaluation has its own Set allowance", () => {
    const LB = ar("0c", "00");
    const SLB = ar("0d", LB);
    const ONE_T = ar("0d", ar("0e", ar()));
    const ROWS = ar("0d", ar("0e", ar(ar(tx("s"), SLB))));
    const CHILD_P = [decl.param("s", "value", SLB), decl.param("t", "value", SLB), decl.param("one", "relation", ONE_T)];
    const CHILD = clean(ar(tx("rhizomatic.program"), "02", tx("preview.1"), ar(...CHILD_P), ar(), ar(),
      ar(decl.ins("p", ar(tx("project"), opd("one"), X.record(["s", X.param("s")])))), ar(decl.out("rows", ROWS, opd("p", "rows")))));
    const copiesX = (n: number) => ctor("set", LB, Array.from({ length: n }, () => X.param("l")));
    const parent = (a: number, b: number) => clean(ar(tx("rhizomatic.program"), "02", tx("preview.1"),
      ar(decl.param("l", "value", LB), decl.param("one", "relation", ONE_T)), ar(),
      ar(imp("child", sha(CHILD), iface(CHILD_P, [], [port("rows", ROWS)]))),
      ar(decl.ins("c", call("child", [arg("s", "value", copiesX(a)), arg("t", "value", copiesX(b)), arg("one", "relation", opd("one"))], [], ["rows"]))),
      ar(decl.out("rows", ROWS, opd("c", "rows")))));
    const args = (): [string, Value][] => [["l", value(standalone(LB, ar(...Array.from({ length: 32_767 }, () => "f5"))))], ["one", value(standalone(ONE_T, ar(ar())))]];
    const go = (h: string, m = new ProgramWork()) =>
      runContextWith(graphOf(h, [CHILD]), args(), ["rows"], null, [], [], [], () => true, m, lowered(PROGRAM_LIMITS));
    // 33 copies in each of the two arguments: each fits on its own allowance.
    const m = new ProgramWork();
    fits(go(parent(33, 33), m));
    assert.equal(m.expressions.values.components, 2 * MAX_SET_COMPONENTS);
    // 34 copies in the second argument cross after the first has spent its whole allowance.
    const k = new ProgramWork();
    stops(() => go(parent(33, 34), k), /Set construction exceeds/);
    assert.equal(k.expressions.values.components, 2 * MAX_SET_COMPONENTS);
  });
});

describe("modest growth", () => {
  // The brief's merge (hand): split ⌊n/2⌋ and ⌈n/2⌉, merge with equal heads combined, counting comparisons.
  function comparisons(xs: readonly number[]): number {
    let count = 0;
    const merge = (lo: number, hi: number): number[] => {
      if (hi - lo <= 1) return xs.slice(lo, hi);
      const mid = lo + Math.floor((hi - lo) / 2);
      const a = merge(lo, mid);
      const b = merge(mid, hi);
      const out: number[] = [];
      let i = 0;
      let j = 0;
      while (i < a.length && j < b.length) {
        count += 1;
        if (a[i]! < b[j]!) out.push(a[i++]!);
        else if (a[i]! > b[j]!) out.push(b[j++]!);
        else {
          out.push(a[i]!);
          i += 1;
          j += 1;
        }
      }
      return [...out, ...a.slice(i), ...b.slice(j)];
    };
    merge(0, xs.length);
    return count;
  }
  const bound = (n: number) => {
    if (n === 0) return 0;
    const h = Math.ceil(Math.log2(n));
    return n * h - 2 ** h + 1;
  };
  test("all equal: n − 1 comparisons; all distinct ascending, descending and interleaved: the hand merge's count, within n×h − 2ʰ + 1", () => {
    const N = (z: number) => ["literal", make(num, { kind: "number", numerator: BigInt(z), denominator: 1n })];
    for (const n of [0, 1, 2, 3, 5, 8, 13, 64, 100, 257]) {
      const equal = new ExpressionWork();
      runOf(["set", num, Array.from({ length: n }, () => N(7))], [], [], equal);
      // Type 2 and payload 1, plus the one element when there is one.
      assert.deepEqual([equal.values.comparisons, equal.constructedNodes], [Math.max(n - 1, 0), n === 0 ? 3 : 4], `equal ${n}`);
      for (const [what, xs] of [
        ["ascending", Array.from({ length: n }, (_, i) => i)],
        ["descending", Array.from({ length: n }, (_, i) => n - i)],
        ["interleaved", Array.from({ length: n }, (_, i) => (i % 2 === 0 ? i : n + i))],
      ] as const) {
        const m = new ExpressionWork();
        runOf(["set", num, xs.map(N)], [], [], m);
        assert.equal(m.values.comparisons, comparisons(xs), `${what} ${n}`);
        assert.ok(m.values.comparisons <= bound(n), `${what} ${n} within the bound`);
        // Type 2 and payload 1 + n, every element distinct.
        assert.equal(m.constructedNodes, 3 + n, `${what} ${n}`);
      }
    }
  });
});
