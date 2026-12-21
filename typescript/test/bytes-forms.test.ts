// Slice 3.58 (docs/alg2/3-58-bytes.md), evidence 3: every selector edit of vectors/alg2/replay.md §40,
// standalone, resolved, as a spare copy and on empty input, with one faulty import's prefixed site;
// the output mismatch and its valid control; the controls of the brief: all 256 values in one List,
// zeros and repeats, non-ASCII media, empty contents, literal Bytes, homonymous record fields, a
// Target case with a local and a wrong arm; a child argument through execution, calculation and
// inspection with a sparse caller; demand on a skipped arm and on no rows; one read per appearance;
// a nested real List constructor beside a selection with zero sites; a comparison with a literal
// List of all 256 Numbers; returned copies, repeated preparations, reused meters and fresh loads.
//
// Expected results are derived from the text: 01 §1 exposes media as Text and octets as a
// List(Number) of the integers 0 through 255 in order, repeats kept; 11 §2 admits exactly the
// selectors media and octets on Bytes.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { describe, test } from "node:test";
import type { Target } from "../src/assertion.ts";
import { calculationArgument, calculationArgumentItems, calculationInstruction } from "../src/calculation.ts";
import { checkProgram, resolveProgram, runArgumentItems, runInstruction } from "../src/program.ts";
import {
  checkExpression, checkOperation, encodeValuePair, ExpressionWork, expressionType, inspectItems, inspectValue, makeValue, runExpression, runOperation, ValueWork,
  type ParameterDeclaration, type Value, type ValueType,
} from "../src/value.ts";
import { calculated, stage } from "./calculation-fixture.ts";
import { arg, call, iface, imp, port, table } from "./calls-fixture.ts";
import { decl, opd, program, X } from "./policy-fixture.ts";
import { graphOf, refusal } from "./restrictions-helpers.ts";
import { arrayItems, retain } from "./retain-fixture.ts";
import { selectionOf } from "./root-fixture.ts";
import {
  ALPHA_T, ALPHABET, alphabet, alphabetInputs, alphabetRun, ar, bs, clean, CLIPS, expand, f1, hex, itemsOf, numP, OCTETS_E, OPENED, OUTPUTS, PARAMS,
  SITES_T, sha, tx, unhex, USED, valueOf,
} from "./alphabet-fixture.ts";

// ---------------------------------------------------------------------------------------------
// Shared helpers

type Ty = ValueType;
const bool: Ty = { kind: "bool" };
const num: Ty = { kind: "number" };
const text: Ty = { kind: "text" };
const bytes: Ty = { kind: "bytes" };
const target: Ty = { kind: "target" };
const list = (of: Ty): Ty => ({ kind: "list", of });
const record = (...fields: [string, Ty][]): Ty => ({ kind: "record", fields });
function make(type: Ty, input: unknown): Value {
  const r = makeValue(type, input, new ValueWork());
  assert.ok(r.ok, "a test input");
  return r.value;
}
const B = (media: string, contents: Uint8Array | number[]): Target => ({ kind: "bytes", media, contents: Uint8Array.from(contents) });
const lit = (v: Value) => ["literal", v];
const fld = (e: unknown, s: unknown) => ["field", e, s];
const pairHex = (v: Value) => hex(encodeValuePair(v).bytes);
const shown = (v: Value) => arrayItems(pairHex(v))[1]!;
/** The List(Number) payload of the given octets, by hand. */
const listP = (octets: readonly number[]) => ar(...octets.map(numP));
function evaluate(syntax: unknown, params: readonly ParameterDeclaration[] = [], bindings: readonly [string, Value][] = [], row?: [Ty, Value], meter = new ExpressionWork()) {
  const c = checkExpression(syntax, row?.[0], params);
  assert.ok(c.ok, "checks");
  const r = runExpression(c.expression, row?.[1], bindings, meter);
  assert.ok(r.ok, "runs");
  return { value: shown(r.value), pair: pairHex(r.value), meter, result: r.value };
}
const invalidX = (syntax: unknown, params: readonly ParameterDeclaration[] = [], row?: Ty, m?: string) =>
  assert.deepEqual(checkExpression(syntax, row, params), { ok: false, reason: "invalid-program" }, m);
