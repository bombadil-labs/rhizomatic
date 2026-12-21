// Slice 3.50 (docs/alg2/3-50-ordered-choices.md), evidence 4 on program bytes: every static edit of
// replay.md §24 ("Which orders are valid?") standalone, resolved and imported, with and without an
// unused copy named spare; the positive controls; the plan's names, tags, directions and expression
// spans; and the remaining local stops. Each edit is assembled by the hand encoder from §24's
// notation; each expected site follows from 11 §§3 and 6 (the first faulty declaration decides) and
// each span from the octet position of the hand-encoded expression in the hand-encoded program.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { checkProgram, programInstruction, resolveProgram } from "../src/program.ts";
import { refusal } from "./restrictions-helpers.ts";
import { bs } from "./hand.ts";
import { imp, iface, port } from "./calls-fixture.ts";
import {
  ar, BOARD, BOARD_T, OFFERS_T, CHOICE_T, clean, COLLECT, COUNT, decl, fld, FIRST, hex, LIST, model, O, O_TERMS, PARAMS, PREF_EQ, prefer, PREFER,
  preferRun, enc, orderOf, row, sha, tx, unhex, X,
} from "./prefer-fixture.ts";
import { runCandidate, runInstruction } from "../src/program.ts";

const check = (h: string) => refusal(checkProgram(unhex(h)) as never);
const AT0 = `invalid-program [["instructions",0]]`;
const AT2 = `invalid-program [["instructions",2]]`;
/** board with one reducer replaced. */
const boardWith = (i: number, reducer: string, name?: string) => {
  const r = [["winner", FIRST()], ["verdicts", LIST(fld("value"))], ["mappings", LIST(fld("mapping"), orderOf())], ["values", COLLECT(fld("value"))],
    ["count", COUNT]] as [string, string][];
  r[i] = [name ?? r[i]![0], reducer];
  return BOARD(r);
};
const rawFirst = (...items: string[]) => ar(tx("first"), ...items);
const rawList = (...items: string[]) => ar(tx("list"), ...items);
const pairs = (...ps: string[][]) => ar(...ps.map((p) => ar(...p)));
const E_ = PREF_EQ;
const V_ = fld("value");
const term = (e: string) => orderOf([E_, "desc"], [e, "asc"]);

/** §24's table, one edit at a time. */
const EDITS: [string, string][] = [
  ["drop O from winner", boardWith(0, rawFirst())],
  ["drop O from verdicts", boardWith(1, rawList(V_))],
  ["a value term before O", boardWith(0, rawFirst(V_, O))],
  ["O replaced by the Text asc", boardWith(0, rawFirst(tx("asc")))],
  ["a pair without its direction", boardWith(0, rawFirst(pairs([E_, tx("desc")], [V_])))],
  ["a pair with a third item", boardWith(1, rawList(V_, pairs([E_, tx("desc"), tx("asc")], [V_, tx("asc")])))],
  ["DESC", boardWith(0, rawFirst(pairs([E_, tx("DESC")], [V_, tx("asc")])))],
  ["empty direction", boardWith(0, rawFirst(pairs([E_, tx("")], [V_, tx("asc")])))],
  ["true as direction", boardWith(0, rawFirst(pairs([E_, "f5"], [V_, tx("asc")])))],
  ["row.count as a term", boardWith(0, FIRST(term(fld("count"))))],
  ["row.winner as a term", boardWith(1, LIST(V_, term(fld("winner"))))],
  ["param offers in the last term", boardWith(0, FIRST(term(X.param("offers"))))],
  ["writer against literal Text K", boardWith(0, FIRST(orderOf([X.bin("eq", fld("writer"), X.literal("02", tx("K"))), "desc"], [V_, "asc"])))],
  ["local pick as a term", boardWith(0, FIRST(term(X.local("pick"))))],
  ["a binder named choice", boardWith(1, LIST(V_, orderOf([X.kase(X.some(E_), E_, "choice", X.local("choice")), "desc"], [V_, "asc"])))],
  ["row.verdict as the list value", boardWith(1, LIST(fld("verdict")))],
  ["mappings called winner", boardWith(2, LIST(fld("mapping"), orderOf()), "winner")],
  ["verdicts renamed key", boardWith(1, LIST(V_), "key")],
];
const SPARE = (bad: string) => [decl.ins("spare", bad)];

