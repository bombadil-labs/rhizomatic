import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { calculationInstruction } from "../src/calculation.ts";
import { runInstruction, type ProgramRun } from "../src/program.ts";
import { lowered, PROGRAM_LIMITS, runContextWith } from "../src/internal/program.ts";
import { ExecutionLimit } from "../src/restricted.ts";
import {
  bindRule, checkExpression, checkRule, inspectItems, judgeRule, judgmentTestItems, makeValue, MAX_NODES, RULE_LIMITS, runExpression,
  type OperationRun, type ParameterDeclaration, type Value, type ValueType,
} from "../src/value.ts";
import { calculated, calculateLowered, inputsOf } from "./calculation-fixture.ts";
import { graphOf, refusal } from "./restrictions-helpers.ts";
import { valueOf } from "./retain-fixture.ts";
import { accordTable, storesOf } from "./accord-fixture.ts";
import { ADDRESSES, addressesRun, argsOf as addressesArgs, itemsOf as addressesItems, A_REF, F_REF, U } from "./addresses-fixture.ts";
import { argHexes, itemsOf as pointedItems, PARAM_NAMES, POINTED, pointedRun, QUESTIONS, label, type Question } from "./pointed-fixture.ts";

const fits = (r: { ok: boolean }) => assert.ok(r.ok, `fits: ${refusal(r as never)}`);

const ADDRESSES_GRAPH = graphOf(ADDRESSES, []);
function runAddresses(o: { operandRows?: number; occurrences?: number; resultNodes?: number }) {
  return runContextWith(ADDRESSES_GRAPH, addressesArgs({ mask: 255 }), ["refs", "places"], null, [], [], [], () => true,
    lowered({ ...PROGRAM_LIMITS, ...o }));
}

describe("Addresses at mask 255: four instructions, 27 operand rows, 122 executed occurrences", () => {
  test("execution: fits at 27 rows, 122 occurrences and 37 shared result nodes; stops one below each", () => {
    const r = runAddresses({ operandRows: 27, occurrences: 122, resultNodes: 37 });
    fits(r);
    assert.ok(r.ok);
    const run = r.run as ProgramRun;
    const ins = [0, 1, 2, 3].map((k) => runInstruction(run, k));
    assert.deepEqual(ins.map((x) => (x.executed ? x.operation!.resultNodes : -1)), [25, 37, 23, 8]);
    assert.deepEqual(ins.map((x) => (x.executed ? x.operation!.inputSize : -1)), [8, 7, 6, 6]);
    for (const lower of [{ operandRows: 26 }, { occurrences: 121 }, { resultNodes: 36 }]) assert.throws(() => runAddresses(lower), ExecutionLimit, JSON.stringify(lower));
  });
  test("calculation: fits at 27 rows, 122 occurrences and 37 result nodes; stops one below each; the same per-instruction figures", () => {
    const inputs = inputsOf(addressesItems(addressesRun()).basis, ADDRESSES_GRAPH);
    assert.ok(calculateLowered(inputs, { operandRows: 27, occurrences: 122, resultNodes: 37 }).ok);
    for (const lower of [{ operandRows: 26 }, { occurrences: 121 }, { resultNodes: 36 }]) assert.throws(() => calculateLowered(inputs, lower), ExecutionLimit, JSON.stringify(lower));
    const calc = calculated(addressesItems(addressesRun()).basis, ADDRESSES_GRAPH);
    const nodes = [0, 1, 2, 3].map((k) => {
      const x = calculationInstruction(calc, 0, k);
      assert.ok(x.executed && "run" in x);
      return (x.run as OperationRun).resultNodes;
    });
    assert.deepEqual(nodes, [25, 37, 23, 8]);
  });
  test("formed's rows inspect one by one on both paths", () => {
    const r = runAddresses({});
    assert.ok(r.ok);
    const formed = runInstruction(r.run as ProgramRun, 0);
    assert.ok(formed.executed && formed.operation !== null);
    assert.equal(formed.operation.resultSize, 7);
    const calc = calculated(addressesItems(addressesRun()).basis, ADDRESSES_GRAPH);
    const c = calculationInstruction(calc, 0, 0);
    assert.ok(c.executed && "run" in c);
    for (const op of [formed.operation, c.run as OperationRun]) {
      for (let i = 0; i < 8; i += 1) inspectItems(op, i);
    }
  });
});

