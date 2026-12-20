// Slice 3.48 (docs/alg2/3-48-program-grants.md), evidence 4: the static rules of an exists form in a
// program rule. Every row of vectors/alg2/replay.md §20 "Which rules fail before any read?" is built
// from Permit by the hand encoder, re-encoded with its own pin and checked both standalone and as a
// resolved closure, with the stated site, and each stated valid control. Then shapes, operand scope,
// binder scope and shadowing, nested forms, the stop order with a deferred form (correlate is checked since 3.49) and
// idle instructions, and names that resemble internal labels.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { checkProgram, programInstruction, resolveProgram } from "../src/program.ts";
import { Unimplemented } from "../src/restricted.ts";
import { checkProgramRule, ExpressionWork, makeProgramContext, ProgramType, ruleExists, ruleOperand, RuleWork, ValueWork, type ValueType } from "../src/value.ts";
import { arg, call, iface, imp, port, table } from "./calls-fixture.ts";
import { bs } from "./hand.ts";
import { decl, opd, program, X } from "./policy-fixture.ts";
import { refusal } from "./restrictions-helpers.ts";
import {
  ar, EXISTS, FALSE, G_T, GRANT_EXISTS, GRANT_PREDICATE, HEADER_EXISTS, HEADERS, OUTPUTS, PARAMS, permit, PERMIT, permitRule, correctOf, sha, tx,
  TRUE, unhex,
} from "./grants-fixture.ts";

const at = (k: number) => `invalid-program [["instructions",${k}]]`;
const standalone = (h: string) => refusal(checkProgram(unhex(h)));
const closure = (h: string, items: readonly string[] = []) => refusal(resolveProgram(unhex(sha(h)), table([h, ...items]).lookup));
/** Both refusals: the standalone check and the resolved closure. */
const both = (h: string, items: readonly string[] = []) => {
  const s = standalone(h);
  assert.equal(closure(h, items), s, "the closure agrees with the standalone check");
  return s;
};
const stops = (h: string) => assert.throws(() => checkProgram(unhex(h)), Unimplemented);
const rowField = (n: string) => X.field(X.row, n);

// ---------------------------------------------------------------------------------------------
// §20's table

/** The child echo: one relation parameter p of type G and two outputs left and right, both p. */
const ECHO = program({
  params: [decl.param("p", "relation", G_T)],
  outputs: [decl.out("left", G_T, opd("p")), decl.out("right", G_T, opd("p"))],
});
const ECHO_IFACE = iface([decl.param("p", "relation", G_T)], [], [port("left", G_T), port("right", G_T)]);
const withEcho = (selected: readonly string[]) => permit({
  imports: [imp("echo", sha(ECHO), ECHO_IFACE)],
  before: [decl.ins("copy", call("echo", [arg("p", "relation", opd("grants"))], [], selected))],
  test0: GRANT_EXISTS({ A: opd("copy", "right") }),
});
/** The capture case: case(some(wanted), false, "w", X) with X's predicate reading local w, or X unchanged. */
const capture = (inner: string) => ar(tx("case"), X.some(X.param("wanted")), FALSE, tx("w"), inner);
const SPARE = decl.ins("spare", correctOf(permitRule({ test0: GRANT_EXISTS({ A: opd("wanted") }) })));

const TABLE: readonly (readonly [string, string, number])[] = [
  ["A is the value parameter wanted", permit({ test0: GRANT_EXISTS({ A: opd("wanted") }) }), 1],
  ["A is the slot u", permit({ test0: GRANT_EXISTS({ A: opd("u") }) }), 1],
  ["A is missing", permit({ test0: GRANT_EXISTS({ A: opd("missing") }) }), 1],
  ["the second A is headers.missing", permit({ second: HEADER_EXISTS({ A: opd("headers", "missing") }) }), 1],
  ["the second A is fix.decisions, itself", permit({ second: HEADER_EXISTS({ A: opd("fix", "decisions") }) }), 1],
  ["headers and fix exchanged", permit({ swap: true }), 0],
  ["a nested exists as the predicate", permit({ test0: GRANT_EXISTS({ predicate: EXISTS(opd("grants"), TRUE, TRUE, TRUE) }) }), 1],
  ["w captured from the enclosing case", permit({ test0: capture(GRANT_EXISTS({ predicate: GRANT_PREDICATE(X.local("w")) })) }), 1],
  ["F selects sourceHeader, which a grant lacks", permit({ test0: GRANT_EXISTS({ F: rowField("sourceHeader") }) }), 1],
  ["F selects sourceSigners while E gives a Ref", permit({ test0: GRANT_EXISTS({ F: rowField("sourceSigners") }) }), 1],
  ["the predicate is wanted, a Key", permit({ test0: GRANT_EXISTS({ predicate: X.param("wanted") }) }), 1],
  ["an unused copy spare with A wanted", permit({ after: [SPARE] }), 2],
];

