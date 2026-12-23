import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { Limits } from "../src/limits.ts";
import { ExecutionLimit } from "../src/limits.ts";
import { checkProgram, type ProgramGraph } from "../src/program.ts";
import { runInstruction, runProgramContext, type RunProgramResult } from "../src/internal/program.ts";
import { inspectValue, type Value } from "../src/value.ts";
import { checkExpression } from "../src/internal/value/expression.ts";
import { checkValues, runValues } from "../src/internal/value/relation.ts";
import { runExpression } from "../src/internal/value/evaluate.ts";
import { type ParameterDeclaration } from "../src/internal/value/plan.ts";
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

const stops = (f: () => unknown) => assert.throws(f, ExecutionLimit);
const graphs = new Map<string, ProgramGraph>();
const G = (h: string, items: string[] = []) => {
  let g = graphs.get(h);
  if (g === undefined) graphs.set(h, (g = graphOf(h, items)));
  return g;
};
const SELECTION = ["ordered", "distinct"];
const run = (h: string, limits?: Limits, mask = 7): RunProgramResult =>
  runProgramContext(G(h), argsOf(mask), SELECTION, null, [], [], [], () => true, limits);
const inputsFor = (h: string) => {
  const p = retain({ selection: () => selectionOf(h, []), args: () => argsOf(7), answers: SELECTION, candidates: ["eligible"], table: () => [] });
  return inputsOf(itemsOf(p).basis, G(h));
};

describe("Compare at mask 7: defaults pass and lowered limits stop on both paths", () => {
  test("run and calculation pass defaults with exact node counts; lowered steps and runNodes stop", () => {
    const r = run(COMPARE);
    fits(r);
    assert.ok(r.ok);
    const nodes = [2, 3].map((k) => {
      const x = runInstruction(r.run, k);
      assert.ok(x.executed && x.operation !== null);
      return x.operation.resultNodes;
    });
    assert.deepEqual(nodes, [29, 21]);
    stops(() => run(COMPARE, { steps: 50 }));
    stops(() => run(COMPARE, { runNodes: 150 }));
    stops(() => checkProgram(unhex(COMPARE), { steps: 5 }));
    const inputs = inputsFor(COMPARE);
    assert.ok(calculateLowered(inputs, {}).ok);
    stops(() => calculateLowered(inputs, { steps: 50 }));
    stops(() => calculateLowered(inputs, { runNodes: 150 }));
  });
  test("variant 3 passes defaults and stops under lowered steps on both paths", () => {
    const v3 = compare({ variant: 3 });
    fits(run(v3));
    stops(() => run(v3, { steps: 50 }));
    assert.ok(calculateLowered(inputsFor(v3), {}).ok);
    stops(() => calculateLowered(inputsFor(v3), { steps: 50 }));
  });
});

const P = [decl.param("offers", "relation", OFFERS_T)];
const COMPARE_IFACE = iface(P, [], [port("ordered", ORDERED_T), port("distinct", DISTINCT_T), port("eligible", OFFERS_T)]);
const compareCall = () => call("compare", [arg("offers", "relation", opd("offers"))], [], ["ordered", "distinct"]);
const TWICE = clean(ar(tx("rhizomatic.program"), "02", tx("preview.1"), ar(...P), ar(), ar(imp("compare", sha(COMPARE), COMPARE_IFACE)),
  ar(decl.ins("a", compareCall()), decl.ins("b", compareCall())),
  ar(decl.out("ao", ORDERED_T, opd("a", "ordered")), decl.out("bd", DISTINCT_T, opd("b", "distinct")))));
describe("a later call crossing", () => {
  const runTwice = (limits?: Limits) =>
    runProgramContext(G(TWICE, [COMPARE]), argsOf(7), ["ao", "bd"], null, [], [], [], () => true, limits);
  test("defaults pass and lowered steps stop on both paths", () => {
    fits(runTwice());
    stops(() => runTwice({ steps: 100 }));
    const p = retain({ selection: () => selectionOf(TWICE, [COMPARE]), args: () => argsOf(7), answers: ["ao", "bd"], table: () => [] });
    const inputs = inputsOf(itemsOf(p).basis, G(TWICE, [COMPARE]));
    assert.ok(calculateLowered(inputs, {}).ok);
    stops(() => calculateLowered(inputs, { steps: 100 }));
  });
});

const bools = (n: number, v = true) => make(list(bool), Array.from({ length: n }, () => B(v)));
const TRUE = ["literal", make(bool, B(true))];
const FALSE = ["literal", make(bool, B(false))];
const runOf = (syntax: unknown, params: ParameterDeclaration[] = [], bindings: [string, Value][] = [], limits?: Limits) => {
  const c = checkExpression(syntax, undefined, params, limits);
  assert.ok(c.ok);
  const r = runExpression(c.expression, undefined, bindings, limits);
  assert.ok(r.ok);
  return r.value;
};

