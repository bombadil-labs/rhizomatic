import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { ExecutionLimit, type Target } from "../src/assertion.ts";
import {
  compareValues, inspectValue, makeValue, memberOf, sameType, Value, type Ordering,
} from "../src/value.ts";
import { B, bool, list, N, none, num, option, record, set, some, T, target, text, tuple, type Ty } from "./helpers/types.ts";

const octets = (...values: number[]): Uint8Array => Uint8Array.from(values);
/** 32 octets: the given prefix, padded on the right with zeros. */
const pad32 = (...prefix: number[]): Uint8Array => {
  const out = new Uint8Array(32);
  out.set(prefix);
  return out;
};
const X = pad32();

function make(type: unknown, input: unknown): Value {
  const result = makeValue(type, input);
  assert.ok(result.ok, "expected a checked value");
  return result.value;
}

function order(a: Value, b: Value): Ordering | "ill-typed" {
  const result = compareValues(a, b);
  return result.ok ? result.order : result.reason;
}

function member(x: Value, s: Value): boolean | "ill-typed" {
  const result = memberOf(x, s);
  return result.ok ? result.member : result.reason;
}

const reverse = (o: Ordering | "ill-typed"): Ordering | "ill-typed" =>
  o === "less" ? "greater" : o === "greater" ? "less" : o;

function invalid(type: unknown, input: unknown, why: string): void {
  assert.deepEqual(makeValue(type, input), { ok: false, reason: "invalid-value" }, why);
}

function limit(type: unknown, input: unknown, limits?: { valueNodes?: number; arithmetic?: number }): void {
  assert.throws(() => makeValue(type, input, limits), ExecutionLimit);
}

describe("the comparison table of vectors/alg2/values.md", () => {
  // [case, left type, left input, right type, right input, expected left-to-right]
  type Row = [string, Ty, unknown, Ty, unknown, Ordering | "ill-typed"];
  const nums = (...ns: number[]) => ns.map((n) => N(n));
  const rows: Row[] = [
    // 1/10 + 2/10 is computed by hand: 3/10. Expression evaluation waits.
    ["rational", num, N(3, 10), num, N(3, 10), "equal"],
    ["large", num, N(9007199254740992n), num, N(9007199254740993n), "less"],
    ["negative", num, N(-2, 3), num, N(-3, 5), "less"],
    // Time(−1) − Time(2) is the Number −3, computed by hand.
    ["time", num, N(-3), num, N(-3), "equal"],
    ["clock", { kind: "time" }, { kind: "time", microseconds: 0n }, num, N(0), "ill-typed"],
    ["spelling", text, T("é"), text, T("é"), "greater"],
    ["scalar-order", text, T(""), text, T("\u{10000}"), "less"],
    ["prefix", text, T("a"), text, T("a\u0000"), "less"],
    [
      "media",
      { kind: "bytes" },
      { kind: "bytes", media: "a/b", contents: octets(0xff) },
      { kind: "bytes" },
      { kind: "bytes", media: "a/c", contents: octets(0x00) },
      "less",
    ],
    ["opaque", { kind: "key" }, { kind: "key", key: pad32(0x7f) }, { kind: "key" }, { kind: "key", key: pad32(0x80) }, "less"],
    [
      "location",
      { kind: "external" },
      { kind: "external", scheme: "s", locator: "l", version: "v1" },
      { kind: "external" },
      { kind: "external", scheme: "s", locator: "l", version: "v2" },
      "less",
    ],
    [
      "position",
      { kind: "occurrence" },
      { kind: "occurrence", address: X, position: 2n },
      { kind: "occurrence" },
      { kind: "occurrence", address: X, position: 10n },
      "less",
    ],
    ["separate", { kind: "entity" }, { kind: "entity", name: X }, { kind: "ref" }, { kind: "ref", address: X }, "ill-typed"],
    ["tagged", target, { kind: "entity", name: X }, target, { kind: "ref", address: X }, "less"],
    ["key-tag", target, { kind: "ref", address: X }, target, { kind: "key", key: X }, "less"],
    ["optional", option(bool), none, option(bool), some(B(false)), "less"],
    ["fields", record(["z", num], ["a", num]), [["z", N(0)], ["a", N(1)]], record(["a", num], ["z", num]), [["a", N(0)], ["z", N(2)]], "greater"],
    ["record-order", record(["z", num], ["a", num]), [["z", N(0)], ["a", N(1)]], record(["a", num], ["z", num]), [["a", N(1)], ["z", N(0)]], "equal"],
    ["tuple", tuple(num, num), nums(0, 1), tuple(num, num), nums(1, 0), "less"],
    ["list", list(num), nums(1, 1, 2), list(num), nums(1, 2), "less"],
    ["set", set(num), nums(2, 1, 2), set(num), nums(1, 2), "equal"],
    ["nested", set(set(num)), [nums(1, 3), nums(2)], set(set(num)), [nums(2), nums(1, 4)], "less"],
  ];
  for (const [name, lt, li, rt, ri, expected] of rows) {
    test(`${name}: ${expected} in both directions`, () => {
      const a = make(lt, li);
      const b = make(rt, ri);
      assert.equal(order(a, b), expected);
      assert.equal(order(b, a), reverse(expected));
      assert.equal(sameType(a, b), expected !== "ill-typed");
    });
  }
});

