// Slice 4.14 (docs/alg2/4-14-endpoints.md), "Limits and costs" and evidence 5: each allowance is
// fitted and crossed by one under a small private lowering, with every figure derived by hand.
//
// True 777 of vectors/alg2/basis.md §26 by hand (Check, act true, role s, u = (z), h = (aa, z), p = (z, aa)):
// - one step; widths S, H, P = 1 + 2 + 2 = 5 slot positions.
// - uses: A's incoming 1, then B → A's four reads of width 2 (8), B's incoming 1, C → B's two new reads (4),
//   C's incoming 1: 15. The order of reservations is 1, 8 (two per read), 1, 4, 1.
// - key octets: {role s, target Ref(t)} is 59 octets, {ref Ref} 45 (1 pair head + 9 type + 35 payload):
//   3 × 59 + 12 × 45 = 717.
// - union nodes: a body union of one Header row: Set type 15 (Set, row record, key record 2, Header 11) +
//   1 + row 11 (record, key 2, Header payload 8) = 27; a proof union of three rows: type 8 + 1 + 3 × 7 = 30.
// - pair nodes: the type of all four fields 31 (record, source, Option(Header) 12, Set(Key) 2, target,
//   12, 2) + payload 27 (record, source, Some(Header) 9, {J,K} 3, target, 9, 3) = 58, a shared field
//   counted at each appearance, so a self-pair is 58 too.
// - rule steps per pair: test 0 and, param, case, field, row, member, field, local, field, row = 10 (the
//   None arm's literal never runs); test 1's site predicate case, field, field, row, member, field,
//   local, field, field, row = 10 on its one member, and the test itself 1: 21. Two pairs: 42.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { calculateBasis, calculationCorrection, CalculationWork } from "../src/calculation.ts";
import { ExecutionLimit } from "../src/restricted.ts";
import { ar, INCOMING_T, incomingKey, REF_KEY_T, refKey, tg } from "./hand.ts";
import { calculateLowered, calculated, inputsOf } from "./calculation-fixture.ts";
import { graphOf, lazyValue } from "./restrictions-helpers.ts";
import { pair } from "./basis-fixture.ts";
import { RX, ruleOf } from "./handoff-fixture.ts";
import {
  A, B, C, CHECK, checkClaim, checkDecide, checkProgram, fifteen, HOST, hostClaim, J, K, KID, worldClaim, worldModel, type World,
} from "./headers-fixture.ts";

const GRAPH = lazyValue(() => graphOf(CHECK, []));
const throwsLimit = (f: () => unknown, what: RegExp) => assert.throws(f, (e: unknown) => e instanceof ExecutionLimit && what.test(e.message));
const T777 = lazyValue(() => inputsOf(checkClaim({ act: true, digits: "777" }), GRAPH()));
const without = (...drop: number[]) => inputsOf(checkClaim({ act: true, digits: "777", entries: fifteen("777").filter((_, i) => !drop.includes(i)) }), GRAPH());
const s = (source: string, target: string, n: bigint) => ({ source, target, role: "s", n, d: 1n, context: null });
const SLOTS = { u: ["z"], h: ["aa", "z"], p: ["z", "aa"] };
const SEVEN = (refs: readonly string[]) => ({
  bodies: { aa: refs, z: [] as string[] },
  proofs: { z: Object.fromEntries(refs.map((r) => [r, [["00", K], ["01", J]] as const])), aa: Object.fromEntries(refs.map((r) => [r, [["00", K], ["02", K]] as const])) },
});

describe("the figures by hand", () => {
  test("a {ref Ref} key pair is 45 octets and a {role s, target Ref} pair 59", () => {
    assert.equal(pair(REF_KEY_T, refKey(A)).length / 2, 45);
    assert.equal(pair(INCOMING_T.rt, incomingKey({ role: "s", target: tg.ref(A) })).length / 2, 59);
  });
});