describe("§24: which orders are valid?", () => {
  test("each edit gives invalid-program at instructions[0] before binding; an unused spare with the fault gives instructions[2]", () => {
    for (const [what, bad] of EDITS) {
      assert.equal(check(prefer({ board: bad })), AT0, what);
      assert.equal(check(prefer({ after: SPARE(bad) })), AT2, `spare: ${what}`);
    }
  });
  test("resolved as the root and as an import: the same site, behind the import prefix", () => {
    for (const [what, bad] of EDITS) {
      const child = prefer({ board: bad });
      const items = new Map([[sha(child), [unhex(child)]]]);
      assert.equal(refusal(resolveProgram(unhex(sha(child)), (pin) => items.get(hex(pin)) ?? [])), AT0, what);
      // A parent importing the edited Prefer, unused, with one output of its own requests.
      const P2 = clean(ar(tx("rhizomatic.program"), "02", tx("preview.1"), ar(...PARAMS), ar(), ar(imp("p", sha(child),
        iface(PARAMS, [], [port("choice", CHOICE_T), port("board", BOARD_T), port("eligible", OFFERS_T)]))), ar(), ar(arrayOut())));
      const all = new Map([[sha(P2), [unhex(P2)]], [sha(child), [unhex(child)]]]);
      assert.equal(refusal(resolveProgram(unhex(sha(P2)), (pin) => all.get(hex(pin)) ?? [])), `invalid-program [["imports",0],["instructions",0]]`, what);
    }
  });
  test("controls: an empty order on winner chooses m even for L; a repeated pair; the whole row; a constant prefix changes only the pin", () => {
    const runOf = (program: string, pref: "K" | "L" = "K") => {
      const p = preferRun({ program, pref });
      assert.ok(p.r.outcome.ok);
      return p.r.outcome.run;
    };
    const empty = prefer({ board: boardWith(0, FIRST(orderOf())) });
    assert.equal(check(empty), "ok");
    const e = runInstruction(runOf(empty, "L"), 0);
    assert.ok(e.executed);
    assert.equal(e.summary!.winner(0, 0), 0);
    const twice = prefer({ board: boardWith(0, FIRST(orderOf(...O_TERMS, ...O_TERMS))) });
    const whole = prefer({ board: boardWith(0, FIRST(orderOf([row, "asc"]))) });
    const prefixed = prefer({ board: BOARD([["winner", FIRST(orderOf([X.literal("00", "f5"), "asc"], ...O_TERMS))],
      ["verdicts", LIST(fld("value"), orderOf([X.literal("00", "f5"), "desc"], ...O_TERMS))], ["mappings", LIST(fld("mapping"), orderOf())],
      ["values", COLLECT(fld("value"))], ["count", COUNT]]) });
    for (const p of [twice, whole, prefixed]) assert.equal(check(p), "ok");
    assert.notEqual(sha(prefixed), sha(PREFER));
    for (const pref of ["K", "L"] as const) {
      const base = runOf(PREFER, pref);
      const r = runOf(prefixed, pref);
      assert.equal(enc(runCandidate(r, 0).value), enc(runCandidate(base, 0).value));
      const [a, b] = [runInstruction(base, 0), runInstruction(r, 0)];
      assert.ok(a.executed && b.executed);
      assert.deepEqual([b.summary!.ordering(0, 0), b.summary!.ordering(0, 1), b.summary!.group(0)], [a.summary!.ordering(0, 0), a.summary!.ordering(0, 1), a.summary!.group(0)]);
    }
    // The whole-row order is the group order: m first for K.
    const w = runInstruction(runOf(whole), 0);
    assert.ok(w.executed);
    assert.deepEqual(w.summary!.ordering(0, 0), [0, 1, 2]);
    assert.equal(model({ pref: "L" }).board[0]!.winner, 1);
  });
});

/** An output selecting requests as itself. */
function arrayOut() {
  return decl.out("r", ar("0d", ar("0e", ar(ar(tx("key"), ar("0e", ar(ar(tx("destination"), "05"), ar(tx("root"), "05"))))))), ar(tx("requests")));
}

