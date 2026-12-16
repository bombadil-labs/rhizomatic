// Slice 3.2 (docs/alg2/3-2-typed-bytes.md): canonical typed bytes, embedded pairs and response
// digests (spec/alg2/05-typed-bytes.md).
//
// Expected octets and digests are transcribed from vectors/alg2/typed-bytes.md, or written by
// hand here from 05 §2 and 02 §1 for the brief's additional cases. Values are built from their
// abstract description with makeValue, never by decoding the expected bytes first. Nothing here
// is read back from the witness and then asserted. Counts are derived by hand from the brief.

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { describe, test } from "node:test";
import { encodeAssertion, ExecutionLimit, type Target } from "../src/assertion.ts";
import {
  compareValues,
  decodeValue,
  decodeValuePair,
  encodeValue,
  encodeValuePair,
  inspectValue,
  makeValue,
  MAX_ITEM_OCTETS,
  memberOf,
  sameType,
  Value,
  ValueWork,
  type ValueType,
} from "../src/value.ts";

// ---------------------------------------------------------------------------------------------
// Helpers

type Ty = ValueType;
const bool: Ty = { kind: "bool" };
const num: Ty = { kind: "number" };
const text: Ty = { kind: "text" };
const time: Ty = { kind: "time" };
const ref: Ty = { kind: "ref" };
const key: Ty = { kind: "key" };
const target: Ty = { kind: "target" };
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
const none = { kind: "none" } as const;
const some = (value: unknown) => ({ kind: "some", value });

const unhex = (s: string): Uint8Array => {
  const clean = s.replace(/\s+/g, "");
  assert.ok(/^([0-9a-f]{2})*$/.test(clean), `bad hex: ${s}`);
  return Uint8Array.from(Buffer.from(clean, "hex"));
};
const hex = (b: Uint8Array): string => Buffer.from(b).toString("hex");
const cat = (...parts: (string | Uint8Array)[]): Uint8Array =>
  Uint8Array.from(Buffer.concat(parts.map((p) => (typeof p === "string" ? unhex(p) : p))));
const sha = (b: Uint8Array): string => createHash("sha256").update(b).digest("hex");

/** The 29-octet prefix of §1, through the profile text. */
const PREFIX = "85 70 7268697a6f6d617469632e76616c7565 02 69 707265766965772e31";
assert.equal(unhex(PREFIX).length, 29);

/** A CBOR head written by hand: major type and shortest argument. Only for test inputs. */
function head(major: number, n: number): string {
  const top = major << 5;
  const h = (v: number, w: number) => v.toString(16).padStart(2 * w, "0");
  if (n < 24) return h(top | n, 1);
  if (n < 0x100) return h(top | 24, 1) + h(n, 1);
  if (n < 0x10000) return h(top | 25, 1) + h(n, 2);
  return h(top | 26, 1) + h(n, 4);
}

function make(type: unknown, input: unknown, meter?: ValueWork): Value {
  const result = makeValue(type, input, meter);
  assert.ok(result.ok, "expected a checked value");
  return result.value;
}

function decoded(bytes: Uint8Array, expected?: unknown, meter?: ValueWork) {
  const result = decodeValue(bytes, expected as Ty | undefined, meter);
  assert.ok(result.ok, `expected acceptance, got ${result.ok ? "" : result.reason}`);
  return result;
}

function reason(bytes: Uint8Array, expected?: unknown, meter?: ValueWork): string {
  const result = decodeValue(bytes, expected as Ty | undefined, meter);
  return result.ok ? "accepted" : result.reason;
}

function pairReason(bytes: Uint8Array, expected?: unknown, meter?: ValueWork): string {
  const result = decodeValuePair(bytes, expected as Ty | undefined, meter);
  return result.ok ? "accepted" : result.reason;
}

/**
 * The full standalone check: the value built from its description encodes to the expected bytes
 * and digest. Decoding those bytes, with and without the expected type, gives the same checked
 * type and contents, and re-encoding the decoded value gives the same bytes.
 */
function standalone(type: Ty, input: unknown, expectedHex: string, digest?: string, octets?: number): Value {
  const expected = unhex(expectedHex);
  if (octets !== undefined) assert.equal(expected.length, octets, "vector length");
  const value = make(type, input);
  const encoded = encodeValue(value);
  assert.equal(hex(encoded.bytes), hex(expected));
  assert.equal(hex(encoded.digest), sha(expected));
  if (digest !== undefined) assert.equal(hex(encoded.digest), digest);
  for (const want of [undefined, type]) {
    const back = decoded(expected, want);
    assert.equal(hex(back.digest), hex(encoded.digest));
    assert.deepEqual(inspectValue(back.value), inspectValue(value));
    assert.equal(sameType(back.value, value), true);
    assert.deepEqual(compareValues(back.value, value), { ok: true, order: "equal" });
    assert.equal(hex(encodeValue(back.value).bytes), hex(expected));
  }
  return value;
}

/** The same for an embedded pair, and for the standalone item with the prefix replacing 82. */
function pair(type: Ty, input: unknown, pairHex: string): Value {
  const bytes = unhex(pairHex);
  assert.equal(bytes[0], 0x82);
  const value = make(type, input);
  assert.equal(hex(encodeValuePair(value).bytes), hex(bytes));
  for (const want of [undefined, type]) {
    const back = decodeValuePair(bytes, want);
    assert.ok(back.ok);
    assert.equal("digest" in back, false, "a pair has no digest");
    assert.deepEqual(inspectValue(back.value), inspectValue(value));
    assert.equal(hex(encodeValuePair(back.value).bytes), hex(bytes));
  }
  const full = cat(PREFIX, bytes.subarray(1));
  assert.equal(full.length, bytes.length + 28);
  standalone(type, input, hex(full));
  return value;
}

// Assertion A of vectors/alg2/assertion-bytes.md: K from RFC 8032 §7.1 test 1, and its Ref.
const K = unhex("d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a");
const A_REF = "e37208280cc02adb1b4aa5bb87ed817ea8e0b5ca18a2f5e8f42c897c36502655";
const B_REF = "66c21fbb9063a8a18a406f9f546d392ebf10a2904658a5c0f19eab82b7cbbc36";
const A = (() => {
  const encoded = encodeAssertion({
    generation: 2,
    profile: "preview.1",
    author: K,
    authored: null,
    lower: null,
    upper: null,
    pointers: [{ role: "x", target: B(true), context: null }],
  });
  assert.ok(encoded.ok);
  assert.equal(hex(encoded.ref), A_REF);
  return encoded.ref;
})();

// ---------------------------------------------------------------------------------------------