describe("true 777: each allowance fits and crosses by one", () => {
  test("one step, five slot positions, fifteen component uses and 717 key octets fit together", () => {
    const m = new CalculationWork();
    assert.equal(calculateLowered(T777(), { reads: 1, widths: 5, uses: 15, keyOctets: 717, unionNodes: 30, pairNodes: 58, ruleSteps: 42 }, m).ok, true);
    assert.deepEqual([m.corrections, m.widths, m.reserved, m.keyOctets, m.lookups], [1, 5, 15, 717, 15]);
  });
  test("no step: the correction stops before its widths", () => {
    const m = new CalculationWork();
    throwsLimit(() => calculateLowered(T777(), { reads: 0 }, m), /0 reads and corrections/);
    assert.deepEqual([m.corrections, m.widths, m.lookups], [1, 0, 0]);
  });
  test("four slot positions: P crosses after S and H, before any lookup", () => {
    const m = new CalculationWork();
    throwsLimit(() => calculateLowered(T777(), { widths: 4 }, m), /4 slot positions/);
    assert.deepEqual([m.widths, m.lookups], [5, 0]);
  });
  test("fourteen uses: C's reservation crosses after C → B is judged, every endpoint read done", () => {
    const m = new CalculationWork();
    throwsLimit(() => calculateLowered(T777(), { uses: 14 }, m), /14 uses/);
    assert.deepEqual([m.reserved, m.lookups, m.endpointReads, m.admissions, m.reachedRefs], [15, 14, 6, 2, 1]);
  });
  test("716 key octets: the last key, incoming at C, cannot be sized in the 58 octets left", () => {
    const m = new CalculationWork();
    throwsLimit(() => calculateLowered(T777(), { keyOctets: 716 }, m), /58 octets/);
    assert.deepEqual([m.keyOctets, m.lookups], [658, 14]);
  });
});

describe("crossings in a later visit, within an endpoint read and in a child", () => {
  test("within an endpoint read: 104 key octets charge A's key and z's use of {ref B}; aa's use of the same key crosses before its lookup", () => {
    const m = new CalculationWork();
    throwsLimit(() => calculateLowered(T777(), { keyOctets: 59 + 45 }, m), /104 key octets/);
    assert.deepEqual([m.lookups, m.endpointUses, m.keyOctets, m.encodedOctets], [2, 1, 59 + 45 + 45, 59 + 45]);
  });
  test("within an endpoint read: two uses cannot hold read 0's width; the whole width is reserved before its first lookup", () => {
    const m = new CalculationWork();
    throwsLimit(() => calculateLowered(T777(), { uses: 2 }, m), /2 uses/);
    assert.deepEqual([m.lookups, m.endpointReserved, m.endpointUses], [1, 2, 0]);
    assert.equal(calculateLowered(T777(), { uses: 15 }).ok, true);
  });
  test("in a later visit: nine uses hold A's visit and B → A's reads; B's reservation crosses at its offer", () => {
    const m = new CalculationWork();
    throwsLimit(() => calculateLowered(T777(), { uses: 9 }, m), /9 uses/);
    assert.deepEqual([m.lookups, m.admissions, m.reachedRefs, m.endpointReads], [9, 1, 0, 4]);
  });
  test("in a child: the root correction and the child share the use allowance; the child's first read crosses", () => {
    const w: World = { D: [A], act: true, slots: SLOTS, pointers: { z: [s(B, A, 1n)] }, ...SEVEN([A, B]), mask: 15, decide: checkDecide(true) };
    const m0 = worldModel(w);
    // Root: A's incoming 1 + four reads 8 + B's incoming 1 = 10. The child repeats: 1, then its first read.
    assert.equal(m0.questions.length, 10);
    const inputs = inputsOf(hostClaim(w), graphOf(HOST(), [KID]));
    assert.equal(calculateLowered(inputs, { uses: 20 }).ok, true);
    const m = new CalculationWork();
    throwsLimit(() => calculateLowered(inputs, { uses: 12 }, m), /12 uses/);
    assert.deepEqual([m.corrections, m.lookups, m.endpointReads], [2, 11, 4]);
  });
});

