// Slice 3.60 (docs/alg2/3-60-unique.md), evidence 4: other forms. §44's static edits on found and on
// an appended spare, the value-parameter operand, the two valid idle controls; relations §14's table
// and both projections inside a program; a self attachment against two distinct declarations; two
// operand roles from different ports of one call with None keys; a collection constructor in each
// key, with an unused right row and an empty left side, on execution and calculation; a value
// parameter used only in F beside an unused earlier one, with an empty right side, on calculation;
// copies, wrong kinds, positions, forged handles, meter reuse and each changed module loaded first in
// a fresh process. Every expected value, site and count is derived by hand next to its assertion.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { describe, test } from "node:test";
import { calculationArgument, calculationInstruction, CalculationWork } from "../src/calculation.ts";
import { checkProgram, programInstruction, ProgramWork, runCall, runInstruction, runProgramContext, runResults, type ProgramRun } from "../src/program.ts";
import {
  checkOperation, encodeValue, encodeValuePair, ExpressionWork, inspectKey, makeValue, OperationRun, runOperation, type Value, type ValueType,
} from "../src/value.ts";
import { ExecutionLimit } from "../src/restricted.ts";
import { calculated, calculateLowered, inputsOf } from "./calculation-fixture.ts";
import { graphOf, refusal } from "./restrictions-helpers.ts";
import { arrayItems, retain, valueOf } from "./retain-fixture.ts";
import { selectionOf } from "./root-fixture.ts";
import { itemsOf } from "./pointed-fixture.ts";
import { decl, opd, program, X, I_ } from "./policy-fixture.ts";
import { arg, call, iface, imp, port } from "./calls-fixture.ts";
import { rec, opt } from "./hand.ts";
import { ctor } from "./compare-fixture.ts";
import {
  ar, askedAt, askedHex, attach, availableAt, availableHex, clean, DETAILS_T, E, F, FOUND, hex, okModel, SHOWN, sha, SUPPORT_T, tx, unhex,
  unique, UNIQUE, UNIQUE_IFACE, UNIQUE_PARAMS, uniqueInputs, uniqueModel, uniqueRun, WITNESSES_T, ASKED_T, ASKED_ROW, W_ROW, supportHex,
  detailsHex,
} from "./unique-fixture.ts";

const enc = (v: Value) => hex(encodeValuePair(v).bytes);
const payloadOf = (pair: string) => arrayItems(pair)[1]!;
const v2 = (n: string) => X.field(X.field(X.row, "value"), n);
const site = (r: { ok: boolean }) => refusal(r as never);
const checked = (h: string) => checkProgram(unhex(h));

// ---------------------------------------------------------------------------------------------
// §44's static edits

const F_KIND = X.record(["kind", v2("role")], ["target", v2("target")]);
/** Each §44 edit of found's operation, and its spare version where the brief names another. */
const EDITS: readonly (readonly [string, string, string?])[] = [
  ["drop F", ar(tx("attach"), opd("asked"), opd("available"), E)],
  ["append a mode", ar(tx("attach"), opd("asked"), opd("available"), E, F, tx("present"))],
  ["spell the tag Attach", ar(tx("Attach"), opd("asked"), opd("available"), E, F)],
  ["asked by [\"missing\"]", attach(opd("missing"), opd("available"), E, F)],
  ["available by the instruction's own rows", attach(opd("asked"), opd("found", "rows"), E, F), attach(opd("asked"), opd("spare", "rows"), E, F)],
  ["F on both sides", attach(opd("asked"), opd("available"), F, F)],
  ["E on both sides", attach(opd("asked"), opd("available"), E, E)],
  ["F is just row.value.role", attach(opd("asked"), opd("available"), E, v2("role"))],
  ["F's role renamed to kind", attach(opd("asked"), opd("available"), E, F_KIND)],
];

