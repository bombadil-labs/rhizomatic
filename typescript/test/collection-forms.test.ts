// Slice 3.52 (docs/alg2/3-52-collection-items.md), evidence 3: the List and Set constructors of 11 §2
// checked and run on their own, with supplied types: arity, T, the items array, item typing against T
// by full equality, occurrence counts and room, cycles against repeated host syntax, armed getters,
// binder scope, type and depth edges, scalar Text order, exact Numbers, nested Sets, Options, records,
// membership and a List inside a Set; and evaluation order with each item's own charges. Every
// expected value, count and position is written by hand from 01 §1, 07 §1 and the brief before any
// witness call.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { ExecutionLimit } from "../src/assertion.ts";
import {
  checkExpression, checkOperation, ExpressionWork, expressionType, inspectItems, inspectValue, makeValue, runExpression, runOperation, Value,
  type ParameterDeclaration, type ValueInput, type ValueType,
} from "../src/value.ts";

type Ty = ValueType;
const bool: Ty = { kind: "bool" };
const num: Ty = { kind: "number" };
const text: Ty = { kind: "text" };
const ref: Ty = { kind: "ref" };
const option = (of: Ty): Ty => ({ kind: "option", of });
const list = (of: Ty): Ty => ({ kind: "list", of });
const set = (of: Ty): Ty => ({ kind: "set", of });
const record = (...fields: [string, Ty][]): Ty => ({ kind: "record", fields });
const tuple = (...items: Ty[]): Ty => ({ kind: "tuple", items });

const B = (value: boolean) => ({ kind: "bool", value }) as const;
const N = (n: bigint | number, d: bigint | number = 1n) => ({ kind: "number", numerator: BigInt(n), denominator: BigInt(d) }) as const;
const T = (value: string) => ({ kind: "text", value }) as const;
function make(type: Ty, input: unknown): Value {
  const r = makeValue(type, input);
  assert.ok(r.ok, `makeValue refused ${JSON.stringify(type)}`);
  return r.value;
}
type X = unknown[];
const lit = (v: Value): X => ["literal", v];
const row: X = ["row"];
const field = (e: unknown, s: string | number): X => ["field", e, s];
const param = (n: string): X => ["param", n];
const L = (t: Ty, items: unknown[]): X => ["list", t, items];
const S = (t: Ty, items: unknown[]): X => ["set", t, items];
const TRUE = make(bool, B(true));
const FALSE = make(bool, B(false));
const text_ = (s: string) => lit(make(text, T(s)));
const num_ = (n: bigint | number, d: bigint | number = 1n) => lit(make(num, N(n, d)));

const invalid = (syntax: unknown, rowType?: Ty, params: readonly ParameterDeclaration[] = [], what?: string) =>
  assert.deepEqual(checkExpression(syntax, rowType, params), { ok: false, reason: "invalid-program" }, what);
function checked(syntax: unknown, rowType?: Ty, params: readonly ParameterDeclaration[] = [], m?: ExpressionWork) {
  const r = checkExpression(syntax, rowType, params, m);
  // No message reads the syntax: a test may count its reads.
  if (!r.ok) assert.fail("the expression checks");
  return r.expression;
}
function evaluated(syntax: unknown, m?: ExpressionWork): ValueInput {
  const r = runExpression(checked(syntax), undefined, [], m);
  assert.ok(r.ok);
  return inspectValue(r.value).value;
}