const POINTED_GRAPH = graphOf(POINTED, []);
const pointedArgs = (x: Question) => {
  const hexes = argHexes(x);
  return PARAM_NAMES.map((n, i) => [n, valueOf(hexes[i]!)] as const);
};
function runPointed(x: Question, o: { operandRows?: number; occurrences?: number }) {
  return runContextWith(POINTED_GRAPH, pointedArgs(x), ["claims", "witnesses"], null, accordTable(storesOf(), []), [["u", [0, 1]]], [], () => true,
    lowered({ ...PROGRAM_LIMITS, ...o }));
}
const A0 = QUESTIONS[0]!;
const A4 = QUESTIONS[4]!;
const AMINUS = QUESTIONS[5]!;

describe("Pointed: three instructions, six operand rows, two uses and 90 key octets", () => {
  test("(a,0) on execution: 6 rows and 51 occurrences; one below each stops", () => {
    const r = runPointed(A0, { operandRows: 6, occurrences: 51 });
    fits(r);
    for (const lower of [{ operandRows: 5 }, { occurrences: 50 }]) assert.throws(() => runPointed(A0, lower), ExecutionLimit, JSON.stringify(lower));
  });
  test("(a,0) on calculation: 6 rows and 51 occurrences; one below each stops", () => {
    const inputs = inputsOf(pointedItems(pointedRun()).basis, POINTED_GRAPH);
    assert.ok(calculateLowered(inputs, { operandRows: 6, occurrences: 51 }).ok);
    for (const lower of [{ operandRows: 5 }, { occurrences: 50 }]) assert.throws(() => calculateLowered(inputs, lower), ExecutionLimit, JSON.stringify(lower));
  });
  for (const x of [A4, AMINUS]) {
    test(`${label(x)}: only the 44 predicate occurrences; fits at 44 on both paths and stops at 43`, () => {
      fits(runPointed(x, { occurrences: 44 }));
      const inputs = inputsOf(pointedItems(pointedRun({ question: x })).basis, POINTED_GRAPH);
      assert.ok(calculateLowered(inputs, { occurrences: 44 }).ok);
      assert.throws(() => runPointed(x, { occurrences: 43 }), ExecutionLimit);
      assert.throws(() => calculateLowered(inputs, { occurrences: 43 }), ExecutionLimit);
    });
  }
});

