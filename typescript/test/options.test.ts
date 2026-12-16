// Slice 3.4 (docs/alg2/3-4-target-options.md): Target variants, Options, option cases and local
// references in a checked row expression.
//
// Expected decisions, pairs and invalid edits come from vectors/alg2/relations.md §10 and the
// brief. The keys are the 127 and 63 octets transcribed from vectors/alg2/typed-bytes.md §7. The
// five hex pairs are copied from §10. Every expected count is derived by hand from the brief and
// chapters 07 §1 and 11 §2, with the derivation written next to the assertion. Nothing is read
// back from the witness and then asserted.

import assert from "node:assert/strict";
import { describe, test, type TestContext } from "node:test";
import { ExecutionLimit, type Target } from "../src/assertion.ts";
import {
  CheckedExpression,
  checkExpression,
  compareValues,
  decodeValue,
  decodeValuePair,
  encodeValuePair,
  ExpressionWork,
  expressionType,
  inspectValue,
  makeValue,
  MAX_CHECK_VISITS,
  runExpression,
  Value,
  type Binding,
  type ParameterDeclaration,
  type ValueType,
} from "../src/value.ts";

// ---------------------------------------------------------------------------------------------
// Helpers

type Ty = ValueType;
const bool: Ty = { kind: "bool" };
const num: Ty = { kind: "number" };
const text: Ty = { kind: "text" };
const target: Ty = { kind: "target" };
const option = (of: Ty): Ty => ({ kind: "option", of });
const list = (of: Ty): Ty => ({ kind: "list", of });
const set = (of: Ty): Ty => ({ kind: "set", of });
const record = (...fields: [string, Ty][]): Ty => ({ kind: "record", fields });
const tuple = (...items: Ty[]): Ty => ({ kind: "tuple", items });
const SCALAR_KINDS = ["bool", "number", "text", "bytes", "time", "entity", "ref", "key", "external", "occurrence"] as const;
const scalarType = (code: number): Ty => ({ kind: SCALAR_KINDS[code]! });

const B = (value: boolean): Target => ({ kind: "bool", value });
const N = (numerator: bigint | number, denominator: bigint | number = 1n): Target => ({
  kind: "number",
  numerator: BigInt(numerator),
  denominator: BigInt(denominator),
});
const T = (value: string): Target => ({ kind: "text", value });
const none = { kind: "none" } as const;
const some = (value: unknown) => ({ kind: "some", value });

function make(type: Ty, input: unknown): Value {
  const r = makeValue(type, input);
  assert.ok(r.ok, `makeValue refused ${JSON.stringify(type, (_, v) => (typeof v === "bigint" ? String(v) : v))}`);
  return r.value;
}

const unhex = (s: string): Uint8Array => Uint8Array.from(Buffer.from(s.replace(/\s+/g, ""), "hex"));
const hex = (b: Uint8Array): string => Buffer.from(b).toString("hex");

// Syntax builders: chapter 11 §2 arrays, with a checked Value in place of the literal pair.
type X = unknown[];
const lit = (v: Value): X => ["literal", v];
const row: X = ["row"];
const param = (name: string): X => ["param", name];
const field = (e: unknown, selector: string | number): X => ["field", e, selector];
const rec = (...fields: [string, unknown][]): X => ["record", fields];
const tup = (...items: unknown[]): X => ["tuple", items];
const bin = (tag: string, e: unknown, f: unknown): X => [tag, e, f];
const iff = (c: unknown, t: unknown, f: unknown): X => ["if", c, t, f];
const inject = (tag: unknown, e: unknown): X => ["inject", tag, e];
const is = (tag: unknown, e: unknown): X => ["is", tag, e];
const extract = (tag: unknown, e: unknown): X => ["extract", tag, e];
const noneOf = (t: unknown): X => ["none", t];
const someOf = (e: unknown): X => ["some", e];
const kase = (e: unknown, f: unknown, name: unknown, g: unknown): X => ["case", e, f, name, g];
const local = (name: unknown): X => ["local", name];

const TRUE = make(bool, B(true));
const FALSE = make(bool, B(false));
const txt = (s: string) => lit(make(text, T(s)));

function check(syntax: unknown, rowType: Ty | undefined, params: readonly ParameterDeclaration[], m?: ExpressionWork) {
  return checkExpression(syntax, rowType, params, m);
}
function checked(syntax: unknown, rowType: Ty | undefined, params: readonly ParameterDeclaration[], m?: ExpressionWork): CheckedExpression {
  const r = check(syntax, rowType, params, m);
  assert.ok(r.ok, "expected the expression to check");
  return r.expression;
}
function invalidProgram(syntax: unknown, rowType: Ty | undefined, params: readonly ParameterDeclaration[], message?: string) {
  assert.deepEqual(check(syntax, rowType, params), { ok: false, reason: "invalid-program" }, message);
}
function run(e: CheckedExpression, current: Value | undefined, bindings: readonly Binding[], m?: ExpressionWork): Value {
  const r = runExpression(e, current, bindings, m);
  assert.ok(r.ok, "expected the run to succeed");
  return r.value;
}
/** Check and run an expression with no row and no parameters. */
const evaluate = (e: unknown, m?: ExpressionWork) => run(checked(e, undefined, []), undefined, [], m);
const shown = (v: Value) => inspectValue(v).value;
function same(a: Value, b: Value, message?: string) {
  assert.deepEqual(compareValues(a, b), { ok: true, order: "equal" }, message);
}
function report(t: TestContext, name: string, m: ExpressionWork) {
  t.diagnostic(`${name}: ${JSON.stringify(m.toJSON(), (_, v) => (typeof v === "bigint" ? String(v) : v))}`);
}

// ---------------------------------------------------------------------------------------------
// relations.md §10: did the row match, and was the result Text?

