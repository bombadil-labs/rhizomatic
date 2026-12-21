// Slice 3.58 (docs/alg2/3-58-bytes.md), evidence 4: work. Alphabet and Unpack fit and stop one below
// each figure on execution and calculation; the per-List size stop on standalone Bytes; the shared
// conversion allowance of 1,048,576 octets crossed across rows, calls, an argument and a Basis
// calculation, across rows of one supplied operation, at a program correction and on the second pair
// of one supplied rule budget; fresh allowances for inspection preparations and fresh runs.
//
// Hand figures (derived before any witness call; see also ./alphabet-fixture.ts and ./unpack-fixture.ts):
// - Alphabet at 31: 17 operand rows (5 + 12) and 99 occurrences (5 × 3 + 12 × 7); results 80 and 17
//   nodes, only the expansion's 80 on the shared allowance; constructed nodes 27 (Lists) + 72 (records).
//   One preparation of each of the five expand expressions: 3 occurrences and n + 3 nodes, 15 and 27.
// - Unpack at 05 with K: 47 adds 2 operand rows and 30 occurrences to Choose; its Set takes 352 nodes;
//   each proof's preparation takes 15 occurrences, 170 nodes for the List and 178 for the record.
// - A standalone selection of n octets constructs n + 3 nodes and fits while n + 3 ≤ 65,536, so
//   65,533 fits and 65,534 stops after the operand. A one-field record holding it takes n + 5: at
//   65,532 only the List completes (65,535); at 65,531 both fit (65,534 then 65,536).
// - Chunks: two calls of a where over 16 rows, each row converting the same 32,768-octet parameter,
//   convert 32 × 32,768 = 1,048,576 octets, all the allowance, and construct 32 × 32,771 = 1,048,672
//   nodes in the predicates. The third call's argument converts the tail: zero octets fit with no room
//   left, one stops before the child body. With the shared input lengthened to 32,769 the first 31
//   conversions take 31 × 32,769 = 1,015,839 octets and leave 32,737, so the 32nd, row 15 of the
//   second child, stops; 31 × 32,772 = 1,015,932 nodes are constructed by then.
// - One supplied operation: 32 rows converting 32,768 each spend the allowance; a 33rd row whose tail
//   has one octet stops.
// - Accord with a demanded where over 32 rows converting 32,768 on 31 and 32,767 on the last spends
//   1,048,575; the appended test at a → f then converts one octet (fits) or two (stops there).
// - A supplied rule budget over a → f then b → f with 16 tests: the first pair spends 16 × 32,768 =
//   524,288; the second pair's last test selects 32,768 (fits, exactly 1,048,576) or 32,769 (stops).
//   A fresh budget for the second pair alone fits either way.
// Larger products are bounded on paper: each further octet costs one node and one conversion octet,
// so nothing larger fits once a limit is reached; no test allocates beyond 65,536 octets per Bytes.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { calculationDecision, calculationInstruction, calculationPair, calculationTestItems, CalculationWork } from "../src/calculation.ts";
import { ProgramWork, runInstanceInstruction, runInstruction, runShared, type ProgramRun } from "../src/program.ts";
import { lowered, PROGRAM_LIMITS, runContextWith } from "../src/internal/program.ts";
import { ExecutionLimit } from "../src/restricted.ts";
import {
  bindRule, checkExpression, checkOperation, checkRule, ExpressionWork, inspectItems, inspectPredicate, judgmentTestItems, makeValue, RULE_LIMITS, RuleWork, runExpression,
  runOperation, startEndpointRule, ValueWork, inspectJudgment, type OperationRun, type ParameterDeclaration, type Value, type ValueType,
} from "../src/value.ts";
import { calculated, calculateLowered, inputsOf } from "./calculation-fixture.ts";
import { arg, call, iface, imp, port } from "./calls-fixture.ts";
import { decl, opd, program, X } from "./policy-fixture.ts";
import { graphOf, refusal } from "./restrictions-helpers.ts";
import { arrayItems, retain, valueOf, type RetainInputs } from "./retain-fixture.ts";
import { selectionOf } from "./root-fixture.ts";
import { transport, verifyClaim } from "./reproduce-fixture.ts";
import { ar, bs, clean, int, sha, tx, unhex } from "./hand.ts";
import { ALPHABET, argsOf as alphabetArgs, alphabetRun, itemsOf, claimOfItems } from "./alphabet-fixture.ts";
import { UNPACK, unpackInputs } from "./unpack-fixture.ts";
import { chooseInputs } from "./choose-fixture.ts";
import { CHOOSE } from "./choose-fixture.ts";
import {
  a, accordTable, ACCORD_FORM, correctOf, f, OUTPUTS as ACCORD_OUTPUTS, PARAM_NAMES, PARAMS as ACCORD_PARAMS, argHexes, ruleOf, slotOf, storesOf,
} from "./accord-fixture.ts";
import type { Call } from "./policy-fixture.ts";
import { runCorrection } from "../src/program.ts";
import { correctionJudgment } from "../src/correct.ts";
import { judgmentPair } from "../src/value.ts";
import { pairLetters } from "./reasons-sides.ts";