const at = (k: number) => `invalid-program [["instructions",${k}]]`;
function both(h: string, items: readonly string[] = []): string {
  const s = refusal(checkProgram(unhex(h)));
  assert.equal(refusal(resolveProgram(unhex(sha(h)), table([h, ...items]).lookup)), s, "the resolved root agrees");
  return s;
}

// ---------------------------------------------------------------------------------------------
// §40 selector edits

const OPEN = (e: string) => alphabet({ opened: expand(opd("clips"), e) });
const DATA = f1("data");
const MEDIA_1 = (e: string) => alphabet({ used: X.record(["media", e], ["value", f1("value")]) });
const LEFT_DATA = X.field(f1("left"), "data");
/** §40's table: [edit, program, instruction]. */
const EDITS: readonly (readonly [string, string, number])[] = [
  ...["contents", "Octets", "media"].map((s) => [`octets replaced by ${s}`, OPEN(X.field(DATA, s)), 0] as const),
  ["octets replaced by integer 0", OPEN(X.field(DATA, 0)), 0],
  ["the selector omitted", OPEN(ar(tx("field"), DATA)), 0],
  ["a fourth item", OPEN(ar(tx("field"), DATA, tx("octets"), tx("octets"))), 0],
  ["octets of row.id", OPEN(X.field(f1("id"), "octets")), 0],
  ["octets of Some(row.data)", OPEN(X.field(X.some(DATA), "octets")), 0],
  ["octets on the Bytes injection into Target", OPEN(X.field(ar(tx("inject"), "03", DATA), "octets")), 0],
  ...["type", "Media"].map((s) => [`media replaced by ${s}`, MEDIA_1(X.field(LEFT_DATA, s)), 1] as const),
  ["media replaced by integer 0", MEDIA_1(X.field(LEFT_DATA, 0)), 1],
  ["media of row.value", MEDIA_1(X.field(f1("value"), "media")), 1],
];
/** The same edit as a spare instruction after the two originals: the edited operation, renamed. */
const spareOf = (h: string, k: number) => {
  const edited = arrayItems(arrayItems(arrayItems(h)[6]!)[k]!)[1]!;
  return alphabet({ after: [decl.ins("spare", edited)] });
};

describe("§40: selector edits, standalone, resolved, spare and on empty input", () => {
  test("each edit gives invalid-program at its instruction, and at 2 as a spare copy; a run with no clips refuses too", () => {
    for (const [what, h, k] of EDITS) {
      assert.notEqual(h, ALPHABET, what);
      assert.equal(both(h), at(k), what);
      assert.throws(() => retain(alphabetInputs({ program: h, clips: [] })), /invalid-program/, what);
      const spare = spareOf(h, k);
      assert.equal(both(spare), at(2), `${what}, spare`);
      assert.throws(() => retain(alphabetInputs({ program: spare, clips: [] })), /invalid-program/, `${what}, spare`);
    }
  });
  test("one faulty import: the child's site behind the import prefix", () => {
    const child = EDITS[0]![1];
    const parent = clean(program({
      params: PARAMS, imports: [imp("c", sha(child), iface(PARAMS, [], [port("alphabet", ALPHA_T), port("sites", SITES_T)]))],
      instructions: [OPENED(), USED()], outputs: OUTPUTS,
    }));
    const items = new Map([[sha(parent), [unhex(parent)]], [sha(child), [unhex(child)]]]);
    assert.equal(refusal(resolveProgram(unhex(sha(parent)), (pin) => items.get(hex(pin)) ?? [])), `invalid-program [["imports",0],["instructions",0]]`);
    assert.equal(refusal(checkProgram(unhex(parent))), "ok", "the declared interface alone checks");
  });
});

