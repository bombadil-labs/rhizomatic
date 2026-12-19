// Slice 3.52 (docs/alg2/3-52-collection-items.md), evidence 4: collections in a values row, a summary
// term, a correction rule and a call; a direct endpoint selection in a skipped item arm against a
// homonym; two rule sites in the items; a collection passed through a child twice with different
// inputs, expanded beside an equal unrelated input; sparse checking with an absent spare argument
// and a repeated item; inspection misuse, fresh copies, meter reuse and fresh process loads. Every
// expected value, link and count is derived by hand below before any witness call.
//
// Twice (hand). Echo takes xs Set(Text), a Text and one Set({}) and projects its one row to
// {given = xs, made = Set(Text, [a, a])}. Twice calls it as c1 with xs = Set(Text, [p, p, q]) and
// a = "x", then as c2 with xs = Set(Text, [q]) and a = "y". With p = ship and q = block, c1's xs is
// {block, ship}: items 0 and 1 (ship) reach element 1, item 2 (block) element 0. c1's row is
// ({block, ship}, {x}), c2's ({block}, {y}); each made Set has one element from items 0 and 1. open
// expands c1's rows on given: (row, block), (row, ship). other supplies the same row, so openOther gives
// the same two rows, with no producer behind them.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { describe, test } from "node:test";
import { calculationArgument, calculationInstruction, CalculationWork } from "../src/calculation.ts";
import { runCall, runChild, runInstanceInstruction, runInstruction, runResults } from "../src/program.ts";
import {
  bindRule, checkOperation, checkRule, ExpressionWork, inspectItems, ItemInspection, judgeRule, judgmentSite, judgmentTest, makeValue, rulePair, runOperation,
  type OperationRun, type ParameterDeclaration, type ValueType,
} from "../src/value.ts";
import { calculated, inputsOf } from "./calculation-fixture.ts";
import { graphOf, refusal, value } from "./restrictions-helpers.ts";
import { retain, type RetainInputs } from "./retain-fixture.ts";
import { selectionOf } from "./root-fixture.ts";
import { verifyClaim } from "./reproduce-fixture.ts";
import type { Recipient } from "./question-fixture.ts";
import { arg, call, iface, imp, port } from "./calls-fixture.ts";
import { standalone } from "./policy-fixture.ts";
import {
  ar, claimOfItems, clean, decl, enc, fld, itemsOf, KEY_T, keyP, maskOffers, OFFERS_T, offersHex, opd, REQ_T, requestsHex, sha, summarize, tx, X,
} from "./prefer-fixture.ts";
import { compareRun, ctor, model as compareModel } from "./compare-fixture.ts";

const TEXTS = ar("0d", "02");
const ONE_T = ar("0d", ar("0e", ar()));
const ROW_T = ar("0e", ar(ar(tx("given"), TEXTS), ar(tx("made"), TEXTS)));
const ROWS_T = ar("0d", ROW_T);
const OPENED_T = ar("0d", ar("0e", ar(ar(tx("left"), ROW_T), ar(tx("value"), "02"))));
const lit = (s: string) => X.literal("02", tx(s));
const program = (params: string[], imports: string[], instructions: string[], outputs: string[]) =>
  clean(ar(tx("rhizomatic.program"), "02", tx("preview.1"), ar(...params), ar(), ar(...imports), ar(...instructions), ar(...outputs)));

