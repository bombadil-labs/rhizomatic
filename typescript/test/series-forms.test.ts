// Slice 3.56 (docs/alg2/3-56-reference-prefixes.md), evidence 3: every static edit and valid control
// of vectors/alg2/replay.md §§36–37, standalone and as a resolved root and import; the scalar cases;
// homonymous record fields, Target extraction with case and a local, the empty triple; a supplied rule
// and a program rule reading a header's profile; prefix in an order term and as a call argument with
// inspection on both paths; a sparse root; demand with no rows and on a skipped arm; one read of each
// selector and operand per appearance; the local stop order; fresh process loads and meter reuse.
//
// Every expected result is derived from the text: Text compares as scalar sequences with no
// normalization or case folding (01 §1, 07 §1), and the second operand must begin the first.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { describe, test } from "node:test";
import type { Target } from "../src/assertion.ts";
import { calculationArgument, calculationArgumentItems, calculationInstruction } from "../src/calculation.ts";
import { checkProgram, resolveProgram, runArgumentItems, runCandidate, runInstruction } from "../src/program.ts";
import {
  bindRule, checkExpression, checkOperation, checkRule, checkSummary, encodeValuePair, ExpressionWork, inspectJudgment, inspectOrder, inspectPredicate, judgeRule, makeValue, rulePair,
  runExpression, runSummary, ValueWork, type ParameterDeclaration, type Value, type ValueType,
} from "../src/value.ts";
import { calculated, stage } from "./calculation-fixture.ts";
import { arg, call, iface, imp, port, table } from "./calls-fixture.ts";
import { decl, opd, program, X } from "./policy-fixture.ts";
import { graphOf, refusal } from "./restrictions-helpers.ts";
import { arrayItems, retain } from "./retain-fixture.ts";
import {
  ar, asset, bs, clean, DECOMPOSED, E_ACUTE, f1, FALSE, FLASK, hex, itemsOf, KEPT, LAB, NAMES, NAMES_T, OUTPUTS, PARAMS, PARTS, PARTS_RECORD, PARTS_T,
  PREDICATE, PREFIX, refsAt, refsHex, series, seriesInputs, seriesModel, seriesRun, sha, STEM, stemHex, TEXT_T, TRUE, tx, unhex,
  SERIES, valueOf,
} from "./series-fixture.ts";
import { checkClaim, checkProgram as checkOf, CHECK_RULE } from "./headers-fixture.ts";
import { RX } from "./handoff-fixture.ts";

// ---------------------------------------------------------------------------------------------
// Shared helpers

type Ty = ValueType;
const text: Ty = { kind: "text" };
const bool: Ty = { kind: "bool" };
const num: Ty = { kind: "number" };
const ext: Ty = { kind: "external" };
const target: Ty = { kind: "target" };
const record = (...fields: [string, Ty][]): Ty => ({ kind: "record", fields });
const set = (of: Ty): Ty => ({ kind: "set", of });
const T = (value: string): Target => ({ kind: "text", value });
const E = (scheme: string, locator: string, version: string): Target => ({ kind: "external", scheme, locator, version });
function make(type: Ty, input: unknown): Value {
  const r = makeValue(type, input, new ValueWork());
  assert.ok(r.ok, "a test input");
  return r.value;
}
const lit = (v: Value) => ["literal", v];
const txt = (s: string) => lit(make(text, T(s)));
const pre = (e: unknown, f: unknown) => ["prefix", e, f];
const fld = (e: unknown, s: unknown) => ["field", e, s];
const pairHex = (v: Value) => hex(encodeValuePair(v).bytes);
const shown = (v: Value) => arrayItems(pairHex(v))[1]!;
const BOOL = (b: boolean) => (b ? "f5" : "f4");
/** Run a checked standalone expression on bindings and return its payload hex and meter. */
function evaluate(syntax: unknown, params: readonly ParameterDeclaration[] = [], bindings: readonly [string, Value][] = [], row?: [Ty, Value]) {
  const c = checkExpression(syntax, row?.[0], params);
  assert.ok(c.ok, "checks");
  const meter = new ExpressionWork();
  const r = runExpression(c.expression, row?.[1], bindings, meter);
  assert.ok(r.ok, "runs");
  return { value: shown(r.value), meter };
}
const invalidX = (syntax: unknown, params: readonly ParameterDeclaration[] = [], row?: Ty, m?: string) =>
  assert.deepEqual(checkExpression(syntax, row, params), { ok: false, reason: "invalid-program" }, m);

const at = (k: number) => `invalid-program [["instructions",${k}]]`;
/** Both refusals: the standalone check and the resolved root; they must agree. */
function both(h: string): string {
  const s = refusal(checkProgram(unhex(h)));
  assert.equal(refusal(resolveProgram(unhex(sha(h)), table([h]).lookup)), s, "the resolved root agrees");
  return s;
}

// ---------------------------------------------------------------------------------------------
// §36 static checks

