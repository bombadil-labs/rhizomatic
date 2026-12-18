// Slice 4.15 (docs/alg2/4-15-source-pointers.md), "Work" and evidence 5: each allowance is fitted and
// crossed by one under a small private lowering, with every figure derived by hand.
//
// True 35 of vectors/alg2/basis.md §28 by hand (Split, act true, roles d and s, D = {A, B},
// u = (z, aa), h = (aa), p = (z)):
// - one step; widths S, H, P = 2 + 1 + 1 = 4 slot positions.
// - uses, reserved in order: both seeds 2 × 2 × 2 = 8; C → A's proof(C) read 1 (9); its pointers(C)
//   read |S| = 2 (11); C reached 2 × 2 = 4 (15). C → B reuses both reads. Fifteen.
// - key octets: {role, target Ref(t)} is 59 octets, {ref Ref} 45. A's four incoming uses 236, proof 45
//   (281), pointers in z 45 (326) and aa 45 (371), B's four 236 (607), C's four 236 (843).
// - union nodes: the keyed source union of three rows. Type: Set 1 + row record 1 + key {ref} 2 +
//   Pointer 7 (record, Option(Text) 2, Number, Ref, Text, Target) = 11. Payload: Set 1 + per row record 1,
//   key 2, Pointer 6 (None) or 7 (Some): 9 + 9 + 10 = 28, so 29. Total 40. The empty proof union is
//   8 + 1 = 9. Each is checked alone: 40 fits although 9 + 40 = 49.
// - pair nodes: {source, sourceSigners, target} type 5 + payload 4 (record, Ref, empty Set, Ref) = 9.
// - rule steps per pair, one per executed expression occurrence: test 0 is and, param, pointer = 3,
//   its site eq, extract, field, field, row, some, field, field, row = 9 per row (27 on three rows);
//   test 1 is and, matching, then pointer only when the matching form holds (3 at C → A, 2 at C → B),
//   its matching site eq, field, field, row, some, literal = 6 on one member, its pointer site is,
//   field, field, row = 4 per row (12); test 2 is or, literal = 2 (the right arm is skipped), its site
//   eq, field, field, row, literal = 5 per row (15). C → A 68, C → B 67: 135.
//
// Retained hit lists, on paper: every hit is one integer kept for one satisfying predicate run, and
// every predicate run executes at least one expression occurrence charged to the one rule allowance
// shared by all pairs and corrections of a calculation. So a calculation keeps at most 1,048,576 hit
// integers in all, whatever the number of pairs sharing a source read.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { calculateBasis, calculationCorrection, calculationSourceRead, CalculationWork } from "../src/calculation.ts";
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
    const m = new CalculationWork();
    assert.equal(calculateLowered(T35(), { reads: 1, widths: 4, uses: 15, keyOctets: 843, unionNodes: 40, pairNodes: 9, ruleSteps: 135 }, m).ok, true);
    assert.deepEqual([m.corrections, m.widths, m.reserved, m.keyOctets, m.lookups, m.sourceNodes, m.unionNodes], [1, 4, 15, 843, 15, 40, 9]);
  });

  test("uses: 14 crosses at C's reach; 10 at the source reservation, before any source lookup; 8 at the proof read", () => {
    for (const [limit, lookups, sources, reads] of [[14, 7, 2, 1], [10, 5, 0, 0], [8, 4, 0, 0]] as const) {
      const m = new CalculationWork();
      throwsLimit(() => calculateLowered(T35(), { uses: limit }, m), /uses/);
      assert.deepEqual([m.lookups, m.sourceUses, m.sourceReads], [lookups, sources, reads], `uses ${limit}`);
    }
  });

  test("key octets: 842 crosses at C's last incoming use; 370 at aa's pointers charge, before its lookup", () => {
    const a = new CalculationWork();
    throwsLimit(() => calculateLowered(T35(), { keyOctets: 842 }, a), /842 key octets/);
    assert.deepEqual([a.lookups, a.keyOctets], [14, 843]);
    const b = new CalculationWork();
    throwsLimit(() => calculateLowered(T35(), { keyOctets: 370 }, b), /370 key octets/);
    assert.deepEqual([b.lookups, b.sourceUses, b.sourceUnions], [6, 1, 0]);
  });

  test("union nodes: 40 fit, never summed with the proof union's 9; at 39 the source union crosses after its two lookups", () => {
    assert.equal(calculateLowered(T35(), { unionNodes: 40 }).ok, true);
    const m = new CalculationWork();
    throwsLimit(() => calculateLowered(T35(), { unionNodes: 39 }, m), /source union exceeds 39/);
    assert.deepEqual([m.sourceUses, m.sourceUnions, m.sourceNodes, m.pointerRuns], [2, 1, 40, 0]);
    // At 8 the empty proof union crosses first.
    throwsLimit(() => calculateLowered(T35(), { unionNodes: 8 }), /endpoint union exceeds 8/);
  });

  test("pair nodes: 9 fit; at 8 the first pair crosses after its proof read and before its source read", () => {
    assert.equal(calculateLowered(T35(), { pairNodes: 9 }).ok, true);
    const m = new CalculationWork();
    throwsLimit(() => calculateLowered(T35(), { pairNodes: 8 }, m), /8 expanded nodes/);
    assert.deepEqual([m.endpointReads, m.sourcePairs, m.sourceReads, m.lookups], [1, 0, 0, 5]);
  });

  test("the pointer counters include work before a predicate, test or reach stops", () => {
    // C → A checks all three source rows for test 0. Only the third hits. C → B
    // reuses the union and hits the first row. Count a run when its predicate starts.
    for (const [steps, runs, hits] of [[9, 2, 0], [27, 3, 1], [68 + 9, 11, 6]] as const) {
      const m = new CalculationWork();
      throwsLimit(() => calculateLowered(T35(), { ruleSteps: steps }, m), /executed occurrences/);
      assert.deepEqual([m.pointerRuns, m.pointerHits], [runs, hits], `after ${steps} steps`);
    }
    // C → A has finished all sites when the incoming reservation for C stops.
    const m = new CalculationWork();
    throwsLimit(() => calculateLowered(T35(), { uses: 14 }, m), /uses/);
    assert.deepEqual([m.pointerRuns, m.pointerHits], [9, 5]);
  });

  test("rule steps: 135 fit; at 134 the later pair crosses on its reused read, the earlier pair's work not reset", () => {
    assert.equal(calculateLowered(T35(), { ruleSteps: 135 }).ok, true);
    const m = new CalculationWork();
    throwsLimit(() => calculateLowered(T35(), { ruleSteps: 134 }, m), /executed occurrences/);
    assert.deepEqual([m.sourceReads, m.sourceReuses, m.sourcePairs], [1, 1, 2]);
    // At 68 the first pair fits exactly and the second crosses at its first step.
    const n = new CalculationWork();
    throwsLimit(() => calculateLowered(T35(), { ruleSteps: 67 }, n), /executed occurrences/);
    // All nine source predicates of the first pair finished before the final test stopped.
    assert.deepEqual([n.sourcePairs, n.pointerRuns, n.pointerHits], [1, 9, 5]);
    const o = new CalculationWork();
    throwsLimit(() => calculateLowered(T35(), { ruleSteps: 68 }, o), /executed occurrences/);
    assert.deepEqual([o.sourcePairs, o.pointerRuns, o.pointerHits], [2, 10, 5]);
  });
});