const fits = (r: { ok: boolean }) => assert.ok(r.ok, `fits: ${refusal(r as never)}`);
const CONVERSION = /1048576 octets of conversion/;
const SIZE = /a constructed value exceeds 65536 expanded nodes/;
/** The empty List(Number) as a literal: one occurrence, no construction. */
const EMPTY_LIST = X.literal(ar("0c", "01"), ar());
const lt = (l: string, r: string) => X.bin("lt", l, r);
/** One Bytes pair hex of n octets, every octet n mod 256 at its position. */
const bytesHex = (n: number, media = "m") => ar("03", ar(tx(media), bs(Buffer.from(Array.from({ length: n }, (_, i) => i % 256)).toString("hex"))));
type Ty = ValueType;
const num: Ty = { kind: "number" };
const bytes: Ty = { kind: "bytes" };
const record = (...fields: [string, Ty][]): Ty => ({ kind: "record", fields });
const bytesValue = (n: number): Value => {
  const r = makeValue(bytes, { kind: "bytes", media: "m", contents: new Uint8Array(n) }, new ValueWork());
  assert.ok(r.ok);
  return r.value;
};
/** Offline verification of a slot-free program: no store callback may run. */
const verifyOffline = (claim: Parameters<typeof verifyClaim>[0], o: RetainInputs) => verifyClaim(claim, o, {
  rosters: () => { throw new Error("a roster was asked for"); },
  bodies: () => { throw new Error("a body was asked for"); },
  held: () => { throw new Error("an answer was asked for"); },
});
/** Replace one argument pair of a Basis (item 6), found by its exact bytes. */
function withArgument(basis: string, from: string, to: string): string {
  const top = arrayItems(basis);
  const entries = arrayItems(top[6]!);
  const k = entries.findIndex((e) => arrayItems(e)[1] === from);
  assert.ok(k >= 0, "the argument is in the Basis");
  const [position] = arrayItems(entries[k]!);
  entries[k] = ar(position!, to);
  top[6] = ar(...entries);
  return ar(...top);
}

// ---------------------------------------------------------------------------------------------
// Alphabet

const ALPHABET_GRAPH = graphOf(ALPHABET, []);
function runAlphabet(o: { operandRows?: number; occurrences?: number; resultNodes?: number }, meter = new ProgramWork()) {
  return runContextWith(ALPHABET_GRAPH, alphabetArgs({ mask: 31 }), ["alphabet", "sites"], null, [], [], [], () => true, meter,
    lowered({ ...PROGRAM_LIMITS, ...o }));
}

describe("Alphabet at 31: 17 operand rows, 99 occurrences, 80 shared result nodes", () => {
  test("execution: fits at 17, 99 and 80; stops one below each; 27 + 72 constructed nodes", () => {
    const m = new ProgramWork();
    const r = runAlphabet({ operandRows: 17, occurrences: 99, resultNodes: 80 }, m);
    fits(r);
    assert.deepEqual([m.operandRows, m.resultNodes, m.expressions.executed, m.expressions.constructedNodes], [17, 80, 99, 27 + 72]);
    assert.ok(r.ok);
    const ins = [0, 1].map((k) => runInstruction(r.run as ProgramRun, k));
    assert.deepEqual(ins.map((x) => (x.executed ? x.occurrences : -1)), [15, 84]);
    assert.deepEqual(ins.map((x) => (x.executed ? x.operation!.resultNodes : -1)), [80, 17]);
    assert.deepEqual(ins.map((x) => (x.executed ? x.operation!.inputSize : -1)), [5, 12]);
    for (const lower of [{ operandRows: 16 }, { occurrences: 98 }, { resultNodes: 79 }]) assert.throws(() => runAlphabet(lower), ExecutionLimit, JSON.stringify(lower));
  });
  test("calculation: fits at 17, 99 and 80; stops one below each; the same per-instruction figures", () => {
    const inputs = inputsOf(itemsOf(alphabetRun()).basis, ALPHABET_GRAPH);
    const meter = new CalculationWork();
    assert.ok(calculateLowered(inputs, { operandRows: 17, occurrences: 99, resultNodes: 80 }, meter).ok);
    assert.deepEqual([meter.operandRows, meter.expression.executed, meter.expression.constructedNodes], [17, 99, 99]);
    for (const lower of [{ operandRows: 16 }, { occurrences: 98 }, { resultNodes: 79 }]) assert.throws(() => calculateLowered(inputs, lower), ExecutionLimit, JSON.stringify(lower));
  });
  test("preparing the five expand expressions once: 15 occurrences and 27 constructed nodes, on both paths", () => {
    const r = runAlphabet({});
    assert.ok(r.ok);
    const calc = calculated(itemsOf(alphabetRun()).basis, ALPHABET_GRAPH);
    const c = calculationInstruction(calc, 0, 0);
    assert.ok(c.executed && "run" in c);
    const a0 = runInstruction(r.run as ProgramRun, 0);
    assert.ok(a0.executed && a0.operation !== null && a0.operation !== undefined);
    for (const op of [a0.operation, c.run as OperationRun]) {
      const meter = new ExpressionWork();
      const each: number[][] = [];
      for (let i = 0; i < 5; i += 1) {
        const before = [meter.executed, meter.constructedNodes];
        const ins = inspectItems(op, i, meter);
        assert.equal(ins.count, 0, "no constructor site");
        each.push([meter.executed - before[0]!, meter.constructedNodes - before[1]!]);
      }
      assert.deepEqual(each, [[3, 3], [3, 6], [3, 6], [3, 6], [3, 6]]);
      assert.deepEqual([meter.executed, meter.constructedNodes], [15, 27]);
    }
  });
});