describe("the checked attach instruction of Unique", () => {
  test("found: two operand links, one rows port of Set({left R, right Option(S)}), E at [3] and F at [4] with their octets, 12 checked occurrences", () => {
    const c = checked(UNIQUE);
    assert.ok(c.ok);
    const x = programInstruction(c.plan, 0);
    assert.equal(x.operation, "attach");
    assert.deepEqual(x.operands, [{ kind: "parameter", parameter: 0 }, { kind: "parameter", parameter: 1 }]);
    const bytes = unhex(UNIQUE);
    assert.deepEqual(x.expressions.map((e) => [e.path, hex(bytes.subarray(e.start, e.end))]), [[[3], clean(E)], [[4], clean(F)]]);
    // E: record, field, row, field, row (5); F: record and two of field, field, row (7).
    assert.equal(x.checked, 12);
    assert.equal(enc(makeEmpty(x.result)), clean(ar(DETAILS_T, ar())), "the inferred type is the details type, Option included");
    assert.deepEqual(x.parameters, []);
    // A value parameter read only by F is a parameter of the instruction.
    const withR = unique({
      params: [...UNIQUE_PARAMS, decl.param("unused", "value", "02"), decl.param("r", "value", "02")],
      found: attach(opd("asked"), opd("available"), E, X.record(["role", X.param("r")], ["target", v2("target")])),
    });
    const w = checked(withR);
    assert.ok(w.ok);
    assert.deepEqual(programInstruction(w.plan, 0).parameters, [3]);
  });
});

const makeEmpty = (type: ValueType): Value => make(type, []);

describe("§44's static edits: invalid-program at found or at the appended spare, even on empty inputs", () => {
  test("each edit at found fails at instructions[0]; the same edit only in spare fails at instructions[2]", () => {
    for (const [name, edit, spare] of EDITS) {
      assert.equal(site(checked(unique({ found: edit }))), `invalid-program [["instructions",0]]`, name);
      assert.equal(site(checked(unique({ after: [decl.ins("spare", spare ?? edit)] }))), `invalid-program [["instructions",2]]`, `${name} in spare`);
    }
  });

  test("available as a value parameter of the same type fails at found; extra used only in spare's right role fails at spare", () => {
    const asValue = [UNIQUE_PARAMS[0]!, decl.param("available", "value", WITNESSES_T)];
    assert.equal(site(checked(unique({ params: asValue }))), `invalid-program [["instructions",0]]`);
    const extra = [...UNIQUE_PARAMS, decl.param("extra", "value", WITNESSES_T)];
    assert.ok(checked(unique({ params: extra })).ok, "the parameter alone is fine");
    assert.equal(site(checked(unique({ params: extra, after: [decl.ins("spare", attach(opd("asked"), opd("extra"), E, F))] }))),
      `invalid-program [["instructions",2]]`);
  });

  test("valid idle controls: the original spare, and available twice with F on both sides, leave both results unchanged even where spare would refuse", () => {
    // Executing the self attachment on available 15 refuses: authored 0 and 1 share (uses, Ref(f)) and both request it.
    const self = checkOperation(["attach", ["available"], ["available"], ["record", [["role", ["field", ["field", ["row"], "value"], "role"]],
      ["target", ["field", ["field", ["row"], "value"], "target"]]]], ["record", [["role", ["field", ["field", ["row"], "value"], "role"]],
      ["target", ["field", ["field", ["row"], "value"], "target"]]]]], [["available", "relation", witnessesTy()]]);
    assert.ok(self.ok);
    assert.deepEqual(runOperation(self.operation, [["available", valueOf(availableHex(availableAt(15)))]]), { ok: false, reason: "ambiguous" });
    const base = itemsOf(uniqueRun({ left: 25, right: 15 }));
    for (const spare of [FOUND, attach(opd("available"), opd("available"), F, F)]) {
      const p = unique({ after: [decl.ins("spare", spare)] });
      assert.ok(checked(p).ok);
      const r = uniqueRun({ left: 25, right: 15, program: p });
      assert.ok(r.r.outcome.ok, refusal(r.r.outcome));
      assert.deepEqual(runInstruction(r.r.outcome.run, 2), { executed: false }, "spare is idle");
      const x = itemsOf(r);
      assert.deepEqual([x.answer, x.candidates], [base.answer, base.candidates]);
      assert.notEqual(x.invocation, base.invocation, "another program pin");
    }
  });
});

function witnessesTy(): ValueType {
  return typeOf(valueOf(availableHex([])));
}
import { inspectValue } from "../src/value.ts";
const typeOf = (v: Value) => inspectValue(v).type;