describe("a missing source entry against the neighbouring stops", () => {
  test("its own reservation and the preceding pair size check stop first; a later key charge and the next pair's reservation lose to it", () => {
    // Drop 13, z's pointers(C): the first source lookup misses.
    const dropped = without(13);
    const plain = new CalculationWork();
    assert.equal(calculateBasis(dropped, plain).ok, false);
    assert.deepEqual([plain.lookups, plain.misses], [6, 1]);
    const own = new CalculationWork();
    throwsLimit(() => calculateLowered(dropped, { uses: 10 }, own), /uses/);
    assert.deepEqual([own.lookups, own.misses], [5, 0]);
    const size = new CalculationWork();
    throwsLimit(() => calculateLowered(dropped, { pairNodes: 8 }, size), /expanded nodes/);
    assert.deepEqual([size.lookups, size.misses], [5, 0]);
    const later = new CalculationWork();
    assert.equal(calculateLowered(dropped, { keyOctets: 370 }, later).ok, false);
    assert.deepEqual([later.lookups, later.misses, later.keyOctets], [6, 1, 326]);
    // Two pairs with two sources: B → A then C → A at one visit. Uses: seed 1, proof(B) 1, pointers(B) 1, proof(C) 1.
    const w: PWorld = {
      ...splitWorld(true, "00"), D: [A], roles: ["s"], slots: { u: ["z"], h: ["z"], p: ["z"] },
      incoming: { z: [ptr(B, A, 0n), ptr(C, A, 1n)] }, sources: { z: { [B]: [C_ROWS[1]!], [C]: [C_ROWS[1]!] } }, proofs: { z: {} },
    };
    const m = pModel(w);
    assert.deepEqual(m.questions.map((q) => q[0]), ["incoming", "endpoint", "source", "endpoint", "source"]);
    const graph = GRAPH();
    const full = inputsOf(pClaim(w, SPLIT, { act: true }), graph);
    const next = new CalculationWork();
    throwsLimit(() => calculateLowered(full, { uses: 3 }, next), /uses/);
    assert.deepEqual([next.lookups, next.sourceReads, next.endpointReads], [3, 1, 1]);
    const all = pEntries(w, m);
    const noB = inputsOf(pClaim(w, SPLIT, { act: true, entries: all.filter((e) => !(e.index === "pointers" && e.key.includes(B))) }), graph);
    const lost = new CalculationWork();
    assert.equal(calculateLowered(noB, { uses: 3 }, lost).ok, false);
    assert.deepEqual([lost.lookups, lost.misses, lost.endpointReads], [3, 1, 1]);
  });

  test("reuse after stops: a meter keeps its counts, each calculation its own allowances", () => {
    const m = new CalculationWork();
    throwsLimit(() => calculateLowered(T35(), { ruleSteps: 134 }, m), /executed occurrences/);
    assert.equal(calculateBasis(without(6), m).ok, false);
    assert.equal(calculateLowered(T35(), { ruleSteps: 135 }, m).ok, true);
    assert.equal(calculateBasis(T35(), m).ok, true);
    assert.deepEqual([m.calculations, m.negatives, m.described, m.sourceReads], [4, 1, 2, 4]);
  });
});