describe("§40: octets in place of media at 1, the output mismatch and the revised program", () => {
  const OCTET_MEDIA = X.record(["media", X.field(LEFT_DATA, "octets")], ["value", f1("value")]);
  const REVISED_T = ar("0d", ar("0e", ar(ar(tx("media"), ar("0c", "01")), ar(tx("value"), "01"))));
  const REVISED = alphabet({ used: OCTET_MEDIA, outputs: [decl.out("alphabet", REVISED_T, opd("used", "rows")), OUTPUTS[1]!] });
  test("the instruction checks; the old declaration fails at outputs[0]", () => {
    const kept = alphabet({ used: OCTET_MEDIA });
    assert.equal(both(kept), `invalid-program [["outputs",0]]`);
    assert.ok(checkOperation(["project", ["A"], ["record", [["media", fld(fld(fld(["row"], "left"), "data"), "octets")], ["value", fld(["row"], "value")]]]],
      [["A", "relation", { kind: "set", of: record(["left", record(["data", bytes], ["id", text])], ["position", num], ["value", num]) }]]).ok);
  });
  test("344 octets at the published pin; at 31 values 0 and 255 each appear with both sequences; a, b and d supply one sequence across two media", () => {
    assert.deepEqual([unhex(REVISED).length, sha(REVISED)], [344, "0505f3abee8d6ab10f94877ce5c93ad2c17e5a1f83d7fedfdb2c6128efb2fb64"]);
    assert.equal(both(REVISED), "ok");
    const p = alphabetRun({ program: REVISED });
    assert.ok(p.r.outcome.ok, refusal(p.r.outcome));
    const used = runInstruction(p.r.outcome.run, 1);
    assert.ok(used.executed && used.operation !== null);
    // By hand: [0,255,0] < [255,0,255] as Lists, then the value.
    const A = [0, 255, 0];
    const C = [255, 0, 255];
    assert.equal(shown(used.operation.result), ar(ar(listP(A), numP(0)), ar(listP(A), numP(255)), ar(listP(C), numP(0)), ar(listP(C), numP(255))));
    const links = used.operation.links();
    assert.ok(links.kind === "project");
    assert.deepEqual(links.contributors, [[0, 2, 3, 5, 9, 11], [1, 4, 10], [7], [6, 8]]);
    // The contributors of the first row come from clips a, b and d (positions 1, 2 and 4), media aa and z.
    const openedRun = runInstruction(p.r.outcome.run, 0);
    assert.ok(openedRun.executed && openedRun.operation !== null && openedRun.operation !== undefined);
    const opened = openedRun.operation.links();
    assert.ok(opened.kind === "expand");
    assert.deepEqual([...new Set(links.contributors[0]!.map((k) => opened.sources[k]![0]))], [2 - 1, 2, 4]);
    assert.deepEqual([CLIPS[1]!.media, CLIPS[2]!.media, CLIPS[4]!.media], ["aa", "aa", "z"]);
    const x = itemsOf(p);
    assert.equal(stage(x.basis, graphOf(REVISED, [])), "pass");
  });
});

// ---------------------------------------------------------------------------------------------
// The controls of the brief

