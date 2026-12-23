import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { describe, test } from "node:test";
import { calculateBasis, calculationCorrection, calculationPair } from "../src/calculation.ts";
import { ExecutionLimit } from "../src/restricted.ts";
import { calculateLowered, calculated, inputsOf } from "./calculation-fixture.ts";
import { graphOf, lazyValue } from "./restrictions-helpers.ts";
import { RX, ruleOf } from "./handoff-fixture.ts";
import { A, B, BOTH, bothClaim, gridCase, incomingEntry, REVIEW, reviewClaim, reviewModel, reviewProgram, tableOrder, type Ptr, type ReviewCase } from "./incoming-fixture.ts";

const GRAPH = lazyValue(() => graphOf(REVIEW, []));
const T2020 = lazyValue(() => inputsOf(reviewClaim(gridCase(true, "2020")), GRAPH()));
const p = (source: string, target: string, role: string, over: Partial<Ptr> = {}): Ptr => ({ source, target, role, n: 0n, d: 1n, context: null, ...over });

describe("defaults pass and lowered limits stop", () => {
  test("keyColumns, outputOctets, valueNodes and steps stop when lowered", () => {
    assert.equal(calculateLowered(T2020(), { keyColumns: 6, outputOctets: 354 }).ok, true);
    assert.throws(() => calculateLowered(T2020(), { keyColumns: 5 }), ExecutionLimit);
    assert.throws(() => calculateLowered(T2020(), { outputOctets: 353 }), ExecutionLimit);
    assert.throws(() => calculateLowered(T2020(), { valueNodes: 8 }), ExecutionLimit);
    assert.throws(() => calculateLowered(T2020(), { steps: 10 }), ExecutionLimit);
  });

  test("matching squares the two positions on one arithmetic allowance across visits", () => {
    const position = RX.field(RX.field(RX.row, "p"), "position");
    const positive = RX.matching(RX.bin("gt", RX.bin("mul", position, position), RX.num(0)));
    const rule = ruleOf([[RX.bin("and", RX.param("act"), positive), "suppress"]], "ignore");
    const program = reviewProgram("s", rule);
    const inputs = inputsOf(reviewClaim({ ...gridCase(true, "2020"), program }), graphOf(program, []));
    assert.throws(() => calculateLowered(inputs, { arithmetic: 5 }), ExecutionLimit);
    assert.equal(calculateLowered(inputs, {}).ok, true);
  });

  test("a cycle refuses under defaults", () => {
    const cyc = inputsOf(reviewClaim(gridCase(false, "1011")), GRAPH());
    assert.equal(calculateBasis(cyc).ok, false);
  });
});

describe("allowances shared across corrections and reads", () => {
  const both = lazyValue(() => inputsOf(bothClaim(), graphOf(BOTH, [])));
  test("steps and outputOctets share one allowance across sibling corrections", () => {
    assert.equal(calculateLowered(both(), { outputOctets: 590 }).ok, true);
    assert.throws(() => calculateLowered(both(), { outputOctets: 589 }), ExecutionLimit);
    assert.throws(() => calculateLowered(both(), { steps: 15 }), ExecutionLimit);
  });
});

describe("reuse, cycles and growth", () => {
  test("a cycle with a missing leaf fails at the miss; with the leaf, at the cycle; fresh allowances after failure", () => {
    const c = gridCase(false, "1011");
    const entries = tableOrder(reviewModel(c).visited.flatMap((t) => c.roles.map((r) => incomingEntry("z", r, t, c.components[0]!))));
    assert.equal(calculateBasis(inputsOf(reviewClaim({ ...c, entries: entries.slice(0, -1) }), GRAPH())).ok, false);
    assert.equal(calculateBasis(inputsOf(reviewClaim(c), GRAPH())).ok, false);
    assert.throws(() => calculateLowered(T2020(), { steps: 10 }), ExecutionLimit);
    assert.equal(calculateBasis(T2020()).ok, true);
  });

  test("growth: a chain reaches L; a shared descendant is visited once; duplicate contributions add one member", () => {
    const refOf = (i: number) => (i + 0x10).toString(16).padStart(2, "0").repeat(32);
    const chain = (L: number): ReviewCase => ({
      act: true, D: [refOf(0)], roles: ["d"], components: [Array.from({ length: L - 1 }, (_, i) => p(refOf(i + 1), refOf(i), "d"))],
    });
    for (const L of [2, 4, 8]) {
      const c = calculated(reviewClaim(chain(L)), GRAPH());
      assert.equal(calculationCorrection(c, 0).reached, L);
    }
    const shared: ReviewCase = { act: true, D: [A, B], roles: ["d"], components: [[p("0c".repeat(32), A, "d"), p("0c".repeat(32), B, "d")]] };
    const s = calculated(reviewClaim(shared), GRAPH());
    assert.deepEqual([calculationCorrection(s, 0).reached, calculationCorrection(s, 0).visits, calculationCorrection(s, 0).pairs], [3, 3, 2]);
    const comps = ["a", "b", "c", "e"].map((nm): [string, string, string, []] => [nm, "4d", "01", []]);
    const dup: ReviewCase = { act: true, D: [A], roles: ["d"], slot: comps, components: comps.map(() => [p(B, A, "d")]) };
    const dc = calculated(reviewClaim(dup), GRAPH());
    assert.equal(calculationPair(dc, 0, 0).members, 1);
  });
});

describe("first loads", () => {
  test("the standing and rule modules load first in a fresh process and the calculation still runs", () => {
    for (const first of ["internal/standing", "standing", "value", "internal/calculation", "calculation"]) {
      const probe = spawnSync(process.execPath, ["--input-type=module", "-e", `
        const load = name => import(new URL(name + ".ts", ${JSON.stringify(new URL("../src/", import.meta.url))}));
        await load(${JSON.stringify(first)});
        const { calculateBasis } = await load("calculation");
        if (typeof calculateBasis !== "function") throw new Error("missing entry");
      `], { timeout: 15_000, encoding: "utf8" });
      assert.equal(probe.status, 0, first + ": " + probe.stderr);
    }
  });
});