describe("§20: which rules fail before any read?", () => {
  test("each variation: invalid-program at the stated declaration, standalone and as a closure, with its own pin", () => {
    for (const [name, h, k] of TABLE) {
      assert.notEqual(sha(h), sha(PERMIT), `${name}: its own pin`);
      assert.equal(both(h), at(k), name);
    }
  });
  test("valid controls: Permit itself; X unchanged inside the case; selecting both echo ports", () => {
    assert.equal(both(PERMIT), "ok");
    assert.equal(both(permit({ test0: capture(GRANT_EXISTS()) })), "ok");
    const ok = withEcho(["left", "right"]);
    assert.equal(both(ok, [ECHO]), "ok");
    // The call's selected right port is operand 2 of fix.
    const r = checkProgram(unhex(ok));
    assert.ok(r.ok);
    assert.deepEqual(programInstruction(r.plan, 2).operands[2], { kind: "instruction", instruction: 1, label: "right" });
  });
  test("an unselected port: the child declares right, the call omits it: invalid-program at instructions[2]", () => {
    assert.equal(both(withEcho(["left"]), [ECHO]), at(2));
  });
});

// ---------------------------------------------------------------------------------------------
// Shapes, scope, nesting and order

const withRule = (test0: string, o: { before?: string[]; after?: string[] } = {}) => permit({ test0, ...o });