describe("§1 numeric order", () => {
  test("{2, −1, 1/2} enumerates −1, 1/2, 2 in 42 octets", () => {
    standalone(
      set(num),
      [N(2), N(-1), N(1, 2)],
      `${PREFIX} 82 0d 01 83 82 20 01 82 01 02 82 02 01`,
      "b8007a3f79cc6addde85f0b7b769cb482152355df605d9b0d092ad7ca4b75e2a",
      42,
    );
  });

  test("decoding costs: two type nodes, four value nodes, two adjacent comparisons", () => {
    const meter = new ValueWork();
    decoded(unhex(`${PREFIX} 82 0d 01 83 82 20 01 82 01 02 82 02 01`), set(num), meter);
    const costs = meter.toJSON();
    // Expected type Set(Number): two more type nodes, counted in its own allowance.
    assert.equal(costs.typeNodes, 4);
    assert.equal(costs.valueNodes, 4);
    assert.equal(costs.comparisons, 2);
    assert.equal(costs.fractions, 3); // 1×1 for each of −1/1, 1/2 and 2/1
    // 2 widths per Number read, then 1×1 + 1×1 for each of the two cross products.
    assert.equal(costs.widths, 6 + 2 + 2);
    assert.equal(costs.typeChecks, 2);
    assert.equal(meter.work.framed, 42);
    assert.equal(meter.work.hashed, 42);
    assert.equal(meter.work.copied, 0);
  });
});

describe("§2 two relations of the empty record type", () => {
  test("no rows: 35 octets", () => {
    standalone(set(record()), [], `${PREFIX} 82 0d 82 0e 80 80`, "6afb32716ab2541ad3bbfbe02368a42e7c90d31c5b7115f67de1f123e8b470cf", 35);
  });
  test("one empty row: 36 octets, also from the empty tuple", () => {
    const hexOne = `${PREFIX} 82 0d 82 0e 80 81 80`;
    const digest = "6b941ba86a4c564f31b626b57c7f37f1c1cd3ae8be38aace78bad25d23a9f4b0";
    standalone(set(record()), [[]], hexOne, digest, 36);
    standalone(set(tuple()), [[], []], hexOne, digest, 36);
  });
  test("the two are distinct and keep their type", () => {
    const empty = decoded(unhex(`${PREFIX} 82 0d 82 0e 80 80`)).value;
    const one = decoded(unhex(`${PREFIX} 82 0d 82 0e 80 81 80`)).value;
    assert.equal(sameType(empty, one), true);
    assert.deepEqual(compareValues(empty, one), { ok: true, order: "less" });
  });
});

describe("§3 the body index", () => {
  const header = record(
    ["upper", option(time)],
    ["ref", ref],
    ["profile", text],
    ["lower", option(time)],
    ["generation", num],
    ["authored", option(time)],
    ["author", key],
  );
  const row = record(["value", header], ["key", record(["ref", ref])]);
  const rowOf = (attached: Uint8Array) => [
    ["key", [["ref", { kind: "ref", address: attached }]]],
    [
      "value",
      [
        ["generation", N(2)],
        ["author", { kind: "key", key: K }],
        ["authored", none],
        ["lower", none],
        ["upper", none],
        ["profile", T("preview.1")],
        ["ref", { kind: "ref", address: A }],
      ],
    ],
  ];
  const TYPE = `82 0d 82 0e 82
    82 63 6b6579 82 0e 81 82 63 726566 06
    82 65 76616c7565 82 0e 87
    82 66 617574686f72 07
    82 68 617574686f726564 82 0b 04
    82 6a 67656e65726174696f6e 01
    82 65 6c6f776572 82 0b 04
    82 67 70726f66696c65 02
    82 63 726566 06
    82 65 7570706572 82 0b 04`;
  const H = `${PREFIX} ${TYPE}
    81 82 81 5820 ${A_REF}
    87 5820 d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a
    80 82 02 01 80 69 707265766965772e31
    5820 ${A_REF} 80`;
  const E = `${PREFIX} ${TYPE} 80`;

  test("H, one result: 251 octets", () => {
    const value = standalone(set(row), [rowOf(A)], H, "0582d3b9e6092bc8e7bb1fc696af8e6170e3367b36306db54fc4722bafbd7c7d", 251);
    // The attached key and the header's ref are both A.
    const [only] = inspectValue(value).value as [[string, unknown][]];
    const [keyField, valueField] = only!;
    assert.equal(keyField![0], "key");
    assert.equal(hex((keyField![1] as [[string, { address: Uint8Array }]])[0][1].address), A_REF);
    assert.equal(valueField![0], "value");
    const refField = (valueField![1] as [string, { address?: Uint8Array }][]).find(([name]) => name === "ref")!;
    assert.equal(hex(refField[1].address!), A_REF);
  });

  test("E, covered empty result: 130 octets with the full row type", () => {
    standalone(set(row), [], E, "aef49b8e9abead844a3a0d56130c2a92154724c3bfd865b05cb1bb20f3cb1948", 130);
    // The schema is checked even with no rows: a row type without the value field differs.
    assert.equal(reason(unhex(E), set(record(["key", record(["ref", ref])]))), "type-mismatch");
  });

  test("H with B's Ref attached is well typed and has another digest", () => {
    const forged = make(set(row), [rowOf(unhex(B_REF))]);
    const encoded = encodeValue(forged);
    const back = decoded(encoded.bytes, set(row));
    assert.notEqual(hex(back.digest), "0582d3b9e6092bc8e7bb1fc696af8e6170e3367b36306db54fc4722bafbd7c7d");
    assert.equal(encoded.bytes.length, 251);
  });
});

describe("§4 embedded pairs", () => {
  const bytesAB = { kind: "bytes", media: "a/b", contents: new Uint8Array(0) } as const;
  const cases: [string, Ty, unknown, string][] = [
    ["None of Option(Option(Bool))", option(option(bool)), none, "82 82 0b 82 0b 00 80"],
    ["Some(None) of that type", option(option(bool)), some(none), "82 82 0b 82 0b 00 81 80"],
    ["List(Bool) with false twice", list(bool), [B(false), B(false)], "82 82 0c 00 82 f4 f4"],
    ['Tuple of Text "x" and Time −1', tuple(text, time), [T("x"), Time(-1)], "82 82 0f 82 02 04 82 6178 20"],
    [
      "Record with z = true and aa = false",
      record(["z", bool], ["aa", bool]),
      [["z", B(true)], ["aa", B(false)]],
      "82 82 0e 82 82 626161 00 82 617a 00 82 f4 f5",
    ],
    ['Bytes with media "a/b" and empty contents', { kind: "bytes" }, bytesAB, "82 03 82 63 612f62 40"],
    ["Target containing those Bytes", target, bytesAB, "82 0a 83 03 63 612f62 40"],
    ["Entity with sole octet 00", { kind: "entity" }, { kind: "entity", name: Uint8Array.of(0) }, "82 05 4100"],
    ['External ("s","l","v")', { kind: "external" }, { kind: "external", scheme: "s", locator: "l", version: "v" }, "82 08 83 6173 616c 6176"],
    ["Occurrence at position 0 of A", { kind: "occurrence" }, { kind: "occurrence", address: A, position: 0n }, `82 09 82 5820 ${A_REF} 00`],
  ];
  for (const [name, type, input, pairHex] of cases) {
    test(name, () => {
      pair(type, input, pairHex);
    });
  }
  test("None and Some(None) differ and keep the whole type", () => {
    const n = pair(option(option(bool)), none, "82 82 0b 82 0b 00 80");
    const s = pair(option(option(bool)), some(none), "82 82 0b 82 0b 00 81 80");
    assert.deepEqual(compareValues(n, s), { ok: true, order: "less" });
    assert.equal(pairReason(unhex("82 82 0b 82 0b 00 80"), option(option(text))), "type-mismatch");
  });
});

