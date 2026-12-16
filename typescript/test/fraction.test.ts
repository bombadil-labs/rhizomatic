// Slice 2.1 (docs/alg2/2-1-fractions.md): the local budget for fraction checks.
//
// Every input is assertion A of vectors/alg2/assertion-bytes.md with its Bool target replaced by
// [1, n, d] in the chapter 02 encoding, assembled here by hand. A large positive integer is
// spelled c2 59, two big-endian length octets and the unsigned magnitude. Charges, lengths and
// the Ref are transcribed from the brief, never computed by the witness.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  decodeAssertion,
  encodeAssertion,
  ExecutionLimit,
  FRACTION_BUDGET,
  type AssertionBody,
  type Pointer,
} from "../src/assertion.ts";
import { exportClaim, inspectFile, inspectMember, readFile, receiveClaim, Work } from "../src/file.ts";
import { signAssertion, verifyProof } from "../src/proof.ts";
import { corpusRows, runner, suite, write, type Row } from "./claim-corpus.ts";

const h = (text: string): Uint8Array => new Uint8Array(Buffer.from(text.replace(/\s+/g, ""), "hex"));
const hx = (bytes: Uint8Array): string => Buffer.from(bytes).toString("hex");
const cat = (...parts: (Uint8Array | string)[]): Uint8Array =>
  new Uint8Array(Buffer.concat(parts.map((part) => (typeof part === "string" ? h(part) : part))));

const K = "d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a";
/** RFC 8032 §7.1 test 1: the seed of K. A test identity only. */
const SEED_K = h("9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60");
const DOMAIN = "74 7268697a6f6d617469632e617373657274696f6e";
const PROFILE = "69 707265766965772e31";
const headFor = (generation: string, pointers: number): string =>
  `88 ${DOMAIN} ${generation} ${PROFILE} 5820 ${K} f6 f6 f6 ${(0x80 + pointers).toString(16)}`;