describe("values: all 256 octets, zeros and repeats, media kept exactly, empty contents and literal Bytes", () => {
  const params: ParameterDeclaration[] = [["b", "value", bytes]];
  const run = (media: string, contents: number[], e: "octets" | "media") => evaluate(fld(["param", "b"], e), params, [["b", make(bytes, B(media, contents))]]);
  test("only octets infers two nodes, even in a skipped arm. Neither selector walks the operand type", () => {
    for (const [name, nodes] of [["media", 0], ["octets", 2]] as const) {
      const m = new ExpressionWork();
      assert.ok(checkExpression(fld(["param", "b"], name), undefined, params, m).ok);
      assert.deepEqual([m.checked, m.inferredNodes, m.values.typeChecks], [2, nodes, 0]);
    }
    const m = new ExpressionWork();
    const pick = fld(["param", "b"], "octets");
    const c = checkExpression(["if", lit(make(bool, { kind: "bool", value: false })), pick, pick], undefined, params, m);
    assert.ok(c.ok);
    assert.equal(m.inferredNodes, 4, "each written appearance contributes a List and Number");
  });
  test("00 through ff: one exact n/1 per octet in order, both widths one; the List type is List(Number)", () => {
    const all = Array.from({ length: 256 }, (_, i) => i);
    const c = checkExpression(fld(["param", "b"], "octets"), undefined, params);
    assert.ok(c.ok);
    assert.deepEqual(expressionType(c.expression), list(num), "checked as List(Number)");
    const r = run("application/octet-stream", all, "octets");
    assert.equal(r.value, listP(all));
    assert.equal(arrayItems(r.pair)[0], ar("0c", "01"));
    // Hand widths: every numerator 0–255 and the denominator 1 are one octet each.
    for (const [i, n] of arrayItems(r.value).entries()) assert.equal(n, ar(i < 24 ? i.toString(16).padStart(2, "0") : "18" + i.toString(16).padStart(2, "0"), "01"));
  });
  test("zeros and repeats are kept, and nothing is sorted or merged", () => {
    assert.equal(run("x", [0, 0, 255, 0, 7, 7], "octets").value, listP([0, 0, 255, 0, 7, 7]));
    assert.equal(run("x", [255, 0], "octets").value, listP([255, 0]));
  });
  test("non-ASCII media is the exact Text; empty contents give the empty List and keep the media", () => {
    for (const media of ["téxt/ü", "日本/語", "a\u0000b", "\u{1F600}"]) {
      assert.equal(run(media, [0xff], "media").value, tx(media), media);
      assert.equal(run(media, [], "octets").value, ar());
      assert.equal(run(media, [], "media").value, tx(media));
    }
  });
  test("a literal Bytes and a parameter give the same components; the selection does not alter the contents' octets", () => {
    const value = make(bytes, B("text/plain", [0x80, 0xc3, 0x28]));
    assert.equal(evaluate(fld(lit(value), "octets")).value, listP([0x80, 0xc3, 0x28]), "invalid UTF-8 octets are not decoded");
    assert.equal(evaluate(fld(lit(value), "media")).value, tx("text/plain"));
    assert.equal(evaluate(["eq", fld(lit(value), "octets"), fld(["param", "b"], "octets")], params, [["b", value]]).value, "f5");
  });
});

describe("types: homonymous record fields, Target and Option", () => {
  test("record fields named media and octets keep their own types; Option and Target expose no component", () => {
    const ROW = record(["media", bool], ["octets", text], ["data", bytes]);
    const row = make(ROW, [["media", { kind: "bool", value: true }], ["octets", { kind: "text", value: "x" }], ["data", B("m", [1])]]);
    for (const [name, ty] of [["media", bool], ["octets", text]] as const) {
      const c = checkExpression(fld(["row"], name), ROW, []);
      assert.ok(c.ok);
      assert.deepEqual(expressionType(c.expression), ty, `the record field ${name} keeps its type`);
    }
    assert.equal(evaluate(fld(["row"], "media"), [], [], [ROW, row]).value, "f5");
    assert.equal(evaluate(fld(["row"], "octets"), [], [], [ROW, row]).value, tx("x"));
    assert.equal(evaluate(fld(fld(["row"], "data"), "octets"), [], [], [ROW, row]).value, listP([1]));
    invalidX(fld(fld(["row"], "media"), "octets"), [], ROW, "a Bool has no octets");
    const params: ParameterDeclaration[] = [["t", "value", target], ["o", "value", { kind: "option", of: bytes }]];
    invalidX(fld(["param", "t"], "octets"), params, undefined, "a Target");
    invalidX(fld(["param", "o"], "media"), params, undefined, "an Option");
  });
  test("a Target case: extract Bytes at 3 and select from the local; a wrong arm is invalid", () => {
    const params: ParameterDeclaration[] = [["t", "value", target]];
    const viaLocal = ["case", ["extract", 3, ["param", "t"]], ["list", num, []], "x", fld(["local", "x"], "octets")];
    assert.equal(evaluate(viaLocal, params, [["t", make(target, B("m", [9, 0]))]]).value, listP([9, 0]));
    assert.equal(evaluate(viaLocal, params, [["t", make(target, { kind: "text", value: "s" })]]).value, ar(), "another variant takes the None arm");
    invalidX(["case", ["extract", 2, ["param", "t"]], ["list", num, []], "x", fld(["local", "x"], "octets")], params, undefined, "a Text local has no octets");
    invalidX(["case", ["extract", 3, ["param", "t"]], lit(make(text, { kind: "text", value: "" })), "x", fld(["local", "x"], "octets")], params, undefined, "unlike arms");
  });
});

