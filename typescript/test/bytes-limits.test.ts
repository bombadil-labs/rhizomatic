import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { calculationDecision, calculationInstruction, calculationPair, calculationTestItems } from "../src/replay.ts";
import { correctionJudgment } from "../src/internal/correct-api.ts";
import { freshBudget } from "../src/internal/budget.ts";
import { startSourceRule } from "../src/internal/value/rule-session.ts";
import type { Limits } from "../src/limits.ts";
import { runCorrection, runInstanceInstruction, runInstruction, runProgramContext, runShared } from "../src/internal/program.ts";
import { type ProgramRun } from "../src/program.ts";
import { ExecutionLimit } from "../src/limits.ts";
import { inspectItems, inspectPredicate, makeValue, type OperationRun, type Value } from "../src/value.ts";
import { bindRule, checkRule } from "../src/internal/value/rule.ts";
import { checkExpression } from "../src/internal/value/expression.ts";
import { checkOperation } from "../src/internal/value/operation.ts";
import { inspectJudgment, judgmentPair } from "../src/internal/value/judgment.ts";
import { judgmentTestItems } from "../src/internal/value/rule-item.ts";
import { runExpression } from "../src/internal/value/evaluate.ts";
import { runOperation } from "../src/internal/value/operation-run.ts";
import { type ParameterDeclaration } from "../src/internal/value/plan.ts";
import {
  a, accordTable, ACCORD_FORM, argHexes, correctOf, f, OUTPUTS as ACCORD_OUTPUTS, PARAM_NAMES, PARAMS as ACCORD_PARAMS, ruleOf, slotOf, storesOf,
} from "./accord-fixture.ts";
import { ALPHABET, alphabetRun, argsOf as alphabetArgs, claimOfItems, itemsOf } from "./alphabet-fixture.ts";
import { calculated, calculateLowered, inputsOf } from "./calculation-fixture.ts";
import { arg, call, iface, imp, port } from "./calls-fixture.ts";
import { ar, bs, clean, int, sha, tx, unhex } from "./hand.ts";
import { num, record, type Ty } from "./helpers/types.ts";
import { decl, opd, program, X, type Call } from "./policy-fixture.ts";
import { pairLetters } from "./reasons-sides.ts";
import { transport, verifyClaim } from "./reproduce-fixture.ts";
import { graphOf, refusal } from "./restrictions-helpers.ts";
import { arrayItems, retain, valueOf, type RetainInputs } from "./retain-fixture.ts";
import { selectionOf } from "./root-fixture.ts";
import { UNPACK, unpackInputs } from "./unpack-fixture.ts";

const fits = (r: { ok: boolean }) => assert.ok(r.ok, `fits: ${refusal(r as never)}`);
const EMPTY_LIST = X.literal(ar("0c", "01"), ar());
const lt = (l: string, r: string) => X.bin("lt", l, r);
const bytesHex = (n: number, media = "m") => ar("03", ar(tx(media), bs(Buffer.from(Array.from({ length: n }, (_, i) => i % 256)).toString("hex"))));
const bytes: Ty = { kind: "bytes" };
const bytesValue = (n: number): Value => {
  const r = makeValue(bytes, { kind: "bytes", media: "m", contents: new Uint8Array(n) });
  assert.ok(r.ok);
  return r.value;
};
const verifyOffline = (claim: Parameters<typeof verifyClaim>[0], o: RetainInputs) => verifyClaim(claim, o, {
  rosters: () => { throw new Error("a roster was asked for"); },
  bodies: () => { throw new Error("a body was asked for"); },
  held: () => { throw new Error("an answer was asked for"); },
});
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

const ALPHABET_GRAPH = graphOf(ALPHABET, []);
function runAlphabet(limits?: Limits) {
  return runProgramContext(ALPHABET_GRAPH, alphabetArgs({ mask: 31 }), ["alphabet", "sites"], null, [], [], [], () => true, limits);
}