const ECHO_PARAMS = [decl.param("xs", "value", TEXTS), decl.param("a", "value", "02"), decl.param("one", "relation", ONE_T)];
const ECHO = program(ECHO_PARAMS, [], [
  decl.ins("made", ar(tx("project"), opd("one"), X.record(["given", X.param("xs")], ["made", ctor("set", "02", [X.param("a"), X.param("a")])]))),
], [decl.out("rows", ROWS_T, opd("made", "rows"))]);
const echoCall = (xs: string, a: string) => call("echo", [arg("xs", "value", xs), arg("a", "value", lit(a)), arg("one", "relation", opd("one"))], [], ["rows"]);
const TWICE = program(
  [decl.param("p", "value", "02"), decl.param("q", "value", "02"), decl.param("one", "relation", ONE_T), decl.param("other", "relation", ROWS_T)],
  [imp("echo", sha(ECHO), iface(ECHO_PARAMS, [], [port("rows", ROWS_T)]))],
  [
    decl.ins("c1", echoCall(ctor("set", "02", [X.param("p"), X.param("p"), X.param("q")]), "x")),
    decl.ins("c2", echoCall(ctor("set", "02", [X.param("q")]), "y")),
    decl.ins("open", ar(tx("expand"), opd("c1", "rows"), fld("given"))),
    decl.ins("openOther", ar(tx("expand"), opd("other"), fld("given"))),
  ],
  [decl.out("opened", OPENED_T, opd("open", "rows")), decl.out("others", OPENED_T, opd("openOther", "rows")), decl.out("second", ROWS_T, opd("c2", "rows"))],
);
const setP = (...xs: string[]) => ar(...xs.map(tx));
const rowP = (given: string[], made: string[]) => ar(setP(...given), setP(...made));
const C1_ROW = rowP(["block", "ship"], ["x"]);
const twiceArgs = () => [
  ["p", value(standalone("02", tx("ship")))], ["q", value(standalone("02", tx("block")))], ["one", value(standalone(ONE_T, ar(ar())))],
  ["other", value(standalone(ROWS_T, ar(C1_ROW)))],
] as [string, ReturnType<typeof value>][];
const twiceInputs = (): RetainInputs => ({
  selection: () => selectionOf(TWICE, [ECHO]), args: () => twiceArgs(), answers: ["opened", "others", "second"], candidates: [], table: () => [],
});
const never = () => { throw new Error("nothing may be asked"); };

describe("a collection through a child, twice", () => {
  test("values: the call arguments, both children's rows, the two expansions; the child's Set links per call; on execution and on the Basis; verifies offline", () => {
    const p = retain(twiceInputs());
    assert.ok(p.r.outcome.ok, refusal(p.r.outcome as never));
    const run = p.r.outcome.run;
    const opened = standalone(OPENED_T, ar(ar(C1_ROW, tx("block")), ar(C1_ROW, tx("ship"))));
    assert.deepEqual(runResults(run).map((r) => enc(r.value)), [opened, opened, standalone(ROWS_T, ar(rowP(["block"], ["y"])))]);
    const x = itemsOf(p);
    const calc = calculated(x.basis, graphOf(TWICE, [ECHO]));
    const args = [standalone(TEXTS, setP("block", "ship")), standalone("02", tx("x")), standalone(ONE_T, ar(ar()))];
    const args2 = [standalone(TEXTS, setP("block")), standalone("02", tx("y")), standalone(ONE_T, ar(ar()))];
    for (const [k, want, made] of [[0, args, "x"], [1, args2, "y"]] as const) {
      const e = runCall(run, 0, k);
      const c = calculationInstruction(calc, 0, k);
      assert.ok(e.executed && c.executed && c.operation === "call");
      assert.deepEqual([e.arguments.map(enc), c.arguments.map(enc)], [want, want], `call ${k}`);
      // Each child's own project run: its made Set from items 0 and 1, its given a copy of xs with no constructor.
      for (const [label, projectRun] of [
        ["run", (() => {
          const r = runInstanceInstruction(run, runChild(run, 0, k), 0);
          assert.ok(r.executed && r.operation !== null);
          return r.operation;
        })()],
        ["Basis", (() => {
          const r = calculationInstruction(calc, c.child, 0);
          assert.ok(r.executed && r.operation === "project");
          return r.run;
        })()],
      ] as const) {
        const ins = inspectItems(projectRun, 0);
        assert.deepEqual([ins.count, ins.site(0)], [1, { path: [1, 1, 1], kind: "set", items: 2, reached: true, elements: 1 }], `${label} ${k}`);
        assert.equal(enc(ins.collection(0)!), standalone(TEXTS, setP(made)), `${label} ${k}`);
        assert.deepEqual([ins.elements(0), ins.items(0, 0)], [[0, 0], [0, 1]], `${label} ${k}`);
      }
    }
    // The expansions carry no constructor; the one beside them follows only a supplied parameter.
    for (const k of [2, 3]) {
      const e = runInstruction(run, k);
      assert.ok(e.executed && e.operation !== null);
      assert.equal(inspectItems(e.operation, 0).count, 0);
      assert.deepEqual(e.operation.expansionRange(0), [0, 2]);
    }
    // The values of p and q stay bound in the Basis though only a call argument reads them.
    assert.deepEqual([0, 1, 2, 3].map((i) => calculationArgument(calc, 0, i).present), [true, true, true, true]);
    const r: Recipient = twiceInputs();
    assert.equal(verifyClaim(claimOfItems(x), r, { rosters: never, bodies: never, held: never }).r.ok, true);
  });
});