describe("the additional comparison cases", () => {
  type Row = [string, Ty, unknown, Ty, unknown, Ordering | "ill-typed"];
  const a = 2n ** 53n;
  const empty = record();
  const rows: Row[] = [
    ["2^53 fractions", num, N(a, a + 1n), num, N(a + 1n, a + 2n), "less"],
    ["aa and z", text, T("aa"), text, T("z"), "less"],
    [
      "short octets",
      { kind: "bytes" },
      { kind: "bytes", media: "a/b", contents: octets(0) },
      { kind: "bytes" },
      { kind: "bytes", media: "a/b", contents: octets(0, 0) },
      "less",
    ],
    [
      "scheme first",
      { kind: "external" },
      { kind: "external", scheme: "a", locator: "z", version: "z" },
      { kind: "external" },
      { kind: "external", scheme: "b", locator: "", version: "" },
      "less",
    ],
    [
      "locator second",
      { kind: "external" },
      { kind: "external", scheme: "a", locator: "b", version: "z" },
      { kind: "external" },
      { kind: "external", scheme: "a", locator: "c", version: "" },
      "less",
    ],
    ["target and scalar", target, { kind: "time", microseconds: 0n }, { kind: "time" }, { kind: "time", microseconds: 0n }, "ill-typed"],
    ["key before external", target, { kind: "key", key: X }, target, { kind: "external", scheme: "", locator: "", version: "" }, "less"],
    ["none before some none", option(option(text)), none, option(option(text)), some(none), "less"],
    ["list prefix", list(bool), [B(false)], list(bool), [B(false), B(false)], "less"],
    ["second element decides", set(num), [N(1), N(3)], set(num), [N(1), N(2), N(4)], "greater"],
    ["empty sets of two types", set({ kind: "ref" }), [], set({ kind: "key" }), [], "ill-typed"],
    ["empty tuple and record", tuple(), [], record(), [], "equal"],
    ["tuple and name 0", tuple(bool), [B(true)], record(["0", bool]), [["0", B(true)]], "ill-typed"],
    ["zero rows and one row", set(empty), [], set(empty), [[]], "less"],
    ["two rows supplied and one row", set(empty), [[], []], set(empty), [[]], "equal"],
  ];
  for (const [name, lt, li, rt, ri, expected] of rows) {
    test(`${name}: ${expected} in both directions`, () => {
      const x = make(lt, li);
      const y = make(rt, ri);
      assert.equal(order(x, y), expected);
      assert.equal(order(y, x), reverse(expected));
    });
  }

  test("the empty tuple type is the empty named record", () => {
    const value = make(tuple(), []);
    assert.deepEqual(inspectValue(value), { type: { kind: "record", fields: [] }, value: [] });
  });
});