describe("§5 refusals", () => {
  const rows: [string, string, string, Ty?][] = [
    ["82 0d 01 82 82 01 02 82 20 01", "Decreasing set", "invalid-value"],
    ["82 0d 00 82 f4 f4", "Equal neighbors", "invalid-value"],
    ["82 0e 82 82 617a 00 82 626161 00 82 f5 f4", "Names in encoded-length order", "invalid-value"],
    ["82 0e 82 82 6178 00 82 6178 00 82 f4 f4", "Duplicate field", "invalid-value"],
    ["82 0f 80 80", "Empty positional schema", "invalid-value"],
    ["82 0e 80 81 f4", "Extra record field", "invalid-value"],
    ["82 0b 00 f6", "Null for None", "invalid-value"],
    ["01 82 02 04", "Unreduced fraction", "invalid-value"],
    ["0a 82 00 00", "Integer in a Bool target", "invalid-value"],
    ["10 80", "Unknown type code 16", "invalid-value"],
    ["0b 80", "Bare Option constructor", "invalid-value"],
    ["82 00 00 f4", "Bool type given as an array", "invalid-value"],
    ["81 0b 80", "Missing Option child type", "invalid-value"],
    ["82 0b 00 82 f4 f4", "Two payloads under Some", "invalid-value"],
    ["01 83 01 01 01", "Tagged Target payload under Number", "invalid-value"],
    ["82 0d 02 80", "Expected Set(Number)", "type-mismatch", set(num)],
    ["82 0d 01 81 82 18 00 01", "Nonminimal integer", "invalid-encoding"],
  ];
  for (const [suffix, name, expected, want] of rows) {
    test(`${name}: ${expected}`, () => {
      assert.equal(reason(cat(PREFIX, suffix), want), expected);
      // The same two items as an embedded pair reach the same decision.
      assert.equal(pairReason(cat("82", suffix), want), expected);
    });
  }
  test("generation 3 is unsupported; a trailing 00 makes it invalid-encoding", () => {
    const g3 = PREFIX.replace(" 02 69", " 03 69");
    assert.equal(reason(cat(g3, "10 80")), "unsupported");
    assert.equal(reason(cat(g3, "10 80 00")), "invalid-encoding");
  });
});

describe("§6 empty incoming results with different key schemas", () => {
  const pointer = record(["target", target], ["role", text], ["ref", ref], ["position", num], ["context", option(text)]);
  const VALUE = `82 65 76616c7565 82 0e 85
    82 67 636f6e74657874 82 0b 02
    82 68 706f736974696f6e 01
    82 63 726566 06 82 64 726f6c65 02 82 66 746172676574 0a 80`;
  test("unconstrained: 107 octets", () => {
    standalone(
      set(record(["value", pointer], ["key", record(["target", target])])),
      [],
      `${PREFIX} 82 0d 82 0e 82 82 63 6b6579 82 0e 81 82 66 746172676574 0a ${VALUE}`,
      "7e5349b80f754488ebb19392de999191b6b47de06bf561f6667465688e69aeff",
      107,
    );
  });
  test("explicit None: 119 octets", () => {
    const type = set(record(["value", pointer], ["key", record(["target", target], ["context", option(text)])]));
    const item = `${PREFIX} 82 0d 82 0e 82 82 63 6b6579 82 0e 82
      82 67 636f6e74657874 82 0b 02 82 66 746172676574 0a ${VALUE}`;
    standalone(type, [], item, "50af56825936c0ad27f8a7b67afb18752dd83c203771f2ba1929a6711367073a", 119);
    // The unconstrained schema is a different type even though both sets are empty.
    const other = set(record(["value", pointer], ["key", record(["target", target])]));
    assert.equal(reason(unhex(item), other), "type-mismatch");
  });
});

