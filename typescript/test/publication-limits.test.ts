import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { bodyHex, CBOR, hex, K, sha, tg, unhex } from "./hand.ts";
import { C_SPEC, K_PUB, rootHex } from "./invocation-fixture.ts";
import { BODY, choice, H, P, PIN, table, ZERO32, type Choice } from "./publication-fixture.ts";
import { ExecutionLimit } from "../src/restricted.ts";
import { admitPublication, selectPublications, type SelectResult } from "../src/publication.ts";
import { admitPublicationWith, loweredPublication, PUBLICATION_LIMITS, selectPublicationsWith } from "../src/internal/publication.ts";
import { decodeInvocation, invocationPublication } from "../src/invocation.ts";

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

describe("the private ceilings", () => {
  test("1,024 choices fit; 1,025 stop before any entry is read", () => {
    const fit: Choice[] = Array.from({ length: 1_024 }, (_, i) => mismatch([BigInt(i)]));
    assert.equal(outcome(selectPublications(u(PIN.H), NEVER, fit)), "address-mismatch");
    const holes = new Array<Choice>(1_025);
    assert.throws(() => selectPublications(u(PIN.H), NEVER, holes), ExecutionLimit);
    const lowered = loweredPublication({ ...PUBLICATION_LIMITS, choices: 2 });
    assert.equal(outcome(selectPublicationsWith(u(PIN.H), NEVER, [mismatch([0n]), mismatch([1n])], lowered)), "address-mismatch");
    assert.throws(() => selectPublicationsWith(u(PIN.H), NEVER, new Array(3), lowered), ExecutionLimit);
  });

  test("16,384 ordinals fit; a later path crossing stops before its entries are read", () => {
    const fit: Choice[] = Array.from({ length: 16 }, (_, i) => mismatch([...zeros(1_023), BigInt(i)]));
    assert.equal(outcome(selectPublications(u(PIN.H), NEVER, fit)), "address-mismatch");
    const crossing = [...fit.slice(0, 15), [new Array(1_025), u(ZERO32), u(PIN.P), BODY.KP] as unknown as Choice];
    assert.throws(() => selectPublications(u(PIN.H), NEVER, crossing), ExecutionLimit);
    const lowered = loweredPublication({ ...PUBLICATION_LIMITS, ordinals: 4 });
    const run = (cs: Choice[]) => () => selectPublicationsWith(u(PIN.H), NEVER, cs, lowered);
    assert.equal(outcome(run([mismatch([0n, 0n]), mismatch([0n, 1n])])()), "address-mismatch");
    assert.throws(run([mismatch([0n, 0n]), mismatch([0n, 0n, 1n])]), ExecutionLimit);
  });

  test("256 bits per ordinal: C's import ordinal at 2^256 - 1 binds nothing, at 2^256 stops before admission", () => {
    for (const [ordinal, octets, want] of [[TWO_256 - 1n, 171, "invalid-binding at []"], [TWO_256, 172, "limit"]] as const) {
      const item = u(rootHex({ ...C_SPEC, publications: [[[ordinal], K_PUB]] }));
      assert.equal(item.length, octets);
      const id = decodeInvocation("root", item);
      assert.ok(id.ok);
      assert.deepEqual(invocationPublication(id.identity, 0).importPath, [ordinal]);
      const log: string[] = [];
      const run = () => selectPublications(u(PIN.H), table([H, P], log), [[[ordinal], u(K_PUB), u(PIN.P), BODY.KP]]);
      if (want === "limit") {
        assert.throws(run, ExecutionLimit);
        assert.deepEqual(log, []);
      } else {
        assert.equal(outcome(run()), want);
        assert.deepEqual(log, [PIN.H, PIN.P]);
      }
    }
    const lowered = loweredPublication({ ...PUBLICATION_LIMITS, ordinalBits: 8 });
    assert.equal(outcome(selectPublicationsWith(u(PIN.H), NEVER, [mismatch([255n])], lowered)), "address-mismatch");
    assert.throws(() => selectPublicationsWith(u(PIN.H), NEVER, [mismatch([256n])], lowered), ExecutionLimit);
  });

  test("assertion octets count repeats, a repeated view included; the extent is checked before copying", () => {
    const lowered = loweredPublication({ ...PUBLICATION_LIMITS, octets: 2 * 223 });
    const view = BODY.KP;
    const at = (i: bigint): Choice => [[i], u(ZERO32), u(PIN.P), view];
    assert.equal(outcome(selectPublicationsWith(u(PIN.H), NEVER, [at(0n), at(1n)], lowered)), "address-mismatch");
    assert.throws(() => selectPublicationsWith(u(PIN.H), NEVER, [at(0n), at(1n), at(2n)], lowered), ExecutionLimit);
    // The single entry applies the same ceiling to its one assertion.
    const one = loweredPublication({ ...PUBLICATION_LIMITS, octets: 222 });
    assert.throws(() => admitPublicationWith(view, u(sha(view)), u(PIN.P), one), ExecutionLimit);
    assert.ok(admitPublicationWith(BODY.KS, u(sha(BODY.KS)), u(PIN.S), one).ok);
  });

  test("the full octet ceiling fits exactly and the next octet crosses", () => {
    const fit = new Uint8Array(16_777_216);
    assert.equal(admitPublication(fit, u(ZERO32), u(PIN.P)).ok, false);
    const over = new Uint8Array(16_777_217);
    assert.throws(() => admitPublication(over, u(ZERO32), u(PIN.P)), ExecutionLimit);
    assert.throws(() => selectPublications(u(PIN.H), NEVER, [[[], u(ZERO32), u(PIN.P), over]]), ExecutionLimit);
  });

  test("a full fraction budget fits in each of two assertions and crosses within one", () => {
    const big = 2n ** 8184n;
    const heavy = tg.num(big, big + 1n);
    const body = (count: number) => u(bodyHex({ author: K, pointers: [...Array.from({ length: count }, () => ["x", heavy, null] as const), ["rhizomatic.program", tg.bytes(CBOR, hex(P)), null]] }));
    const one = body(1);
    assert.equal(Math.ceil(big.toString(16).length / 2), 1_024);
    const r = selectPublications(u(PIN.H), table([H, P]), [choice([], u(bodyHex({ author: K, pointers: [["x", heavy, null], ["rhizomatic.program", tg.bytes(CBOR, hex(H)), null]] })), PIN.H), choice([0n], one, PIN.P)]);
    assert.equal(outcome(r), "ok");
    const two = body(2);
    assert.throws(() => selectPublications(u(PIN.H), NEVER, [choice([0n], two, PIN.P)]), ExecutionLimit);
    assert.ok(admitPublication(one, u(sha(one)), u(PIN.P)).ok);
    assert.ok(admitPublication(one, u(sha(one)), u(PIN.P)).ok);
  });
});