const NUMBER0 = X.literal("01", ar("00", "01"));
/** §36's static table: [edit, program, instruction]. */
const EDITS: readonly (readonly [string, string, number])[] = [
  ...(["Locator", "media", "position", ""] as const).map((s) => [`locator selector ${JSON.stringify(s)}`, series({ parts: PARTS_RECORD({ locator: asset(s) }) }), 0] as const),
  ["locator selector integer 1", series({ parts: PARTS_RECORD({ locator: asset(1) }) }), 0],
  ["the outer version field without its selector", series({ parts: PARTS_RECORD({ version: ar(tx("field"), f1("asset")) }) }), 0],
  ["scheme on an injected External Target", series({ parts: PARTS_RECORD({ scheme: X.field(ar(tx("inject"), "08", f1("asset")), "scheme") }) }), 0],
  ["scheme on Some(row.asset)", series({ parts: PARTS_RECORD({ scheme: X.field(X.some(f1("asset")), "scheme") }) }), 0],
  ["scheme on literal Text lab", series({ parts: PARTS_RECORD({ scheme: X.field(LAB, "scheme") }) }), 0],
  ["scheme on a literal Key", series({ parts: PARTS_RECORD({ scheme: X.field(X.literal("07", bs("00".repeat(32))), "scheme") }) }), 0],
  ["prefix without its second operand", series({ predicate: PREDICATE({ prefix: ar(tx("prefix"), f1("locator")) }) }), 1],
  ["prefix with a third operand", series({ predicate: PREDICATE({ prefix: ar(tx("prefix"), f1("locator"), STEM, STEM) }) }), 1],
  ["the tag Prefix", series({ predicate: PREDICATE({ prefix: ar(tx("Prefix"), f1("locator"), STEM) }) }), 1],
  ["false for the left operand", series({ predicate: PREDICATE({ prefix: PREFIX(FALSE, STEM) }) }), 1],
  ["false for the right operand", series({ predicate: PREDICATE({ prefix: PREFIX(f1("locator"), FALSE) }) }), 1],
  ["None(Text) for the stem", series({ predicate: PREDICATE({ prefix: PREFIX(f1("locator"), X.none(TEXT_T)) }) }), 1],
  ["one operand in the unchosen arm of a constant true if", series({ predicate: PREDICATE({ prefix: X.if(TRUE, FALSE, ar(tx("prefix"), f1("locator"))) }) }), 1],
  ["a spare copy of kept with Number 0 on the right", series({ after: [KEPT({ predicate: PREDICATE({ prefix: PREFIX(f1("locator"), NUMBER0) }) }, "spare")] }), 3],
];

describe("§36: static checks, before execution, standalone and as a resolved root", () => {
  test("each edit gives invalid-program at its instruction; with no rows too", () => {
    for (const [what, h, k] of EDITS) {
      assert.equal(both(h), at(k), what);
      // A run on an empty refs relation never starts: the selection itself refuses.
      assert.throws(() => retain({ ...seriesInputs({ program: h }), args: () => [["refs", valueOf(refsHex([]))], ["stem", valueOf(stemHex(""))]] }), /invalid-program/, what);
    }
  });
  test("a faulty import with the prefixed site: behind the import prefix", () => {
    for (const [what, child, k] of EDITS) {
      const parent = clean(program({
        params: PARAMS, imports: [imp("s", sha(child), iface(PARAMS, [], [port("locators", NAMES_T), port("versions", PARTS_T)]))],
        instructions: [PARTS(), KEPT(), NAMES], outputs: OUTPUTS,
      }));
      const items = new Map([[sha(parent), [unhex(parent)]], [sha(child), [unhex(child)]]]);
      assert.equal(refusal(resolveProgram(unhex(sha(parent)), (pin) => items.get(hex(pin)) ?? [])), `invalid-program [["imports",0],["instructions",${k}]]`, what);
    }
  });
  test("valid controls: the outer version selector locator collapses the two é/A rows in parts; swapped operands accept \"\" and é/A at é/AB", () => {
    const byLocator = series({ parts: PARTS_RECORD({ version: asset("locator") }) });
    assert.equal(both(byLocator), "ok");
    const p = seriesRun({ program: byLocator });
    assert.ok(p.r.outcome.ok);
    const parts = runInstruction(p.r.outcome.run, 0);
    assert.ok(parts.executed && parts.operation !== null);
    // Eight refs, seven parts rows: refs 3 and 4 both give (é/A, lab, é/A).
    assert.equal(parts.operation.resultSize, 7);
    const links = parts.operation.links();
    assert.ok(links.kind === "project");
    assert.deepEqual(links.contributors, [[0], [1], [2], [3, 4], [7], [5], [6]]);
    const kept = runInstruction(p.r.outcome.run, 1);
    assert.ok(kept.executed);
    assert.equal(pairHex(kept.value), ar(PARTS_T, ar(ar(tx(`${E_ACUTE}/A`), tx("lab"), tx(`${E_ACUTE}/A`)))), "versions changes");
    const swapped = series({ predicate: PREDICATE({ prefix: PREFIX(STEM, f1("locator")) }) });
    assert.equal(both(swapped), "ok");
    const s = seriesRun({ program: swapped, stem: `${E_ACUTE}/AB` });
    assert.ok(s.r.outcome.ok);
    const names = runInstruction(s.r.outcome.run, 2);
    assert.ok(names.executed);
    assert.equal(pairHex(names.value), ar(NAMES_T, ar(ar(tx("")), ar(tx(`${E_ACUTE}/A`)))));
    assert.deepEqual(seriesModel(3, `${E_ACUTE}/AB`, { reversed: true }).names.map((n) => n.locator), ["", `${E_ACUTE}/A`]);
  });
});

