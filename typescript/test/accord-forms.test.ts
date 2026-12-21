// Slice 3.49 (docs/alg2/3-49-program-correlate.md), evidence 3: the static rules of a correlate form in
// a program rule. Every row of vectors/alg2/replay.md §22 "Which uses of an earlier row are invalid?" is
// built from Accord by the hand encoder of ./accord-fixture.ts, re-encoded with its own pin and checked
// both standalone and as a resolved closure, with the stated site, and each stated valid control. Then
// arity and operand shapes, the pair's endpoint selections in E, F and the predicate (hidden arms
// included), homonyms on g and in F, the ban on nested forms and captured binders.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { checkProgram, programInstruction, resolveProgram } from "../src/program.ts";
import { ruleCorrelate, ruleCorrelateOperand, rulePair } from "../src/value.ts";
import { table } from "./calls-fixture.ts";
import { X, decl, opd } from "./policy-fixture.ts";
import { refusal } from "./restrictions-helpers.ts";
import { bs } from "./hand.ts";
import {
  ACCORD, ACCORD_FORM, ACCORD_PREDICATE, ACCORD_RULE, accord, accordRun, ar, hex, CORRELATE, correctOf, ECHO, ECHO_IMPORT, echoCall, EXTRACT_E, sha, SOME_F, tx, unhex,
} from "./accord-fixture.ts";

const at = (k: number) => `invalid-program [["instructions",${k}]]`;
const standalone = (h: string) => refusal(checkProgram(unhex(h)));
const closure = (h: string, items: readonly string[] = []) => refusal(resolveProgram(unhex(sha(h)), table([h, ...items]).lookup));
/** Both refusals: the standalone check and the resolved closure. */
const both = (h: string, items: readonly string[] = []) => {
  const s = standalone(h);
  assert.equal(closure(h, items), s, "the closure agrees with the standalone check");
  return s;
};
const rowField = (n: string) => X.field(X.row, n);
const pairField = (n: string) => X.field(rowField("pair"), n);
const TRUE = X.literal("00", "f5");
const FALSE = X.literal("00", "f4");

/** The case wrapper of §22: case(some(K), false, "w", X). */
const capture = (inner: string) => ar(tx("case"), X.some(X.param("K")), FALSE, tx("w"), inner);
const NESTED = ar(tx("exists"), opd("grants"), TRUE, TRUE, TRUE);
const SPARE = decl.ins("spare", correctOf(ACCORD_RULE(ACCORD_FORM({ A: opd("missing") }))));

const TABLE: readonly (readonly [string, string, number, readonly string[]])[] = [
  ["A is the value parameter K", accord({ rule: ACCORD_RULE(ACCORD_FORM({ A: opd("K") })) }), 0, []],
  ["A is the slot u", accord({ rule: ACCORD_RULE(ACCORD_FORM({ A: opd("u") })) }), 0, []],
  ["A is missing", accord({ rule: ACCORD_RULE(ACCORD_FORM({ A: opd("missing") })) }), 0, []],
  ["A is fix.causes, itself", accord({ rule: ACCORD_RULE(ACCORD_FORM({ A: opd("fix", "causes") })) }), 0, []],
  ["grants is a value of the same Set type", accord({ grantsKind: "value" }), 0, []],
  ["E reads target directly on row instead of p", accord({ rule: ACCORD_RULE(ACCORD_FORM({ E: ar(tx("extract"), "06", rowField("target")) })) }), 0, []],
  ["F reads target on row.g instead of row", accord({ rule: ACCORD_RULE(ACCORD_FORM({ F: X.some(X.field(rowField("g"), "target")) })) }), 0, []],
  ["F without some gives a Ref", accord({ rule: ACCORD_RULE(ACCORD_FORM({ F: rowField("target") })) }), 0, []],
  ["the predicate is role, a Text", accord({ rule: ACCORD_RULE(ACCORD_FORM({ predicate: X.param("role") })) }), 0, []],
  ["the predicate is the nested exists of §20", accord({ rule: ACCORD_RULE(ACCORD_FORM({ predicate: NESTED })) }), 0, []],
  ["w captured from the enclosing case", accord({ rule: ACCORD_RULE(capture(ACCORD_FORM({ predicate: ACCORD_PREDICATE(X.local("w")) }))) }), 0, []],
  ["an unused copy spare with A missing", accord({ after: [SPARE] }), 1, []],
  ["the echo call before fix, right unselected", accord({ imports: [ECHO_IMPORT], before: [echoCall(["left"])], rule: ACCORD_RULE(ACCORD_FORM({ A: opd("copy", "right") })) }), 1, [ECHO]],
  ["the call after fix with both ports selected", accord({ imports: [ECHO_IMPORT], after: [echoCall(["left", "right"])], rule: ACCORD_RULE(ACCORD_FORM({ A: opd("copy", "right") })) }), 0, [ECHO]],
];