// typed-bytes.md §7, transcribed. The keys are p, m, n in that order.
const PREFIX = "85 70 7268697a6f6d617469632e76616c7565 02 69 707265766965772e31";
const SCHEMA = "82 0d 82 0e 83 82 67 636f6e74657874 82 0b 02 82 66 66696c696e67 02 82 64 726f6c65 02";
const FULL = unhex(`${PREFIX} ${SCHEMA}
  83
  83 80 67 7375626a656374 67 76657264696374
  83 81 65 6275696c64 67 7375626a656374 66 737461747573
  83 81 64 6465736b 67 7375626a656374 67 76657264696374`);
const EMPTY = unhex(`${PREFIX} ${SCHEMA} 80`);
assert.equal(FULL.length, 127);
assert.equal(EMPTY.length, 63);

const mapping = record(["context", option(text)], ["filing", text], ["role", text]);
const ticketRow = record(["ticket", record(["area", option(text)], ["kind", text])], ["result", tuple(text, target)]);
const keysDecl: ParameterDeclaration[] = [["keys", "value", set(mapping)]];

function decoded(bytes: Uint8Array): Value {
  const r = decodeValue(bytes, set(mapping));
  assert.ok(r.ok, "the shared keys decode");
  return r.value;
}
const KEYS = decoded(FULL);
const EMPTY_KEYS = decoded(EMPTY);
const ONLY_M = make(set(mapping), [[["context", some(T("build"))], ["filing", T("subject")], ["role", T("status")]]]);

function toolRow(area: unknown, kind: string, role: string, answer: Target): Value {
  return make(ticketRow, [["result", [T(role), answer]], ["ticket", [["kind", T(kind)], ["area", area]]]]);
}

// The displays of E, written as the nested Option of Text: null is None, [null] is Some(None)
// and [s] is Some(Some(s)).
type Shown = null | [null] | [string];
const toInput = (e: Shown) => (e === null ? none : e[0] === null ? some(none) : some(some(T(e[0]))));
const PAIRS: Record<string, string> = {
  None: "82820b820b0280",
  "Some(None)": "82820b820b028180",
  'Some(Some("ship"))': "82820b820b0281816473686970",
  'Some(Some(""))': "82820b820b02818160",
  'Some(Some("unmapped"))': "82820b820b02818168756e6d6170706564",
};
const pairName = (e: Shown) => (e === null ? "None" : e[0] === null ? "Some(None)" : `Some(Some(${JSON.stringify(e[0])}))`);

// Row, ticket.area, ticket.kind, result[0], result[1], E with p, m, n, D.
const ROWS10: readonly [string, unknown, string, string, Target, Shown, string][] = [
  ["e", some(T("build")), "subject", "status", T("ship"), ["ship"], "ship"],
  ["s", some(T("desk")), "subject", "verdict", B(false), [null], "non-text"],
  ["b", some(T("build")), "subject", "verdict", T("ship"), null, "unmapped"],
  ["t", none, "subject", "verdict", T(""), [""], ""],
  ["r", some(T("build")), "reviewer", "status", T("ship"), null, "unmapped"],
  ["u", some(T("")), "subject", "verdict", T("review"), null, "unmapped"],
  ["e again", some(T("build")), "subject", "status", T("unmapped"), ["unmapped"], "unmapped"],
];

const KEY = rec(
  ["context", field(field(row, "ticket"), "area")],
  ["filing", field(field(row, "ticket"), "kind")],
  ["role", field(field(row, "result"), 0)],
);
const M = bin("member", KEY, param("keys"));
const E = iff(M, someOf(extract(2, field(field(row, "result"), 1))), noneOf(option(text)));
const D = kase(E, txt("unmapped"), "answer", kase(local("answer"), txt("non-text"), "message", local("message")));