// ---------------------------------------------------------------------------------------------
// relations §14 inside a program

type Ty = ValueType;
const T = (value: string) => ({ kind: "text", value });
const B = (value: boolean) => ({ kind: "bool", value });
const none = { kind: "none" } as const;
const some = (value: unknown) => ({ kind: "some", value });
const option = (of: Ty): Ty => ({ kind: "option", of });
const record = (...fields: [string, Ty][]): Ty => ({ kind: "record", fields });
const set = (of: Ty): Ty => ({ kind: "set", of });
const text: Ty = { kind: "text" };
const mappingKeyTy = record(["context", option(text)], ["filing", text], ["role", text]);
const ticketTy = record(["result", { kind: "tuple", items: [text, { kind: "target" }] }], ["ticket", record(["area", option(text)], ["kind", text])]);
const mappingTy = record(["id", text], ["mapping", mappingKeyTy]);
const ROWS: Record<string, [unknown, string, string, unknown]> = {
  e: [some(T("build")), "subject", "status", T("ship")],
  s: [some(T("desk")), "subject", "verdict", B(false)],
  b: [some(T("build")), "subject", "verdict", T("ship")],
  t: [none, "subject", "verdict", T("")],
  r: [some(T("build")), "reviewer", "status", T("ship")],
  u: [some(T("")), "subject", "verdict", T("review")],
  e2: [some(T("build")), "subject", "status", T("unmapped")],
};
const MAPS: Record<string, [unknown, string, string]> = {
  m: [some(T("build")), "subject", "status"], n: [some(T("desk")), "subject", "verdict"], p: [none, "subject", "verdict"], q: [some(T("build")), "subject", "status"],
};
const make = (type: Ty, input: unknown): Value => {
  const r = makeValue(type, input);
  assert.ok(r.ok);
  return r.value;
};
const toolSet = (labels: readonly string[]) => make(set(ticketTy), labels.map((l) => {
  const [area, kind, role, answer] = ROWS[l]!;
  return [["result", [T(role), answer]], ["ticket", [["kind", T(kind)], ["area", area]]]];
}));
const mapSet = (labels: readonly string[]) => make(set(mappingTy), labels.map((l) => {
  const [context, filing, role] = MAPS[l]!;
  return [["mapping", [["role", T(role)], ["filing", T(filing)], ["context", context]]], ["id", T(l)]];
}));
const TICKET_H = rec(["result", ar("0f", ar("02", "0a"))], ["ticket", rec(["area", opt("02")], ["kind", "02"])]);
const KEY_H = rec(["context", opt("02")], ["filing", "02"], ["role", "02"]);
const MAPPING_H = rec(["id", "02"], ["mapping", KEY_H]);
const E14 = X.record(
  ["context", X.field(X.field(X.row, "ticket"), "area")], ["filing", X.field(X.field(X.row, "ticket"), "kind")], ["role", X.field(X.field(X.row, "result"), 0)],
);
const TOOLS = clean(program({
  params: [decl.param("tools", "relation", ar("0d", TICKET_H)), decl.param("mappings", "relation", ar("0d", MAPPING_H))],
  instructions: [
    decl.ins("found", attach(opd("tools"), opd("mappings"), E14, X.field(X.row, "mapping"))),
    decl.ins("right", I_.project(opd("found", "rows"), X.record(["right", X.field(X.row, "right")]))),
    decl.ins("keys", I_.project(opd("mappings"), X.field(X.row, "mapping"))),
    decl.ins("byKey", attach(opd("tools"), opd("keys", "rows"), E14, X.row)),
    decl.ins("back", I_.project(opd("byKey", "rows"), X.field(X.row, "left"))),
  ],
  outputs: [
    decl.out("found", ar("0d", rec(["left", TICKET_H], ["right", opt(MAPPING_H)])), opd("found", "rows")),
    decl.out("right", ar("0d", rec(["right", opt(MAPPING_H)])), opd("right", "rows")),
    decl.out("byKey", ar("0d", rec(["left", TICKET_H], ["right", opt(KEY_H)])), opd("byKey", "rows")),
    decl.out("back", ar("0d", TICKET_H), opd("back", "rows")),
  ],
}));
const SEVEN = ["e", "s", "b", "t", "r", "u", "e2"];
const digest = (v: Value) => [encodeValue(v).bytes.length, hex(encodeValue(v).digest)];
function runTools(tools: readonly string[], maps: readonly string[], selection: readonly string[]) {
  return runProgramContext(graphOf(TOOLS, []), [["tools", toolSet(tools)], ["mappings", mapSet(maps)]], selection, null, [], [], [], () => true);
}
const opOf = (run: ProgramRun, k: number): OperationRun => {
  const x = runInstruction(run, k);
  assert.ok(x.executed && x.operation !== null && x.operation !== undefined);
  return x.operation;
};