describe("check: arity, T and the items array", () => {
  test("arity three; T a valid type; the items a sequence; each item has exactly type T", () => {
    for (const tag of ["list", "set"]) {
      invalid([tag], undefined, [], `${tag} alone`);
      invalid([tag, bool], undefined, [], `${tag} without items`);
      invalid([tag, bool, [], []], undefined, [], `${tag} with an extra operand`);
      invalid([tag, [lit(TRUE)]], undefined, [], `${tag} without T`);
      invalid([tag, { kind: "nope" }, []], undefined, [], `${tag} with a bad type`);
      invalid([tag, "bool", []], undefined, [], `${tag} with a Text type`);
      invalid([tag, bool, false], undefined, [], `${tag} with false items`);
      invalid([tag, bool, { length: 0 }], undefined, [], `${tag} with an array-like`);
      invalid([tag, bool, [true]], undefined, [], `${tag} with a bare item`);
      // T decides the item type, never the first item: two agreeing items of the wrong type are invalid.
      invalid([tag, text, [lit(TRUE), lit(TRUE)]], undefined, [], `${tag} infers nothing from the first item`);
      // Every item is checked, the last included.
      invalid([tag, bool, [lit(TRUE), lit(TRUE), text_("x")]], undefined, [], `${tag} last item`);
      // Full type equality: Option(Bool) and a record with another name are not Bool or that record.
      invalid([tag, bool, [["some", lit(TRUE)]]], undefined, [], `${tag} Some(Bool)`);
      invalid([tag, record(["a", bool]), [["record", [["b", lit(TRUE)]]]]], undefined, [], `${tag} record names`);
      assert.ok(checkExpression([tag, record(["a", bool]), [["record", [["a", lit(TRUE)]]]]], undefined, []).ok);
    }
  });
  test("the inferred type includes its wrapper, even empty; the literal Set is still strict", () => {
    const m = new ExpressionWork();
    const e = checked(L(set(num), []), undefined, [], m);
    assert.deepEqual(expressionType(e), list(set(num)));
    // T's two declaration nodes, the wrapper's three inferred nodes, one occurrence.
    assert.deepEqual([m.declarationNodes, m.inferredNodes, m.checked], [2, 3, 1]);
    assert.deepEqual(expressionType(checked(S(bool, []))), set(bool));
    assert.equal(makeValue(set(bool), [B(true), B(true)]).ok, true, "a supplied input is canonicalized by makeValue");
  });
  test("first fault in order: arity, then T, then items left to right; a Bytes selection is an ordinary item (3.58)", () => {
    // Superseded stop (docs/alg2/3-56-reference-prefixes.md, item 4): prefix is a checked Bool item
    // now, a type fault in a List(Text).
    assert.ok(checkExpression(L(bool, [["prefix", text_("a"), text_("a")]]), undefined, []).ok);
    invalid(L(text, [["prefix", text_("a"), text_("a")]]), undefined, [], "a Bool item in List(Text)");
    // Superseded by slice 3.57 (docs/alg2/3-57-occurrences.md, item 3): occurrence of two Texts is a type fault.
    invalid(L(text, [["occurrence", text_("a"), text_("a")]]), undefined, [], "occurrence of Texts");
    // Superseded stop (docs/alg2/3-58-bytes.md, item 4): the Bytes selection, of type Text, is a
    // checked item now. The order holds with a valid item in place of the stop: arity, then T, then
    // each item left to right, so a later item's fault is reached and decides.
    const bytes = lit(make({ kind: "bytes" }, { kind: "bytes", media: "text/plain", contents: new Uint8Array([0]) }));
    const media = field(bytes, "media");
    assert.deepEqual(expressionType(checked(L(text, [media]))), list(text));
    invalid(L({ kind: "nope" } as never, [media]), undefined, [], "T before the items");
    invalid(["list", text, [media], []], undefined, [], "arity before T and items");
    invalid(L(text, [["nope"], media]), undefined, [], "an earlier item's fault");
    invalid(L(text, [media, ["nope"]]), undefined, [], "a later item's fault after a valid selection");
    invalid(L(text, [lit(TRUE), media]), undefined, [], "an earlier item's type fault");
    invalid(L(text, [field(bytes, "octets")]), undefined, [], "a List(Number) item in List(Text)");
    assert.deepEqual(expressionType(checked(L(list(num), [field(bytes, "octets")]))), list(list(num)));
  });
  test("one occurrence for the constructor and one per item, none for T or the items array", () => {
    const m = new ExpressionWork();
    checked(S(bool, [lit(TRUE), lit(FALSE), lit(TRUE)]), undefined, [], m);
    assert.equal(m.checked, 4);
    const r = new ExpressionWork();
    assert.deepEqual(evaluated(S(bool, [lit(TRUE), lit(FALSE), lit(TRUE)]), r), [B(false), B(true)]);
    assert.equal(r.executed, 4);
  });
});

