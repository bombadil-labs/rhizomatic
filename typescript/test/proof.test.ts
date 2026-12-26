import assert from "node:assert/strict";
import { join } from "node:path";
import { describe, test } from "node:test";
import { Point } from "@noble/ed25519";
import { clearEd25519Cache, decodePoint, ed25519Signer, primeOrderPoint, scalarBelowOrder } from "../src/internal/ed25519.ts";
import { clearProofCache, signRef } from "../src/internal/proof.ts";
import { encodeAssertion, localSigner, signAssertion, verifyProof, type KeySigner, type SignMode } from "../src/assertion.ts";
import { corpusRows, dir, runner, suite, write, type Row } from "./claim-corpus.ts";
import { hex, J, K } from "./hand.ts";
import { A_REF, B_REF, cat, h } from "./helpers/cbor.ts";

const SEED_K = h("9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60");
const SEED_J = h("4ccd089b28ff96da9db6c346ec114e0f5b8a319f35aba624da8cf6ed4fb8a6fb");
/** A disposable test seed. It is not a fixture and signs nothing outside this file. */
const SEED_X = new Uint8Array(32).fill(0x42);

const A = h(`88 74 7268697a6f6d617469632e617373657274696f6e 02 69 707265766965772e31
  5820 ${K} f6 f6 f6 81 83 6178 82 00 f5 f6`);
const B = h(`88 74 7268697a6f6d617469632e617373657274696f6e 02 69 707265766965772e31
  5820 ${K} 20 00 0a 82 83 6178 83 01 22 05 f6 83 62746f 82 05 4141 6163`);

const DOMAIN = "74 7268697a6f6d617469632e7369676e6174757265";
const BINDING = "02 69 707265766965772e31";
const HEAD = `86 ${DOMAIN} ${BINDING}`;
const message = (key: string, ref: string): Uint8Array =>
  h(`85 70 7268697a6f6d617469632e70726f6f66 ${BINDING} 5820 ${key} 5820 ${ref}`);
const proof = (key: string, ref: string, signature: string): Uint8Array =>
  h(`${HEAD} 5820 ${key} 5820 ${ref} 5840 ${signature}`);

const SIG_P = `7b64af536257beea0c20c1382d49bf6dd4201562d04e8fba8e7968c9ccd9f8a4
  bc8029eb5174c2d417777f82cdfdbaf134e3602e933c2e4e28eb3c68e959c206`;
const SIG_Q = `8e05a96ba2c1ea74353b48af4af690eefbf840e70e708c1877bedbb1199c7de0
  ece15344be83dfba9ce272eafb1d8b791b572622514517be666816c6ca30be04`;
const SIG_C = `aff3b3f9c1570c06e4351f63409ca66f4c0729f17d1a5a588f92a5e0ba5a36f3
  61985db3d4e2e17acc8855c5a7157fb1ea9a7008d82c61216704158ac2538409`;
const SIG_P2 = `ef4f62f8479733ad879cfaced3c89a9c39dd4fc795ef2efa1c3eafe4d729a081
  ac5de3f1fcd441aca0106c4012275d1ccaa6f2187592b146be659b52587d900f`;
const P = proof(K, A_REF, SIG_P);
const Q = proof(K, B_REF, SIG_Q);
const C = proof(J, A_REF, SIG_C);
const P2 = proof(K, A_REF, SIG_P2);

// The equation-valid point failures of vectors/alg2/proofs.md, "Point checks in complete proofs".
const IDENTITY = "0100000000000000000000000000000000000000000000000000000000000000";
const IDENTITY_KEY = proof(
  IDENTITY,
  A_REF,
  `5866666666666666666666666666666666666666666666666666666666666666 ${IDENTITY}`,
);
const IDENTITY_R = proof(K, A_REF, `${IDENTITY} ef9e09d974ac02071c718bc98cec81a950d26bb9ed6902539b0bd369510c2802`);
const MIXED_KEY = proof(
  "5ca7ced5657291c4cb376e2929ebbb0747dee3aee81452ea424f42974f81fdba",
  A_REF,
  `d4b4f5784868c3020403246717ec169ff79e26608ea126a1ab69ee77d1b16712
   93f6fa4dffe0ace2ffa6113087cfa1d7facba43c6f6950e8af49e653cbff950e`,
);

