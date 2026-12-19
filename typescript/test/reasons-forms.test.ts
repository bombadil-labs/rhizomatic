// Slice 3.55 (docs/alg2/3-55-rule-items.md), evidence 3: the checks and their order, malformed
// coordinates, forged and proxied handles and meters, returned copies, direct imports and each
// changed module loaded first in a fresh process, on the full Reasons case of ./reasons-fixture.ts.
//
// The order is: handle, meter, limits, then on a calculation the correction and pair, then test,
// site, root, the coordinates' arity and each coordinate in the table's order, and only then
// membership. Hand coordinates (§34, discovery §§19–20): at c → b (decisions row 2, pair 3) the
// source has rows 0 (a) and 1 (b) and the grants are 0–6; C's group of row 0 is {6}, so (0,5) is an
// in-range nonmember. At a → f (row 3, pair 0) row 2 is the Occurrence: its group is empty.

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { describe, test } from "node:test";
import * as calculationModule from "../src/calculation.ts";
import * as internalCalculation from "../src/internal/calculation.ts";
import { calculationSiteItems, calculationTestItems, type BasisCalculation } from "../src/calculation.ts";
import { correctionJudgment } from "../src/correct.ts";
import { runCorrection } from "../src/program.ts";
import {
  calculationRuleBudget, calculationRuleSite, calculationRuleTest, ExpressionWork, ItemInspection, judgmentSiteItems, judgmentTestItems, RULE_LIMITS,
  ValueWork, type RuleJudgment,
} from "../src/value.ts";
import { calculated } from "./calculation-fixture.ts";
import { graphOf } from "./restrictions-helpers.ts";
import { accordRun, itemsOf } from "./accord-fixture.ts";
import { REASONS } from "./reasons-fixture.ts";

let cached: { j: RuleJudgment; af: RuleJudgment; calc: BasisCalculation } | undefined;
function fixture() {
  if (cached !== undefined) return cached;
  const p = accordRun({ program: REASONS });
  assert.ok(p.r.outcome.ok);
  const step = runCorrection(p.r.outcome.run, 0, 0);
  assert.ok(step.executed);
  cached = {
    j: correctionJudgment(step.correction, 2)!, af: correctionJudgment(step.correction, 3)!,
    calc: calculated(itemsOf(p).basis, graphOf(REASONS, [])),
  };
  return cached;
}
type Site = (h: unknown, t: unknown, s: unknown, root: unknown, at: unknown, meter?: unknown, limits?: unknown) => unknown;
type Test = (h: unknown, t: unknown, meter?: unknown, limits?: unknown) => unknown;