describe("check: occurrence room, cycles, repeated host syntax and getters", () => {
  test("room for the items' length is checked before any entry is read", () => {
    const armed = (length: number) => {
      const items: unknown[] = new Array(length);
      Object.defineProperty(items, 0, { get() { throw new Error("entry read"); } });
      return items;
    };
    // The constructor takes one of 65,536 occurrences; 65,535 items fit by count and the first entry is read.
    assert.throws(() => checkExpression(L(bool, armed(65_535)), undefined, []), /entry read/);
    assert.throws(() => checkExpression(L(bool, armed(65_536)), undefined, []), ExecutionLimit);
    assert.throws(() => checkExpression(S(bool, armed(65_536)), undefined, []), ExecutionLimit);
    // Inside a record the record's own field count is reserved first.
    assert.throws(() => checkExpression(["record", [["a", L(bool, armed(65_534))]]], undefined, []), /entry read/);
    assert.throws(() => checkExpression(["record", [["a", L(bool, armed(65_535))]]], undefined, []), ExecutionLimit);
  });
  test("a cycle through the items is invalid; the same item object twice is two occurrences, each read and run", () => {
    const cyclic: unknown[] = ["list", bool, []];
    (cyclic[2] as unknown[]).push(cyclic);
    invalid(cyclic);
    const shared = ["not", lit(TRUE)];
    const m = new ExpressionWork();
    checked(L(bool, [shared, shared]), undefined, [], m);
    assert.equal(m.checked, 5);
    const r = new ExpressionWork();
    assert.deepEqual(evaluated(L(bool, [shared, shared]), r), [B(false), B(false)]);
    assert.equal(r.executed, 5);
    // A Set of the same object twice still has two item positions and one element.
    assert.deepEqual(evaluated(S(bool, [shared, shared])), [B(false)]);
  });
  test("each field of the constructor is read once per appearance, a repeated constructor once per appearance", () => {
    const reads = { length: 0, t: 0, items: 0, entry: 0 };
    const items = [lit(TRUE)];
    Object.defineProperty(items, 0, { get() { reads.entry += 1; return lit(TRUE); } });
    const ctorX: unknown[] = new Proxy(["set", bool, items], {
      get(target, p, receiver) {
        if (p === "length") reads.length += 1;
        if (p === "1") reads.t += 1;
        if (p === "2") reads.items += 1;
        return Reflect.get(target, p, receiver);
      },
    });
    checked(ctorX);
    assert.deepEqual(reads, { length: 1, t: 1, items: 1, entry: 1 });
    checked(["record", [["a", ctorX], ["b", ctorX]]]);
    assert.deepEqual(reads, { length: 3, t: 3, items: 3, entry: 3 });
  });
});

describe("check: binders and limits", () => {
  const P: ParameterDeclaration[] = [["x", "value", option(num)]];
  test("a binder in one item is not visible in the next; an enclosing binder is; a binder may not take a parameter's name", () => {
    const bound = ["case", param("x"), num_(0), "v", ["local", "v"]];
    assert.ok(checkExpression(L(num, [bound, bound]), undefined, P).ok);
    invalid(L(num, [bound, ["local", "v"]]), undefined, P, "a sibling item's binder");
    assert.ok(checkExpression(["case", param("x"), L(num, []), "v", L(num, [["local", "v"], ["local", "v"]])], undefined, P).ok);
    invalid(L(num, [["case", param("x"), num_(0), "x", num_(1)]]), undefined, P, "a binder named like a parameter");
    invalid(["case", param("x"), L(num, []), "v", L(num, [["case", param("x"), num_(0), "v", num_(1)]])], undefined, P, "an active binder reused");
  });
  test("depth: an item at level 128 fits and at 129 stops; T and its wrapper within 128 type levels", () => {
    const nested = (n: number) => {
      // n constructors, each holding the next, around one literal.
      let e: unknown = lit(TRUE);
      let t: Ty = bool;
      for (let i = 0; i < n; i += 1) {
        e = L(t, [e]);
        t = list(t);
      }
      return e;
    };
    assert.ok(checkExpression(nested(127), undefined, []).ok);
    assert.throws(() => checkExpression(nested(128), undefined, []), ExecutionLimit);
    let deep: Ty = bool;
    for (let i = 0; i < 126; i += 1) deep = option(deep);
    // deep has 127 levels: List(deep) has 128 and fits; List(Option(deep)) has 129 and stops, even empty.
    assert.ok(checkExpression(L(deep, []), undefined, []).ok);
    assert.throws(() => checkExpression(S(option(deep), []), undefined, []), ExecutionLimit);
  });
  test("size: T shares 65,536 declaration nodes; the wrapper counts in the inferred size", () => {
    const bools = (n: number) => tuple(...Array.from({ length: n }, () => bool));
    // A tuple of 65,534 Bools has 65,535 nodes: List of it has 65,536 and fits.
    assert.ok(checkExpression(L(bools(65_534), []), undefined, []).ok);
    // 65,535 Bools: T fits the declaration allowance at 65,536, the inferred List does not.
    assert.throws(() => checkExpression(L(bools(65_535), []), undefined, []), /inferred type exceeds/);
    // T and a declaration share one allowance: a 65,000-node parameter leaves no room for a 537-node T.
    const big: ParameterDeclaration[] = [["p", "value", bools(64_999)]];
    assert.ok(checkExpression(L(bools(535), []), undefined, big).ok);
    assert.throws(() => checkExpression(L(bools(536), []), undefined, big), ExecutionLimit);
  });
  for (const tag of ["list", "set"]) {
    test(`empty ${tag}: the payload node must fit beside the complete type`, () => {
      // Tuple type, collection type and empty payload add three nodes to the Bool fields.
      const empty = (n: number) => checked([tag, { kind: "tuple", items: Array(n).fill(bool) }, []]);
      const m = new ExpressionWork();
      assert.ok(runExpression(empty(65_533), undefined, [], m).ok);
      assert.equal(m.constructedNodes, 65_536);
      const tooWide = empty(65_534);
      assert.throws(() => runExpression(tooWide, undefined, [], m), ExecutionLimit);
      assert.deepEqual([m.executed, m.constructedNodes], [2, 65_536]);
    });
  }
});