describe("shapes, operands and nesting", () => {
  test("arity, operand shape and names", () => {
    const g = GRANT_EXISTS();
    // Arity 4 and 6.
    assert.equal(both(withRule(ar(tx("exists"), opd("grants"), rowField("source"), rowField("ref")))), at(1));
    assert.equal(both(withRule(ar(tx("exists"), opd("grants"), rowField("source"), rowField("ref"), TRUE, TRUE))), at(1));
    // A as Text, an empty array, three names, an empty name, an integer name.
    for (const A of [tx("grants"), ar(), ar(tx("headers"), tx("rows"), tx("x")), ar(tx("")), ar("01")]) {
      assert.equal(both(withRule(EXISTS(A, rowField("source"), rowField("ref"), TRUE))), at(1), A);
    }
    // A forward reference to a later instruction: at fix itself.
    const later = decl.ins("later", ar(tx("read"), tx("u"), tx("body"), opd("keys")));
    assert.equal(both(withRule(GRANT_EXISTS({ A: opd("later", "rows") }), { after: [later] })), at(1));
    // Valid: a later instruction can read fix's ports; the same A twice is two operands.
    assert.equal(both(withRule(X.bin("or", g, g))), "ok");
    const r = checkProgram(unhex(withRule(X.bin("or", g, g))));
    assert.ok(r.ok);
    const fix = programInstruction(r.plan, 1);
    assert.deepEqual(fix.operands.map((l) => (l.kind === "parameter" ? l.parameter : `${l.instruction}.${l.label}`)), [0, 1, 3, 3, "0.rows"]);
    const rule = fix.correct!.rule;
    assert.deepEqual([ruleOperand(rule, 0, 0), ruleOperand(rule, 0, 1), ruleOperand(rule, 1, 0)], [0, 1, 2]);
    assert.equal(ruleExists(rule, 0, 1)!.position, -1);
  });

  test("the program rule resolver must supply a relation even when neither key nor predicate reads a row", () => {
    const context = makeProgramContext([], () => null, () => null, new ExpressionWork());
    const v = ["param", "v"];
    const rule = [[[["exists", ["g"], v, v, v], "suppress"]], "ignore"];
    const flag = ProgramType.fromType({ kind: "bool" }, new ValueWork());
    const check = (type: ValueType) => {
      const g = ProgramType.fromType(type, new ValueWork());
      return checkProgramRule(rule, [["v", "value", flag]], context, new RuleWork(), () => g);
    };
    const row = { kind: "tuple", items: [] } as const;
    assert.ok(check({ kind: "set", of: row }).ok);
    for (const type of [{ kind: "ref" }, { kind: "list", of: row }, { kind: "set", of: { kind: "ref" } }] as const) {
      assert.deepEqual(check(type), { ok: false, reason: "invalid-program" });
    }
  });

  test("a value parameter never supplies A, even one whose type is a Set of grant records", () => {
    // The same type as grants, declared as a value: only the operand rule tells them apart.
    const h = (kind: string) => program({
      params: [...PARAMS, decl.param("vg", kind, G_T)], slots: [decl.slot("u")],
      instructions: [HEADERS, decl.ins("fix", correctOf(permitRule({ test0: GRANT_EXISTS({ A: opd("vg") }) })))], outputs: OUTPUTS,
    });
    assert.equal(both(h("value")), at(1));
    assert.equal(both(h("relation")), "ok");
  });

  test("key types: E and F must agree; the predicate must be Bool", () => {
    assert.equal(both(withRule(GRANT_EXISTS({ E: rowField("target") }))), "ok");
    assert.equal(both(withRule(GRANT_EXISTS({ E: X.tuple(rowField("source")) }))), at(1));
    assert.equal(both(withRule(GRANT_EXISTS({ predicate: X.field(X.field(X.row, "g"), "ref") }))), at(1));
    // The current row of E is the pair, not a grant: E may not read row.g.
    assert.equal(both(withRule(GRANT_EXISTS({ E: X.field(X.field(X.row, "g"), "ref") }))), at(1));
    // F's row is a grant: no pair field.
    assert.equal(both(withRule(GRANT_EXISTS({ F: X.field(X.field(X.row, "pair"), "source") }))), at(1));
  });

  test("nested correction forms in E, F or the predicate are invalid; exists inside matching too", () => {
    const nested = EXISTS(opd("grants"), TRUE, TRUE, TRUE);
    assert.equal(both(withRule(GRANT_EXISTS({ E: nested }))), at(1));
    assert.equal(both(withRule(GRANT_EXISTS({ F: nested }))), at(1));
    assert.equal(both(withRule(GRANT_EXISTS({ predicate: ar(tx("matching"), TRUE) }))), at(1));
    assert.equal(both(withRule(ar(tx("matching"), GRANT_EXISTS()))), at(1));
    assert.equal(both(withRule(GRANT_EXISTS({ predicate: ar(tx("correlate"), opd("grants"), TRUE, TRUE, TRUE) }))), at(1));
  });

  test("binder scope: no program name, no capture, no shadowing across the form; disjoint arms may reuse", () => {
    const bind = (name: string, body: string, absent = FALSE) => ar(tx("case"), X.some(X.param("wanted")), absent, tx(name), body);
    // A binder inside the predicate may not take a program name, even a later instruction's.
    for (const name of ["grants", "headers", "fix", "u", "D", "wanted", "spare"]) {
      const h = permit({ test0: GRANT_EXISTS({ predicate: bind(name, TRUE) }), after: name === "spare" ? [decl.ins("spare", ar(tx("read"), tx("u"), tx("body"), opd("keys")))] : [] });
      assert.equal(both(h), at(1), name);
    }
    // Reusing an outer binder's name inside the form is reserved; reusing it in E and in F separately is fine.
    assert.equal(both(withRule(bind("w", GRANT_EXISTS({ predicate: bind("w", TRUE) })))), at(1));
    const keyed = (row: string) => bind("w", rowField(row), rowField(row));
    assert.equal(both(withRule(GRANT_EXISTS({ E: keyed("source"), F: keyed("ref") }))), "ok");
    // A local bound in E is not visible in F.
    assert.equal(both(withRule(GRANT_EXISTS({ E: keyed("source"), F: X.local("w") }))), at(1));
  });

  test("names that resemble internal labels stay program names", () => {
    // Value parameters named g and pair and a relation parameter named row: the predicate's g and pair are fields, not parameters.
    const h = program({
      params: [...PARAMS, decl.param("g", "value", "00"), decl.param("pair", "value", "00"), decl.param("row", "relation", G_T)],
      slots: [decl.slot("u")],
      instructions: [HEADERS, decl.ins("fix", correctOf(permitRule({ test0: GRANT_EXISTS({ A: opd("row"), predicate: X.bin("and", X.param("g"), GRANT_PREDICATE()) }) })))],
      outputs: OUTPUTS,
    });
    assert.equal(both(h), "ok");
    const r = checkProgram(unhex(h));
    assert.ok(r.ok);
    const fix = programInstruction(r.plan, 1);
    // row is parameter 9; the rule reads g (7), wanted (4) and inspect (5).
    assert.deepEqual(fix.operands[2], { kind: "parameter", parameter: 9 });
    assert.deepEqual(fix.parameters, [4, 5, 7]);
  });
});