// ---------------------------------------------------------------------------------------------
// Unpack

describe("Unpack at 05: 47 adds two operand rows and 30 occurrences to Choose; 352 nodes; 15 occurrences, 170 and 178 nodes per proof", () => {
  test("on execution and calculation", () => {
    const u = retain(unpackInputs());
    const c = retain(chooseInputs("05"));
    assert.ok(u.r.outcome.ok && c.r.outcome.ok);
    const x = runInstruction(u.r.outcome.run, 47);
    assert.ok(x.executed && x.operation !== null);
    assert.deepEqual([x.occurrences, x.operation.inputSize, x.operation.resultNodes], [30, 2, 352]);
    const work = (basis: string, program: string) => {
      const meter = new CalculationWork();
      assert.ok(calculateLowered(inputsOf(basis, graphOf(program, [])), {}, meter).ok);
      return [meter.operandRows, meter.expression.executed];
    };
    const ub = itemsOf(u as never).basis;
    const cb = itemsOf(c as never).basis;
    const [ur, ue] = work(ub, UNPACK);
    const [cr, ce] = work(cb, CHOOSE);
    assert.deepEqual([ur! - cr!, ue! - ce!], [2, 30]);
    const calc = calculated(ub, graphOf(UNPACK, []));
    const k = calculationInstruction(calc, 0, 47);
    assert.ok(k.executed && "run" in k);
    for (const op of [x.operation, k.run as OperationRun]) {
      assert.equal(op.resultNodes, 352);
      for (let i = 0; i < 2; i += 1) {
        const m = new ExpressionWork();
        assert.equal(inspectItems(op, i, m).count, 0);
        assert.deepEqual([m.executed, m.constructedNodes], [15, 170 + 178]);
      }
    }
    // The run's own figures stay those of §41: one more fitting budget is not needed here.
    assert.ok(runShared(u.r.outcome.run));
  });
});

// ---------------------------------------------------------------------------------------------
// The per-List size stop

describe("a standalone selection: 65,533 octets fit, 65,534 stop after the operand; a record around it; a skipped selection", () => {
  const params: ParameterDeclaration[] = [["b", "value", bytes]];
  const checked = (e: unknown) => {
    const c = checkExpression(e, undefined, params);
    assert.ok(c.ok);
    return c.expression;
  };
  const OCTETS = ["field", ["param", "b"], "octets"];
  test("octets: n + 3 nodes at 65,533; at 65,534 ExecutionLimit after the operand with nothing constructed; media still runs", () => {
    const m = new ExpressionWork();
    const r = runExpression(checked(OCTETS), undefined, [["b", bytesValue(65_533)]], m);
    assert.ok(r.ok);
    assert.deepEqual([m.executed, m.constructedNodes], [2, 65_536]);
    const big = bytesValue(65_534);
    const s = new ExpressionWork();
    assert.throws(() => runExpression(checked(OCTETS), undefined, [["b", big]], s), SIZE);
    assert.deepEqual([s.executed, s.constructedNodes], [2, 0], "the operand ran; no List and no partial charge");
    const media = runExpression(checked(["field", ["param", "b"], "media"]), undefined, [["b", big]]);
    assert.ok(media.ok);
  });
  test("{l: octets} takes n + 5: at 65,532 only the List completes; at 65,531 both fit", () => {
    const REC = ["record", [["l", OCTETS]]];
    const m = new ExpressionWork();
    assert.throws(() => runExpression(checked(REC), undefined, [["b", bytesValue(65_532)]], m), SIZE);
    assert.deepEqual([m.executed, m.constructedNodes], [3, 65_535]);
    const n = new ExpressionWork();
    assert.ok(runExpression(checked(REC), undefined, [["b", bytesValue(65_531)]], n).ok);
    assert.deepEqual([n.executed, n.constructedNodes], [3, 65_534 + 65_536]);
  });
  test("an intermediate List: inside a comparison 65,534 octets stop after the operand too, nothing constructed", () => {
    const m = new ExpressionWork();
    const empty = ["literal", valueOf(ar(ar("0c", "01"), ar()))];
    assert.throws(() => runExpression(checked(["lt", empty, OCTETS]), undefined, [["b", bytesValue(65_534)]], m), SIZE);
    // lt, the literal, then field and param: the selection stops before its List exists.
    assert.deepEqual([m.executed, m.constructedNodes], [4, 0]);
    const n = new ExpressionWork();
    const r = runExpression(checked(["lt", empty, OCTETS]), undefined, [["b", bytesValue(65_533)]], n);
    assert.ok(r.ok);
    assert.deepEqual([n.executed, n.constructedNodes], [4, 65_536]);
  });
  test("a selection of the oversized value on a skipped arm costs nothing", () => {
    const m = new ExpressionWork();
    const r = runExpression(checked(["if", ["literal", FALSE], OCTETS, ["list", num, []]]), undefined, [["b", bytesValue(65_534)]], m);
    assert.ok(r.ok);
    // if, its literal condition and the empty List constructor of the other arm (2 type nodes + 1).
    assert.deepEqual([m.executed, m.constructedNodes], [3, 3]);
  });
});
const FALSE = (() => {
  const r = makeValue({ kind: "bool" }, { kind: "bool", value: false });
  assert.ok(r.ok);
  return r.value;
})();