describe("run: order, coalescing and exact comparison", () => {
  test("Text by scalar order: aa before b although b encodes shorter; U+FF61 before U+10000 although UTF-16 orders them the other way", () => {
    assert.deepEqual(evaluated(S(text, [text_("b"), text_("aa")])), [T("aa"), T("b")]);
    assert.deepEqual(evaluated(S(text, [text_("\u{10000}"), text_("｡")])), [T("｡"), T("\u{10000}")]);
    // A List keeps written order.
    assert.deepEqual(evaluated(L(text, [text_("b"), text_("aa")])), [T("b"), T("aa")]);
  });
  test("exact Numbers: 1/2 + 1/2 equals 1 and coalesces; 1 + 2⁻⁶⁰ stays apart; each item's arithmetic is charged once", () => {
    const half = ["add", num_(1, 2), num_(1, 2)];
    const tiny = num_((1n << 60n) + 1n, 1n << 60n);
    const m = new ExpressionWork();
    assert.deepEqual(evaluated(S(num, [half, num_(1), tiny, half]), m), [N(1), N((1n << 60n) + 1n, 1n << 60n)]);
    // 1/2 + 1/2 (docs/alg2/3-13-sensors.md): octet widths a = b = c = d = 1, W = max(2, 2) + 1 = 3;
    // 1 + 1 + 1 + 3 + 3 × 2 = 12 units, twice.
    assert.equal(m.arithmeticUnits, 24);
    assert.equal(m.executed, 1 + 3 + 1 + 1 + 3);
  });
  test("nested Sets, Options, records and a List inside a Set; membership of a constructed Set", () => {
    const ab = S(text, [text_("a"), text_("b")]);
    const ba = S(text, [text_("b"), text_("a")]);
    assert.deepEqual(evaluated(S(set(text), [ab, ba])), [[T("a"), T("b")]]);
    assert.deepEqual(evaluated(S(option(num), [["none", num], ["some", num_(1)], ["none", num]])), [{ kind: "none" }, { kind: "some", value: N(1) }]);
    const r = (a: number, b: string) => ["record", [["a", num_(a)], ["b", text_(b)]]];
    assert.deepEqual(evaluated(S(record(["a", num], ["b", text]), [r(2, "x"), r(1, "y"), r(2, "x")])),
      [[["a", N(1)], ["b", T("y")]], [["a", N(2)], ["b", T("x")]]]);
    const l = (...xs: string[]) => L(text, xs.map(text_));
    assert.deepEqual(evaluated(S(list(text), [l("a", "b"), l("a"), l("a", "b"), l()])), [[], [T("a")], [T("a"), T("b")]]);
    assert.deepEqual(evaluated(["member", text_("b"), ab]), B(true));
    assert.deepEqual(evaluated(["member", text_("c"), ab]), B(false));
    assert.deepEqual(evaluated(["member", l("a"), S(list(text), [l("a", "b"), l("a")])]), B(true));
  });
});