// ---------------------------------------------------------------------------------------------
// Scalar cases

/** The brief's table: [E, F, result, octets]. */
const SCALARS: readonly (readonly [string, string, boolean, number])[] = [
  ["", "", true, 0], ["", "a", false, 0], ["éclair", "", true, 0], ["éclair", "e", false, 3], ["éclair", "é", true, 4],
  ["é/A", "é/AB", false, 8], ["é/🧪", "é/A", false, 11], ["🧪", "🧫", false, 8], ["🧪", "🧪", true, 8],
];

describe("prefix on scalars", () => {
  test("the table on already checked values: the result, one comparison, one component and the comparison octets alone", () => {
    for (const [e, f, want, octets] of SCALARS) {
      // Literal operands are checked Values: no binding lookup, validation or copy is charged.
      const { value, meter } = evaluate(pre(txt(e), txt(f)));
      assert.equal(value, BOOL(want), `${e} ${f}`);
      const v = meter.values;
      assert.deepEqual([v.comparisons, v.components, v.octets], [1, 1, octets], `${e} ${f}`);
    }
  });
  test("Series checks each scalar pair on its one lab row before and after transport", () => {
    const graph = graphOf(SERIES, []);
    // After a shared supplementary scalar, compare the next pair (4 + 4 + 1 + 2 octets).
    const mismatch = ["🧪a", "🧪é", false, 11] as const;
    for (const [e, f, want, octets] of [...SCALARS, mismatch]) {
      const p = retain({
        ...seriesInputs(),
        args: () => [["refs", valueOf(refsHex([["lab", e, "v1"]]))], ["stem", valueOf(stemHex(f))]],
      });
      assert.ok(p.r.outcome.ok);
      const step = runInstruction(p.r.outcome.run, 1);
      const received = calculationInstruction(calculated(itemsOf(p).basis, graph), 0, 1);
      assert.ok(step.executed && step.operation !== null);
      assert.ok(received.executed && received.operation === "where");
      for (const op of [step.operation, received.run]) {
        const label = JSON.stringify([e, f]);
        const links = op.links();
        assert.ok(links.kind === "where");
        assert.deepEqual(links.decisions, [want], label);
        const m = new ExpressionWork();
        inspectPredicate(op, 0, m);
        // The scheme equality compares "lab" with "lab" before the prefix.
        assert.deepEqual([m.executed, m.values.comparisons, m.values.components, m.values.octets], [9, 2, 2, 6 + octets], label);
      }
    }
  });
  test("the decomposed spelling, embedded NUL, a strict interior substring, no case folding, a supplementary scalar", () => {
    const cases: [string, string, boolean][] = [
      [`${DECOMPOSED}/A`, "e", true], [`${DECOMPOSED}/A`, E_ACUTE, false], [`${E_ACUTE}/A`, "e", false], [`${E_ACUTE}/A`, DECOMPOSED, false],
      ["a\u0000b", "a\u0000", true], ["a", "a\u0000", false], ["a\u0000", "a", true],
      [`${E_ACUTE}/A`, "/A", false], ["abc", "b", false],
      [`${E_ACUTE}/A`, "\u00c9", false], ["lab", "LAB", false],
      [`${FLASK}/A`, FLASK, true], [`${FLASK}/A`, "\ud83e", false],
    ];
    for (const [e, f, want] of cases) {
      // A lone surrogate is no Text: that F cannot be made. Every other case runs.
      if (f === "\ud83e") {
        assert.equal(makeValue(text, T(f)).ok, false);
        continue;
      }
      assert.equal(evaluate(pre(txt(e), txt(f))).value, BOOL(want), JSON.stringify([e, f]));
    }
  });
  test("both operands are checked first, then both must be Text; the result is Bool", () => {
    for (const bad of [lit(make(bool, { kind: "bool", value: false })), lit(make(num, { kind: "number", numerator: 0n, denominator: 1n })),
      ["none", text], ["some", txt("a")], lit(make(ext, E("a", "b", "c"))), ["list", text, []]]) {
      invalidX(pre(bad, txt("a")));
      invalidX(pre(txt("a"), bad));
    }
    for (const bad of [["prefix", txt("a")], ["prefix", txt("a"), txt("a"), txt("a")], ["Prefix", txt("a"), txt("a")], ["prefix"]]) invalidX(bad);
    invalidX(["eq", pre(txt("a"), txt("a")), txt("a")], [], undefined, "a Bool result");
    assert.equal(evaluate(["eq", pre(txt("a"), txt("a")), lit(make(bool, { kind: "bool", value: true }))]).value, "f5");
  });
  test("a Bool on the left and a Bytes selection on the right: both operands check, then the type fault; media is a prefix operand (3.58)", () => {
    // Superseded by slice 3.57 (docs/alg2/3-57-occurrences.md, item 3): occurrence of Texts is a type
    // fault now. Superseded by slice 3.58 (docs/alg2/3-58-bytes.md, item 4): the Bytes selection is
    // a checked Text, so the Bool left is a type fault in an expression and in a rule, a malformed
    // left still fails first, and media itself compares as a prefix operand.
    invalidX(pre(lit(make(bool, { kind: "bool", value: true })), ["occurrence", txt("a"), txt("a")]));
    const media = ["field", lit(make({ kind: "bytes" }, { kind: "bytes", media: "text/plain", contents: new Uint8Array() })), "media"];
    invalidX(pre(lit(make(bool, { kind: "bool", value: true })), media));
    invalidX(pre(["nope"], media));
    assert.deepEqual(checkRule([[[pre(lit(make(bool, { kind: "bool", value: true })), media), "ignore"]], "dispute"], []), { ok: false, reason: "invalid-program" });
    assert.deepEqual(checkRule([[[pre(["not"], media), "ignore"]], "dispute"], []), { ok: false, reason: "invalid-program" });
    assert.ok(checkRule([[[pre(media, txt("text/")), "ignore"]], "dispute"], []).ok);
    assert.equal(evaluate(pre(media, txt("text/"))).value, BOOL(true));
    assert.equal(evaluate(pre(media, txt("text/plain+"))).value, BOOL(false));
  });
});