describe("relations.md §10: did the row match, and was the result Text?", () => {
  test("M, E and D check 12, 19 and 25 occurrences with types Bool, Option(Option(Text)) and Text", (t) => {
    // E: if (1) + M (12) + some, extract (2) + row.result[1] (3) + none (1) = 19.
    // D: case (1) + E (19) + "unmapped" (1) + inner case, local, "non-text", local (4) = 25.
    const expected: [unknown, number, Ty][] = [[M, 12, bool], [E, 19, option(option(text))], [D, 25, text]];
    for (const [syntax, count, type] of expected) {
      const cm = new ExpressionWork();
      const ce = checked(syntax, ticketRow, keysDecl, cm);
      assert.equal(cm.checked, count);
      assert.deepEqual(expressionType(ce), type);
      if (syntax === D) report(t, "check D", cm);
    }
  });

  test("every row gives the §10 E, pair and display; hits run 18 and 22, misses 14 and 16", (t) => {
    // A hit runs if, M, some, extract and the three-node selection: 1 + 12 + 1 + 1 + 3 = 18.
    // D adds its case, the inner case, the local and one arm: 18 + 4 = 22.
    // A miss runs if, M and none: 14. D adds its case and the "unmapped" literal: 16.
    const e = checked(E, ticketRow, keysDecl);
    const d = checked(D, ticketRow, keysDecl);
    for (const [label, area, kind, role, answer, expected, display] of [...ROWS10].reverse()) {
      const current = toolRow(area, kind, role, answer);
      const em = new ExpressionWork();
      const outE = run(e, current, [["keys", KEYS]], em);
      same(outE, make(option(option(text)), toInput(expected)), label);
      assert.equal(hex(encodeValuePair(outE).bytes), PAIRS[pairName(expected)], label);
      const dm = new ExpressionWork();
      assert.deepEqual(shown(run(d, current, [["keys", KEYS]], dm)), T(display), label);
      assert.equal(em.executed, expected === null ? 14 : 18, `${label} E executed`);
      assert.equal(dm.executed, expected === null ? 16 : 22, `${label} D executed`);
      assert.equal(em.checked + dm.checked, 0, "no rechecking");
      if (label === "e" || label === "b") report(t, `run D on ${label}`, dm);
    }
  });

  test("the display can collide while the typed outcomes stay distinct", () => {
    const e = checked(E, ticketRow, keysDecl);
    const d = checked(D, ticketRow, keysDecl);
    const at = (label: string, answer?: Target) => {
      const r = ROWS10.find((x) => x[0] === label)!;
      const current = toolRow(r[1], r[2], r[3], answer ?? r[4]);
      return { e: run(e, current, [["keys", KEYS]]), d: shown(run(d, current, [["keys", KEYS]])) };
    };
    // "unmapped": a miss (b) and a Text hit (e again) display alike.
    const miss = at("b");
    const hit = at("e again");
    assert.deepEqual(miss.d, hit.d);
    assert.notDeepEqual(compareValues(miss.e, hit.e), { ok: true, order: "equal" });
    // "non-text": a Bool hit (s) and a Text("non-text") hit on the same key display alike.
    const bool = at("s");
    const word = at("s", T("non-text"));
    assert.deepEqual(bool.d, word.d);
    assert.notDeepEqual(compareValues(bool.e, word.e), { ok: true, order: "equal" });
    assert.equal(hex(encodeValuePair(bool.e).bytes), PAIRS["Some(None)"]);
    // "": the Text "" of t is a hit, not a miss.
    assert.deepEqual(at("t").d, T(""));
    assert.equal(hex(encodeValuePair(at("t").e).bytes), PAIRS['Some(Some(""))']);
  });

  test("{m} alone keeps both e answers; the typed empty set gives None for every row", () => {
    const e = checked(E, ticketRow, keysDecl);
    const d = checked(D, ticketRow, keysDecl);
    for (const [label, area, kind, role, answer, expected, display] of ROWS10) {
      const current = toolRow(area, kind, role, answer);
      const isE = label === "e" || label === "e again";
      same(run(e, current, [["keys", ONLY_M]]), make(option(option(text)), toInput(isE ? expected : null)), label);
      assert.deepEqual(shown(run(d, current, [["keys", ONLY_M]])), T(isE ? display : "unmapped"), label);
      assert.equal(hex(encodeValuePair(run(e, current, [["keys", EMPTY_KEYS]])).bytes), PAIRS.None, label);
      assert.deepEqual(shown(run(d, current, [["keys", EMPTY_KEYS]])), T("unmapped"), label);
    }
  });

  test("which binding? (false,true), then (false,false); siblings and a None-arm case may reuse x", () => {
    const pair = (x: unknown, y: unknown) => tup(x, y);
    const which = (inner: unknown) =>
      kase(someOf(lit(FALSE)), pair(lit(TRUE), lit(TRUE)), "x", kase(inner, pair(local("x"), lit(FALSE)), "y", pair(local("x"), local("y"))));
    assert.deepEqual(shown(evaluate(which(someOf(lit(TRUE))))), [B(false), B(true)]);
    assert.deepEqual(shown(evaluate(which(noneOf(bool)))), [B(false), B(false)]);
    const siblings = tup(kase(someOf(lit(TRUE)), lit(FALSE), "x", local("x")), kase(someOf(lit(FALSE)), lit(TRUE), "x", local("x")));
    assert.deepEqual(shown(evaluate(siblings)), [B(true), B(false)]);
    const inNoneArm = kase(noneOf(bool), kase(someOf(lit(TRUE)), lit(FALSE), "x", local("x")), "x", local("x"));
    assert.deepEqual(shown(evaluate(inNoneArm)), B(true));
  });

  test("the eleven independent edits are invalid-program before any run", () => {
    const result1 = field(field(row, "result"), 1);
    const pick = (e: unknown) => iff(M, someOf(extract(2, e)), noneOf(option(text)));
    invalidProgram(pick(field(field(row, "result"), 0)), ticketRow, keysDecl, "row.result[0]");
    invalidProgram(iff(M, someOf(extract(2, inject(2, lit(FALSE)))), noneOf(option(text))), ticketRow, keysDecl, "inject(2,false)");
    invalidProgram(iff(M, extract(2, result1), noneOf(option(text))), ticketRow, keysDecl, "drop the outer some");
    const inner = kase(local("answer"), txt("non-text"), "message", local("message"));
    invalidProgram(kase(local("answer"), txt("unmapped"), "answer", inner), ticketRow, keysDecl, "local(answer) for E");
    invalidProgram(kase(E, txt("unmapped"), "answer", kase(local("answer"), local("message"), "message", local("message"))), ticketRow, keysDecl, "message in the None arm");
    invalidProgram(kase(E, txt("unmapped"), "answer", kase(local("answer"), txt("non-text"), "message", param("message"))), ticketRow, keysDecl, "param(message)");
    invalidProgram(kase(E, txt("unmapped"), "answer", kase(local("answer"), txt("non-text"), "answer", local("answer"))), ticketRow, keysDecl, "rename message to answer");
    invalidProgram(D, ticketRow, [...keysDecl, ["answer", "value", bool]], "an unused parameter answer");
    invalidProgram(kase(E, inner, "answer", txt("x")), ticketRow, keysDecl, "inner case in the outer None arm");
    const tuple = (noneArm: unknown) =>
      kase(someOf(lit(FALSE)), tup(lit(TRUE), lit(TRUE)), "x", kase(someOf(lit(TRUE)), noneArm, "y", tup(local("x"), local("y"))));
    invalidProgram(tuple(txt("x")), undefined, [], "a Text None arm");
    invalidProgram(tuple(kase(someOf(lit(TRUE)), tup(lit(TRUE), lit(TRUE)), "x", tup(lit(TRUE), lit(FALSE)))), undefined, [], "x rebound in the None arm");
    // The unedited forms check, so each refusal is due to its edit.
    checked(D, ticketRow, keysDecl);
    checked(tuple(tup(local("x"), lit(FALSE))), undefined, []);
  });
});

// ---------------------------------------------------------------------------------------------
// Target variants

const OCTETS = new Uint8Array(32).fill(0x2a);
const SCALAR_INPUTS: readonly Target[] = [
  B(false),
  N(-3, 7),
  T(""),
  { kind: "bytes", media: "text/plain", contents: new Uint8Array([1, 2]) },
  { kind: "time", microseconds: -5n },
  { kind: "entity", name: OCTETS },
  { kind: "ref", address: OCTETS },
  { kind: "key", key: OCTETS },
  { kind: "external", scheme: "s", locator: "", version: "v" },
  { kind: "occurrence", address: OCTETS, position: 3n },
];