// ---------------------------------------------------------------------------------------------
// A child argument, a sparse caller, skipped arms and empty input

describe("octets as a call argument; a sparse caller; demand on a skipped arm and on no rows", () => {
  const ROWS_T = ar("0d", ar("0e", ar(ar(tx("ref"), "06"))));
  const LIST_T = ar("0c", "01");
  const EMPTY_LIST = ar(tx("list"), "01", ar());
  // The child keeps r's rows when the empty List is less than o: when o is not empty.
  const CHILD = clean(program({
    params: [decl.param("r", "relation", ROWS_T), decl.param("o", "value", LIST_T)],
    instructions: [decl.ins("w", ar(tx("where"), opd("r"), X.bin("lt", EMPTY_LIST, X.param("o"))))],
    outputs: [decl.out("kept", ROWS_T, opd("w", "rows"))],
  }));
  const CHILD_IFACE = iface([decl.param("r", "relation", ROWS_T), decl.param("o", "value", LIST_T)], [], [port("kept", ROWS_T)]);
  const OCTETS_B = X.field(X.param("b"), "octets");
  const PARENT = (argument: string = OCTETS_B) => clean(program({
    // "a" sorts before b and rows: an unused earlier parameter, which leaves a hole at position 0.
    params: [decl.param("a", "value", "00"), decl.param("rows", "relation", ROWS_T), decl.param("b", "value", "03")],
    imports: [imp("child", sha(CHILD), CHILD_IFACE)],
    instructions: [decl.ins("c", call("child", [arg("r", "relation", opd("rows")), arg("o", "value", argument)], [], ["kept"]))],
    outputs: [decl.out("kept", ROWS_T, opd("c", "kept"))],
  }));
  const R1 = "11".repeat(32);
  const rowsHex = (refs: readonly string[]) => ar(ROWS_T, ar(...refs.map((r) => ar(bs(r)))));
  const runParent = (prog: string, refs: readonly string[], contents: string) => retain({
    selection: () => selectionOf(prog, [CHILD]), answers: ["kept"], candidates: [], table: () => [], assignments: [],
    args: () => [["a", valueOf(ar("00", "f5"))], ["rows", valueOf(rowsHex(refs))], ["b", valueOf(ar("03", ar(tx("m"), bs(contents))))]],
  });
  const argsEntries = (basis: string) => arrayItems(arrayItems(basis)[6]!);
  test("empty contents keep nothing, one octet keeps the row; inspection on the run and on the calculation; the unused earlier parameter stays out", () => {
    const prog = PARENT();
    assert.equal(both(prog, [CHILD]), "ok");
    const graph = graphOf(prog, [CHILD]);
    for (const [contents, keep] of [["", []], ["00", [R1]], ["ff00ff", [R1]]] as const) {
      const n = contents.length / 2;
      const p = runParent(prog, [R1], contents);
      assert.ok(p.r.outcome.ok, refusal(p.r.outcome));
      const x = itemsOf(p);
      const calc = calculated(x.basis, graph);
      const c = calculationInstruction(calc, 0, 0);
      assert.ok(c.executed && c.operation === "call");
      assert.equal(pairHex(c.ports[0]!), rowsHex(keep), contents);
      // Declarations in name order: a (0), b (1), rows (2). Only b and rows travel; a stays a hole.
      assert.deepEqual(calculationArgument(calc, 0, 0), { present: false }, "the unused earlier parameter stays unbound: a hole");
      assert.deepEqual(argsEntries(x.basis).map((e) => arrayItems(e)[0]), ["01", "02"]);
      for (const [where, inspect] of [["run", (m: ExpressionWork) => runArgumentItems(p.r.outcome.ok ? p.r.outcome.run : (undefined as never), 0, 0, 1, m)],
        ["calculation", (m: ExpressionWork) => calculationArgumentItems(calc, 0, 0, 1, m)]] as const) {
        const m = new ExpressionWork();
        const ins = inspect(m);
        assert.ok(ins !== null, where);
        assert.equal(ins.count, 0, "a component selection is no constructor site");
        // field and param: two executed occurrences; the List: n + 3 constructed nodes.
        assert.deepEqual([m.executed, m.constructedNodes], [2, n + 3], `${where} ${contents}`);
      }
    }
  });
  for (const path of ["execution", "calculation"]) {
    test(`each call argument inspection gets fresh conversion room on ${path}`, () => {
      const prog = PARENT();
      const p = runParent(prog, [R1], "ff".repeat(32_768));
      assert.ok(p.r.outcome.ok, refusal(p.r.outcome));
      const run = p.r.outcome.run;
      const calc = calculated(itemsOf(p).basis, graphOf(prog, [CHILD]));
      // 32 selections consume exactly 1,048,576 octets. The 33rd must still run on the same meter.
      const m = new ExpressionWork();
      for (let i = 0; i < 33; i++) {
        const inspection = path === "execution" ? runArgumentItems(run, 0, 0, 1, m) : calculationArgumentItems(calc, 0, 0, 1, m);
        assert.equal(inspection?.count, 0);
      }
      // Each preparation evaluates field and param and builds a List of 32,768 + 3 nodes.
      assert.deepEqual([m.executed, m.constructedNodes], [33 * 2, 33 * 32_771]);
    });
  }
  test("b needed only on a skipped arm, or with no rows, stays demanded and in the Basis", () => {
    const skipped = PARENT(X.if(X.literal("00", "f4"), OCTETS_B, EMPTY_LIST));
    assert.equal(both(skipped, [CHILD]), "ok");
    for (const [prog, refs] of [[PARENT(), []], [skipped, [R1]], [skipped, []]] as const) {
      const p = runParent(prog, refs, "0102");
      assert.ok(p.r.outcome.ok, refusal(p.r.outcome));
      const x = itemsOf(p);
      assert.deepEqual(argsEntries(x.basis).map((e) => arrayItems(e)[0]), ["01", "02"]);
      assert.equal(stage(x.basis, graphOf(prog, [CHILD])), "pass");
    }
    // Alphabet with the selection on a skipped arm of if: clips stays in the Basis, opened is empty.
    const idle = alphabet({ opened: expand(opd("clips"), X.if(X.literal("00", "f4"), OCTETS_E, ar(tx("list"), "01", ar()))) });
    for (const mask of [31, 0]) {
      const p = alphabetRun({ program: idle, mask });
      assert.ok(p.r.outcome.ok);
      assert.equal(arrayItems(itemsOf(p).basis)[6], arrayItems(itemsOf(alphabetRun({ mask })).basis)[6], `the clips argument at ${mask}`);
      const opened = runInstruction(p.r.outcome.run, 0);
      assert.ok(opened.executed && opened.operation !== null);
      assert.equal(opened.operation.resultSize, 0);
      assert.equal(stage(itemsOf(p).basis, graphOf(idle, [])), "pass");
    }
  });
});