function verified(body: Uint8Array, candidate: Uint8Array): string {
  const result = verifyProof(body, candidate);
  if (!result.ok) return result.reason;
  assert.equal(hex(result.proof), hex(candidate), "a success retains the exact input proof");
  return `ok ${hex(result.ref)} ${hex(result.signer)} ${result.supportsAuthor}`;
}

function signed(body: Uint8Array, mode: SignMode, seed: Uint8Array): string {
  const result = signAssertion(body, mode, seed);
  return result.ok ? `ok ${hex(result.message)} ${hex(result.proof)}` : result.reason;
}

const sliceRows = corpusRows.filter(([, operation]) => ["body", "sign", "verify"].includes(operation));

describe("the distributed corpus, body, sign and verify rows", () => {
  test("70 cases out of 101 agree through the command; this is not full suite success", () => {
    assert.equal(sliceRows.length, 70);
    const run = runner(write("slice.json", suite(sliceRows)));
    assert.equal(run.status, 0, run.stderr);
    const actual = JSON.parse(run.stdout) as [string, unknown][];
    assert.deepEqual(
      actual,
      sliceRows.map(([id, , , expected]) => [id, expected]),
    );
    const tally = (operation: string): Record<string, number> => {
      const counts: Record<string, number> = {};
      actual.forEach(([, result], i) => {
        if (sliceRows[i]![1] !== operation) return;
        const key = typeof result === "string" ? result : "ok";
        counts[key] = (counts[key] ?? 0) + 1;
      });
      return counts;
    };
    assert.deepEqual(tally("sign"), { ok: 3, "author-mismatch": 1 });
    assert.deepEqual(tally("verify"), {
      ok: 4,
      "invalid-proof": 10,
      "invalid-encoding": 3,
      unsupported: 1,
      "address-mismatch": 1,
    });
  });

  test("sign rows alone, verify rows alone and a reversed mix also agree", () => {
    for (const [name, rows] of [
      ["sign", sliceRows.filter(([, operation]) => operation === "sign")],
      ["verify", sliceRows.filter(([, operation]) => operation === "verify")],
      ["reversed", [...sliceRows].reverse()],
    ] as const) {
      const run = runner(write(`${name}.json`, suite(rows)));
      assert.equal(run.status, 0, `${name}: ${run.stderr}`);
      assert.deepEqual(
        JSON.parse(run.stdout),
        rows.map(([id, , , expected]) => [id, expected]),
      );
    }
  });
});