describe("whole mapping keys", () => {
  const KEY = record(["filing", text], ["context", option(text)], ["role", text]);
  type Row = [[string, unknown], [string, unknown], [string, unknown]];
  const row = (filing: string, context: string | null, role: string): Row => [
    ["filing", T(filing)],
    ["context", context === null ? none : some(T(context))],
    ["role", T(role)],
  ];
  const rows = {
    m: row("subject", "build", "status"),
    n: row("subject", "desk", "verdict"),
    p: row("subject", null, "verdict"),
    b: row("subject", "build", "verdict"),
    r: row("reviewer", "build", "status"),
    t: row("subject", "", "verdict"),
  };
  type Label = keyof typeof rows;
  /** The canonical inspected row: fields in UTF-8 name order context, filing, role. */
  const canonical = (label: Label) => {
    const [[, filing], [, context], [, role]] = rows[label];
    return [["context", context], ["filing", filing], ["role", role]];
  };
  const mReversed = [...rows.m].reverse();
  const permutations = <V>(items: V[]): V[][] =>
    items.length <= 1
      ? [items]
      : items.flatMap((item, i) => permutations([...items.slice(0, i), ...items.slice(i + 1)]).map((rest) => [item, ...rest]));

  const inputs = [rows.n, rows.m, rows.p, mReversed];
  const all = permutations(inputs);
  assert.equal(all.length, 24);

  test("every permutation of n, m, p, m gives p, m, n and the six memberships", () => {
    for (const permutation of all) {
      const s = make(set(KEY), permutation);
      // Six type nodes: set, record, Text, Option, Text, Text. Values: the set, then five nodes
      // for each of n and both m, four for p with its None.
      assert.deepEqual(inspectValue(s).value, (["p", "m", "n"] as const).map(canonical));
      const expected: Record<Label, boolean> = { m: true, n: true, p: true, b: false, r: false, t: false };
      for (const label of Object.keys(expected) as Label[]) {
        assert.equal(member(make(KEY, rows[label]), s), expected[label], label);
        // Three elements: at most ⌈log2 4⌉ = 2 element comparisons after one type check.
      }
    }
  });

  test("all six keys order as p, t, r, m, b, n", () => {
    const labels: Label[] = ["m", "n", "p", "b", "r", "t"];
    const expected: Label[] = ["p", "t", "r", "m", "b", "n"];
    for (const permutation of permutations(labels)) {
      const s = make(set(KEY), permutation.map((label) => rows[label]));
      assert.deepEqual(inspectValue(s).value, expected.map(canonical));
    }
    // Every pair compares as its position in the expected list: reflexive, reversible, transitive.
    for (const [i, x] of expected.entries()) {
      for (const [j, y] of expected.entries()) {
        const want = i < j ? "less" : i === j ? "equal" : "greater";
        assert.equal(order(make(KEY, rows[x]), make(KEY, rows[y])), want, `${x} ${y}`);
      }
    }
  });

  test("a schema declared in another order is the same type", () => {
    const declared = record(["role", text], ["filing", text], ["context", option(text)]);
    const a = make(declared, rows.b);
    const b = make(KEY, [...rows.b].reverse());
    assert.ok(sameType(a, b));
    assert.equal(order(a, b), "equal");
  });

  test("a plain Text context is another type, even for an empty set", () => {
    const plain = record(["filing", text], ["context", text], ["role", text]);
    const emptyPlain = make(set(plain), []);
    const emptyKeys = make(set(KEY), []);
    assert.equal(sameType(emptyPlain, emptyKeys), false);
    assert.equal(order(emptyPlain, emptyKeys), "ill-typed");
    assert.equal(member(make(KEY, rows.m), emptyPlain), "ill-typed");
    const plainM = make(plain, [["filing", T("subject")], ["context", T("build")], ["role", T("status")]]);
    assert.equal(member(plainM, emptyKeys), "ill-typed");
    assert.equal(member(plainM, emptyPlain), false);
    assert.equal(member(make(KEY, rows.m), emptyKeys), false);
  });
});