describe("collections in values and a summary term", () => {
  test("a values row with a List and a Set; a collect of a Set and a list of Lists per group, by hand", () => {
    const VAL_T = ar("0e", ar(ar(tx("l"), ar("0c", "02")), ar(tx("s"), TEXTS)));
    const H = program([], [], [
      decl.ins("v", ar(tx("values"), VAL_T, ar(
        X.record(["l", ctor("list", "02", [lit("b"), lit("a"), lit("b")])], ["s", ctor("set", "02", [lit("b"), lit("a"), lit("b")])]),
        X.record(["l", ctor("list", "02", [])], ["s", ctor("set", "02", [])]),
      ))),
    ], [decl.out("v", ar("0d", VAL_T), opd("v", "rows"))]);
    const p = retain({ selection: () => selectionOf(H, []), args: () => [], answers: ["v"], candidates: [], table: () => [] });
    assert.ok(p.r.outcome.ok);
    // Rows by the whole row: l [] before [b, a, b].
    assert.equal(enc(runResults(p.r.outcome.run)[0]!.value), standalone(ar("0d", VAL_T), ar(ar(ar(), ar()), ar(setP("b", "a", "b"), setP("a", "b")))));
    const x = itemsOf(p);
    calculated(x.basis, graphOf(H, []));
    assert.equal(verifyClaim(claimOfItems(x), { selection: () => selectionOf(H, []), args: () => [], answers: ["v"], candidates: [], table: () => [] },
      { rosters: never, bodies: never, held: never }).r.ok, true);

    // §24's offers at mask 7, grouped on key for {t}: collect Set(Text, [value, "x"]) and list of List(Text, [value]) in input order.
    const OUT_T = ar("0d", ar("0e", ar(ar(tx("key"), KEY_T), ar(tx("seen"), ar("0d", TEXTS)), ar(tx("vs"), ar("0c", ar("0c", "02"))))));
    const S = program([decl.param("requests", "relation", REQ_T), decl.param("offers", "relation", OFFERS_T)], [], [
      decl.ins("s", summarize(opd("requests"), opd("offers"), fld("key"), [
        ["seen", ar(tx("collect"), ctor("set", "02", [fld("value"), lit("x")]))],
        ["vs", ar(tx("list"), ctor("list", "02", [fld("value")]), ar())],
      ])),
    ], [decl.out("s", OUT_T, opd("s", "rows"))]);
    const inputs = {
      selection: () => selectionOf(S, []), args: () => [["requests", value(requestsHex(["t"]))], ["offers", value(offersHex(maskOffers(7)))]] as never,
      answers: ["s"], candidates: [], table: () => [],
    };
    const q = retain(inputs);
    assert.ok(q.r.outcome.ok);
    // m ship, n block, p ship: seen {{block, x}, {ship, x}}; vs [[ship], [block], [ship]].
    assert.equal(enc(runResults(q.r.outcome.run)[0]!.value),
      standalone(OUT_T, ar(ar(keyP("t"), ar(setP("block", "x"), setP("ship", "x")), ar(setP("ship"), setP("block"), setP("ship"))))));
    const y = itemsOf(q);
    calculated(y.basis, graphOf(S, []));
    assert.equal(verifyClaim(claimOfItems(y), inputs, { rosters: never, bodies: never, held: never }).r.ok, true);
  });
});