// ---------------------------------------------------------------------------------------------
// Chunks: the shared allowance across rows, calls, an argument and a calculation

const ROWS_T = ar("0d", ar("0e", ar(ar(tx("i"), "01"))));
const LIST_T = ar("0c", "01");
const OUT_T = ar("0d", ar("0e", ar(ar(tx("l"), LIST_T))));
const CHILD_W = clean(program({
  params: [decl.param("r", "relation", ROWS_T), decl.param("b", "value", "03")],
  instructions: [decl.ins("w", ar(tx("where"), opd("r"), lt(EMPTY_LIST, X.field(X.param("b"), "octets"))))],
  outputs: [decl.out("kept", ROWS_T, opd("w", "rows"))],
}));
const CHILD_V = clean(program({
  params: [decl.param("o", "value", LIST_T)],
  instructions: [decl.ins("v", ar(tx("values"), ar("0e", ar(ar(tx("l"), LIST_T))), ar(X.record(["l", X.param("o")]))))],
  outputs: [decl.out("out", OUT_T, opd("v", "rows"))],
}));
const CHUNKS = clean(program({
  params: [decl.param("big", "value", "03"), decl.param("rows", "relation", ROWS_T), decl.param("tail", "value", "03")],
  imports: [
    imp("w", sha(CHILD_W), iface([decl.param("r", "relation", ROWS_T), decl.param("b", "value", "03")], [], [port("kept", ROWS_T)])),
    imp("v", sha(CHILD_V), iface([decl.param("o", "value", LIST_T)], [], [port("out", OUT_T)])),
  ],
  instructions: [
    decl.ins("c1", call("w", [arg("r", "relation", opd("rows")), arg("b", "value", X.param("big"))], [], ["kept"])),
    decl.ins("c2", call("w", [arg("r", "relation", opd("rows")), arg("b", "value", X.param("big"))], [], ["kept"])),
    decl.ins("c3", call("v", [arg("o", "value", X.field(X.param("tail"), "octets"))], [], ["out"])),
  ],
  outputs: [decl.out("first", ROWS_T, opd("c1", "kept")), decl.out("second", ROWS_T, opd("c2", "kept")), decl.out("tail", OUT_T, opd("c3", "out"))],
}));
const CHUNKS_GRAPH = graphOf(CHUNKS, [CHILD_W, CHILD_V]);
const rowsHex = (n: number) => ar(ROWS_T, ar(...Array.from({ length: n }, (_, i) => ar(ar(int(i), "01")))));
const chunksInputs = (big = 32_768, tail = 0): RetainInputs => ({
  selection: () => selectionOf(CHUNKS, [CHILD_W, CHILD_V]), answers: ["first", "second", "tail"], candidates: [], table: () => [], assignments: [],
  args: () => [["big", valueOf(bytesHex(big))], ["rows", valueOf(rowsHex(16))], ["tail", valueOf(bytesHex(tail))]],
});
/** Predicates 32 × (32,768 + 3); the argument List 0 + 3; the values row {l}: 3 type nodes, itself and the List's 1. */
const CHUNKS_NODES = 32 * 32_771 + 3 + 5;

