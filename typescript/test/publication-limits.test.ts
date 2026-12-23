import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { bodyHex, CBOR, hex, K, sha, tg, unhex } from "./hand.ts";
import { BODY, choice, H, P, PIN, table, ZERO32, type Choice } from "./publication-fixture.ts";
import { ExecutionLimit } from "../src/restricted.ts";
import { admitPublication, selectPublications, type SelectResult } from "../src/publication.ts";
import { K_PUB } from "./invocation-fixture.ts";

const u = unhex;
const outcome = (r: SelectResult) => (r.ok ? "ok" : "site" in r ? `${r.reason} at ${JSON.stringify(r.site)}` : r.reason);
const NEVER = () => {
  throw new Error("no lookup is expected");
};
/** A choice that fails admission with address-mismatch, and one that fails with invalid-publication. */
const mismatch = (path: readonly bigint[]): Choice => choice(path, BODY.KP, PIN.P, ZERO32);
const unpublished = (path: readonly bigint[]): Choice => choice(path, BODY.KP, PIN.Q);
const TWO_53 = 2n ** 53n;
const TWO_64 = 2n ** 64n;
const TWO_256 = 2n ** 256n;
const zeros = (n: number) => Array.from({ length: n }, () => 0n);

describe("numeric order of import paths, proper prefix first", () => {
  // In each pair the first path is the lower. Its fault must decide in either host order.
  const pairs: [string, bigint[], bigint[]][] = [
    ["2 before 10", [2n], [10n]],
    ["2^53 before 2^53 + 1", [TWO_53], [TWO_53 + 1n]],
    ["2^53 - 1 before 2^53", [TWO_53 - 1n], [TWO_53]],
    ["2^64 - 1 before 2^64", [TWO_64 - 1n], [TWO_64]],
    ["2^64 before 2^64 + 1", [TWO_64], [TWO_64 + 1n]],
    ["a late difference", [...zeros(200), 1n, 4n], [...zeros(200), 2n, 3n]],
    ["a proper prefix first", [5n], [5n, 0n]],
    ["a proper prefix of a long path", zeros(300), zeros(301)],
    ["lexicographic, not length first", [0n, 0n], [9n]],
    ["sparse impossible paths", [3n, 1_000_000n], [1_000_000_000_000n]],
    ["the widest ordinals", [TWO_256 - 2n], [TWO_256 - 1n]],
  ];
  for (const [what, lo, hi] of pairs) {
    test(what, () => {
      for (const [want, first, second] of [
        ["address-mismatch", mismatch(lo), unpublished(hi)],
        ["invalid-publication", unpublished(lo), mismatch(hi)],
      ] as const) {
        for (const order of [[first, second], [second, first]]) {
          assert.equal(outcome(selectPublications(u(PIN.H), NEVER, order)), want, what);
        }
      }
    });
  }

  test("2^53 and 2^53 + 1 stay distinct, while an equal path throws TypeError even for identical choices", () => {
    assert.equal(outcome(selectPublications(u(PIN.H), NEVER, [mismatch([TWO_53 + 1n]), mismatch([TWO_53])])), "address-mismatch");
    assert.throws(() => selectPublications(u(PIN.H), NEVER, [mismatch([TWO_53]), mismatch([TWO_53])]), TypeError);
    const same = mismatch([1n, 2n]);
    assert.throws(() => selectPublications(u(PIN.H), NEVER, [same, same]), TypeError);
    assert.throws(() => selectPublications(u(PIN.H), NEVER, [[[], u(K_PUB), u(PIN.P), BODY.KP], [[], u(K_PUB), u(PIN.P), BODY.KP]]), TypeError);
  });
});

describe("publication limits", () => {
  test("lowered steps stop choices and paths", () => {
    assert.equal(outcome(selectPublications(u(PIN.H), NEVER, [mismatch([0n]), mismatch([1n])])), "address-mismatch");
    assert.throws(() => selectPublications(u(PIN.H), NEVER, [mismatch([0n]), mismatch([1n]), mismatch([2n])], { steps: 2 }), ExecutionLimit);
    assert.throws(() => selectPublications(u(PIN.H), NEVER, [mismatch([0n, 0n]), mismatch([0n, 0n, 1n])], { steps: 4 }), ExecutionLimit);
  });

  test("supplied octets and item octets stop when lowered", () => {
    const view = BODY.KP;
    const at = (i: bigint): Choice => [[i], u(ZERO32), u(PIN.P), view];
    assert.equal(outcome(selectPublications(u(PIN.H), NEVER, [at(0n), at(1n)], { suppliedOctets: 2 * 223 })), "address-mismatch");
    assert.throws(() => selectPublications(u(PIN.H), NEVER, [at(0n), at(1n), at(2n)], { suppliedOctets: 2 * 223 }), ExecutionLimit);
    assert.throws(() => admitPublication(view, u(sha(view)), u(PIN.P), { itemOctets: 222 }), ExecutionLimit);
    assert.ok(admitPublication(BODY.KS, u(sha(BODY.KS)), u(PIN.S), { itemOctets: 222 }).ok);
  });

  test("the full octet ceiling fits exactly and the next octet crosses", () => {
    const fit = new Uint8Array(16_777_216);
    assert.equal(admitPublication(fit, u(ZERO32), u(PIN.P)).ok, false);
    const over = new Uint8Array(16_777_217);
    assert.throws(() => admitPublication(over, u(ZERO32), u(PIN.P)), ExecutionLimit);
    assert.throws(() => selectPublications(u(PIN.H), NEVER, [[[], u(ZERO32), u(PIN.P), over]]), ExecutionLimit);
  });

  test("lowered arithmetic stops heavy fractions across assertions", () => {
    const big = 2n ** 8184n;
    const heavy = tg.num(big, big + 1n);
    const body = (count: number) => u(bodyHex({ author: K, pointers: [...Array.from({ length: count }, () => ["x", heavy, null] as const), ["rhizomatic.program", tg.bytes(CBOR, hex(P)), null]] }));
    const one = body(1);
    const two = body(2);
    assert.equal(outcome(selectPublications(u(PIN.H), table([H, P]), [choice([], u(bodyHex({ author: K, pointers: [["x", heavy, null], ["rhizomatic.program", tg.bytes(CBOR, hex(H)), null]] })), PIN.H), choice([0n], one, PIN.P)])), "ok");
    assert.throws(() => selectPublications(u(PIN.H), NEVER, [choice([0n], two, PIN.P)], { arithmetic: 1_048_576 }), ExecutionLimit);
    assert.ok(admitPublication(one, u(sha(one)), u(PIN.P)).ok);
  });
});