describe("order at every type", () => {
  const targets: Target[] = [
    B(false),
    N(0),
    T(""),
    { kind: "bytes", media: "a/b", contents: octets() },
    { kind: "time", microseconds: -1n },
    { kind: "entity", name: octets(0) },
    { kind: "ref", address: X },
    { kind: "key", key: X },
    { kind: "external", scheme: "", locator: "", version: "" },
    { kind: "occurrence", address: X, position: 0n },
  ];
  const greater: Target[] = [
    B(true),
    N(1, 2),
    T("a"),
    { kind: "bytes", media: "a/b", contents: octets(0) },
    { kind: "time", microseconds: 0n },
    { kind: "entity", name: octets(1) },
    { kind: "ref", address: pad32(1) },
    { kind: "key", key: pad32(0, 1) },
    { kind: "external", scheme: "", locator: "", version: "v" },
    { kind: "occurrence", address: X, position: 1n },
  ];

  test("Target variants follow the table, then payloads within a variant", () => {
    const shuffled = [...greater.slice(5), ...targets.slice(5).reverse(), ...greater.slice(0, 5), ...targets.slice(0, 5)];
    const s = make(set(target), shuffled);
    const expected = targets.flatMap((low, i) => [low, greater[i]!]);
    assert.deepEqual(inspectValue(s).value, expected);
    for (let i = 0; i < targets.length; i += 1) {
      const low = targets[i]!;
      const high = greater[i]!;
      assert.equal(order(make(target, low), make(target, high)), "less", low.kind);
      const scalar: Ty = { kind: low.kind };
      assert.equal(order(make(scalar, high), make(scalar, low)), "greater", low.kind);
      assert.equal(order(make(target, low), make(scalar, low)), "ill-typed", low.kind);
      if (i > 0) assert.equal(order(make(target, greater[i - 1]!), make(target, low)), "less", low.kind);
    }
  });

  test("a scalar requires its own tag; Target accepts any of the ten", () => {
    for (const t of targets) {
      for (const kind of targets.map((u) => u.kind)) {
        assert.equal(makeValue({ kind }, t).ok, kind === t.kind, `${t.kind} under ${kind}`);
      }
      assert.ok(makeValue(target, t).ok);
    }
  });

  test("field names order by unsigned UTF-8 octets, not UTF-16 code units", () => {
    // U+E000 is ee 80 80 and U+10000 is f0 90 80 80; in UTF-16 the surrogate d800 sorts first.
    const type = record(["\u{10000}", num], ["", num]);
    const a = make(type, [["", N(1)], ["\u{10000}", N(0)]]);
    const b = make(type, [["\u{10000}", N(1)], ["", N(0)]]);
    assert.deepEqual(inspectValue(a).type, record(["", num], ["\u{10000}", num]));
    assert.equal(order(a, b), "greater");
  });

  test("a nested set is one key", () => {
    const sets = make(set(set(num)), [[N(3), N(1), N(3)], [N(2)]]);
    assert.deepEqual(inspectValue(sets).value, [[N(1), N(3)], [N(2)]]);
    assert.equal(member(make(set(num), [N(1), N(3), N(1)]), sets), true);
    assert.equal(member(make(set(num), [N(1), N(4)]), sets), false);
    assert.equal(member(make(set(num), []), sets), false);
  });

  test("None, Some(None) and Some(Some(false)) are three values", () => {
    const type = option(option(bool));
    const s = make(set(type), [some(some(B(false))), some(none), none, some(none), none]);
    assert.deepEqual(inspectValue(s).value, [none, some(none), some(some(B(false)))]);
    assert.equal(order(make(type, none), make(type, some(none))), "less");
  });

  test("tuple positions compare as integers: 2 before 10", () => {
    const type = tuple(...Array.from({ length: 11 }, () => num));
    const a = Array.from({ length: 11 }, () => N(0));
    const b = Array.from({ length: 11 }, () => N(0));
    a[10] = N(1);
    b[2] = N(1);
    // Position 2 decides: a < b. Text order of "10" before "2" would decide by position 10.
    assert.equal(order(make(type, a), make(type, b)), "less");
  });

  test("a small independent example: comparisons and membership agree with a list by hand", () => {
    const type = option(num);
    const sorted = [none, some(N(-1, 2)), some(N(0)), some(N(1, 3)), some(N(2))];
    for (const [i, x] of sorted.entries()) {
      for (const [j, y] of sorted.entries()) {
        const want = i < j ? "less" : i === j ? "equal" : "greater";
        assert.equal(order(make(type, x), make(type, y)), want);
      }
    }
    const s = make(set(type), [some(N(2)), none, some(N(1, 3)), some(N(2))]);
    assert.deepEqual(inspectValue(s).value, [none, some(N(1, 3)), some(N(2))]);
    const expected = [true, false, false, true, true];
    sorted.forEach((x, i) => assert.equal(member(make(type, x), s), expected[i]));
  });

  test("U+FEFF is preserved; empty text, external parts and octets are values", () => {
    const value = make(text, T("﻿x"));
    assert.deepEqual(inspectValue(value).value, T("﻿x"));
    assert.equal(order(value, make(text, T("x"))), "greater");
    assert.ok(makeValue(text, T("")).ok);
    assert.ok(makeValue({ kind: "external" }, { kind: "external", scheme: "", locator: "", version: "" }).ok);
    assert.ok(makeValue({ kind: "bytes" }, { kind: "bytes", media: "a/b", contents: octets() }).ok);
  });

  test("any Text field name: empty, __proto__ and 0", () => {
    const type = record(["__proto__", bool], ["", bool], ["0", bool]);
    const value = make(type, [["0", B(true)], ["__proto__", B(false)], ["", B(true)]]);
    assert.deepEqual(inspectValue(value).value, [["", B(true)], ["0", B(true)], ["__proto__", B(false)]]);
  });

  test("memberOf refuses every other type combination as ill-typed", () => {
    const s = make(set(num), [N(1)]);
    assert.equal(member(make(num, N(1)), make(list(num), [N(1)])), "ill-typed");
    assert.equal(member(make(num, N(1)), make(num, N(1))), "ill-typed");
    assert.equal(member(make(text, T("1")), s), "ill-typed");
    assert.equal(member(make(set(num), [N(1)]), s), "ill-typed");
    assert.equal(member(make(num, N(1)), s), true);
  });

  test("operations accept only checked values", () => {
    const v = make(bool, B(true));
    const forged = Object.create(Value.prototype) as Value;
    assert.throws(() => compareValues(v, forged), TypeError);
    assert.throws(() => memberOf({} as Value, v), TypeError);
    assert.throws(() => inspectValue(forged), TypeError);
  });
});