describe("relations §14 inside a program", () => {
  test("the table: four refusals at instructions[0] and every success with its right positions and digest", () => {
    assert.equal(site(runTools(SEVEN, ["m", "n", "p", "q"], ["found"])), `ambiguous [["instructions",0]]`);
    assert.equal(site(runTools(["e"], ["m", "n", "p", "q"], ["found"])), `ambiguous [["instructions",0]]`, "e alone");
    assert.equal(site(runTools(["e2"], ["m", "n", "p", "q"], ["found"])), `ambiguous [["instructions",0]]`, "e2 alone");
    const withM = runProgramContext(graphOf(TOOLS, []), [["mappings", mapSet(["q", "q", "m", "p", "n"])], ["tools", toolSet(["b", "u", "t", "s", "e2", "e", "r"])]],
      ["found"], null, [], [], [], () => true);
    assert.equal(site(withM), `ambiguous [["instructions",0]]`, "q twice, reversed, with m delivered as well");
    // Tools in order r, e, e2, s, t, u, b.
    const cases: [string[], string[], (number | null)[], number, string][] = [
      [SEVEN, ["n", "p", "q"], [null, 2, 2, 0, 1, null, null], 469, "b51e6942084d8c453a598e45c75af2a02843d63dba28dd39959dc0f76e47cb39"],
      [SEVEN, ["m", "n", "p"], [null, 0, 0, 1, 2, null, null], 469, "ad57ddbe76ab5350d1b23cf91a276a1fd9f8f231a090d70eb4779c02a31125f1"],
      [SEVEN, [], Array(7).fill(null), 370, "e6f3eec7b99a1f75200077dcda5d683fea7c5fe58d89cb4e5da15e93976fb555"],
      [[], ["m", "n", "p", "q"], [], 141, "e09f5b79cccdec563ee5b9b33e1e577d7783a73e00c14657d4c12a4c17507121"],
      [["r", "s", "t", "u", "b"], ["m", "n", "p", "q"], [null, 1, 2, null, null], 345, "700dfcc3057e5bd4d48c41da0def983bd7ab928e8cf378e349f998771b6dadb2"],
    ];
    for (const [tools, maps, rights, octets, hash] of cases) {
      const r = runTools(tools, maps, ["found"]);
      assert.ok(r.ok, refusal(r));
      const found = opOf(r.run, 0);
      assert.equal(found.kind, "attach");
      const links = found.links();
      assert.ok(links.kind === "attach");
      assert.deepEqual(links.attached.map(([, j]) => j), rights, `${tools.length} tools, ${maps.join("")}`);
      assert.deepEqual(digest(found.result), [octets, hash]);
      for (const k of [1, 2, 3, 4]) assert.deepEqual(runInstruction(r.run, k), { executed: false }, "only found is demanded");
    }
    // q delivered twice and both inputs reversed: the same rows and links.
    const twice = runProgramContext(graphOf(TOOLS, []), [["mappings", mapSet(["q", "q", "p", "n"])], ["tools", toolSet(["b", "u", "t", "s", "e2", "e", "r"])]],
      ["found"], null, [], [], [], () => true);
    assert.ok(twice.ok);
    assert.deepEqual(digest(opOf(twice.run, 0).result), [469, "b51e6942084d8c453a598e45c75af2a02843d63dba28dd39959dc0f76e47cb39"]);
  });

  test("both projections: {right} with contributors [0,5,6] [3] [4] [1,2]; the unique key with positions – 1 1 2 0 – – and back to seven tools", () => {
    const r = runTools(SEVEN, ["n", "p", "q"], ["right"]);
    assert.ok(r.ok);
    const right = opOf(r.run, 1);
    const links = right.links();
    assert.ok(links.kind === "project");
    assert.deepEqual(links.contributors, [[0, 5, 6], [3], [4], [1, 2]]);
    assert.deepEqual(digest(right.result), [173, "fdb60c2732914b2f584d33170ecd674e666d0a9c6bf71873f8d1a1ada3ac1038"]);
    const found = opOf(r.run, 0);
    assert.deepEqual(links.contributors[3]!.map((k) => found.attachmentSources(k)), [[1, 2], [2, 2]], "Some(q) to e and e2 at right position 2");
    const k = runTools(SEVEN, ["m", "n", "p", "q"], ["byKey", "back"]);
    assert.ok(k.ok, refusal(k));
    const keys = opOf(k.run, 2);
    const keyLinks = keys.links();
    assert.ok(keyLinks.kind === "project");
    assert.deepEqual(keyLinks.contributors, [[2], [0, 3], [1]]);
    const byKey = opOf(k.run, 3);
    const bl = byKey.links();
    assert.ok(bl.kind === "attach");
    assert.deepEqual(bl.attached.map(([, j]) => j), [null, 1, 1, 2, 0, null, null]);
    assert.deepEqual(digest(byKey.result), [440, "a9a2048bb4c6694923a36569bbb4c6bdf6402b2a8422fc8588f2514b03a055bf"]);
    for (const i of [1, 2]) assert.deepEqual(keyLinks.contributors[byKey.attachmentSources(i)[1]!], [0, 3], "e and e2 through position 1 to m and q");
    const back = opOf(k.run, 4);
    assert.equal(enc(back.result), enc(toolSet(SEVEN)));
    const bk = back.links();
    assert.ok(bk.kind === "project");
    assert.ok(bk.contributors.every((c) => c.length === 1), "each tool has one contributor, the misses included");
    // The found instruction is idle on this selection: never run, never refused.
    assert.deepEqual(runInstruction(k.run, 0), { executed: false });
  });
});