describe("checks in order on both paths", () => {
  test("handle, meter and limits come before any position; on a calculation the correction and pair next", () => {
    const { j, calc } = fixture();
    const meter = new ExpressionWork();
    const proxyMeter = new Proxy(meter, {});
    const runSite = judgmentSiteItems as Site;
    const runTest = judgmentTestItems as Test;
    // A genuine call first, so that no earlier handle could stand in for a forged one.
    assert.ok(judgmentSiteItems(j, 0, 0, "E", [0]));
    assert.ok(calculationSiteItems(calc, 0, 3, 0, 0, "E", [0]));
    for (const bad of [{}, null, 7, calc, new Proxy(j, {}), Object.create(j as object)]) {
      assert.throws(() => runSite(bad, 0, 0, "E", [0]), TypeError);
      assert.throws(() => runTest(bad, 0), TypeError);
      assert.throws(() => runSite(bad, 99, 99, "x", "x", {}), TypeError);
      assert.throws(() => runTest(bad, 99, {}), TypeError);
    }
    for (const bad of [{}, new ValueWork(), proxyMeter, null]) {
      assert.throws(() => runSite(j, 99, 99, "x", "x", bad), TypeError);
      assert.throws(() => runTest(j, 99, bad), TypeError);
    }
    for (const bad of [{}, { ...RULE_LIMITS, steps: RULE_LIMITS.steps + 1 }, { ...RULE_LIMITS, units: -1 }, null]) {
      assert.throws(() => runSite(j, 99, 99, "x", "x", meter, bad), TypeError);
      assert.throws(() => runTest(j, 99, meter, bad), TypeError);
    }
    const cs = calculationSiteItems as unknown as (x: unknown, c: unknown, p: unknown, ...r: unknown[]) => unknown;
    const ct = calculationTestItems as unknown as (x: unknown, c: unknown, p: unknown, ...r: unknown[]) => unknown;
    for (const bad of [{}, null, j, new Proxy(calc, {})]) {
      assert.throws(() => cs(bad, 0, 3, 0, 0, "E", [0]), TypeError);
      assert.throws(() => ct(bad, 0, 3, 0), TypeError);
      assert.throws(() => cs(bad, 99, 99, 99, 99, "x", "x", {}), TypeError);
      assert.throws(() => ct(bad, 99, 99, 99, {}), TypeError);
    }
    assert.throws(() => cs(calc, 99, 99, 99, 99, "x", "x", proxyMeter), TypeError);
    assert.throws(() => ct(calc, 99, 99, 99, {}), TypeError);
    assert.throws(() => cs(calc, 99, 99, 99, 99, "x", "x", meter, {}), TypeError);
    for (const c of [-1, 1, 0.5, "0", NaN]) assert.throws(() => cs(calc, c, 99, 99, 99, "x", "x"), RangeError, `correction ${String(c)}`);
    for (const p of [-1, 5, 0.5]) assert.throws(() => cs(calc, 0, p, 99, 99, "x", "x"), RangeError, `pair ${p}`);
    for (const p of [-1, 5]) assert.throws(() => ct(calc, 0, p, 99), RangeError);
  });

  test("then test, site, root, arity and each coordinate in the table's order; both i and j before membership", () => {
    const { j, calc } = fixture();
    const sides: [string, Site][] = [
      ["run", (_h, t, s, root, at, meter, limits) => judgmentSiteItems(j, t as never, s as never, root as never, at as never, meter as never, limits as never)],
      ["calculation", (_h, t, s, root, at, meter, limits) => calculationSiteItems(calc, 0, 3, t as never, s as never, root as never, at as never, meter as never, limits as never)],
    ];
    for (const [name, f] of sides) {
      for (const t of [-1, 2, 0.5, "0", -0]) assert.throws(() => f(null, t, 99, "x", "x"), RangeError, `${name} test ${String(t)}`);
      for (const s of [-1, 1, 0.5]) assert.throws(() => f(null, 0, s, "x", "x"), RangeError, `${name} site ${s} of test 0`);
      assert.throws(() => f(null, 1, 3, "x", "x"), RangeError, `${name} test 1 has three sites`);
      for (const root of ["e", "key", null, 0, "left"]) assert.throws(() => f(null, 0, 0, root, "x"), TypeError, `${name} root ${String(root)}`);
      // Matching and pointer sites have neither E nor F.
      for (const [s, root] of [[0, "E"], [0, "F"], [1, "E"], [1, "F"]] as const) assert.throws(() => f(null, 1, s, root, [0]), TypeError, `${name} ${s} ${root}`);
      // Arity: a correlate predicate takes two, an exists E none, a pointer predicate one.
      for (const at of ["x", null, { 0: 0, 1: 6, length: 2 }, [0], [0, 6, 0]]) assert.throws(() => f(null, 0, 0, "predicate", at), TypeError, `${name} arity`);
      assert.throws(() => f(null, 1, 2, "E", [0]), TypeError);
      assert.throws(() => f(null, 1, 1, "predicate", []), TypeError);
      // Each coordinate: i first, then j, both before membership.
      for (const i of [-1, 2, 1.5, "0", NaN, -0, undefined]) assert.throws(() => f(null, 0, 0, "predicate", [i, 6]), RangeError, `${name} i ${String(i)}`);
      for (const g of [-1, 7, 0.5]) assert.throws(() => f(null, 0, 0, "predicate", [0, g]), RangeError, `${name} j ${g}`);
      assert.throws(() => f(null, 0, 0, "predicate", [9, 99]), RangeError);
      // A bad i stops before even reading j. Once i is valid, propagate the getter's own error.
      const fault = new Error("read j");
      const coords = Object.defineProperty([-1, 6], 1, { get() { throw fault; } });
      assert.throws(() => f(null, 0, 0, "predicate", coords), RangeError);
      coords[0] = 0;
      assert.throws(() => f(null, 0, 0, "predicate", coords), (e) => e === fault);
      // A sparse coordinate is a hole: RangeError, not a membership answer.
      // eslint-disable-next-line no-sparse-arrays
      assert.throws(() => f(null, 0, 0, "predicate", [, 6]), RangeError);
      for (const g of [-1, 7]) assert.throws(() => f(null, 1, 2, "predicate", [g]), RangeError);
      for (const m of [-1, 1]) assert.throws(() => f(null, 1, 0, "predicate", [m]), RangeError, `${name} member ${m}: c → b has one`);
      assert.throws(() => f(null, 0, 0, "F", [7]), RangeError);
      assert.throws(() => f(null, 0, 0, "E", [2]), RangeError);
    }
  });

  test("an in-range nonmember gives null with no evaluation and no charge; a forged meter is still refused there", () => {
    const { j, af, calc } = fixture();
    for (const [name, open] of [
      ["run c → b", (at: number[], m?: unknown) => judgmentSiteItems(j, 0, 0, "predicate", at, m as never)],
      ["calculation c → b", (at: number[], m?: unknown) => calculationSiteItems(calc, 0, 3, 0, 0, "predicate", at, m as never)],
      ["run a → f", (at: number[], m?: unknown) => judgmentSiteItems(af, 0, 0, "predicate", at, m as never)],
      ["calculation a → f", (at: number[], m?: unknown) => calculationSiteItems(calc, 0, 0, 0, 0, "predicate", at, m as never)],
    ] as const) {
      const m = new ExpressionWork();
      const at = name.endsWith("a → f") ? [2, 3] : [0, 5];
      assert.equal(open(at, m), null, name);
      assert.deepEqual(m.toJSON(), new ExpressionWork().toJSON(), name);
      assert.throws(() => open(at, {}), TypeError, name);
      assert.throws(() => open(at, new Proxy(m, {})), TypeError, name);
      // A miss still checks j first: row 2 of a → f has no group, yet grant 7 does not exist.
      if (name.endsWith("a → f")) for (const g of [7, -1, 0.5]) assert.throws(() => open([2, g], m), RangeError, `${name} j ${g}`);
    }
    // X at c → b: grant 0 (ref f) is outside the group {5, 6}.
    const m = new ExpressionWork();
    assert.equal(judgmentSiteItems(j, 1, 2, "predicate", [0], m), null);
    assert.equal(calculationSiteItems(calc, 0, 3, 1, 2, "predicate", [0], m), null);
    assert.equal(m.executed, 0);
  });

  test("coordinates are read once; a proxied coordinate array works as a copy", () => {
    const { j } = fixture();
    let reads = 0;
    const at = new Proxy([0, 6], { get(target, key, r) { if (key === "0" || key === "1") reads += 1; return Reflect.get(target, key, r); } });
    const ins = judgmentSiteItems(j, 0, 0, "predicate", at)!;
    assert.equal(reads, 2);
    assert.deepEqual(ins.coordinates(), [0, 6]);
  });
});