describe("refusals", () => {
  test("invalid types", () => {
    invalid({ kind: "integer" }, N(1), "unknown scalar");
    invalid({ kind: "bool", of: bool }, B(true), "extra field");
    invalid({ kind: "set" }, [], "missing element type");
    invalid({ kind: "option", of: bool, items: [] }, none, "mixed constructor");
    invalid(set({ kind: "nope" } as unknown as Ty), [], "invalid type under an empty set");
    invalid(option({ kind: "nope" } as unknown as Ty), none, "invalid type under None");
    invalid({ kind: "record", fields: {} }, [], "fields not a sequence");
    invalid({ kind: "record", fields: [["a"]] }, [], "a pair of one");
    invalid({ kind: "record", fields: [[1, bool]] }, [[1, B(true)]], "a name that is not Text");
    invalid(record(["\ud800", bool]), [["\ud800", B(true)]], "unpaired surrogate in a name");
    invalid(record(["a", bool], ["a", num]), [["a", B(true)]], "duplicate name in the schema");
    invalid(record(["a", bool], ["a", bool]), [["a", B(true)], ["a", B(true)]], "duplicate name, same type");
    invalid({ kind: "tuple", items: {} }, [], "items not a sequence");
    invalid(null, B(true), "null type");
    invalid([bool], [B(true)], "an array is not a type");
  });

  test("invalid inputs", () => {
    invalid(option(bool), { kind: "maybe" }, "unknown option constructor");
    invalid(option(bool), { kind: "none", value: B(true) }, "mixed None");
    invalid(option(bool), { kind: "some" }, "Some without a value");
    invalid(option(bool), null, "null is not None");
    invalid(record(["a", bool], ["b", bool]), [["a", B(true)], ["a", B(false)]], "duplicate name in data");
    invalid(record(["a", bool], ["b", bool]), [["a", B(true)]], "missing name");
    invalid(record(["a", bool]), [["a", B(true)], ["b", B(true)]], "extra name");
    invalid(record(["a", bool]), [["c", B(true)]], "unknown name");
    invalid(record(["a", bool]), [["a", B(true), 1]], "a pair of three");
    invalid(record(["0", bool]), [B(true)], "positional input for a named field");
    invalid(tuple(bool), [["0", B(true)]], "named input for a position");
    invalid(tuple(bool, bool), [B(true)], "short tuple");
    invalid(tuple(bool), [B(true), B(true)], "long tuple");
    invalid(list(bool), { 0: B(true), length: 1 }, "not a sequence");
    invalid(bool, T("true"), "another scalar's tag");
    invalid(bool, { kind: "bool", value: 1 }, "malformed Bool");
    invalid(bool, { kind: "bool", value: true, extra: 1 }, "extra scalar field");
    invalid(target, { kind: "integer", value: 1n }, "unknown Target tag");
    invalid(num, N(2, 4), "unreduced");
    invalid(num, N(1, 0), "zero denominator");
    invalid(num, N(1, -2), "negative denominator");
    invalid(num, N(0, 2), "zero not (0, 1)");
    invalid(num, { kind: "number", numerator: 1, denominator: 1n }, "a JavaScript number");
    invalid(text, T("\udc00"), "unpaired surrogate");
    invalid({ kind: "bytes" }, { kind: "bytes", media: "", contents: octets() }, "empty media");
    invalid({ kind: "bytes" }, { kind: "bytes", media: "a/b", contents: [1] }, "contents not octets");
    invalid({ kind: "entity" }, { kind: "entity", name: octets() }, "empty Entity");
    invalid({ kind: "ref" }, { kind: "ref", address: new Uint8Array(31) }, "short Ref");
    invalid({ kind: "key" }, { kind: "key", key: new Uint8Array(33) }, "long Key");
    invalid({ kind: "time" }, { kind: "time", microseconds: 0 }, "Time not an integer");
    invalid({ kind: "external" }, { kind: "external", scheme: 1, locator: "", version: "" }, "External part");
    invalid({ kind: "occurrence" }, { kind: "occurrence", address: X, position: -1n }, "negative position");
  });

  test("a bad final element after two equal rows refuses the whole set", () => {
    const type = set(record(["a", num]));
    assert.ok(makeValue(type, [[["a", N(1)]], [["a", N(1)]]]).ok);
    invalid(type, [[["a", N(1)]], [["a", N(1)]], [["a", N(2, 2)]]], "unreduced final row");
  });

  test("a cycle is invalid within the local limits", () => {
    const cyclic: { kind: string; of?: unknown } = { kind: "option" };
    cyclic.of = cyclic;
    invalid(cyclic, none, "a type that contains itself");
    const rows: unknown[] = [];
    rows.push(rows);
    invalid(list(list(list(bool))), rows, "a list that contains itself");
    const pair: unknown[] = ["a"];
    pair.push([pair]);
    invalid(record(["a", list(list(bool))]), [pair], "a pair inside its own value");
  });

  test("a host error propagates and is not a refusal", () => {
    class Host extends Error {}
    const hostile = {
      get kind(): string {
        throw new Host("type getter");
      },
    };
    assert.throws(() => makeValue(hostile, B(true)), Host);
    const values = [B(true)];
    Object.defineProperty(values, 0, {
      get() {
        throw new Host("element getter");
      },
    });
    assert.throws(() => makeValue(list(bool), values), Host);
  });
});

