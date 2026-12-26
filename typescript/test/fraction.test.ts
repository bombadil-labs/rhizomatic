import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { decodeAssertion, encodeAssertion, type AssertionBody, type Pointer } from "../src/assertion.ts";
import { ExecutionLimit } from "../src/limits.ts";
import { DEFAULT_LIMITS } from "../src/limits.ts";
import { exportClaim, inspectFile, inspectMember, readFile, receiveClaim } from "../src/file.ts";
import { signAssertion, verifyProof } from "../src/assertion.ts";
import { corpusRows, runner, suite, write, type Row } from "./claim-corpus.ts";
import { hex, K } from "./hand.ts";
import { A_REF, bstrHead, cat, h, PROFILE } from "./helpers/cbor.ts";

/** RFC 8032 §7.1 test 1: the seed of K. A test identity only. */
const SEED_K = h("9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60");
const DOMAIN = "74 7268697a6f6d617469632e617373657274696f6e";
const headFor = (generation: string, pointers: number): string =>
  `88 ${DOMAIN} ${generation} ${PROFILE} 5820 ${K} f6 f6 f6 ${(0x80 + pointers).toString(16)}`;
const A = h(`${headFor("02", 1)} 83 6178 82 00 f5 f6`);
/** The literal proof P of A under K (vectors/alg2/files.md). */
const P = h(`86 74 7268697a6f6d617469632e7369676e6174757265 02 ${PROFILE} 5820 ${K} 5820 ${A_REF} 5840
  7b64af536257beea0c20c1382d49bf6dd4201562d04e8fba8e7968c9ccd9f8a4
  bc8029eb5174c2d417777f82cdfdbaf134e3602e933c2e4e28eb3c68e959c206`);

/** A positive bignum from its magnitude hex: c2 59, a two-octet length, the magnitude. */
const big = (magnitude: string): string => {
  const length = magnitude.length / 2;
  assert.ok(length >= 9 && length < 0x10000 && !magnitude.startsWith("00"));
  return `c2 59 ${length.toString(16).padStart(4, "0")} ${magnitude}`;
};
/** 2^(8k) plus a small addend below 256, as magnitude hex: k + 1 octets. */
const power = (k: number, addend = 0): string => `01${"00".repeat(k - 1)}${addend.toString(16).padStart(2, "0")}`;
const pointer = (role: string, n: string, d: string): string => `83 ${role} 83 01 ${n} ${d} f6`;
const X = "6178";
const Y = "6179";
/** Assertion A with one pointer per entry, in the order given. */
const bodyOf = (...pointers: string[]): Uint8Array => h(`${headFor("02", pointers.length)} ${pointers.join(" ")}`);
const one = (n: string, d: string): Uint8Array => bodyOf(pointer(X, n, d));

const x = power(1023); // 2^8184: 1,024 octets
const EXACT = one(big(x), big(power(1023, 1))); // (x, x+1)
const EXACT_REF = "3db4442c20a42522f6e06481229bfe1052a502ddd19344c1abba155c1ecf28c8";
const EXACT_UNREDUCED = one(big(x), big(power(1023, 2))); // (x, x+2)
const OVER_GCD2 = one(big(power(1024)), big(power(1024, 2))); // (2^8192, 2^8192+2)

/** F(k) as magnitude hex, computed here from the recurrence. */
function fibonacci(k: number): string {
  let [a, b] = [0n, 1n];
  for (let i = 0; i < k; i += 1) [a, b] = [b, a + b];
  const digits = a.toString(16);
  return digits.length % 2 === 0 ? digits : `0${digits}`;
}
const F12000 = fibonacci(12000);
const F12001 = fibonacci(12001);
const FIB = one(big(F12000), big(F12001));
const F48000 = fibonacci(48000);
const F48001 = fibonacci(48001);
const FIB_HUGE = one(big(F48000), big(F48001));
/** FIB with generation 3 in place of 2. */
const FIB_GEN3 = h(`${headFor("03", 1)} ${pointer(X, big(F12000), big(F12001))}`);
const HALF = one(big(power(511)), big(power(1023, 1))); // (2^4088, x+1)
const ARITH_CAP = { arithmetic: 1_048_576 };

const TWO_POW = (bits: bigint): bigint => 1n << bits;
const typed = (...pointers: [string, bigint, bigint][]): AssertionBody => ({
  generation: 2,
  profile: "preview.1",
  author: h(K),
  authored: null,
  lower: null,
  upper: null,
  pointers: pointers.map(
    ([role, numerator, denominator]): Pointer => ({
      role,
      target: { kind: "number", numerator, denominator },
      context: null,
    }),
  ),
});