describe("an absent component against later crossings", () => {
  test("its read's reservation crosses first: the limit, not the negative", () => {
    // Entry 1 is aa's body at B: read 0, component 0. Two uses cannot hold read 0.
    const m = new CalculationWork();
    throwsLimit(() => calculateLowered(without(1), { uses: 2 }, m), /2 uses/);
    assert.deepEqual([m.misses, m.lookups], [0, 1]);
  });
  test("a later key charge: the missing entry decides first; reversed, the charge crosses before the lookup", () => {
    const m = new CalculationWork();
    assert.equal(calculateLowered(without(1), { keyOctets: 104 }, m).ok, false);
    assert.deepEqual([m.misses, m.lookups], [1, 2]);
    // Entry 7 is z's body at B, component 1 of read 0: its charge crosses before the lookup that would miss.
    const r = new CalculationWork();
    throwsLimit(() => calculateLowered(without(7), { keyOctets: 104 }, r), /104 key octets/);
    assert.deepEqual([r.misses, r.lookups], [0, 2]);
  });
  test("a later pair's reservation: the earlier miss decides; a miss after that reservation leaves the limit", () => {
    const m = new CalculationWork();
    assert.equal(calculateLowered(without(1), { uses: 9 }, m).ok, false);
    assert.deepEqual([m.misses, m.lookups], [1, 2]);
    // Entry 2 is aa's body at C, read 4 of C → B, after B's reservation at its offer.
    const r = new CalculationWork();
    throwsLimit(() => calculateLowered(without(2), { uses: 9 }, r), /9 uses/);
    assert.equal(r.misses, 0);
  });
});

describe("unions, pairs and rule work", () => {
  test("union nodes: 30 fit; at 29 the first proof union crosses before its projection", () => {
    assert.equal(calculateLowered(T777(), { unionNodes: 30 }).ok, true);
    const m = new CalculationWork();
    throwsLimit(() => calculateLowered(T777(), { unionNodes: 29 }, m), /29 expanded nodes/);
    // The first Header has two contributors in each direction, one row, two bounds and a field link.
    assert.equal(m.endpointLinks, 4 + 1 + 1 + 2 + 1);
    assert.deepEqual([m.endpointUnions, m.projections, m.lookups, m.unionNodes], [2, 1, 5, 27 + 30]);
  });
  test("pair nodes: 58 fit; at 57 the first pair crosses after its reads, before any test runs", () => {
    assert.equal(calculateLowered(T777(), { pairNodes: 58 }).ok, true);
    const m = new CalculationWork();
    throwsLimit(() => calculateLowered(T777(), { pairNodes: 57 }, m), /57 expanded nodes/);
    assert.deepEqual([m.pairNodes, m.endpointReads, m.rule.tests], [58, 4, 0]);
  });
  test("a self-pair counts each shared field at both appearances: 58 nodes, crossing at 57", () => {
    const w: World = { D: [A], act: true, slots: SLOTS, pointers: { z: [s(A, A, 0n)] }, ...SEVEN([A]), mask: 15, decide: checkDecide(true) };
    // A suppresses itself: a reached cycle once judged.
    const inputs = inputsOf(worldClaim(w, CHECK, { claim: ["80", "80", "80"] }), GRAPH());
    const fit = new CalculationWork();
    assert.equal(calculateLowered(inputs, { pairNodes: 58 }, fit).ok, false);
    assert.deepEqual([fit.cycles, fit.pairNodes, fit.endpointReads], [1, 58, 2]);
    throwsLimit(() => calculateLowered(inputs, { pairNodes: 57 }), /57 expanded nodes/);
  });
  test("rule steps: 42 fit; at 41 the second pair crosses: one allowance for every pair", () => {
    assert.equal(calculateLowered(T777(), { ruleSteps: 42 }).ok, true);
    const m = new CalculationWork();
    throwsLimit(() => calculateLowered(T777(), { ruleSteps: 41 }, m), /executed occurrences/);
    assert.deepEqual([m.admissions, m.lookups, m.endpointReads], [1, 14, 6]);
  });
  test("rule steps across instances: the child continues the root's allowance", () => {
    const w: World = { D: [A], act: true, slots: SLOTS, pointers: { z: [s(B, A, 1n)] }, ...SEVEN([A, B]), mask: 15, decide: checkDecide(true) };
    const inputs = inputsOf(hostClaim(w), graphOf(HOST(), [KID]));
    // One pair per correction: 21 steps each.
    assert.equal(calculateLowered(inputs, { ruleSteps: 42 }).ok, true);
    const m = new CalculationWork();
    throwsLimit(() => calculateLowered(inputs, { ruleSteps: 41 }, m), /executed occurrences/);
    assert.equal(m.corrections, 2);
  });
});

