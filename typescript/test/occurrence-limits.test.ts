// Slice 3.57 (docs/alg2/3-57-occurrences.md), evidence 4: work on Addresses and Pointed, fit and stop
// one below each figure on execution and calculation; the predicate inspections of Pointed on fresh
// meters; the comparison component and step limits inside a supplied judgment; and a constructed
// record whose Option(Occurrence) field decides whether 65,527 Bools fit.
//
// Hand figures (derived in ./addresses-fixture.ts and ./pointed-fixture.ts):
// - Addresses at mask 255: 27 operand rows (8 + 7 + 6 + 6) and 122 executed occurrences (48 + 14 + 42
//   + 18); results of 25, 37, 23 and 8 nodes. Only opened's 37 are expanded result nodes on the
//   shared allowance of expand, join and summarize; there are no join or summary nodes.
// - Pointed at (a,0): operand rows 1 (the key Set) + 4 + 1 = 6; two slot positions and two uses, each
//   key pair {ref a} 45 octets (pair head 1, type 9, payload 35): 90 key octets. Predicates 44
//   occurrences, shown 7. At (a,4) and (a,−1) only the 44. At 43 the last predicate stops at its
//   right Number parameter after its left Some: 28 constructed nodes; at 44, 32.
// - A supplied test eq(occurrence(who, at), occurrence(other, at)) with who = a and at = U: steps eq,
//   occurrence, who, at (the left Some), occurrence, other, at. The comparison spends one component
//   on the Options, then one on the Occurrences, which compares the Refs (32 equal octets, or one
//   when the first octet differs) and then the integers (width max(9, 9) = 9 units).
// - Record{blob List(Bool), maybe Option(Occurrence)}: 5 type nodes. Constructed nodes 5 + 1 (record)
//   + (1 + n) (the List) + 2 (Some, Occurrence) = n + 9, so n = 65,527 fits at 65,536; with None the
//   last field takes 1 node and n = 65,528 fits. Larger products are bounded on paper: each further
//   Bool costs one node, so no larger list fits once 65,536 is reached.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { calculationInstruction, CalculationWork } from "../src/calculation.ts";
import { ProgramWork, runInstruction, type ProgramRun } from "../src/program.ts";
import { lowered, PROGRAM_LIMITS, runContextWith } from "../src/internal/program.ts";
import { ExecutionLimit } from "../src/restricted.ts";
import {
  bindRule, checkExpression, checkRule, ExpressionWork, inspectItems, inspectPredicate, judgeRule, judgmentTestItems, makeValue, MAX_NODES, RULE_LIMITS, runExpression, ValueWork,
  type OperationRun, type ParameterDeclaration, type Value, type ValueType,
} from "../src/value.ts";
import { calculated, calculateLowered, inputsOf } from "./calculation-fixture.ts";
import { graphOf, refusal } from "./restrictions-helpers.ts";
import { valueOf } from "./retain-fixture.ts";
import { accordTable, storesOf } from "./accord-fixture.ts";
import { ADDRESSES, addressesRun, argsOf as addressesArgs, itemsOf as addressesItems, A_REF, F_REF, U } from "./addresses-fixture.ts";
import { argHexes, itemsOf as pointedItems, PARAM_NAMES, POINTED, pointedRun, QUESTIONS, label, type Question } from "./pointed-fixture.ts";

const fits = (r: { ok: boolean }) => assert.ok(r.ok, `fits: ${refusal(r as never)}`);

// ---------------------------------------------------------------------------------------------
// Addresses

const ADDRESSES_GRAPH = graphOf(ADDRESSES, []);
function runAddresses(o: { operandRows?: number; occurrences?: number; resultNodes?: number }, meter = new ProgramWork()) {
  return runContextWith(ADDRESSES_GRAPH, addressesArgs({ mask: 255 }), ["refs", "places"], null, [], [], [], () => true, meter,
    lowered({ ...PROGRAM_LIMITS, ...o }));
}