describe("a parameter read only inside an item", () => {
  test("in a skipped arm it still belongs to the Basis; an absent spare argument is bound sparsely; a repeated item adds binding visits apart from executed work", () => {
    // Compare's first three instructions with ordered's List replaced; spare (Text) read only in the
    // skipped arm of the item; unused (Text) read nowhere, so the Basis leaves it out.
    const withItems = (items: string[]) => compareRunProgram(ctor("list", "02", items));
    const ITEM = X.if(X.literal("00", "f5"), X.field(X.field(X.row, "left"), "value"), X.param("spare"));
    const once = withItems([ITEM]);
    const twice = withItems([ITEM, ITEM]);
    const meters = [once, twice].map((h) => {
      const p = retain({
        selection: () => selectionOf(h, []), answers: ["ordered"], candidates: [], table: () => [],
        args: () => [["offers", value(offersHex(maskOffers(7)))], ["spare", value(standalone("02", tx("s")))], ["unused", value(standalone("02", tx("u")))]] as never,
      });
      assert.ok(p.r.outcome.ok, refusal(p.r.outcome as never));
      const basis = itemsOf(p).basis;
      const m = new CalculationWork();
      const c = calculated(inputsOf(basis, graphOf(h, [])), null, m);
      // offers 0, spare 1 present; unused 2 absent.
      assert.deepEqual([0, 1, 2].map((i) => calculationArgument(c, 0, i).present), [true, true, false]);
      return m;
    });
    // The sparse walk visits each root once: ITEM has six nodes (if, literal, field, field, row, param).
    assert.equal(meters[1]!.expression.lookups - meters[0]!.expression.lookups, 6);
    // Each of the three pairs runs the chosen arm of one more item: if, literal, field, field, row: five occurrences.
    assert.equal(meters[1]!.expression.executed - meters[0]!.expression.executed, 3 * 5);
  });
});
const SPARE = [decl.param("spare", "value", "02"), decl.param("unused", "value", "02")];
function compareRunProgram(orderedX: string): string {
  return clean(ar(tx("rhizomatic.program"), "02", tx("preview.1"), ar(decl.param("offers", "relation", OFFERS_T), ...SPARE), ar(), ar(),
    ar(
      decl.ins("cross", ar(tx("join"), opd("offers"), opd("offers"), fld("key"), fld("key"))),
      decl.ins("pairs", ar(tx("where"), opd("cross", "rows"), X.bin("lt", X.field(X.field(X.row, "left"), "mapping"), X.field(X.field(X.row, "right"), "mapping")))),
      decl.ins("ordered", ar(tx("project"), opd("pairs", "rows"), X.record(["key", X.field(X.field(X.row, "left"), "key")], ["verdicts", orderedX]))),
    ),
    ar(decl.out("ordered", ar("0d", ar("0e", ar(ar(tx("key"), KEY_T), ar(tx("verdicts"), ar("0c", "02"))))), opd("ordered", "rows")))));
}

// ---------------------------------------------------------------------------------------------
// Rules

