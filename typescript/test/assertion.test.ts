// Slice 1B.1 (docs/alg2/1b-1-assertion.md): one unsigned assertion, its bytes and its Ref.
//
// The corpus check projects the 47 body rows of vectors/alg2/claim.json and runs the command on
// them. That is 47 body cases out of 101, not the full suite. Expected octets and Refs below are
// transcribed from vectors/alg2/assertion-bytes.md and the brief, never computed by the witness.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  decodeAssertion,
  encodeAssertion,
  type AssertionBody,
  type Pointer,
  type Target,
} from "../src/assertion.ts";

const CORPUS = new URL("../../vectors/alg2/claim.json", import.meta.url);
const RUNNER = fileURLToPath(new URL("./claim-runner.ts", import.meta.url));
const CORPUS_SHA256 = "a4de0f9a17002963621f5f67d4ed2aae66331588e12c053a2ac8a1605c528ce7";
const CORPUS_COUNTS = { body: 47, sign: 4, verify: 19, file: 19, export: 6, receive: 6 };

const h = (text: string): Uint8Array => new Uint8Array(Buffer.from(text.replace(/\s+/g, ""), "hex"));
const hx = (bytes: Uint8Array): string => Buffer.from(bytes).toString("hex");

const K = h("d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a");
const A_HEAD = `88 74 7268697a6f6d617469632e617373657274696f6e 02 69 707265766965772e31
  5820 d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a f6 f6 f6 81 83 6178`;
/** A with its target replaced by the given hex, context still null. */
const aWith = (target: string): Uint8Array => h(`${A_HEAD} ${target} f6`);
const A = aWith("82 00 f5");
const A_REF = "e37208280cc02adb1b4aa5bb87ed817ea8e0b5ca18a2f5e8f42c897c36502655";
const B = h(`88 74 7268697a6f6d617469632e617373657274696f6e 02 69 707265766965772e31
  5820 d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a
  20 00 0a 82 83 6178 83 01 22 05 f6 83 62746f 82 05 4141 6163`);
const B_REF = "66c21fbb9063a8a18a406f9f546d392ebf10a2904658a5c0f19eab82b7cbbc36";

const body = (pointers: readonly Pointer[], extra: Partial<AssertionBody> = {}): AssertionBody => ({
  generation: 2,
  profile: "preview.1",
  author: K,
  authored: null,
  lower: null,
  upper: null,
  pointers,
  ...extra,
});
const at = (target: Target, context: string | null = null): Pointer => ({ role: "x", target, context });
const typedA = body([at({ kind: "bool", value: true })]);
const typedB = body(
  [
    at({ kind: "number", numerator: -3n, denominator: 5n }),
    { role: "to", target: { kind: "entity", name: h("41") }, context: "c" },
  ],
  { authored: -1n, lower: 0n, upper: 10n },
);

function outcome(bytes: Uint8Array, pin?: Uint8Array): string {
  const result = decodeAssertion(bytes, pin);
  return result.ok ? `ok ${hx(result.ref)}` : result.reason;
}

function encoded(value: unknown): string {
  const result = encodeAssertion(value as AssertionBody);
  return result.ok ? `ok ${hx(result.bytes)} ${hx(result.ref)}` : result.reason;
}