// ---------------------------------------------------------------------------------------------
// Components

describe("External components", () => {
  const ROW = record(["locator", num], ["scheme", bool], ["source", ext], ["version", text]);
  const rowValue = make(ROW, [["locator", { kind: "number", numerator: 7n, denominator: 1n }], ["scheme", { kind: "bool", value: true }],
    ["source", E("lab", `${E_ACUTE}/A`, "v2")], ["version", T("v9")]]);
  test("a record with homonymous fields of other types keeps each field's own type and position", () => {
    // row.locator is the Number field, row.scheme the Bool, row.version the Text: no scalar selector.
    invalidX(pre(fld(["row"], "locator"), txt("")), [], ROW, "a Number field named locator");
    invalidX(pre(fld(["row"], "scheme"), txt("")), [], ROW, "a Bool field named scheme");
    assert.equal(evaluate(pre(fld(["row"], "version"), txt("v")), [], [], [ROW, rowValue]).value, "f5");
    assert.equal(evaluate(fld(fld(["row"], "source"), "version"), [], [], [ROW, rowValue]).value, tx("v2"));
    assert.equal(evaluate(fld(fld(["row"], "source"), "locator"), [], [], [ROW, rowValue]).value, tx(`${E_ACUTE}/A`));
    assert.equal(evaluate(fld(["row"], "locator"), [], [], [ROW, rowValue]).value, ar("07", "01"));
  });
  test("each selector gives its Text exactly; the empty triple; unknown selectors stay invalid", () => {
    const empty = make(ext, E("", "", ""));
    for (const s of ["scheme", "locator", "version"]) {
      assert.equal(evaluate(fld(lit(empty), s)).value, tx(""));
      assert.equal(evaluate(pre(fld(lit(empty), s), txt(""))).value, "f5");
      assert.equal(evaluate(pre(fld(lit(empty), s), txt("a"))).value, "f4");
    }
    const full = make(ext, E("s", `${DECOMPOSED}/A`, "v1"));
    assert.deepEqual(["scheme", "locator", "version"].map((s) => evaluate(fld(lit(full), s)).value), [tx("s"), tx(`${DECOMPOSED}/A`), tx("v1")]);
    for (const s of ["Scheme", "media", "octets", "ref", "position", "", 0, 1, 2, -0, "0"]) invalidX(fld(lit(full), s), [], undefined, String(s));
  });
  test("Target extraction with case and a local; a Target or Option is not External", () => {
    const params: ParameterDeclaration[] = [["t", "value", target], ["stem", "value", text]];
    const x = ["case", ["extract", 8, ["param", "t"]], lit(make(bool, { kind: "bool", value: false })), "x", pre(fld(["local", "x"], "locator"), ["param", "stem"])];
    const run = (t: Target, stem: string) => evaluate(x, params, [["t", make(target, t)], ["stem", make(text, T(stem))]]).value;
    assert.equal(run(E("lab", `${E_ACUTE}/A`, "v1"), E_ACUTE), "f5");
    assert.equal(run(E("lab", `${E_ACUTE}/A`, "v1"), "e"), "f4");
    assert.equal(run(T(`${E_ACUTE}/A`), ""), "f4", "another variant: the None arm");
    invalidX(fld(["param", "t"], "locator"), params);
    invalidX(fld(["extract", 8, ["param", "t"]], "locator"), params);
  });
});