describe("a later pair, a sibling correction and a child share the allowances", () => {
  const H = lazyValue(() => inputsOf(hostClaim().claim, graphOf(HOST, [KID])));
  // HOST by hand: the read's 2 uses and 90 key octets; fix1 and fix2 15 uses, 843 octets and 135 steps
  // each; the child (u = (aa)) 4 incoming uses, proof 1 and pointers 1 (6 uses, 2 × 118 + 45 + 45 =
  // 326 octets) and on aa's rows {2, 0} at C → B: 3 + 18 + 2 + 6 + 8 + 2 + 10 = 49 steps.
  test("uses 38, key octets 2,102 and rule steps 319 fit; one less crosses in the child", () => {
    const m = new CalculationWork();
    assert.equal(calculateLowered(H(), { uses: 38, keyOctets: 2102, ruleSteps: 319 }, m).ok, true);
    assert.deepEqual([m.reserved, m.keyOctets, m.sourceReads, m.corrections], [38, 2102, 3, 3]);
    for (const lower of [{ uses: 37 }, { keyOctets: 2101 }, { ruleSteps: 318 }]) {
      const n = new CalculationWork();
      assert.throws(() => calculateLowered(H(), lower, n), ExecutionLimit, JSON.stringify(lower));
      assert.equal(n.corrections, 3, "the child's correction began");
    }
    // In the sibling: fix2's second pair crosses at 269 steps.
    const s = new CalculationWork();
    throwsLimit(() => calculateLowered(H(), { ruleSteps: 269 }, s), /executed occurrences/);
    assert.deepEqual([s.corrections, s.sourceReads, s.sourcePairs], [2, 2, 4]);
  });
});

describe("growth", () => {
  const targets = (n: number) => Array.from({ length: n }, (_, i) => (i + 0x10).toString(16).repeat(32));
  test("several targets sharing one source: one read, linear lookups, runs and links", () => {
    const run = (n: number) => {
      const ts = targets(n);
      const w: PWorld = {
        ...splitWorld(false, "77"), decide: splitDecide(false), D: ts, roles: ["s"], slots: { u: ["z"], h: ["z"], p: ["z"] },
        incoming: { z: ts.map((t, i) => ptr(C, t, BigInt(i))) }, sources: { z: { [C]: C_ROWS } }, proofs: { z: { [C]: [["00", K]] } },
      };
      const m = new CalculationWork();
      const c = calculateBasis(inputsOf(pClaim(w, SPLIT, { act: false }), GRAPH()), m);
      assert.ok(c.ok);
      assert.deepEqual([calculationCorrection(c.calculation, 0).sourceReads, calculationSourceRead(c.calculation, 0, 0).pairs.length], [1, n]);
      return m;
    };
    const [a, b] = [run(8), run(16)];
    assert.deepEqual([a.sourceReads, b.sourceReads, a.sourceReuses, b.sourceReuses, a.sourceUses, b.sourceUses], [1, 1, 7, 15, 1, 1]);
    // Per extra target: one incoming lookup, three pointer sites on three rows, one pair link.
    assert.deepEqual([b.lookups - a.lookups, b.pointerRuns - a.pointerRuns, b.sourceLinks - a.sourceLinks, b.sourceRows - a.sourceRows], [8, 8 * 9, 8, 0]);
  });

  test("several components supplying the same rows: one union of three rows, contributors and links linear in the width", () => {
    const run = (k: number) => {
      const comps = Array.from({ length: k }, (_, i) => `c${i}`);
      const w: PWorld = {
        ...splitWorld(false, "77"), decide: splitDecide(false), D: [A], roles: ["s"], slots: { u: comps, h: ["c0"], p: ["c0"] },
        incoming: { c0: [ptr(C, A, 0n)] }, sources: Object.fromEntries(comps.map((n) => [n, { [C]: C_ROWS as readonly SrcRow[] }])), proofs: { c0: {} },
      };
      const m = new CalculationWork();
      const c = calculateBasis(inputsOf(pClaim(w, SPLIT, { act: false }), GRAPH()), m);
      assert.ok(c.ok);
      const r = calculationSourceRead(c.calculation, 0, 0);
      assert.deepEqual([r.rows, r.contributions, r.width], [3, 3 * k, k]);
      return m;
    };
    const [a, b] = [run(2), run(4)];
    assert.deepEqual([a.sourceUses, b.sourceUses, a.sourceRows, b.sourceRows, a.pointerRuns, b.pointerRuns], [2, 4, 6, 12, 9, 9]);
    assert.equal(b.sourceLinks - a.sourceLinks, 2 * 3 * 2);
  });
});