describe("Chunks: two children over 16 rows share one 32,768-octet parameter; a third takes the tail's octets", () => {
  let fitting: ReturnType<typeof retain> | undefined;
  const fit = () => (fitting ??= retain(chunksInputs()));
  test("an empty tail fits with no room left: exactly 1,048,576 octets converted, 1,048,672 nodes in the predicates; every row kept", () => {
    const p = fit();
    assert.ok(p.r.outcome.ok, refusal(p.r.outcome));
    const run = p.r.outcome.run;
    assert.deepEqual([1, 2].map((inst) => {
      const x = runInstanceInstruction(run, inst, 0);
      assert.ok(x.executed && x.operation !== null);
      return [x.operation.resultSize, x.occurrences];
    }), [[16, 16 * 4], [16, 16 * 4]]);
    const m = new ProgramWork();
    const r = runContextWith(CHUNKS_GRAPH, chunksInputs().args(), ["first", "second", "tail"], null, [], [], [], () => true, m, lowered(PROGRAM_LIMITS));
    fits(r);
    assert.equal(m.expressions.constructedNodes, CHUNKS_NODES);
  });
  test("a one-octet tail stops in the argument, before the child body; a fresh run afterwards fits again", () => {
    const m = new ProgramWork();
    assert.throws(() => runContextWith(CHUNKS_GRAPH, chunksInputs(32_768, 1).args(), ["first", "second", "tail"], null, [], [], [], () => true, m, lowered(PROGRAM_LIMITS)), CONVERSION);
    // Both predicates completed; the argument's List was not built and the child never ran.
    assert.equal(m.expressions.constructedNodes, 32 * 32_771);
    assert.throws(() => retain(chunksInputs(32_768, 1)), CONVERSION);
    const again = retain(chunksInputs());
    assert.ok(again.r.outcome.ok);
  });
  test("the transported Basis calculates and verifies offline; a tail of one in a copy stops in the argument on calculation", () => {
    const p = fit();
    const x = itemsOf(p as never);
    const meter = new CalculationWork();
    assert.ok(calculateLowered(inputsOf(x.basis, CHUNKS_GRAPH), {}, meter).ok);
    assert.equal(meter.expression.constructedNodes, CHUNKS_NODES);
    assert.equal(verifyOffline(claimOfItems(x), chunksInputs()).r.ok, true);
    const tail1 = withArgument(x.basis, bytesHex(0), bytesHex(1));
    const stop = new CalculationWork();
    assert.throws(() => calculateLowered(inputsOf(tail1, CHUNKS_GRAPH), {}, stop), CONVERSION);
    assert.equal(stop.expression.constructedNodes, 32 * 32_771, "the argument built no List");
  });
  test("the shared input lengthened to 32,769 in a copy: calculation stops in the second child on row 15, after 1,015,839 octets", () => {
    const x = itemsOf(fit() as never);
    const longer = withArgument(x.basis, bytesHex(32_768), bytesHex(32_769));
    assert.notEqual(longer, x.basis);
    const stop = new CalculationWork();
    assert.throws(() => calculateLowered(inputsOf(longer, CHUNKS_GRAPH), {}, stop), CONVERSION);
    // 16 rows of the first child and 15 of the second: 31 Lists of 32,769 + 3 nodes, and no result.
    assert.equal(stop.expression.constructedNodes, 31 * 32_772);
    assert.equal(31 * 32_769, 1_015_839);
    assert.ok(1_048_576 - 1_015_839 < 32_769);
    // A stopped execution cannot supply this Basis: the run itself stops too.
    assert.throws(() => retain(chunksInputs(32_769)), CONVERSION);
  });
  test("one predicate inspected 33 times on the same meter: each preparation has a fresh allowance", () => {
    const p = fit();
    assert.ok(p.r.outcome.ok);
    const w = runInstanceInstruction(p.r.outcome.run, 2, 0);
    assert.ok(w.executed && w.operation !== null);
    const meter = new ExpressionWork();
    for (let k = 0; k < 33; k += 1) assert.equal(inspectPredicate(w.operation, k % 16, meter).count, 0, "a literal and a selection: no site");
    // Each preparation: lt, the literal, field and param, and the selected List of 32,768 + 3 nodes.
    assert.deepEqual([meter.executed, meter.constructedNodes], [33 * 4, 33 * 32_771]);
  });
});