describe("Target variants", () => {
  test("inject each variant; test and extract it against all ten tags", () => {
    for (let v = 0; v < 10; v += 1) {
      const payload = make(scalarType(v), SCALAR_INPUTS[v]);
      const injected = inject(v, lit(payload));
      const ce = checked(injected, undefined, []);
      assert.deepEqual(expressionType(ce), target);
      const out = run(ce, undefined, []);
      same(out, make(target, SCALAR_INPUTS[v]), `inject ${v} equals the constructed Target`);
      for (let w = 0; w < 10; w += 1) {
        assert.deepEqual(shown(evaluate(is(w, injected))), B(v === w), `is ${w} of ${v}`);
        const ex = checked(extract(w, injected), undefined, []);
        assert.deepEqual(expressionType(ex), option(scalarType(w)));
        const got = run(ex, undefined, []);
        if (v === w) same(got, make(option(scalarType(w)), some(SCALAR_INPUTS[v])), `extract ${w} of ${v}`);
        else same(got, make(option(scalarType(w)), none), `extract ${w} of ${v}`);
      }
    }
  });

  test("Entity, Ref and Key with equal octets stay distinct variants", () => {
    const at = (v: number) => evaluate(inject(v, lit(make(scalarType(v), SCALAR_INPUTS[v]))));
    assert.deepEqual(compareValues(at(5), at(6)), { ok: true, order: "less" });
    assert.deepEqual(compareValues(at(7), at(6)), { ok: true, order: "greater" });
    assert.deepEqual(shown(evaluate(extract(7, inject(6, lit(make(scalarType(6), SCALAR_INPUTS[6])))))), none);
    assert.deepEqual(shown(evaluate(is(5, lit(make(target, SCALAR_INPUTS[7]))))), B(false));
  });

  test("injected Targets equal decoded Targets", () => {
    // 05 §2 pairs written by hand: [10, [2, "ship"]], [10, [0, false]] and [10, [1, -3, 7]].
    const cases: [string, number, Target][] = [
      ["82 0a 82 02 64 73686970", 2, T("ship")],
      ["82 0a 82 00 f4", 0, B(false)],
      ["82 0a 83 01 22 07", 1, N(-3, 7)],
    ];
    for (const [bytes, v, input] of cases) {
      const r = decodeValuePair(unhex(bytes), target);
      assert.ok(r.ok, bytes);
      same(evaluate(inject(v, lit(make(scalarType(v), input)))), r.value, bytes);
      same(evaluate(someOf(lit(make(scalarType(v), input)))), evaluate(extract(v, lit(r.value))), `extract ${bytes}`);
    }
  });

  test("wrong tags, payload types, arities, implicit unwrapping and access through a tag test", () => {
    const tx = lit(make(text, T("x")));
    const tg = lit(make(target, T("x")));
    for (const tag of [-1, 10, 11, 1.5, -0, "2", 2n, NaN, Infinity, null, [2]]) {
      invalidProgram(inject(tag, tx), undefined, [], `inject tag ${String(tag)}`);
      invalidProgram(is(tag, tg), undefined, [], `is tag ${String(tag)}`);
      invalidProgram(extract(tag, tg), undefined, [], `extract tag ${String(tag)}`);
    }
    invalidProgram(inject(0, tx), undefined, [], "Text injected as Bool");
    invalidProgram(inject(2, tg), undefined, [], "a Target injected as Text");
    invalidProgram(inject(2, lit(make(option(text), some(T("x"))))), undefined, [], "an Option injected as Text");
    invalidProgram(is(2, tx), undefined, [], "is on Text");
    invalidProgram(extract(2, lit(make(option(target), some(T("x"))))), undefined, [], "extract through an Option");
    invalidProgram(["inject", 2], undefined, []);
    invalidProgram(["inject", 2, tx, tx], undefined, []);
    invalidProgram(["is", 2], undefined, []);
    invalidProgram(["extract", 2, tg, tg], undefined, []);
    invalidProgram(["none"], undefined, []);
    invalidProgram(["none", bool, bool], undefined, []);
    invalidProgram(["none", { kind: "nope" }], undefined, [], "an invalid type");
    invalidProgram(["none", tx], undefined, [], "an expression, not a type");
    invalidProgram(["some"], undefined, []);
    invalidProgram(["some", tx, tx], undefined, []);
    invalidProgram(["case", lit(make(option(bool), none)), lit(TRUE), "x"], undefined, []);
    invalidProgram(["local"], undefined, []);
    invalidProgram(["local", "x", "y"], undefined, []);
    // No implicit unwrapping or conversion.
    invalidProgram(bin("eq", extract(2, tg), tx), undefined, [], "Option(Text) against Text");
    invalidProgram(bin("eq", tg, tx), undefined, [], "Target against Text");
    invalidProgram(bin("eq", someOf(tx), tx), undefined, [], "Some(Text) against Text");
    invalidProgram(iff(someOf(lit(TRUE)), lit(TRUE), lit(FALSE)), undefined, [], "an Option condition");
    invalidProgram(["not", extract(0, tg)], undefined, [], "negating an extraction");
    invalidProgram(kase(tg, lit(TRUE), "x", lit(FALSE)), undefined, [], "case on a Target");
    invalidProgram(kase(lit(TRUE), lit(TRUE), "x", lit(FALSE)), undefined, [], "case on a Bool");
    invalidProgram(kase(lit(make(list(bool), [])), lit(TRUE), "x", lit(FALSE)), undefined, [], "case on a List");
    // A tag test never changes the static type of its operand.
    invalidProgram(iff(is(2, tg), bin("eq", tg, tx), lit(FALSE)), undefined, [], "a tag test refines nothing");
    invalidProgram(field(tg, "value"), undefined, [], "no field access through a Target");
    invalidProgram(field(someOf(lit(make(record(["a", bool]), [["a", B(true)]]))), "a"), undefined, [], "no field access through Some");
  });

  test("case on the supplied ticket.area distinguishes None (t) from Some(\"\") (u)", () => {
    const area = field(field(row, "ticket"), "area");
    const t = toolRow(none, "subject", "verdict", T("review"));
    const u = toolRow(some(T("")), "subject", "verdict", T("review"));
    const present = checked(kase(area, lit(FALSE), "a", lit(TRUE)), ticketRow, []);
    assert.deepEqual(shown(run(present, t, [])), B(false));
    assert.deepEqual(shown(run(present, u, [])), B(true));
    // The binder may share the field's name. Its payload has type Text, never Option(Text).
    const payload = checked(kase(area, txt("<none>"), "area", local("area")), ticketRow, []);
    assert.deepEqual(expressionType(payload), text);
    assert.deepEqual(shown(run(payload, t, [])), T("<none>"));
    assert.deepEqual(shown(run(payload, u, [])), T(""));
    invalidProgram(kase(area, area, "area", local("area")), ticketRow, [], "Option(Text) against its Text payload");
  });

  test("supplied Options: None, Some(None), Some(false) and Some(\"\") are four outcomes", () => {
    const decl: ParameterDeclaration[] = [["o", "value", option(option(bool))]];
    const ce = checked(
      kase(param("o"), txt("none"), "x", kase(local("x"), txt("some none"), "y", iff(local("y"), txt("true"), txt("false")))),
      undefined,
      decl,
    );
    const cases: [unknown, string][] = [[none, "none"], [some(none), "some none"], [some(some(B(false))), "false"], [some(some(B(true))), "true"]];
    for (const [input, display] of cases) {
      assert.deepEqual(shown(run(ce, undefined, [["o", make(option(option(bool)), input)]])), T(display), display);
    }
    const textual = checked(kase(param("s"), lit(FALSE), "x", lit(TRUE)), undefined, [["s", "value", option(text)]]);
    assert.deepEqual(shown(run(textual, undefined, [["s", make(option(text), some(T("")))]])), B(true));
    assert.deepEqual(shown(run(textual, undefined, [["s", make(option(text), none)]])), B(false));
  });

  test("none and some of an Option type, and some of computed and supplied Targets", () => {
    assert.deepEqual(expressionType(checked(noneOf(option(bool)), undefined, [])), option(option(bool)));
    assert.deepEqual(shown(evaluate(noneOf(option(bool)))), none);
    assert.deepEqual(shown(evaluate(someOf(noneOf(bool)))), some(none));
    assert.deepEqual(shown(evaluate(someOf(someOf(lit(FALSE))))), some(some(B(false))));
    const supplied = make(target, T("x"));
    const ce = checked(tup(someOf(param("t")), someOf(inject(2, txt("x")))), undefined, [["t", "value", target]]);
    const [a, b] = shown(run(ce, undefined, [["t", supplied]])) as unknown[];
    assert.deepEqual(a, some(T("x")));
    assert.deepEqual(b, some(T("x")));
    invalidProgram(bin("eq", noneOf(bool), noneOf(option(bool))), undefined, [], "None of Bool against None of Option(Bool)");
    assert.deepEqual(shown(evaluate(bin("lt", noneOf(bool), someOf(lit(FALSE))))), B(true));
  });
});