const A = h(`${headFor("02", 1)} 83 6178 82 00 f5 f6`);
const A_REF = "e37208280cc02adb1b4aa5bb87ed817ea8e0b5ca18a2f5e8f42c897c36502655";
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
/** FIB with generation 3 in place of 2. */
const FIB_GEN3 = h(`${headFor("03", 1)} ${pointer(X, big(F12000), big(F12001))}`);
const HALF = one(big(power(511)), big(power(1023, 1))); // (2^4088, x+1)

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
const bstrHead = (n: number): string =>
  n < 24 ? (0x40 + n).toString(16) : n < 0x100 ? `58 ${n.toString(16).padStart(2, "0")}` : `59 ${n.toString(16).padStart(4, "0")}`;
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

  test("the budget is 1,048,576 units", () => {
    assert.equal(FRACTION_BUDGET, 1_048_576);
    assert.equal(new Work().fractions, 0);
  });

  for (const c of cases) {
    test(`${c.name} decodes to ${c.expected} with a charge of ${c.charge}`, () => {
      const work = new Work();
      const result = decodeAssertion(c.bytes, undefined, work);
      assert.equal(result.ok ? "ok" : result.reason, c.expected);
      assert.equal(work.fractions, c.charge);
    });

    test(`${c.name} encodes to ${c.expected} with a charge of ${c.charge}`, () => {
      const work = new Work();
      const result = encodeAssertion(c.typed, work);
      assert.equal(result.ok ? "ok" : result.reason, c.expected);
      if (result.ok) assert.equal(hx(result.bytes), hx(c.bytes));
      assert.equal(work.fractions, c.charge);
    });
  }

  test("(x, x+1) is 2,133 octets with the Ref of the brief, in both directions", () => {
    assert.equal(EXACT.length, 2133);
    const decoded = decodeAssertion(EXACT, h(EXACT_REF));
    assert.ok(decoded.ok);
    assert.equal(hx(decoded.ref), EXACT_REF);
    const encoded = encodeAssertion(typed(["x", TWO_POW(8184n), TWO_POW(8184n) + 1n]));
    assert.ok(encoded.ok);
    assert.equal(hx(encoded.ref), EXACT_REF);
  });

  test("an over-budget unreduced pair stops with nothing spent and no invalid-body result", () => {
    assert.equal(OVER_GCD2.length, 78 - 3 + 2 + 2 * (4 + 1025));
    for (const encode of [false, true]) {
      const work = new Work();
      const run = encode
        ? () => encodeAssertion(typed(["x", TWO_POW(8192n), TWO_POW(8192n) + 2n]), work)
        : () => decodeAssertion(OVER_GCD2, undefined, work);
      limited(run);
      assert.equal(work.fractions, 0);
    }
  });

  test("(F(12000), F(12001)) stops with nothing spent, in both directions", () => {
    assert.equal(F12000.length / 2, 1042);
    assert.equal(F12001.length / 2, 1042);
    assert.equal(FIB.length, 2169);
    for (const encode of [false, true]) {
      const work = new Work();
      const run = encode
        ? () => encodeAssertion(typed(["x", BigInt(`0x${F12000}`), BigInt(`0x${F12001}`)]), work)
        : () => decodeAssertion(FIB, undefined, work);
      limited(run);
      assert.equal(work.fractions, 0);
    }
  });

  test("the same large target under generation 3 is unsupported and spends nothing", () => {
    const work = new Work();
    const result = decodeAssertion(FIB_GEN3, undefined, work);
    assert.deepEqual(result, { ok: false, reason: "unsupported" });
    assert.equal(work.fractions, 0);
    const member = new Work();
    assert.deepEqual(inspectMember(FIB_GEN3, member), { kind: "refused", reason: "unsupported" });
    assert.equal(member.fractions, 0);
  });

  test("framing refuses before any fraction check, and an envelope read keeps members opaque", () => {
    const work = new Work();
    assert.deepEqual(decodeAssertion(FIB.subarray(0, FIB.length - 1), undefined, work), {
      ok: false,
      reason: "invalid-encoding",
    });
    assert.equal(work.fractions, 0);
    const envelope = new Work();
    const file = readFile(fileOf(FIB), undefined, envelope);
    assert.ok(file.ok);
    assert.equal(hx(file.members[0]!), hx(FIB));
    assert.equal(envelope.fractions, 0);
  });
});