describe("Addresses at mask 255: four instructions, 27 operand rows, 122 executed occurrences", () => {
  test("execution: fits at 27 rows, 122 occurrences and 37 shared result nodes; stops one below each", () => {
    const m = new ProgramWork();
    const r = runAddresses({ operandRows: 27, occurrences: 122, resultNodes: 37 }, m);
    fits(r);
    assert.deepEqual([m.operandRows, m.resultNodes], [27, 37], "only the expansion spends the shared node allowance");
    assert.ok(r.ok);
    const run = r.run as ProgramRun;
    const ins = [0, 1, 2, 3].map((k) => runInstruction(run, k));
    assert.deepEqual(ins.map((x) => (x.executed ? x.occurrences : -1)), [48, 14, 42, 18]);
    assert.deepEqual(ins.map((x) => (x.executed ? x.operation!.resultNodes : -1)), [25, 37, 23, 8]);
    assert.deepEqual(ins.map((x) => (x.executed ? x.operation!.inputSize : -1)), [8, 7, 6, 6]);
    for (const lower of [{ operandRows: 26 }, { occurrences: 121 }, { resultNodes: 36 }]) assert.throws(() => runAddresses(lower), ExecutionLimit, JSON.stringify(lower));
  });
  test("calculation: fits at 27 rows, 122 occurrences and 37 result nodes; stops one below each; the same per-instruction figures", () => {
    const inputs = inputsOf(addressesItems(addressesRun()).basis, ADDRESSES_GRAPH);
    const meter = new CalculationWork();
    assert.ok(calculateLowered(inputs, { operandRows: 27, occurrences: 122, resultNodes: 37 }, meter).ok);
    assert.equal(meter.operandRows, 27);
    assert.equal(meter.expression.executed, 122);
    for (const lower of [{ operandRows: 26 }, { occurrences: 121 }, { resultNodes: 36 }]) assert.throws(() => calculateLowered(inputs, lower), ExecutionLimit, JSON.stringify(lower));
    const calc = calculated(addressesItems(addressesRun()).basis, ADDRESSES_GRAPH);
    const nodes = [0, 1, 2, 3].map((k) => {
      const x = calculationInstruction(calc, 0, k);
      assert.ok(x.executed && "run" in x);
      return (x.run as OperationRun).resultNodes;
    });
    assert.deepEqual(nodes, [25, 37, 23, 8]);
  });
  test("each operation keeps its own allowances: formed's rows inspected one by one, 6 occurrences each; None 3 and Some 4 nodes inside the record", () => {
    const r = runAddresses({});
    assert.ok(r.ok);
    const formed = runInstruction(r.run as ProgramRun, 0);
    assert.ok(formed.executed && formed.operation !== null);
    assert.deepEqual([formed.occurrences, formed.operation.resultSize], [48, 7]);
    const calc = calculated(addressesItems(addressesRun()).basis, ADDRESSES_GRAPH);
    const c = calculationInstruction(calc, 0, 0);
    assert.ok(c.executed && "run" in c);
    for (const op of [formed.operation, c.run as OperationRun]) {
      const meter = new ExpressionWork();
      const each: number[][] = [];
      for (let i = 0; i < 8; i += 1) {
        const before = [meter.executed, meter.constructedNodes];
        inspectItems(op, i, meter);
        each.push([meter.executed - before[0]!, meter.constructedNodes - before[1]!]);
      }
      // Asked rows in order: −1 and 3/2 form None. The record {address} adds its 3 type nodes, itself
      // and its field's payload: 3 + 1 + 1 after None (8 in all), 3 + 1 + 2 after Some (10).
      assert.deepEqual(each.map(([, n]) => n), [8, 10, 10, 10, 8, 10, 10, 10]);
      assert.deepEqual(each.map(([e]) => e), Array(8).fill(6));
    }
  });
});

// ---------------------------------------------------------------------------------------------
// Pointed

const POINTED_GRAPH = graphOf(POINTED, []);
const pointedArgs = (x: Question) => {
  const hexes = argHexes(x);
  return PARAM_NAMES.map((n, i) => [n, valueOf(hexes[i]!)] as const);
};
function runPointed(x: Question, o: { operandRows?: number; occurrences?: number }, meter = new ProgramWork()) {
  return runContextWith(POINTED_GRAPH, pointedArgs(x), ["claims", "witnesses"], null, accordTable(storesOf(), []), [["u", [0, 1]]], [], () => true, meter,
    lowered({ ...PROGRAM_LIMITS, ...o }));
}
const A0 = QUESTIONS[0]!;
const A4 = QUESTIONS[4]!;
const AMINUS = QUESTIONS[5]!;