describe("the claim runner command with sign and verify rows", () => {
  const refused = (name: string, rows: readonly Row[], pattern: RegExp) => {
    const run = runner(write(name, suite(rows)));
    assert.equal(run.status, 2, run.stderr);
    assert.equal(run.stdout, "");
    assert.match(run.stderr, pattern);
  };
  const changed = (id: string, change: (row: Row) => void): Row[] => {
    const rows = structuredClone(sliceRows);
    const row = rows.find(([rowId]) => rowId === id);
    assert.ok(row, `row ${id} exists`);
    change(row);
    return rows;
  };

  test("a missing file is refused with no rows", () => {
    const run = runner(join(dir, "absent.json"));
    assert.equal(run.status, 2);
    assert.equal(run.stdout, "");
  });

  test("a changed authorship flag on c reports every actual row and only c as mismatched", () => {
    const run = runner(write("flag.json", suite(changed("c", (row) => ((row[3] as unknown[])[3] = true)))));
    assert.equal(run.status, 1);
    assert.match(run.stderr, /^mismatch: c$/m);
    const actual = JSON.parse(run.stdout) as [string, unknown][];
    assert.deepEqual(
      actual.map(([id]) => id),
      sliceRows.map(([id]) => id),
    );
    assert.deepEqual(actual.find(([id]) => id === "c"), ["c", ["ok", A_REF, J, false]]);
  });

  test("a wrong expected proof is a mismatch, not a refusal", () => {
    const run = runner(write("proof.json", suite(changed("cosign", (row) => ((row[3] as string[])[2] = hex(P))))));
    assert.equal(run.status, 1);
    assert.match(run.stderr, /^mismatch: cosign$/m);
    assert.equal((JSON.parse(run.stdout) as unknown[]).length, 70);
  });

  test("an unknown fixture or mode is refused", () => {
    refused("fixture.json", changed("author-a", (row) => (row[2][2] = "k")), /unknown fixture/);
    refused("fixture-x.json", changed("author-a", (row) => (row[2][2] = "X")), /unknown fixture/);
    refused("proto.json", changed("author-a", (row) => (row[2][2] = "__proto__")), /unknown fixture/);
    refused("mode.json", changed("cosign", (row) => (row[2][1] = "cosign")), /unknown mode/);
    refused("mode-case.json", changed("author-a", (row) => (row[2][1] = "Author")), /unknown mode/);
    refused("mode-null.json", changed("author-a", (row) => (row[2][1] = null)), /unknown mode/);
  });

  test("a malformed authorship flag or expected shape is refused", () => {
    refused("flag-text.json", changed("p", (row) => ((row[3] as unknown[])[3] = "true")), /authorship flag/);
    refused("flag-missing.json", changed("p", (row) => (row[3] as unknown[]).pop()), /expected an array of 4/);
    refused("signer.json", changed("p", (row) => ((row[3] as unknown[])[2] = K.slice(2))), /invalid hex/);
    refused("sign-result.json", changed("wrong-author", (row) => (row[3] = "invalid-proof")), /unknown result/);
    refused("verify-result.json", changed("bit", (row) => (row[3] = "author-mismatch")), /unknown result/);
    refused("sign-ok.json", changed("author-a", (row) => (row[3] as unknown[]).pop()), /expected an array of 3/);
  });

  test("invalid proof hex is refused", () => {
    refused("upper.json", changed("p", (row) => (row[2][1] = (row[2][1] as string).toUpperCase())), /invalid hex/);
    refused("odd.json", changed("p", (row) => (row[2][1] = `${row[2][1] as string}0`)), /invalid hex/);
    refused("arity.json", changed("p", (row) => row[2].push(null)), /expected an array of 2/);
  });

  test("a sign input without an acceptable body fails the run with no rows", () => {
    refused("precondition.json", changed("author-a", (row) => (row[2][0] = hex(A.subarray(0, 77)))), /body is refused/);
    refused(
      "precondition-mismatch.json",
      changed("wrong-author", (row) => (row[2][0] = hex(A.subarray(0, 77)))),
      /body is refused/,
    );
  });

  test("a file, export or receive row runs first or last among sign and verify rows", () => {
    for (const operation of ["file", "export", "receive"]) {
      const row = corpusRows.find(([, op]) => op === operation)!;
      for (const rows of [[...sliceRows, row], [row, ...sliceRows]]) {
        const run = runner(write(`${operation}-mixed.json`, suite(rows)));
        assert.equal(run.status, 0, `${operation}: ${run.stderr}`);
        assert.deepEqual(
          JSON.parse(run.stdout),
          rows.map(([id, , , expected]) => [id, expected]),
        );
      }
    }
  });
});