// ---------------------------------------------------------------------------------------------
// Reads, sites and comparisons

/** An array whose listed indexes may each be read `allowed` times; every read is counted. */
function guarded(items: readonly unknown[], indexes: readonly number[], allowed: number) {
  const reads = new Map<number, number>();
  const out: unknown[] = [...items];
  for (const i of indexes) {
    Object.defineProperty(out, i, {
      enumerable: true,
      get() {
        const n = (reads.get(i) ?? 0) + 1;
        reads.set(i, n);
        if (n > allowed) throw new Error(`index ${i} read ${n} times`);
        return items[i];
      },
    });
  }
  return { syntax: out, reads };
}

describe("one read per appearance; a nested List constructor beside a selection; a comparison with 256 Numbers", () => {
  const params: ParameterDeclaration[] = [["b", "value", bytes]];
  test("checkExpression and a where predicate read the operand and the selector once per appearance", () => {
    for (const appearances of [1, 2, 3]) {
      const sel = guarded(["field", ["param", "b"], "octets"], [1, 2], appearances);
      const one = ["eq", sel.syntax, ["list", num, []]];
      const tree = appearances === 1 ? one : appearances === 2 ? ["and", one, one] : ["and", one, ["or", one, one]];
      assert.ok(checkExpression(tree, undefined, params).ok);
      assert.deepEqual([sel.reads.get(1), sel.reads.get(2)], [appearances, appearances]);
    }
    const rowTy = record(["data", bytes]);
    const sel = guarded(["field", ["field", ["row"], "data"], "media"], [1, 2], 1);
    assert.ok(checkOperation(["where", ["A"], ["eq", sel.syntax, lit(make(text, { kind: "text", value: "m" }))]], [["A", "relation", { kind: "set", of: rowTy }]]).ok);
    assert.deepEqual([sel.reads.get(1), sel.reads.get(2)], [1, 1]);
  });
  test("a List of the selected List and a real List constructor: one site for each constructor, none for the selection", () => {
    const rowTy = record(["data", bytes]);
    const inner = ["list", num, [lit(make(num, { kind: "number", numerator: 1n, denominator: 1n }))]];
    const outer = ["list", list(num), [fld(fld(["row"], "data"), "octets"), inner]];
    const c = checkOperation(["project", ["A"], ["record", [["x", outer]]]], [["A", "relation", { kind: "set", of: rowTy }]]);
    assert.ok(c.ok);
    const rows = make({ kind: "set", of: rowTy }, [[["data", B("m", [0, 5])]]]);
    const r = runOperation(c.operation, [["A", rows]]);
    assert.ok(r.ok);
    assert.equal(shown(r.run.resultRow(0)), ar(ar(listP([0, 5]), listP([1]))));
    for (let k = 0; k < 2; k += 1) {
      const ins = inspectItems(r.run, 0);
      assert.equal(ins.count, 2, "the outer and the inner constructor only");
      // Paths: the record field x at [1, 0, 1], then the second item of the outer List at [2, 1].
      assert.deepEqual([ins.site(0).path, ins.site(0).kind, ins.site(0).items], [[1, 0, 1], "list", 2]);
      assert.deepEqual([ins.site(1).path, ins.site(1).kind, ins.site(1).items], [[1, 0, 1, 2, 1], "list", 1]);
      // The outer List's first item is the selection: its element is the selected List itself.
      assert.equal(shown(ins.collection(0)!), ar(listP([0, 5]), listP([1])));
    }
  });
  test("the selection of 00 through ff equals a literal List of all 256 Numbers: 512 width units, all from the element comparisons", () => {
    const all = Array.from({ length: 256 }, (_, i) => i);
    const construction = new ValueWork();
    const literal = makeValue(list(num), all.map((i) => ({ kind: "number", numerator: BigInt(i), denominator: 1n })), construction);
    assert.ok(literal.ok);
    assert.equal(construction.widths, 512, "the literal's own construction: 256 × (1 + 1)");
    const m = new ExpressionWork();
    const r = evaluate(["eq", fld(["param", "b"], "octets"), lit(literal.value)], params, [["b", make(bytes, B("m", all))]], undefined, m);
    assert.equal(r.value, "f5");
    // 256 equal Numbers, each compared at 1 × 1 + 1 × 1 width units; the selection adds none.
    assert.equal(m.values.widths, 512);
    assert.deepEqual([m.executed, m.constructedNodes], [4, 259]);
  });
});