// ---------------------------------------------------------------------------------------------
// Nested locals, scope and runs

describe("nested locals", () => {
  const n = (k: number) => lit(make(num, N(k)));

  test("equal and different types; outer references from both inner arms", () => {
    const equal = kase(someOf(n(1)), tup(n(0), n(0)), "x", kase(someOf(n(2)), tup(local("x"), local("x")), "y", tup(local("x"), local("y"))));
    assert.deepEqual(shown(evaluate(equal)), [N(1), N(2)]);
    const p: ParameterDeclaration[] = [["p", "value", option(text)], ["q", "value", option(bool)]];
    const differ = kase(param("p"), txt("-"), "x", kase(param("q"), tup(local("x"), txt("no")), "y", tup(local("x"), iff(local("y"), txt("yes"), txt("no")))));
    invalidProgram(differ, undefined, p, "unlike inner arm types: (Text,Text) and (Text,Text) differ from Text");
    const ce = checked(kase(param("p"), tup(txt("-"), txt("-")), "x", kase(param("q"), tup(local("x"), txt("none")), "y", tup(local("x"), iff(local("y"), txt("yes"), txt("no"))))), undefined, p);
    const at = (pv: unknown, qv: unknown) =>
      shown(run(ce, undefined, [["p", make(option(text), pv)], ["q", make(option(bool), qv)]]));
    assert.deepEqual(at(some(T("a")), none), [T("a"), T("none")], "outer reference from the None arm");
    assert.deepEqual(at(some(T("a")), some(B(true))), [T("a"), T("yes")], "outer reference from the Some arm");
    assert.deepEqual(at(none, some(B(true))), [T("-"), T("-")]);
    // Vary the bindings between runs of one checked expression: runs share no local state.
    assert.deepEqual(at(some(T("b")), some(B(false))), [T("b"), T("no")]);
    assert.deepEqual(at(some(T("")), none), [T(""), T("none")]);
  });

  test("the outer binding reads again after the inner case returns", () => {
    const e = kase(someOf(txt("outer")), tup(txt("-"), txt("-")), "x",
      tup(kase(someOf(txt("inner")), local("x"), "y", local("y")), local("x")));
    assert.deepEqual(shown(evaluate(e)), [T("inner"), T("outer")]);
    const inner = kase(someOf(txt("outer")), tup(txt("-"), txt("-"), txt("-")), "x",
      tup(local("x"), kase(someOf(txt("inner")), local("x"), "y", local("y")), local("x")));
    assert.deepEqual(shown(evaluate(inner)), [T("outer"), T("inner"), T("outer")]);
  });

  test("sibling reuse, field names, and parameter and local references kept apart", () => {
    const r = record(["x", bool]);
    const current = make(r, [["x", B(true)]]);
    const ce = checked(tup(kase(someOf(field(row, "x")), lit(FALSE), "x", local("x")), kase(noneOf(bool), field(row, "x"), "x", local("x"))), r, []);
    assert.deepEqual(shown(run(ce, current, [])), [B(true), B(true)]);
    assert.deepEqual(shown(evaluate(field(kase(someOf(lit(TRUE)), rec(["x", lit(FALSE)]), "x", rec(["x", local("x")])), "x"))), B(true));
    invalidProgram(kase(someOf(lit(TRUE)), lit(FALSE), "x", param("x")), undefined, [], "param(x) does not name a local");
    invalidProgram(local("x"), undefined, [["x", "value", bool]], "local(x) does not name a parameter");
  });

  test("invalid names, parameter collisions and unbound references", () => {
    const o = someOf(lit(TRUE));
    for (const name of ["", 1, null, undefined, "\udc00", ["x"], new String("x")]) {
      invalidProgram(kase(o, lit(FALSE), name, lit(TRUE)), undefined, [], `binder ${String(name)}`);
      invalidProgram(kase(o, lit(FALSE), "x", local(name)), undefined, [], `local ${String(name)}`);
    }
    invalidProgram(kase(o, lit(FALSE), "p", local("p")), undefined, [["p", "value", bool]], "a used value parameter");
    invalidProgram(kase(o, lit(FALSE), "p", lit(TRUE)), undefined, [["p", "value", bool]], "an unused value parameter");
    invalidProgram(kase(o, lit(FALSE), "r", lit(TRUE)), undefined, [["r", "relation", set(record())]], "an unused relation");
    checked(kase(o, lit(FALSE), "R", lit(TRUE)), undefined, [["r", "relation", set(record())]]);
    invalidProgram(local("x"), undefined, [], "no enclosing case");
    invalidProgram(kase(o, local("x"), "x", lit(TRUE)), undefined, [], "the binder in the None arm");
    invalidProgram(kase(o, lit(FALSE), "x", local("X")), undefined, [], "exact equality");
    invalidProgram(kase(o, lit(FALSE), "x", kase(o, lit(FALSE), "y", kase(o, lit(FALSE), "x", lit(TRUE)))), undefined, [], "shadowing two levels up");
    invalidProgram(tup(kase(o, lit(FALSE), "x", lit(TRUE)), local("x")), undefined, [], "a sibling's binder is out of scope");
  });

  test("mutation after checking, cycles, getters read once and host errors", () => {
    const syntax = kase(someOf(lit(TRUE)), lit(FALSE), "x", local("x"));
    const ce = checked(syntax, undefined, []);
    syntax[3] = "y";
    (syntax[4] as unknown[])[1] = "z";
    syntax[0] = "if";
    assert.deepEqual(shown(run(ce, undefined, [])), B(true));
    const cycle: unknown[] = ["case", someOf(lit(TRUE)), lit(FALSE), "x"];
    cycle.push(cycle);
    invalidProgram(cycle, undefined, [], "a case containing itself");
    const someCycle: unknown[] = ["some"];
    someCycle.push(someCycle);
    invalidProgram(someCycle, undefined, []);
    const loop: Record<string, unknown> = { kind: "option" };
    loop.of = loop;
    invalidProgram(noneOf(loop), undefined, [], "a cyclic type in none");
    let reads = 0;
    const counted: unknown[] = ["case", someOf(lit(TRUE)), lit(FALSE), "x", local("x")];
    Object.defineProperty(counted, 3, { get: () => { reads += 1; return "x"; } });
    const twice = tup(counted, counted);
    assert.deepEqual(shown(evaluate(twice)), [B(true), B(true)]);
    assert.equal(reads, 2, "the binder name is read once per appearance");
    const failing: unknown[] = ["local", "x"];
    Object.defineProperty(failing, 1, { get: () => { throw new RangeError("host"); } });
    assert.throws(() => check(kase(someOf(lit(TRUE)), lit(FALSE), "x", failing), undefined, []), RangeError);
    const badType = { kind: "option", get of() { throw new RangeError("host"); } };
    assert.throws(() => check(noneOf(badType), undefined, []), RangeError);
  });

  test("the stopping Number comparison runs only in the chosen arm; a bad binding wins", () => {
    const y = 1n << 8192n;
    const stop = bin("eq", lit(make(num, N(y))), lit(make(num, N(1n, y))));
    assert.deepEqual(shown(evaluate(kase(noneOf(bool), lit(FALSE), "x", stop))), B(false));
    assert.deepEqual(shown(evaluate(kase(someOf(lit(TRUE)), stop, "x", local("x")))), B(true));
    assert.throws(() => evaluate(kase(someOf(lit(TRUE)), lit(FALSE), "x", stop)), ExecutionLimit);
    assert.throws(() => evaluate(kase(noneOf(bool), stop, "x", local("x"))), ExecutionLimit);
    const ce = checked(kase(param("o"), stop, "x", local("x")), undefined, [["o", "value", option(bool)]]);
    assert.throws(() => run(ce, undefined, [["o", make(option(bool), none)]]), ExecutionLimit);
    assert.deepEqual(runExpression(ce, undefined, [["o", make(option(text), none)]]), { ok: false, reason: "invalid-binding" });
    assert.deepEqual(runExpression(ce, undefined, []), { ok: false, reason: "invalid-binding" });
    // Injected and extracted Numbers keep the 3.3 comparison guard.
    const injectedStop = bin("eq", inject(1, lit(make(num, N(y)))), inject(1, lit(make(num, N(1n, y)))));
    assert.throws(() => evaluate(injectedStop), ExecutionLimit);
    assert.throws(() => evaluate(bin("eq", extract(1, inject(1, lit(make(num, N(y))))), someOf(lit(make(num, N(1n, y)))))), ExecutionLimit);
  });

  test("inject and extract of a checked x/(x+1), x = 2^8184, do no reduction or width work", (t) => {
    const x = 1n << 8184n;
    const value = make(num, N(x, x + 1n));
    const e = checked(extract(1, inject(1, lit(value))), undefined, []);
    const m = new ExpressionWork();
    const out = run(e, undefined, [], m);
    report(t, "run extract(inject(x/(x+1)))", m);
    assert.deepEqual(shown(out), some(N(x, x + 1n)));
    assert.equal(m.values.work.fractions, 0, "no fraction reduction");
    assert.equal(m.values.widths, 0, "no width measurement");
    assert.equal(m.values.typeChecks, 0);
    assert.equal(m.executed, 3);
    // Target (1 type + 1 payload) then Option(Number) (2 type + 2 payload).
    assert.equal(m.constructedNodes, 2 + 4);
    const viaParam = checked(someOf(param("v")), undefined, [["v", "value", num]]);
    const pm = new ExpressionWork();
    run(viaParam, undefined, [["v", value]], pm);
    assert.equal(pm.values.work.fractions, 0);
    assert.equal(pm.values.widths, 0);
  });
});