describe("stop order: syntax first, then typing; a deferred Bytes selection stops; idle instructions are checked", () => {
  // Superseded by slice 3.49 (docs/alg2/3-49-program-correlate.md): correlate is checked in a program
  // rule, so these controls use a deferred expression form, which still stops locally. The former
  // correlate stops are ordinary results: CORRELATE's E sees {p, pair} and F a grant, both Bool here,
  // so the form checks.
  const CORRELATE = ar(tx("correlate"), opd("grants"), TRUE, TRUE, TRUE);
  // Superseded by slice 3.56 (docs/alg2/3-56-reference-prefixes.md, item 4): prefix of two Texts is a
  // checked Bool test now.
  const PREFIXED = X.bin("prefix", X.literal("02", tx("a")), X.literal("02", tx("b")));
  // Superseded by slice 3.57 (docs/alg2/3-57-occurrences.md, item 3): no expression tag is deferred,
  // and occurrence of two Texts is a type fault. The remaining stop is the valid Bytes selection,
  // which stops at typing, in tree order, after the whole syntax pass of the rule.
  const OCCURRED = X.bin("occurrence", X.literal("02", tx("a")), X.literal("02", tx("b")));
  const DEFERRED = X.field(X.literal("03", ar(tx("text/plain"), bs(""))), "media");
  test("a correlate form is checked now; a fault in an earlier test wins over a later stop; a stop wins over a later fault", () => {
    assert.equal(both(permit({ second: CORRELATE })), "ok");
    assert.equal(both(permit({ test0: PREFIXED, second: PREFIXED })), "ok", "the former stop checks");
    assert.equal(both(permit({ test0: CORRELATE })), "ok");
    const bad = GRANT_EXISTS({ A: opd("missing") });
    assert.equal(both(permit({ test0: bad, second: CORRELATE })), at(1));
    assert.equal(both(permit({ test0: CORRELATE, second: HEADER_EXISTS({ A: opd("missing") }) })), at(1));
    assert.equal(both(permit({ test0: bad, second: DEFERRED })), at(1));
    assert.equal(both(permit({ test0: OCCURRED })), at(1), "occurrence of two Texts is a type fault");
    // Superseded precedence (3.57): the syntax pass of the whole rule finds the bad A in the second
    // test before typing reaches the stop in the first.
    assert.equal(both(permit({ test0: DEFERRED, second: HEADER_EXISTS({ A: opd("missing") }) })), at(1));
    stops(permit({ test0: DEFERRED, second: HEADER_EXISTS({ predicate: X.param("wanted") }) }));
    // A type error in test 0 is found by typing before the stop in the later test.
    assert.equal(both(permit({ test0: GRANT_EXISTS({ predicate: X.param("wanted") }), second: DEFERRED })), at(1));
    // Without a stop, typing finds it, with a later correlate too.
    assert.equal(both(permit({ test0: GRANT_EXISTS({ predicate: X.param("wanted") }), second: CORRELATE })), at(1));
  });
  test("an idle instruction is checked: its fault or stop decides, in declaration order", () => {
    const idleFault = decl.ins("spare", correctOf(permitRule({ test0: GRANT_EXISTS({ A: opd("missing") }) })));
    const idleCorrelateFault = decl.ins("spare", correctOf(permitRule({ test0: ar(tx("correlate"), opd("missing"), TRUE, TRUE, TRUE) })));
    const idleStop = decl.ins("spare", correctOf(permitRule({ test0: DEFERRED })));
    assert.equal(both(permit({ after: [idleFault] })), at(2));
    assert.equal(both(permit({ after: [idleCorrelateFault] })), at(2));
    stops(permit({ after: [idleStop] }));
    // An earlier fault wins over a later idle stop; an earlier idle stop wins over a later fault.
    assert.equal(both(permit({ test0: GRANT_EXISTS({ A: opd("missing") }), after: [idleStop] })), at(1));
    stops(permit({ before: [idleStop], test0: GRANT_EXISTS({ A: opd("missing") }) }));
  });
  test("an operand fault comes before E: a bad A with a deferred E is invalid, not a stop", () => {
    const deferredE = X.field(X.literal("03", ar(tx("text/plain"), bs(""))), "media");
    assert.equal(both(withRule(GRANT_EXISTS({ A: opd("missing"), E: deferredE }))), at(1));
    stops(withRule(GRANT_EXISTS({ E: deferredE })));
    assert.equal(both(withRule(ar(tx("correlate"), opd("missing"), deferredE, TRUE, TRUE))), at(1));
    stops(withRule(ar(tx("correlate"), opd("grants"), deferredE, TRUE, TRUE)));
  });
});