describe("§22: which uses of an earlier row are invalid?", () => {
  test("each edit: invalid-program at the stated declaration, standalone and as a closure, with its own pin", () => {
    for (const [name, h, k, children] of TABLE) {
      assert.notEqual(sha(h), sha(ACCORD), `${name}: its own pin`);
      assert.equal(both(h, children), at(k), name);
    }
  });
  test("valid controls: Accord; X unchanged inside the case; the echo call before fix with both ports selected", () => {
    assert.equal(both(ACCORD), "ok");
    assert.equal(both(accord({ rule: ACCORD_RULE(capture(ACCORD_FORM())) })), "ok");
    const ok = accord({ imports: [ECHO_IMPORT], before: [echoCall(["left", "right"])], rule: ACCORD_RULE(ACCORD_FORM({ A: opd("copy", "right") })) });
    assert.equal(both(ok, [ECHO]), "ok");
    const r = checkProgram(unhex(ok));
    assert.ok(r.ok);
    // The call's selected right port is operand 2 of fix (instruction 1).
    assert.deepEqual(programInstruction(r.plan, 1).operands[2], { kind: "instruction", instruction: 0, label: "right" });
  });
});

describe("shapes, operands and nesting", () => {
  const withTest = (t: string, o: { before?: string[]; after?: string[] } = {}) => accord({ rule: ACCORD_RULE(t), ...o });
  test("arity, operand shape and names", () => {
    assert.equal(both(withTest(ar(tx("correlate"), opd("grants"), EXTRACT_E, SOME_F))), at(0));
    assert.equal(both(withTest(ar(tx("correlate"), opd("grants"), EXTRACT_E, SOME_F, TRUE, TRUE))), at(0));
    for (const A of [tx("grants"), ar(), ar(tx("fix"), tx("causes"), tx("x")), ar(tx("")), ar("01")]) {
      assert.equal(both(withTest(CORRELATE(A, EXTRACT_E, SOME_F, TRUE))), at(0), A);
    }
    // A forward reference to a later read: at fix itself.
    const later = decl.ins("later", ar(tx("read"), tx("u"), tx("body"), opd("D")));
    assert.equal(both(withTest(ACCORD_FORM({ A: opd("later", "rows") }), { after: [later] })), at(0));
    // An earlier read is valid; a nested correlate inside a correlate predicate is not.
    const B_ROW_E = X.some(X.field(rowField("key"), "ref"));
    assert.equal(both(withTest(CORRELATE(opd("earlier", "rows"), EXTRACT_E, B_ROW_E, TRUE), { before: [decl.ins("earlier", ar(tx("read"), tx("u"), tx("body"), opd("D")))] })), "ok");
    assert.equal(both(withTest(ACCORD_FORM({ predicate: ACCORD_FORM() }))), at(0));
    // Syntax rejects the nested form before opening its arguments. Superseded by slice 3.57
    // (docs/alg2/3-57-occurrences.md, item 3): no expression tag stops in the syntax pass, and
    // occurrence of two Texts is a type fault. Superseded by slice 3.58 (docs/alg2/3-58-bytes.md,
    // item 4): the Bytes selection checks, so the same predicate alone is valid and only the nesting
    // decides; a later bad selector in it is the fault.
    const occurred = X.bin("occurrence", X.literal("02", tx("a")), X.literal("02", tx("b")));
    const bytesLit = X.literal("03", ar(tx("text/plain"), bs("")));
    const selected = X.bin("eq", X.field(bytesLit, "media"), X.literal("02", tx("a")));
    assert.equal(both(withTest(ACCORD_FORM({ predicate: ACCORD_FORM({ predicate: occurred }) }))), at(0));
    assert.equal(both(withTest(ACCORD_FORM({ predicate: ACCORD_FORM({ predicate: selected }) }))), at(0));
    assert.equal(both(withTest(ACCORD_FORM({ predicate: selected }))), "ok");
    assert.equal(both(withTest(ACCORD_FORM({ predicate: X.bin("eq", X.field(bytesLit, "media"), X.field(bytesLit, "contents")) }))), at(0));
    // Nested inside E or F: invalid too.
    assert.equal(both(withTest(ACCORD_FORM({ E: ar(tx("if"), ACCORD_FORM(), EXTRACT_E, EXTRACT_E) }))), at(0));
    assert.equal(both(withTest(ACCORD_FORM({ F: ar(tx("if"), NESTED, SOME_F, SOME_F) }))), at(0));
    // A correlate inside an argument of matching or pointer: invalid.
    assert.equal(both(withTest(ar(tx("matching"), ACCORD_FORM()))), at(0));
    // The same A twice is two operands; a correlate repeated in two tests too.
    const twice = accord({ rule: ar(ar(ar(X.bin("or", ACCORD_FORM(), ACCORD_FORM()), tx("suppress")), ar(ACCORD_FORM(), tx("ignore"))), tx("dispute")) });
    assert.equal(both(twice), "ok");
    const r = checkProgram(unhex(twice));
    assert.ok(r.ok);
    const fix = programInstruction(r.plan, 0);
    assert.deepEqual(fix.operands.map((x) => (x.kind === "parameter" ? x.parameter : -1)), [0, 1, 2, 2, 2]);
    assert.deepEqual([ruleCorrelateOperand(fix.correct!.rule, 0, 0), ruleCorrelateOperand(fix.correct!.rule, 0, 1), ruleCorrelateOperand(fix.correct!.rule, 1, 0)], [0, 1, 2]);
  });

  test("the predicate sees {g, p, pair}; a field absent from all three, or a capture of an outer binder, is invalid", () => {
    assert.equal(both(withTest(ACCORD_FORM({ predicate: X.bin("eq", X.field(rowField("p"), "nope"), X.param("role")) }))), at(0));
    assert.equal(both(withTest(ACCORD_FORM({ predicate: rowField("source") }))), at(0));
    // A binder inside the predicate is fresh: case on p.context, reading the local only inside.
    const local = ar(tx("case"), X.field(rowField("p"), "context"), FALSE, tx("x"), X.bin("eq", X.local("x"), X.param("role")));
    assert.equal(both(withTest(ACCORD_FORM({ predicate: local }))), "ok");
    // The same binder name outside and inside: an outer local is unreadable inside.
    const outer = (inner: string) => ar(tx("case"), X.some(X.param("role")), FALSE, tx("y"), inner);
    assert.equal(both(withTest(outer(ACCORD_FORM({ predicate: X.bin("eq", X.local("y"), X.param("role")) })))), at(0));
    assert.equal(both(withTest(outer(ACCORD_FORM()))), "ok");
  });
});