describe("collections in a correction rule", () => {
  type Ty = ValueType;
  const ref: Ty = { kind: "ref" };
  const text: Ty = { kind: "text" };
  const num: Ty = { kind: "number" };
  const bool: Ty = { kind: "bool" };
  const key: Ty = { kind: "key" };
  const option = (of: Ty): Ty => ({ kind: "option", of });
  const set = (of: Ty): Ty => ({ kind: "set", of });
  const make = (t: Ty, v: unknown) => {
    const r = makeValue(t, v);
    assert.ok(r.ok);
    return r.value;
  };
  const unhex = (h: string) => Uint8Array.from(Buffer.from(h, "hex"));
  const A = "6f42211d68b5711fbcf8baf97047eae2af0f1addc6fc2bca647b89c26cbe7a65";
  const F = "21062aaee092a24b81ec054a41d2819704810201e0ed72af0cd34f602555cbe5";
  const RefT = (h: string) => ({ kind: "ref", address: unhex(h) });
  const pairTy: Ty = { kind: "record", fields: [["source", ref], ["target", ref]] };
  const pointerTy: Ty = { kind: "record", fields: [["context", option(text)], ["position", num], ["ref", ref], ["role", text], ["target", { kind: "target" }]] };
  const ptr = (position: number, role: string, context: string | null) => make(pointerTy, [
    ["context", context === null ? { kind: "none" } : { kind: "some", value: { kind: "text", value: context } }],
    ["position", { kind: "number", numerator: BigInt(position), denominator: 1n }], ["ref", RefT(A)], ["role", { kind: "text", value: role }], ["target", RefT(F)],
  ]);
  const AF = make(pairTy, [["source", RefT(A)], ["target", RefT(F)]]);
  // discovery §12: a → f by "uses" at 0 and 1 and "quotes" at 2 in context c.
  const GROUP = [ptr(0, "uses", null), ptr(1, "uses", null), ptr(2, "quotes", "c")];
  const row = ["row"];
  const P = ["field", row, "p"];
  const role = (r: string) => ["eq", ["field", P, "role"], ["literal", make(text, { kind: "text", value: r })]];
  const TRUE = ["literal", make(bool, { kind: "bool", value: true })];
  const FALSE = ["literal", make(bool, { kind: "bool", value: false })];
  test("two rule sites in one Set's items keep their own numbers and witnesses", () => {
    const test0 = ["member", TRUE, ["set", bool, [["matching", role("uses")], ["matching", role("quotes")]]]];
    const plan = checkRule([[[test0, "suppress"]], "ignore"], []);
    assert.ok(plan.ok);
    const bound = bindRule(plan.plan, []);
    assert.ok(bound.ok);
    const j = judgeRule(bound.rule, AF, GROUP);
    assert.deepEqual([judgmentSite(j, 0, 0).witnesses, judgmentSite(j, 0, 1).witnesses], [[0, 1], [2]]);
    // The same two forms in a List: the same numbering in written order.
    const listed = checkRule([[[["eq", ["list", bool, [["matching", role("quotes")], ["matching", role("uses")]]], ["list", bool, [TRUE, TRUE]]], "suppress"]], "ignore"], []);
    assert.ok(listed.ok);
    const rebound = bindRule(listed.plan, []);
    assert.ok(rebound.ok);
    const k = judgeRule(rebound.rule, AF, GROUP);
    assert.deepEqual([judgmentSite(k, 0, 0).witnesses, judgmentSite(k, 0, 1).witnesses], [[2], [0, 1]]);
    // Each item reads its own site's outcome: [uses, absent] is [true, false], so the test holds.
    const own = checkRule([[[["eq", ["list", bool, [["matching", role("uses")], ["matching", role("absent")]]], ["list", bool, [TRUE, FALSE]]], "suppress"]],
      "ignore"], []);
    assert.ok(own.ok);
    const ownBound = bindRule(own.plan, []);
    assert.ok(ownBound.ok);
    const o = judgeRule(ownBound.rule, AF, GROUP);
    assert.deepEqual([judgmentTest(o, 0), judgmentSite(o, 0, 0).witnesses, judgmentSite(o, 0, 1).witnesses], [true, [0, 1], []]);
  });
  test("a direct endpoint selection inside a skipped item arm joins the pair type; a homonym in a constructed record does not", () => {
    const keys = set(key);
    const NO_KEYS = ["literal", make(keys, [])];
    const hidden = ["eq", ["list", keys, [["if", FALSE, ["field", row, "sourceSigners"], NO_KEYS]]], ["list", keys, []]];
    const homonym = ["eq", ["list", keys, [["field", ["record", [["sourceSigners", NO_KEYS]]], "sourceSigners"]]], ["list", keys, []]];
    const a = checkRule([[[hidden, "dispute"]], "ignore"], []);
    const b = checkRule([[[homonym, "dispute"]], "ignore"], []);
    assert.ok(a.ok && b.ok);
    assert.deepEqual([rulePair(a.plan).endpoints, rulePair(b.plan).endpoints], [["sourceSigners"], []]);
    // Inside a predicate the selection is on row.pair.
    const inPredicate = ["matching", ["eq", ["set", keys, [["if", FALSE, ["field", ["field", row, "pair"], "targetSigners"], NO_KEYS]]], ["set", keys, []]]];
    const c = checkRule([[[inPredicate, "dispute"]], "ignore"], []);
    assert.ok(c.ok);
    assert.deepEqual(rulePair(c.plan).endpoints, ["targetSigners"]);
  });
});

// ---------------------------------------------------------------------------------------------
// Inspection misuse and costs