// ---------------------------------------------------------------------------------------------
// Local limits: levels, supplied types and constructed sizes

/** Option applied k times to Bool: k + 1 levels and k + 1 nodes. */
const options = (k: number): Ty => (k === 0 ? bool : option(options(k - 1)));
const bools = (k: number): Ty => tuple(...Array.from({ length: k }, () => bool));

describe("local limits with Options", () => {
  test("the 128-level boundary: none, some and an unchosen arm include the Option wrapper", () => {
    checked(noneOf(options(126)), undefined, []);
    assert.throws(() => check(noneOf(options(127)), undefined, []), ExecutionLimit, "Option(T) of 129 levels");
    checked(someOf(param("p")), undefined, [["p", "value", options(126)]]);
    assert.throws(() => check(someOf(param("p")), undefined, [["p", "value", options(127)]]), ExecutionLimit);
    assert.throws(() => check(iff(lit(FALSE), bin("eq", someOf(param("p")), someOf(param("p"))), lit(TRUE)), undefined, [["p", "value", options(127)]]), ExecutionLimit, "an unchosen if arm");
    assert.throws(() => check(kase(noneOf(bool), lit(TRUE), "x", bin("eq", someOf(param("p")), someOf(param("p")))), undefined, [["p", "value", options(127)]]), ExecutionLimit, "an unchosen case arm");
    assert.throws(() => check(noneOf(options(128)), undefined, []), ExecutionLimit, "a supplied type of 129 levels");
    // 127 nested some of a literal: 128 expression levels and an inferred type of 128 levels.
    let e: unknown = lit(TRUE);
    for (let i = 0; i < 127; i += 1) e = someOf(e);
    assert.deepEqual(expressionType(checked(e, undefined, [])), options(127));
    assert.throws(() => check(someOf(e), undefined, []), ExecutionLimit);
  });

  test("256 supplied tuples of 255 Bools use 65,536 declaration nodes; one unused Bool parameter stops", (t) => {
    // eq(none(T),none(T)) doubled seven times: 2 * 2^7 = 256 supplied T of 256 nodes each.
    let e: unknown = bin("eq", noneOf(bools(255)), noneOf(bools(255)));
    for (let i = 0; i < 7; i += 1) e = bin("and", e, e);
    const m = new ExpressionWork();
    checked(e, undefined, [], m);
    report(t, "256 supplied types", m);
    assert.equal(m.declarationNodes, 65_536);
    assert.equal(m.checked, 3 * 128 + 127);
    // Each Option(T) has 257 nodes. Each equality visits Option, tuple and 255 Bools.
    assert.equal(m.inferredNodes, 256 * 257);
    assert.equal(m.values.typeChecks, 128 * 257);
    assert.throws(() => check(e, undefined, [["unused", "value", bool]]), ExecutionLimit);
    assert.throws(() => check(e, record(), []), ExecutionLimit, "an empty-record current row");
  });

  test("Some or a one-item tuple of a 65,531-flag List(Bool) costs 3 type and 65,533 payload nodes", (t) => {
    const decl: ParameterDeclaration[] = [["p", "value", list(bool)]];
    const flags = (k: number) => make(list(bool), Array.from({ length: k }, () => B(true)));
    for (const [label, syntax] of [["some", someOf(param("p"))], ["tuple", tup(param("p"))]] as const) {
      const ce = checked(syntax, undefined, decl);
      const m = new ExpressionWork();
      run(ce, undefined, [["p", flags(65_531)]], m);
      if (label === "some") report(t, "some of 65,531 flags", m);
      assert.equal(m.constructedNodes, 3 + 65_533, label);
      assert.throws(() => run(ce, undefined, [["p", flags(65_532)]]), ExecutionLimit, label);
    }
  });

  test("an excessive binding count is refused with zero entry reads", () => {
    const ce = checked(someOf(param("p")), undefined, [["p", "value", option(bool)]]);
    let reads = 0;
    const entry = () => { reads += 1; return ["p", make(option(bool), none)]; };
    const bindings: unknown[] = [];
    Object.defineProperty(bindings, 0, { get: entry, enumerable: true });
    Object.defineProperty(bindings, 1, { get: entry, enumerable: true });
    assert.deepEqual(runExpression(ce, undefined, bindings as Binding[]), { ok: false, reason: "invalid-binding" });
    assert.equal(reads, 0);
  });

  test("none of a tuple of 65,533 Bools runs at exactly 65,536 nodes; 65,534 fits the type, then stops", (t) => {
    const fits = new ExpressionWork();
    const ce = checked(noneOf(bools(65_533)), undefined, [], fits);
    assert.equal(fits.declarationNodes, 65_534);
    const m = new ExpressionWork();
    assert.deepEqual(shown(run(ce, undefined, [], m)), none);
    report(t, "none of 65,533 Bools", m);
    assert.equal(m.constructedNodes, 65_536, "65,535 type nodes and one None");
    const big = new ExpressionWork();
    const over = checked(noneOf(bools(65_534)), undefined, [], big);
    assert.equal(big.declarationNodes, 65_535);
    assert.equal(big.inferredNodes, 65_536);
    const om = new ExpressionWork();
    assert.throws(() => run(over, undefined, [], om), ExecutionLimit);
    assert.equal(om.constructedNodes, 0);
  });
});

