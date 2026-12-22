import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { ExecutionLimit } from "../src/restricted.ts";
import { runInstruction, type ProgramGraph, type RunProgramResult } from "../src/program.ts";
import { checkProgramWith, lowered, PROGRAM_LIMITS, runContextWith, type ProgramLimits } from "../src/internal/program.ts";
import {
  checkExpression, checkValues, inspectValue, runExpression, runValues, type ParameterDeclaration,
  type Value,
} from "../src/value.ts";
import { calculateLowered, inputsOf } from "./calculation-fixture.ts";
import { graphOf, value } from "./restrictions-helpers.ts";
import { retain } from "./retain-fixture.ts";
import { selectionOf } from "./root-fixture.ts";
import { arg, call, iface, imp, port } from "./calls-fixture.ts";
import { standalone } from "./policy-fixture.ts";
import { ar, clean, decl, itemsOf, OFFERS_T, opd, sha, tx, unhex, X } from "./prefer-fixture.ts";
import { argsOf, compare, COMPARE, ctor, DISTINCT_T, ORDERED_T } from "./compare-fixture.ts";
import { fits } from "./helpers/programs.ts";
import { B, bool, list, num, record, set } from "./helpers/types.ts";
import { make } from "./helpers/values.ts";

const stops = (f: () => unknown, pattern?: RegExp) => assert.throws(f, pattern === undefined ? ExecutionLimit : pattern);
const graphs = new Map<string, ProgramGraph>();
const G = (h: string, items: string[] = []) => {
  let g = graphs.get(h);
  if (g === undefined) graphs.set(h, (g = graphOf(h, items)));
  return g;
};
const SELECTION = ["ordered", "distinct"];
const run = (h: string, limits: Partial<ProgramLimits>, mask = 7): RunProgramResult =>
  runContextWith(G(h), argsOf(mask), SELECTION, null, [], [], [], () => true, lowered({ ...PROGRAM_LIMITS, ...limits }));
const inputsFor = (h: string) => {
  const p = retain({ selection: () => selectionOf(h, []), args: () => argsOf(7), answers: SELECTION, candidates: ["eligible"], table: () => [] });
  return inputsOf(itemsOf(p).basis, G(h));
};

describe("Compare at mask 7: exact fits and one below on both paths", () => {
  const BASE = { operandRows: 21, occurrences: 141, resultNodes: 172 };
  test("run path: 4 instructions, 21 operand rows, 172 result nodes, 141 occurrences; one below each stops; 29 and 21 combined nodes", () => {
    const r = run(COMPARE, BASE);
    fits(r);
    for (const k of Object.keys(BASE) as (keyof typeof BASE)[]) stops(() => run(COMPARE, { [k]: BASE[k] - 1 }));
    assert.ok(checkProgramWith(unhex(COMPARE), lowered({ ...PROGRAM_LIMITS, instructions: 4 })).ok);
    stops(() => checkProgramWith(unhex(COMPARE), lowered({ ...PROGRAM_LIMITS, instructions: 3 })));
    assert.ok(r.ok);
    const nodes = [2, 3].map((k) => {
      const x = runInstruction(r.run, k);
      assert.ok(x.executed && x.operation !== null);
      return x.operation.resultNodes;
    });
    assert.deepEqual(nodes, [29, 21]);
  });
  test("calculation: the same figures from the Basis alone", () => {
    const inputs = inputsFor(COMPARE);
    assert.ok(calculateLowered(inputs, BASE).ok);
    for (const k of Object.keys(BASE) as (keyof typeof BASE)[]) stops(() => calculateLowered(inputs, { ...BASE, [k]: BASE[k] - 1 }));
  });
  test("variant 3 adds nine occurrences on both paths", () => {
    const v3 = compare({ variant: 3 });
    fits(run(v3, { ...BASE, occurrences: 150 }));
    stops(() => run(v3, { ...BASE, occurrences: 149 }));
    assert.ok(calculateLowered(inputsFor(v3), { ...BASE, occurrences: 150 }).ok);
    stops(() => calculateLowered(inputsFor(v3), { ...BASE, occurrences: 149 }));
  });
});