describe("signing", () => {
  test("author signing of A and B by K gives the published messages and proofs", () => {
    assert.equal(signed(A, "author", SEED_K), `ok ${hex(message(K, A_REF))} ${hex(P)}`);
    assert.equal(signed(B, "author", SEED_K), `ok ${hex(message(K, B_REF))} ${hex(Q)}`);
    assert.equal(message(K, A_REF).length, 97);
    assert.equal(P.length, 167);
  });

  test("explicit co-signing of A by K gives P: the mode does not enter the signed bytes", () => {
    assert.equal(signed(A, "co-sign", SEED_K), `ok ${hex(message(K, A_REF))} ${hex(P)}`);
  });

  test("co-signing A by J gives C; author signing A by J is an author mismatch", () => {
    assert.equal(signed(A, "co-sign", SEED_J), `ok ${hex(message(J, A_REF))} ${hex(C)}`);
    assert.equal(signed(A, "author", SEED_J), "author-mismatch");
  });

  test("a non-fixture key co-signs, and author-signs only a body that claims it", () => {
    const cosigned = signAssertion(A, "co-sign", SEED_X);
    assert.ok(cosigned.ok);
    const key = cosigned.proof.slice(35, 67);
    assert.notEqual(hex(key), K);
    assert.equal(verified(A, cosigned.proof), `ok ${A_REF} ${hex(key)} false`);
    assert.equal(signed(A, "author", SEED_X), "author-mismatch");

    const own = encodeAssertion({
      generation: 2,
      profile: "preview.1",
      author: key,
      authored: null,
      lower: null,
      upper: null,
      pointers: [{ role: "x", target: { kind: "bool", value: true }, context: null }],
    });
    assert.ok(own.ok);
    const authored = signAssertion(own.bytes, "author", SEED_X);
    assert.ok(authored.ok);
    assert.equal(hex(authored.message), hex(message(hex(key), hex(own.ref))));
    assert.equal(verified(own.bytes, authored.proof), `ok ${hex(own.ref)} ${hex(key)} true`);
  });

  test("a body refusal comes before the author check and before signing", () => {
    assert.equal(signed(A.subarray(0, 77), "author", SEED_J), "invalid-encoding");
    assert.equal(signed(cat(A.subarray(0, 22), "03", A.subarray(23)), "author", SEED_J), "unsupported");
    assert.equal(signed(cat(A.subarray(0, 74), "82 00 f4 f6 f6"), "co-sign", SEED_K), "invalid-encoding");
  });

  test("invalid modes and arguments are misuse and never default to co-signing", () => {
    for (const mode of [undefined, null, "", "Author", "co_sign", "cosign", "co-sign ", 0, true]) {
      assert.throws(() => signAssertion(A, mode as never, SEED_J), TypeError, String(mode));
    }
    assert.throws(() => signAssertion(A, "author", SEED_K.subarray(0, 31)), TypeError);
    assert.throws(() => signAssertion(A, "author", cat(SEED_K, "00")), TypeError);
    assert.throws(() => signAssertion(A, "author", [...SEED_K] as never), TypeError);
    assert.throws(() => signAssertion(hex(A) as never, "author", SEED_K), TypeError);
    assert.throws(() => signAssertion(A.subarray(0, 77), "nope" as never, SEED_K), TypeError);
  });

  test("signRef rejects a throwing signer, wrong signature length, or malformed signature shape", () => {
    const ref = h(A_REF);
    const key = h(K);
    const lScalar = h("edd3f55c1a631258d69cf7a2def9de1400000000000000000000000000000010");
    const validR = h(SIG_P.replace(/\s+/g, "").slice(0, 64));
    const validS = h(SIG_P.replace(/\s+/g, "").slice(64));

    assert.throws(() => signRef(ref, { key, sign: () => { throw new Error("signer failed"); } }), /signer failed/);
    for (const bad of [null, "00".repeat(64), new Uint8Array(0), new Uint8Array(63), new Uint8Array(65)]) {
      assert.throws(() => signRef(ref, { key, sign: () => bad as never }), TypeError);
    }
    // Non-local signer returning malformed 64-byte shapes (all-zero R, identity R, S >= L) fails full check.
    assert.throws(() => signRef(ref, { key, sign: () => new Uint8Array(64) }), /failed its own check/);
    assert.throws(() => signRef(ref, { key, sign: () => cat(h(IDENTITY), validS) }), /failed its own check/);
    assert.throws(() => signRef(ref, { key, sign: () => cat(validR, lScalar) }), /failed its own check/);
  });

  test("localSigner verifies its first signature in full, skips later verifies, and cannot be mutated", (t) => {
    clearProofCache();
    t.after(clearProofCache);

    // Editing the input seed buffer after building localSigner does not alter the signer or its key.
    const seedCopy = new Uint8Array(SEED_K);
    const loc = localSigner(seedCopy);
    seedCopy.fill(0xff);
    assert.equal(hex(loc.key), K);

    // Mutating the returned key copy or attempting to replace key/sign on the frozen object fails or has no effect.
    const keyCopy = loc.key;
    keyCopy[0] = keyCopy[0]! ^ 0xff;
    assert.equal(hex(loc.key), K);
    assert.throws(() => { (loc as { sign: unknown }).sign = () => new Uint8Array(64); }, TypeError);
    assert.throws(() => { (loc as { key: unknown }).key = new Uint8Array(32); }, TypeError);

    // First signature by a localSigner is verified in full: a failing check throws and MUST NOT mark the signer verified.
    clearEd25519Cache();
    {
      const mock = t.mock.method(Point, "fromBytes", () => { throw new Error("bad point: y not sqrt"); });
      assert.throws(() => signAssertion(A, "author", loc), /failed its own check/);
      // Still mocked after a failed first check: a second attempt must still run the full check and throw.
      clearEd25519Cache();
      assert.throws(() => signAssertion(B, "author", loc), /failed its own check/);
      mock.mock.restore();
      clearEd25519Cache();
    }

    // After restoring Point.fromBytes, the next sign still runs a FULL check and only then marks the signer verified.
    {
      const origFromBytes = Point.fromBytes.bind(Point);
      let decodeCalls = 0;
      const spy = t.mock.method(Point, "fromBytes", (bytes: Uint8Array, zip215?: boolean) => {
        decodeCalls += 1;
        return origFromBytes(bytes, zip215);
      });
      const first = signAssertion(A, "author", loc);
      spy.mock.restore();
      assert.ok(first.ok);
      assert.ok(decodeCalls > 0, "signer must run a full check after an earlier failed check");
      assert.equal(verified(A, first.proof), `ok ${A_REF} ${K} true`);
    }

    // Only after that passing full check do subsequent signatures by the same localSigner skip verification.
    clearProofCache();
    {
      const mock = t.mock.method(Point, "fromBytes", () => { throw new Error("bad point: y not sqrt"); });
      const second = signAssertion(B, "author", loc);
      assert.ok(second.ok);
      assert.equal(hex(second.proof), hex(Q));
      mock.mock.restore();
    }
    assert.equal(verified(B, Q), `ok ${B_REF} ${K} true`);
  });

  test("non-local signers (including same-shape clones) are verified on every call, catching right-once-wrong-after", () => {
    const rawK = ed25519Signer(SEED_K);
    const rawJ = ed25519Signer(SEED_J);
    const loc = localSigner(SEED_K);

    // A plain object with the exact same shape as localSigner is NOT treated as local and verifies every signature.
    const variants: readonly [string, (m: Uint8Array) => Uint8Array][] = [
      ["wrong-key-J", (m) => rawJ.sign(m)],
      ["flipped-bit-in-S", (m) => { const s = rawK.sign(m); s[63] = s[63]! ^ 0x01; return s; }],
      ["small-order-R", () => new Uint8Array(64)],
    ];
    for (const [name, badSign] of variants) {
      let calls = 0;
      const flaky: KeySigner = {
        key: loc.key,
        sign: (m) => (++calls === 1 ? loc.sign(m) : badSign(m)),
      };
      const first = signAssertion(A, "author", flaky);
      assert.ok(first.ok, `${name}: call 1 valid`);
      assert.throws(() => signAssertion(B, "author", flaky), /failed its own check/, `${name}: call 2 must throw`);
    }
  });

  test("results share no memory with the inputs, and the seed is left unchanged", () => {
    const body = Buffer.from(A);
    const seed = Buffer.from(SEED_K);
    const result = signAssertion(body, "author", seed);
    assert.ok(result.ok);
    assert.equal(hex(seed), hex(SEED_K));
    for (const out of [result.message, result.proof]) {
      assert.ok(!Buffer.isBuffer(out));
      assert.notEqual(out.buffer, body.buffer);
      assert.notEqual(out.buffer, seed.buffer);
    }
    body.fill(0);
    seed.fill(0);
    assert.equal(hex(result.proof), hex(P));
    assert.equal(hex(result.message), hex(message(K, A_REF)));
  });
});