// ---------------------------------------------------------------------------------------------
// Self, two declarations, two ports of one call, None keys, constructors and sparse parameters

describe("operand roles: one declaration twice, two declarations, two ports of one call and None keys", () => {
  const SELF_E = X.record(["role", X.field(X.row, "role")], ["target", X.field(X.row, "target")]);
  const selfProgram = (right: string) => clean(program({
    params: [decl.param("asked", "relation", ASKED_T), decl.param("again", "relation", ASKED_T)],
    instructions: [decl.ins("found", attach(opd("asked"), opd(right), SELF_E, SELF_E))],
    outputs: [decl.out("details", ar("0d", rec(["left", ASKED_ROW], ["right", opt(ASKED_ROW)])), opd("found", "rows"))],
  }));
  test("asked twice binds once and charges both roles; asked and an equal second declaration bind twice; both refuse alike on b and c", () => {
    for (const [right, left, rows] of [["asked", 25, 6], ["again", 25, 6], ["asked", 31, 10]] as const) {
      const args = [["asked", valueOf(askedHex(askedAt(left)))], ["again", valueOf(askedHex(askedAt(left)))]] as const;
      const m = new ProgramWork();
      const r = runProgramContext(graphOf(selfProgram(right), []), args, ["details"], null, [], [], [], () => true, m);
      if (left === 31) {
        // b and c share (uses, Ref(f)) in the right role too: a group of two distinct rows.
        assert.equal(refusal(r), `ambiguous [["instructions",0]]`);
        assert.equal(m.operandRows, rows);
        continue;
      }
      assert.ok(r.ok, refusal(r));
      const found = opOf(r.run, 0);
      assert.equal(m.operandRows, rows, "3 + 3 rows, both roles charged");
      // a, d, e each find themselves: distinct keys.
      assert.deepEqual(found.links().kind === "attach" && (found.links() as { attached: unknown }).attached, [[0, 0], [1, 1], [2, 2]]);
      const bindings = found.bindings().map(([n]) => n);
      assert.deepEqual(bindings, right === "asked" ? ["asked"] : ["again", "asked"], "a self attachment binds its declaration once");
    }
  });

  test("calculation charges both attachment roles even when asked fills both", () => {
    for (const right of ["asked", "again"]) {
      const root = selfProgram(right);
      const rows = askedHex(askedAt(25));
      const report = retain({
        selection: () => selectionOf(root, []),
        args: () => [["asked", valueOf(rows)], ["again", valueOf(rows)]],
        answers: ["details"], table: () => [],
      });
      const inputs = inputsOf(itemsOf(report).basis, graphOf(root, []));
      // Mask 25 supplies a, d and e. Each side costs three rows and five key occurrences per row.
      const m = new CalculationWork();
      const r = calculateLowered(inputs, { operandRows: 6 }, m);
      assert.ok(r.ok);
      assert.deepEqual([m.operandRows, m.expression.executed, m.expression.attachments], [6, 30, 3], right);
      assert.equal(calculationArgument(r.calculation, 0, 1).present, right === "again");

      const stopped = new CalculationWork();
      assert.throws(() => calculateLowered(inputs, { operandRows: 5 }, stopped), ExecutionLimit);
      assert.deepEqual([stopped.operandRows, stopped.expression.executed, stopped.expression.attachments], [6, 0, 0], right);
    }
  });

  test("details attached to support from two ports of one call: None keys meet None; every row finds its own support row", () => {
    const WRAP = clean(program({
      params: UNIQUE_PARAMS,
      imports: [imp("unique", sha(UNIQUE), UNIQUE_IFACE)],
      instructions: [
        decl.ins("c", call("unique", [arg("asked", "relation", opd("asked")), arg("available", "relation", opd("available"))], [], ["support", "details"])),
        decl.ins("both", attach(opd("c", "details"), opd("c", "support"), X.field(X.row, "right"), X.field(X.row, "right"))),
      ],
      outputs: [decl.out("both", ar("0d", rec(["left", rec(["left", ASKED_ROW], ["right", opt(W_ROW)])], ["right", opt(rec(["right", opt(W_ROW)]))])),
        opd("both", "rows"))],
    }));
    const graph = graphOf(WRAP, [UNIQUE]);
    const args = [["asked", valueOf(askedHex(askedAt(31)))], ["available", valueOf(availableHex(availableAt(13)))]] as const;
    const r = runProgramContext(graph, args, ["both"], null, [], [], [], () => true);
    assert.ok(r.ok, refusal(r));
    const both = opOf(r.run, 1);
    const c = runCall(r.run, 0, 0);
    assert.ok(c.executed);
    assert.equal(enc(both.input), enc(c.ports[1]!.value), "the left role is the details port");
    assert.equal(enc(both.rightInput!), enc(c.ports[0]!.value), "the right role is the support port");
    const m = okModel(uniqueModel(31, 13));
    // Each details row's right finds the one support row that equals it, None included (a's key is None).
    assert.deepEqual(both.links().kind === "attach" && (both.links() as { attached: [number, number | null][] }).attached.map(([, j]) => j), m.supportRow);
    assert.equal(payloadOf(enc(both.leftKey(0))), ar(), "a's key is None");
    assert.equal(enc(c.ports[0]!.value), clean(supportHex(m)));
    assert.equal(enc(c.ports[1]!.value), clean(detailsHex(m)));
    assert.equal(both.operation.operand !== both.operation.rightOperand, true, "two ports keep two private names");
  });
});