describe("one supplied operation: 32 full rows then a one-octet tail, choosing by row from two parameters", () => {
  const rowTy = record(["i", num]);
  const params: ParameterDeclaration[] = [["A", "relation", { kind: "set", of: rowTy }], ["full", "value", bytes], ["tail", "value", bytes]];
  const choose = ["if", ["lt", ["field", ["row"], "i"], ["literal", valueOf(ar("01", ar("18" + (32).toString(16), "01")))]], ["param", "full"], ["param", "tail"]];
  const where = ["where", ["A"], ["lt", ["literal", valueOf(ar(ar("0c", "01"), ar()))], ["field", choose, "octets"]]];
  const rows = (n: number) => valueOf(rowsHex(n));
  test("both limits stop before the first contents read, independently of the construction counter", (t) => {
    // Wrap only the checked Bytes made here, after input copying. Permit length for sizing.
    // This sees early element access, iteration or a view of the buffer, not array allocation.
    const freeze = Object.freeze;
    const guard = t.mock.method(Object, "freeze", (v: unknown) => {
      if (typeof v !== "object" || v === null || !("media" in v) || !("contents" in v) ||
          !(v.contents instanceof Uint8Array)) return freeze(v);
      const contents = new Proxy(v.contents, {
        get(target, key) {
          if (key === "length") return target.length;
          throw new Error(`accessed contents[${String(key)}]`);
        },
      });
      return freeze({ ...v, contents });
    });
    let big: Value, tail: Value;
    try {
      big = bytesValue(65_534);
      tail = bytesValue(1);
    } finally {
      guard.mock.restore();
    }
    const c = checkOperation(where, params);
    assert.ok(c.ok);
    const run = (size: number, full: Value, last: Value) =>
      runOperation(c.operation, [["A", rows(size)], ["full", full], ["tail", last]]);
    const chunk = bytesValue(32_768);
    assert.throws(() => run(1, big, tail), SIZE);
    assert.throws(() => run(33, chunk, tail), CONVERSION);
    // Same tail, room to read it. A disconnected guard must fail this control.
    assert.throws(() => run(33, bytesValue(1), tail), /accessed contents/);
  });
  test("32 rows fit exactly; a 33rd row with a one-octet tail stops; an empty tail fits", () => {
    const c = checkOperation(where, params);
    assert.ok(c.ok);
    const m = new ExpressionWork();
    const r = runOperation(c.operation, [["A", rows(32)], ["full", bytesValue(32_768)], ["tail", bytesValue(1)]], m);
    assert.ok(r.ok);
    assert.equal(r.run.resultSize, 32);
    assert.throws(() => runOperation(c.operation, [["A", rows(33)], ["full", bytesValue(32_768)], ["tail", bytesValue(1)]]), CONVERSION);
    const empty = runOperation(c.operation, [["A", rows(33)], ["full", bytesValue(32_768)], ["tail", bytesValue(0)]]);
    assert.ok(empty.ok);
    assert.equal(empty.run.resultSize, 32, "the empty tail is not greater than the empty List");
  });
});

// ---------------------------------------------------------------------------------------------
// A correction: Accord §22 with role uses, a demanded where and an appended test at a → f

const SIZED_T = ar("0d", ar("0e", ar(ar(tx("i"), "01"))));
const litRef = (r: string) => X.literal("06", bs(r));
const AF = X.bin("and", X.bin("eq", X.field(X.row, "source"), litRef(a)), X.bin("eq", X.field(X.row, "target"), litRef(f)));
const AF_TEST = X.if(AF, lt(EMPTY_LIST, X.field(X.param("third"), "octets")), X.literal("00", "f4"));
const SIZED = decl.ins("sized", ar(tx("where"), opd("rows"),
  lt(EMPTY_LIST, X.field(X.if(lt(X.field(X.row, "i"), X.literal("01", ar("18" + (31).toString(16), "01"))), X.param("big"), X.param("last")), "octets"))));
const BIG_ACCORD = clean(program({
  params: [...ACCORD_PARAMS(), decl.param("big", "value", "03"), decl.param("last", "value", "03"), decl.param("rows", "relation", SIZED_T), decl.param("third", "value", "03")],
  slots: [decl.slot("u")],
  instructions: [SIZED, decl.ins("fix", correctOf(ruleOf([[ACCORD_FORM(), "suppress"], [AF_TEST, "dispute"]], "dispute")))],
  outputs: [...ACCORD_OUTPUTS, decl.out("sized", SIZED_T, opd("sized", "rows"))],
}));
const BIG_GRAPH = graphOf(BIG_ACCORD, []);
const transportOf = (evaluation: string) => {
  const stores = storesOf();
  return transport([stores.L, stores.R], ["L", "R"], evaluation);
};
const bigArgs = (third: number, last = 32_767) => {
  const base = argHexes({ role: "uses" });
  return [
    ...PARAM_NAMES.map((name, i) => [name, valueOf(base[i]!)] as const),
    ["big", valueOf(bytesHex(32_768))] as const, ["last", valueOf(bytesHex(last))] as const, ["rows", valueOf(rowsHex(32))] as const,
    ["third", valueOf(bytesHex(third))] as const,
  ];
};
const bigInputs = (third: number, last = 32_767): RetainInputs => {
  const stores = storesOf();
  return {
    selection: () => selectionOf(BIG_ACCORD, []), args: () => bigArgs(third, last), answers: ["keep", "sized"], candidates: ["causes", "decisions"],
    table: (log) => accordTable(stores, log as Call[]), assignments: [["u", slotOf()]],
  };
};
function runBig(third: number, last = 32_767, meter = new ProgramWork()) {
  return runContextWith(BIG_GRAPH, bigArgs(third, last), ["keep", "sized", "causes", "decisions"], null, accordTable(storesOf(), []), [["u", slotOf()]], [], () => true, meter,
    lowered(PROGRAM_LIMITS));
}