describe("copies and shared inputs", () => {
  test("mutating input buffers and schema fields afterwards changes nothing", () => {
    const key = pad32(0x7f);
    const fields: [string, Ty][] = [["k", { kind: "key" }]];
    const type = { kind: "record", fields } as const;
    const low = make(type, [["k", { kind: "key", key }]]);
    const high = make(type, [["k", { kind: "key", key: pad32(0x80) }]]);
    const s = make(set(type), [[["k", { kind: "key", key }]]]);
    key[0] = 0xff;
    fields[0] = ["other", bool];
    fields.push(["more", bool]);
    assert.equal(order(low, high), "less");
    assert.equal(member(low, s), true);
    assert.deepEqual(inspectValue(low).type, record(["k", { kind: "key" }]));
  });

  test("mutating an inspected result changes nothing", () => {
    const value = make({ kind: "entity" }, { kind: "entity", name: octets(1) });
    const seen = inspectValue(value).value as { name: Uint8Array };
    seen.name[0] = 9;
    assert.deepEqual(inspectValue(value).value, { kind: "entity", name: octets(1) });
    assert.equal(order(value, make({ kind: "entity" }, { kind: "entity", name: octets(1) })), "equal");
  });

  test("a shared buffer is copied once and charged per appearance; the caller's array is unsorted", () => {
    const buffer = new Uint8Array(1_000);
    const entity = { kind: "entity", name: buffer };
    const supplied = [entity, entity, entity, entity];
    const s = make(set({ kind: "entity" }), supplied);
    assert.equal((inspectValue(s).value as unknown[]).length, 1);
    assert.equal(supplied[0], entity);

    const disorder = [N(3), N(1), N(2)];
    const before = [...disorder];
    make(list(num), disorder);
    make(set(num), disorder);
    assert.deepEqual(disorder, before);
  });

  test("a shared row is legal and coalesces", () => {
    const row = [["a", N(1)]];
    const s = make(set(record(["a", num])), [row, row, row]);
    assert.deepEqual(inspectValue(s).value, [[["a", N(1)]]]);
  });
});