describe("verification", () => {
  test("P, P2, Q and C verify with their exact proof identities", () => {
    assert.equal(verified(A, P), `ok ${A_REF} ${K} true`);
    assert.equal(verified(A, P2), `ok ${A_REF} ${K} true`);
    assert.equal(verified(B, Q), `ok ${B_REF} ${K} true`);
    assert.equal(verified(A, C), `ok ${A_REF} ${J} false`);
    assert.notEqual(hex(P), hex(P2), "P and P2 are distinct proofs by the same key");
  });

  test("results share no memory with the inputs", () => {
    const body = Buffer.from(A);
    const candidate = Buffer.from(P);
    const result = verifyProof(body, candidate);
    assert.ok(result.ok);
    for (const out of [result.ref, result.signer, result.proof]) {
      assert.ok(!Buffer.isBuffer(out));
      assert.notEqual(out.buffer, body.buffer);
      assert.notEqual(out.buffer, candidate.buffer);
    }
    body.fill(0);
    candidate.fill(0);
    assert.equal(hex(result.proof), hex(P));
    assert.equal(hex(result.ref), A_REF);
    assert.equal(hex(result.signer), K);
  });

  test("a bad body decides before an independently malformed proof", () => {
    assert.equal(verified(A.subarray(0, 77), h("ff")), "invalid-encoding");
    assert.equal(verified(cat(A.subarray(0, 22), "03", A.subarray(23)), cat(P, "00")), "unsupported");
    assert.equal(verified(cat(A.subarray(0, 74), "82 00 f4 f6 f6"), h("")), "invalid-encoding");
    const invalidBody = cat(A.subarray(0, 74), "82 00 01 f6"); // a Bool target holding an integer
    assert.equal(verified(invalidBody, h("")), "invalid-body");
    assert.equal(verified(invalidBody, P), "invalid-body");
  });

  test("arbitrary octet strings are refusals; other argument kinds are misuse", () => {
    assert.equal(verified(A, h("")), "invalid-encoding");
    assert.equal(verified(A, h("f6")), "invalid-encoding");
    assert.equal(verified(A, A), "invalid-encoding");
    assert.throws(() => verifyProof(A, hex(P) as never), TypeError);
    assert.throws(() => verifyProof([...A] as never, P), TypeError);
  });

  test("an unrelated error from point decoding escapes unchanged", (t) => {
    clearProofCache();
    t.after(clearProofCache);
    const failure = new RangeError("simulated host failure");
    t.mock.method(Point, "fromBytes", () => {
      throw failure;
    });
    assert.throws(() => verifyProof(A, P), (error) => error === failure);
  });

  test("an error that only resembles a known decoding failure escapes too", (t) => {
    clearProofCache();
    t.after(clearProofCache);
    class Lookalike extends Error {}
    class RangeLookalike extends RangeError {}
    let failure: Error = new Lookalike("bad point: y not sqrt");
    t.mock.method(Point, "fromBytes", () => {
      throw failure;
    });
    assert.throws(() => verifyProof(A, P), (error) => error === failure);
    failure = new RangeLookalike("bad number: out of range");
    assert.throws(() => verifyProof(A, P), (error) => error === failure);
  });
});