// ---------------------------------------------------------------------------------------------
// The visit allowance of one check

describe("the visit allowance of one check", () => {
  const decls: ParameterDeclaration[] = [["p", "value", bools(1_023)], ["q", "value", bools(1_023)]];
  let e10: unknown = bin("eq", param("p"), param("q"));
  for (let i = 0; i < 10; i += 1) e10 = bin("and", e10, e10);

  test("1,024 equalities of separate 1,023-Bool tuples spend exactly 1,048,576 visits and fit", (t) => {
    assert.equal(MAX_CHECK_VISITS, 1_048_576);
    const m = new ExpressionWork();
    checked(e10, undefined, decls, m);
    report(t, "1,024 equalities", m);
    // 1,024 equalities of 3 occurrences and 1,023 conjunctions.
    assert.equal(m.checked, 4_095);
    // Each equality visits the tuple root and its 1,023 Bools.
    assert.equal(m.values.typeChecks, 1_024 * 1_024);
  });

  test("one more Bool equality, or a case comparing its arms, stops with exactly that much spent", () => {
    const shared = new ExpressionWork();
    checked(e10, undefined, decls, shared);
    assert.equal(shared.values.typeChecks, 1_048_576);
    for (const extra of [bin("eq", lit(TRUE), lit(TRUE)), kase(noneOf(bool), lit(TRUE), "x", local("x"))]) {
      const m = new ExpressionWork();
      assert.throws(() => check(bin("and", e10, extra), undefined, decls, m), ExecutionLimit);
      assert.equal(m.values.typeChecks, 1_048_576);
      assert.throws(() => check(bin("and", e10, extra), undefined, decls, shared), ExecutionLimit);
    }
    // A shared meter accumulates. Each call starts a fresh allowance, so the fitting check fits again.
    assert.equal(shared.values.typeChecks, 3 * 1_048_576);
    checked(e10, undefined, decls, shared);
    assert.equal(shared.values.typeChecks, 4 * 1_048_576);
  });

  test("structural equality stops before the first child beyond the visit limit", () => {
    // 1,023 full comparisons of 1,025-node types leave one visit for the last root.
    // Use distinct declarations so identity cannot skip the descendants.
    for (const ty of [bools(1_024), record(["v", bools(1_023)]), option(bools(1_023)),
                      list(bools(1_023)), set(bools(1_023))]) {
      const m = new ExpressionWork();
      const params: ParameterDeclaration[] = [["p", "value", ty], ["q", "value", ty]];
      assert.throws(() => check(e10, undefined, params, m), ExecutionLimit, ty.kind);
      assert.equal(m.values.typeChecks, 1_048_576, ty.kind);
    }
  });

  test("membership and if arms use the same visit allowance as equality", () => {
    const flags = lit(make(set(bool), []));
    for (const extra of [bin("member", lit(FALSE), flags), iff(lit(TRUE), lit(FALSE), lit(TRUE))]) {
      const m = new ExpressionWork();
      assert.throws(() => check(bin("and", e10, extra), undefined, decls, m), ExecutionLimit);
      assert.equal(m.values.typeChecks, 1_048_576);
    }
  });

  test("a nested check gets its own allowance", () => {
    for (const meters of ["shared", "separate"] as const) {
      const outer = new ExpressionWork();
      const inner = meters === "shared" ? outer : new ExpressionWork();
      let nested = 0;
      const hook: unknown[] = ["not"];
      Object.defineProperty(hook, 1, {
        get: () => {
          nested += 1;
          checked(e10, undefined, decls, inner);
          return lit(FALSE);
        },
      });
      // The nested check runs before the outer one spends its own 1,048,576 visits.
      checked(bin("and", hook, e10), undefined, decls, outer);
      assert.equal(nested, 1);
      assert.equal(outer.values.typeChecks, meters === "shared" ? 2 * 1_048_576 : 1_048_576, meters);
      assert.equal(inner.values.typeChecks, meters === "shared" ? 2 * 1_048_576 : 1_048_576, meters);
    }
  });

  test("runs and binding checks spend no allowance", () => {
    const ce = checked(e10, undefined, decls);
    const p = make(bools(1_023), Array.from({ length: 1_023 }, () => B(true)));
    for (let i = 0; i < 3; i += 1) {
      const m = new ExpressionWork();
      assert.deepEqual(shown(run(ce, undefined, [["p", p], ["q", p]], m)), B(true));
      // Binding checks compare each declared tuple with the separately built type of p:
      // 1,024 visits per parameter, outside any check allowance.
      assert.equal(m.values.typeChecks, 2 * 1_024);
    }
  });
});