describe("§7 whole mapping keys", () => {
  const mapping = record(["filing", text], ["context", option(text)], ["role", text]);
  const key = (filing: string, context: string | null, role: string) => [
    ["filing", T(filing)],
    ["context", context === null ? none : some(T(context))],
    ["role", T(role)],
  ];
  const m = key("subject", "build", "status");
  const mReversed = [...m].reverse();
  const n = key("subject", "desk", "verdict");
  const p = key("subject", null, "verdict");
  const b = key("subject", "build", "verdict");
  const r = key("reviewer", "build", "status");
  const t = key("subject", "", "verdict");
  const TYPE = `82 0d 82 0e 83
    82 67 636f6e74657874 82 0b 02
    82 66 66696c696e67 02
    82 64 726f6c65 02`;
  const P = "83 80 67 7375626a656374 67 76657264696374";
  const M = "83 81 65 6275696c64 67 7375626a656374 66 737461747573";
  const Nn = "83 81 64 6465736b 67 7375626a656374 67 76657264696374";
  const FULL = `${PREFIX} ${TYPE} 83 ${P} ${M} ${Nn}`;
  const EMPTY_DIGEST = "41b62c88493db33f5e435154cdba25404a983f07acba640f084da4dc7eb0aaa2";
  const DIGEST = "3156de081dfa1db59f2efc72f75f695d83a60c9178b3f8c41236ce476a017f5e";

  test("sizes: type 33, rows 18, 23, 23, set 127, payload at offset 62", () => {
    assert.equal(unhex(TYPE).length, 33);
    assert.deepEqual([P, M, Nn].map((x) => unhex(x).length), [18, 23, 23]);
    assert.equal(unhex(FULL).length, 127);
    assert.equal(unhex(FULL)[62], 0x83);
  });

  test("all 24 author orders of n, m, p, m give the same 127 octets", () => {
    const inputs = [n, m, p, mReversed];
    const orders: number[][] = [];
    const permute = (prefix: number[], rest: number[]) => {
      if (rest.length === 0) orders.push(prefix);
      rest.forEach((x, i) => permute([...prefix, x], rest.filter((_, j) => j !== i)));
    };
    permute([], [0, 1, 2, 3]);
    assert.equal(orders.length, 24);
    for (const o of orders) {
      const encoded = encodeValue(make(set(mapping), o.map((i) => inputs[i])));
      assert.equal(hex(encoded.bytes), hex(unhex(FULL)));
      assert.equal(hex(encoded.digest), DIGEST);
    }
    standalone(set(mapping), [n, m, p, mReversed], FULL, DIGEST, 127);
  });

  test("a reader probes all six keys after decoding, in the nonempty and the empty set", () => {
    const full = decoded(unhex(FULL), set(mapping)).value;
    const emptyBytes = cat(unhex(FULL).subarray(0, 62), "80");
    assert.equal(emptyBytes.length, 63);
    const empty = decoded(emptyBytes, set(mapping));
    assert.equal(hex(empty.digest), EMPTY_DIGEST);
    standalone(set(mapping), [], hex(emptyBytes), EMPTY_DIGEST, 63);
    const probe = (s: Value, x: unknown) => {
      const meter = new ValueWork();
      const result = memberOf(make(mapping, x), s, meter);
      assert.ok(result.ok);
      assert.ok(meter.comparisons <= 2, "at most ⌈log2(n+1)⌉ element comparisons");
      return result.member;
    };
    assert.deepEqual([m, n, p, b, r, t].map((x) => probe(full, x)), [true, true, true, false, false, false]);
    assert.deepEqual([m, n, p, b, r, t].map((x) => probe(empty.value, x)), [false, false, false, false, false, false]);
  });

  test("expecting plain Text context is a type-mismatch on either item", () => {
    const plain = record(["filing", text], ["context", text], ["role", text]);
    assert.equal(reason(unhex(FULL), plain), "type-mismatch");
    assert.equal(reason(unhex(FULL), set(plain)), "type-mismatch");
    assert.equal(reason(cat(unhex(FULL).subarray(0, 62), "80"), set(plain)), "type-mismatch");
  });

  const edits: [string, string, Ty?][] = [
    ["Swap the last two rows", `${PREFIX} ${TYPE} 83 ${P} ${Nn} ${M}`],
    ["Append the last row again with count four", `${PREFIX} ${TYPE} 84 ${P} ${M} ${Nn} ${Nn}`],
    ["All four original rows in input order", `${PREFIX} ${TYPE} 84 ${Nn} ${M} ${P} ${M}`],
    [
      "Exchange filing and role in the schema and every row",
      `${PREFIX} 82 0d 82 0e 83 82 67 636f6e74657874 82 0b 02 82 64 726f6c65 02 82 66 66696c696e67 02
       83
       83 80 67 76657264696374 67 7375626a656374
       83 81 65 6275696c64 66 737461747573 67 7375626a656374
       83 81 64 6465736b 67 76657264696374 67 7375626a656374`,
    ],
    [
      "A different expected type with the last row repeated",
      `${PREFIX} ${TYPE} 84 ${P} ${M} ${Nn} ${Nn}`,
      set(record(["filing", text], ["context", text], ["role", text])),
    ],
  ];
  for (const [name, item, want] of edits) {
    test(`${name}: invalid-value`, () => {
      assert.equal(reason(unhex(item), want), "invalid-value");
    });
  }
});

describe("§8 order within order", () => {
  const rows: [string, string][] = [
    ["82 0d 82 0d 02 82 82 62 6161 61 7a 81 61 62", "accepted"],
    ["82 0d 82 0d 02 82 81 61 62 82 62 6161 61 7a", "invalid-value"],
    ["82 0d 82 0d 02 82 82 61 7a 62 6161 81 61 62", "invalid-value"],
    ["82 0d 82 0d 02 82 82 62 6161 62 6161 81 61 62", "invalid-value"],
  ];
  test("{{aa, z}, {b}}: 44 octets, standalone and pair", () => {
    const input = [[T("b")], [T("z"), T("aa")]];
    standalone(set(set(text)), input, `${PREFIX} ${rows[0]![0]}`, "ce163a1f1498a695c05120dbfd05121c3debed41b65d181fe5784360858e7e7f", 44);
    pair(set(set(text)), input, `82 ${rows[0]![0]}`);
  });
  for (const [suffix, expected] of rows) {
    test(`${suffix}: ${expected} standalone and as a pair`, () => {
      assert.equal(reason(cat(PREFIX, suffix)), expected);
      assert.equal(pairReason(cat("82", suffix)), expected);
    });
  }
});

// ---------------------------------------------------------------------------------------------