describe("inspection: misuse, copies, meters and module loads", () => {
  const decls: ParameterDeclaration[] = [["A", "relation", { kind: "set", of: { kind: "record", fields: [["v", { kind: "text" }]] } }]];
  const T = (s: string) => ({ kind: "text", value: s });
  const A = makeValue(decls[0]![2], [[["v", T("a")]], [["v", T("b")]]]);
  assert.ok(A.ok);
  const opOf = (item: unknown) => {
    const c = checkOperation(item, decls);
    assert.ok(c.ok);
    const r = runOperation(c.operation, [["A", A.value]]);
    assert.ok(r.ok);
    return r.run;
  };
  const V = ["field", ["row"], "v"];
  const PROJECT = opOf(["project", ["A"], ["record", [["s", ["set", { kind: "text" }, [V, V]]]]]]);
  test("a forged or proxied run, another kind or a bad meter is TypeError; a bad position, site, item or element RangeError", () => {
    assert.throws(() => inspectItems({} as never, 0), TypeError);
    assert.throws(() => inspectItems(new Proxy(PROJECT, {}) as OperationRun, 0), TypeError);
    assert.throws(() => inspectItems(opOf(["where", ["A"], ["eq", V, V]]), 0), TypeError);
    assert.throws(() => inspectItems(opOf(["join", ["A"], ["A"], V, V]), 99), TypeError, "the kind before the position");
    assert.throws(() => inspectItems(PROJECT, 0, {} as never), TypeError);
    for (const bad of [-1, 2, 1.5, "0", -0, Number.NaN]) assert.throws(() => inspectItems(PROJECT, bad as never), RangeError, String(bad));
    const ins = inspectItems(PROJECT, 0);
    for (const bad of [-1, 1, 0.5]) assert.throws(() => ins.site(bad), RangeError);
    assert.throws(() => ins.element(0, 2), RangeError);
    assert.throws(() => ins.items(0, 1), RangeError);
    assert.throws(() => new (ItemInspection as unknown as new (...xs: unknown[]) => unknown)(Symbol("x"), {}), TypeError);
    // The expansion of an expression with no constructor has no site to open.
    assert.throws(() => inspectItems(opOf(["expand", ["A"], ["some", V]]), 0).site(0), RangeError);
  });
  test("returned arrays are fresh; a caller's meter counts one bounded evaluation of the selected input and accumulates on reuse", () => {
    const ins = inspectItems(PROJECT, 1);
    const site = ins.site(0);
    site.path.push(9);
    const elements = ins.elements(0);
    elements[0] = 7;
    const items = ins.items(0, 0);
    items.push(5);
    assert.deepEqual([ins.site(0).path, ins.elements(0), ins.items(0, 0)], [[1, 0, 1], [0, 0], [0, 1]]);
    // One evaluation of row 1 alone: record, set and two fields of the row, 1 + 1 + 2 × 2 = 6 occurrences;
    // one comparison of b with b, one component; one constructed record and one Set.
    const m = new ExpressionWork();
    inspectItems(PROJECT, 1, m);
    assert.deepEqual([m.executed, m.values.comparisons, m.values.components], [6, 1, 1]);
    inspectItems(PROJECT, 0, m);
    assert.deepEqual([m.executed, m.values.comparisons, m.values.components], [12, 2, 2]);
    // The run itself is unchanged by inspection.
    const links = PROJECT.links();
    assert.ok(links.kind === "project");
    assert.deepEqual(links.contributors, [[0], [1]]);
  });
  test("each changed source module loaded first: a constructor checks, runs and is inspected in a fresh process", () => {
    for (const first of ["value", "internal/program", "program", "calculation"]) {
      const probe = spawnSync(process.execPath, ["--max-old-space-size=1500", "--input-type=module", "-e", `
        import assert from "node:assert/strict";
        const load = name => import(new URL(name + ".ts", ${JSON.stringify(new URL("../src/", import.meta.url))}));
        await load(${JSON.stringify(first)});
        const { checkOperation, runOperation, makeValue, inspectItems, ItemInspection } = await load("value");
        const t = { kind: "text" };
        const A = makeValue({ kind: "set", of: { kind: "record", fields: [["v", t]] } }, [[["v", { kind: "text", value: "a" }]]]).value;
        const c = checkOperation(["project", ["A"], ["record", [["s", ["set", t, [["field", ["row"], "v"], ["field", ["row"], "v"]]]]]]],
          [["A", "relation", { kind: "set", of: { kind: "record", fields: [["v", t]] } }]]);
        const r = runOperation(c.operation, [["A", A]]);
        const ins = inspectItems(r.run, 0);
        assert.deepEqual([ins.count, ins.elements(0), ins.items(0, 0)], [1, [0, 0], [0, 1]]);
        assert.throws(() => inspectItems({}, 0), TypeError);
        assert.ok(ins instanceof ItemInspection);
      `], { timeout: 60_000, encoding: "utf8" });
      assert.equal(probe.status, 0, `${first}: ${probe.stderr}`);
    }
  });
  test("Compare's distinct row at mask 7 inspected with a fresh meter: 11 occurrences, one Text comparison", () => {
    const p = compareRun();
    assert.ok(p.r.outcome.ok);
    const e = runInstruction(p.r.outcome.run, 3);
    assert.ok(e.executed && e.operation !== null);
    const m = new ExpressionWork();
    inspectItems(e.operation, 0, m);
    // record, key (field, field, row), set, L and R (field, field, row each): 1 + 3 + 1 + 3 + 3.
    assert.deepEqual([m.executed, m.values.comparisons], [11, 1]);
    assert.equal(compareModel(7).pairs[0]!.set.length, 2);
  });
});