describe("constructors in keys, a parameter used only in F, an empty right side and sparse binding", () => {
  // E = Set(Text, [row.role, row.role]); F = Set(Text, [row.value.role]).
  const CE = ctor("set", "02", [X.field(X.row, "role"), X.field(X.row, "role")]);
  const CF = ctor("set", "02", [v2("role")]);
  const CTOR = unique({
    found: attach(opd("asked"), opd("available"), CE, CF),
    outputs: [decl.out("support", SUPPORT_T, opd("shown", "rows")), decl.out("details", DETAILS_T, opd("found", "rows"))],
  });
  test("each key's constructor on execution and calculation, an unused right row included; with no left row only F is inspected", () => {
    // asked {a, d} (both quotes); available authored 0 (uses) and 2 (quotes): local 0 unused, local 1 requested.
    for (const [left, right] of [[9, 5], [0, 5]] as const) {
      const p = uniqueRun({ left, right, program: CTOR });
      assert.ok(p.r.outcome.ok, refusal(p.r.outcome));
      const run = p.r.outcome.run;
      const graph = graphOf(CTOR, []);
      const calc = calculated(itemsOf(p).basis, graph);
      const cx = calculationInstruction(calc, 0, 0);
      assert.ok(cx.executed && "run" in cx);
      for (const found of [opOf(run, 0), cx.run as OperationRun]) {
        for (let i = 0; i < found.inputSize; i += 1) {
          const x = inspectKey(found, "left", i);
          assert.deepEqual([x.operation, x.root, x.position, x.count], ["attach", "left", i, 1]);
          assert.deepEqual(x.site(0), { path: [], kind: "set", items: 2, reached: true, elements: 1 });
          assert.deepEqual(x.elements(0), [0, 0], "both written items reach the one element");
          assert.deepEqual(x.items(0, 0), [0, 1]);
        }
        for (let j = 0; j < found.rightSize; j += 1) {
          const x = inspectKey(found, "right", j);
          assert.deepEqual([x.root, x.position, x.count], ["right", j, 1]);
          assert.deepEqual(x.site(0), { path: [], kind: "set", items: 1, reached: true, elements: 1 });
          assert.equal(payloadOf(enc(x.collection(0)!)), ar(tx(j === 0 ? "uses" : "quotes")), `right ${j}${j === 0 ? ", unrequested" : ""}`);
        }
        assert.equal(found.rightSize, 2);
        assert.equal(found.inputSize, left === 9 ? 2 : 0);
        assert.throws(() => inspectKey(found, "left", found.inputSize), RangeError);
      }
    }
  });

  test("a value parameter used only in F beside an unused earlier one: demanded even with an empty right side; bound sparsely on calculation", () => {
    const params = [...UNIQUE_PARAMS, decl.param("unused", "value", "02"), decl.param("r", "value", "02")];
    const P = unique({ params, found: attach(opd("asked"), opd("available"), E, X.record(["role", X.param("r")], ["target", v2("target")])) });
    assert.ok(checked(P).ok);
    for (const right of [13, 0]) {
      const p = retain({
        ...uniqueInputs({ left: 31, right, program: P }),
        args: () => [["asked", valueOf(askedHex(askedAt(31)))], ["available", valueOf(availableHex(availableAt(right)))],
          ["unused", valueOf(ar("02", tx("x")))], ["r", valueOf(ar("02", tx("quotes")))]],
      });
      if (right === 13) {
        // Every right key is (quotes, target): authored 0 and 2 both give (quotes, Ref(f)), 3 gives
        // (quotes, Occurrence(f,0)). a, b and c miss; d requests (quotes, Ref(f)) and meets two rows.
        assert.equal(refusal(p.r.outcome), `ambiguous [["instructions",0]]`);
        continue;
      }
      assert.ok(p.r.outcome.ok, refusal(p.r.outcome));
      const basis = arrayItems(itemsOf(p).basis);
      assert.deepEqual(arrayItems(basis[6]!).map((g) => arrayItems(g)[0]), ["00", "01", "03"], "r is demanded over zero rows; unused is not");
      const m = new CalculationWork();
      const calc = calculated(itemsOf(p).basis, graphOf(P, []), m);
      assert.deepEqual(calculationArgument(calc, 0, 2), { present: false });
      assert.equal(calculationArgument(calc, 0, 3).present, true);
      const x = calculationInstruction(calc, 0, 0);
      assert.ok(x.executed && "run" in x);
      assert.deepEqual((x.run as OperationRun).bindings().map(([n]) => n), ["asked", "available", "r"], "sparse: unused stays a hole");
    }
  });
});