// ---------------------------------------------------------------------------------------------
// The cost of finding active binders

describe("active binder lookups", () => {
  test("126 nested binders and one innermost reference to the outermost: 8,001 name comparisons", (t) => {
    // Binder i (0-based) scans the i binders already active: 0 + 1 + ... + 125 = 7,875.
    // With no parameters the parameter search compares nothing. The reference scans all 126,
    // innermost first, and matches the last: 126. Total 8,001. Each scan is bounded by the
    // expression depth, so at most 127 comparisons per binder or reference.
    const names = Array.from({ length: 126 }, (_, i) => `binder-${String(i).padStart(3, "0")}`);
    let e: unknown = local(names[0]);
    for (let i = 125; i >= 0; i -= 1) e = kase(someOf(lit(TRUE)), lit(FALSE), names[i], e);
    const m = new ExpressionWork();
    const ce = checked(e, undefined, [], m);
    report(t, "126 binders", m);
    assert.equal(m.lookups, 8_001);
    const rm = new ExpressionWork();
    assert.deepEqual(shown(run(ce, undefined, [], rm)), B(true));
    assert.equal(rm.lookups, 0, "a run resolves no names");
    // Two declarations add one comparison to sort them and one to refuse a repeat. A binary
    // search of two names probes both when the binder sorts before both: two per binder.
    const pm = new ExpressionWork();
    checked(e, undefined, [["z1", "value", bool], ["z2", "value", bool]], pm);
    assert.equal(pm.lookups, 8_001 + 1 + 1 + 2 * 126);
  });
});