describe("local limits", () => {
  const wrap = (depth: number): Ty => (depth === 0 ? bool : option(wrap(depth - 1)));
  const wrapValue = (depth: number): unknown => (depth === 0 ? B(true) : some(wrapValue(depth - 1)));

  test("127 Options around Bool fit; 128 stop", () => {
    assert.ok(makeValue(wrap(127), wrapValue(127)).ok);
    assert.ok(makeValue(wrap(127), none).ok);
    limit(wrap(128), none);
  });

  test("Set(Bool) from [true, true] costs two type and three value nodes", () => {
    make(set(bool), [B(true), B(true)]);
  });

  test("Set(Bool) with 65,533 repeated elements fits; one more stops under lowered valueNodes", () => {
    const t = B(true);
    const s = make(set(bool), Array.from({ length: 65_533 }, () => t));
    const contents = inspectValue(s).value as unknown[];
    assert.equal(contents.length, 1);
    assert.deepEqual(contents, [t]);
    limit(set(bool), Array.from({ length: 65_534 }, () => t), { valueNodes: 65_536 });
  });

  test("a count past the limit stops before an invalid first element; a small one refuses it", () => {
    const elements: unknown[] = Array.from({ length: 65_534 }, () => B(true));
    elements[0] = T("not a Bool");
    limit(set(bool), elements, { valueNodes: 65_536 });
    invalid(set(bool), elements.slice(0, 3), "a bad first element");
    // A huge supplied count is checked before any allocation or visit.
    const sparse: unknown[] = [];
    sparse.length = 2 ** 32 - 1;
    limit(list(bool), sparse);
  });

  test("a short shared binary tree whose expansion exceeds the limit stops", () => {
    // Each level shares one subtree twice: 20 levels expand to 2^21 − 1 > 1,048,576 nodes.
    let type: Ty = bool;
    for (let i = 0; i < 20; i += 1) type = record(["l", type], ["r", type]);
    limit(type, []);
    let value: unknown = B(true);
    let valueType: Ty = bool;
    for (let i = 0; i < 20; i += 1) {
      value = [value, value];
      valueType = list(valueType);
    }
    limit(valueType, value);
  });

  test("a stop yields no value", () => {
    limit(wrap(200), none);
  });
});

describe("Number comparisons and the fraction budget", () => {
  const x = 2n ** 8184n; // 1,024 octets
  const y = 2n ** 8192n; // 1,025 octets

  test("x/1 against 1/x is greater", () => {
    const result = compareValues(make(num, N(x)), make(num, N(1n, x)));
    assert.deepEqual(result, { ok: true, order: "greater" });
  });

  test("y/1 against 1/y stops under lowered arithmetic although each input fits alone", () => {
    const a = make(num, N(y));
    const b = make(num, N(1n, y));
    assert.throws(() => compareValues(a, b, { arithmetic: 1_048_576 }), ExecutionLimit);
    assert.throws(() => compareValues(b, a, { arithmetic: 1_048_576 }), ExecutionLimit);
    assert.throws(() => memberOf(a, make(set(num), [N(1n, y)]), { arithmetic: 1_048_576 }), ExecutionLimit);
  });

  test("two copies of x/(x+1) stop on the second reduction under lowered arithmetic", () => {
    limit(set(num), [N(x, x + 1n), N(x, x + 1n)], { arithmetic: 1_048_576 });
  });

  test("membership in 4,096 distinct integers takes at most 14 comparisons", () => {
    const supplied = Array.from({ length: 4_096 }, (_, i) => N((i * 2_654_435_761) % 4_096));
    const s = make(set(num), supplied);
    assert.equal((inspectValue(s).value as unknown[]).length, 4_096);
    // O(n log n): well under n⌈log2 n⌉ + n comparisons for sorting and deduplication.
    for (const probe of [N(0), N(2_048), N(4_095), N(4_096), N(1, 2)]) {
      const found = member(make(num, probe), s);
      assert.equal(found, probe.kind === "number" && probe.denominator === 1n && probe.numerator < 4_096n);
    }
  });
});