describe("one meter across pointers, members, files and calls", () => {
  test("a (1,1) pointer after the exact-budget pair stops with 1,048,576 spent", () => {
    const bytes = bodyOf(pointer(X, big(x), big(power(1023, 1))), pointer(X, "01", "01"));
    const decoding = new Work();
    limited(() => decodeAssertion(bytes, undefined, decoding));
    assert.equal(decoding.fractions, 1_048_576);
    const encoding = new Work();
    limited(() => encodeAssertion(typed(["x", TWO_POW(8184n), TWO_POW(8184n) + 1n], ["x", 1n, 1n]), encoding));
    assert.equal(encoding.fractions, 1_048_576);
  });

  // The (1,1) body with role "y" sorts after the exact-budget body; with role "x" it sorts first.
  const UNIT_Y = bodyOf(pointer(Y, "01", "01"));
  const UNIT_X = one("01", "01");

  test('two members of one file, the (1,1) body with role "y" second: 1,048,576 spent', () => {
    assert.ok(Buffer.compare(EXACT, UNIT_Y) < 0);
    const file = fileOf(EXACT, UNIT_Y);
    const inspected = new Work();
    limited(() => inspectFile(file, undefined, inspected));
    assert.equal(inspected.fractions, 1_048_576);
    const received = new Work();
    limited(() => receiveClaim([file], h(A_REF), received));
    assert.equal(received.fractions, 1_048_576);
  });

  test('two members of one file, the (1,1) body with role "x" first: 1 spent', () => {
    assert.ok(Buffer.compare(UNIT_X, EXACT) < 0);
    const file = fileOf(UNIT_X, EXACT);
    const inspected = new Work();
    limited(() => inspectFile(file, undefined, inspected));
    assert.equal(inspected.fractions, 1);
    const received = new Work();
    limited(() => receiveClaim([file], h(A_REF), received));
    assert.equal(received.fractions, 1);
  });

  test("separate files, the exact-budget body first: the receive of an unrelated A stops", () => {
    const work = new Work();
    limited(() => receiveClaim([fileOf(EXACT), fileOf(UNIT_X), fileOf(P, A)], h(A_REF), work));
    assert.equal(work.fractions, 1_048_576);
  });

  test("two deliveries of the same body cost exactly the budget; one more unit stops the batch", () => {
    assert.equal(HALF.length, 78 - 3 + 2 + (4 + 512) + (4 + 1024));
    const exact = new Work();
    const result = receiveClaim([fileOf(HALF), fileOf(HALF), fileOf(P, A)], h(A_REF), exact);
    assert.equal(exact.fractions, 1_048_576);
    assert.ok(result.ok);
    assert.equal(hx(result.body!), hx(A));
    assert.deepEqual(result.verified.map(hx), [hx(P)]);
    assert.equal(result.author, true);

    const over = new Work();
    limited(() => receiveClaim([fileOf(HALF), fileOf(HALF), fileOf(UNIT_X), fileOf(P, A)], h(A_REF), over));
    assert.equal(over.fractions, 1_048_576);
  });

  test("a spent meter stops a later call; a new independent call still recovers A", () => {
    const shared = new Work();
    receiveClaim([fileOf(HALF)], h(A_REF), shared);
    assert.ok(decodeAssertion(HALF, undefined, shared).ok);
    assert.equal(shared.fractions, 1_048_576);
    assert.ok(decodeAssertion(A, undefined, shared).ok, "a Bool target costs nothing");
    limited(() => decodeAssertion(UNIT_X, undefined, shared));
    limited(() => receiveClaim([fileOf(P, A, UNIT_X)], h(A_REF), shared));
    assert.equal(shared.fractions, 1_048_576);

    const fresh = receiveClaim([fileOf(UNIT_X), fileOf(P, A)], h(A_REF));
    assert.ok(fresh.ok);
    assert.equal(hx(fresh.body!), hx(A));
    assert.equal(fresh.author, true);
  });
});

describe("every operation propagates the stop with no result", () => {
  const operations: [string, (work: Work) => unknown][] = [
    ["decode", (work) => decodeAssertion(FIB, undefined, work)],
    ["sign as author", (work) => signAssertion(FIB, "author", SEED_K, work)],
    ["co-sign", (work) => signAssertion(FIB, "co-sign", SEED_K, work)],
    ["verify", (work) => verifyProof(FIB, P, work)],
    ["export", (work) => exportClaim(FIB, [P], work)],
    ["inspect a member", (work) => inspectMember(FIB, work)],
    ["inspect a file", (work) => inspectFile(fileOf(P, FIB), undefined, work)],
    ["receive", (work) => receiveClaim([fileOf(P, A), fileOf(FIB)], h(A_REF), work)],
  ];
  for (const [name, run] of operations) {
    test(name, () => {
      const work = new Work();
      limited(() => run(work));
      assert.equal(work.fractions, 0);
      limited(() => run(new Work()));
    });
  }

  test("the default meters stop too", () => {
    limited(() => decodeAssertion(FIB));
    limited(() => signAssertion(FIB, "author", SEED_K));
    limited(() => verifyProof(FIB, P));
    limited(() => exportClaim(FIB, [P]));
    limited(() => inspectMember(FIB));
    limited(() => inspectFile(fileOf(FIB)));
    limited(() => receiveClaim([fileOf(FIB)], h(A_REF)));
  });

  const hexOf = hx(FIB);
  const fibRows: Row[] = [
    ["fib-body", "body", [hexOf, null], "invalid-body"],
    ["fib-sign", "sign", [hexOf, "author", "K"], "author-mismatch"],
    ["fib-verify", "verify", [hexOf, hx(P)], "invalid-proof"],
    ["fib-file", "file", [hx(fileOf(FIB)), null], ["ok", ["invalid-body"]]],
    ["fib-export", "export", [hexOf, [hx(P)]], "unavailable"],
    ["fib-receive", "receive", [[hx(fileOf(FIB))], A_REF], ["ok", [], [], null]],
  ];
  for (const row of fibRows) {
    test(`the runner exits 2 with no rows after a valid first row: ${row[1]}`, () => {
      const run = runner(write(`${row[0]}.json`, suite([corpusRows[0]!, row])));
      assert.equal(run.status, 2);
      assert.equal(run.stdout, "");
      assert.match(run.stderr, new RegExp(`^host error in ${row[0]}: a fraction check exceeds the budget`, "m"));
    });
  }
});