describe("the plan", () => {
  test("names, tags and directions in declaration order; spans of E, each V and each order term, repeats kept", () => {
    const r = checkProgram(unhex(PREFER));
    assert.ok(r.ok);
    const f = programInstruction(r.plan, 0);
    assert.deepEqual(f.reducers, ["winner", "verdicts", "mappings", "values", "count"]);
    assert.deepEqual(f.reducerTags, ["first", "list", "list", "collect", "count"]);
    assert.deepEqual(f.reducerDirections, [["desc", "asc"], ["desc", "asc"], [], null, null]);
    // Each expression's octets, found in order in the hand-encoded program after the previous one.
    const expected: [number[], string][] = [
      [[3], fld("key")],
      [[4, 0, 1, 1, 0, 0], PREF_EQ], [[4, 0, 1, 1, 1, 0], V_],
      [[4, 1, 1, 1], V_], [[4, 1, 1, 2, 0, 0], PREF_EQ], [[4, 1, 1, 2, 1, 0], V_],
      [[4, 2, 1, 1], fld("mapping")],
      [[4, 3, 1, 1], V_],
    ];
    let from = PREFER.indexOf(clean(tx("summarize")));
    const spans = expected.map(([path, e]) => {
      let at = PREFER.indexOf(clean(e), from);
      while (at % 2 !== 0) at = PREFER.indexOf(clean(e), at + 1);
      from = at + clean(e).length;
      return { path, start: at / 2, end: from / 2 };
    });
    assert.deepEqual(f.expressions, spans);
    // The two O's are distinct spans with equal octets.
    assert.notEqual(spans[1]!.start, spans[4]!.start);
    // The choice reads no order: its plan has no reducers.
    assert.deepEqual([programInstruction(r.plan, 1).reducers, programInstruction(r.plan, 1).reducerDirections], [null, null]);
    // Demand: board reads preferred, even through an order only.
    assert.deepEqual(f.parameters, [2]);
    // preferred read only in the later term of mappings' order: winner and verdicts order by value alone.
    const byValue = orderOf([V_, "asc"]);
    const onlyLater = prefer({ board: BOARD([["winner", FIRST(byValue)], ["verdicts", LIST(V_, byValue)],
      ["mappings", LIST(fld("mapping"), orderOf([V_, "asc"], [E_, "desc"]))], ["values", COLLECT(V_)], ["count", COUNT]]) });
    const r2 = checkProgram(unhex(onlyLater));
    assert.ok(r2.ok);
    assert.deepEqual(programInstruction(r2.plan, 0).parameters, [2]);
  });

  test("former local stops: the list constructor and a Bytes selection in an order; the superseded sum and mean stops are faults now (3.51)", () => {
    // Slice 3.51 (docs/alg2/3-51-program-means.md) runs sum and mean: a wrong arity or field is a fault.
    for (const tag of ["sum", "mean"]) {
      assert.equal(check(prefer({ board: boardWith(4, ar(tx(tag))) })), AT0, tag);
      assert.equal(check(prefer({ board: boardWith(4, ar(tx(tag), fld("nosuch"))) })), AT0, tag);
    }
    const listCtor = ar(tx("list"), "02", ar());
    // Superseded deferral (docs/alg2/3-52-collection-items.md): the typed empty List orders now.
    // Superseded by slice 3.56 (docs/alg2/3-56-reference-prefixes.md, item 4): row.value is Text, so
    // prefix of it with itself is a checked Bool order term now; occurrence stays a local stop.
    assert.equal(check(prefer({ board: boardWith(0, FIRST(orderOf([listCtor, "asc"]))) })), "ok");
    const prefixed = ar(tx("prefix"), fld("value"), fld("value"));
    assert.equal(check(prefer({ board: boardWith(0, FIRST(orderOf([prefixed, "asc"]))) })), "ok");
    assert.equal(check(prefer({ board: boardWith(0, FIRST(orderOf([ar(tx("prefix"), fld("value"), fld("mapping")), "asc"]))) })), AT0, "a Ref operand");
    // Superseded by slice 3.57 (docs/alg2/3-57-occurrences.md, item 3): occurrence of two Texts is a type fault.
    assert.equal(check(prefer({ board: boardWith(0, FIRST(orderOf([ar(tx("occurrence"), fld("value"), fld("value")), "asc"]))) })), AT0, "occurrence of Texts");
    // Superseded by slice 3.58 (docs/alg2/3-58-bytes.md, item 4): the Bytes selection that kept the
    // last local stop orders now, by Text or by List(Number); a wrong selector is a fault.
    const bytesLit = ar(tx("literal"), ar("03", ar(tx("text/plain"), bs("00ff"))));
    for (const selector of ["media", "octets"]) {
      assert.equal(check(prefer({ board: boardWith(0, FIRST(orderOf([ar(tx("field"), bytesLit, tx(selector)), "asc"]))) })), "ok", selector);
    }
    assert.equal(check(prefer({ board: boardWith(0, FIRST(orderOf([ar(tx("field"), bytesLit, tx("contents")), "asc"]))) })), AT0, "contents");
    // A Text sum after a malformed first, and before it: the first fault in declaration order either way.
    assert.equal(check(prefer({ board: BOARD([["winner", ar(tx("first"))], ["s", ar(tx("sum"), V_)]]) })), AT0);
    assert.equal(check(prefer({ board: BOARD([["s", ar(tx("sum"), V_)], ["winner", ar(tx("first"))]]) })), AT0);
    // The list constructor after a Text sum is never reached: the sum's fault decides.
    assert.equal(check(prefer({ board: BOARD([["s", ar(tx("sum"), V_)], ["winner", FIRST(orderOf([listCtor, "asc"]))]]) })), AT0);
  });
});