describe("Alphabet at 31", () => {
  test("execution and calculation: default passes with exact sizes; lowered steps and runNodes stop", () => {
    const r = runAlphabet();
    fits(r);
    assert.ok(r.ok);
    const ins = [0, 1].map((k) => runInstruction(r.run as ProgramRun, k));
    assert.deepEqual(ins.map((x) => (x.executed ? x.operation!.resultNodes : -1)), [80, 17]);
    assert.deepEqual(ins.map((x) => (x.executed ? x.operation!.inputSize : -1)), [5, 12]);
    assert.throws(() => runAlphabet({ steps: 20 }), ExecutionLimit);
    assert.throws(() => runAlphabet({ runNodes: 79 }), ExecutionLimit);
    const inputs = inputsOf(itemsOf(alphabetRun()).basis, ALPHABET_GRAPH);
    assert.ok(calculateLowered(inputs, {}).ok);
    assert.throws(() => calculateLowered(inputs, { steps: 20 }), ExecutionLimit);
    assert.throws(() => calculateLowered(inputs, { runNodes: 79 }), ExecutionLimit);
  });
  test("preparing the five expand expressions once: no constructor site on both paths", () => {
    const r = runAlphabet();
    assert.ok(r.ok);
    const calc = calculated(itemsOf(alphabetRun()).basis, ALPHABET_GRAPH);
    const c = calculationInstruction(calc, 0, 0);
    assert.ok(c.executed && "run" in c);
    const a0 = runInstruction(r.run as ProgramRun, 0);
    assert.ok(a0.executed && a0.operation !== null && a0.operation !== undefined);
    for (const op of [a0.operation, c.run as OperationRun]) {
      for (let i = 0; i < 5; i += 1) {
        assert.equal(inspectItems(op, i).count, 0, "no constructor site");
      }
    }
  });
});

describe("Unpack at 05: instruction 47 sizes and inspection", () => {
  test("on execution and calculation", () => {
    const u = retain(unpackInputs());
    assert.ok(u.r.outcome.ok);
    const x = runInstruction(u.r.outcome.run, 47);
    assert.ok(x.executed && x.operation !== null);
    assert.deepEqual([x.operation.inputSize, x.operation.resultNodes], [2, 352]);
    const ub = itemsOf(u as never).basis;
    const calc = calculated(ub, graphOf(UNPACK, []));
    const k = calculationInstruction(calc, 0, 47);
    assert.ok(k.executed && "run" in k);
    for (const op of [x.operation, k.run as OperationRun]) {
      assert.equal(op.resultNodes, 352);
      for (let i = 0; i < 2; i += 1) {
        assert.equal(inspectItems(op, i).count, 0);
      }
    }
    assert.ok(runShared(u.r.outcome.run));
  });
});

describe("a standalone bytes.octets selection", () => {
  const params: ParameterDeclaration[] = [["b", "value", bytes]];
  const checked = (e: unknown) => {
    const c = checkExpression(e, undefined, params);
    assert.ok(c.ok);
    return c.expression;
  };
  const OCTETS = ["field", ["param", "b"], "octets"];
  test("valueNodes stops an oversized octets list; media still runs", () => {
    assert.ok(runExpression(checked(OCTETS), undefined, [["b", bytesValue(50)]], { valueNodes: 53 }).ok);
    const big = bytesValue(51);
    assert.throws(() => runExpression(checked(OCTETS), undefined, [["b", big]], { valueNodes: 53 }), ExecutionLimit);
    assert.ok(runExpression(checked(["field", ["param", "b"], "media"]), undefined, [["b", big]], { valueNodes: 53 }).ok);
  });
  test("a record around octets and an intermediate list inside a comparison stop under lowered valueNodes", () => {
    const REC = ["record", [["l", OCTETS]]];
    assert.ok(runExpression(checked(REC), undefined, [["b", bytesValue(48)]], { valueNodes: 53 }).ok);
    assert.throws(() => runExpression(checked(REC), undefined, [["b", bytesValue(49)]], { valueNodes: 53 }), ExecutionLimit);
    const empty = ["literal", valueOf(ar(ar("0c", "01"), ar()))];
    assert.ok(runExpression(checked(["lt", empty, OCTETS]), undefined, [["b", bytesValue(50)]], { valueNodes: 53 }).ok);
    assert.throws(() => runExpression(checked(["lt", empty, OCTETS]), undefined, [["b", bytesValue(51)]], { valueNodes: 53 }), ExecutionLimit);
  });
  test("a selection of an oversized value on a skipped arm runs cleanly", () => {
    const r = runExpression(checked(["if", ["literal", FALSE], OCTETS, ["list", num, []]]), undefined, [["b", bytesValue(500)]], { valueNodes: 53 });
    assert.ok(r.ok);
  });
});
const FALSE = (() => {
  const r = makeValue({ kind: "bool" }, { kind: "bool", value: false });
  assert.ok(r.ok);
  return r.value;
})();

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
const chunksInputs = (big = 256, tail = 0): RetainInputs => ({
  selection: () => selectionOf(CHUNKS, [CHILD_W, CHILD_V]), answers: ["first", "second", "tail"], candidates: [], table: () => [], assignments: [],
  args: () => [["big", valueOf(bytesHex(big))], ["rows", valueOf(rowsHex(16))], ["tail", valueOf(bytesHex(tail))]],
});