describe("a supplied judgment comparing two separately formed Some(a,U)", () => {
  const ref: ValueType = { kind: "ref" };
  const num: ValueType = { kind: "number" };
  const make = (t: ValueType, x: unknown): Value => {
    const r = makeValue(t, x);
    assert.ok(r.ok);
    return r.value;
  };
  const params: ParameterDeclaration[] = [["at", "value", num], ["other", "value", ref], ["who", "value", ref]];
  const pair = make({ kind: "record", fields: [["source", ref], ["target", ref]] }, [["source", { kind: "ref", address: Buffer.from(A_REF, "hex") }], ["target", { kind: "ref", address: Buffer.from(F_REF, "hex") }]]);
  const judgmentFor = (other: string, leftRef: unknown = ["param", "who"]) => {
    const test = ["eq", ["occurrence", leftRef, ["param", "at"]], ["occurrence", ["param", "other"], ["param", "at"]]];
    const c = checkRule([[[test, "suppress"]], "dispute"], params);
    assert.ok(c.ok);
    const b = bindRule(c.plan, [["at", make(num, { kind: "number", numerator: U, denominator: 1n })], ["other", make(ref, { kind: "ref", address: Buffer.from(other, "hex") })],
      ["who", make(ref, { kind: "ref", address: Buffer.from(A_REF, "hex") })]]);
    assert.ok(b.ok);
    // One incoming member: the rule reads none of it.
    const pointer = make({ kind: "record", fields: [["context", { kind: "option", of: { kind: "text" } }], ["position", num], ["ref", ref], ["role", { kind: "text" }], ["target", { kind: "target" }]] },
      [["context", { kind: "none" }], ["position", { kind: "number", numerator: 0n, denominator: 1n }], ["ref", { kind: "ref", address: Buffer.from(A_REF, "hex") }],
        ["role", { kind: "text", value: "uses" }], ["target", { kind: "ref", address: Buffer.from(F_REF, "hex") }]]);
    return judgeRule(b.rule, pair, [pointer]);
  };
  test("one component stops; two fit for both equal and distinct Refs", () => {
    const same = judgmentFor(A_REF);
    assert.throws(() => judgmentTestItems(same, 0, { ...RULE_LIMITS, components: 1 }), ExecutionLimit);
    assert.ok(judgmentTestItems(same, 0, { ...RULE_LIMITS, components: 2 }));
    assert.ok(judgmentTestItems(judgmentFor(F_REF), 0, { ...RULE_LIMITS, components: 2 }));
  });
  test("occurrence stops at 5 steps and fits at 10", () => {
    const who = ["param", "who"];
    const same = judgmentFor(A_REF, ["case", ["some", who], who, "x", ["local", "x"]]);
    assert.throws(() => judgmentTestItems(same, 0, { ...RULE_LIMITS, steps: 5 }), ExecutionLimit);
    assert.ok(judgmentTestItems(same, 0, { ...RULE_LIMITS, steps: 10 }));
  });
  test("the seventh step: stops at six, fits at seven across repeated inspections", () => {
    const same = judgmentFor(A_REF);
    assert.throws(() => judgmentTestItems(same, 0, { ...RULE_LIMITS, steps: 6 }), ExecutionLimit);
    for (let k = 0; k < 4; k += 1) assert.ok(judgmentTestItems(same, 0, { ...RULE_LIMITS, steps: 7 }));
  });
});

describe("a record {blob List(Bool), maybe Option(Occurrence)} at the node limit", () => {
  const bool: ValueType = { kind: "bool" };
  const listT: ValueType = { kind: "list", of: bool };
  const blob = (n: number): Value => {
    const r = makeValue(listT, Array.from({ length: n }, () => ({ kind: "bool", value: false })));
    assert.ok(r.ok);
    return r.value;
  };
  const params: ParameterDeclaration[] = [["at", "value", { kind: "number" }], ["blob", "value", listT], ["who", "value", { kind: "ref" }]];
  const c = checkExpression(["record", [["blob", ["param", "blob"]], ["maybe", ["occurrence", ["param", "who"], ["param", "at"]]]]], undefined, params);
  assert.ok(c.ok);
  const who = makeValue({ kind: "ref" }, { kind: "ref", address: Buffer.from(A_REF, "hex") });
  const at = (n: bigint, d: bigint) => makeValue({ kind: "number" }, { kind: "number", numerator: n, denominator: d });
  const run = (list: Value, some: boolean) => {
    const a = at(some ? 0n : 1n, some ? 1n : 2n);
    assert.ok(who.ok && a.ok);
    return () => runExpression(c.expression, undefined, [["at", a.value], ["blob", list], ["who", who.value]]);
  };
  test("its type takes five nodes; with Some 65,527 Bools fit exactly at 65,536 and one more stops; with None the larger record fits", () => {
    assert.ok(checkExpression(["record", [["blob", ["param", "blob"]], ["maybe", ["occurrence", ["param", "who"], ["param", "at"]]]]], undefined, params).ok);
    assert.equal(MAX_NODES, 65_536);
    const exact = blob(65_527);
    const larger = blob(65_528);
    assert.ok(run(exact, true)().ok);
    assert.throws(run(larger, true), ExecutionLimit);
    assert.ok(run(larger, false)().ok);
    // The same List payload reused: no larger list is needed to cross by one.
    assert.throws(run(blob(65_529), false), ExecutionLimit);
  });
});