describe("the pair type: endpoint selections in E and the predicate, never in F or on g", () => {
  const endpoints = (rule: string) => {
    const r = checkProgram(unhex(accord({ rule })));
    assert.ok(r.ok, refusal(r));
    return rulePair(programInstruction(r.plan, 0).correct!.rule).endpoints;
  };
  const signedBy = (e: string) => X.bin("member", X.param("K"), e);
  test("Accord selects nothing; E and the predicate select, even in hidden arms; F, g and a constructed record never do", () => {
    assert.deepEqual(endpoints(ACCORD_RULE()), []);
    // E: a hidden if-arm reading pair.sourceSigners.
    const hiddenE = ar(tx("if"), signedBy(pairField("sourceSigners")), EXTRACT_E, EXTRACT_E);
    assert.deepEqual(endpoints(ACCORD_RULE(ACCORD_FORM({ E: hiddenE }))), ["sourceSigners"]);
    // The predicate: behind and(false, …), pair.targetSigners.
    const hiddenP = X.bin("or", ACCORD_PREDICATE(), X.bin("and", FALSE, signedBy(pairField("targetSigners"))));
    assert.deepEqual(endpoints(ACCORD_RULE(ACCORD_FORM({ predicate: hiddenP }))), ["targetSigners"]);
    // Both together, in field order.
    assert.deepEqual(endpoints(ACCORD_RULE(ACCORD_FORM({ E: hiddenE, predicate: hiddenP }))), ["sourceSigners", "targetSigners"]);
    // A homonym in F: a grant's own sourceSigners. And on g in the predicate: never an endpoint.
    const homonymF = ar(tx("if"), signedBy(rowField("sourceSigners")), SOME_F, SOME_F);
    assert.deepEqual(endpoints(ACCORD_RULE(ACCORD_FORM({ F: homonymF }))), []);
    assert.deepEqual(endpoints(ACCORD_RULE(ACCORD_FORM({ predicate: signedBy(X.field(rowField("g"), "sourceSigners")) }))), []);
    // A record constructed in the predicate with a field named sourceHeader selects nothing.
    const built = X.bin("eq", X.field(X.record(["sourceHeader", X.param("role")]), "sourceHeader"), X.param("role"));
    assert.deepEqual(endpoints(ACCORD_RULE(ACCORD_FORM({ predicate: built }))), []);
    // A direct selection on row in E is on {p, pair}, not the pair: invalid, not an endpoint.
    assert.equal(both(accord({ rule: ACCORD_RULE(ACCORD_FORM({ E: ar(tx("if"), signedBy(rowField("sourceSigners")), EXTRACT_E, EXTRACT_E) })) })), at(0));
    // At run time only a selection asks for proofs: the hidden E arm asks proof(n) in P = u.
    for (const [rule, asks] of [[ACCORD_RULE(ACCORD_FORM({ E: hiddenE })), true], [ACCORD_RULE(ACCORD_FORM({ F: homonymF })), false], [ACCORD_RULE(), false]] as const) {
      const p = accordRun({ program: accord({ rule }) });
      assert.ok(p.r.outcome.ok, refusal(p.r.outcome));
      const proofs = (p.log as { kind: string; arg: string }[]).filter((e) => e.kind === "answer" && e.arg.includes(hex(Buffer.from("proof"))));
      assert.equal(proofs.length > 0, asks);
    }
    // The key type is read from the plan.
    const r = checkProgram(unhex(ACCORD));
    assert.ok(r.ok);
    assert.deepEqual(ruleCorrelate(programInstruction(r.plan, 0).correct!.rule, 0, 0)!.key, { kind: "option", of: { kind: "ref" } });
  });
});