// ---------------------------------------------------------------------------------------------
// One read per appearance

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

describe("one read of each selector and operand per appearance", () => {
  test("checkExpression, a where predicate and a rule: each appearance reads its operands and selector once", () => {
    const params: ParameterDeclaration[] = [["x", "value", ext], ["stem", "value", text]];
    for (const appearances of [1, 2, 3]) {
      const sel = guarded(["field", ["param", "x"], "locator"], [1, 2], appearances);
      const p = guarded(["prefix", sel.syntax, ["param", "stem"]], [1, 2], appearances);
      const tree = appearances === 1 ? p.syntax : appearances === 2 ? ["and", p.syntax, p.syntax] : ["and", p.syntax, ["or", p.syntax, p.syntax]];
      const c = checkExpression(tree, undefined, params);
      assert.ok(c.ok);
      assert.deepEqual([sel.reads.get(1), sel.reads.get(2), p.reads.get(1), p.reads.get(2)], [appearances, appearances, appearances, appearances]);
    }
    // A where predicate over External rows.
    const sel = guarded(["field", ["field", ["row"], "asset"], "scheme"], [2], 1);
    const p = guarded(["prefix", sel.syntax, ["param", "stem"]], [1, 2], 1);
    assert.ok(checkOperation(["where", ["A"], p.syntax], [["A", "relation", set(record(["asset", ext]))], ["stem", "value", text]]).ok);
    assert.deepEqual([sel.reads.get(2), p.reads.get(1), p.reads.get(2)], [1, 1, 1]);
    // A rule: the syntax pass reads each index once; typing reads its snapshot.
    const rp = guarded(["prefix", ["field", ["field", ["row"], "p"], "role"], ["field", ["param", "x"], "locator"]], [1, 2], 1);
    const rule = [[[["matching", rp.syntax], "ignore"]], "dispute"];
    assert.ok(checkRule(rule, params).ok);
    assert.deepEqual([rp.reads.get(1), rp.reads.get(2)], [1, 1]);
  });
});

// ---------------------------------------------------------------------------------------------
// Rules

describe("prefix in a supplied rule and a program rule, reading a header's profile", () => {
  const headerTy = record(["author", { kind: "key" }], ["authored", { kind: "option", of: { kind: "time" } }], ["generation", num],
    ["lower", { kind: "option", of: { kind: "time" } }], ["profile", text], ["ref", { kind: "ref" }], ["upper", { kind: "option", of: { kind: "time" } }]);
  const pairTy = record(["source", { kind: "ref" }], ["sourceHeader", { kind: "option", of: headerTy }], ["target", { kind: "ref" }]);
  const R = (h: string) => ({ kind: "ref", address: unhex(h) });
  const header = (profile: string) => [["author", { kind: "key", key: new Uint8Array(32) }], ["authored", { kind: "none" }],
    ["generation", { kind: "number", numerator: 2n, denominator: 1n }], ["lower", { kind: "none" }], ["profile", T(profile)], ["ref", R("11".repeat(32))],
    ["upper", { kind: "none" }]];
  const pairOf = (h: unknown) => make(pairTy, [["source", R("11".repeat(32))], ["sourceHeader", h], ["target", R("22".repeat(32))]]);
  const pointerTy = record(["context", { kind: "option", of: text }], ["position", num], ["ref", { kind: "ref" }], ["role", text], ["target", target]);
  const GROUP = [make(pointerTy, [["context", { kind: "none" }], ["position", { kind: "number", numerator: 0n, denominator: 1n }], ["ref", R("11".repeat(32))],
    ["role", T("uses")], ["target", R("22".repeat(32))]])];
  const byProfile = (stem: string) => ["case", ["field", ["row"], "sourceHeader"], lit(make(bool, { kind: "bool", value: false })), "h",
    pre(fld(["local", "h"], "profile"), txt(stem))];
  test("a supplied rule: case on the Option, prefix on the profile; the hidden selection in an unchosen arm still types the pair", () => {
    for (const [stem, h, disposition] of [["preview", { kind: "some", value: header("preview.1") }, "suppress"], ["Preview", { kind: "some", value: header("preview.1") }, "dispute"],
      ["preview", { kind: "none" }, "dispute"], ["", { kind: "some", value: header("") }, "suppress"]] as const) {
      const c = checkRule([[[byProfile(stem), "suppress"]], "dispute"], []);
      assert.ok(c.ok);
      assert.deepEqual(rulePair(c.plan).endpoints, ["sourceHeader"]);
      const b = bindRule(c.plan, []);
      assert.ok(b.ok);
      assert.equal(inspectJudgment(judgeRule(b.rule, pairOf(h), GROUP)).disposition, disposition, `${stem} ${h.kind}`);
    }
    const hidden = ["if", lit(make(bool, { kind: "bool", value: true })), lit(make(bool, { kind: "bool", value: false })), byProfile("preview")];
    const c = checkRule([[[hidden, "suppress"]], "dispute"], []);
    assert.ok(c.ok);
    assert.deepEqual(rulePair(c.plan).endpoints, ["sourceHeader"], "the hidden selection still demands the field");
    const b = bindRule(c.plan, []);
    assert.ok(b.ok);
    assert.equal(inspectJudgment(judgeRule(b.rule, pairOf({ kind: "some", value: header("preview.1") }), GROUP)).disposition, "dispute");
    // Bool for the profile operand is a type fault in a rule too.
    assert.deepEqual(checkRule([[[["case", ["field", ["row"], "sourceHeader"], lit(make(bool, { kind: "bool", value: false })), "h",
      pre(fld(["local", "h"], "generation"), txt("2"))], "suppress"]], "dispute"], []), { ok: false, reason: "invalid-program" });
  });
  test("a program rule (Check of basis §26) with a hidden sourceHeader prefix, and with a chosen one: both check and calculate unchanged", () => {
    const profile = RX.kase(RX.field(RX.row, "sourceHeader"), RX.bool(false), "z", ar(tx("prefix"), RX.field(RX.local("z"), "profile"), RX.text("preview")));
    // CHECK_RULE's tests: [[sourceTest, suppress], [targetTest, dispute]], ignore. Wrap the source test.
    const [tests, fallback] = arrayItems(CHECK_RULE);
    const [first, second] = arrayItems(tests!);
    const [sourceTest] = arrayItems(first!);
    for (const [name, wrapped] of [["hidden", RX.bin("and", sourceTest!, ar(tx("if"), RX.bool(true), RX.bool(true), profile))], ["chosen", RX.bin("and", sourceTest!, profile)]] as const) {
      const rule = ar(ar(ar(wrapped, tx("suppress")), second!), fallback!);
      const prog = checkOf(rule);
      assert.equal(both(prog), "ok", name);
      // Every header has profile preview.1, so the decisions of 777 are those of Check.
      for (const act of [true, false]) assert.equal(stage(checkClaim({ act, digits: "777", program: prog }), graphOf(prog, [])), "pass", `${name} ${act}`);
    }
    const wrong = checkOf(ar(ar(ar(RX.bin("and", sourceTest!, RX.kase(RX.field(RX.row, "sourceHeader"), RX.bool(false), "z",
      ar(tx("prefix"), RX.field(RX.local("z"), "generation"), RX.text("2")))), tx("suppress")), second!), fallback!));
    assert.equal(both(wrong), at(0));
  });
});

