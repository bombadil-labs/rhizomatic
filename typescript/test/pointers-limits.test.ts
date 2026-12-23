import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { calculateBasis, calculationCorrection, calculationSourceRead } from "../src/calculation.ts";
import { ExecutionLimit } from "../src/restricted.ts";
import { calculateLowered, inputsOf } from "./calculation-fixture.ts";
import { graphOf, lazyValue } from "./restrictions-helpers.ts";
import type { Ptr } from "./incoming-fixture.ts";
import {
  A, C, C_ROWS, HOST, hostClaim, K, KID, pClaim, splitAll, splitClaim, splitDecide, splitWorld, SPLIT, type PWorld, type SrcRow,
} from "./pointers-fixture.ts";

const GRAPH = lazyValue(() => graphOf(SPLIT, []));
const T35 = lazyValue(() => inputsOf(splitClaim(true, "35"), GRAPH()));
const without = (...drop: number[]) => inputsOf(splitClaim(true, "35", { entries: splitAll("35").filter((_, i) => !drop.includes(i)) }), GRAPH());
const ptr = (source: string, target: string, n: bigint, context: string | null = null): Ptr => ({ source, target, role: "s", n, d: 1n, context });

describe("true 35: defaults pass and lowered limits stop", () => {
  test("keyColumns, outputOctets, valueNodes and steps stop when lowered", () => {
    assert.equal(calculateLowered(T35(), { keyColumns: 15, outputOctets: 843 }).ok, true);
    assert.throws(() => calculateLowered(T35(), { keyColumns: 14 }), ExecutionLimit);
    assert.throws(() => calculateLowered(T35(), { outputOctets: 842 }), ExecutionLimit);
    assert.throws(() => calculateLowered(T35(), { valueNodes: 39 }), ExecutionLimit);
    assert.throws(() => calculateLowered(T35(), { steps: 10 }), ExecutionLimit);
  });

  test("each calculation has its own allowances after a stop", () => {
    assert.throws(() => calculateLowered(T35(), { steps: 10 }), ExecutionLimit);
    assert.equal(calculateBasis(without(6)).ok, false);
    assert.equal(calculateBasis(T35()).ok, true);
  });
});

describe("a later pair, a sibling correction and a child share the allowances", () => {
  const H = lazyValue(() => inputsOf(hostClaim().claim, graphOf(HOST, [KID])));
  test("keyColumns, outputOctets and steps share one allowance across root, sibling and child", () => {
    assert.equal(calculateLowered(H(), { keyColumns: 38, outputOctets: 2102 }).ok, true);
    for (const lower of [{ keyColumns: 37 }, { outputOctets: 2101 }, { steps: 50 }]) {
      assert.throws(() => calculateLowered(H(), lower), ExecutionLimit, JSON.stringify(lower));
    }
  });
});

describe("growth", () => {
  const targets = (n: number) => Array.from({ length: n }, (_, i) => (i + 0x10).toString(16).repeat(32));
  test("several targets sharing one source: one read with all pairs linked", () => {
    for (const n of [8, 16]) {
      const ts = targets(n);
      const w: PWorld = {
        ...splitWorld(false, "77"), decide: splitDecide(false), D: ts, roles: ["s"], slots: { u: ["z"], h: ["z"], p: ["z"] },
        incoming: { z: ts.map((t, i) => ptr(C, t, BigInt(i))) }, sources: { z: { [C]: C_ROWS } }, proofs: { z: { [C]: [["00", K]] } },
      };
      const c = calculateBasis(inputsOf(pClaim(w, SPLIT, { act: false }), GRAPH()));
      assert.ok(c.ok);
      assert.deepEqual([calculationCorrection(c.calculation, 0).sourceReads, calculationSourceRead(c.calculation, 0, 0).pairs.length], [1, n]);
    }
  });

  test("several components supplying the same rows: one union of three rows, contributors equal to 3k", () => {
    for (const k of [2, 4]) {
      const comps = Array.from({ length: k }, (_, i) => `c${i}`);
      const w: PWorld = {
        ...splitWorld(false, "77"), decide: splitDecide(false), D: [A], roles: ["s"], slots: { u: comps, h: ["c0"], p: ["c0"] },
        incoming: { c0: [ptr(C, A, 0n)] }, sources: Object.fromEntries(comps.map((n) => [n, { [C]: C_ROWS as readonly SrcRow[] }])), proofs: { c0: {} },
      };
      const c = calculateBasis(inputsOf(pClaim(w, SPLIT, { act: false }), GRAPH()));
      assert.ok(c.ok);
      const r = calculationSourceRead(c.calculation, 0, 0);
      assert.deepEqual([r.rows, r.contributions, r.width], [3, 3 * k, k]);
    }
  });
});
