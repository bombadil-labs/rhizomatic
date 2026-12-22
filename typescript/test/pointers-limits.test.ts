import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { calculateBasis, calculationCorrection, calculationSourceRead } from "../src/calculation.ts";
import { ExecutionLimit } from "../src/restricted.ts";
import { calculateLowered, inputsOf } from "./calculation-fixture.ts";
import { graphOf, lazyValue } from "./restrictions-helpers.ts";
import type { Ptr } from "./incoming-fixture.ts";
import {
  A, B, C, C_ROWS, HOST, hostClaim, K, KID, pClaim, pEntries, pModel, splitAll, splitClaim, splitDecide, splitWorld, SPLIT, type PWorld, type SrcRow,
} from "./pointers-fixture.ts";

const GRAPH = lazyValue(() => graphOf(SPLIT, []));
const throwsLimit = (f: () => unknown, what: RegExp) => assert.throws(f, (e: unknown) => e instanceof ExecutionLimit && what.test(e.message));
const T35 = lazyValue(() => inputsOf(splitClaim(true, "35"), GRAPH()));
const without = (...drop: number[]) => inputsOf(splitClaim(true, "35", { entries: splitAll("35").filter((_, i) => !drop.includes(i)) }), GRAPH());
const ptr = (source: string, target: string, n: bigint, context: string | null = null): Ptr => ({ source, target, role: "s", n, d: 1n, context });

describe("true 35: each allowance fits and crosses by one", () => {
  test("one step, four slot positions, fifteen uses, 843 key octets, 40 union nodes, 9 pair nodes and 135 rule steps fit together", () => {
    assert.equal(calculateLowered(T35(), { reads: 1, widths: 4, uses: 15, keyOctets: 843, unionNodes: 40, pairNodes: 9, ruleSteps: 135 }).ok, true);
  });

  test("uses: 14, 10 and 8 stop with ExecutionLimit", () => {
    for (const limit of [14, 10, 8]) {
      throwsLimit(() => calculateLowered(T35(), { uses: limit }), /uses/);
    }
  });

  test("key octets: 842 and 370 stop with ExecutionLimit", () => {
    throwsLimit(() => calculateLowered(T35(), { keyOctets: 842 }), /842 key octets/);
    throwsLimit(() => calculateLowered(T35(), { keyOctets: 370 }), /370 key octets/);
  });

  test("union nodes: 40 fit, never summed with the proof union's 9; 39 and 8 stop", () => {
    assert.equal(calculateLowered(T35(), { unionNodes: 40 }).ok, true);
    throwsLimit(() => calculateLowered(T35(), { unionNodes: 39 }), /source union exceeds 39/);
    // At 8 the empty proof union crosses first.
    throwsLimit(() => calculateLowered(T35(), { unionNodes: 8 }), /endpoint union exceeds 8/);
  });

  test("pair nodes: 9 fit; at 8 the first pair crosses", () => {
    assert.equal(calculateLowered(T35(), { pairNodes: 9 }).ok, true);
    throwsLimit(() => calculateLowered(T35(), { pairNodes: 8 }), /8 expanded nodes/);
  });

  test("rule steps: 135 fit; 134, 68 and 67 stop", () => {
    assert.equal(calculateLowered(T35(), { ruleSteps: 135 }).ok, true);
    for (const steps of [134, 67, 68]) {
      throwsLimit(() => calculateLowered(T35(), { ruleSteps: steps }), /executed occurrences/);
    }
  });
});

describe("a missing source entry against the neighbouring stops", () => {
  test("its own reservation and the preceding pair size check stop first; a later key charge and the next pair's reservation lose to it", () => {
    // Drop 13, z's pointers(C): the first source lookup misses.
    const dropped = without(13);
    assert.equal(calculateBasis(dropped).ok, false);
    throwsLimit(() => calculateLowered(dropped, { uses: 10 }), /uses/);
    throwsLimit(() => calculateLowered(dropped, { pairNodes: 8 }), /expanded nodes/);
    assert.equal(calculateLowered(dropped, { keyOctets: 370 }).ok, false);
    // Two pairs with two sources: B → A then C → A at one visit. Uses: seed 1, proof(B) 1, pointers(B) 1, proof(C) 1.
    const w: PWorld = {
      ...splitWorld(true, "00"), D: [A], roles: ["s"], slots: { u: ["z"], h: ["z"], p: ["z"] },
      incoming: { z: [ptr(B, A, 0n), ptr(C, A, 1n)] }, sources: { z: { [B]: [C_ROWS[1]!], [C]: [C_ROWS[1]!] } }, proofs: { z: {} },
    };
    const m = pModel(w);
    assert.deepEqual(m.questions.map((q) => q[0]), ["incoming", "endpoint", "source", "endpoint", "source"]);
    const graph = GRAPH();
    const full = inputsOf(pClaim(w, SPLIT, { act: true }), graph);
    throwsLimit(() => calculateLowered(full, { uses: 3 }), /uses/);
    const all = pEntries(w, m);
    const noB = inputsOf(pClaim(w, SPLIT, { act: true, entries: all.filter((e) => !(e.index === "pointers" && e.key.includes(B))) }), graph);
    assert.equal(calculateLowered(noB, { uses: 3 }).ok, false);
  });

  test("each calculation has its own allowances after a stop", () => {
    throwsLimit(() => calculateLowered(T35(), { ruleSteps: 134 }), /executed occurrences/);
    assert.equal(calculateBasis(without(6)).ok, false);
    assert.equal(calculateLowered(T35(), { ruleSteps: 135 }).ok, true);
    assert.equal(calculateBasis(T35()).ok, true);
  });
});

describe("a later pair, a sibling correction and a child share the allowances", () => {
  const H = lazyValue(() => inputsOf(hostClaim().claim, graphOf(HOST, [KID])));
  test("uses 38, key octets 2,102 and rule steps 319 fit; one less crosses in the child", () => {
    assert.equal(calculateLowered(H(), { uses: 38, keyOctets: 2102, ruleSteps: 319 }).ok, true);
    for (const lower of [{ uses: 37 }, { keyOctets: 2101 }, { ruleSteps: 318 }]) {
      assert.throws(() => calculateLowered(H(), lower), ExecutionLimit, JSON.stringify(lower));
    }
    // In the sibling: fix2's second pair crosses at 269 steps.
    throwsLimit(() => calculateLowered(H(), { ruleSteps: 269 }), /executed occurrences/);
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