describe("Target variants and their untagged scalar forms", () => {
  const FEFF = "﻿a";
  // [type, input, untagged payload, tagged payload]
  const rows: [Ty, Target, string, string][] = [
    [bool, B(true), "f5", "82 00 f5"],
    [num, N(-3, 5), "82 22 05", "83 01 22 05"],
    [text, T(FEFF), "64 efbbbf61", "82 02 64 efbbbf61"],
    [{ kind: "bytes" }, { kind: "bytes", media: "a/b", contents: Uint8Array.of(1) }, "82 63 612f62 41 01", "83 03 63 612f62 41 01"],
    [time, Time(-1), "20", "82 04 20"],
    [{ kind: "entity" }, { kind: "entity", name: Uint8Array.of(0x41) }, "41 41", "82 05 41 41"],
    [ref, { kind: "ref", address: A }, `5820 ${A_REF}`, `82 06 5820 ${A_REF}`],
    [key, { kind: "key", key: K }, `5820 ${hex(K)}`, `82 07 5820 ${hex(K)}`],
    [{ kind: "external" }, { kind: "external", scheme: "s", locator: "", version: "v" }, "83 61 73 60 61 76", "84 08 61 73 60 61 76"],
    [{ kind: "occurrence" }, { kind: "occurrence", address: A, position: 5n }, `82 5820 ${A_REF} 05`, `83 09 5820 ${A_REF} 05`],
  ];
  rows.forEach(([type, input, untagged, tagged], code) => {
    test(`${input.kind}: code ${code}, untagged under its type, tagged under Target`, () => {
      const c = code.toString(16).padStart(2, "0");
      const scalar = pair(type, input, `82 ${c} ${untagged}`);
      const wrapped = pair(target, input, `82 0a ${tagged}`);
      assert.equal(sameType(scalar, wrapped), false);
      assert.equal(pairReason(unhex(`82 ${c} ${tagged}`)), "invalid-value", "tagged under the scalar type");
      assert.equal(pairReason(unhex(`82 0a ${untagged}`)), "invalid-value", "untagged under Target");
      assert.equal(pairReason(unhex(`82 0a ${tagged}`), type), "type-mismatch");
      assert.equal(pairReason(unhex(`82 ${c} ${untagged}`), target), "type-mismatch");
    });
  });

  test("U+FEFF is kept", () => {
    const back = decodeValuePair(unhex("82 02 64 efbbbf61"));
    assert.ok(back.ok);
    assert.deepEqual(inspectValue(back.value).value, T(FEFF));
  });

  test("field names in unsigned UTF-8 order across U+E000 and U+10000", () => {
    const type = record(["\u{10000}", bool], ["", bool]);
    const input = [["\u{10000}", B(true)], ["", B(false)]];
    pair(type, input, "82 82 0e 82 82 63 ee8080 00 82 64 f0908080 00 82 f4 f5");
    // UTF-16 code unit order would put U+10000 (d800 dc00) first.
    assert.equal(pairReason(unhex("82 82 0e 82 82 64 f0908080 00 82 63 ee8080 00 82 f5 f4")), "invalid-value");
  });

  test("integer arguments on both sides of the bignum boundary, both signs", () => {
    const cases: [bigint, string][] = [
      [(1n << 64n) - 1n, "1b ffffffffffffffff"],
      [1n << 64n, "c2 49 010000000000000000"],
      [-(1n << 64n), "3b ffffffffffffffff"],
      [-(1n << 64n) - 1n, "c3 49 010000000000000000"],
    ];
    for (const [z, item] of cases) pair(time, Time(z), `82 04 ${item}`);
    // A tag for a smaller magnitude and a leading zero are refused by the vocabulary.
    assert.equal(pairReason(unhex("82 04 c2 48 ffffffffffffffff")), "invalid-encoding");
    assert.equal(pairReason(unhex("82 04 c2 4a 00010000000000000000")), "invalid-encoding");
  });

  test("missing, extra or mistyped components, tags, lengths, positions, media and empty containers", () => {
    const refusals: [string, string][] = [
      ["82 01 81 01", "Number with one component"],
      ["82 01 83 01 01 01", "Number with three components"],
      ["82 01 82 01 00", "Number with zero denominator"],
      ["82 01 82 01 20", "Number with negative denominator"],
      ["82 03 83 63 612f62 40 00", "Bytes with an extra component"],
      ["82 02 40", "Text given as a byte string"],
      ["82 08 83 61 73 60 40", "External with a byte string version"],
      ["82 08 82 61 73 60", "External with two components"],
      ["82 04 f4", "Time given as a Bool"],
      ["82 0a 82 0a 00", "Target tag 10"],
      ["82 0a 82 20 f5", "Negative Target tag"],
      ["82 0a 83 00 f5 f5", "Bool target with an extra item"],
      ["82 0a 80", "Empty Target array"],
      ["82 0a f5", "Bare Bool under Target"],
      [`82 06 581f ${A_REF.slice(2)}`, "Ref of 31 octets"],
      [`82 07 5821 ${hex(K)}00`, "Key of 33 octets"],
      ["82 05 40", "Empty Entity"],
      [`82 09 82 581f ${A_REF.slice(2)} 00`, "Occurrence address of 31 octets"],
      [`82 09 82 5820 ${A_REF} 20`, "Negative position"],
      ["82 03 82 60 40", "Empty media"],
      ["82 82 0d 82 0f 80 80", "Empty positional schema under an empty set"],
      ["82 82 0c 10 80", "Unknown code under an empty list"],
      ["82 82 0b 82 00 00 80", "Bool type as an array under None"],
      ["82 82 0e 81 82 61 61 0b 80", "Bare Option in a field of an empty-set record"],
      ["82 82 0f 81 02 81 f4", "Tuple payload of the wrong component type"],
      ["82 82 0f 82 02 02 81 60", "Tuple payload missing a component"],
      ["82 82 0e 81 82 61 61 00 82 f4 f4", "Record payload with an extra component"],
      ["82 82 0e 81 82 40 00 81 f4", "Record name given as a byte string"],
      ["82 20 f4", "Negative type code"],
      ["82 c2 49 010000000000000000 f4", "Bignum type code"],
      ["82 82 0e 81 82 61 61 00 f4", "Record payload not an array"],
    ];
    for (const [item, why] of refusals) {
      assert.equal(pairReason(unhex(item)), "invalid-value", why);
      assert.equal(reason(cat(PREFIX, unhex(item).subarray(1))), "invalid-value", why);
    }
  });
});

describe("standalone framing, domain, binding and arity", () => {
  const BOOL = "00 f4";
  const want = text; // a valid but different expected type
  const cases: [string, string, string][] = [
    ["wrong domain", `85 70 7268697a6f6d617469632e76616c7566 02 69 707265766965772e31 ${BOOL}`, "invalid-encoding"],
    ["a Text domain of another length", `85 6f 7268697a6f6d617469632e76616c75 02 69 707265766965772e31 ${BOOL}`, "invalid-encoding"],
    ["the domain as a byte string", `85 50 7268697a6f6d617469632e76616c7565 02 69 707265766965772e31 ${BOOL}`, "invalid-encoding"],
    ["not an array", "70 7268697a6f6d617469632e76616c7565", "invalid-encoding"],
    ["an empty array", "80", "invalid-encoding"],
    ["a one-item array holding only the domain", "81 70 7268697a6f6d617469632e76616c7565", "unsupported"],
    ["a wrong binding with bad arity", "84 70 7268697a6f6d617469632e76616c7565 03 69 707265766965772e31 00", "unsupported"],
    ["profile preview.2", `85 70 7268697a6f6d617469632e76616c7565 02 69 707265766965772e32 ${BOOL}`, "unsupported"],
    ["generation as Text", `85 70 7268697a6f6d617469632e76616c7565 61 32 69 707265766965772e31 ${BOOL}`, "unsupported"],
    ["generation as a bignum", `85 70 7268697a6f6d617469632e76616c7565 c2 49 010000000000000002 69 707265766965772e31 ${BOOL}`, "unsupported"],
    ["four items", `84 70 7268697a6f6d617469632e76616c7565 02 69 707265766965772e31 00`, "invalid-value"],
    ["six items", `86 70 7268697a6f6d617469632e76616c7565 02 69 707265766965772e31 ${BOOL} f4`, "invalid-value"],
    ["a trailing item", `${PREFIX} ${BOOL} 00`, "invalid-encoding"],
    ["nonminimal framing", `${PREFIX} 18 00 f4`, "invalid-encoding"],
    ["truncated", `${PREFIX} 00`, "invalid-encoding"],
    ["an indefinite array", `9f ${PREFIX.slice(3)} ${BOOL} ff`, "invalid-encoding"],
  ];
  for (const [name, item, expected] of cases) {
    test(`${name}: ${expected}, even with a wrong expected type`, () => {
      assert.equal(reason(unhex(item)), expected);
      assert.equal(reason(unhex(item), want), expected);
    });
  }
  test("zero octets give invalid-encoding; missing input gives TypeError", () => {
    assert.equal(reason(new Uint8Array(0)), "invalid-encoding");
    assert.equal(pairReason(new Uint8Array(0)), "invalid-encoding");
    for (const missing of [undefined, null, [0x82, 0x00, 0xf4], "82 00 f4", new ArrayBuffer(3)]) {
      assert.throws(() => decodeValue(missing as never), TypeError);
      assert.throws(() => decodeValuePair(missing as never), TypeError);
    }
  });
  test("an invalid meter is a TypeError", () => {
    assert.throws(() => decodeValue(unhex(`${PREFIX} ${BOOL}`), undefined, {} as never), TypeError);
    assert.throws(() => encodeValue(make(bool, B(true)), {} as never), TypeError);
  });
});