describe("Chunks: two children over 16 rows share one Bytes parameter; a third takes the tail's octets", () => {
  test("default passes on execution, calculation and offline verification; lowered steps stop across children", () => {
    const p = retain(chunksInputs());
    assert.ok(p.r.outcome.ok, refusal(p.r.outcome));
    const run = p.r.outcome.run;
    assert.deepEqual([1, 2].map((inst) => {
      const x = runInstanceInstruction(run, inst, 0);
      assert.ok(x.executed && x.operation !== null);
      return x.operation.resultSize;
    }), [16, 16]);
    fits(runProgramContext(CHUNKS_GRAPH, chunksInputs().args(), ["first", "second", "tail"], null, [], [], [], () => true));
    assert.throws(() => runProgramContext(CHUNKS_GRAPH, chunksInputs().args(), ["first", "second", "tail"], null, [], [], [], () => true, { steps: 5_000 }), ExecutionLimit);
    const x = itemsOf(p as never);
    assert.ok(calculateLowered(inputsOf(x.basis, CHUNKS_GRAPH), {}).ok);
    assert.equal(verifyOffline(claimOfItems(x), chunksInputs()).r.ok, true);
    assert.throws(() => calculateLowered(inputsOf(x.basis, CHUNKS_GRAPH), { steps: 5_000 }), ExecutionLimit);
    const w = runInstanceInstruction(run, 2, 0);
    assert.ok(w.executed && w.operation !== null);
    for (let k = 0; k < 16; k += 1) assert.equal(inspectPredicate(w.operation, k).count, 0);
  });
});

describe("one supplied operation: valueNodes and steps stop before the first contents read", () => {
  const rowTy = record(["i", num]);
  const params: ParameterDeclaration[] = [["A", "relation", { kind: "set", of: rowTy }], ["full", "value", bytes], ["tail", "value", bytes]];
  const choose = ["if", ["lt", ["field", ["row"], "i"], ["literal", valueOf(ar("01", ar("18" + (32).toString(16), "01")))]], ["param", "full"], ["param", "tail"]];
  const where = ["where", ["A"], ["lt", ["literal", valueOf(ar(ar("0c", "01"), ar()))], ["field", choose, "octets"]]];
  const rows = (n: number) => valueOf(rowsHex(n));
  test("both valueNodes and steps stop before accessing contents[0]", (t) => {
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
      big = bytesValue(500);
      tail = bytesValue(1);
    } finally {
      guard.mock.restore();
    }
    const c = checkOperation(where, params);
    assert.ok(c.ok);
    const run = (size: number, full: Value, last: Value, limits?: Limits) =>
      runOperation(c.operation, [["A", rows(size)], ["full", full], ["tail", last]], limits);
    const chunk = bytesValue(100);
    assert.throws(() => run(1, big, tail, { valueNodes: 200 }), ExecutionLimit);
    assert.throws(() => run(33, chunk, tail, { steps: 1_000 }), ExecutionLimit);
    assert.throws(() => run(33, bytesValue(1), tail), /accessed contents/);
  });
  test("32 rows keep all 32; an empty tail is not greater than the empty List", () => {
    const c = checkOperation(where, params);
    assert.ok(c.ok);
    const r = runOperation(c.operation, [["A", rows(32)], ["full", bytesValue(100)], ["tail", bytesValue(1)]]);
    assert.ok(r.ok);
    assert.equal(r.run.resultSize, 32);
    const empty = runOperation(c.operation, [["A", rows(33)], ["full", bytesValue(100)], ["tail", bytesValue(0)]]);
    assert.ok(empty.ok);
    assert.equal(empty.run.resultSize, 32, "the empty tail is not greater than the empty List");
  });
});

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
const bigArgs = (third: number, last = 100) => {
  const base = argHexes({ role: "uses" });
  return [
    ...PARAM_NAMES.map((name, i) => [name, valueOf(base[i]!)] as const),
    ["big", valueOf(bytesHex(100))] as const, ["last", valueOf(bytesHex(last))] as const, ["rows", valueOf(rowsHex(32))] as const,
    ["third", valueOf(bytesHex(third))] as const,
  ];
};
const bigInputs = (third: number, last = 100): RetainInputs => {
  const stores = storesOf();
  return {
    selection: () => selectionOf(BIG_ACCORD, []), args: () => bigArgs(third, last), answers: ["keep", "sized"], candidates: ["causes", "decisions"],
    table: (log) => accordTable(stores, log as Call[]), assignments: [["u", slotOf()]],
  };
};
function runBig(third: number, last = 100, limits?: Limits) {
  return runProgramContext(BIG_GRAPH, bigArgs(third, last), ["keep", "sized", "causes", "decisions"], null, accordTable(storesOf(), []), [["u", slotOf()]], [], () => true,
    limits);
}