describe("refusal order on variations of P against A", () => {
  // P's layout: a 33-octet head, then K at 33–67, r at 67–101 and the signature at 101–167.
  const key = P.subarray(33, 67);
  const ref = P.subarray(67, 101);
  const signature = P.subarray(101);

  test("a wrong Ref with a bad signature is an address mismatch", () => {
    const bad = cat(signature.subarray(0, 65), "07");
    assert.equal(verified(A, cat(P.subarray(0, 67), "5820", B_REF, bad)), "address-mismatch");
  });

  test("a wrong Ref with a broken signature length is an invalid proof", () => {
    assert.equal(verified(A, cat(P.subarray(0, 67), "5820", B_REF, "583f", signature.subarray(2, 65))), "invalid-proof");
  });

  test("the last octet of the domain changed from 65 to 66 is an invalid encoding", () => {
    const changed = new Uint8Array(P);
    assert.equal(changed[21], 0x65);
    changed[21] = 0x66;
    assert.equal(verified(A, changed), "invalid-encoding");
  });

  test("profile preview.2 is unsupported", () => {
    const changed = new Uint8Array(P);
    assert.equal(changed[32], 0x31);
    changed[32] = 0x32;
    assert.equal(verified(A, changed), "unsupported");
  });

  test("an array holding only the signature domain is unsupported; a missing profile too", () => {
    assert.equal(verified(A, h(`81 ${DOMAIN}`)), "unsupported");
    assert.equal(verified(A, h(`82 ${DOMAIN} 02`)), "unsupported");
    assert.equal(verified(A, h(`83 ${DOMAIN} 61 32 69 707265766965772e31`)), "unsupported");
  });

  test("P's Ref shortened to 31 octets is an invalid proof", () => {
    assert.equal(verified(A, cat(P.subarray(0, 67), "581f", ref.subarray(2, 33), signature)), "invalid-proof");
  });

  test("seven fields, and three fields with the right binding, are invalid proofs", () => {
    assert.equal(verified(A, cat("87", P.subarray(1), "f6")), "invalid-proof");
    assert.equal(verified(A, h(HEAD.replace(/^86/, "83"))), "invalid-proof");
  });

  test("K and the Ref swapped fail at the Ref, before any signature check", () => {
    assert.equal(hex(cat(P.subarray(0, 33), key, ref, signature)), hex(P));
    assert.equal(verified(A, cat(P.subarray(0, 33), ref, key, signature)), "address-mismatch");
  });
});