// ---------------------------------------------------------------------------------------------
// An order term and a call argument

describe("prefix in an order term and as a call argument", () => {
  test("a list reducer ordered by prefix(tag, stem) desc: true rows first, ties in row order", () => {
    const ROW = record(["item", text], ["tag", text]);
    const params: ParameterDeclaration[] = [["K", "relation", set(record(["key", text]))], ["A", "relation", set(ROW)], ["stem", "value", text]];
    const A = make(set(ROW), [[["item", T("x")], ["tag", T(`${DECOMPOSED}/A`)]], [["item", T("x")], ["tag", T(`${E_ACUTE}/A`)]], [["item", T("x")], ["tag", T(`${E_ACUTE}/${FLASK}`)]]]);
    const K = make(set(record(["key", text])), [[["key", T("x")]]]);
    const item = ["summarize", ["K"], ["A"], ["field", ["row"], "item"], [["l", ["list", ["field", ["row"], "tag"], [[pre(["field", ["row"], "tag"], ["param", "stem"]), "desc"]]]]]];
    const c = checkSummary(item, params);
    assert.ok(c.ok);
    const r = runSummary(c.summary, [["K", K], ["A", A], ["stem", make(text, T(`${E_ACUTE}/`))]]);
    assert.ok(r.ok);
    assert.equal(arrayItems(arrayItems(shown(r.run.result))[0]!)[1], ar(tx(`${E_ACUTE}/A`), tx(`${E_ACUTE}/${FLASK}`), tx(`${DECOMPOSED}/A`)));
  });

  test("in a program order term (Prefer of replay §24): [prefix(value, \"\")] is [true] everywhere; winners stay; inspection on the run and the calculation", () => {
    const term = ar(tx("list"), "00", ar(PREFIX(X.field(X.row, "value"), X.literal(TEXT_T, tx("")))));
    const edited = prefer({ board: BOARD([["winner", FIRST(orderOf([term, "desc"], ...O_TERMS))], ["verdicts", LIST(X.field(X.row, "value"))],
      ["mappings", LIST(X.field(X.row, "mapping"), orderOf())], ["values", COLLECT(X.field(X.row, "value"))], ["count", COUNT]]) });
    assert.equal(both(edited), "ok");
    for (const pref of ["K", "L"] as const) {
      const base = preferRun({ program: PREFER, pref });
      const p = preferRun({ program: edited, pref });
      assert.ok(base.r.outcome.ok && p.r.outcome.ok);
      assert.equal(pairHex(runCandidate(p.r.outcome.run, 0).value), pairHex(runCandidate(base.r.outcome.run, 0).value), "the same winners");
      const fromRun = runInstruction(p.r.outcome.run, 0);
      assert.ok(fromRun.executed && fromRun.summary !== null);
      const calc = calculated(preferItems(p).basis, graphOf(edited, []));
      const c = calculationInstruction(calc, 0, 0);
      assert.ok(c.executed && c.operation === "summarize");
      for (const [where, run] of [["run", fromRun.summary], ["calculation", c.run]] as const) {
        let opened = 0;
        for (let i = 0; i < run.inputSize; i += 1) {
          const ins = inspectOrder(run, i, 0, 0);
          if (ins === null) continue;
          opened += 1;
          assert.deepEqual(ins.site(0), { path: [], kind: "list", items: 1, reached: true, elements: 1 }, `${where} ${i}`);
          assert.equal(shown(ins.collection(0)!), ar("f5"), `${where} ${i}`);
        }
        assert.ok(opened > 0, `${where}: at least one group member`);
      }
    }
  });

  // A child keeping the rows of r when its flags equal [true]; a parent passing [prefix(stem, "é")].
  const ROWS_T = NAMES_T;
  const FLAGS_T = ar("0c", "00");
  const CHILD = clean(program({
    params: [decl.param("r", "relation", ROWS_T), decl.param("flags", "value", FLAGS_T)],
    instructions: [decl.ins("w", ar(tx("where"), opd("r"), X.bin("eq", X.param("flags"), X.literal(FLAGS_T, ar("f5")))))],
    outputs: [decl.out("kept", ROWS_T, opd("w", "rows"))],
  }));
  const CHILD_IFACE = iface([decl.param("r", "relation", ROWS_T), decl.param("flags", "value", FLAGS_T)], [], [port("kept", ROWS_T)]);
  const FLAGS = ar(tx("list"), "00", ar(PREFIX(STEM, X.literal(TEXT_T, tx(E_ACUTE)))));
  const PARENT = clean(program({
    params: PARAMS, imports: [imp("child", sha(CHILD), CHILD_IFACE)],
    instructions: [
      decl.ins("names", ar(tx("project"), opd("refs"), X.record(["locator", asset("locator")]))),
      decl.ins("c", call("child", [arg("r", "relation", opd("names", "rows")), arg("flags", "value", FLAGS)], [], ["kept"])),
    ],
    outputs: [decl.out("kept", ROWS_T, opd("c", "kept"))],
  }));
  test("a call argument: the child keeps rows only when the stem begins with é; inspection on the run and on the calculation", () => {
    const graph = graphOf(PARENT, [CHILD]);
    for (const [stem, keep] of [[`${E_ACUTE}/A`, true], [`${DECOMPOSED}/A`, false], ["", false]] as const) {
      const p = retain({ ...seriesInputs(), selection: () => selectionOf(PARENT, [CHILD]), answers: ["kept"], candidates: [], args: () => [["refs", valueOf(refsHex(refsAt(3)))], ["stem", valueOf(stemHex(stem))]] });
      assert.ok(p.r.outcome.ok, refusal(p.r.outcome));
      const x = itemsOf(p);
      const calc = calculated(x.basis, graph);
      for (const [where, ins] of [["run", runArgumentItems(p.r.outcome.run, 0, 1, 1)], ["calculation", calculationArgumentItems(calc, 0, 1, 1)]] as const) {
        assert.ok(ins !== null, where);
        assert.deepEqual(ins.site(0), { path: [], kind: "list", items: 1, reached: true, elements: 1 }, where);
        assert.equal(shown(ins.collection(0)!), ar(BOOL(keep)), `${where} ${stem}`);
      }
      // The child keeps every distinct locator, or none.
      const rows = refsAt(3).map(([, l]) => l).filter((l, i, all) => all.indexOf(l) === i).sort((a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)));
      const c = calculationInstruction(calc, 0, 1);
      assert.ok(c.executed && c.operation === "call");
      assert.equal(pairHex(c.ports[0]!), ar(ROWS_T, ar(...(keep ? rows : []).map((l) => ar(tx(l))))), `${stem}`);
    }
  });
  test("a call argument draws on no comparison allowance outside Set construction: one comparison, one component", () => {
    const p = retain({ ...seriesInputs(), selection: () => selectionOf(PARENT, [CHILD]), answers: ["kept"], candidates: [], args: () => [["refs", valueOf(refsHex(refsAt(3)))], ["stem", valueOf(stemHex(`${E_ACUTE}/A`))]] });
    assert.ok(p.r.outcome.ok);
    const meter = new ExpressionWork();
    const ins = runArgumentItems(p.r.outcome.run, 0, 1, 1, meter);
    assert.ok(ins !== null);
    // list, prefix, param, literal: 4 occurrences; prefix "é/A" vs "é": one comparison, one component, 4 octets.
    assert.deepEqual([meter.executed, meter.values.comparisons, meter.values.components, meter.values.octets], [4, 1, 1, 4]);
  });
});
import { selectionOf } from "./root-fixture.ts";
import { BOARD, COLLECT, COUNT, FIRST, itemsOf as preferItems, LIST, O_TERMS, orderOf, prefer, PREFER, preferRun } from "./prefer-fixture.ts";