describe("a corrupt pair at each check", () => {
  const cases: [string, string, string, Ty?][] = [
    ["truncated", "82 00", "invalid-encoding"],
    ["nonminimal", "82 18 00 f4", "invalid-encoding", text],
    ["a trailing item", "82 00 f4 00", "invalid-encoding"],
    ["not an array", "00", "invalid-value"],
    ["a three-item array", "83 00 f4 f4", "invalid-value"],
    ["a one-item array", "81 00", "invalid-value"],
    ["an empty array", "80", "invalid-value"],
    ["the standalone prefix", `${PREFIX} 00 f4`, "invalid-value"],
    ["an unknown schema", "82 10 f4", "invalid-value", bool],
    ["a wrong payload", "82 00 00", "invalid-value", text],
    ["a different expected type", "82 00 f4", "type-mismatch", text],
  ];
  for (const [name, item, expected, want] of cases) {
    test(`${name}: ${expected}`, () => {
      assert.equal(pairReason(unhex(item), want), expected);
    });
  }
});

describe("the expected type", () => {
  const TRUE_DIGEST = "958692e999b07ebf350401bc08bd16c6187a45b35dc3e94add549655991cd6b5";
  const decoders = [
    ["standalone", (bytes: Uint8Array, want?: unknown) => decodeValue(bytes, want as Ty), PREFIX],
    ["pair", (bytes: Uint8Array, want?: unknown) => decodeValuePair(bytes, want as Ty), "82"],
  ] as const;
  for (const [name, decode, start] of decoders) {
    test(`${name}: it is read before the input`, () => {
      const input = cat(start, "00 f4");
      const last = input.length - 1;
      const want = {
        get kind() {
          input[last] = 0xf5;
          return "bool";
        },
      };
      const result = decode(input, want);
      assert.ok(result.ok);
      assert.deepEqual(inspectValue(result.value).value, B(true));
      const digest = (): string | undefined => ("digest" in result ? hex(result.digest as Uint8Array) : undefined);
      if (name === "standalone") assert.equal(digest(), TRUE_DIGEST);
      input[last] = 0xf4;
      input.fill(0);
      assert.deepEqual(inspectValue(result.value).value, B(true));
      if (name === "standalone") assert.equal(digest(), TRUE_DIGEST);
    });

    test(`${name}: an expectation's TypeError and ExecutionLimit come before invalid-encoding`, () => {
      const truncated = cat(start, "00");
      for (const bad of [null, {}, { kind: "nope" }, { kind: "option" }, { kind: "bool", extra: 1 }, record(["a", bool], ["a", bool])]) {
        assert.throws(() => decode(truncated, bad), TypeError);
      }
      const cyclic: { kind: string; of?: unknown } = { kind: "option" };
      cyclic.of = cyclic;
      assert.throws(() => decode(truncated, cyclic), TypeError);
      let deep: Ty = bool;
      for (let i = 0; i < 128; i += 1) deep = option(deep);
      assert.throws(() => decode(truncated, deep), ExecutionLimit);
      const wrong = decode(truncated, text);
      assert.deepEqual(wrong, { ok: false, reason: "invalid-encoding" });
    });
  }

  test("declarations in any order and the empty tuple name the same type", () => {
    const item = unhex("82 82 0e 82 82 626161 00 82 617a 00 82 f4 f5");
    assert.equal(pairReason(item, record(["z", bool], ["aa", bool])), "accepted");
    assert.equal(pairReason(item, record(["aa", bool], ["z", bool])), "accepted");
    assert.equal(pairReason(item, tuple(bool, bool)), "type-mismatch");
    assert.equal(pairReason(unhex("82 82 0d 82 0e 80 80"), set(tuple())), "accepted");
  });

  test("an empty result still checks the whole type", () => {
    assert.equal(pairReason(unhex("82 82 0d 01 80"), set(text)), "type-mismatch");
    assert.equal(pairReason(unhex("82 82 0c 01 80"), set(num)), "type-mismatch");
    assert.equal(pairReason(unhex("82 82 0b 82 0d 01 80"), option(set(text))), "type-mismatch");
    assert.equal(reason(cat(PREFIX, "82 0d 82 0e 80 80"), set(record(["a", bool]))), "type-mismatch");
  });

  test("the expected type has its own node allowance", () => {
    // 65,535 type nodes: a record of 65,534 Bool fields. Alone it fits; the item has its own allowance.
    const fields: [string, Ty][] = [];
    for (let i = 0; i < 65_534; i += 1) fields.push([`f${i}`, bool]);
    const big = record(...fields);
    assert.equal(pairReason(unhex("82 00 f4"), big), "type-mismatch");
    fields.push(["g", bool], ["h", bool]);
    assert.throws(() => decodeValuePair(unhex("82 00 f4"), record(...fields)), ExecutionLimit);
  });
});

