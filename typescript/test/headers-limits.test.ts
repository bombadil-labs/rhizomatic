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

describe("true 777: defaults pass and lowered limits stop", () => {
  test("keyColumns, outputOctets, valueNodes and steps stop when lowered", () => {
    assert.equal(calculateLowered(T777(), { keyColumns: 15, outputOctets: 717 }).ok, true);
    assert.throws(() => calculateLowered(T777(), { keyColumns: 14 }), ExecutionLimit);
    assert.throws(() => calculateLowered(T777(), { outputOctets: 716 }), ExecutionLimit);
    assert.throws(() => calculateLowered(T777(), { valueNodes: 29 }), ExecutionLimit);
    assert.throws(() => calculateLowered(T777(), { steps: 10 }), ExecutionLimit);
  });

  test("in a child: the root correction and the child share keyColumns and steps", () => {
    const w: World = { D: [A], act: true, slots: SLOTS, pointers: { z: [s(B, A, 1n)] }, ...SEVEN([A, B]), mask: 15, decide: checkDecide(true) };
    const m0 = worldModel(w);
    assert.equal(m0.questions.length, 10);
    const inputs = inputsOf(hostClaim(w), graphOf(HOST(), [KID]));
    assert.equal(calculateLowered(inputs, { keyColumns: 20 }).ok, true);
    assert.throws(() => calculateLowered(inputs, { keyColumns: 12 }), ExecutionLimit);
    assert.throws(() => calculateLowered(inputs, { steps: 20 }), ExecutionLimit);
  });

  test("a self-pair crosses lowered valueNodes and refuses under defaults", () => {
    const w: World = { D: [A], act: true, slots: SLOTS, pointers: { z: [s(A, A, 0n)] }, ...SEVEN([A]), mask: 15, decide: checkDecide(true) };
    const inputs = inputsOf(worldClaim(w, CHECK, { claim: ["80", "80", "80"] }), GRAPH());
    assert.equal(calculateBasis(inputs).ok, false);
    assert.throws(() => calculateLowered(inputs, { valueNodes: 57 }), ExecutionLimit);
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