// ---------------------------------------------------------------------------------------------
// Demand and sparse roots

describe("demand: no rows, a skipped arm and a sparse root", () => {
  const argsEntries = (basis: string) => arrayItems(arrayItems(basis)[6]!);
  test("stem used only on a skipped arm stays demanded and belongs in the Basis; with no rows too", () => {
    const skipped = series({ predicate: X.if(FALSE, PREFIX(f1("locator"), STEM), FALSE) });
    for (const refs of [refsAt(3), []]) {
      const p = retain({ ...seriesInputs({ program: skipped }), args: () => [["refs", valueOf(refsHex(refs))], ["stem", valueOf(stemHex(E_ACUTE))]] });
      assert.ok(p.r.outcome.ok);
      const x = itemsOf(p);
      assert.deepEqual(argsEntries(x.basis), [ar("00", refsHex(refs)), ar("01", stemHex(E_ACUTE))]);
      assert.equal(stage(x.basis, graphOf(skipped, [])), "pass");
    }
    // The right operand alone carries stem in Series: losing it would drop stem from the Basis.
    assert.deepEqual(argsEntries(itemsOf(seriesRun()).basis).length, 2);
  });
  test("a sparse root: an unused parameter declared before stem is left out of the Basis and stays unbound in the calculation", () => {
    const params = [PARAMS[0]!, decl.param("spare", "value", "00"), PARAMS[1]!];
    const sparse = series({ params });
    assert.equal(both(sparse), "ok");
    const p = retain({ ...seriesInputs({ program: sparse }), args: () => [["refs", valueOf(refsHex(refsAt(3)))], ["spare", valueOf(ar("00", "f5"))],
      ["stem", valueOf(stemHex(`${E_ACUTE}/A`))]] });
    assert.ok(p.r.outcome.ok, refusal(p.r.outcome));
    const x = itemsOf(p);
    assert.deepEqual(argsEntries(x.basis), [ar("00", refsHex(refsAt(3))), ar("02", stemHex(`${E_ACUTE}/A`))]);
    const calc = calculated(x.basis, graphOf(sparse, []));
    assert.deepEqual(calculationArgument(calc, 0, 1), { present: false });
    const stem = calculationArgument(calc, 0, 2);
    assert.ok(stem.present);
    assert.equal(pairHex(stem.value), stemHex(`${E_ACUTE}/A`));
    const kept = calculationInstruction(calc, 0, 1);
    assert.ok(kept.executed && kept.operation === "where");
    assert.deepEqual(kept.run.links(), { kind: "where", decisions: seriesModel(3, `${E_ACUTE}/A`).decisions, kept: [3, 4] });
    // The same items as Series apart from the pin, the spare argument (Invocation) and its ordinal.
    assert.equal(x.answer, itemsOf(seriesRun()).answer);
  });
});