describe("Pointed: three instructions, six operand rows, two uses and 90 key octets", () => {
  test("(a,0) on execution: 6 rows and 51 occurrences, predicates 44 then shown 7; one below each stops", () => {
    const m = new ProgramWork();
    const r = runPointed(A0, { operandRows: 6, occurrences: 51 }, m);
    fits(r);
    assert.equal(m.operandRows, 6);
    assert.ok(r.ok);
    const ins = [1, 2].map((k) => runInstruction(r.run as ProgramRun, k));
    assert.deepEqual(ins.map((x) => (x.executed ? x.occurrences : -1)), [44, 7]);
    for (const lower of [{ operandRows: 5 }, { occurrences: 50 }]) assert.throws(() => runPointed(A0, lower), ExecutionLimit, JSON.stringify(lower));
  });
  test("(a,0) on calculation: two slot positions, two uses, 90 key octets, 6 rows and 51 occurrences", () => {
    const inputs = inputsOf(pointedItems(pointedRun()).basis, POINTED_GRAPH);
    const meter = new CalculationWork();
    assert.ok(calculateLowered(inputs, { operandRows: 6, occurrences: 51 }, meter).ok);
    assert.deepEqual([meter.reads, meter.widths, meter.keyOctets, meter.operandRows, meter.expression.executed], [1, 2, 90, 6, 51]);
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
  test("(a,4) at 43: the last predicate has formed its left Some when its right Number parameter stops: 28 constructed nodes; at 44, 32", () => {
    const stopped = new ProgramWork();
    assert.throws(() => runPointed(A4, { occurrences: 43 }, stopped), ExecutionLimit);
    assert.deepEqual([stopped.expressions.executed, stopped.expressions.constructedNodes], [43, 28]);
    const fit = new ProgramWork();
    fits(runPointed(A4, { occurrences: 44 }, fit));
    assert.deepEqual([fit.expressions.executed, fit.expressions.constructedNodes], [44, 32]);
    const inputs = inputsOf(pointedItems(pointedRun({ question: A4 })).basis, POINTED_GRAPH);
    const c = new CalculationWork();
    assert.throws(() => calculateLowered(inputs, { occurrences: 43 }, c), ExecutionLimit);
    assert.deepEqual([c.expression.executed, c.expression.constructedNodes], [43, 28]);
    const cf = new CalculationWork();
    assert.ok(calculateLowered(inputs, { occurrences: 44 }, cf).ok);
    assert.deepEqual([cf.expression.executed, cf.expression.constructedNodes], [44, 32]);
  });
  test("the four predicates opened on a fresh inspection meter per question and path; fresh limits on a reused meter", () => {
    const expected = new Map<Question, number[]>([
      [A0, [4, 44, 8, 128, 4, 32]], [A4, [4, 44, 8, 128, 4, 32]], [AMINUS, [4, 44, 4, 0, 0, 28]],
    ]);
    const reused = new ExpressionWork();
    let runs = 0;
    for (const [x, want] of expected) {
      const p = pointedRun({ question: x });
      assert.ok(p.r.outcome.ok);
      const fromRun = runInstruction(p.r.outcome.run, 1);
      assert.ok(fromRun.executed && fromRun.operation !== null);
      const c = calculationInstruction(calculated(pointedItems(p).basis, POINTED_GRAPH), 0, 1);
      assert.ok(c.executed && c.operation === "where");
      for (const kept of [fromRun.operation, c.run as OperationRun]) {
        const meter = new ExpressionWork();
        for (let i = 0; i < 4; i += 1) {
          inspectPredicate(kept, i, meter);
          inspectPredicate(kept, i, reused);
          runs += 1;
        }
        const v = meter.values;
        assert.deepEqual([v.comparisons, meter.executed, v.components, v.octets, v.widths, meter.constructedNodes], want, label(x));
      }
    }
    assert.equal(reused.executed, runs * 11, "each inspection runs 11 occurrences on fresh limits");
  });
});

// ---------------------------------------------------------------------------------------------
// A supplied judgment: the comparison of two separately formed Some(a,U)

describe("a supplied judgment comparing two separately formed Some(a,U)", () => {
  const ref: ValueType = { kind: "ref" };
  const num: ValueType = { kind: "number" };
  const make = (t: ValueType, x: unknown): Value => {
    const r = makeValue(t, x, new ValueWork());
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
  test("one component stops before either Ref: 1 component, 0 octets, 0 widths; two spend 32 octets and 9 widths; f on the right spends 1 octet", () => {
    const same = judgmentFor(A_REF);
    const one = new ExpressionWork();
    assert.throws(() => judgmentTestItems(same, 0, one, { ...RULE_LIMITS, components: 1 }), ExecutionLimit);
    assert.deepEqual([one.values.components, one.values.octets, one.values.widths, one.values.comparisons], [1, 0, 0, 1]);
    const two = new ExpressionWork();
    assert.ok(judgmentTestItems(same, 0, two, { ...RULE_LIMITS, components: 2 }));
    assert.deepEqual([two.values.components, two.values.octets, two.values.widths], [2, 32, 9]);
    const other = new ExpressionWork();
    assert.ok(judgmentTestItems(judgmentFor(F_REF), 0, other, { ...RULE_LIMITS, components: 2 }));
    assert.deepEqual([other.values.components, other.values.octets, other.values.widths], [2, 1, 0]);
  });
  test("occurrence evaluates its Ref before its Number, even when the allowance runs out", () => {
    const who = ["param", "who"];
    const same = judgmentFor(A_REF, ["case", ["some", who], who, "x", ["local", "x"]]);
    // Steps 1–5 enter eq, occurrence, case, some and who. Some(Ref) is now complete.
    // Reading the Number first would leave no step for who and no constructed nodes.
    const five = new ExpressionWork();
    assert.throws(() => judgmentTestItems(same, 0, five, { ...RULE_LIMITS, steps: 5 }), ExecutionLimit);
    assert.deepEqual([five.executed, five.constructedNodes, five.values.comparisons], [5, 4, 0]);
    // Steps 6–10 read the local Ref, at, the other occurrence, other and at.
    const ten = new ExpressionWork();
    assert.ok(judgmentTestItems(same, 0, ten, { ...RULE_LIMITS, steps: 10 }));
    assert.deepEqual([ten.executed, ten.constructedNodes, ten.values.comparisons], [10, 12, 1]);
  });
  test("the seventh step: at six only the left Option has been formed and no comparison has run", () => {
    const same = judgmentFor(A_REF);
    const six = new ExpressionWork();
    assert.throws(() => judgmentTestItems(same, 0, six, { ...RULE_LIMITS, steps: 6 }), ExecutionLimit);
    assert.deepEqual([six.executed, six.constructedNodes, six.values.comparisons], [6, 4, 0]);
    const seven = new ExpressionWork();
    assert.ok(judgmentTestItems(same, 0, seven, { ...RULE_LIMITS, steps: 7 }));
    assert.deepEqual([seven.executed, seven.constructedNodes, seven.values.comparisons], [7, 8, 1]);
    // Fresh limits on each inspection, even on the same meter.
    for (let k = 0; k < 3; k += 1) assert.ok(judgmentTestItems(same, 0, seven, { ...RULE_LIMITS, steps: 7 }));
    assert.equal(seven.executed, 28);
  });
});

// ---------------------------------------------------------------------------------------------
// A constructed record with a List(Bool) and an Option(Occurrence)

describe("a record {blob List(Bool), maybe Option(Occurrence)} at the node limit", () => {
  const bool: ValueType = { kind: "bool" };
  const listT: ValueType = { kind: "list", of: bool };
  const blob = (n: number): Value => {
    const r = makeValue(listT, Array.from({ length: n }, () => ({ kind: "bool", value: false })), new ValueWork());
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
    const m = new ExpressionWork();
    return { go: () => runExpression(c.expression, undefined, [["at", a.value], ["blob", list], ["who", who.value]], m), m };
  };
  test("its type takes five nodes; with Some 65,527 Bools fit exactly at 65,536 and one more stops; with None the larger record fits", () => {
    const meter = new ExpressionWork();
    assert.ok(checkExpression(["record", [["blob", ["param", "blob"]], ["maybe", ["occurrence", ["param", "who"], ["param", "at"]]]]], undefined, params, meter).ok);
    // The record's own type: Record, List, Bool, Option and Occurrence; the occurrence's two besides.
    assert.equal(meter.inferredNodes, 2 + 5);
    assert.equal(MAX_NODES, 65_536);
    const exact = blob(65_527);
    const larger = blob(65_528);
    const fit = run(exact, true);
    assert.ok(fit.go().ok);
    // The Some: 4 nodes; the record: 5 type + 1 + 65,528 + 2 = 65,536.
    assert.equal(fit.m.constructedNodes, 4 + 65_536);
    assert.throws(() => run(larger, true).go(), ExecutionLimit);
    const none = run(larger, false);
    assert.ok(none.go().ok);
    assert.equal(none.m.constructedNodes, 3 + 65_536);
    // The same List payload reused: no larger list is needed to cross by one.
    assert.throws(() => run(blob(65_529), false).go(), ExecutionLimit);
  });
});