describe("checked values at the JavaScript boundary", () => {
  test("the runtime constructor cannot brand an unchecked payload", () => {
    assert.throws(() => Reflect.construct(Value, [{ k: 0 }, 42]), TypeError);
  });

  test("fixed lengths apply to the actual bytes even when length is shadowed", () => {
    const key = Object.defineProperty(octets(1), "length", { value: 32 });
    invalid(target, { kind: "key", key }, "short key");
    invalid(target, { kind: "ref", address: key }, "short Ref");
    invalid(target, { kind: "occurrence", address: key, position: 1n }, "short address");
    const real = Object.defineProperty(pad32(1), "length", { value: 1 });
    const v = make(target, { kind: "key", key: real });
    assert.deepEqual(inspectValue(v).value, { kind: "key", key: pad32(1) });
  });

  test("inspection copies a repeated byte buffer once per inspection", () => {
    const name = octets(1);
    const entity = { kind: "entity", name };
    const v = make(list(target), [entity, entity]);
    const [a, b] = inspectValue(v).value as (typeof entity)[];
    assert.equal(a!.name, b!.name);
    a!.name[0] = 2;
    assert.equal(name[0], 1);
    assert.deepEqual(inspectValue(v).value, [entity, entity]);
  });

  test("a later resize cannot turn an earlier one-byte snapshot into a Ref", () => {
    const buffer = new ArrayBuffer(1, { maxByteLength: 32 });
    const view = new Uint8Array(buffer);
    const rows = [
      { kind: "entity", name: view },
      { kind: "ref", get address() { buffer.resize(32); return view; } },
    ];
    invalid(list(target), rows, "the first snapshot supplies both appearances");
  });

  test("type, option and scalar tags are read once per appearance", () => {
    function once(kind: string) {
      let read = false;
      return () => {
        assert.equal(read, false, kind);
        read = true;
        return kind;
      };
    }
    const tag = once("option"), opt = once("some"), scalar = once("bool");
    const v = make({ get kind() { return tag(); }, of: bool }, {
      get kind() { return opt(); },
      value: { get kind() { return scalar(); }, value: true },
    });
    assert.deepEqual(inspectValue(v).value, some(B(true)));
  });

  test("a malformed array count cannot silently produce an empty list", () => {
    const values = new Proxy([B(true)], {
      get(items, key) { return key === "length" ? -1 : Reflect.get(items, key); },
    });
    invalid(list(bool), values, "negative count");
  });

  test("node limits apply per construction even when the counters accumulate", () => {
    make(list(bool), Array(65_533).fill(B(false)));
    make(bool, B(true));
  });
});

describe("text work without string-keyed tables", () => {
  // Each pair shares the first 16,383 ASCII octets. The final scalar decides.
  const count = 64;
  const width = 16_384;
  const prefix = "x".repeat(width - 1);
  const names = Array.from({ length: count }, (_, i) => prefix + String.fromCharCode(33 + i));

  test("long distinct Text deduplicates and sorts", () => {
    const rows = names.map(T);
    make(list(text), rows);

    const s = make(set(text), rows.slice().reverse());
    assert.deepEqual(inspectValue(s).value, rows);
  });

  test("long field names sort in record construction", () => {
    const type = record(...names.map((name): [string, Ty] => [name, bool]));
    const rows = names.map((name, i) => [name, B(i % 2 === 0)]);
    const checked = make(type, rows.slice().reverse());
    assert.deepEqual(inspectValue(checked).value, rows);
    make(list(type), []);
  });

  test("one shared large string is charged on every appearance", () => {
    const row = T("x".repeat(65_536));
    const v = make(list(text), Array(128).fill(row));
    assert.equal((inspectValue(v).value as unknown[]).length, 128);
  });

  test("validation charges a malformed field name through the unpaired surrogate", () => {
    const result = makeValue(record(["a", bool]), [["é\u{10000}\ud800x", B(true)]]);
    assert.deepEqual(result, { ok: false, reason: "invalid-value" });
  });

  test("comparison charges through the first unequal scalar in both strings", () => {
    const a = make(text, T("aé界\u{10000}x"));
    const b = make(text, T("aé界\uE000y"));
    assert.deepEqual(compareValues(a, b), { ok: true, order: "greater" });
  });
});