describe("a correction: 1,048,575 octets in a demanded where, then one octet fits and two stop at the appended test at a → f", () => {
  test("one octet fits on execution: the same keep, causes and decisions as without the test; the where keeps all 32 rows", () => {
    const m = new ProgramWork();
    const r = runBig(1, 32_767, m);
    fits(r);
    assert.ok(r.ok);
    const sized = runInstruction(r.run as ProgramRun, 0);
    assert.ok(sized.executed && sized.operation !== null);
    assert.equal(sized.operation.resultSize, 32);
  });
  test("two octets stop at that test, whatever the excess; the stop built no List; with one more octet of room two fit", () => {
    const at = (third: number) => {
      const m = new ProgramWork();
      assert.throws(() => runBig(third, 32_767, m), CONVERSION, `${third}`);
      return [m.expressions.constructedNodes, m.rules.tests];
    };
    const two = at(2);
    assert.deepEqual(at(3), two, "the stop does not depend on the excess");
    assert.deepEqual(at(60_000), two);
    const room = new ProgramWork();
    fits(runBig(2, 32_766, room));
    // Which test stopped. The only octets selections are the where's 32 (1,048,575 octets, which fit
    // alone, as the run with room shows) and test 1 at a → f, the one pair whose condition reads third.
    // a → f is judged exactly once, so the stop is that test. The work at the stop includes the whole
    // where (31 × 32,771 + 32,770 nodes). The calculation below shows that the stop excludes the List.
    const fitMeter = new ProgramWork();
    const r = runBig(1, 32_767, fitMeter);
    fits(r);
    assert.ok(r.ok);
    const step = runCorrection(r.run as ProgramRun, 0, 1);
    assert.ok(step.executed);
    const judgmentAt = (d: number) => {
      try {
        return correctionJudgment(step.correction, d);
      } catch (error) {
        if (error instanceof RangeError) return undefined;
        throw error;
      }
    };
    const pairs: string[] = [];
    for (let d = 0, j = judgmentAt(0); j !== undefined; d += 1, j = judgmentAt(d)) pairs.push(j === null ? "-" : pairLetters(judgmentPair(j)).join(""));
    assert.equal(pairs.filter((x) => x === "af").length, 1, `a → f is judged once: ${pairs.join(" ")}`);
    const where = 31 * 32_771 + 32_770;
    assert.ok(two[0]! >= where, "the where completed before the stop");
  });
  test("the fitting Basis calculates and verifies; with just third enlarged to two octets the calculation stops", () => {
    const p = retain(bigInputs(1));
    assert.ok(p.r.outcome.ok, refusal(p.r.outcome));
    const x = itemsOf(p as never);
    assert.ok(calculateLowered(inputsOf(x.basis, BIG_GRAPH), {}).ok);
    assert.equal(verifyClaim(claimOfItems(x), bigInputs(1), (() => {
      const t = transportOf(x.evaluation);
      return { rosters: t.rosters, bodies: t.bodies, held: t.held };
    })()).r.ok, true);
    // The rule predicate on execution, on calculation and in inspection: test 1 at a → f builds the
    // one-octet List (4 nodes) in 14 occurrences: if, and, eq, field, row, literal, eq, field, row,
    // literal, lt, literal, field, param. No constructor site.
    const step = runCorrection(p.r.outcome.run, 0, 1);
    assert.ok(step.executed);
    const calc = calculated(x.basis, BIG_GRAPH);
    const found: number[] = [];
    for (let row = 0; ; row += 1) {
      let j;
      try {
        j = correctionJudgment(step.correction, row);
      } catch (error) {
        if (error instanceof RangeError) break;
        throw error;
      }
      if (j === null || pairLetters(judgmentPair(j)).join("") !== "af") continue;
      found.push(row);
      const m = new ExpressionWork();
      assert.equal(judgmentTestItems(j, 1, m).count, 0);
      assert.deepEqual([m.executed, m.constructedNodes], [14, 4]);
      const d = calculationDecision(calc, 0, row);
      assert.equal(pairLetters(calculationPair(calc, 0, d).pair).join(""), "af");
      const n = new ExpressionWork();
      assert.equal(calculationTestItems(calc, 0, d, 1, n).count, 0);
      assert.deepEqual([n.executed, n.constructedNodes], [14, 4]);
    }
    assert.equal(found.length, 1);
    const enlarged = withArgument(x.basis, bytesHex(1), bytesHex(2));
    const stop = new CalculationWork();
    assert.throws(() => calculateLowered(inputsOf(enlarged, BIG_GRAPH), {}, stop), CONVERSION);
    // The calculation meter holds the rule's work too. The stop's work is the same for any excess, so
    // nothing of size n was built, and it is at least the one-octet List's four nodes short of the fit.
    const fitCalc = new CalculationWork();
    assert.ok(calculateLowered(inputsOf(x.basis, BIG_GRAPH), {}, fitCalc).ok);
    for (const n of [3, 60_000]) {
      const other = new CalculationWork();
      assert.throws(() => calculateLowered(inputsOf(withArgument(x.basis, bytesHex(1), bytesHex(n)), BIG_GRAPH), {}, other), CONVERSION);
      assert.deepEqual([other.expression.constructedNodes, other.expression.executed], [stop.expression.constructedNodes, stop.expression.executed], `${n}`);
    }
    assert.ok(stop.expression.constructedNodes >= 31 * 32_771 + 32_770);
    assert.ok(stop.expression.constructedNodes <= fitCalc.expression.constructedNodes - 4);
  });
});