const P = [decl.param("offers", "relation", OFFERS_T)];
const COMPARE_IFACE = iface(P, [], [port("ordered", ORDERED_T), port("distinct", DISTINCT_T), port("eligible", OFFERS_T)]);
const compareCall = () => call("compare", [arg("offers", "relation", opd("offers"))], [], ["ordered", "distinct"]);
const TWICE = clean(ar(tx("rhizomatic.program"), "02", tx("preview.1"), ar(...P), ar(), ar(imp("compare", sha(COMPARE), COMPARE_IFACE)),
  ar(decl.ins("a", compareCall()), decl.ins("b", compareCall())),
  ar(decl.out("ao", ORDERED_T, opd("a", "ordered")), decl.out("bd", DISTINCT_T, opd("b", "distinct")))));
// Each call runs all four of Compare's instructions: 141 occurrences, so 282; the second call's
// distinct projection runs last, so a limit of 281 stops on its very last occurrence.
describe("a later call crossing", () => {
  const runTwice = (limits: Partial<ProgramLimits>) =>
    runContextWith(G(TWICE, [COMPARE]), argsOf(7), ["ao", "bd"], null, [], [], [], () => true, lowered({ ...PROGRAM_LIMITS, ...limits }));
  test("282 occurrences fit; 281 stops in the second call's last projection, on both paths", () => {
    fits(runTwice({ occurrences: 282 }));
    stops(() => runTwice({ occurrences: 281 }));
    const p = retain({ selection: () => selectionOf(TWICE, [COMPARE]), args: () => argsOf(7), answers: ["ao", "bd"], table: () => [] });
    const inputs = inputsOf(itemsOf(p).basis, G(TWICE, [COMPARE]));
    assert.ok(calculateLowered(inputs, { occurrences: 282 }).ok);
    stops(() => calculateLowered(inputs, { occurrences: 281 }));
  });
});

const bools = (n: number, v = true) => make(list(bool), Array.from({ length: n }, () => B(v)));
const TRUE = ["literal", make(bool, B(true))];
const FALSE = ["literal", make(bool, B(false))];
const runOf = (syntax: unknown, params: ParameterDeclaration[] = [], bindings: [string, Value][] = []) => {
  const c = checkExpression(syntax, undefined, params);
  assert.ok(c.ok);
  const r = runExpression(c.expression, undefined, bindings);
  assert.ok(r.ok);
  return r.value;
};

describe("the size of one constructed value", () => {
  test("a List of 65,533 Bools fits at 65,536 nodes and one more stops; a Set of 65,534 equal Bools fits", () => {
    const items = (n: number) => Array.from({ length: n }, () => TRUE);
    runOf(["list", bool, items(65_533)]);
    const c = checkExpression(["list", bool, items(65_534)], undefined, []);
    assert.ok(c.ok);
    stops(() => runExpression(c.expression, undefined, []), /constructed value exceeds 65536/);
    const v = runOf(["set", bool, items(65_534)]);
    assert.deepEqual(inspectValue(v).value, [B(true)]);
  });
  test("a wide shared payload counts on every List copy and once on a Set", () => {
    const wide = bools(30_000);
    const params: ParameterDeclaration[] = [["w", "value", list(bool)]];
    const binding: [string, Value][] = [["w", wide]];
    const w = ["param", "w"];
    // Type 3 (List, List, Bool), payload 1 + 2 × 30,001: 60,006; a third copy reaches 90,009.
    runOf(["list", list(bool), [w, w]], params, binding);
    const c = checkExpression(["list", list(bool), [w, w, w]], undefined, params);
    assert.ok(c.ok);
    stops(() => runExpression(c.expression, undefined, binding));
    // A Set of four copies has one element: 3 + 1 + 30,001 = 30,005.
    runOf(["set", list(bool), [w, w, w, w]], params, binding);
  });
  test("a List size stop comes before a later expensive item runs", () => {
    const big = bools(40_000);
    const x = make(num, { kind: "number", numerator: 256n ** 723n, denominator: 1n });
    const params: ParameterDeclaration[] = [["b", "value", list(bool)], ["x", "value", num]];
    const costly = ["if", ["eq", ["mul", ["param", "x"], ["param", "x"]], ["param", "x"]], ["param", "b"], ["param", "b"]];
    const c = checkExpression(["list", list(bool), [["param", "b"], ["param", "b"], costly]], undefined, params);
    assert.ok(c.ok);
    stops(() => runExpression(c.expression, undefined, [["b", big], ["x", x]]));
  });
});