describe("adjacent checks", () => {
  /** A set of increasing Time values, written by hand. */
  const times = (values: number[]) => `82 0d 04 ${head(4, values.length)} ${values.map((v) => head(0, v)).join(" ")}`;
  const increasing = Array.from({ length: 4096 }, (_, i) => i);

  test("4,096 increasing Time values cost 4,095 element comparisons", () => {
    const meter = new ValueWork();
    const item = cat(PREFIX, times(increasing));
    const result = decoded(item, undefined, meter);
    assert.equal(meter.comparisons, 4095);
    assert.equal(meter.valueNodes, 4097);
    assert.equal(meter.typeNodes, 2);
    assert.equal(hex(encodeValue(result.value).bytes), hex(item));
    // The author side sorts the reversed input into the same bytes.
    assert.equal(hex(encodeValue(make(set(time), [...increasing].reverse().map(Time))).bytes), hex(item));
  });

  test("swapping the first two or duplicating the first stops at one comparison", () => {
    for (const values of [[1, 0, ...increasing.slice(2)], [0, 0, ...increasing.slice(2)]]) {
      const meter = new ValueWork();
      assert.equal(reason(cat(PREFIX, times(values)), undefined, meter), "invalid-value");
      assert.equal(meter.comparisons, 1);
      assert.equal(meter.valueNodes, 3);
    }
  });

  test('text charges 10 octets per comparison of "a" U+10000 with itself or with an added "x"', () => {
    const s = "61 f0908080"; // "a" U+10000: 5 octets
    const sx = "61 f0908080 78";
    const cases: [string, string, string, number][] = [
      ["equal", `65 ${s}`, `65 ${s}`, 5 + 5],
      ["prefix first", `65 ${s}`, `66 ${sx}`, 5 + 6],
      ["prefix second", `66 ${sx}`, `65 ${s}`, 6 + 5],
    ];
    for (const [name, x, y, read] of cases) {
      const meter = new ValueWork();
      const outcome = pairReason(unhex(`82 82 0d 02 82 ${x} ${y}`), undefined, meter);
      assert.equal(outcome, name === "prefix first" ? "accepted" : "invalid-value", name);
      assert.equal(meter.comparisons, 1, name);
      assert.equal(meter.octets, read + 10, name);
    }
  });
});

describe("the 3.1 depth, node and fraction limits on decoding", () => {
  const options = (k: number) => `${"82 0b ".repeat(k)}00`;

  test("127 Options around Bool are accepted; 128 stop", () => {
    const ok = decoded(cat(PREFIX, options(127), "80"));
    assert.equal(hex(encodeValue(ok.value).bytes), hex(cat(PREFIX, options(127), "80")));
    assert.throws(() => decodeValue(cat(PREFIX, options(128), "80")), ExecutionLimit);
    assert.throws(() => decodeValuePair(cat("82", options(128), "80")), ExecutionLimit);
  });

  test("List(Bool) with 65,533 elements fits; one more stops", () => {
    const meter = new ValueWork();
    decoded(cat(PREFIX, "82 0c 00", head(4, 65_533), "f4".repeat(65_533)), undefined, meter);
    assert.equal(meter.typeNodes + meter.valueNodes, 65_536);
    assert.throws(() => decodeValue(cat(PREFIX, "82 0c 00", head(4, 65_534), "f4".repeat(65_534))), ExecutionLimit);
    // The count is bounded before any element is read.
    const stopped = new ValueWork();
    assert.throws(() => decodeValuePair(cat("82 82 0c 00", head(4, 65_534), "f4".repeat(65_534)), undefined, stopped), ExecutionLimit);
    assert.equal(stopped.valueNodes, 1);
  });

  test("a huge truncated declared count is invalid-encoding", () => {
    assert.equal(reason(cat(PREFIX, "82 0c 00 9a ffffffff f4")), "invalid-encoding");
    assert.equal(reason(cat(PREFIX, "82 0e 9a ffffffff")), "invalid-encoding");
    assert.equal(pairReason(unhex("82 82 0c 00 9b 0000000100000000")), "invalid-encoding");
  });

  const big = (exponent: number, plus = 0n) => {
    const x = (1n << BigInt(exponent)) + plus;
    let h = x.toString(16);
    if (h.length % 2) h = `0${h}`;
    return `c2 ${head(2, h.length / 2)} ${h}`;
  };

  test("Set(Number) {1/x, x/1} for x = 2^8184: 2,048 reduction units and a comparison that fits", () => {
    const meter = new ValueWork();
    const item = cat(PREFIX, "82 0d 01 82", `82 01 ${big(8184)}`, `82 ${big(8184)} 01`);
    decoded(item, undefined, meter);
    assert.equal(meter.work.fractions, 2048);
    assert.equal(meter.comparisons, 1);
  });

  test("for x = 2^8192 the comparison stops", () => {
    const meter = new ValueWork();
    const item = cat(PREFIX, "82 0d 01 82", `82 01 ${big(8192)}`, `82 ${big(8192)} 01`);
    assert.throws(() => decodeValue(item, undefined, meter), ExecutionLimit);
    assert.equal(meter.work.fractions, 2 * 1025);
  });

  test("Number x/(x+1) for x = 2^8184 spends the whole reduction budget once", () => {
    const meter = new ValueWork();
    const item = cat(PREFIX, "01 82", big(8184), big(8184, 1n));
    const result = decoded(item, num, meter);
    assert.equal(meter.work.fractions, 1_048_576);
    const encoded = encodeValue(result.value, meter);
    assert.equal(hex(encoded.bytes), hex(item));
    assert.equal(meter.work.fractions, 1_048_576);
    // A second decode on the same meter has no budget left.
    assert.throws(() => decodeValue(item, num, meter), ExecutionLimit);
  });
});

describe("the local item ceiling", () => {
  const LIMIT_TEXT = 16_777_181;
  const DIGEST = "782b6ebb14800d6c49bf1ad858e086e2f3dc440288c628fc8669a894d8ea52a1";

  test("Text of 16,777,181 x reaches the ceiling exactly; one more stops on write and read", () => {
    assert.equal(MAX_ITEM_OCTETS, 16_777_216);
    const encoded = encodeValue(make(text, T("x".repeat(LIMIT_TEXT))));
    assert.equal(encoded.bytes.length, 16_777_216);
    assert.equal(hex(encoded.bytes.subarray(0, 35)), hex(cat(PREFIX, "02 7a 00ffffdd")));
    assert.equal(hex(encoded.digest), DIGEST);
    const back = decoded(encoded.bytes, text);
    assert.equal(hex(back.digest), DIGEST);

    assert.throws(() => encodeValue(make(text, T("x".repeat(LIMIT_TEXT + 1)))), ExecutionLimit);
    const over = new Uint8Array(16_777_217);
    over.set(unhex(`${PREFIX} 02 7a 00ffffde`));
    over.fill(0x78, 35);
    const meter = new ValueWork();
    assert.throws(() => decodeValue(over, undefined, meter), ExecutionLimit);
    assert.equal(meter.work.framed, 0, "bounded before framing");
    assert.throws(() => decodeValuePair(over), ExecutionLimit);
  });

  test("a pair 28 octets under the ceiling has a standalone form over it", () => {
    const value = make(text, T("x".repeat(16_777_209)));
    assert.equal(encodeValuePair(value).bytes.length, 16_777_216);
    assert.throws(() => encodeValue(value), ExecutionLimit);
  });

  test("expanding 257 copies of one 65,536-octet string stops before writing", () => {
    const s = "y".repeat(65_536);
    const value = make(list(text), Array.from({ length: 257 }, () => T(s)));
    const meter = new ValueWork();
    assert.throws(() => encodeValue(value, meter), ExecutionLimit);
    assert.throws(() => encodeValuePair(value, meter), ExecutionLimit);
    assert.equal(meter.octets, 0, "no text was written");
    assert.equal(meter.valueNodes, 0);
    // Each copy is 5 + 65,536 octets. 255 copies fit: 29 + 3 + 2 + 255 × 65,541.
    const fits = encodeValue(make(list(text), Array.from({ length: 255 }, () => T(s))));
    assert.equal(fits.bytes.length, 29 + 3 + 2 + 255 * 65_541);
  });

  test("one shared byte view repeated in a list also stops", () => {
    const view = new Uint8Array(65_536);
    const value = make(list({ kind: "entity" }), Array.from({ length: 257 }, () => ({ kind: "entity", name: view })));
    assert.throws(() => encodeValue(value), ExecutionLimit);
  });
});

