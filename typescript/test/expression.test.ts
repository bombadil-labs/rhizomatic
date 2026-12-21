// Slice 3.3 (docs/alg2/3-3-row-keys.md): check a row expression against a schema before any row
// exists, then run it on different rows and different sets of mapping keys.
//
// Expected decisions come from vectors/alg2/relations.md §§8–9 and the brief. The keys are the
// 127 and 63 octets transcribed from vectors/alg2/typed-bytes.md §7. Rows, types and every
// expected count are written by hand from the brief and chapters 07 §1 and 11 §2. Nothing is
// read back from the witness and then asserted.

import assert from "node:assert/strict";
import { describe, test, type TestContext } from "node:test";
import { ExecutionLimit, type Target } from "../src/assertion.ts";
import {
  CheckedExpression,
  checkExpression,
  compareValues,
  decodeValue,
  ExpressionWork,
  expressionType,
  inspectValue,
  makeValue,
  runExpression,
  sameType,
  Value,
  ValueWork,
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
const time: Ty = { kind: "time" };
const key: Ty = { kind: "key" };
const target: Ty = { kind: "target" };
const bytes: Ty = { kind: "bytes" };
const option = (of: Ty): Ty => ({ kind: "option", of });
const list = (of: Ty): Ty => ({ kind: "list", of });
const set = (of: Ty): Ty => ({ kind: "set", of });
const record = (...fields: [string, Ty][]): Ty => ({ kind: "record", fields });
const tuple = (...items: Ty[]): Ty => ({ kind: "tuple", items });

const B = (value: boolean): Target => ({ kind: "bool", value });
const N = (numerator: bigint | number, denominator: bigint | number = 1n): Target => ({
  kind: "number",
  numerator: BigInt(numerator),
  denominator: BigInt(denominator),
});
const T = (value: string): Target => ({ kind: "text", value });
const Time = (microseconds: bigint | number): Target => ({ kind: "time", microseconds: BigInt(microseconds) });
const K = (fill: number): Target => ({ kind: "key", key: new Uint8Array(32).fill(fill) });
const none = { kind: "none" } as const;
const some = (value: unknown) => ({ kind: "some", value });

function make(type: Ty, input: unknown): Value {
  const r = makeValue(type, input);
  assert.ok(r.ok, `makeValue refused ${JSON.stringify(type)}`);
  return r.value;
}

const unhex = (s: string): Uint8Array => Uint8Array.from(Buffer.from(s.replace(/\s+/g, ""), "hex"));

// Syntax builders: chapter 11 §2 arrays, with a checked Value in place of the literal pair.
type X = unknown[];
const lit = (v: Value): X => ["literal", v];
const row: X = ["row"];
const param = (name: string): X => ["param", name];
const field = (e: unknown, selector: string | number): X => ["field", e, selector];
const rec = (...fields: [string, unknown][]): X => ["record", fields];
const tup = (...items: unknown[]): X => ["tuple", items];
const bin = (tag: string, e: unknown, f: unknown): X => [tag, e, f];
const not = (e: unknown): X => ["not", e];
const iff = (c: unknown, t: unknown, f: unknown): X => ["if", c, t, f];

const TRUE = make(bool, B(true));
const FALSE = make(bool, B(false));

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
const invalidBinding = { ok: false, reason: "invalid-binding" } as const;
const shown = (v: Value) => inspectValue(v).value;
function same(a: Value, b: Value, message?: string) {
  assert.deepEqual(compareValues(a, b), { ok: true, order: "equal" }, message);
}

function report(t: TestContext, name: string, m: ExpressionWork) {
  t.diagnostic(`${name}: ${JSON.stringify(m.toJSON(), (_, v) => (typeof v === "bigint" ? String(v) : v))}`);
}

// ---------------------------------------------------------------------------------------------
// relations.md §9: the reader's key test

// typed-bytes.md §7, transcribed. The keys are p, m, n in that order.
const PREFIX = "85 70 7268697a6f6d617469632e76616c7565 02 69 707265766965772e31";
const SCHEMA = "82 0d 82 0e 83 82 67 636f6e74657874 82 0b 02 82 66 66696c696e67 02 82 64 726f6c65 02";
const FULL = unhex(`${PREFIX} ${SCHEMA}
  83
  83 80 67 7375626a656374 67 76657264696374
  83 81 65 6275696c64 67 7375626a656374 66 737461747573
  83 81 64 6465736b 67 7375626a656374 67 76657264696374`);
const EMPTY = unhex(`${PREFIX} ${SCHEMA} 80`);

const mapping = record(["context", option(text)], ["filing", text], ["role", text]);
const ticketRow = record(["ticket", record(["area", option(text)], ["kind", text])], ["result", tuple(text, text)]);

function decoded(bytes: Uint8Array): Value {
  const r = decodeValue(bytes, set(mapping));
  assert.ok(r.ok, "the shared keys decode");
  return r.value;
}

/** One tool row, with its two named fields supplied in the given order. */
function toolRow(area: unknown, kind: string, result: [string, string], reversed = false): Value {
  const ticket: [string, unknown][] = [["area", area], ["kind", T(kind)]];
  const fields: [string, unknown][] = [["ticket", reversed ? ticket.reverse() : ticket], ["result", [T(result[0]), T(result[1])]]];
  return make(ticketRow, reversed ? fields.reverse() : fields);
}

const ROWS = {
  e: [some(T("build")), "subject", ["status", "ship"], "ship"],
  s: [some(T("desk")), "subject", ["verdict", "block"], "block"],
  b: [some(T("build")), "subject", ["verdict", "ship"], "unmapped"],
  t: [none, "subject", ["verdict", "review"], "review"],
  r: [some(T("build")), "reviewer", ["status", "ship"], "unmapped"],
  u: [some(T("")), "subject", ["verdict", "review"], "unmapped"],
} as const;

/** The key built from one row: context = row.ticket.area, filing = row.ticket.kind, role = row.result[0]. */
const KEY = rec(
  ["context", field(field(row, "ticket"), "area")],
  ["filing", field(field(row, "ticket"), "kind")],
  ["role", field(field(row, "result"), 0)],
);
const MEMBERSHIP = bin("member", KEY, param("keys"));
const DECISION = iff(MEMBERSHIP, field(field(row, "result"), 1), lit(make(text, T("unmapped"))));

describe("relations.md §9: build a mapping key from a different schema", () => {
  const keys = decoded(FULL);
  const empty = decoded(EMPTY);
  const decls: ParameterDeclaration[] = [["keys", "value", set(mapping)]];

  test("one checked decision gives the six decisions on the 127-octet keys", (t) => {
    const cm = new ExpressionWork();
    const decision = checked(DECISION, ticketRow, decls, cm);
    report(t, "check decision", cm);
    assert.equal(cm.checked, 17);
    assert.deepEqual(expressionType(decision), text);
    for (const [label, [area, kind, result, expected]] of Object.entries(ROWS)) {
      const rm = new ExpressionWork();
      const out = run(decision, toolRow(area, kind, [...result]), [["keys", keys]], rm);
      assert.deepEqual(shown(out), T(expected), label);
      assert.equal(rm.executed, expected === "unmapped" ? 14 : 16, `${label} executed occurrences`);
      assert.equal(rm.checked, 0, "a run checks no expression");
      if (label === "e" || label === "b") report(t, `run ${label}`, rm);
    }
  });

  test("the membership test checks 12 occurrences, has type Bool and runs all 12", () => {
    const cm = new ExpressionWork();
    const membership = checked(MEMBERSHIP, ticketRow, decls, cm);
    assert.equal(cm.checked, 12);
    assert.deepEqual(expressionType(membership), bool);
    const expected = { e: true, s: true, b: false, t: true, r: false, u: false };
    for (const [label, [area, kind, result]] of Object.entries(ROWS)) {
      const rm = new ExpressionWork();
      const out = run(membership, toolRow(area, kind, [...result]), [["keys", keys]], rm);
      assert.deepEqual(shown(out), B(expected[label as keyof typeof expected]), label);
      assert.equal(rm.executed, 12);
    }
  });

  test("the extracted key is m for e, n for s and p for t, with the mapping type", () => {
    const extract = checked(KEY, ticketRow, decls);
    assert.deepEqual(expressionType(extract), {
      kind: "record",
      fields: [["context", option(text)], ["filing", text], ["role", text]],
    });
    const m = make(mapping, [["context", some(T("build"))], ["filing", T("subject")], ["role", T("status")]]);
    const n = make(mapping, [["role", T("verdict")], ["filing", T("subject")], ["context", some(T("desk"))]]);
    const p = make(mapping, [["filing", T("subject")], ["context", none], ["role", T("verdict")]]);
    const at = (label: keyof typeof ROWS) => {
      const [area, kind, result] = ROWS[label];
      return run(extract, toolRow(area, kind, [...result]), [["keys", keys]]);
    };
    same(at("e"), m);
    same(at("s"), n);
    same(at("t"), p);
    assert.ok(sameType(at("b"), m));
  });

  test("the same expression with {m} alone and with the typed empty set", () => {
    const decision = checked(DECISION, ticketRow, decls);
    const onlyM = make(set(mapping), [[["context", some(T("build"))], ["filing", T("subject")], ["role", T("status")]]]);
    for (const [label, [area, kind, result, expected]] of Object.entries(ROWS)) {
      const row = toolRow(area, kind, [...result]);
      assert.deepEqual(shown(run(decision, row, [["keys", onlyM]])), T(label === "e" ? expected : "unmapped"), label);
      assert.deepEqual(shown(run(decision, row, [["keys", empty]])), T("unmapped"), label);
    }
  });

  test("reversing the visits and permuting fields and declarations changes no decision", () => {
    const permutedRowType = record(["result", tuple(text, text)], ["ticket", record(["kind", text], ["area", option(text)])]);
    const permutedDecls: ParameterDeclaration[] = [
      ["unused", "value", bool],
      ["keys", "value", set(record(["role", text], ["context", option(text)], ["filing", text]))],
      ["Keys", "value", text],
    ];
    const a = checked(DECISION, ticketRow, decls);
    const b = checked(DECISION, permutedRowType, permutedDecls);
    const labels = Object.keys(ROWS) as (keyof typeof ROWS)[];
    for (const label of [...labels].reverse()) {
      const [area, kind, result, expected] = ROWS[label];
      const x = run(a, toolRow(area, kind, [...result], true), [["keys", keys]]);
      const y = run(b, toolRow(area, kind, [...result]), [
        ["Keys", make(text, T("k"))],
        ["keys", keys],
        ["unused", FALSE],
      ]);
      assert.deepEqual(shown(x), T(expected), label);
      same(x, y, label);
    }
  });

  test("with no rows both expressions still have types, Bool and Text", () => {
    assert.deepEqual(expressionType(checked(MEMBERSHIP, ticketRow, decls)), bool);
    assert.deepEqual(expressionType(checked(DECISION, ticketRow, decls)), text);
  });

  test("each independent edit is invalid-program with no rows", () => {
    invalidProgram(DECISION, ticketRow, [["keys", "relation", set(mapping)]], "keys as a relation");
    invalidProgram(
      DECISION,
      ticketRow,
      [["keys", "value", set(record(["context", text], ["filing", text], ["role", text]))]],
      "context of type Text",
    );
    const wholeTicket = iff(
      bin(
        "member",
        rec(
          ["context", field(field(row, "ticket"), "area")],
          ["filing", field(row, "ticket")],
          ["role", field(field(row, "result"), 0)],
        ),
        param("keys"),
      ),
      field(field(row, "result"), 1),
      lit(make(text, T("unmapped"))),
    );
    invalidProgram(wholeTicket, ticketRow, decls, "the whole ticket as filing");
    const textZero = iff(
      bin(
        "member",
        rec(
          ["context", field(field(row, "ticket"), "area")],
          ["filing", field(field(row, "ticket"), "kind")],
          ["role", field(field(row, "result"), "0")],
        ),
        param("keys"),
      ),
      field(field(row, "result"), 1),
      lit(make(text, T("unmapped"))),
    );
    invalidProgram(textZero, ticketRow, decls, 'the Text name "0"');
    invalidProgram(iff(lit(TRUE), field(field(row, "result"), 1), field(field(row, "result"), 2)), ticketRow, decls, "result[2]");
    invalidProgram(iff(lit(TRUE), field(field(row, "result"), 1), field(field(row, "ticket"), "area")), ticketRow, decls, "area arm");
    invalidProgram(iff(KEY, field(field(row, "result"), 1), lit(make(text, T("unmapped")))), ticketRow, decls, "key as condition");
    invalidProgram(field(row, "ticket"), undefined, decls, "ticket without a current row");
  });
});

// ---------------------------------------------------------------------------------------------
// relations.md §8: same data, different parameter declarations

describe("relations.md §8: roster as a value and as a relation", () => {
  const signer = record(["signer", key]);
  const roster = make(set(signer), [[["signer", K(0x4b)]]]);
  const authorRow = record(["author", key]);
  const filter = bin("member", rec(["signer", field(row, "author")]), param("roster"));

  test("declared as a value, membership keeps only K", () => {
    const e = checked(filter, authorRow, [["roster", "value", set(signer)]]);
    const kept = [K(0x4b), K(0x4a)].filter((author) => {
      const out = run(e, make(authorRow, [["author", author]]), [["roster", roster]]);
      return (shown(out) as { value: boolean }).value;
    });
    assert.deepEqual(kept, [K(0x4b)]);
  });

  test("declared as a relation, membership is invalid-program", () => {
    invalidProgram(filter, authorRow, [["roster", "relation", set(signer)]]);
  });
});

// ---------------------------------------------------------------------------------------------
// Each form

describe("forms", () => {
  const two: ParameterDeclaration[] = [["a", "value", num], ["b", "value", num]];

  test("six comparisons for less, equal and greater", () => {
    const expected: Record<string, [boolean, boolean, boolean]> = {
      eq: [false, true, false],
      ne: [true, false, true],
      lt: [true, false, false],
      le: [true, true, false],
      gt: [false, false, true],
      ge: [false, true, true],
    };
    const pairs: [Target, Target][] = [[N(1, 3), N(1, 2)], [N(3, 10), N(3, 10)], [N(-3), N(-7, 2)]];
    for (const [tag, outcomes] of Object.entries(expected)) {
      const e = checked(bin(tag, param("a"), param("b")), undefined, two);
      pairs.forEach(([a, b], i) => {
        const out = run(e, undefined, [["a", make(num, a)], ["b", make(num, b)]]);
        assert.deepEqual(shown(out), B(outcomes[i]!), `${tag} case ${i}`);
      });
    }
  });

  test("comparison needs one whole type: Target versus Text, scalar kinds, empty sets", () => {
    const targetX = make(target, T("x"));
    const textX = make(text, T("x"));
    invalidProgram(bin("eq", lit(targetX), lit(textX)), undefined, []);
    invalidProgram(bin("eq", lit(make(time, Time(1))), lit(make(num, N(1)))), undefined, []);
    invalidProgram(bin("eq", lit(make(set(text), [])), lit(make(set(num), []))), undefined, []);
    const e = checked(bin("eq", lit(make(set(text), [])), lit(make(set(text), []))), undefined, []);
    assert.deepEqual(shown(run(e, undefined, [])), B(true));
    const tg = checked(bin("lt", lit(make(target, N(5))), lit(targetX)), undefined, []);
    assert.deepEqual(shown(run(tg, undefined, [])), B(true), "variant number precedes text");
  });

  test("membership of nested sets and of exact rationals", () => {
    const inner = set(num);
    const outer = make(set(inner), [[N(1)], [N(1, 3), N(2)], []]);
    const e = checked(bin("member", param("x"), lit(outer)), undefined, [["x", "value", inner]]);
    assert.deepEqual(shown(run(e, undefined, [["x", make(inner, [N(2), N(1, 3)])]])), B(true));
    assert.deepEqual(shown(run(e, undefined, [["x", make(inner, [])]])), B(true));
    assert.deepEqual(shown(run(e, undefined, [["x", make(inner, [N(1, 3)])]])), B(false));
    invalidProgram(bin("member", param("x"), lit(outer)), undefined, [["x", "value", num]]);
    invalidProgram(bin("member", param("x"), param("x")), undefined, [["x", "value", inner]]);
  });

  test('records with "" and __proto__ names, the empty record and field access', () => {
    const e = rec(["", lit(TRUE)], ["__proto__", lit(make(text, T("p")))]);
    const r = checked(e, undefined, []);
    assert.deepEqual(expressionType(r), record(["", bool], ["__proto__", text]));
    assert.deepEqual(shown(run(r, undefined, [])), [["", B(true)], ["__proto__", T("p")]]);
    assert.deepEqual(shown(run(checked(field(e, "__proto__"), undefined, []), undefined, [])), T("p"));
    assert.deepEqual(shown(run(checked(field(e, ""), undefined, []), undefined, [])), B(true));
    const emptyRec = checked(rec(), undefined, []);
    assert.deepEqual(expressionType(emptyRec), record());
    assert.deepEqual(shown(run(emptyRec, undefined, [])), []);
    invalidProgram(field(rec(), ""), undefined, [], "a field of the empty record");
    invalidProgram(field(e, "missing"), undefined, [], "a missing field");
    invalidProgram(rec(["b", lit(TRUE)], ["a", lit(TRUE)]), undefined, [], "descending fields");
    invalidProgram(rec(["a", lit(TRUE)], ["a", lit(TRUE)]), undefined, [], "duplicate fields");
    invalidProgram(rec(["\ud800", lit(TRUE)]), undefined, [], "an unpaired surrogate");
    invalidProgram(rec(["é", lit(TRUE)], ["z", lit(TRUE)]), undefined, [], "UTF-8 order puts é after z");
    checked(rec(["z", lit(TRUE)], ["é", lit(TRUE)]), undefined, []);
  });

  test("tuple positions 2 and 10, zero distinct from \"0\", and positional order", () => {
    const items = (two: number, ten: number) => Array.from({ length: 11 }, (_, i) => lit(make(num, N(i === 2 ? two : i === 10 ? ten : 0))));
    const left = tup(...items(1, 9));
    const right = tup(...items(2, 0));
    assert.deepEqual(shown(run(checked(field(left, 2), undefined, []), undefined, [])), N(1));
    assert.deepEqual(shown(run(checked(field(left, 10), undefined, []), undefined, [])), N(9));
    assert.deepEqual(shown(run(checked(bin("lt", left, right), undefined, []), undefined, [])), B(true), "position 2 decides");
    invalidProgram(field(left, 11), undefined, []);
    invalidProgram(field(left, "2"), undefined, []);
    invalidProgram(field(left, -1), undefined, []);
    invalidProgram(field(left, -0), undefined, []);
    invalidProgram(field(left, 1.5), undefined, []);
    invalidProgram(["field", left, 2n], undefined, []);
    invalidProgram(tup(), undefined, [], "an empty tuple constructor");
    invalidProgram(field(rec(["0", lit(TRUE)]), 0), undefined, [], "position 0 on a record");
    assert.deepEqual(shown(run(checked(field(rec(["0", lit(TRUE)]), "0"), undefined, []), undefined, [])), B(true));
  });

  test("no access through Option or Target; Bytes gives media and octets (3.58); External gives Text (3.56); Occurrence gives ref and position (3.57)", () => {
    invalidProgram(field(lit(make(option(record(["a", bool])), some([["a", B(true)]]))), "a"), undefined, []);
    invalidProgram(field(lit(make(target, T("x"))), "value"), undefined, []);
    invalidProgram(field(lit(make(text, T("x"))), "value"), undefined, []);
    const media = make(bytes, { kind: "bytes", media: "text/plain", contents: new Uint8Array() });
    // Superseded stop (docs/alg2/3-58-bytes.md, item 4): media gives the Text and octets the empty
    // List(Number) of empty contents; contents, positions and other spellings stay invalid.
    assert.deepEqual(shown(run(checked(field(lit(media), "media"), undefined, []), undefined, [])), T("text/plain"));
    const octets = checked(field(lit(media), "octets"), undefined, []);
    assert.deepEqual(expressionType(octets), list(num));
    assert.deepEqual(shown(run(octets, undefined, [])), []);
    for (const bad of ["contents", "Media", "kind", "", 0, 1]) invalidProgram(field(lit(media), bad), undefined, [], String(bad));
    const ext = make({ kind: "external" }, { kind: "external", scheme: "s", locator: "l", version: "v" });
    // Superseded stop (docs/alg2/3-56-reference-prefixes.md, item 4): each exact selector now gives
    // its own Text component; other spellings stay invalid.
    for (const [name, want] of [["scheme", "s"], ["locator", "l"], ["version", "v"]] as const) {
      assert.deepEqual(shown(run(checked(field(lit(ext), name), undefined, []), undefined, [])), T(want), name);
    }
    for (const bad of ["Version", "media", "position", "", 2]) invalidProgram(field(lit(ext), bad), undefined, [], String(bad));
    // Superseded stop (docs/alg2/3-57-occurrences.md, item 3): ref gives the Ref and position the
    // exact Number; the host spelling address and other spellings stay invalid.
    const occ = make({ kind: "occurrence" }, { kind: "occurrence", address: new Uint8Array(32), position: 0n });
    assert.deepEqual(shown(run(checked(field(lit(occ), "position"), undefined, []), undefined, [])), N(0));
    assert.deepEqual(shown(run(checked(field(lit(occ), "ref"), undefined, []), undefined, [])), { kind: "ref", address: new Uint8Array(32) });
    for (const bad of ["address", "kind", "Ref", "index", 0, 1]) invalidProgram(field(lit(occ), bad), undefined, [], String(bad));
  });

  test("not, and, or and if need Bool and identical arm types", () => {
    const ev = (e: unknown) => shown(run(checked(e, undefined, []), undefined, []));
    assert.deepEqual(ev(not(lit(FALSE))), B(true));
    assert.deepEqual(ev(bin("and", lit(TRUE), lit(FALSE))), B(false));
    assert.deepEqual(ev(bin("and", lit(TRUE), lit(TRUE))), B(true));
    assert.deepEqual(ev(bin("or", lit(FALSE), lit(TRUE))), B(true));
    assert.deepEqual(ev(bin("or", lit(FALSE), lit(FALSE))), B(false));
    assert.deepEqual(ev(iff(lit(FALSE), lit(make(num, N(1))), lit(make(num, N(2))))), N(2));
    const t = make(text, T("t"));
    invalidProgram(not(lit(t)), undefined, []);
    invalidProgram(bin("and", lit(TRUE), lit(t)), undefined, [], "a bad last operand");
    invalidProgram(bin("or", lit(t), lit(TRUE)), undefined, []);
    invalidProgram(iff(lit(t), lit(TRUE), lit(TRUE)), undefined, []);
    invalidProgram(iff(lit(TRUE), lit(TRUE), lit(t)), undefined, [], "unlike arms");
    invalidProgram(iff(lit(TRUE), lit(make(set(text), [])), lit(make(set(num), []))), undefined, [], "unlike empty sets");
    invalidProgram(bin("eq", lit(TRUE), ["nope"]), undefined, [], "a bad last operand");
  });

  test("malformed trees, unknown and correction-only tags, and the formerly deferred Bytes selections", () => {
    invalidProgram([], undefined, []);
    invalidProgram("row", undefined, []);
    invalidProgram(["row", 1], ticketRow, []);
    invalidProgram(["not", lit(TRUE), lit(TRUE)], undefined, []);
    invalidProgram(["literal"], undefined, []);
    invalidProgram(["literal", [bool, true]], undefined, [], "a literal pair, not a checked Value");
    invalidProgram(["literal", () => TRUE], undefined, [], "a callback is never an expression");
    invalidProgram(() => lit(TRUE), undefined, []);
    invalidProgram(["param", 1], undefined, [["1", "value", bool]]);
    invalidProgram(["param", "absent"], undefined, [["present", "value", bool]]);
    invalidProgram(["record", [["a"]]], undefined, []);
    invalidProgram(["record", [[1, lit(TRUE)]]], undefined, []);
    invalidProgram(["read", "slot", "body", row], ticketRow, [], "an attempted read");
    invalidProgram(["values", record(), []], undefined, [], "an instruction tag");
    invalidProgram(["local", "x"], undefined, [["x", "value", bool]], "no enclosing option case");
    for (const tag of ["matching", "pointer"]) invalidProgram([tag, lit(TRUE)], ticketRow, [], tag);
    for (const tag of ["exists", "correlate"]) invalidProgram([tag, "a", row, row, lit(TRUE)], ticketRow, [], tag);
    // Slice 3.52 (docs/alg2/3-52-collection-items.md) checks the List and Set constructors.
    assert.ok(check(["list", bool, []], undefined, []).ok);
    assert.ok(check(["set", bool, []], undefined, []).ok);
    // Superseded stop (docs/alg2/3-57-occurrences.md, item 3): no expression tag stays deferred. Bool
    // operands of occurrence are a type fault; a Ref and a Number form an Option(Occurrence).
    invalidProgram(["occurrence", lit(TRUE), lit(TRUE)], undefined, [], "occurrence of Bool operands");
    const formed = checked(["occurrence", lit(make({ kind: "ref" }, { kind: "ref", address: new Uint8Array(32) })), lit(make(num, N(2)))], undefined, []);
    assert.deepEqual(expressionType(formed), option({ kind: "occurrence" }));
    const media = lit(make(bytes, { kind: "bytes", media: "text/plain", contents: new Uint8Array() }));
    // Superseded stop (docs/alg2/3-56-reference-prefixes.md, item 4): "ab" starts with "a"; Bool
    // operands are now a type fault.
    assert.deepEqual(shown(run(checked(["prefix", lit(make(text, T("ab"))), lit(make(text, T("a")))], undefined, []), undefined, [])), B(true));
    invalidProgram(["prefix", lit(TRUE), lit(TRUE)], undefined, [], "prefix of Bool operands");
    // Slice 3.12 implements mul (docs/alg2/3-12-product.md) and slice 3.13 add, sub and div
    // (docs/alg2/3-13-sensors.md). A Bool operand is now a type fault for all four.
    for (const tag of ["mul", "add", "sub", "div"]) invalidProgram([tag, lit(TRUE), lit(TRUE)], undefined, [], `${tag} of Bool operands`);
    // Superseded stop (docs/alg2/3-58-bytes.md, item 4): no scalar component stays deferred either.
    // The nested selection now runs: "text/plain" is not "t". The first fault still decides, and a
    // Bytes selection compared with Bool is a type fault after both operands check.
    assert.deepEqual(shown(run(checked(not(bin("eq", field(media, "media"), lit(make(text, T("t"))))), undefined, []), undefined, [])), B(true), "nested");
    invalidProgram(bin("and", ["nope"], bin("eq", field(media, "media"), lit(make(text, T("t"))))), undefined, [], "the first fault decides");
    invalidProgram(bin("eq", field(media, "octets"), lit(TRUE)), undefined, [], "List(Number) against Bool");
    invalidProgram(bin("eq", field(media, "media"), field(media, "nope")), undefined, [], "a later bad selector");
  });

  test("shared subexpressions are legal; cycles are invalid-program", () => {
    const shared = not(lit(TRUE));
    assert.deepEqual(shown(run(checked(bin("or", shared, shared), undefined, []), undefined, [])), B(false));
    const cycle: unknown[] = ["not"];
    cycle.push(cycle);
    invalidProgram(cycle, undefined, []);
    const fields: unknown[] = [];
    const viaRecord: unknown[] = ["record", fields];
    fields.push(["a", viaRecord]);
    invalidProgram(viaRecord, undefined, []);
    const loop: Record<string, unknown> = { kind: "option" };
    loop.of = loop;
    invalidProgram(lit(TRUE), loop as Ty, [], "a cyclic row type");
    invalidProgram(lit(TRUE), undefined, [["x", "value", loop as Ty]], "a cyclic parameter type");
  });
});

// ---------------------------------------------------------------------------------------------
// Declarations and bindings

describe("declarations and bindings", () => {
  test("declarations: distinct nonempty names, kinds, relation types and the row type", () => {
    invalidProgram(lit(TRUE), undefined, [["", "value", bool]], "an empty name");
    invalidProgram(lit(TRUE), undefined, [["a", "value", bool], ["a", "value", num]], "a repeated name");
    invalidProgram(lit(TRUE), undefined, [["a", "constant" as "value", bool]], "an unknown kind");
    invalidProgram(lit(TRUE), undefined, [["a", "value", { kind: "nope" } as unknown as Ty]], "an invalid type");
    invalidProgram(lit(TRUE), undefined, [["a", "value"] as unknown as ParameterDeclaration], "a short declaration");
    invalidProgram(lit(TRUE), undefined, "a" as unknown as ParameterDeclaration[], "not a sequence");
    invalidProgram(lit(TRUE), undefined, [["\udc00", "value", bool]], "an unpaired surrogate");
    invalidProgram(lit(TRUE), undefined, [["r", "relation", set(text)]], "a relation of scalars");
    invalidProgram(lit(TRUE), undefined, [["r", "relation", record(["a", bool])]], "a relation that is not a set");
    checked(lit(TRUE), undefined, [["r", "relation", set(tuple(text, text))]]);
    checked(lit(TRUE), undefined, [["r", "relation", set(record())]]);
    checked(lit(TRUE), tuple(text, text), []);
    invalidProgram(lit(TRUE), text, [], "a scalar row type");
    invalidProgram(lit(TRUE), set(record(["a", bool])), [], "a set row type");
    invalidProgram(param("r"), undefined, [["r", "relation", set(record(["a", bool]))]], "a relation in an expression");
  });

  test("a relation of tuples is bound as a whole Set", () => {
    const rel = set(tuple(text, text));
    const e = checked(lit(TRUE), undefined, [["r", "relation", rel]]);
    assert.deepEqual(shown(run(e, undefined, [["r", make(rel, [[T("a"), T("b")]])]])), B(true));
    assert.deepEqual(runExpression(e, undefined, []), invalidBinding, "a missing set never means empty");
    assert.deepEqual(runExpression(e, undefined, [["r", make(set(record(["a", text])), [])]]), invalidBinding);
  });

  test("missing, duplicate, extra, malformed and mistyped bindings, used or not", () => {
    const decls: ParameterDeclaration[] = [["x", "value", num], ["unused", "value", set(text)]];
    const e = checked(param("x"), undefined, decls);
    const x = make(num, N(1));
    const u = make(set(text), []);
    assert.deepEqual(shown(run(e, undefined, [["unused", u], ["x", x]])), N(1));
    const cases: [string, unknown[]][] = [
      ["missing used", [["unused", u]]],
      ["missing unused", [["x", x]]],
      ["duplicate", [["x", x], ["x", x]]],
      ["extra", [["x", x], ["unused", u], ["y", x]]],
      ["extra in place of one", [["x", x], ["y", u]]],
      ["mistyped used", [["x", make(text, T("1"))], ["unused", u]]],
      ["mistyped unused", [["x", x], ["unused", make(set(num), [])]]],
      ["malformed entry", [["x", x], ["unused"]]],
      ["name not Text", [["x", x], [7, u]]],
    ];
    for (const [label, bindings] of cases) {
      assert.deepEqual(runExpression(e, undefined, bindings as Binding[]), invalidBinding, label);
    }
  });

  test("missing, mistyped and extra current rows", () => {
    const r = record(["a", bool]);
    const e = checked(field(row, "a"), r, []);
    assert.deepEqual(shown(run(e, make(r, [["a", B(true)]]), [])), B(true));
    assert.deepEqual(runExpression(e, undefined, []), invalidBinding, "missing");
    assert.deepEqual(runExpression(e, make(record(["a", num]), [["a", N(1)]]), []), invalidBinding, "mistyped");
    assert.deepEqual(runExpression(e, make(record(["a", bool], ["b", bool]), [["a", B(true)], ["b", B(true)]]), []), invalidBinding);
    const noRow = checked(lit(TRUE), undefined, []);
    assert.deepEqual(runExpression(noRow, make(r, [["a", B(true)]]), []), invalidBinding, "extra");
  });

  test("forged handles are TypeError; host errors propagate", () => {
    const e = checked(lit(TRUE), undefined, [["x", "value", bool]]);
    const forgedExpression = Object.create(CheckedExpression.prototype) as CheckedExpression;
    assert.throws(() => runExpression(forgedExpression, undefined, []), TypeError);
    assert.throws(() => expressionType(forgedExpression), TypeError);
    const forgedValue = Object.create(Value.prototype) as Value;
    assert.throws(() => check(lit(forgedValue), undefined, []), TypeError);
    assert.throws(() => runExpression(e, undefined, [["x", forgedValue]]), TypeError);
    assert.throws(() => runExpression(e, undefined, [["x", { kind: "bool", value: true } as unknown as Value]]), TypeError);
    assert.throws(() => runExpression(e, forgedValue, [["x", TRUE]]), TypeError);
    assert.throws(() => runExpression(e, undefined, "x" as unknown as Binding[]), TypeError);
    assert.throws(() => check(lit(TRUE), undefined, [], {} as ExpressionWork), TypeError);
    class Boom extends Error {}
    const hostile = new Proxy(["not", lit(TRUE)], {
      get(target, property, receiver) {
        if (property === "1") throw new Boom();
        return Reflect.get(target, property, receiver);
      },
    });
    assert.throws(() => check(hostile, undefined, []), Boom);
    const hostileBindings = new Proxy([["x", TRUE]], {
      get(target, property, receiver) {
        if (property === "0") throw new Boom();
        return Reflect.get(target, property, receiver);
      },
    });
    assert.throws(() => runExpression(e, undefined, hostileBindings as unknown as Binding[]), Boom);
  });

  test("a supplied count must be a nonnegative safe integer before traversal", () => {
    const plain = checked(lit(TRUE), undefined, []);
    for (const length of [-1, NaN, 0.5, "0", {}, null]) {
      const malformed = new Proxy([], {
        get(_, key) {
          if (key === "length") return length;
          throw new Error("read a child of a malformed sequence");
        },
      });
      invalidProgram(["tuple", malformed], undefined, []);
      invalidProgram(["record", malformed], undefined, []);
      invalidProgram(lit(TRUE), undefined, malformed);
      assert.deepEqual(runExpression(plain, undefined, malformed), invalidBinding);
    }
  });

  test("meter accessors cannot change syntax or bindings during a check or a run", () => {
    const meter = new ExpressionWork();
    const values = meter.values;
    const args: Binding[] = [["x", TRUE]];
    const syntax = bin("eq", param("x"), lit(TRUE));
    const plan = checked(syntax, undefined, [["x", "value", bool]]);
    let reads = 0;
    Object.defineProperty(meter, "values", {
      get() {
        reads++;
        syntax[0] = "ne";
        args[0] = ["x", FALSE];
        return values;
      },
    });
    assert.deepEqual(shown(run(plan, undefined, args, meter)), B(true));
    const again = checked(syntax, undefined, [["x", "value", bool]], meter);
    assert.deepEqual(shown(run(again, undefined, [["x", TRUE]], meter)), B(true));
    assert.equal(reads, 0);
    assert.equal(values.comparisons, 2);
  });

  test("mutation after checking and after running changes nothing", () => {
    const fields: [string, Ty][] = [["a", num], ["b", text]];
    const rowType: Ty = { kind: "record", fields };
    const declType: Ty = { kind: "set", of: num };
    const decls: ParameterDeclaration[] = [["s", "value", declType]];
    const syntax = bin("member", field(row, "a"), param("s"));
    const e = checked(syntax, rowType, decls);
    // Mutate the syntax, the declarations and the declared types after checking.
    (syntax[1] as unknown[])[2] = "b";
    syntax[0] = "eq";
    fields[0] = ["a", text];
    (declType as { of: Ty }).of = text;
    (decls[0] as unknown as unknown[])[0] = "t";
    const inspected = expressionType(e) as { kind: string };
    inspected.kind = "text";
    assert.deepEqual(expressionType(e), bool);
    const r = make(record(["a", num], ["b", text]), [["a", N(2)], ["b", T("x")]]);
    const s = make(set(num), [N(1), N(2)]);
    const bindings: [string, Value][] = [["s", s]];
    const first = run(e, r, bindings);
    assert.deepEqual(shown(first), B(true));
    bindings[0] = ["s", make(set(num), [])];
    bindings.push(["t", TRUE]);
    assert.deepEqual(shown(first), B(true));
    assert.deepEqual(shown(run(e, r, [["s", s]])), B(true));
    const result = run(checked(tup(row, row), record(["a", num], ["b", text]), []), r, []);
    const copy = inspectValue(result).value as unknown[];
    copy.length = 0;
    assert.equal((inspectValue(result).value as unknown[]).length, 2);
  });
});

// ---------------------------------------------------------------------------------------------
// Evaluation order, stops and work

describe("evaluation order, stops and bounded work", () => {
  const y = 1n << 8192n;
  const E = bin("eq", lit(make(num, N(y))), lit(make(num, N(1n, y))));
  const decls: ParameterDeclaration[] = [["p", "value", bool]];
  const bound: Binding[] = [["p", TRUE]];

  test("running E stops; a bad binding wins over that stop", () => {
    const e = checked(E, undefined, decls);
    assert.throws(() => runExpression(e, undefined, bound), ExecutionLimit);
    assert.deepEqual(runExpression(e, undefined, []), invalidBinding);
    assert.deepEqual(runExpression(e, undefined, [["p", make(num, N(1))]]), invalidBinding);
  });

  test("only the chosen arm and the needed operand run", () => {
    const value = (syntax: unknown) => shown(run(checked(syntax, undefined, decls), undefined, bound));
    assert.deepEqual(value(iff(lit(TRUE), lit(FALSE), E)), B(false));
    assert.deepEqual(value(bin("and", lit(FALSE), E)), B(false));
    assert.deepEqual(value(bin("or", lit(TRUE), E)), B(true));
    const stops = (syntax: unknown) => assert.throws(() => runExpression(checked(syntax, undefined, decls), undefined, bound), ExecutionLimit);
    stops(iff(lit(FALSE), lit(FALSE), E));
    stops(bin("and", lit(TRUE), E));
    stops(bin("or", lit(FALSE), E));
    stops(bin("and", E, lit(FALSE)));
    stops(bin("or", E, lit(TRUE)));
    stops(iff(E, lit(TRUE), lit(TRUE)));
  });

  test("4,096 ordered Times: at most 14 comparisons, no set traversal, no new checking", (t) => {
    const times = make(set(time), Array.from({ length: 4096 }, (_, i) => Time(4095 - i)));
    const cm = new ExpressionWork();
    const e = checked(bin("member", param("x"), param("s")), undefined, [["s", "value", set(time)], ["x", "value", time]], cm);
    assert.equal(cm.checked, 3);
    for (const probe of [0, 2048, 4095, 5000]) {
      const rm = new ExpressionWork();
      const out = run(e, undefined, [["x", make(time, Time(probe))], ["s", times]], rm);
      assert.deepEqual(shown(out), B(probe < 4096), `probe ${probe}`);
      assert.ok(rm.values.comparisons <= 14, `${rm.values.comparisons} comparisons`);
      assert.ok(rm.values.components <= 14, `${rm.values.components} components`);
      assert.equal(rm.values.typeChecks, 3, "Time costs one type check and Set(Time) two");
      assert.equal(rm.checked, 0);
      assert.equal(rm.executed, 3);
      assert.equal(rm.constructedNodes, 0);
      if (probe === 5000) report(t, "absent probe", rm);
    }
    assert.equal(cm.checked, 3, "repeated runs do no new expression checking");
  });
});

describe("local limits", () => {
  const nots = (n: number) => {
    let e: unknown = lit(TRUE);
    for (let i = 0; i < n; i += 1) e = not(e);
    return e;
  };

  test("127 nested negations fit and 128 stop", () => {
    assert.deepEqual(shown(run(checked(nots(127), undefined, []), undefined, [])), B(false));
    assert.throws(() => check(nots(128), undefined, []), ExecutionLimit);
  });

  test("a shallow expression can infer a type over 128 levels even in a skipped arm", () => {
    let deep: Ty = bool;
    for (let i = 0; i < 126; i++) deep = option(deep);
    const value = lit(make(option(deep), none));
    const tooDeep = tup(value);
    // Selecting the field would yield the same type as value, but building its tuple exceeds the limit.
    assert.throws(() => check(iff(lit(TRUE), value, field(tooDeep, 0)), undefined, []), ExecutionLimit);
    const fits = tup(lit(make(deep, none)));
    assert.deepEqual(shown(run(checked(fits, undefined, []), undefined, [])), [none]);
  });

  test("decoded and computed containers count every appearance in a new tuple", () => {
    const keys = decoded(FULL);
    const inner = run(checked(tup(lit(keys)), undefined, []), undefined, []);
    const rm = new ExpressionWork();
    const pair = checked(tup(lit(inner), lit(inner)), undefined, []);
    const result = run(pair, undefined, [], rm);
    // Each set has six type nodes, and 1 + 4 + 5 + 5 payload nodes.
    // Each inner tuple adds one type and one payload node, as does the outer tuple.
    assert.equal(rm.constructedNodes, 2 + 2 * (2 + 6 + 15));
    assert.deepEqual(shown(result), [[shown(keys)], [shown(keys)]]);
  });

  test("and(E,E) fifteen times has 65,535 occurrences: one outer negation fits, two stop", (t) => {
    let e: unknown = lit(TRUE);
    for (let i = 0; i < 15; i += 1) e = bin("and", e, e);
    const cm = new ExpressionWork();
    const one = checked(not(e), undefined, [], cm);
    assert.equal(cm.checked, 65_536);
    report(t, "65,536 occurrences", cm);
    const rm = new ExpressionWork();
    assert.deepEqual(shown(run(one, undefined, [], rm)), B(false));
    assert.equal(rm.executed, 65_536);
    assert.throws(() => check(not(not(e)), undefined, []), ExecutionLimit);
  });

  test("(row,row) of List(Bool): 32,762 flags fit with 7 type and 65,529 payload nodes, one more stops", (t) => {
    const flagsRow = record(["flags", list(bool)]);
    const e = checked(tup(row, row), flagsRow, []);
    assert.deepEqual(expressionType(e), tuple(flagsRow, flagsRow));
    const flags = (n: number) => make(flagsRow, [["flags", Array.from({ length: n }, () => B(true))]]);
    const rm = new ExpressionWork();
    const out = run(e, flags(32_762), [], rm);
    report(t, "(row,row) at 32,762 flags", rm);
    assert.equal(rm.constructedNodes, 7 + 65_529);
    const items = inspectValue(out).value as unknown[][];
    assert.equal(items.length, 2);
    assert.throws(() => runExpression(e, flags(32_763), []), ExecutionLimit);
  });

  test("a tuple of 256 references to a 256-field row needs 65,793 type nodes and stops while checking", () => {
    const fields: [string, Ty][] = Array.from({ length: 256 }, (_, i) => [`f${String(i).padStart(3, "0")}`, bool]);
    const wide = record(...fields);
    const cm = new ExpressionWork();
    assert.throws(() => check(tup(...Array.from({ length: 256 }, () => row)), wide, [], cm), ExecutionLimit);
    assert.equal(cm.inferredNodes, 65_793);
    checked(tup(...Array.from({ length: 254 }, () => row)), wide, []);
  });

  test("256 value parameters sharing a 255-field tuple type use exactly 65,536 declaration nodes", (t) => {
    const shared = tuple(...Array.from({ length: 255 }, () => bool));
    const decls: ParameterDeclaration[] = Array.from({ length: 256 }, (_, i) => [`p${String(i).padStart(3, "0")}`, "value", shared]);
    const cm = new ExpressionWork();
    const e = checked(lit(TRUE), undefined, decls, cm);
    report(t, "256 parameters", cm);
    assert.equal(cm.declarationNodes, 65_536);
    assert.equal(cm.values.typeNodes, 65_536);
    assert.deepEqual(expressionType(e), bool);
    assert.throws(() => check(lit(TRUE), undefined, [...decls, ["extra", "value", bool]]), ExecutionLimit);
    assert.throws(() => check(lit(TRUE), record(), decls), ExecutionLimit);
  });

  test("a checked set counts its canonical contents in a new result", () => {
    const s = make(set(bool), Array.from({ length: 65_533 }, () => B(true)));
    assert.throws(() => makeValue(set(bool), Array.from({ length: 65_534 }, () => B(true))), ExecutionLimit);
    const e = checked(tup(param("s")), undefined, [["s", "value", set(bool)]]);
    const rm = new ExpressionWork();
    const out = run(e, undefined, [["s", s]], rm);
    assert.equal(rm.constructedNodes, 3 + 3);
    assert.deepEqual(shown(out), [[B(true)]]);
  });

  test("a stop leaves a supplied shared meter usable and reports no value", () => {
    const values = new ValueWork();
    const m = new ExpressionWork(values);
    const e = checked(tup(row, row), record(["flags", list(bool)]), [], m);
    const big = make(record(["flags", list(bool)]), [["flags", Array.from({ length: 32_763 }, () => B(true))]]);
    assert.throws(() => runExpression(e, big, [], m), ExecutionLimit);
    assert.equal(m.values, values);
  });
});