describe("returned copies and sealed inspections", () => {
  test("coordinates, paths, elements and items are fresh; the inspection is frozen and each preparation is new", () => {
    const { j, calc } = fixture();
    for (const ins of [judgmentSiteItems(j, 0, 0, "predicate", [0, 6])!, calculationSiteItems(calc, 0, 3, 0, 0, "predicate", [0, 6])!]) {
      assert.ok(ins instanceof ItemInspection);
      const c = ins.coordinates();
      c.push(9);
      const p = ins.site(0).path;
      p.push(9);
      const e = ins.elements(0);
      e[0] = 9;
      const it = ins.items(0, 0);
      it.push(9);
      assert.deepEqual([ins.coordinates(), ins.site(0).path, ins.elements(0), ins.items(0, 0)], [[0, 6], [1, 2], [1, 0, 1, 1], [1]]);
      assert.ok(Object.isFrozen(ins));
      assert.throws(() => { (ins as unknown as { x: number }).x = 1; }, TypeError);
    }
    assert.notEqual(judgmentTestItems(j, 0), judgmentTestItems(j, 0));
    // Outside a rule the new accessors are null or empty.
    const t = judgmentTestItems(j, 1);
    assert.deepEqual([t.test, t.ruleSite, t.form, t.correction, t.pair, t.instance, t.instruction, t.name], [1, null, null, null, null, null, null, null]);
    const ct = calculationTestItems(calc, 0, 3, 1);
    assert.deepEqual([ct.test, ct.correction, ct.pair, ct.instance, ct.instruction, ct.reducer, ct.term], [1, 0, 3, 0, 0, null, null]);
  });
});