describe("byte ownership", () => {
  test("outputs share no storage with each other, the input or the checked value", () => {
    const name = Uint8Array.of(1, 2, 3);
    const value = make({ kind: "entity" }, { kind: "entity", name });
    const first = encodeValue(value);
    const second = encodeValue(value);
    assert.notEqual(first.bytes.buffer, second.bytes.buffer);
    first.bytes.fill(0);
    first.digest.fill(0);
    name.fill(9);
    assert.equal(hex(second.bytes), hex(cat(PREFIX, "05 43 010203")));
    assert.equal(hex(encodeValue(value).bytes), hex(second.bytes));

    const input = cat("82 05 43 010203");
    const back = decodeValuePair(input);
    assert.ok(back.ok);
    input.fill(0);
    assert.deepEqual(inspectValue(back.value).value, { kind: "entity", name: Uint8Array.of(1, 2, 3) });
  });

  test("the real extent of a view, a Buffer and a subclass with a false length", () => {
    const item = unhex(`${PREFIX} 00 f5`);
    const backing = new Uint8Array(item.length + 8);
    backing.set(item, 4);
    const view = backing.subarray(4, 4 + item.length);
    assert.equal(hex(decoded(view).digest), sha(item));
    assert.equal(hex(decoded(Buffer.from(item)).digest), sha(item));
    class Liar extends Uint8Array {
      override get length() {
        return 1;
      }
    }
    const liar = new Liar(item);
    assert.equal(hex(decoded(liar).digest), sha(item));
  });

  test("shared storage is copied once", () => {
    const item = unhex(`${PREFIX} 05 43 010203`);
    const shared = new Uint8Array(new SharedArrayBuffer(item.length));
    shared.set(item);
    const meter = new ValueWork();
    const result = decoded(shared, undefined, meter);
    shared.fill(0);
    assert.equal(meter.work.copied, item.length + 3);
    assert.equal(hex(result.digest), sha(item));
    assert.equal(hex(encodeValue(result.value).bytes), hex(item));
  });

  test("a meter accessor cannot change the input between decoding and hashing", () => {
    const input = cat(PREFIX, "00 f4");
    const digest = sha(input);
    const meter = new ValueWork();
    const work = meter.work;
    let reads = 0;
    Object.defineProperty(meter, "work", {
      get() {
        if (++reads === 2) input[input.length - 1] = 0xf5;
        return work;
      },
    });
    const result = decoded(input, bool, meter);
    assert.deepEqual(inspectValue(result.value).value, B(false));
    assert.equal(hex(result.digest), digest);
    assert.equal(hex(encodeValue(result.value, meter).digest), digest);
    assert.equal(work.hashed, 2 * input.length);
    assert.equal(reads, 0);
  });

  test("pair framing, shared snapshots and byte copies use the private meter", () => {
    const bytes = unhex("82 05 41 01");
    const shared = new Uint8Array(new SharedArrayBuffer(bytes.length));
    shared.set(bytes);
    const meter = new ValueWork();
    const work = meter.work;
    Object.defineProperty(meter, "work", { get() { throw new Error("caller accessor"); } });
    const result = decodeValuePair(shared, undefined, meter);
    assert.ok(result.ok);
    assert.equal(work.copied, bytes.length + 1);
    assert.equal(work.framed, bytes.length);
    assert.equal(work.hashed, 0);
    assert.deepEqual(encodeValuePair(result.value, meter).bytes, bytes);
  });

  test("a forged value is a TypeError", () => {
    for (const forged of [{}, Object.create(Value.prototype), null, undefined]) {
      assert.throws(() => encodeValue(forged as Value), TypeError);
      assert.throws(() => encodeValuePair(forged as Value), TypeError);
    }
  });

  test("an unchecked input goes through makeValue, whose invalid-value ends the operation", () => {
    assert.deepEqual(makeValue(set(num), [N(2, 4)]), { ok: false, reason: "invalid-value" });
  });
});

describe("costs", () => {
  test("a refused denominator preserves the widths of integers already read", () => {
    // 2^64 has nine magnitude octets. Only an integer denominator adds its width.
    for (const [suffix, units] of [["f4", 9], ["00", 10], ["20", 10]] as const) {
      const meter = new ValueWork();
      const bytes = cat("82 01 82 c2 49 01" + "00".repeat(8), suffix);
      assert.equal(pairReason(bytes, num, meter), "invalid-value");
      assert.equal(meter.widths, units);
      assert.equal(meter.work.fractions, 0);
    }
  });

  test("refusal and success costs are recorded", (t) => {
    const report = (name: string, run: (m: ValueWork) => unknown) => {
      const m = new ValueWork();
      let outcome: unknown;
      try {
        outcome = run(m);
      } catch (error) {
        outcome = (error as Error).name;
      }
      const r = outcome as { ok?: boolean; reason?: string };
      t.diagnostic(`${name}: ${r?.ok === true ? "ok" : (r?.reason ?? String(outcome))} ${JSON.stringify({ value: m.toJSON(), work: m.work.toJSON() })}`);
      return m;
    };
    const H = make(set(num), [N(2), N(-1), N(1, 2)]);
    const enc = report("encode §1", (m) => encodeValue(H, m));
    assert.equal(enc.work.hashed, 42);
    assert.equal(enc.typeNodes, 2);
    assert.equal(enc.valueNodes, 4);
    assert.equal(enc.widths, 6);
    report("decode §1", (m) => decodeValue(encodeValue(H).bytes, undefined, m));
    const refused = report("decreasing set", (m) => decodeValue(cat(PREFIX, "82 0d 01 82 82 01 02 82 20 01"), undefined, m));
    assert.equal(refused.work.hashed, 0, "a refusal hashes nothing");
    assert.equal(refused.comparisons, 1);
    report("mapping keys §7", (m) =>
      decodeValue(
        unhex(`${PREFIX} 82 0d 82 0e 83 82 67 636f6e74657874 82 0b 02 82 66 66696c696e67 02 82 64 726f6c65 02 80`),
        undefined,
        m,
      ),
    );
  });
});