// ---------------------------------------------------------------------------------------------
// Copies, wrong kinds, positions, forged handles, meters and fresh loads

describe("copies, misuse, meters and fresh process loads", () => {
  const run = () => {
    const p = uniqueRun({ left: 31, right: 13 });
    assert.ok(p.r.outcome.ok);
    return opOf(p.r.outcome.run, 0);
  };
  test("fresh copies of links, sources and groups; wrong kinds and positions; a forged handle", () => {
    const found = run();
    const a = found.attachmentSources(3);
    a[1] = 99;
    assert.deepEqual(found.attachmentSources(3), [3, 2]);
    const l = found.links();
    assert.ok(l.kind === "attach");
    l.attached[0]![1] = 7;
    l.groups[0] = 5;
    assert.deepEqual(found.links(), { kind: "attach", groups: (found.links() as { groups: unknown }).groups, attached: [[0, null], [1, 0], [2, 0], [3, 2], [4, 1]] });
    const g = found.group(0);
    g.push(9);
    assert.equal(found.group(0).length, 1);
    assert.throws(() => found.unionSources(0), TypeError);
    assert.throws(() => found.pairSources(0), TypeError);
    assert.throws(() => found.expansionSource(0), TypeError);
    const shown = opOf((uniqueRun({ left: 31, right: 13 }).r.outcome as { run: ProgramRun }).run, 1);
    assert.throws(() => shown.attachmentSources(0), TypeError);
    for (const bad of [-1, 5, 1.5, "0", NaN]) assert.throws(() => found.attachmentSources(bad as never), RangeError, String(bad));
    assert.throws(() => found.group(4), RangeError);
    const forged = Object.create(OperationRun.prototype) as OperationRun;
    assert.throws(() => forged.attachmentSources(0), TypeError);
    assert.throws(() => inspectKey(forged, "left", 0), TypeError);
    assert.throws(() => inspectKey(new Proxy(found, {}), "left", 0), TypeError);
    assert.throws(() => inspectKey(found, "middle" as never, 0), TypeError);
  });

  test("one meter over two runs is the sum of two fresh ones, with fresh allowances each time", () => {
    const graph = graphOf(UNIQUE, []);
    const args = uniqueInputs({ left: 31, right: 13 }).args();
    const fresh = new ProgramWork();
    assert.ok(runProgramContext(graph, args, ["support"], null, [], [], [], () => true, fresh).ok);
    const reused = new ProgramWork();
    for (let k = 0; k < 2; k += 1) assert.ok(runProgramContext(graph, args, ["support"], null, [], [], [], () => true, reused).ok);
    assert.deepEqual([reused.expressions.executed, reused.expressions.attachments, reused.operandRows, reused.resultNodes],
      [2 * fresh.expressions.executed, 2 * fresh.expressions.attachments, 2 * fresh.operandRows, 2 * fresh.resultNodes]);
    assert.deepEqual([fresh.expressions.executed, fresh.expressions.attachments, fresh.operandRows, fresh.resultNodes], [61, 5, 13, 85]);
  });

  test("each changed module loaded first in a fresh process: Unique checks, attaches, refuses and calculates alike", () => {
    const src = new URL("../src/", import.meta.url).href;
    const tests = new URL("./", import.meta.url).href;
    for (const first of ["value", "program", "internal/program", "calculation", "internal/calculation", "observation", "internal/observation"]) {
      const probe = spawnSync(process.execPath, ["--max-old-space-size=1500", "--input-type=module", "-e", `
        import assert from "node:assert/strict";
        await import(${JSON.stringify(src)} + ${JSON.stringify(first)} + ".ts");
        const f = await import(${JSON.stringify(tests)} + "unique-fixture.ts");
        const { itemsOf } = await import(${JSON.stringify(tests)} + "pointed-fixture.ts");
        const { calculated } = await import(${JSON.stringify(tests)} + "calculation-fixture.ts");
        const { graphOf } = await import(${JSON.stringify(tests)} + "restrictions-helpers.ts");
        const ok = f.uniqueRun({ left: 31, right: 13 });
        assert.equal(ok.r.outcome.ok, true);
        const x = itemsOf(ok);
        assert.equal(x.basis.length / 2, 2052);
        calculated(x.basis, graphOf(f.UNIQUE, []));
        const no = f.uniqueRun({ left: 31, right: 15 });
        assert.equal(no.r.outcome.reason, "ambiguous");
      `], { timeout: 60_000, encoding: "utf8" });
      assert.equal(probe.status, 0, `${first}: ${probe.stderr}`);
    }
  });
});
void [ExpressionWork, runResults, selectionOf, SHOWN];