describe("arithmetic and comparison crossings", () => {
  // X(w) has a numerator of w octets over 1. X(w) × X(w) reserves w·w + 1·1 + (w + w)·(1 + 1) = w² + 4w + 1.
  const X_ = (w: number) => make(num, { kind: "number", numerator: 256n ** BigInt(w - 1), denominator: 1n });
  const charge = (w: number) => w * w + 4 * w + 1;
  test("a repeated item is charged on each run: the second product crosses", () => {
    assert.ok(charge(724) <= 1_048_576 && 2 * charge(724) > 1_048_576 && charge(724) + charge(800) > 1_048_576 && charge(800) <= 1_048_576);
    const params: ParameterDeclaration[] = [["x", "value", num], ["y", "value", num]];
    const xx = ["mul", ["param", "x"], ["param", "x"]];
    const yy = ["mul", ["param", "y"], ["param", "y"]];
    const binding: [string, Value][] = [["x", X_(724)], ["y", X_(800)]];
    for (const tag of ["set", "list"]) {
      const c = checkExpression([tag, num, [xx, xx]], undefined, params);
      assert.ok(c.ok);
      stops(() => runExpression(c.expression, undefined, binding));
      for (const items of [[xx, yy], [yy, xx]] as const) {
        const d = checkExpression([tag, num, items], undefined, params);
        assert.ok(d.ok);
        stops(() => runExpression(d.expression, undefined, binding));
      }
    }
  });

  test("values: the condition spends 1,048,575 components and the Set's one comparison fits; one longer and the Set stops", () => {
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
    const ok = runValues(checked.values, bind(1_022));
    assert.ok(ok.ok);
    assert.deepEqual(inspectValue(ok.run.result).value, [[["f", [B(false), B(true)]]]]);
    stops(() => runValues(checked.values, bind(1_023)), /operation run exceeds 1048576 component visits/);
  });

  test("no operation allowance: one Set allowance per root evaluation, shared by its Sets, and fresh for each value argument of a call", () => {
    // 33 equal Lists of 32,767 Bools: 32 merges of one comparison of 32,768 components, exactly 1,048,576.
    const L = bools(32_767);
    const params: ParameterDeclaration[] = [["l", "value", list(bool)]];
    const binding: [string, Value][] = [["l", L]];
    const copies = (n: number) => ["set", list(bool), Array.from({ length: n }, () => ["param", "l"])];
    runOf(copies(33), params, binding);
    const c = checkExpression(copies(34), undefined, params);
    assert.ok(c.ok);
    stops(() => runExpression(c.expression, undefined, binding), /Set construction exceeds 1048576/);
    const pair = (a: number, b: number) => ["eq", copies(a), copies(b)];
    runOf(pair(17, 17), params, binding);
    const d = checkExpression(pair(17, 18), undefined, params);
    assert.ok(d.ok);
    stops(() => runExpression(d.expression, undefined, binding), /Set construction exceeds/);
    runOf(copies(33), params, binding);
    runOf(copies(33), params, binding);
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
    const go = (h: string) =>
      runContextWith(graphOf(h, [CHILD]), args(), ["rows"], null, [], [], [], () => true, lowered(PROGRAM_LIMITS));
    fits(go(parent(33, 33)));
    stops(() => go(parent(33, 34)), /Set construction exceeds/);
  });
});