// ---------------------------------------------------------------------------------------------
// Fresh loads and meter reuse

describe("fresh process loads and meter reuse", () => {
  test("in a fresh process, whichever module loads first, a prefix and a component check and run alike", () => {
    for (const first of ["value", "program", "calculation", "retain", "reproduce"]) {
      const probe = spawnSync(process.execPath, ["--max-old-space-size=1500", "--input-type=module", "-e", `
        import assert from "node:assert/strict";
        const load = name => import(new URL(name + ".ts", ${JSON.stringify(new URL("../src/", import.meta.url))}));
        await load(${JSON.stringify(first)});
        const { checkExpression, runExpression, makeValue, ExpressionWork } = await load("value");
        const ext = makeValue({ kind: "external" }, { kind: "external", scheme: "lab", locator: "\\u00e9/A", version: "v1" });
        const c = checkExpression(["prefix", ["field", ["literal", ext.value], "locator"], ["literal", makeValue({ kind: "text" }, { kind: "text", value: "\\u00e9" }).value]], undefined, []);
        assert.equal(c.ok, true);
        const m = new ExpressionWork();
        const r = runExpression(c.expression, undefined, [], m);
        assert.equal(r.ok, true);
        assert.deepEqual([m.executed, m.values.comparisons, m.values.components, m.values.octets], [4, 1, 1, 4]);
      `], { timeout: 60_000, encoding: "utf8" });
      assert.equal(probe.status, 0, `${first}: ${probe.stderr}`);
    }
  });
  test("one meter reused across runs accumulates exactly the sum of fresh meters", () => {
    const reused = new ExpressionWork();
    let octets = 0;
    for (const [e, f, , n] of SCALARS) {
      const c = checkExpression(pre(txt(e), txt(f)), undefined, []);
      assert.ok(c.ok);
      const r = runExpression(c.expression, undefined, [], reused);
      assert.ok(r.ok);
      octets += n;
    }
    assert.deepEqual([reused.executed, reused.values.comparisons, reused.values.components, reused.values.octets], [3 * SCALARS.length, SCALARS.length, SCALARS.length, octets]);
  });
});