const PREFIX = "84 6f 7268697a6f6d617469632e66696c65 02 69 707265766965772e31";
/** A file of these members in exactly the order given (fewer than 24). */
const fileOf = (...members: Uint8Array[]): Uint8Array =>
  cat(PREFIX, (0x80 + members.length).toString(16), ...members.flatMap((m) => [bstrHead(m.length), m]));

const limited = (run: () => unknown): void => {
  assert.throws(run, ExecutionLimit);
};

describe("the charge for one pair, decoding and encoding", () => {
  const cases: { name: string; bytes: Uint8Array; typed: AssertionBody; charge: number; expected: string }[] = [
    { name: "(-256, 3)", bytes: one("38 ff", "03"), typed: typed(["x", -256n, 3n]), charge: 2, expected: "ok" },
    { name: "(0, 1)", bytes: one("00", "01"), typed: typed(["x", 0n, 1n]), charge: 1, expected: "ok" },
    { name: "(1, 0)", bytes: one("01", "00"), typed: typed(["x", 1n, 0n]), charge: 0, expected: "invalid-body" },
    {
      name: "(x, x+1)",
      bytes: EXACT,
      typed: typed(["x", TWO_POW(8184n), TWO_POW(8184n) + 1n]),
      charge: 1_048_576,
      expected: "ok",
    },
    {
      name: "(x, x+2)",
      bytes: EXACT_UNREDUCED,
      typed: typed(["x", TWO_POW(8184n), TWO_POW(8184n) + 2n]),
      charge: 1_048_576,
      expected: "invalid-body",
    },
  ];

  test("the default arithmetic budget is 16,777,216 units", () => {
    assert.equal(DEFAULT_LIMITS.arithmetic, 16_777_216);
  });

  for (const c of cases) {
    test(`${c.name} decodes to ${c.expected}`, () => {
      const result = decodeAssertion(c.bytes);
      assert.equal(result.ok ? "ok" : result.reason, c.expected);
    });

    test(`${c.name} encodes to ${c.expected}`, () => {
      const result = encodeAssertion(c.typed);
      assert.equal(result.ok ? "ok" : result.reason, c.expected);
      if (result.ok) assert.equal(hex(result.bytes), hex(c.bytes));
    });
  }

  test("(x, x+1) is 2,133 octets with the Ref of the brief, in both directions", () => {
    assert.equal(EXACT.length, 2133);
    const decoded = decodeAssertion(EXACT, h(EXACT_REF));
    assert.ok(decoded.ok);
    assert.equal(hex(decoded.ref), EXACT_REF);
    const encoded = encodeAssertion(typed(["x", TWO_POW(8184n), TWO_POW(8184n) + 1n]));
    assert.ok(encoded.ok);
    assert.equal(hex(encoded.ref), EXACT_REF);
  });

  test("an over-budget unreduced pair stops with no invalid-body result under lowered arithmetic", () => {
    assert.equal(OVER_GCD2.length, 78 - 3 + 2 + 2 * (4 + 1025));
    for (const encode of [false, true]) {
      const run = encode
        ? () => encodeAssertion(typed(["x", TWO_POW(8192n), TWO_POW(8192n) + 2n]), ARITH_CAP)
        : () => decodeAssertion(OVER_GCD2, undefined, ARITH_CAP);
      limited(run);
    }
  });

  test("(F(12000), F(12001)) stops in both directions under lowered arithmetic", () => {
    assert.equal(F12000.length / 2, 1042);
    assert.equal(F12001.length / 2, 1042);
    assert.equal(FIB.length, 2169);
    for (const encode of [false, true]) {
      const run = encode
        ? () => encodeAssertion(typed(["x", BigInt(`0x${F12000}`), BigInt(`0x${F12001}`)]), ARITH_CAP)
        : () => decodeAssertion(FIB, undefined, ARITH_CAP);
      limited(run);
    }
  });

  test("the same large target under generation 3 is unsupported", () => {
    const result = decodeAssertion(FIB_GEN3);
    assert.deepEqual(result, { ok: false, reason: "unsupported" });
    assert.deepEqual(inspectMember(FIB_GEN3), { kind: "refused", reason: "unsupported" });
  });

  test("framing refuses before any fraction check, and an envelope read keeps members opaque", () => {
    assert.deepEqual(decodeAssertion(FIB.subarray(0, FIB.length - 1)), {
      ok: false,
      reason: "invalid-encoding",
    });
    const file = readFile(fileOf(FIB));
    assert.ok(file.ok);
    assert.equal(hex(file.members[0]!), hex(FIB));
  });
});

