import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { calculateBasis } from "../src/calculation.ts";
import { ExecutionLimit } from "../src/restricted.ts";
import { INCOMING_T, incomingKey, REF_KEY_T, refKey, tg } from "./hand.ts";
import { calculateLowered, inputsOf } from "./calculation-fixture.ts";
import { graphOf, lazyValue } from "./restrictions-helpers.ts";
import { pair } from "./basis-fixture.ts";
import { RX, ruleOf } from "./handoff-fixture.ts";
import {
  A, B, CHECK, checkClaim, checkDecide, checkProgram, fifteen, HOST, hostClaim, J, K, KID, worldClaim, worldModel, type World,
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
    assert.equal(calculateLowered(T777(), { reads: 1, widths: 5, uses: 15, keyOctets: 717, unionNodes: 30, pairNodes: 58, ruleSteps: 42 }).ok, true);
  });
  test("no step: the correction stops before its widths", () => {
    throwsLimit(() => calculateLowered(T777(), { reads: 0 }), /0 reads and corrections/);
  });
  test("four slot positions: P crosses after S and H, before any lookup", () => {
    throwsLimit(() => calculateLowered(T777(), { widths: 4 }), /4 slot positions/);
  });
  test("fourteen uses: C's reservation crosses after C → B is judged, every endpoint read done", () => {
    throwsLimit(() => calculateLowered(T777(), { uses: 14 }), /14 uses/);
  });
  test("716 key octets: the last key, incoming at C, cannot be sized in the 58 octets left", () => {
    throwsLimit(() => calculateLowered(T777(), { keyOctets: 716 }), /58 octets/);
  });
});

describe("crossings in a later visit, within an endpoint read and in a child", () => {
  test("within an endpoint read: 104 key octets cross", () => {
    throwsLimit(() => calculateLowered(T777(), { keyOctets: 59 + 45 }), /104 key octets/);
  });
  test("within an endpoint read: two uses cannot hold read 0's width", () => {
    throwsLimit(() => calculateLowered(T777(), { uses: 2 }), /2 uses/);
    assert.equal(calculateLowered(T777(), { uses: 15 }).ok, true);
  });
  test("in a later visit: nine uses cross at B's offer", () => {
    throwsLimit(() => calculateLowered(T777(), { uses: 9 }), /9 uses/);
  });
  test("in a child: the root correction and the child share the use allowance; the child's first read crosses", () => {
    const w: World = { D: [A], act: true, slots: SLOTS, pointers: { z: [s(B, A, 1n)] }, ...SEVEN([A, B]), mask: 15, decide: checkDecide(true) };
    const m0 = worldModel(w);
    // Root: A's incoming 1 + four reads 8 + B's incoming 1 = 10. The child repeats: 1, then its first read.
    assert.equal(m0.questions.length, 10);
    const inputs = inputsOf(hostClaim(w), graphOf(HOST(), [KID]));
    assert.equal(calculateLowered(inputs, { uses: 20 }).ok, true);
    throwsLimit(() => calculateLowered(inputs, { uses: 12 }), /12 uses/);
  });
});

describe("an absent component against later crossings", () => {
  test("its read's reservation crosses first: the limit, not the negative", () => {
    // Entry 1 is aa's body at B: read 0, component 0. Two uses cannot hold read 0.
    throwsLimit(() => calculateLowered(without(1), { uses: 2 }), /2 uses/);
  });
  test("a later key charge: the missing entry decides first; reversed, the charge crosses before the lookup", () => {
    assert.equal(calculateLowered(without(1), { keyOctets: 104 }).ok, false);
    throwsLimit(() => calculateLowered(without(7), { keyOctets: 104 }), /104 key octets/);
  });
  test("a later pair's reservation: the earlier miss decides; a miss after that reservation leaves the limit", () => {
    assert.equal(calculateLowered(without(1), { uses: 9 }).ok, false);
    // Entry 2 is aa's body at C, read 4 of C → B, after B's reservation at its offer.
    throwsLimit(() => calculateLowered(without(2), { uses: 9 }), /9 uses/);
  });
});

describe("unions, pairs and rule work", () => {
  test("union nodes: 30 fit; at 29 the first proof union crosses before its projection", () => {
    assert.equal(calculateLowered(T777(), { unionNodes: 30 }).ok, true);
    throwsLimit(() => calculateLowered(T777(), { unionNodes: 29 }), /29 expanded nodes/);
  });
  test("pair nodes: 58 fit; at 57 the first pair crosses after its reads, before any test runs", () => {
    assert.equal(calculateLowered(T777(), { pairNodes: 58 }).ok, true);
    throwsLimit(() => calculateLowered(T777(), { pairNodes: 57 }), /57 expanded nodes/);
  });
  test("a self-pair counts each shared field at both appearances: 58 nodes, crossing at 57", () => {
    const w: World = { D: [A], act: true, slots: SLOTS, pointers: { z: [s(A, A, 0n)] }, ...SEVEN([A]), mask: 15, decide: checkDecide(true) };
    // A suppresses itself: a reached cycle once judged.
    const inputs = inputsOf(worldClaim(w, CHECK, { claim: ["80", "80", "80"] }), GRAPH());
    assert.equal(calculateLowered(inputs, { pairNodes: 58 }).ok, false);
    throwsLimit(() => calculateLowered(inputs, { pairNodes: 57 }), /57 expanded nodes/);
  });
  test("rule steps: 42 fit; at 41 the second pair crosses: one allowance for every pair", () => {
    assert.equal(calculateLowered(T777(), { ruleSteps: 42 }).ok, true);
    throwsLimit(() => calculateLowered(T777(), { ruleSteps: 41 }), /executed occurrences/);
  });
  test("rule steps across instances: the child continues the root's allowance", () => {
    const w: World = { D: [A], act: true, slots: SLOTS, pointers: { z: [s(B, A, 1n)] }, ...SEVEN([A, B]), mask: 15, decide: checkDecide(true) };
    const inputs = inputsOf(hostClaim(w), graphOf(HOST(), [KID]));
    // One pair per correction: 21 steps each.
    assert.equal(calculateLowered(inputs, { ruleSteps: 42 }).ok, true);
    throwsLimit(() => calculateLowered(inputs, { ruleSteps: 41 }), /executed occurrences/);
  });
});

describe("allowances after a negative", () => {
  test("each calculation keeps its own allowances", () => {
    assert.equal(calculateBasis(without(1)).ok, false);
    assert.equal(calculateBasis(T777()).ok, true);
    const pointerRule = checkProgram(ruleOf([[RX.pointer(RX.bool(true)), "dispute"]], "ignore"));
    const w: World = { D: [A], act: true, slots: SLOTS, pointers: { z: [] }, bodies: { aa: [], z: [] }, proofs: { z: {}, aa: {} }, mask: 0,
      decide: () => ({ tests: [false], disposition: "ignore" }) };
    assert.equal(calculateBasis(inputsOf(worldClaim(w, pointerRule, { actArg: false }), graphOf(pointerRule, []))).ok, true);
    assert.equal(calculateBasis(T777()).ok, true);
  });
});