describe("the size of one constructed value", () => {
  test("a List of 65,533 Bools fits at valueNodes 65,536 and one more stops; a Set of 65,534 equal Bools fits", () => {
    const cap: Limits = { valueNodes: 65_536 };
    const items = (n: number) => Array.from({ length: n }, () => TRUE);
    runOf(["list", bool, items(65_533)], [], [], cap);
    const c = checkExpression(["list", bool, items(65_534)], undefined, []);
    assert.ok(c.ok);
    stops(() => runExpression(c.expression, undefined, [], cap));
    const v = runOf(["set", bool, items(65_534)], [], [], cap);
    assert.deepEqual(inspectValue(v).value, [B(true)]);
  });
  test("a wide shared payload counts on every List copy and once on a Set", () => {
    const cap: Limits = { valueNodes: 65_536 };
    const wide = bools(30_000);
    const params: ParameterDeclaration[] = [["w", "value", list(bool)]];
    const binding: [string, Value][] = [["w", wide]];
    const w = ["param", "w"];
    runOf(["list", list(bool), [w, w]], params, binding, cap);
    const c = checkExpression(["list", list(bool), [w, w, w]], undefined, params);
    assert.ok(c.ok);
    stops(() => runExpression(c.expression, undefined, binding, cap));
    runOf(["set", list(bool), [w, w, w, w]], params, binding, cap);
  });
});

describe("arithmetic and comparison crossings", () => {
  const X_ = (w: number) => make(num, { kind: "number", numerator: 256n ** BigInt(w - 1), denominator: 1n });
  test("a repeated item is charged on each run under lowered arithmetic", () => {
    const params: ParameterDeclaration[] = [["x", "value", num], ["y", "value", num]];
    const xx = ["mul", ["param", "x"], ["param", "x"]];
    const yy = ["mul", ["param", "y"], ["param", "y"]];
    const binding: [string, Value][] = [["x", X_(724)], ["y", X_(800)]];
    for (const tag of ["set", "list"]) {
      const c = checkExpression([tag, num, [xx, xx]], undefined, params);
      assert.ok(c.ok);
      stops(() => runExpression(c.expression, undefined, binding, { arithmetic: 1_048_576 }));
      for (const items of [[xx, yy], [yy, xx]] as const) {
        const d = checkExpression([tag, num, items], undefined, params);
        assert.ok(d.ok);
        stops(() => runExpression(d.expression, undefined, binding, { arithmetic: 1_048_576 }));
      }
    }
  });

  test("values: passes under default limits and stops under lowered steps", () => {
    const cond = (n: number): unknown => {
      const leaf = (i: number) => (i === n - 1 ? ["eq", ["param", "y1"], ["param", "y2"]] : ["eq", ["param", "x1"], ["param", "x2"]]);
      const tree = (lo: number, hi: number): unknown => (hi - lo === 1 ? leaf(lo) : ["and", tree(lo, lo + Math.floor((hi - lo) / 2)), tree(lo + Math.floor((hi - lo) / 2), hi)]);
      return tree(0, n);
    };
    const params: ParameterDeclaration[] = [["x1", "value", list(bool)], ["x2", "value", list(bool)], ["y1", "value", list(bool)], ["y2", "value", list(bool)]];
    const R = record(["f", set(bool)]);
    const item = ["values", R, [["record", [["f", ["if", cond(16), ["set", bool, [TRUE, FALSE]], ["set", bool, []]]]]]]];
    const checked = checkValues(item, params);
    assert.ok(checked.ok);
    const bind: [string, Value][] = [["x1", bools(200)], ["x2", bools(200)], ["y1", bools(200)], ["y2", bools(200)]];
    const ok = runValues(checked.values, bind);
    assert.ok(ok.ok);
    assert.deepEqual(inspectValue(ok.run.result).value, [[["f", [B(false), B(true)]]]]);
    stops(() => runValues(checked.values, bind, { steps: 1_000 }));
  });

  test("Set construction shares the step budget across Sets in one expression and across call arguments", () => {
    const L = bools(200);
    const params: ParameterDeclaration[] = [["l", "value", list(bool)]];
    const binding: [string, Value][] = [["l", L]];
    const copies = (n: number) => ["set", list(bool), Array.from({ length: n }, () => ["param", "l"])];
    runOf(copies(20), params, binding);
    const c = checkExpression(copies(20), undefined, params);
    assert.ok(c.ok);
    stops(() => runExpression(c.expression, undefined, binding, { steps: 1_000 }));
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
    const args = (): [string, Value][] => [["l", value(standalone(LB, ar(...Array.from({ length: 200 }, () => "f5"))))], ["one", value(standalone(ONE_T, ar(ar())))]];
    const go = (h: string, limits?: Limits) =>
      runProgramContext(graphOf(h, [CHILD]), args(), ["rows"], null, [], [], [], () => true, limits);
    fits(go(parent(10, 10)));
    stops(() => go(parent(10, 10), { steps: 1_000 }));
  });
});