function sha256(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

type Row = [string, string, unknown[], unknown];

/** Inventory failures of a distributed corpus: its raw digest, then its six operation counts. */
function inventoryFailures(raw: Uint8Array): string[] {
  const failures: string[] = [];
  if (sha256(raw) !== CORPUS_SHA256) failures.push("digest");
  const [, rows] = JSON.parse(Buffer.from(raw).toString("utf8")) as [string, Row[]];
  const counts: Record<string, number> = {};
  for (const [, operation] of rows) counts[operation] = (counts[operation] ?? 0) + 1;
  for (const [operation, count] of Object.entries(CORPUS_COUNTS)) {
    if (counts[operation] !== count) failures.push(`${operation} count`);
  }
  if (rows.length !== 101) failures.push("total");
  return failures;
}

const dir = mkdtempSync(join(tmpdir(), "alg2-claim-"));
after(() => rmSync(dir, { recursive: true, force: true }));
const write = (name: string, text: string | Uint8Array): string => {
  const path = join(dir, name);
  writeFileSync(path, text);
  return path;
};
const runner = (...args: string[]) => {
  const run = spawnSync(process.execPath, [RUNNER, ...args], { encoding: "utf8", timeout: 60_000 });
  return { status: run.status, stdout: run.stdout, stderr: run.stderr };
};

const raw = new Uint8Array(readFileSync(CORPUS));
assert.deepEqual(inventoryFailures(raw), [], "check the distributed inventory before projection");
const corpusRows = (JSON.parse(Buffer.from(raw).toString("utf8")) as [string, Row[]])[1];
const bodyRows = corpusRows.filter(([, operation]) => operation === "body");
const bodySuite = (rows: readonly Row[]): string => `${JSON.stringify(["claim-1", rows])}\n`;

describe("the distributed corpus, body rows only", () => {
  test("47 body cases out of 101 agree through the command; this is not full suite success", () => {
    assert.equal(bodyRows.length, 47);
    const run = runner(write("body.json", bodySuite(bodyRows)));
    assert.equal(run.status, 0, run.stderr);
    const actual = JSON.parse(run.stdout) as [string, unknown][];
    assert.deepEqual(
      actual,
      bodyRows.map(([id, , , expected]) => [id, expected]),
    );
    const tally: Record<string, number> = {};
    for (const [, result] of actual) {
      const key = typeof result === "string" ? result : "ok";
      tally[key] = (tally[key] ?? 0) + 1;
    }
    assert.deepEqual(tally, {
      ok: 17,
      "invalid-encoding": 13,
      unsupported: 3,
      "invalid-body": 13,
      "address-mismatch": 1,
    });
  });

  test("every success re-encodes from its decoded fields to the same bytes and Ref", () => {
    let successes = 0;
    for (const [id, , [bytesHex, pin]] of bodyRows) {
      const bytes = h(bytesHex as string);
      const decoded = decodeAssertion(bytes, pin === null ? undefined : h(pin as string));
      if (!decoded.ok) continue;
      successes += 1;
      const again = encodeAssertion(decoded.body);
      assert.ok(again.ok, id);
      assert.equal(hx(again.bytes), bytesHex, id);
      assert.equal(hx(again.ref), hx(decoded.ref), id);
    }
    assert.equal(successes, 17);
  });
});

describe("A and B from typed values", () => {
  test("A is 78 octets with its Ref", () => {
    const result = encodeAssertion(typedA);
    assert.ok(result.ok);
    assert.equal(result.bytes.length, 78);
    assert.equal(hx(result.bytes), hx(A));
    assert.equal(hx(result.ref), A_REF);
  });

  test("B is 89 octets with its Ref", () => {
    const result = encodeAssertion(typedB);
    assert.ok(result.ok);
    assert.equal(result.bytes.length, 89);
    assert.equal(hx(result.bytes), hx(B));
    assert.equal(hx(result.ref), B_REF);
  });

  test("decoding B yields the typed body", () => {
    const result = decodeAssertion(B, h(B_REF));
    assert.ok(result.ok);
    assert.deepEqual(result.body, typedB);
  });
});

describe("checks beyond the JSON suite", () => {
  test("an empty context on B's Entity pointer is an invalid body", () => {
    assert.equal(outcome(h(hx(B).replace(/6163$/, "60"))), "invalid-body");
  });

  test("a 31-octet author is an invalid body", () => {
    const short = h(hx(A).replace("5820d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a",
      "581fd75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f70751"));
    assert.equal(short.length, 77);
    assert.equal(outcome(short), "invalid-body");
  });

  test("generation Text \"2\" is unsupported", () => {
    assert.equal(outcome(h(hx(A).replace("6e0269", "6e613269"))), "unsupported");
  });
});

describe("the encoder refuses without repair", () => {
  const { generation: _g, ...noGeneration } = typedA;
  const { profile: _p, ...noProfile } = typedA;
  const { upper: _u, ...noUpper } = typedA;

  test("an absent or wrong binding is unsupported, even with another fault", () => {
    assert.equal(encoded(noGeneration), "unsupported");
    assert.equal(encoded({ ...noProfile, pointers: [] }), "unsupported");
    assert.equal(encoded({ ...typedA, generation: 3, pointers: [] }), "unsupported");
    assert.equal(encoded({ ...typedA, generation: 2n }), "unsupported");
    assert.equal(encoded({ ...typedA, generation: "2" }), "unsupported");
    assert.equal(encoded({ ...typedA, profile: "preview.2", extra: 1 }), "unsupported");
    assert.equal(encoded(null), "unsupported");
  });

  test("an extra or missing field is an invalid body", () => {
    assert.equal(encoded({ ...typedA, extra: null }), "invalid-body");
    assert.equal(encoded(noUpper), "invalid-body");
    assert.equal(encoded(body([{ role: "x", target: { kind: "bool", value: true } } as Pointer])), "invalid-body");
    assert.equal(encoded(body([{ ...at({ kind: "bool", value: true }), note: "" } as Pointer])), "invalid-body");
    assert.equal(encoded(body([at({ kind: "bool", value: true, extra: 1 } as Target)])), "invalid-body");
    assert.equal(encoded(body([at({ kind: "time" } as Target)])), "invalid-body");
  });

  test("equal or inverted bounds are an invalid body; one bound alone is accepted", () => {
    assert.equal(encoded({ ...typedA, lower: 5n, upper: 5n }), "invalid-body");
    assert.equal(encoded({ ...typedA, lower: 6n, upper: 5n }), "invalid-body");
    assert.match(encoded({ ...typedA, lower: 5n }), /^ok /);
    assert.match(encoded({ ...typedA, upper: -5n }), /^ok /);
  });

  test("a context is refused on other targets and when empty", () => {
    assert.equal(encoded(body([at({ kind: "bool", value: true }, "c")])), "invalid-body");
    assert.equal(encoded(body([at({ kind: "text", value: "t" }, "c")])), "invalid-body");
    assert.equal(encoded(body([at({ kind: "key", key: K }, "c")])), "invalid-body");
    assert.equal(encoded(body([at({ kind: "entity", name: h("41") }, "")])), "invalid-body");
  });

  test("an isolated surrogate anywhere is an invalid body", () => {
    assert.equal(encoded(body([at({ kind: "text", value: "\ud800" })])), "invalid-body");
    assert.equal(encoded(body([at({ kind: "text", value: "a\udc00" })])), "invalid-body");
    assert.equal(encoded(body([{ role: "\ud800", target: { kind: "bool", value: true }, context: null }])), "invalid-body");
    assert.equal(encoded(body([at({ kind: "entity", name: h("41") }, "\udfff")])), "invalid-body");
    assert.equal(encoded(body([at({ kind: "external", scheme: "", locator: "\ud83d", version: "" })])), "invalid-body");
  });

  test("an invalid fraction is an invalid body", () => {
    const number = (numerator: bigint, denominator: bigint) => body([at({ kind: "number", numerator, denominator })]);
    assert.equal(encoded(number(-6n, 10n)), "invalid-body");
    assert.equal(encoded(number(0n, 2n)), "invalid-body");
    assert.equal(encoded(number(1n, 0n)), "invalid-body");
    assert.equal(encoded(number(3n, -5n)), "invalid-body");
    assert.equal(encoded(number(-3n, -5n)), "invalid-body");
    assert.match(encoded(number(0n, 1n)), /^ok /);
  });

  test("other structural faults are invalid bodies", () => {
    assert.equal(encoded(body([])), "invalid-body");
    assert.equal(encoded({ ...typedA, author: K.subarray(0, 31) }), "invalid-body");
    assert.equal(encoded({ ...typedA, authored: 1 }), "invalid-body");
    assert.equal(encoded(body([{ role: "", target: { kind: "bool", value: true }, context: null }])), "invalid-body");
    assert.equal(encoded(body([at({ kind: "entity", name: new Uint8Array() })])), "invalid-body");
    assert.equal(encoded(body([at({ kind: "bytes", media: "", contents: new Uint8Array() })])), "invalid-body");
    assert.equal(encoded(body([at({ kind: "occurrence", address: K, position: -1n })])), "invalid-body");
    assert.equal(encoded(body([at({ kind: "ref", address: new Uint8Array(33) })])), "invalid-body");
    assert.equal(encoded(body([at({ kind: "float" } as unknown as Target)])), "invalid-body");
  });
});

describe("caller memory", () => {
  test("mutating the input after decoding leaves the result unchanged", () => {
    const input = new Uint8Array(B);
    const result = decodeAssertion(input);
    assert.ok(result.ok);
    input.fill(0);
    assert.deepEqual(result.body, typedB);
    assert.equal(hx(result.ref), B_REF);
  });

  test("a Buffer input is copied, not viewed", () => {
    const input = Buffer.from(B);
    const result = decodeAssertion(input);
    assert.ok(result.ok);
    input.fill(0);
    assert.deepEqual(result.body.author, K);
    const second = result.body.pointers[1]!.target;
    assert.ok(second.kind === "entity");
    assert.deepEqual(second.name, h("41"));
  });

  test("mutating encoder inputs after encoding leaves the result unchanged", () => {
    const author = new Uint8Array(K);
    const name = h("41");
    const result = encodeAssertion(body([at({ kind: "entity", name }, "c")], { author }));
    assert.ok(result.ok);
    const before = hx(result.bytes);
    author.fill(0);
    name.fill(0);
    assert.equal(hx(result.bytes), before);
  });
});

describe("structure is independent of the current time", () => {
  test("bounds far in the past or future are accepted", () => {
    for (const [lower, upper] of [
      [-(1n << 70n), -(1n << 69n)],
      [1n << 69n, 1n << 70n],
      [0n, 1n],
    ] as const) {
      const value = { ...typedA, lower, upper };
      const encodedValue = encodeAssertion(value);
      assert.ok(encodedValue.ok);
      const decoded = decodeAssertion(encodedValue.bytes);
      assert.ok(decoded.ok);
      assert.deepEqual(decoded.body, value);
    }
  });
});

describe("argument-width boundaries", () => {
  const times: readonly [bigint, string, string][] = [
    [23n, "82 04 17", "2cae07ebafd9efcc1ff33d538108a9db3bb318b390018b48b2c18d77c03bd2b3"],
    [24n, "82 04 1818", "95a3189dfe303a7a4a08b698bc7b4e810d2574d008c3c5b2d481d9e6a27aadbb"],
    [255n, "82 04 18ff", "4c1322e7d3822d5e42d8020c5a4daa8f1a11ba588c531696682798e24565f180"],
    [256n, "82 04 190100", "949f9d5c660adbdab9e13639376bcb83357bcd778147d861bb4bfc303589926b"],
    [65535n, "82 04 19ffff", "97b579838472496d5325ffac9a8b05f40a8fd6e50e041dbc75e9cb0280e714b3"],
    [65536n, "82 04 1a00010000", "cdcb94336705020c9919317524e1d63629dd198aaaca22c70b76a18fd692c910"],
    [(1n << 32n) - 1n, "82 04 1affffffff", "483ba13424cb905a38546554dc88e6519f86c3d292b6aa63e25b655dc813f279"],
    [1n << 32n, "82 04 1b0000000100000000", "63dfa5001ad7facb703d0691ba91b3e3e7ad80ba9fea6e2141429ef6d5b264b4"],
  ];

  for (const [microseconds, target, ref] of times) {
    test(`Time ${microseconds} in both directions`, () => {
      const value = body([at({ kind: "time", microseconds })]);
      const bytes = aWith(target);
      assert.equal(encoded(value), `ok ${hx(bytes)} ${ref}`);
      const decoded = decodeAssertion(bytes, h(ref));
      assert.ok(decoded.ok);
      assert.deepEqual(decoded.body, value);
    });
  }

  test("nonminimal spellings are invalid encodings", () => {
    for (const target of ["82 04 1900ff", "82 04 1a0000ffff", "82 04 1b00000000ffffffff", "82 04 1817"]) {
      assert.equal(outcome(aWith(target)), "invalid-encoding", target);
    }
  });

  test("Text targets of 24 and 256 ASCII octets in both directions", () => {
    for (const [length, header] of [
      [24, "7818"],
      [256, "790100"],
    ] as const) {
      const value = body([at({ kind: "text", value: "a".repeat(length) })]);
      const bytes = aWith(`82 02 ${header} ${"61".repeat(length)}`);
      const result = encodeAssertion(value);
      assert.ok(result.ok);
      assert.equal(hx(result.bytes), hx(bytes));
      const decoded = decodeAssertion(bytes);
      assert.ok(decoded.ok);
      assert.deepEqual(decoded.body, value);
      assert.equal(hx(decoded.ref), hx(result.ref));
    }
  });

  test("a nonempty context on a Ref and on an Occurrence target is accepted", () => {
    for (const target of [
      { kind: "ref", address: h(B_REF) },
      { kind: "occurrence", address: h(B_REF), position: 1n },
    ] as const) {
      const value = body([at(target, "c")]);
      const result = encodeAssertion(value);
      assert.ok(result.ok, target.kind);
      const decoded = decodeAssertion(result.bytes);
      assert.ok(decoded.ok);
      assert.deepEqual(decoded.body, value);
    }
  });
});

describe("refusal order and bounded work", () => {
  const wrongPin = h(B_REF);

  test("bignum tags require byte strings, and other tags and simple values are forbidden", () => {
    assert.equal(outcome(aWith("82 04 c2 69 313233343536373839")), "invalid-encoding");
    assert.equal(outcome(aWith("82 04 c4 49 010000000000000000")), "invalid-encoding");
    assert.equal(outcome(aWith("82 00 f7")), "invalid-encoding");
  });

  test("an extra item in a target or pointer violates the body layout", () => {
    assert.equal(outcome(aWith("83 00 f5 f6")), "invalid-body");
    const extra = hx(A).replace(/83(61788200f5f6)$/, "84$1f6");
    assert.equal(outcome(h(extra)), "invalid-body");
  });

  test("framing decides before the pin", () => {
    assert.equal(outcome(h(hx(A).replace("6e0269", "6e180269")), wrongPin), "invalid-encoding");
    assert.equal(outcome(h(hx(A).replace("6e0269", "6e0369").slice(0, -2)), wrongPin), "invalid-encoding");
  });

  test("binding and layout decide before the pin", () => {
    assert.equal(outcome(h(hx(A).replace("6e0269", "6e0369")), wrongPin), "unsupported");
    assert.equal(outcome(h(hx(A).replace(/818361788200f5f6$/, "80")), wrongPin), "invalid-body");
  });

  test("100,000 singleton wrappers around false are an invalid body; truncated, an invalid encoding", () => {
    const deep = aWith(`${"81".repeat(100_000)} f4`);
    assert.equal(deep.length, 78 - 2 + 100_000);
    assert.equal(outcome(deep), "invalid-body");
    assert.equal(outcome(deep, wrongPin), "invalid-body");
    assert.equal(outcome(deep.subarray(0, deep.length - 1)), "invalid-encoding");
    assert.equal(outcome(deep.subarray(0, deep.length - 2), wrongPin), "invalid-encoding");
  });

  test("huge advertised lengths are refused without allocating from them", () => {
    const before = process.memoryUsage().arrayBuffers;
    assert.equal(outcome(h("9affffffff")), "invalid-encoding");
    assert.equal(outcome(h("815bffffffffffffffff")), "invalid-encoding");
    assert.equal(outcome(h("9bffffffffffffffff")), "invalid-encoding");
    assert.equal(outcome(h("817bffffffffffffffff")), "invalid-encoding");
    assert.ok(process.memoryUsage().arrayBuffers - before < 1 << 20);
  });

  test("a host failure while reading valid Text leaves no semantic result", (t) => {
    const limit = new RangeError("simulated host string limit");
    t.mock.method(TextDecoder.prototype, "decode", () => { throw limit; });
    assert.throws(() => decodeAssertion(A), (error) => error === limit);
  });

  test("a pin that is not 32 octets is a misuse, not a refusal", () => {
    assert.throws(() => decodeAssertion(A, new Uint8Array(31)), TypeError);
  });
});

describe("the claim runner command", () => {
  const refused = (name: string, text: string | Uint8Array, pattern: RegExp) => {
    const run = runner(write(name, text));
    assert.equal(run.status, 2, run.stderr);
    assert.equal(run.stdout, "");
    assert.match(run.stderr, pattern);
  };
  const withRow = (change: (rows: Row[]) => void): string => {
    const rows = structuredClone(bodyRows);
    change(rows);
    return bodySuite(rows);
  };

  test("a missing argument or file is refused", () => {
    assert.equal(runner().status, 2);
    const run = runner(join(dir, "absent.json"));
    assert.equal(run.status, 2);
    assert.equal(run.stdout, "");
  });

  test("an empty, truncated or non-UTF-8 suite is refused", () => {
    refused("empty.json", "", /not UTF-8 JSON/);
    const text = bodySuite(bodyRows);
    refused("truncated.json", text.slice(0, text.length >> 1), /not UTF-8 JSON/);
    refused("latin1.json", Buffer.concat([Buffer.from('["claim-1",[["a","body",["'), Buffer.from([0xff])]), /not UTF-8 JSON/);
    refused("bom.json", `﻿${text}`, /not UTF-8 JSON/);
    refused("trailing.json", `${text} x`, /not UTF-8 JSON/);
  });

  test("wrong-shaped suites are refused", () => {
    refused("tag.json", JSON.stringify(["claim-2", bodyRows]), /suite tag/);
    refused("no-cases.json", JSON.stringify(["claim-1", []]), /nonempty/);
    refused("object.json", JSON.stringify({ suite: "claim-1" }), /expected an array/);
    refused("arity.json", withRow((rows) => rows[0]!.push(null as never)), /expected an array of 4/);
    refused("inputs.json", withRow((rows) => rows[0]![2].push(null)), /inputs: expected an array of 2/);
    refused("id.json", withRow((rows) => (rows[0]![0] = "A")), /bad id/);
    refused(
      "time.json",
      withRow((rows) => ((rows[1]![3] as unknown[][])[1]![1] = -1)),
      /wrong type/,
    );
    refused(
      "integer.json",
      withRow((rows) => ((rows[1]![3] as unknown[][])[1]![1] = "-0")),
      /wrong type/,
    );
    refused(
      "target.json",
      withRow((rows) => (((rows[0]![3] as unknown[][])[1]![4] as unknown[][])[0]![1] = ["boolean", true])),
      /unknown target/,
    );
  });

  test("a duplicate ID is refused", () => {
    refused("duplicate.json", withRow((rows) => (rows[1]![0] = "a")), /duplicate id/);
  });

  test("invalid hex is refused", () => {
    refused("upper.json", withRow((rows) => (rows[0]![2][0] = (rows[0]![2][0] as string).toUpperCase())), /invalid hex/);
    refused("odd.json", withRow((rows) => (rows[0]![2][0] = "881")), /invalid hex/);
    refused("pin.json", withRow((rows) => (rows[0]![2][1] = "00")), /invalid hex/);
  });

  test("an unknown outcome is refused", () => {
    refused("outcome.json", withRow((rows) => (rows[16]![3] = "invalid-length")), /unknown result/);
    refused("ok.json", withRow((rows) => ((rows[0]![3] as unknown[])[0] = "okay")), /unknown result/);
  });

  test("any other operation is refused, even mixed into a valid suite", () => {
    const sign = corpusRows.find(([, operation]) => operation === "sign")!;
    refused("mixed.json", bodySuite([...bodyRows, sign]), /outside slice 1B\.1/);
    refused("unknown.json", withRow((rows) => (rows[3]![1] = "decode")), /unknown operation/);
    refused("corpus.json", raw, /outside slice 1B\.1/);
  });

  test("a wrong expected digest for a is a mismatch that still reports every actual row", () => {
    const run = runner(write("wrong-a.json", withRow((rows) => ((rows[0]![3] as unknown[])[2] = B_REF))));
    assert.equal(run.status, 1);
    assert.match(run.stderr, /^mismatch: a$/m);
    const actual = JSON.parse(run.stdout) as [string, unknown][];
    assert.equal(actual.length, 47);
    assert.deepEqual(actual[0], ["a", (bodyRows[0]![3] as unknown[])]);
    assert.equal((actual[0]![1] as unknown[])[2], A_REF);
  });

  test("removing one row runs in isolation but fails the distributed inventory", () => {
    const shortened = bodyRows.slice(1);
    const run = runner(write("short.json", bodySuite(shortened)));
    assert.equal(run.status, 0, run.stderr);
    assert.equal((JSON.parse(run.stdout) as unknown[]).length, 46);

    const corpus = JSON.parse(Buffer.from(raw).toString("utf8")) as [string, Row[]];
    corpus[1] = corpus[1].filter(([id]) => id !== "tail");
    const copy = new Uint8Array(Buffer.from(`${JSON.stringify(corpus)}\n`));
    assert.deepEqual(inventoryFailures(copy), ["digest", "body count", "total"]);
  });
});