describe("point and scalar checks at their predicates", () => {
  const point = (text: string) => primeOrderPoint(h(text));
  const L = "edd3f55c1a631258d69cf7a2def9de1400000000000000000000000000000010";

  test("the table of vectors/alg2/proofs.md, row by row", () => {
    assert.equal(point(`01 ${"00".repeat(31)}`), false, "identity");
    assert.equal(point("00".repeat(32)), false, "outside the prime-order subgroup");
    assert.equal(point(`01 ${"00".repeat(30)} 80`), false, "set sign bit at x = 0");
    assert.equal(point(`ed ${"ff".repeat(30)} 7f`), false, "y = 2^255 - 19");
    assert.equal(point("9ea3f11f5bd34f0cd7147fd0a436c088f624c6100c1df6a53c0a29e05d60cea0"), false, "mixed order");
    assert.equal(scalarBelowOrder(h(L)), false, "L");
    assert.equal(scalarBelowOrder(h("ecd3f55c1a631258d69cf7a2def9de1400000000000000000000000000000010")), true, "L - 1");
  });

  test("the two noncanonical encodings fail at decoding itself, not at a later check", () => {
    for (const text of [`ed ${"ff".repeat(30)} 7f`, `01 ${"00".repeat(30)} 80`]) {
      assert.equal(decodePoint(h(text)), null, text);
    }
    // The other rows decode; only the later checks refuse them.
    const mixed = "9ea3f11f5bd34f0cd7147fd0a436c088f624c6100c1df6a53c0a29e05d60cea0";
    for (const text of [`01 ${"00".repeat(31)}`, "00".repeat(32), mixed]) {
      assert.notEqual(decodePoint(h(text)), null, text);
    }
  });

  test("K, J and both R values of P and C are admissible points", () => {
    for (const text of [K, J, SIG_P.replace(/\s+/g, "").slice(0, 64), SIG_C.replace(/\s+/g, "").slice(0, 64)]) {
      assert.equal(point(text), true, text);
    }
  });

  test("verification rejects the three equation-valid point failures", () => {
    for (const [name, candidate] of [
      ["identity key", IDENTITY_KEY],
      ["identity R", IDENTITY_R],
      ["mixed-order key", MIXED_KEY],
    ] as const) {
      assert.equal(verified(A, candidate), "invalid-proof", name);
    }
  });

  test("S + L passes the equation alone but fails the scalar check", () => {
    const sPlusL = "a9541f486cd7d42cee137725acf7990635e3602e933c2e4e28eb3c68e959c216";
    assert.equal(scalarBelowOrder(h(sPlusL)), false);
    const candidate = cat(P.subarray(0, 135), sPlusL);
    assert.equal(verified(A, candidate), "invalid-proof");
  });
});