describe("inspect: sites, both link directions and unchosen arms", () => {
  test("inspection of one expand input has fresh steps after the run spends its last step", () => {
    // 16,382 leaves and 16,381 conjunctions, then if, List, field, row and literal.
    // Only the chosen arm runs. 32 inputs × 32,768 steps exhaust the allowance.
    const condition = (n: number): X => n === 1 ? lit(TRUE) : ["and", condition(Math.floor(n / 2)), condition(Math.ceil(n / 2))];
    const e = ["if", condition(16_382), L(bool, [field(row, "flag"), lit(FALSE)]), L(bool, [])];
    const ty = set(record(["flag", bool], ["i", num]));
    const c = checkOperation(["expand", ["A"], e], [["A", "relation", ty]]);
    assert.ok(c.ok);
    const rows = make(ty, Array.from({ length: 32 }, (_, i) => [["flag", B(i >= 16)], ["i", N(i)]]));
    const m = new ExpressionWork();
    const r = runOperation(c.operation, [["A", rows]], m);
    assert.ok(r.ok);
    assert.equal(m.executed, 1_048_576);
    const last = inspectItems(r.run, 31, m);
    assert.deepEqual(inspectValue(last.collection(0)!).value, [B(true), B(false)]);
    assert.equal(last.collection(1), null);
    assert.equal(m.executed, 1_048_576 + 32_768);
    const first = inspectItems(r.run, 0, m);
    assert.deepEqual(inspectValue(first.collection(0)!).value, [B(false), B(false)]);
    assert.deepEqual(first.elements(0), [0, 1]);
    assert.equal(m.executed, 1_048_576 + 2 * 32_768);
  });
  const A = record(["x", option(num)], ["y", text]);
  const decls: ParameterDeclaration[] = [["A", "relation", set(A)]];
  const rowsOf = (...rs: [ValueInput, string][]) => make(set(A), rs.map(([x, y]) => [["x", x], ["y", T(y)]]));
  const project = (e: unknown) => {
    const c = checkOperation(["project", ["A"], ["record", [["v", e]]]], decls);
    assert.ok(c.ok);
    return c.operation;
  };
  const Y = field(row, "y");
  test("an empty arm, a skipped arm, a chosen option binder, equal sibling sites and a nested constructor", () => {
    const shared = L(text, [Y]);
    const e = ["tuple", [
      ["case", field(row, "x"), S(text, []), "v", S(text, [Y, Y])],
      shared,
      shared,
      S(list(text), [L(text, [Y, text_("z")]), L(text, [Y, text_("z")])]),
    ]];
    const run = runOperation(project(e), [["A", rowsOf([{ kind: "none" }, "a"], [{ kind: "some", value: N(1) }, "b"])]]);
    assert.ok(run.ok);
    // Input 0 has None: the empty arm runs and the binder arm does not. Input 1 has Some: the reverse.
    const sitesOf = (i: number) => {
      const ins = inspectItems(run.run, i);
      return Array.from({ length: ins.count }, (_, k) => ins.site(k));
    };
    // Paths from the projection's record: field v at [1, 0, 1], the tuple's items at [1, i] below it, a
    // case's None and Some arms at [2] and [4], a constructor's items at [2, j]. Sites in preorder.
    const V = [1, 0, 1];
    const P = [[...V, 1, 0, 2], [...V, 1, 0, 4], [...V, 1, 1], [...V, 1, 2], [...V, 1, 3], [...V, 1, 3, 2, 0], [...V, 1, 3, 2, 1]];
    const none = sitesOf(0);
    assert.deepEqual(none.map((s) => [s.path, s.kind, s.items, s.reached, s.elements]), [
      [P[0], "set", 0, true, 0], [P[1], "set", 2, false, null], [P[2], "list", 1, true, 1], [P[3], "list", 1, true, 1],
      [P[4], "set", 2, true, 1], [P[5], "list", 2, true, 2], [P[6], "list", 2, true, 2],
    ]);
    const some = sitesOf(1);
    assert.deepEqual(some.map((s) => [s.reached, s.elements]), [[false, null], [true, 1], [true, 1], [true, 1], [true, 1], [true, 2], [true, 2]]);
    const one = inspectItems(run.run, 1);
    // The binder arm: both items reach the one element. Equal siblings stay two sites with one item each.
    assert.deepEqual([one.elements(1), one.items(1, 0), one.elements(2), one.elements(3)], [[0, 0], [0, 1], [0], [0]]);
    // The nested Lists are equal: both items of the outer Set reach its one element.
    assert.deepEqual([one.elements(4), one.items(4, 0)], [[0, 0], [0, 1]]);
    assert.deepEqual(inspectValue(one.collection(4)!).value, [[T("b"), T("z")]]);
  });
  test("a Set's links in both directions, Text by scalar order", () => {
    const e = S(text, [text_("b"), Y, text_("aa"), Y, text_("b")]);
    const run = runOperation(project(e), [["A", rowsOf([{ kind: "none" }, "aa"])]]);
    assert.ok(run.ok);
    const ins = inspectItems(run.run, 0);
    // Elements aa, b: items 1, 2, 3 give aa and items 0, 4 give b.
    assert.deepEqual(ins.elements(0), [1, 0, 0, 0, 1]);
    assert.deepEqual([ins.items(0, 0), ins.items(0, 1)], [[1, 2, 3], [0, 4]]);
    for (const [item, element] of [[0, 1], [1, 0], [2, 0], [3, 0], [4, 1]]) assert.equal(ins.element(0, item!), element);
  });
});