describe("one budget across pointers, members and files", () => {
  test("a (1,1) pointer after the exact-budget pair stops under lowered arithmetic", () => {
    const bytes = bodyOf(pointer(X, big(x), big(power(1023, 1))), pointer(X, "01", "01"));
    limited(() => decodeAssertion(bytes, undefined, ARITH_CAP));
    limited(() => encodeAssertion(typed(["x", TWO_POW(8184n), TWO_POW(8184n) + 1n], ["x", 1n, 1n]), ARITH_CAP));
  });

  const UNIT_Y = bodyOf(pointer(Y, "01", "01"));
  const UNIT_X = one("01", "01");

  test('two members of one file, the (1,1) body with role "y" second, stop under lowered arithmetic', () => {
    assert.ok(Buffer.compare(EXACT, UNIT_Y) < 0);
    const file = fileOf(EXACT, UNIT_Y);
    limited(() => inspectFile(file, undefined, ARITH_CAP));
    limited(() => receiveClaim([file], h(A_REF), ARITH_CAP));
  });

  test('two members of one file, the (1,1) body with role "x" first, stop under lowered arithmetic', () => {
    assert.ok(Buffer.compare(UNIT_X, EXACT) < 0);
    const file = fileOf(UNIT_X, EXACT);
    limited(() => inspectFile(file, undefined, ARITH_CAP));
    limited(() => receiveClaim([file], h(A_REF), ARITH_CAP));
  });

  test("separate files, the exact-budget body first: the receive of an unrelated A stops under lowered arithmetic", () => {
    limited(() => receiveClaim([fileOf(EXACT), fileOf(UNIT_X), fileOf(P, A)], h(A_REF), ARITH_CAP));
  });

  test("two deliveries of the same body fit; one more unit stops under lowered arithmetic", () => {
    assert.equal(HALF.length, 78 - 3 + 2 + (4 + 512) + (4 + 1024));
    const result = receiveClaim([fileOf(HALF), fileOf(HALF), fileOf(P, A)], h(A_REF), ARITH_CAP);
    assert.ok(result.ok);
    assert.equal(hex(result.body!), hex(A));
    assert.deepEqual(result.verified.map(hex), [hex(P)]);
    assert.equal(result.author, true);

    limited(() => receiveClaim([fileOf(HALF), fileOf(HALF), fileOf(UNIT_X), fileOf(P, A)], h(A_REF), ARITH_CAP));
  });

  test("an independent call still recovers A after a prior stop", () => {
    limited(() => receiveClaim([fileOf(EXACT), fileOf(UNIT_X)], h(A_REF), ARITH_CAP));
    const fresh = receiveClaim([fileOf(UNIT_X), fileOf(P, A)], h(A_REF));
    assert.ok(fresh.ok);
    assert.equal(hex(fresh.body!), hex(A));
    assert.equal(fresh.author, true);
  });
});

describe("every operation propagates the stop with no result", () => {
  const operations: [string, () => unknown][] = [
    ["decode", () => decodeAssertion(FIB_HUGE)],
    ["sign as author", () => signAssertion(FIB_HUGE, "author", SEED_K)],
    ["co-sign", () => signAssertion(FIB_HUGE, "co-sign", SEED_K)],
    ["verify", () => verifyProof(FIB_HUGE, P)],
    ["export", () => exportClaim(FIB_HUGE, [P])],
    ["inspect a member", () => inspectMember(FIB_HUGE)],
    ["inspect a file", () => inspectFile(fileOf(P, FIB_HUGE))],
    ["receive", () => receiveClaim([fileOf(P, A), fileOf(FIB_HUGE)], h(A_REF))],
  ];
  for (const [name, run] of operations) {
    test(name, () => {
      limited(run);
    });
  }

  const hexOf = hex(FIB_HUGE);
  const fibRows: Row[] = [
    ["fib-body", "body", [hexOf, null], "invalid-body"],
    ["fib-sign", "sign", [hexOf, "author", "K"], "author-mismatch"],
    ["fib-verify", "verify", [hexOf, hex(P)], "invalid-proof"],
    ["fib-file", "file", [hex(fileOf(FIB_HUGE)), null], ["ok", ["invalid-body"]]],
    ["fib-export", "export", [hexOf, [hex(P)]], "unavailable"],
    ["fib-receive", "receive", [[hex(fileOf(FIB_HUGE))], A_REF], ["ok", [], [], null]],
  ];
  for (const row of fibRows) {
    test(`the runner exits 2 with no rows after a valid first row: ${row[1]}`, () => {
      const run = runner(write(`${row[0]}.json`, suite([corpusRows[0]!, row])));
      assert.equal(run.status, 2);
      assert.equal(run.stdout, "");
      assert.match(run.stderr, new RegExp(`^host error in ${row[0]}: run exceeds ${DEFAULT_LIMITS.arithmetic} arithmetic units`, "m"));
    });
  }
});