describe("observing work cannot change the checked bytes or the remaining budget", () => {
  test("JSON diagnostics preserve all ten counters from the private meter", () => {
    const work = new Work();
    const result = receiveClaim([fileOf(P, A), fileOf(HALF)], h(A_REF), work);
    assert.ok(result.ok);
    assert.deepEqual(JSON.parse(JSON.stringify(work)), {
      fractions: 524_288,
      framed: work.framed,
      items: work.items,
      comparisons: work.comparisons,
      compared: work.compared,
      copied: work.copied,
      hashed: work.hashed,
      bodies: 2,
      verifications: 1,
      retained: work.retained,
    });
  });

  test("hashing cannot invoke a counter setter between decode and address calculation", () => {
    const bytes = new Uint8Array(A);
    const work = new Work();
    Object.defineProperty(work, "hashed", { get: () => 0, set: () => bytes.fill(0) });
    const result = decodeAssertion(bytes, h(A_REF), work);
    assert.ok(result.ok);
    assert.deepEqual(bytes, A);
  });

  test("verification returns the exact proof it checked even with a counter setter", () => {
    const proof = new Uint8Array(P);
    const work = new Work();
    Object.defineProperty(work, "verifications", { get: () => 0, set: () => proof.fill(0) });
    const result = verifyProof(A, proof, work);
    assert.ok(result.ok);
    assert.deepEqual(result.proof, P);
    assert.ok(verifyProof(A, result.proof).ok);
  });

  test("invalid widths cannot reduce the charge or disable the limit", () => {
    const work = new Work();
    assert.ok(decodeAssertion(EXACT, undefined, work).ok);
    for (const width of [-1, 0, NaN, 0.5]) {
      assert.throws(() => Work.chargeFraction(work, width, 1), TypeError);
      assert.throws(() => Work.chargeFraction(work, 1, width), TypeError);
    }
    assert.equal(work.fractions, 1_048_576);
    limited(() => decodeAssertion(one("01", "01"), undefined, work));
  });

  test("signing and verifying share the supplied budget and charge each body once", () => {
    const work = new Work();
    const signed = signAssertion(HALF, "author", SEED_K, work);
    assert.ok(signed.ok);
    assert.equal(work.fractions, 524_288);
    assert.ok(verifyProof(HALF, signed.proof, work).ok);
    assert.equal(work.fractions, 1_048_576);
    limited(() => verifyProof(HALF, signed.proof, work));
    limited(() => signAssertion(HALF, "author", SEED_K, work));
  });

  test("shadowing the reported charge cannot refill a spent meter", () => {
    const work = new Work();
    assert.ok(decodeAssertion(EXACT, undefined, work).ok);
    Object.defineProperty(work, "fractions", { value: 0, writable: true });
    limited(() => decodeAssertion(one("01", "01"), undefined, work));
  });
});