// ---------------------------------------------------------------------------------------------
// Copies, preparations, meters and fresh loads

describe("returned copies, repeated preparations, reused meters and fresh process loads", () => {
  const params: ParameterDeclaration[] = [["b", "value", bytes]];
  test("a returned List is the caller's copy: changing it changes no later run, no shared Number and no input", () => {
    const value = make(bytes, B("m", [1, 2, 3]));
    const c = checkExpression(fld(["param", "b"], "octets"), undefined, params);
    assert.ok(c.ok);
    const first = runExpression(c.expression, undefined, [["b", value]]);
    assert.ok(first.ok);
    // The caller's copy of the List: mutate its Numbers and the array itself.
    const items = inspectValue(first.value).value as unknown as { numerator: bigint }[];
    assert.deepEqual(items.map((x) => x.numerator), [1n, 2n, 3n]);
    for (const x of items) x.numerator = 200n;
    (items as unknown[]).push({ kind: "number", numerator: 5n, denominator: 1n });
    assert.equal(shown(first.value), listP([1, 2, 3]));
    const second = runExpression(c.expression, undefined, [["b", value]]);
    assert.ok(second.ok);
    assert.equal(shown(second.value), listP([1, 2, 3]));
    const other = runExpression(c.expression, undefined, [["b", make(bytes, B("m", [3, 2, 1]))]]);
    assert.ok(other.ok);
    assert.equal(shown(other.value), listP([3, 2, 1]));
    assert.equal(shown(first.value), listP([1, 2, 3]), "a shared Number is not changed by another List");
    const input = inspectValue(value).value as { contents: Uint8Array };
    assert.deepEqual([...input.contents], [1, 2, 3], "the input contents are untouched");
  });
  test("repeated preparations of one input: identical sites and identical counts each time", () => {
    const rowTy = record(["data", bytes]);
    const c = checkOperation(["project", ["A"], ["record", [["x", fld(fld(["row"], "data"), "octets")]]]], [["A", "relation", { kind: "set", of: rowTy }]]);
    assert.ok(c.ok);
    const r = runOperation(c.operation, [["A", make({ kind: "set", of: rowTy }, [[["data", B("m", [4, 4])]]])]]);
    assert.ok(r.ok);
    const counts: number[][] = [];
    for (let k = 0; k < 3; k += 1) {
      const m = new ExpressionWork();
      const ins = inspectItems(r.run, 0, m);
      assert.equal(ins.count, 0);
      counts.push([m.executed, m.constructedNodes]);
    }
    // record, field octets, field data, row: 4 occurrences. The List: n + 3 = 5 nodes. The record
    // {x List(Number)}: 3 type nodes, itself and the List's n + 1 = 3 payload nodes, 7.
    assert.deepEqual(counts, [[4, 12], [4, 12], [4, 12]]);
  });
  test("one meter reused across runs accumulates exactly the sum of fresh meters", () => {
    const c = checkExpression(fld(["param", "b"], "octets"), undefined, params);
    assert.ok(c.ok);
    const reused = new ExpressionWork();
    let nodes = 0;
    for (const n of [0, 1, 7, 256]) {
      const v = make(bytes, B("m", new Array(n).fill(9)));
      const fresh = new ExpressionWork();
      assert.ok(runExpression(c.expression, undefined, [["b", v]], fresh).ok);
      assert.deepEqual([fresh.executed, fresh.constructedNodes], [2, n + 3]);
      assert.ok(runExpression(c.expression, undefined, [["b", v]], reused).ok);
      nodes += n + 3;
    }
    assert.deepEqual([reused.executed, reused.constructedNodes], [8, nodes]);
  });
  test("in a fresh process, whichever changed module loads first, a selection checks and runs alike", () => {
    for (const first of ["value", "program", "calculation", "retain", "reproduce"]) {
      const probe = spawnSync(process.execPath, ["--max-old-space-size=1500", "--input-type=module", "-e", `
        import assert from "node:assert/strict";
        const load = name => import(new URL(name + ".ts", ${JSON.stringify(new URL("../src/", import.meta.url))}));
        await load(${JSON.stringify(first)});
        const { checkExpression, runExpression, makeValue, ExpressionWork } = await load("value");
        const b = makeValue({ kind: "bytes" }, { kind: "bytes", media: "m", contents: new Uint8Array([0, 255, 0]) });
        const c = checkExpression(["field", ["literal", b.value], "octets"], undefined, []);
        assert.equal(c.ok, true);
        const m = new ExpressionWork();
        const out = runExpression(c.expression, undefined, [], m);
        assert.equal(out.ok, true);
        assert.deepEqual([m.executed, m.inferredNodes, m.constructedNodes], [2, 0, 6]);
      `], { timeout: 60_000, encoding: "utf8" });
      assert.equal(probe.status, 0, `${first}: ${probe.stderr}`);
    }
  });
});