describe("direct imports", () => {
  test("the public module re-exports the internal entries; the shared preparations refuse a caller without the module key", () => {
    assert.equal(calculationModule.calculationSiteItems, internalCalculation.calculationSiteItems);
    assert.equal(calculationModule.calculationTestItems, internalCalculation.calculationTestItems);
    for (const key of [undefined, Symbol("basis calculation"), "calculation", {}]) {
      assert.throws(() => calculationRuleBudget(key, new ExpressionWork(), RULE_LIMITS), TypeError);
      assert.throws(() => calculationRuleTest(key, null as never, null as never, null as never, null, 0), TypeError);
      assert.throws(() => calculationRuleSite(key, null as never, null as never, null as never, null, 0, 0, "E", []), TypeError);
    }
  });

  test("each changed module loaded first in a fresh process", () => {
    const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));
    const modules = ["../src/value.ts", "../src/calculation.ts", "../src/internal/calculation.ts", "../src/correct.ts", "../src/program.ts"];
    for (const m of modules) {
      const code = [
        `await import(${JSON.stringify(here(m))});`,
        `const v = await import(${JSON.stringify(here("../src/value.ts"))});`,
        `const k = await import(${JSON.stringify(here("../src/calculation.ts"))});`,
        `const c = await import(${JSON.stringify(here("../src/correct.ts"))});`,
        `const g = await import(${JSON.stringify(here("../src/program.ts"))});`,
        `const a = await import(${JSON.stringify(here("./accord-fixture.ts"))});`,
        `const r = await import(${JSON.stringify(here("./reasons-fixture.ts"))});`,
        `const cf = await import(${JSON.stringify(here("./calculation-fixture.ts"))});`,
        `const h = await import(${JSON.stringify(here("./restrictions-helpers.ts"))});`,
        "const p = a.accordRun({ program: r.REASONS });",
        "const j = c.correctionJudgment(g.runCorrection(p.r.outcome.run, 0, 0).correction, 2);",
        "const calc = cf.calculated(a.itemsOf(p).basis, h.graphOf(r.REASONS, []));",
        "const x = v.judgmentSiteItems(j, 0, 0, 'predicate', [0, 6]).elements(0).join(',');",
        "const y = k.calculationSiteItems(calc, 0, 3, 0, 0, 'predicate', [1, 5]).elements(0).join(',');",
        "process.stdout.write(x + ' ' + y);",
      ].join("\n");
      const out = execFileSync(process.execPath, ["--input-type=module", "-e", code], { encoding: "utf8", timeout: 120_000 });
      assert.equal(out, "1,0,1,1 1,1,1,0", m);
    }
  });
});