// ---------------------------------------------------------------------------------------------
// The second pair of one supplied rule budget

describe("a supplied rule budget: a → f then b → f with 16 tests; the second pair's last selection crosses", () => {
  const B = "575f58bf90fd1adfcb91679bc0df85605399e4b4b486c164c4222e034a767843";
  const pointerTy: Ty = record(["context", { kind: "option", of: { kind: "text" } }], ["position", num], ["ref", { kind: "ref" }], ["role", { kind: "text" }], ["target", { kind: "target" }]);
  const mk = (type: Ty, input: unknown) => {
    const r = makeValue(type, input);
    assert.ok(r.ok);
    return r.value;
  };
  const ptr = (s: string, position: number, role: string, t: string, context: string | null = null) => mk(pointerTy, [
    ["context", context === null ? { kind: "none" } : { kind: "some", value: { kind: "text", value: context } }],
    ["position", { kind: "number", numerator: BigInt(position), denominator: 1n }], ["ref", { kind: "ref", address: unhex(s) }],
    ["role", { kind: "text", value: role }], ["target", { kind: "ref", address: unhex(t) }],
  ]);
  const pairTy = record(["source", { kind: "ref" }], ["target", { kind: "ref" }]);
  const pairOf = (s: string) => mk(pairTy, [["source", { kind: "ref", address: unhex(s) }], ["target", { kind: "ref", address: unhex(f) }]]);
  const GROUP_A = [ptr(a, 0, "uses", f), ptr(a, 1, "uses", f), ptr(a, 2, "quotes", f, "c")];
  const GROUP_B = [ptr(B, 0, "quotes", f)];
  const isB = ["eq", ["field", ["row"], "source"], ["literal", mk({ kind: "ref" }, { kind: "ref", address: unhex(B) })]];
  const sel = (p: string) => ["lt", ["literal", valueOf(ar(ar("0c", "01"), ar()))], ["field", ["param", p], "octets"]];
  const tests = [
    ...Array.from({ length: 15 }, () => [sel("full"), "ignore"]),
    [["if", isB, sel("last"), sel("full")], "ignore"],
  ];
  const decls: ParameterDeclaration[] = [["full", "value", bytes], ["last", "value", bytes]];
  const bound = (last: number) => {
    const c = checkRule([tests, "dispute"], decls);
    assert.ok(c.ok);
    const b = bindRule(c.plan, [["full", bytesValue(32_768)], ["last", bytesValue(last)]]);
    assert.ok(b.ok);
    return b.rule;
  };
  test("each rule test inspection gets fresh conversion room on a reused meter", () => {
    const judged = startEndpointRule(bound(32_768)).judge(pairOf(B), GROUP_B, new RuleWork());
    const m = new ExpressionWork();
    // Test 15 takes the last parameter on b. After 32 selections a shared allowance would be empty.
    for (let i = 0; i < 33; i++) assert.equal(judgmentTestItems(judged, 15, m, RULE_LIMITS).count, 0);
    // if, eq, field, row, literal, lt, literal, field, param. Each List costs 32,768 + 3 nodes.
    assert.deepEqual([m.executed, m.constructedNodes], [33 * 9, 33 * 32_771]);
  });
  test("32,768 fits on the second pair with exactly 1,048,576 converted; 32,769 stops even with a new meter; the second pair alone fits", () => {
    for (const [last, stops] of [[32_768, false], [32_769, true]] as const) {
      const session = startEndpointRule(bound(last));
      const first = new RuleWork();
      const j = session.judge(pairOf(a), GROUP_A, first);
      // Every test holds ([] < a nonempty List): test 0 wins with ignore, and all 16 still run.
      assert.deepEqual([inspectJudgment(j).disposition, first.expressions.constructedNodes], ["ignore", 16 * 32_771]);
      const second = new RuleWork();
      if (stops) {
        assert.throws(() => session.judge(pairOf(B), GROUP_B, second), CONVERSION);
        assert.equal(second.expressions.constructedNodes, 15 * 32_771, "15 tests, then no selected List");
      } else {
        assert.equal(inspectJudgment(session.judge(pairOf(B), GROUP_B, second)).disposition, "ignore");
        assert.equal(second.expressions.constructedNodes, 16 * 32_771, "exactly 1,048,576 octets converted across both pairs");
      }
      const alone = startEndpointRule(bound(last));
      const judged = alone.judge(pairOf(B), GROUP_B, new RuleWork());
      assert.equal(inspectJudgment(judged).disposition, "ignore", "a fresh budget");
      // The same session judging b again shares that budget: 2 × (15 × 32,768 + last) crosses for 32,769.
      if (stops) assert.throws(() => alone.judge(pairOf(B), GROUP_B, new RuleWork()), CONVERSION);
      // Inspection of the last test is a fresh preparation: it fits even after the stop.
      const im = new ExpressionWork();
      const ins = judgmentTestItems(judged, 15, im, RULE_LIMITS);
      assert.equal(ins.count, 0);
      assert.equal(im.constructedNodes, last + 3);
    }
  });
});