describe("bounded growth", () => {
  const letter = (i: number) => "00".repeat(30) + "01" + i.toString(16).padStart(2, "0");
  test("interleaved signers: one stable sort per proof read, at most n⌈log2 n⌉ + n comparisons", () => {
    for (const n of [8, 32, 64]) {
      const rows = Array.from({ length: n }, (_, i) => [i.toString(16).padStart(2, "0"), i % 2 === 0 ? K : J] as const);
      const w: World = {
        D: [A], act: true, slots: { u: ["z"], h: ["z"], p: ["z"] }, pointers: { z: [s(B, A, 1n)] },
        bodies: { z: [] }, proofs: { z: { [B]: rows } }, mask: 2, decide: () => ({ tests: [false], disposition: "ignore" }),
      };
      const prog = checkProgram(ruleOf([[RX.bin("and", RX.bool(false), RX.bin("eq", RX.field(RX.row, "sourceSigners"), RX.field(RX.row, "sourceSigners"))), "dispute"]], "ignore"));
      const m = new CalculationWork();
      calculated(worldClaim(w, prog, { actArg: false }), graphOf(prog, []), m);
      assert.equal(m.elements, 2);
      assert.ok(m.signerComparisons <= n * Math.ceil(Math.log2(n)) + n, `${n}: ${m.signerComparisons}`);
      assert.ok(m.signerComparisons >= n - 1);
    }
  });
  test("many pairs sharing one target: the target is read once; work grows linearly with the pairs", () => {
    const counts = (n: number) => {
      const sources = Array.from({ length: n }, (_, i) => letter(i));
      const w: World = {
        D: [A], act: true, slots: SLOTS, pointers: { z: sources.map((x, i) => s(x, A, BigInt(i))) }, bodies: { aa: [], z: [] }, proofs: { z: {}, aa: {} },
        mask: 15, decide: checkDecide(true),
      };
      const m = new CalculationWork();
      calculated(worldClaim(w, CHECK), GRAPH(), m);
      return m;
    };
    const [a, b] = [counts(16), counts(32)];
    // Per pair: two new reads at its source (4 uses); the target's two reads once.
    assert.deepEqual([a.endpointReads, b.endpointReads], [2 * 16 + 2, 2 * 32 + 2]);
    assert.deepEqual([b.lookups - a.lookups, b.fieldUses - a.fieldUses, b.endpointLinks - a.endpointLinks > 0], [16 * 4, 16 * 4, true]);
    assert.ok(b.endpointLinks <= 2 * a.endpointLinks + 8);
  });
});

describe("the meter after a negative and after a stop", () => {
  test("counts accumulate; allowances do not", () => {
    const m = new CalculationWork();
    assert.equal(calculateBasis(without(1), m).ok, false);
    assert.equal(calculateBasis(T777(), m).ok, true);
    const pointerRule = checkProgram(ruleOf([[RX.pointer(RX.bool(true)), "dispute"]], "ignore"));
    const w: World = { D: [A], act: true, slots: SLOTS, pointers: { z: [] }, bodies: { aa: [], z: [] }, proofs: { z: {}, aa: {} }, mask: 0,
      decide: () => ({ tests: [false], disposition: "ignore" }) };
    // Formerly a local stop: the pointer rule now runs, one empty incoming use at A, no pair, no source read.
    assert.equal(calculateBasis(inputsOf(worldClaim(w, pointerRule, { actArg: false }), graphOf(pointerRule, [])), m).ok, true);
    assert.equal(calculateBasis(T777(), m).ok, true);
    // The negative began read 0 before its first lookup missed: 1 + 6 + 6 fresh reads.
    assert.deepEqual([m.calculations, m.negatives, m.stops, m.described, m.endpointReads, m.lookups, m.sourceReads], [4, 1, 0, 3, 13, 2 + 15 + 1 + 15, 0]);
    void calculationCorrection;
    void C;
    void ar;
  });
});