describe("a correction sharing steps with a where over Bytes.octets", () => {
  test("default passes on execution, calculation and verification; lowered steps stop", () => {
    const r = runBig(10, 100);
    fits(r);
    assert.ok(r.ok);
    const sized = runInstruction(r.run as ProgramRun, 0);
    assert.ok(sized.executed && sized.operation !== null);
    assert.equal(sized.operation.resultSize, 32);
    assert.throws(() => runBig(10, 100, { steps: 2_000 }), ExecutionLimit);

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

    const p = retain(bigInputs(10));
    assert.ok(p.r.outcome.ok, refusal(p.r.outcome));
    const x = itemsOf(p as never);
    assert.ok(calculateLowered(inputsOf(x.basis, BIG_GRAPH), {}).ok);
    assert.equal(verifyClaim(claimOfItems(x), bigInputs(10), (() => {
      const t = transportOf(x.evaluation);
      return { rosters: t.rosters, bodies: t.bodies, held: t.held };
    })()).r.ok, true);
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
      assert.equal(judgmentTestItems(j, 1).count, 0);
      const d = calculationDecision(calc, 0, row);
      assert.equal(pairLetters(calculationPair(calc, 0, d).pair).join(""), "af");
      assert.equal(calculationTestItems(calc, 0, d, 1).count, 0);
    }
    assert.equal(found.length, 1);
    assert.throws(() => calculateLowered(inputsOf(withArgument(x.basis, bytesHex(10), bytesHex(2_000)), BIG_GRAPH), { steps: 4_000 }), ExecutionLimit);
  });
});

describe("a supplied rule budget over Bytes.octets", () => {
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
    const b = bindRule(c.plan, [["full", bytesValue(100)], ["last", bytesValue(last)]]);
    assert.ok(b.ok);
    return b.rule;
  };
  test("each rule test inspection gets a fresh budget; lowered steps stop the second pair", () => {
    const judged = startSourceRule(bound(100)).judge(pairOf(B), GROUP_B, null);
    for (let i = 0; i < 16; i++) assert.equal(judgmentTestItems(judged, 15).count, 0);

    const session = startSourceRule(bound(100), freshBudget({ steps: 2_000 }));
    const j = session.judge(pairOf(a), GROUP_A, null);
    assert.equal(inspectJudgment(j).disposition, "ignore");
    assert.throws(() => session.judge(pairOf(B), GROUP_B, null), ExecutionLimit);

    const fresh = startSourceRule(bound(100), freshBudget({ steps: 2_000 }));
    const alone = fresh.judge(pairOf(B), GROUP_B, null);
    assert.equal(inspectJudgment(alone).disposition, "ignore");
    assert.equal(judgmentTestItems(alone, 15).count, 0);
  });
});
