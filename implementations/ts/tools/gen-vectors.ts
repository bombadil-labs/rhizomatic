// Generates vectors/l0-delta/deltas.json from the input claims below, using the (encoder-anchored)
// TS pipeline. Run with `npm run gen-vectors`. The Rust implementation must independently reproduce
// every canonicalCborHex and id in the output — that reproduction is the cross-impl parity check.

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { canonicalHex, computeId } from "../packages/algebra/src/delta/delta.js";
import { bytesToHex } from "../packages/algebra/src/delta/hash.js";
import { packId, packSet, unpackSet } from "../packages/store/src/storage/pack.js";
import { decode } from "../packages/algebra/src/delta/cbor.js";
import type { Delta } from "../packages/algebra/src/delta/types.js";
import { makeManifestClaims } from "../packages/peer/src/reactor/reactor.js";
import {
  aliasClosure,
  evalTerm,
  resultCanonicalHex,
  type AliasedSpec,
} from "../packages/algebra/src/resolve/eval.js";
import {
  relationSignature,
  relationSignatureCanonicalHex,
} from "../packages/algebra/src/delta/alias.js";
import { VOCAB_PREFIX } from "../packages/algebra/src/delta/vocab.js";
import { b64uEncode } from "../packages/algebra/src/delta/b64u.js";
import { claimsToJson, parseClaims } from "../packages/algebra/src/delta/json-profile.js";
import {
  HYPER_SCHEMA_SCHEMA,
  SCHEMA_SCHEMA,
  loadHyperSchema,
  loadSchema,
  publishHyperSchemaClaims,
  publishSchemaClaims,
} from "../packages/algebra/src/schema-load/schema-deltas.js";
import { SchemaRegistry } from "../packages/algebra/src/schema/schema.js";
import {
  viewCanonicalHex,
  viewToJson,
  type View,
} from "../packages/algebra/src/resolve-kernel/resolution.js";
import {
  schemaCanonicalHex,
  termCanonicalHex,
  termHash,
  termToJson,
} from "../packages/algebra/src/syntax/term-io.js";
import { ED25519_TORSION_SUBGROUP, ed25519 } from "@noble/curves/ed25519";
import { sha512 } from "@noble/hashes/sha2";
import { concatBytes, hexToBytes } from "@noble/hashes/utils";
import { DeltaSet, makeDelta } from "../packages/algebra/src/delta/set.js";
import {
  authorForSeed,
  publicKeyFromSeed,
  signClaims,
  verifyCanonicalDelta,
} from "../packages/algebra/src/delta/sign.js";
import { parsePred, parseSchema, parseTerm } from "../packages/algebra/src/syntax/term-json.js";
import { ParseError } from "../packages/algebra/src/delta/parse-error.js";

const here = dirname(fileURLToPath(import.meta.url));
const outDir = resolve(here, "../../../vectors/l0-delta");
const keysDir = resolve(here, "../../../vectors/keys");
const evalDir = resolve(here, "../../../vectors/l1-eval");

interface Input {
  name: string;
  spec: string;
  claims: unknown;
}

// bytes-target fixtures (issue #7, 0.4, ERRATA D12). Raw payloads → the JSON profile carries them
// as canonical base64url; Rust must reproduce every canonicalCborHex and id byte-for-byte.
const PNG4 = new Uint8Array([0x89, 0x50, 0x4e, 0x47]); // 4 bytes: the PNG magic prefix
const BLOB30 = new Uint8Array(Array.from({ length: 30 }, (_, i) => i)); // 0x58 one-byte length head
const bytesTarget = (mime: string, bytes: Uint8Array) => ({ mime, value: b64uEncode(bytes) });

const inputs: Input[] = [
  {
    name: "single-primitive-string",
    spec: "SPEC-1 §2",
    claims: {
      timestamp: 0,
      validFrom: 0,
      author: "did:key:zAuthorA",
      pointers: [{ role: "title", target: "The Matrix" }],
    },
  },
  {
    name: "primitive-number",
    spec: "SPEC-1 §2 / ERRATA D1",
    claims: {
      timestamp: 1717977600000,
      validFrom: 1717977600000,
      author: "did:key:zAuthorA",
      pointers: [{ role: "releaseYear", target: 1999 }],
    },
  },
  {
    name: "primitive-boolean",
    spec: "SPEC-1 §2",
    claims: {
      timestamp: 0,
      validFrom: 0,
      author: "did:key:zAuthorA",
      pointers: [{ role: "isCanonical", target: true }],
    },
  },
  {
    name: "entity-ref-no-context",
    spec: "SPEC-1 §2 / ERRATA D5",
    claims: {
      timestamp: 0,
      validFrom: 0,
      author: "did:key:zAuthorA",
      pointers: [{ role: "subject", target: { id: "entity:the_matrix" } }],
    },
  },
  {
    name: "entity-ref-with-context",
    spec: "SPEC-1 §2 / ERRATA D5",
    claims: {
      timestamp: 0,
      validFrom: 0,
      author: "did:key:zAuthorA",
      pointers: [{ role: "cast", target: { id: "entity:keanu", context: "actor" } }],
    },
  },
  {
    name: "negation-delta-ref",
    spec: "SPEC-1 §7 / ERRATA D5",
    claims: {
      timestamp: 1,
      validFrom: 1,
      author: "did:key:zAuthorB",
      pointers: [
        {
          role: "negates",
          target: {
            delta: "1e2000000000000000000000000000000000000000000000000000000000000000",
          },
        },
        { role: "reason", target: "superseded" },
      ],
    },
  },
  {
    name: "multi-pointer-purchase",
    spec: "SPEC-1 §3",
    claims: {
      timestamp: 1717977600000,
      validFrom: 1717977600000,
      author: "did:key:zAuthorA",
      pointers: [
        { role: "buyer", target: { id: "entity:alice", context: "purchases" } },
        { role: "seller", target: { id: "entity:bob", context: "sales" } },
        { role: "item", target: { id: "entity:widget", context: "soldVia" } },
        { role: "price", target: 19.99 },
      ],
    },
  },
  {
    name: "unicode-nfc-author",
    spec: "SPEC-1 §4.1 / ERRATA D2",
    claims: {
      timestamp: 0,
      validFrom: 0,
      author: "did:key:café",
      pointers: [{ role: "note", target: "ünïcödé" }],
    },
  },
  {
    name: "unicode-non-nfc-spelling",
    spec: "SPEC-1 §4.1 / ERRATA D16 (byte-honest strings: a decomposed spelling is admitted and is a DIFFERENT claim than its composed sibling — same honesty as image/PNG vs image/png, D12)",
    claims: {
      timestamp: 0,
      validFrom: 0,
      // "cafe" + U+0301 / vowels + U+0308..: the decomposed (NFD) spellings of the
      // unicode-nfc-author strings, written as escapes so no editor can silently normalize
      // them (the Elixir witness's fixture lesson).
      author: "did:key:cafe\u0301",
      pointers: [{ role: "note", target: "u\u0308n\u0303i\u0308co\u0308de\u0301" }],
    },
  },
  {
    name: "number-integer-spelling",
    spec: "SPEC-1 §4.1 / ERRATA D14 (a JSON integer token is a float spelling: 42 ≡ 42.0, one canonical encoding)",
    claims: {
      timestamp: 42,
      validFrom: 42,
      author: "did:key:zAuthorA",
      pointers: [{ role: "answer", target: 42 }],
    },
  },
];

const out = inputs.map(({ name, spec, claims }) => {
  const parsed = parseClaims(claims);
  return { name, spec, claims, canonicalCborHex: canonicalHex(parsed), id: computeId(parsed) };
});

mkdirSync(outDir, { recursive: true });
writeFileSync(resolve(outDir, "deltas.json"), `${JSON.stringify(out, null, 2)}\n`);
console.log(`wrote ${out.length} delta vectors to vectors/l0-delta/deltas.json`);

// --- test keys (deterministic seeds; Ed25519 per ERRATA D8) ---

const keySeeds: Array<[string, string]> = [
  ["test-key-1", "01".repeat(32)],
  ["test-key-2", "02".repeat(32)],
  ["test-key-3", "deadbeef".repeat(8)],
  ["test-key-4", "04".repeat(32)],
  ["test-key-5", "05".repeat(32)],
];

const keys = keySeeds.map(([keyId, seedHex]) => ({
  keyId,
  seedHex,
  publicKeyHex: publicKeyFromSeed(seedHex),
  author: authorForSeed(seedHex),
}));

mkdirSync(keysDir, { recursive: true });
writeFileSync(resolve(keysDir, "keys.json"), `${JSON.stringify(keys, null, 2)}\n`);
console.log(`wrote ${keys.length} test keys to vectors/keys/keys.json`);

// --- signed deltas (deterministic RFC 8032 signatures, reproducible cross-impl; ERRATA D9) ---

const signedInputs: Array<{
  name: string;
  spec: string;
  keyId: string;
  mk: (author: string) => unknown;
}> = [
  {
    name: "signed-single-claim",
    spec: "SPEC-1 §5 / ERRATA D8-D9",
    keyId: "test-key-1",
    mk: (author) => ({
      timestamp: 1717977600000,
      validFrom: 1717977600000,
      author,
      pointers: [{ role: "title", target: "The Matrix" }],
    }),
  },
  {
    name: "signed-entity-ref",
    spec: "SPEC-1 §5 / ERRATA D8-D9",
    keyId: "test-key-2",
    mk: (author) => ({
      timestamp: 42,
      validFrom: 42,
      author,
      pointers: [{ role: "cast", target: { id: "entity:keanu", context: "actor" } }],
    }),
  },
  {
    name: "signed-negation",
    spec: "SPEC-1 §5 §7 / ERRATA D8-D9",
    keyId: "test-key-3",
    mk: (author) => ({
      timestamp: 43,
      validFrom: 43,
      author,
      pointers: [
        {
          role: "negates",
          target: {
            delta: "1e2000000000000000000000000000000000000000000000000000000000000000",
          },
        },
      ],
    }),
  },
  {
    name: "signed-bytes-icon",
    spec: "SPEC-1 §5 / ERRATA D12 (signing is indifferent to the bytes kind)",
    keyId: "test-key-1",
    mk: (author) => ({
      timestamp: 4242,
      validFrom: 4242,
      author,
      pointers: [{ role: "icon", target: bytesTarget("image/png", PNG4) }],
    }),
  },
];

const signed = signedInputs.map(({ name, spec, keyId, mk }) => {
  const key = keys.find((k) => k.keyId === keyId)!;
  const claims = mk(key.author);
  const parsed = parseClaims(claims);
  const delta = signClaims(parsed, key.seedHex);
  return {
    name,
    spec,
    keyId,
    claims,
    canonicalCborHex: canonicalHex(parsed),
    id: delta.id,
    sig: delta.sig,
  };
});

writeFileSync(resolve(outDir, "deltas-signed.json"), `${JSON.stringify(signed, null, 2)}\n`);
console.log(`wrote ${signed.length} signed delta vectors to vectors/l0-delta/deltas-signed.json`);

// --- signature acceptance edge cases (SPEC-1 §5.1 strict criterion, ERRATA D13, issue #20) ---
// Each case targets one clause of the five-check criterion. Constructions are fully
// deterministic (fixed scalars, exhaustive torsion search), and every expected verdict is
// re-checked against verifyCanonicalDelta at generation time — a regenerated vector can never
// silently ship a wrong verdict. That verifier is the whole SPEC-1 §5 rule: the legacy verifyDelta
// also decodes upper-case hex (issue #250, ERRATA D19). `zip215Accepts` is informative: it documents which cases split the
// strict pin from the permissive ZIP215 criterion the TS witness used before D13.

const EdPoint = ed25519.ExtendedPoint;
const L_ORDER = ed25519.CURVE.n;
const leNum = (b: Uint8Array): bigint => {
  let n = 0n;
  for (let i = b.length - 1; i >= 0; i--) n = (n << 8n) | BigInt(b[i]!);
  return n;
};
const numLe32 = (n: bigint): Uint8Array => {
  const out = new Uint8Array(32);
  for (let i = 0; i < 32; i++) {
    out[i] = Number(n & 0xffn);
    n >>= 8n;
  }
  return out;
};
const kScalar = (r: Uint8Array, a: Uint8Array, m: Uint8Array): bigint =>
  leNum(sha512(concatBytes(r, a, m))) % L_ORDER;

const key1 = keys[0]!;
const key1Pub = hexToBytes(key1.publicKeyHex);
const key1Scalar = ed25519.utils.getExtendedPublicKey(hexToBytes(key1.seedHex)).scalar;
const key1Point = EdPoint.fromHex(key1.publicKeyHex, false);

// Fixed nonce scalar — nothing about the criterion depends on nonce secrecy in these vectors.
const rFixed = leNum(sha512(new TextEncoder().encode("rhizomatic deltas-sig-edge r1"))) % L_ORDER;

const IDENTITY_HEX = `01${"00".repeat(31)}`; // canonical encoding of 𝒪 (order 1)
const NONCANONICAL_Y_HEX = `ed${"ff".repeat(30)}7f`; // y = p, a non-canonical spelling of y = 0
const SIGNBIT_IDENTITY_HEX = `01${"00".repeat(30)}80`; // 𝒪 with the sign bit set (x = 0 ⇒ MUST be 0)
const torsion8 = EdPoint.fromHex(ED25519_TORSION_SUBGROUP[1]!, true); // an order-8 point, canonical

interface SigEdgeCase {
  name: string;
  spec: string;
  reason: string;
  claims: unknown;
  id: string;
  sig: string;
  verdict: "verified" | "invalid";
  zip215Accepts: boolean;
}

const sigEdgeCases: SigEdgeCase[] = [];
const addEdge = (
  name: string,
  spec: string,
  reason: string,
  claimsJson: unknown,
  sigBytes: Uint8Array,
  verdict: "verified" | "invalid",
  spell: (sigHex: string) => string = (sigHex) => sigHex,
) => {
  const parsed = parseClaims(claimsJson);
  const id = computeId(parsed);
  const msg = hexToBytes(id);
  // ZIP215 is asked only about a key that the author spells after an ed25519 prefix.
  const keyed = parsed.author.slice(0, "ed25519:".length).toLowerCase() === "ed25519:";
  const pubHex = parsed.author.slice("ed25519:".length);
  let zip215Accepts = false;
  try {
    zip215Accepts = keyed && ed25519.verify(sigBytes, msg, hexToBytes(pubHex), { zip215: true });
  } catch {
    zip215Accepts = false;
  }
  const sig = spell(bytesToHex(sigBytes));
  const got = verifyCanonicalDelta({ id, claims: parsed, sig });
  if (got !== verdict) {
    throw new Error(`sig-edge "${name}": expected ${verdict}, verifyCanonicalDelta says ${got}`);
  }
  sigEdgeCases.push({ name, spec, reason, claims: claimsJson, id, sig, verdict, zip215Accepts });
};

// 1. Control: an honest signature verifies (all five checks pass).
const controlClaims = {
  timestamp: 777,
  validFrom: 777,
  author: key1.author,
  pointers: [{ role: "case", target: "control-valid" }],
};
const controlDelta = signClaims(parseClaims(controlClaims), key1.seedHex);
addEdge(
  "sig-edge-control-valid",
  "SPEC-1 §5.1 (all checks pass)",
  "honest RFC 8032 signature by test-key-1",
  controlClaims,
  hexToBytes(controlDelta.sig!),
  "verified",
);

// 2. Check 1 — non-canonical scalar: S + L names the same residue but MUST be rejected.
{
  const sigBytes = hexToBytes(controlDelta.sig!);
  const bumped = concatBytes(
    sigBytes.subarray(0, 32),
    numLe32(leNum(sigBytes.subarray(32)) + L_ORDER),
  );
  addEdge(
    "sig-edge-noncanonical-s",
    "SPEC-1 §5.1 check 1",
    "S' = S + L: same residue mod L as the control signature, non-canonical spelling (ZIP215 also rejects this)",
    controlClaims,
    bumped,
    "invalid",
  );
}

// 3. Check 4 — small-order public key. A = 𝒪 makes every k·A vanish, so (R = rB, S = r)
// satisfies the cofactorless equation for ANY message; only the small-order check stops it.
{
  const author = `ed25519:${IDENTITY_HEX}`;
  const claimsJson = {
    timestamp: 777,
    validFrom: 777,
    author,
    pointers: [{ role: "case", target: "small-order-pubkey" }],
  };
  const R = EdPoint.BASE.multiply(rFixed);
  addEdge(
    "sig-edge-small-order-pubkey-identity",
    "SPEC-1 §5.1 check 4 (small-order A)",
    "A = identity: the cofactorless equation holds for any message (kA = 𝒪), a universal forgery admitted by ZIP215 and refused by strict",
    claimsJson,
    concatBytes(R.toRawBytes(), numLe32(rFixed)),
    "invalid",
  );
}

// 4. Check 4 — small-order R. With the honest key and R = 𝒪, S = k·a satisfies the equation.
{
  const claimsJson = {
    timestamp: 777,
    validFrom: 777,
    author: key1.author,
    pointers: [{ role: "case", target: "small-order-r" }],
  };
  const id = computeId(parseClaims(claimsJson));
  const iBytes = hexToBytes(IDENTITY_HEX);
  const k = kScalar(iBytes, key1Pub, hexToBytes(id));
  const s = (k * key1Scalar) % L_ORDER;
  addEdge(
    "sig-edge-small-order-r-identity",
    "SPEC-1 §5.1 check 4 (small-order R)",
    "R = identity, S = k·a: the cofactorless equation holds, only the small-order check refuses it (ZIP215 accepts)",
    claimsJson,
    concatBytes(iBytes, numLe32(s)),
    "invalid",
  );
}

// 5. Check 4 — small-order pair, S = 0 (the classic speccheck shape). The cofactored equation
// [8]𝒪 = [8]R + [8k]A holds trivially for ANY torsion pair, so ZIP215 accepts it outright.
{
  const author = `ed25519:${torsion8.toHex()}`;
  const claimsJson = {
    timestamp: 777,
    validFrom: 777,
    author,
    pointers: [{ role: "case", target: "small-order-pair" }],
  };
  const rTorsion = EdPoint.fromHex(ED25519_TORSION_SUBGROUP[3]!, true);
  addEdge(
    "sig-edge-small-order-pair-s-zero",
    "SPEC-1 §5.1 check 4 (small-order A and R)",
    "order-8 A and R with S = 0: cofactored verification (ZIP215) accepts any such pair; strict refuses both components",
    claimsJson,
    concatBytes(rTorsion.toRawBytes(), numLe32(0n)),
    "invalid",
  );
}

// 6./7./8. Checks 2 and 3 — non-canonical encodings.
addEdge(
  "sig-edge-noncanonical-pubkey-y-geq-p",
  "SPEC-1 §5.1 check 2",
  "A encodes y = p (a non-canonical spelling of y = 0): decompress-recompress does not reproduce the bytes (ZIP215 accepts the encoding)",
  {
    timestamp: 777,
    validFrom: 777,
    author: `ed25519:${NONCANONICAL_Y_HEX}`,
    pointers: [{ role: "case", target: "noncanonical-pubkey" }],
  },
  new Uint8Array(64),
  "invalid",
);
addEdge(
  "sig-edge-noncanonical-r-y-geq-p",
  "SPEC-1 §5.1 check 3",
  "R encodes y = p: same rejection as check 2, applied to the signature's point half",
  {
    timestamp: 777,
    validFrom: 777,
    author: key1.author,
    pointers: [{ role: "case", target: "noncanonical-r" }],
  },
  concatBytes(hexToBytes(NONCANONICAL_Y_HEX), new Uint8Array(32)),
  "invalid",
);
addEdge(
  "sig-edge-noncanonical-pubkey-sign-bit",
  "SPEC-1 §5.1 check 2",
  "A encodes the identity with the sign bit set: x = 0 admits only sign 0, so the encoding is non-canonical",
  {
    timestamp: 777,
    validFrom: 777,
    author: `ed25519:${SIGNBIT_IDENTITY_HEX}`,
    pointers: [{ role: "case", target: "signbit-pubkey" }],
  },
  new Uint8Array(64),
  "invalid",
);

// 9./10. Check 5 boundary — a MIXED-order key (honest key + order-8 torsion). Such an A is not
// small-order, so check 4 passes and the cofactorless equation alone decides. The torsion
// subgroup is cyclic of order 8, so iterating R = rB + T' over all eight T' yields exactly one
// candidate where the torsion cancels (cofactorless holds → verified) and seven where it
// survives (cofactored holds, cofactorless fails → invalid; ZIP215 accepts, strict refuses).
{
  const aMixed = key1Point.add(torsion8);
  const aMixedBytes = aMixed.toRawBytes();
  const author = `ed25519:${bytesToHex(aMixedBytes)}`;
  const claimsJson = {
    timestamp: 777,
    validFrom: 777,
    author,
    pointers: [{ role: "case", target: "mixed-torsion" }],
  };
  const id = computeId(parseClaims(claimsJson));
  const msg = hexToBytes(id);
  let cancelling: Uint8Array | undefined;
  let surviving: Uint8Array | undefined;
  for (const tHex of ED25519_TORSION_SUBGROUP) {
    const tPrime = EdPoint.fromHex(tHex, true);
    const R = EdPoint.BASE.multiply(rFixed).add(tPrime);
    const rBytes = R.toRawBytes();
    const k = kScalar(rBytes, aMixedBytes, msg);
    const s = (rFixed + k * key1Scalar) % L_ORDER;
    const sig = concatBytes(rBytes, numLe32(s));
    const torsionResidue = tPrime.add(torsion8.multiplyUnsafe(k));
    if (torsionResidue.is0()) {
      cancelling ??= sig;
    } else {
      surviving ??= sig;
    }
  }
  if (!cancelling || !surviving) {
    throw new Error(
      "sig-edge mixed-torsion search failed: torsion subgroup should be cyclic of order 8",
    );
  }
  addEdge(
    "sig-edge-mixed-torsion-verifies",
    "SPEC-1 §5.1 check 5 (mixed order is NOT small order)",
    "A carries an order-8 torsion component but is large-order; the torsion cancels in the cofactorless equation, so strict deliberately accepts — check 4 rejects small-order components, not mixed-order keys",
    claimsJson,
    cancelling,
    "verified",
  );
  addEdge(
    "sig-edge-cofactored-only",
    "SPEC-1 §5.1 check 5 (cofactorless, exactly)",
    "same mixed-order A, but the torsion survives: multiplying by the cofactor would erase it (ZIP215 accepts), the exact equation does not",
    claimsJson,
    surviving,
    "invalid",
  );
}

// 11./12. SPEC-1 §5 spelling: the author key and `sig` are lower-case hex. Each case below holds
// bytes that verify, spelled in upper case. A verifier refuses the spelling and never folds its
// case (issue #250, ERRATA D19). `zip215Accepts` reports on the decoded bytes.
addEdge(
  "sig-edge-uppercase-sig",
  "SPEC-1 §5 (sig is lowercase hex; ERRATA D19)",
  "the control signature spelled in upper-case hex: the bytes verify, but the spelling is refused, never folded",
  controlClaims,
  hexToBytes(controlDelta.sig!),
  "invalid",
  (sigHex) => sigHex.toUpperCase(),
);
{
  const claimsJson = {
    timestamp: 777,
    validFrom: 777,
    author: `ed25519:${key1.publicKeyHex.toUpperCase()}`,
    pointers: [{ role: "case", target: "uppercase-author" }],
  };
  addEdge(
    "sig-edge-uppercase-author",
    "SPEC-1 §5 (author is ed25519: + lowercase hex; ERRATA D19)",
    "test-key-1 spelled in upper-case hex and signed by that key: the bytes verify, but the spelling is refused, never folded",
    claimsJson,
    ed25519.sign(hexToBytes(computeId(parseClaims(claimsJson))), hexToBytes(key1.seedHex)),
    "invalid",
  );
}

// 13.-17. SPEC-1 §5: the author of a signed delta is `ed25519:` and 64 lower-case hex characters.
// Each author below writes test-key-1 in another form, and test-key-1 signs the id. None of them
// names a key, so each verdict is invalid. It is a verdict, not an error (ERRATA D19).
for (const [name, form, author] of [
  ["sig-edge-uppercase-author-prefix", "an upper-case prefix", `ED25519:${key1.publicKeyHex}`],
  ["sig-edge-author-no-prefix", "no prefix", key1.publicKeyHex],
  ["sig-edge-author-wrong-prefix", "another prefix", `ed448:${key1.publicKeyHex}`],
  ["sig-edge-author-short-key", "a key of 31 bytes", `ed25519:${key1.publicKeyHex.slice(0, 62)}`],
  ["sig-edge-author-0x-key", "a key after 0x", `ed25519:0x${key1.publicKeyHex}`],
] as const) {
  const claimsJson = {
    timestamp: 777,
    validFrom: 777,
    author,
    pointers: [{ role: "case", target: name.slice("sig-edge-".length) }],
  };
  addEdge(
    name,
    "SPEC-1 §5 (author is ed25519: + lowercase hex; ERRATA D19)",
    `test-key-1 written with ${form} and signed by that key: the author names no key, so the verdict is invalid, not an error`,
    claimsJson,
    ed25519.sign(hexToBytes(computeId(parseClaims(claimsJson))), hexToBytes(key1.seedHex)),
    "invalid",
  );
}

writeFileSync(
  resolve(outDir, "deltas-sig-edge.json"),
  `${JSON.stringify(sigEdgeCases, null, 2)}\n`,
);
console.log(
  `wrote ${sigEdgeCases.length} signature-edge vectors to vectors/l0-delta/deltas-sig-edge.json`,
);

// --- bytes target kind (issue #7, 0.4, ERRATA D12) — all additive ---

const bytesInputs: Input[] = [
  {
    name: "bytes-empty-octet-stream",
    spec: "SPEC-1 §2.1 §4.1 / D12 (zero-length payload is legal; encodes 0x40)",
    claims: {
      timestamp: 0,
      validFrom: 0,
      author: "did:key:zAuthorA",
      pointers: [
        { role: "blob", target: bytesTarget("application/octet-stream", new Uint8Array()) },
      ],
    },
  },
  {
    name: "bytes-png-4byte",
    spec: "SPEC-1 §4.1 / D12",
    claims: {
      timestamp: 0,
      validFrom: 0,
      author: "did:key:zAuthorA",
      pointers: [{ role: "icon", target: bytesTarget("image/png", PNG4) }],
    },
  },
  {
    name: "bytes-mime-case-sensitive",
    spec: "D12 (image/PNG ≠ image/png — same bytes, different id)",
    claims: {
      timestamp: 0,
      validFrom: 0,
      author: "did:key:zAuthorA",
      pointers: [{ role: "icon", target: bytesTarget("image/PNG", PNG4) }],
    },
  },
  {
    name: "bytes-different-mime-different-claim",
    spec: "D12 (same bytes under application/wasm — a different claim, different id)",
    claims: {
      timestamp: 0,
      validFrom: 0,
      author: "did:key:zAuthorA",
      pointers: [{ role: "icon", target: bytesTarget("application/wasm", PNG4) }],
    },
  },
  {
    name: "bytes-mixed-pointer-delta",
    spec: "D12 (bytes payload co-traveling with a filing EntityRef and a string primitive)",
    claims: {
      timestamp: 7,
      validFrom: 7,
      author: "did:key:zAuthorA",
      pointers: [
        { role: "subject", target: { id: "entity:logo", context: "asset" } },
        { role: "data", target: bytesTarget("image/png", PNG4) },
        { role: "alt", target: "the logo" },
      ],
    },
  },
  {
    name: "bytes-30byte-head",
    spec: "SPEC-1 §4.1 (0x58 one-byte length head path)",
    claims: {
      timestamp: 0,
      validFrom: 0,
      author: "did:key:zAuthorA",
      pointers: [{ role: "blob", target: bytesTarget("application/octet-stream", BLOB30) }],
    },
  },
  {
    name: "bytes-1byte-tail",
    spec: 'D12 (base64url 2-char tail: 0x66 → "Zg")',
    claims: {
      timestamp: 0,
      validFrom: 0,
      author: "did:key:zAuthorA",
      pointers: [
        { role: "blob", target: bytesTarget("application/octet-stream", new Uint8Array([0x66])) },
      ],
    },
  },
  {
    name: "bytes-2byte-tail",
    spec: "D12 (base64url 3-char tail)",
    claims: {
      timestamp: 0,
      validFrom: 0,
      author: "did:key:zAuthorA",
      pointers: [
        {
          role: "blob",
          target: bytesTarget("application/octet-stream", new Uint8Array([0x66, 0x6f])),
        },
      ],
    },
  },
];

const bytesOut = bytesInputs.map(({ name, spec, claims }) => {
  const parsed = parseClaims(claims);
  return { name, spec, claims, canonicalCborHex: canonicalHex(parsed), id: computeId(parsed) };
});
writeFileSync(resolve(outDir, "deltas-bytes.json"), `${JSON.stringify(bytesOut, null, 2)}\n`);
console.log(`wrote ${bytesOut.length} bytes-target vectors to vectors/l0-delta/deltas-bytes.json`);

// --- text strings keep every code point (ERRATA D18, issue #215) ---
// A decoder must keep U+FEFF at the start of each text string. The JSON file spells each U+FEFF
// as the escape \ufeff, so no editor or reader can drop it unseen. Its own file, so that the
// deltas.json set and its pinned set digest keep their bytes.

const BOM = "\uFEFF";
const textInputs: Input[] = [
  {
    name: "text-bom-leading-role",
    spec: "SPEC-1 §4.1 / ERRATA D18 (a leading U+FEFF in a role is part of the string)",
    claims: {
      timestamp: 0,
      validFrom: 0,
      author: "did:key:zAuthorA",
      pointers: [{ role: `${BOM}tag`, target: "x" }],
    },
  },
  {
    name: "text-bom-leading-string-target",
    spec: "SPEC-1 §4.1 / ERRATA D18 (a leading U+FEFF in a string primitive is part of the string)",
    claims: {
      timestamp: 0,
      validFrom: 0,
      author: "did:key:zAuthorA",
      pointers: [{ role: "tag", target: `${BOM}tag` }],
    },
  },
  {
    name: "text-bom-leading-entity-id-and-context",
    spec: "SPEC-1 §4.1 / ERRATA D18 (a leading U+FEFF in an entity id and a context)",
    claims: {
      timestamp: 0,
      validFrom: 0,
      author: "did:key:zAuthorA",
      pointers: [{ role: "subject", target: { id: `${BOM}entity:a`, context: `${BOM}tags` } }],
    },
  },
  {
    name: "text-bom-leading-delta-ref-context",
    spec: "SPEC-1 §4.1 / ERRATA D18 (a leading U+FEFF in the context of a delta reference)",
    claims: {
      timestamp: 0,
      validFrom: 0,
      author: "did:key:zAuthorA",
      pointers: [
        {
          role: "cites",
          target: {
            delta: "1e2000000000000000000000000000000000000000000000000000000000000000",
            context: `${BOM}citedBy`,
          },
        },
      ],
    },
  },
  {
    name: "text-bom-leading-author",
    spec: "SPEC-1 §4.1 / ERRATA D18 (a leading U+FEFF in the author)",
    claims: {
      timestamp: 0,
      validFrom: 0,
      author: `${BOM}did:key:zAuthorA`,
      pointers: [{ role: "tag", target: "x" }],
    },
  },
  {
    name: "text-bom-middle",
    spec: "SPEC-1 §4.1 / ERRATA D18 (U+FEFF inside a string)",
    claims: {
      timestamp: 0,
      validFrom: 0,
      author: "did:key:zAuthorA",
      pointers: [{ role: `ta${BOM}g`, target: `ta${BOM}g` }],
    },
  },
  {
    name: "text-bom-only",
    spec: "SPEC-1 §4.1 / ERRATA D18 (a string that is only U+FEFF is not empty)",
    claims: {
      timestamp: 0,
      validFrom: 0,
      author: "did:key:zAuthorA",
      pointers: [{ role: BOM, target: BOM }],
    },
  },
  {
    name: "text-bom-doubled",
    spec: "SPEC-1 §4.1 / ERRATA D18 (two leading U+FEFF are both part of the string)",
    claims: {
      timestamp: 0,
      validFrom: 0,
      author: "did:key:zAuthorA",
      pointers: [{ role: "tag", target: `${BOM}${BOM}tag` }],
    },
  },
  {
    name: "text-bom-every-field",
    spec: "SPEC-1 §4.1 / ERRATA D18 (a leading U+FEFF in each text field of one delta)",
    claims: {
      timestamp: 0,
      validFrom: 0,
      author: `${BOM}did:key:zAuthorA`,
      pointers: [
        { role: `${BOM}tag`, target: `${BOM}tag` },
        { role: `${BOM}subject`, target: { id: `${BOM}entity:a`, context: `${BOM}tags` } },
        { role: `${BOM}middle`, target: `ta${BOM}g` },
        { role: BOM, target: BOM },
      ],
    },
  },
];

const textOut = textInputs.map(({ name, spec, claims }) => {
  const parsed = parseClaims(claims);
  return { name, spec, claims, canonicalCborHex: canonicalHex(parsed), id: computeId(parsed) };
});
// JSON.stringify writes U+FEFF raw; it occurs only inside strings, so the escape keeps the JSON.
writeFileSync(
  resolve(outDir, "deltas-text.json"),
  `${JSON.stringify(textOut, null, 2).replaceAll(BOM, "\\ufeff")}\n`,
);
console.log(`wrote ${textOut.length} text-string vectors to vectors/l0-delta/deltas-text.json`);

// --- set digest of the deltas.json set (ERRATA D10, provisional helper) ---

const dset = DeltaSet.from(inputs.map(({ claims }) => makeDelta(parseClaims(claims))));
const setDigest = {
  spec: "ERRATA D10 (provisional helper, not the SPEC-6 reconciliation digest)",
  ids: dset.ids(),
  digest: dset.digest(),
};
writeFileSync(resolve(outDir, "set-digest.json"), `${JSON.stringify(setDigest, null, 2)}\n`);
console.log(`wrote set digest (${dset.size} ids) to vectors/l0-delta/set-digest.json`);

// --- l1-eval: select/union/mask over a movie fixture (ERRATA-2 E1-E5) ---

// The fixture is built sequentially because negations pin earlier deltas by content address.
const claim = (timestamp: number, author: string, pointers: unknown[]) => ({
  timestamp,
  validFrom: timestamp,
  author,
  pointers,
});
const subj = (entity: string, context: string) => ({
  target: { id: entity, context },
});

const A = "did:key:zAlice";
const B = "did:key:zBob";
const C = "did:key:zCarol";

const fx: Record<string, { claims: unknown; id: string }> = {};
const addFx = (name: string, claims: unknown) => {
  fx[name] = { claims, id: computeId(parseClaims(claims)) };
};

addFx(
  "d1-title-matrix",
  claim(100, A, [
    { role: "subject", ...subj("movie:matrix", "title") },
    { role: "value", target: "The Matrix" },
  ]),
);
addFx(
  "d2-title-reloaded",
  claim(200, B, [
    { role: "subject", ...subj("movie:matrix", "title") },
    { role: "value", target: "Matrix Reloaded" },
  ]),
);
addFx(
  "d3-year",
  claim(150, A, [
    { role: "subject", ...subj("movie:matrix", "releaseYear") },
    { role: "value", target: 1999 },
  ]),
);
addFx(
  "d4-negates-d2",
  claim(300, B, [
    { role: "negates", target: { delta: fx["d2-title-reloaded"]!.id } },
    { role: "reason", target: "typo" },
  ]),
);
addFx(
  "d5-negates-d4",
  claim(400, C, [{ role: "negates", target: { delta: fx["d4-negates-d2"]!.id } }]),
);
addFx(
  "d6-rating",
  claim(500, A, [
    { role: "subject", ...subj("movie:matrix", "rating") },
    { role: "value", target: 8.7 },
  ]),
);
addFx(
  "d7-tag",
  claim(120, C, [
    { role: "subject", ...subj("movie:matrix", "tag") },
    { role: "value", target: "scifi" },
  ]),
);
addFx(
  "d8-other-movie",
  claim(600, A, [
    { role: "subject", ...subj("movie:johnwick", "title") },
    { role: "value", target: "John Wick" },
  ]),
);

const fixtureClaims = Object.values(fx).map((f) => f.claims);
const fixtureSet = DeltaSet.from(fixtureClaims.map((c) => makeDelta(parseClaims(c))));
const idOf = (name: string) => fx[name]!.id;

const sel = (pred: unknown, of: unknown = "input") => ({ op: "select", pred, in: of });

const evalCases: Array<{ name: string; spec: string; term: unknown; note?: string }> = [
  {
    name: "select-author-eq",
    spec: "SPEC-2 §3 §4.1",
    term: sel({ match: { field: "author", cmp: "eq", const: A } }),
  },
  {
    name: "select-timestamp-lte",
    spec: "SPEC-2 §3 (time-travel as a filter)",
    term: sel({ match: { field: "timestamp", cmp: "lte", const: 200 } }),
  },
  {
    name: "select-target-entity",
    spec: "SPEC-2 §3 hasPointer",
    term: sel({ hasPointer: { targetEntity: "movie:matrix" } }),
  },
  {
    name: "select-context-exact",
    spec: "SPEC-2 §3 hasPointer.context",
    term: sel({ hasPointer: { context: { exact: "title" } } }),
  },
  {
    name: "select-role-prefix",
    spec: "SPEC-2 §3 StrMatch.prefix",
    term: sel({ hasPointer: { role: { prefix: "neg" } } }),
  },
  {
    name: "select-value-between",
    spec: "SPEC-2 §3 ValMatch.between (value index contract)",
    term: sel({ hasPointer: { targetValue: { between: [5, 2000] } } }),
  },
  {
    name: "select-value-gt-mixed-types",
    spec: "SPEC-2 §3 / ERRATA-2 E3 (bool < number < string)",
    term: sel({ hasPointer: { targetValue: { vcmp: { cmp: "gt", value: 100 } } } }),
    note: "strings rank above all numbers in the canonical order, so every string value matches",
  },
  {
    name: "select-value-inset",
    spec: "SPEC-2 §3 ValMatch.inSet",
    term: sel({ hasPointer: { targetValue: { inSet: ["scifi", "typo"] } } }),
  },
  {
    name: "select-and-not",
    spec: "SPEC-2 §3 connectives",
    term: sel({
      and: [
        { match: { field: "author", cmp: "eq", const: A } },
        { not: { hasPointer: { context: { exact: "title" } } } },
      ],
    }),
  },
  {
    name: "select-false-is-empty",
    spec: "SPEC-2 §3",
    term: sel("false"),
  },
  {
    name: "union-two-selects",
    spec: "SPEC-2 §4.2",
    term: {
      op: "union",
      left: sel({ match: { field: "author", cmp: "eq", const: B } }),
      right: sel({ match: { field: "author", cmp: "eq", const: C } }),
    },
  },
  {
    name: "mask-drop-chain",
    spec: "SPEC-2 §4.3 (even-length chain reinstates)",
    term: { op: "mask", policy: "drop", in: "input" },
    note: "d4 negates d2, d5 negates d4 => d4 suppressed, d2 reinstated",
  },
  {
    name: "mask-annotate",
    spec: "SPEC-2 §4.3 / ERRATA-2 E2",
    term: { op: "mask", policy: "annotate", in: "input" },
  },
  {
    name: "mask-trust-restricts-candidates",
    spec: "SPEC-2 §4.3 / ERRATA-2 E4",
    term: {
      op: "mask",
      policy: { trust: { match: { field: "author", cmp: "eq", const: B } } },
      in: "input",
    },
    note: "only B's negations count: d4 counts (d5 by C does not), so d2 is suppressed",
  },
  {
    name: "select-then-mask-scopes-to-operand",
    spec: "SPEC-2 §4.3 (negated(d, D) ranges over the operand set)",
    term: { op: "mask", policy: "drop", in: sel({ hasPointer: { targetEntity: "movie:matrix" } }) },
    note: "the negation d4 is excluded by the select, so nothing in the subset is suppressed",
  },
];

const evalVectors = evalCases.map(({ name, spec, term, note }) => {
  const parsed = parseTerm(term);
  const result = evalTerm(parsed, fixtureSet, 1_000_000_000_000_000);
  if (result.sort !== "dset") throw new Error(`${name}: expected a DSet result`);
  const expected: { ids: string[]; negated?: string[] } = { ids: result.set.ids() };
  if (result.annotated) expected.negated = [...result.negated].sort();
  return {
    name,
    spec,
    ...(note === undefined ? {} : { note }),
    term,
    expected,
    expectedCanonicalHex: resultCanonicalHex(result),
  };
});

mkdirSync(evalDir, { recursive: true });
const evalOut = {
  fixture: {
    note: "deltas are listed with their fixture names; negations pin earlier deltas by id",
    deltas: Object.entries(fx).map(([name, f]) => ({ name, id: f.id, claims: f.claims })),
  },
  cases: evalVectors,
};
writeFileSync(resolve(evalDir, "eval-basic.json"), `${JSON.stringify(evalOut, null, 2)}\n`);
console.log(
  `wrote ${evalVectors.length} eval vectors over ${fixtureSet.size} fixture deltas to vectors/l1-eval/eval-basic.json`,
);

// --- l1-eval: set algebra over delta-sets — intersect (SPEC-2 §4.9, ERRATA-2 E17, issue #202) ---
// Reuses the eval-basic fixture (fx / fixtureSet) so ids are the same already-verified hashes.
const matrixSel = sel({ hasPointer: { targetEntity: "movie:matrix" } });
const authorSel = (a: string) => sel({ match: { field: "author", cmp: "eq", const: a } });
const maskAnnotate = { op: "mask", policy: "annotate", in: "input" };

const setAlgCases: Array<{ name: string; spec: string; term: unknown; note?: string }> = [
  {
    name: "intersect-basic",
    spec: "SPEC-2 §4.9 (intersect: left ∩ right, keyed by id)",
    note: "matrix-touching {d1,d2,d3,d6,d7} ∩ Alice {d1,d3,d6,d8} = {d1,d3,d6}",
    term: { op: "intersect", left: matrixSel, right: authorSel(A) },
  },
  {
    name: "intersect-disjoint-is-empty",
    spec: "SPEC-2 §4.9 (disjoint operands ∩ = ∅)",
    note: "Bob {d2,d4} ∩ Carol {d5,d7} = ∅",
    term: { op: "intersect", left: authorSel(B), right: authorSel(C) },
  },
  {
    name: "intersect-over-union-operand",
    spec: "SPEC-2 §4.9 (whole-delta dedup by id through a union operand)",
    note: "(Alice ∪ Bob = {d1,d2,d3,d4,d6,d8}) ∩ matrix {d1,d2,d3,d6,d7} = {d1,d2,d3,d6}",
    term: {
      op: "intersect",
      left: { op: "union", left: authorSel(A), right: authorSel(B) },
      right: matrixSel,
    },
  },
  {
    name: "intersect-drops-annotate-channel",
    spec: "SPEC-2 §4.9 + §4.3/E14/E17 Q4 (the mask(annotate) tag channel does not survive a DSet op — result is a plain id array, no `negated` key)",
    note: "left = mask(annotate, input) tags d4 negated but the channel is dropped; {d1..d8} ∩ Bob {d2,d4} = {d2,d4}",
    term: { op: "intersect", left: maskAnnotate, right: authorSel(B) },
  },
];

const setAlgVectors = setAlgCases.map(({ name, spec, term, note }) => {
  const result = evalTerm(parseTerm(term), fixtureSet, 1_000_000_000_000_000);
  if (result.sort !== "dset") throw new Error(`${name}: expected a DSet result`);
  const expected: { ids: string[]; negated?: string[] } = { ids: result.set.ids() };
  if (result.annotated) expected.negated = [...result.negated].sort();
  return {
    name,
    spec,
    ...(note === undefined ? {} : { note }),
    term,
    expected,
    expectedCanonicalHex: resultCanonicalHex(result),
  };
});

// A delta whose claims are valid but whose id is the content address of other claims: the same
// tag delta with the value "action" (issue #261). A set refuses it on insert (SPEC-2 §4.3).
const forgedClaims = claim(700, C, [
  { role: "subject", ...subj("movie:matrix", "tag") },
  { role: "value", target: "cyberpunk" },
]);
const forgedDelta = {
  id: computeId(
    parseClaims(
      claim(700, C, [
        { role: "subject", ...subj("movie:matrix", "tag") },
        { role: "value", target: "action" },
      ]),
    ),
  ),
  claims: forgedClaims,
};
if (forgedDelta.id === computeId(parseClaims(forgedClaims)) || fixtureSet.has(forgedDelta.id)) {
  throw new Error("the forged delta must carry an id that is not its own and not a fixture id");
}

// The same fault with an id that the input set already holds: the id of d1-title-matrix over the
// claims of d2-title-reloaded (issue #276). A set that looks the id up before it checks it answers
// "duplicate" for this object.
const forgedHeldDelta = {
  id: fx["d1-title-matrix"]!.id,
  claims: fx["d2-title-reloaded"]!.claims,
};
if (
  !fixtureSet.has(forgedHeldDelta.id) ||
  forgedHeldDelta.id === computeId(parseClaims(forgedHeldDelta.claims))
) {
  throw new Error("the forged delta must carry the id of a fixture delta that is not its own id");
}

// The §8 fail-closed guards — each MUST be rejected (parse-time: unknown op / wrong operand keys;
// eval-time: HView operand, E9; insert-time: a delta whose id does not match its claims), never
// partially evaluated. Verified at generation time so a regenerated vector can never silently ship
// a "reject" term that actually evaluates. A reject that names a `root` is evaluated at that root,
// so that the sort check, not the missing root of E9, refuses it (issue #260). A reject that names
// a `forgedDelta` adds it, with its given id, to the fixture before the evaluation. The set must
// refuse it after the fixture deltas and before them (issue #276).
const setAlgRejects: Array<{
  name: string;
  spec: string;
  reason: string;
  root?: string;
  forgedDelta?: { id: string; claims: unknown };
  term: unknown;
}> = [
  {
    name: "unknown-op-rejected",
    spec: "SPEC-2 §8 (fail-closed: parsers MUST reject an unrecognized `op`, loudly, before evaluation — the parity guard that lets additive operators enter without an `alg` bump)",
    reason:
      "unknown operator `symmetricDifference` is not in the closed §9 Term profile; a conformant parser rejects rather than partially evaluating",
    term: { op: "symmetricDifference", left: "input", right: "input" },
  },
  {
    name: "intersect-wrong-operand-keys-rejected",
    spec: "SPEC-2 §8, §9 (intersect uses `left`/`right`; `of` is not one of its keys)",
    reason:
      "`of` is an unknown key of intersect. `left` and `right` are present and valid, so only the closed-key rule can refuse the term (issue #260)",
    term: { op: "intersect", left: "input", right: "input", of: "input" },
  },
  {
    name: "intersect-missing-operand-rejected",
    spec: "SPEC-2 §9 (`intersect` requires `left`/`right`)",
    reason:
      "intersect has no `right` operand. Its keys are known and `left` is valid, so only the required-operand rule can refuse the term",
    term: { op: "intersect", left: "input" },
  },
  {
    name: "intersect-hview-operand-rejected",
    spec: "SPEC-2 §4.9 + E9 (operands are DSet-sort; a group result is HView-sort)",
    reason:
      "intersect operands must be DSet-sort; `group` yields an HView (evaluation-time sort error, per E9 dynamic sorting). The root is given, so `group` succeeds and only the sort check can refuse the term (issue #260)",
    root: "movie:matrix",
    term: {
      op: "intersect",
      left: "input",
      right: { op: "group", key: "byTargetContext", in: "input" },
    },
  },
  {
    name: "removed-difference-rejected",
    spec: "SPEC-2 §8, §9 (issue #202: `difference` is not in the Term profile; per-delta exclusion is `select` with `not`)",
    reason:
      "the operator `difference` was removed; a conformant parser refuses it and names `select` with `not` as the replacement",
    term: { op: "difference", of: "input", without: "input" },
  },
  {
    name: "forged-id-rejected",
    spec: "SPEC-2 §4.3 (sets verify every id on insert) / SPEC-4 §2 (reject, never repair) / issue #261",
    reason:
      "`forgedDelta` has valid claims, but its id is the content address of other claims (the same tag with the value `action`). The input set must refuse it on insert, never keep it under the given id or recompute the id. The term is `input`, so nothing else can refuse the case",
    forgedDelta,
    term: "input",
  },
  {
    name: "forged-held-id-rejected",
    spec: "SPEC-2 §4.3 (sets verify every id on insert) / SPEC-4 §2 (reject, never repair) / issue #276",
    reason:
      "`forgedDelta` has the id of `d1-title-matrix`, which the fixture holds, and the claims of `d2-title-reloaded`. It is not a duplicate: only a second valid copy of a held delta is one. The input set must refuse it after the fixture deltas and before them, and the held delta stays. A set that looks the id up before it checks it reports a duplicate",
    forgedDelta: forgedHeldDelta,
    term: "input",
  },
];
const NOW_LATE = 1_000_000_000_000_000;
// The inputs that each reject runs over: the fixture, or the fixture and the forged delta in each
// order of arrival.
const setAlgInputs = (forged?: { id: string; claims: unknown }): Array<() => DeltaSet> => {
  if (forged === undefined) return [() => fixtureSet];
  const given = { id: forged.id, claims: parseClaims(forged.claims) };
  return [() => DeltaSet.from([...fixtureSet, given]), () => DeltaSet.from([given, ...fixtureSet])];
};
for (const r of setAlgRejects) {
  for (const input of setAlgInputs(r.forgedDelta)) {
    let rejected = false;
    try {
      evalTerm(parseTerm(r.term), input(), NOW_LATE, r.root);
    } catch {
      rejected = true;
    }
    if (!rejected) {
      throw new Error(`set-algebra reject "${r.name}" was accepted; §8 fail-closed is violated`);
    }
  }
}
// Controls (issue #260): with the named fault removed, the rest of each changed reject evaluates.
// So the named rule is the only one that can refuse it.
evalTerm(
  parseTerm({ op: "group", key: "byTargetContext", in: "input" }),
  fixtureSet,
  NOW_LATE,
  "movie:matrix",
);
evalTerm(
  parseTerm({ op: "intersect", left: "input", right: "input" }),
  fixtureSet,
  NOW_LATE,
  "movie:matrix",
);
evalTerm(
  parseTerm("input"),
  DeltaSet.from([...fixtureSet, makeDelta(parseClaims(forgedDelta.claims))]),
  NOW_LATE,
);

const setAlgOut = {
  note: "Set algebra over delta-sets: the first-class `intersect` term op (SPEC-2 §4.9, ERRATA-2 E17), symmetric with `union` (§4.2). `difference` was removed (issue #202, ERRATA-2 E24). Fixture is the eval-basic fixture (same 8 content-addressed deltas). `cases` are positive oracles; `rejects` are the §8 fail-closed parity guards (unknown-op / unknown-tag / wrong-sort MUST be rejected, verified at generation time). A reject with `root` is evaluated at that root. A reject with `forgedDelta` adds that delta, with its given id, to the fixture: the set must refuse it on insert (SPEC-2 §4.3), after the fixture deltas and before them.",
  fixture: {
    note: "identical to eval-basic.json — the same 8 content-addressed deltas",
    deltas: Object.entries(fx).map(([name, f]) => ({ name, id: f.id, claims: f.claims })),
  },
  cases: setAlgVectors,
  rejects: setAlgRejects,
};
writeFileSync(resolve(evalDir, "eval-setalgebra.json"), `${JSON.stringify(setAlgOut, null, 2)}\n`);
console.log(
  `wrote ${setAlgVectors.length} set-algebra vectors + ${setAlgRejects.length} rejects to vectors/l1-eval/eval-setalgebra.json`,
);

// --- l1-eval: relational completeness (SPEC-2 §6, NOTE-13, ERRATA-2 E21, issue #31) --------------
// The Theorem 1 constructions, positively, and Theorem 2, negatively. Relations encode per
// NOTE-13 Definition 1: one delta per tuple — a relation-marker filing pointer plus one pointer
// per attribute — under a fixed encoding author/timestamp, so id-equality is tuple-equality
// (Lemma 2) and the algebra's id-keyed set ops coincide with Codd's tuple-keyed ones.
const ENC_AUTHOR = "did:key:zEncoder";
const relFx: Record<string, { claims: unknown; id: string }> = {};
const addRelFx = (name: string, claims: unknown) => {
  relFx[name] = { claims, id: computeId(parseClaims(claims)) };
};
const movieTuple = (title: string, year: number, genre: string) =>
  claim(0, ENC_AUTHOR, [
    { role: "rel", target: { id: "rel:Movies", context: "tuples" } },
    { role: "title", target: title },
    { role: "year", target: year },
    { role: "genre", target: genre },
  ]);
addRelFx("m1-matrix", movieTuple("The Matrix", 1999, "scifi"));
addRelFx("m2-johnwick", movieTuple("John Wick", 2014, "action"));
addRelFx("m3-bladerunner", movieTuple("Blade Runner", 1982, "scifi"));
addRelFx("m4-heat", movieTuple("Heat", 1995, "crime"));
addRelFx("m5-paprika", movieTuple("Paprika", 2006, "anime"));
// A non-relational stray, differently authored — the relation extent MUST exclude it.
addRelFx(
  "stray-note",
  claim(50, A, [
    { role: "subject", ...subj("movie:matrix", "note") },
    { role: "value", target: "not a tuple of rel:Movies" },
  ]),
);

const relFixtureSet = DeltaSet.from(
  Object.values(relFx).map((f) => makeDelta(parseClaims(f.claims))),
);

const movies = sel({ hasPointer: { targetEntity: "rel:Movies" } });
const attrEq = (role: string, value: unknown, of: unknown = movies) =>
  sel({ hasPointer: { role: { exact: role }, targetValue: { vcmp: { cmp: "eq", value } } } }, of);
const genreScifi = {
  hasPointer: { role: { exact: "genre" }, targetValue: { vcmp: { cmp: "eq", value: "scifi" } } },
};
const yearRange = {
  hasPointer: { role: { exact: "year" }, targetValue: { between: [1990, 2010] } },
};

const relCases: Array<{ name: string; spec: string; term: unknown; note?: string }> = [
  {
    name: "relation-extent",
    spec: "NOTE-13 §2 (R̂: the relation's extent is a select on its marker)",
    note: "all five tuples; the stray non-relational delta is excluded",
    term: movies,
  },
  {
    name: "sigma-attr-eq-const",
    spec: "NOTE-13 Thm 1 (σ_{genre=scifi})",
    note: "m1, m3",
    term: attrEq("genre", "scifi"),
  },
  {
    name: "sigma-boolean-closure",
    spec: "NOTE-13 Thm 1 / SPEC-2 §3 (σ_{genre=scifi ∧ ¬(year=1999)})",
    note: "m3 only — every tuple carries every attribute, so not(hasPointer) ≡ negated comparator",
    term: sel(
      {
        and: [
          {
            hasPointer: {
              role: { exact: "genre" },
              targetValue: { vcmp: { cmp: "eq", value: "scifi" } },
            },
          },
          {
            not: {
              hasPointer: {
                role: { exact: "year" },
                targetValue: { vcmp: { cmp: "eq", value: 1999 } },
              },
            },
          },
        ],
      },
      movies,
    ),
  },
  {
    name: "sigma-range-beyond-codd",
    spec: "NOTE-13 Thm 1 (between exceeds Codd's θ-set)",
    note: "σ_{1990 ≤ year ≤ 2010} = m1, m4, m5",
    term: sel(
      { hasPointer: { role: { exact: "year" }, targetValue: { between: [1990, 2010] } } },
      movies,
    ),
  },
  {
    name: "union-of-instances",
    spec: "NOTE-13 Thm 1 (∪ over same-marker instances; id-keyed = tuple-keyed by Lemma 2)",
    note: "σ_{genre=scifi} ∪ σ_{year=2014} = m1, m2, m3",
    term: { op: "union", left: attrEq("genre", "scifi"), right: attrEq("year", 2014) },
  },
  {
    name: "minus-of-instances",
    spec: "NOTE-13 Thm 1 (R̂ ∖ σ_{genre=scifi}, as select with not)",
    note: "m2, m4, m5",
    term: sel({ not: genreScifi }, movies),
  },
  {
    name: "intersect-of-instances",
    spec: "NOTE-13 Thm 1 (σ_{1990≤year≤2010} ∩ σ_{genre=scifi})",
    note: "m1 only",
    term: {
      op: "intersect",
      left: sel(
        { hasPointer: { role: { exact: "year" }, targetValue: { between: [1990, 2010] } } },
        movies,
      ),
      right: attrEq("genre", "scifi"),
    },
  },
  {
    name: "intersect-via-double-minus",
    spec: "NOTE-13 Thm 1 (Codd's identity ∩ = R − (R − S), as an evaluated equality; − is select with not)",
    note: "must produce byte-identical output to intersect-of-instances",
    term: sel({ and: [yearRange, { not: { and: [yearRange, { not: genreScifi }] } }] }, movies),
  },
  {
    name: "sigma-provenance-column",
    spec: "NOTE-13 §7 (beyond Codd: author is a queryable system column)",
    note: "everything the encoding author asserted — the five tuples; the stray (other author) is out",
    term: sel({ match: { field: "author", cmp: "eq", const: ENC_AUTHOR } }),
  },
];

const relVectors = relCases.map(({ name, spec, term, note }) => {
  const result = evalTerm(parseTerm(term), relFixtureSet, 1_000_000_000_000_000);
  if (result.sort !== "dset") throw new Error(`${name}: expected a DSet result`);
  return {
    name,
    spec,
    ...(note === undefined ? {} : { note }),
    term,
    expected: { ids: result.set.ids() },
    expectedCanonicalHex: resultCanonicalHex(result),
  };
});

// Codd's ∩ = R − (R − S): assert the identity at generation time, so the two vectors can never
// drift apart silently.
{
  const a = relVectors.find((v) => v.name === "intersect-of-instances");
  const b = relVectors.find((v) => v.name === "intersect-via-double-minus");
  if (a === undefined || b === undefined || a.expectedCanonicalHex !== b.expectedCanonicalHex) {
    throw new Error("relational: ∩ ≠ R − (R − S); the Codd identity does not hold");
  }
}

// Theorem 2's negative half: product-shaped terms MUST fail closed (§8 unknown-op rule) — the
// no-minting lemma has no instruction to reach. Verified at generation time like every reject.
const relRejects: Array<{ name: string; spec: string; reason: string; term: unknown }> = [
  {
    name: "product-op-rejected",
    spec: "NOTE-13 Thm 2 + SPEC-2 §8 (no minting: an operator whose output exceeds its input does not exist; unknown `op` fails closed)",
    reason:
      "`product` is not in the closed §9 Term profile — deliberately: it would break the §5 complexity envelope and §1's sandbox (E21)",
    term: { op: "product", left: "input", right: "input" },
  },
  {
    name: "join-op-rejected",
    spec: "NOTE-13 Thm 2 + SPEC-2 §8",
    reason:
      "`join` is not in the closed §9 Term profile; joins are write-time materialization or an L7 derivation stratum (E21)",
    term: {
      op: "join",
      left: "input",
      right: "input",
      on: { role: { exact: "title" } },
    },
  },
  {
    name: "nested-product-rejected",
    spec: "NOTE-13 Thm 2 + SPEC-2 §8 (fail-closed holds in nested operand position)",
    reason: "a product-shaped sub-term is rejected at parse time wherever it appears",
    term: sel("true", { op: "product", left: "input", right: "input" }),
  },
];
for (const r of relRejects) {
  let rejected = false;
  try {
    evalTerm(parseTerm(r.term), relFixtureSet, 1_000_000_000_000_000);
  } catch {
    rejected = true;
  }
  if (!rejected) {
    throw new Error(`relational reject "${r.name}" was accepted; §8 fail-closed is violated`);
  }
}

const relOut = {
  note: "Relational completeness (SPEC-2 §6, NOTE-13, ERRATA-2 E21): relations encoded per NOTE-13 Definition 1 (tuple = one delta: relation-marker filing pointer + one pointer per attribute; fixed encoding author/timestamp so id-equality = tuple-equality). `cases` pin the Theorem 1 constructions byte-exactly, including Codd's ∩ = R − (R − S) as an evaluated identity; `rejects` pin Theorem 2 — product-shaped terms fail closed in every witness (§8).",
  fixture: {
    note: "rel:Movies (title, year, genre) — five tuples plus one non-relational stray delta",
    deltas: Object.entries(relFx).map(([name, f]) => ({ name, id: f.id, claims: f.claims })),
  },
  cases: relVectors,
  rejects: relRejects,
};
writeFileSync(resolve(evalDir, "eval-relational.json"), `${JSON.stringify(relOut, null, 2)}\n`);
console.log(
  `wrote ${relVectors.length} relational vectors + ${relRejects.length} rejects to vectors/l1-eval/eval-relational.json`,
);

// --- l1-eval: fail-closed KEY parsing (SPEC-2 §8, ERRATA-2 E19, issue #25) ---
// The §8 fail-closed rule always covered unrecognized TAGS. These pin the same discipline over
// unknown KEYS and ambiguous TAG MULTIPLICITY — the two remaining ways a witness could silently
// ignore input it does not understand. Every case is a whole Term so the contract is uniform:
// `parseTerm` MUST reject. Verified to reject at generation time.

const sel1 = (pred: unknown) => ({ op: "select", pred, in: "input" });
const resolveWith = (schema: unknown) => ({ op: "resolve", schema, in: "input" });
const pickBy = (order: unknown) => ({ props: {}, default: { pick: { order } } });

const strictKeyRejects: Array<{ name: string; spec: string; reason: string; term: unknown }> = [
  // --- unknown keys, one per node kind -----------------------------------------------------
  {
    name: "term-unknown-key",
    spec: "SPEC-2 §8 / E19 (closed key set per operator)",
    reason: "`junk` is not a key of select; a lax parser drops it silently",
    term: { op: "select", pred: "true", in: "input", junk: 1 },
  },
  {
    name: "expand-misspelled-reading",
    spec: "SPEC-2 §8 / E19 (the motivating case, issue #25)",
    reason:
      "`readng` is a typo for `reading`; a lax parser drops it and evaluates the body as a legacy expand, failing far away at resolve time",
    term: {
      op: "expand",
      role: { exact: "actor" },
      schema: "S",
      readng: "R",
      in: { op: "group", key: "byRole", in: "input" },
    },
  },
  {
    name: "fix-unknown-key",
    spec: "SPEC-2 §8 / E19",
    reason: "`root` is not a key of fix (the entity field is `entity`)",
    term: { op: "fix", schema: "S", entity: "e", root: "e" },
  },
  {
    name: "match-unknown-key",
    spec: "SPEC-2 §8 / E19",
    reason: "`value` is not a key of match (the constant field is `const`)",
    term: sel1({ match: { field: "author", cmp: "eq", const: "a", value: "a" } }),
  },
  {
    name: "haspointer-unknown-key",
    spec: "SPEC-2 §8 / E19",
    reason: "`targetRole` is not a PPred field",
    term: sel1({ hasPointer: { role: { exact: "x" }, targetRole: "y" } }),
  },
  {
    name: "strmatch-unknown-key",
    spec: "SPEC-2 §8 / E19",
    reason: "a StrMatch carries exactly its arm; `caseInsensitive` is not in the grammar",
    term: sel1({ hasPointer: { role: { exact: "x", caseInsensitive: true } } }),
  },
  {
    name: "aliased-unknown-key",
    spec: "SPEC-2 §8 / E19 (SPEC-9 §4.1 aliased spec is closed)",
    reason: "`depth` is not a key of aliased",
    term: sel1({ hasPointer: { role: { aliased: { name: "n", depth: 2 } } } }),
  },
  {
    name: "vcmp-unknown-key",
    spec: "SPEC-2 §8 / E19",
    reason: "`const` is not a key of vcmp (the value field is `value`)",
    term: sel1({ hasPointer: { targetValue: { vcmp: { cmp: "gt", value: 1, const: 1 } } } }),
  },
  {
    name: "inview-unknown-key",
    spec: "SPEC-2 §8 / E19",
    reason: "`depth` is not a key of inView",
    term: sel1({
      inView: { term: "input", field: "author", extract: { field: "author" }, depth: 1 },
    }),
  },
  {
    name: "extract-unknown-key",
    spec: "SPEC-2 §8 / E19",
    reason: "`path` is not a key of inView.extract",
    term: sel1({ inView: { term: "input", field: "author", extract: { role: "r", path: "p" } } }),
  },
  {
    name: "groupkey-unknown-key",
    spec: "SPEC-2 §8 / E19",
    reason: '`extra` is not a key of a group key; a group key is "byTargetContext" or "byRole"',
    term: { op: "group", key: { extra: true }, in: "input" },
  },
  {
    name: "groupkey-const-removed",
    spec: "SPEC-2 §8 / E19 / E25",
    reason:
      'the group key `const` was removed (issue #202); a group key is "byTargetContext" or "byRole"',
    term: { op: "group", key: { const: "p" }, in: "input" },
  },
  {
    name: "schemaref-unknown-key",
    spec: "SPEC-2 §8 / E19 (E13 pinned refs)",
    reason:
      "`pinned` is the only key of an object schema ref. The pin is a well-formed term hash, so only the extra key `name` can refuse the term (issue #260)",
    term: {
      op: "fix",
      schema: { pinned: `1e20${"aa".repeat(32)}`, name: "S" },
      entity: "e",
    },
  },
  {
    name: "hole-unknown-key",
    spec: "SPEC-2 §8 / E19 (E15 holes)",
    reason: "`hole` is the only key of a hole; `default` is not in the grammar",
    term: sel1({ match: { field: "author", cmp: "eq", const: { hole: "a", default: "z" } } }),
  },
  {
    name: "schema-unknown-key",
    spec: "SPEC-2 §8 / E19 (SPEC-5 §7 schema profile)",
    reason: "`policies` is not a key of a resolution Schema (the field is `props`)",
    term: resolveWith({ props: {}, default: { pick: { order: "lexById" } }, policies: {} }),
  },
  {
    name: "policy-absentas-unknown-key",
    spec: "SPEC-2 §8 / E19",
    reason: "`else` is not a key of absentAs (the continuation field is `then`)",
    term: resolveWith({
      props: {},
      default: { absentAs: { const: "x", then: { pick: { order: "lexById" } }, else: 1 } },
    }),
  },
  {
    name: "order-bypred-unknown-key",
    spec: "SPEC-2 §8 / E19",
    reason: "`else` is not a key of byPred",
    term: resolveWith(pickBy({ byPred: { pred: "true", then: "lexById", else: "lexById" } })),
  },
  // --- ambiguous tag multiplicity ----------------------------------------------------------
  {
    name: "strmatch-ambiguous",
    spec: "SPEC-2 §8 / E19 (exactly one arm)",
    reason: "both `exact` and `prefix` present; first-match-wins silently picked one",
    term: sel1({ hasPointer: { role: { exact: "a", prefix: "b" } } }),
  },
  {
    name: "pred-ambiguous",
    spec: "SPEC-2 §8 / E19 (exactly one arm)",
    reason: "both `match` and `not` present; the second was silently ignored",
    term: sel1({ match: { field: "author", cmp: "eq", const: "a" }, not: "true" }),
  },
  {
    name: "valmatch-ambiguous",
    spec: "SPEC-2 §8 / E19 (exactly one arm)",
    reason: "both `vcmp` and `between` present",
    term: sel1({
      hasPointer: { targetValue: { vcmp: { cmp: "gt", value: 1 }, between: [1, 2] } },
    }),
  },
  {
    name: "order-ambiguous",
    spec: "SPEC-2 §8 / E19 (exactly one arm)",
    reason: "both `byTimestamp` and `chain` present",
    term: resolveWith({
      props: {},
      default: { pick: { order: { byTimestamp: "desc", chain: ["lexById"] } } },
    }),
  },
  {
    name: "policy-ambiguous",
    spec: "SPEC-2 §8 / E19 (exactly one arm)",
    reason: "both `pick` and `merge` present",
    term: resolveWith({
      props: {},
      default: { pick: { order: "lexById" }, merge: "max" },
    }),
  },
  {
    name: "extract-ambiguous",
    spec: "SPEC-2 §8 / E19 (exactly one arm)",
    reason: "both `field` and `role` present",
    term: sel1({
      inView: { term: "input", field: "author", extract: { field: "author", role: "r" } },
    }),
  },
  {
    name: "maskpolicy-ambiguous-is-unknown-key",
    spec: "SPEC-2 §8 / E19",
    reason: "`trust` is the only key of an object mask policy; `drop` alongside it is not grammar",
    term: { op: "mask", policy: { trust: "true", drop: true }, in: "input" },
  },
];

// Each reject pins its SPEC-2 §8 diagnostic, so a witness cannot pass it with another refusal
// (review of #267). The path of an invalid-shape diagnostic is left out: for an ambiguous one-of,
// Rust gives "" while TS, Python, Go, Elixir and Haskell give the node's path.
const strictKeyErrors = new Map<string, { kind: string; path?: string }>();
for (const r of strictKeyRejects) {
  let caught: unknown;
  try {
    parseTerm(r.term);
  } catch (error) {
    caught = error;
  }
  if (!(caught instanceof ParseError)) {
    throw new Error(`strict-key reject "${r.name}" was accepted; §8 fail-closed is violated (#25)`);
  }
  strictKeyErrors.set(
    r.name,
    caught.kind === "invalid-shape"
      ? { kind: caught.kind }
      : { kind: caught.kind, path: caught.path },
  );
}
// Control (issue #260): without its extra key, the pinned ref of schemaref-unknown-key parses.
parseTerm({ op: "fix", schema: { pinned: `1e20${"aa".repeat(32)}` }, entity: "e" });

const strictKeyOut = {
  note: "Fail-closed KEY parsing (SPEC-2 §8, ERRATA-2 E19, issue #25). The §8 rule always covered unrecognized tags; these pin the same discipline over unknown object KEYS and over ambiguous tag multiplicity (two arms of a one-of node both present). Every case is a whole Term: a conformant `parseTerm` MUST reject it, loudly, before evaluation. `error` pins the SPEC-2 §8 kind, and the JSON Pointer path where one is given; error text is NOT normative. Verified to reject at generation time.",
  rejects: strictKeyRejects.map((r) => ({ ...r, error: strictKeyErrors.get(r.name)! })),
};
writeFileSync(
  resolve(evalDir, "eval-strict-keys.json"),
  `${JSON.stringify(strictKeyOut, null, 2)}\n`,
);
console.log(
  `wrote ${strictKeyRejects.length} strict-key rejects to vectors/l1-eval/eval-strict-keys.json`,
);

// --- l1-eval: group/prune into HyperViews (ERRATA-2 E6-E9) ---

// Extend the movie fixture with multi-context and contextless filing probes.
addFx(
  "d9-variant",
  claim(700, C, [
    { role: "subject", ...subj("movie:matrix", "title") },
    { role: "variantOf", ...subj("movie:matrix", "related") },
    { role: "value", target: "The Matrix (1999)" },
  ]),
);
addFx(
  "d10-contextless-mention",
  claim(800, B, [{ role: "mentions", target: { id: "movie:matrix" } }]),
);

const hviewFixtureSet = DeltaSet.from(
  Object.values(fx).map((f) => makeDelta(parseClaims(f.claims))),
);

const MATRIX = "movie:matrix";
const canonicalIdiom = {
  op: "group",
  key: "byTargetContext",
  // mask BEFORE select (ERRATA-3 S5)
  in: sel({ hasPointer: { targetEntity: MATRIX } }, { op: "mask", policy: "drop", in: "input" }),
};

const hviewCases: Array<{
  name: string;
  spec: string;
  root: string;
  term: unknown;
  note?: string;
}> = [
  {
    name: "group-by-target-context-canonical-idiom",
    spec: "SPEC-2 §4.4 / SPEC-3 §2 / E6",
    root: MATRIX,
    term: canonicalIdiom,
    note: "select relevant, drop negated, file by target-context — the canonical schema body",
  },
  {
    name: "group-by-role",
    spec: "SPEC-2 §4.4 / E6",
    root: MATRIX,
    term: { op: "group", key: "byRole", in: sel({ hasPointer: { targetEntity: MATRIX } }) },
  },
  {
    name: "group-threads-annotate-tags",
    spec: "SPEC-5 §4 audit views / E7",
    root: MATRIX,
    term: {
      op: "group",
      key: "byTargetContext",
      in: { op: "mask", policy: "annotate", in: "input" },
    },
    note: "d2 is negated in the full input, so its entry carries negated: true",
  },
  {
    name: "group-by-target-context-skips-contextless",
    spec: "E6 (a filing pointer without context files nothing)",
    root: MATRIX,
    term: {
      op: "group",
      key: "byTargetContext",
      in: sel({ match: { field: "author", cmp: "eq", const: B } }),
    },
  },
  {
    name: "group-by-role-files-contextless",
    spec: "E6 (byRole files under the pointer role)",
    root: MATRIX,
    term: {
      op: "group",
      key: "byRole",
      in: sel({ match: { field: "author", cmp: "eq", const: B } }),
    },
  },
  {
    name: "group-empty-root",
    spec: "SPEC-3 §7 (empty props, never null)",
    root: "movie:nonexistent",
    term: { op: "group", key: "byTargetContext", in: "input" },
  },
  {
    name: "prune-keep-exact",
    spec: "SPEC-2 §4.6 / E8",
    root: MATRIX,
    term: { op: "prune", keep: { exact: "title" }, in: canonicalIdiom },
  },
  {
    name: "prune-keep-inset",
    spec: "SPEC-2 §4.6 / E8",
    root: MATRIX,
    term: { op: "prune", keep: { inSet: ["title", "rating"] }, in: canonicalIdiom },
  },
  {
    name: "prune-keep-prefix",
    spec: "SPEC-2 §4.6 / E8",
    root: MATRIX,
    term: { op: "prune", keep: { prefix: "re" }, in: canonicalIdiom },
  },
  {
    name: "prune-all-is-identity",
    spec: "SPEC-2 §4.6 / E8",
    root: MATRIX,
    term: { op: "prune", keep: "all", in: canonicalIdiom },
  },
];

const hviewVectors = hviewCases.map(({ name, spec, root, term, note }) => {
  const result = evalTerm(parseTerm(term), hviewFixtureSet, 1_000_000_000_000_000, root);
  if (result.sort !== "hview") throw new Error(`${name}: expected an HView result`);
  const props: Record<string, Array<{ id: string; negated?: boolean }>> = {};
  for (const [prop, entries] of [...result.hview.props.entries()].sort(([a], [b]) =>
    a < b ? -1 : 1,
  )) {
    props[prop] = entries.map((e) => ({
      id: e.delta.id,
      ...(e.negated ? { negated: true } : {}),
    }));
  }
  return {
    name,
    spec,
    ...(note === undefined ? {} : { note }),
    root,
    term,
    expected: { id: result.hview.id, props },
    expectedCanonicalHex: resultCanonicalHex(result),
  };
});

const hviewOut = {
  fixture: {
    note: "the eval-basic fixture plus d9 (multi-context filing) and d10 (contextless pointer)",
    deltas: Object.entries(fx).map(([name, f]) => ({ name, id: f.id, claims: f.claims })),
  },
  cases: hviewVectors,
};
writeFileSync(resolve(evalDir, "eval-hview.json"), `${JSON.stringify(hviewOut, null, 2)}\n`);
console.log(
  `wrote ${hviewVectors.length} hview vectors over ${hviewFixtureSet.size} fixture deltas to vectors/l1-eval/eval-hview.json`,
);

// --- l1-eval: expand/fix + schema registry (ERRATA-2 E10-E11) ---

// A fresh fixture with a DATA cycle: keanu created brzrkr; brzrkr was created by keanu.
// Expansion terminates because the SCHEMA chain terminates (SPEC-3 §3).
const xfx: Record<string, { claims: unknown; id: string }> = {};
const addXfx = (name: string, claims: unknown) => {
  xfx[name] = { claims, id: computeId(parseClaims(claims)) };
};

addXfx(
  "a1-keanu-name",
  claim(100, A, [
    { role: "subject", ...subj("actor:keanu", "name") },
    { role: "value", target: "Keanu Reeves" },
  ]),
);
addXfx(
  "m1-matrix-title",
  claim(110, A, [
    { role: "subject", ...subj("movie:matrix", "title") },
    { role: "value", target: "The Matrix" },
  ]),
);
addXfx(
  "m2-brzrkr-title",
  claim(120, B, [
    { role: "subject", ...subj("movie:brzrkr", "title") },
    { role: "value", target: "BRZRKR" },
  ]),
);
addXfx(
  "c1-cast",
  claim(130, A, [
    { role: "movie", ...subj("movie:matrix", "cast") },
    { role: "actor", ...subj("actor:keanu", "filmography") },
    { role: "character", target: "Neo" },
  ]),
);
addXfx(
  "c2-created",
  claim(140, C, [
    { role: "creator", ...subj("actor:keanu", "createdWorks") },
    { role: "work", ...subj("movie:brzrkr", "createdBy") },
  ]),
);

const expandFixtureSet = DeltaSet.from(
  Object.values(xfx).map((f) => makeDelta(parseClaims(f.claims))),
);

// The canonical schema body idiom (SPEC-3 §2): select everything pointing at the root, drop
// negated, file by target-context.
const canonicalBody = {
  op: "group",
  key: "byTargetContext",
  // mask BEFORE select (ERRATA-3 S5)
  in: sel(
    { hasPointer: { targetEntity: { var: "root" } } },
    {
      op: "mask",
      policy: "drop",
      in: "input",
    },
  ),
};

const schemas = [
  { name: "MovieBasic", alg: 1, body: canonicalBody },
  { name: "ActorName", alg: 1, body: canonicalBody },
  {
    name: "MovieWithCast",
    alg: 1,
    body: { op: "expand", role: { exact: "actor" }, schema: "ActorName", in: canonicalBody },
  },
  {
    name: "ActorWithWorks",
    alg: 1,
    body: { op: "expand", role: { exact: "work" }, schema: "MovieBasic", in: canonicalBody },
  },
  {
    name: "MovieDeep",
    alg: 1,
    body: { op: "expand", role: { exact: "actor" }, schema: "ActorWithWorks", in: canonicalBody },
  },
  {
    // The current-vocabulary form (issue #23): the expand names the child's reading too. Its
    // hview canonical bytes differ from MovieWithCast's ONLY by the reading content address
    // riding each expansion — pinned by fix-expand-with-reading below.
    name: "MovieWithCastRead",
    alg: 1,
    body: {
      op: "expand",
      role: { exact: "actor" },
      schema: "ActorName",
      reading: "ActorNameReading",
      in: canonicalBody,
    },
  },
];

const expandReadings = [
  {
    name: "ActorNameReading",
    alg: 1,
    props: { name: { pick: { order: { byTimestamp: "asc" } } } },
    default: { pick: { order: "lexById" } },
  },
];

const expandRegistry = SchemaRegistry.build(
  schemas.map((s) => ({ name: s.name, alg: s.alg, body: parseTerm(s.body) })),
  expandReadings.map((r) => parseSchema(r)),
);

const expandCases: Array<{ name: string; spec: string; term: unknown; note?: string }> = [
  {
    name: "fix-terminal-schema",
    spec: "SPEC-2 §4.8 / E10",
    term: { op: "fix", schema: "MovieBasic", entity: "movie:matrix" },
    note: "no expands: entity refs stay bare (terminal schema, SPEC-3 §3)",
  },
  {
    name: "fix-expand-one-level",
    spec: "SPEC-2 §4.5 §4.8 / E11",
    term: { op: "fix", schema: "MovieWithCast", entity: "movie:matrix" },
    note: "c1's actor pointer is replaced by the ActorName HView at actor:keanu",
  },
  {
    name: "fix-expand-with-reading",
    spec: "SPEC-2 §4.5 / SPEC-3 §4 / E18 (the reading's content address rides the expansion in canonical form)",
    term: { op: "fix", schema: "MovieWithCastRead", entity: "movie:matrix" },
    note: "same gather as fix-expand-one-level; the bytes differ only by the reading hash on the expanded target, keeping serialized hviews self-describing",
  },
  {
    name: "fix-data-cycle-terminates",
    spec: "SPEC-3 §3 (DAG on programs, not data)",
    term: { op: "fix", schema: "MovieDeep", entity: "movie:matrix" },
    note: "keanu -> brzrkr -> keanu is a data cycle; the schema chain MovieDeep -> ActorWithWorks -> MovieBasic is finite, so expansion terminates with brzrkr's createdBy as a bare ref",
  },
  {
    name: "fix-actor-perspective",
    spec: "SPEC-2 §4.8",
    term: { op: "fix", schema: "ActorWithWorks", entity: "actor:keanu" },
  },
  {
    name: "expand-no-matching-role-is-identity",
    spec: "SPEC-3 §7 (graceful degradation)",
    term: {
      op: "expand",
      role: { exact: "nonexistent" },
      schema: "ActorName",
      in: { op: "fix", schema: "MovieBasic", entity: "movie:matrix" },
    },
  },
  {
    name: "expand-skips-primitive-targets",
    spec: "E11 (only EntityRef targets expand)",
    term: {
      op: "expand",
      role: { exact: "character" },
      schema: "ActorName",
      in: { op: "fix", schema: "MovieBasic", entity: "movie:matrix" },
    },
    note: 'c1.character targets the primitive "Neo"; role matches but the target kind does not',
  },
  {
    name: "fix-unknown-entity-is-empty",
    spec: "SPEC-3 §7",
    term: { op: "fix", schema: "MovieDeep", entity: "movie:unknown" },
  },
];

const expandVectors = expandCases.map(({ name, spec, term, note }) => {
  const result = evalTerm(
    parseTerm(term),
    expandFixtureSet,
    1_000_000_000_000_000,
    undefined,
    expandRegistry,
  );
  if (result.sort !== "hview") throw new Error(`${name}: expected an HView result`);
  return {
    name,
    spec,
    ...(note === undefined ? {} : { note }),
    term,
    expectedCanonicalHex: resultCanonicalHex(result),
  };
});

const expandOut = {
  fixture: {
    note: "actors/movies with a keanu<->brzrkr data cycle; schema DAG depth 3",
    deltas: Object.entries(xfx).map(([name, f]) => ({ name, id: f.id, claims: f.claims })),
  },
  readings: expandReadings,
  schemas,
  cases: expandVectors,
};
writeFileSync(resolve(evalDir, "eval-expand.json"), `${JSON.stringify(expandOut, null, 2)}\n`);
console.log(
  `wrote ${expandVectors.length} expand vectors over ${expandFixtureSet.size} fixture deltas to vectors/l1-eval/eval-expand.json`,
);

// --- l1-eval: resolve + schema terms (SPEC-5, ERRATA-5 R1-R7) ---

const rfx: Record<string, { claims: unknown; id: string }> = {};
const addRfx = (name: string, claims: unknown) => {
  rfx[name] = { claims, id: computeId(parseClaims(claims)) };
};

addRfx(
  "t1-title-a",
  claim(100, A, [
    { role: "subject", ...subj("movie:matrix", "title") },
    { role: "value", target: "The Matrix" },
  ]),
);
addRfx(
  "t2-title-b",
  claim(200, B, [
    { role: "subject", ...subj("movie:matrix", "title") },
    { role: "value", target: "Matrix Reloaded" },
  ]),
);
addRfx(
  "y1-year",
  claim(150, A, [
    { role: "subject", ...subj("movie:matrix", "releaseYear") },
    { role: "value", target: 1999 },
  ]),
);
addRfx(
  "r1-rating-a",
  claim(500, A, [
    { role: "subject", ...subj("movie:matrix", "rating") },
    { role: "value", target: 8.7 },
  ]),
);
addRfx(
  "r2-rating-b",
  claim(600, B, [
    { role: "subject", ...subj("movie:matrix", "rating") },
    { role: "value", target: 9.1 },
  ]),
);
addRfx(
  "g1-tag-scifi",
  claim(120, C, [
    { role: "subject", ...subj("movie:matrix", "tag") },
    { role: "value", target: "scifi" },
  ]),
);
addRfx(
  "g2-tag-action",
  claim(610, B, [
    { role: "subject", ...subj("movie:matrix", "tag") },
    { role: "value", target: "action" },
  ]),
);
addRfx(
  "s1-size-str",
  claim(700, C, [
    { role: "subject", ...subj("movie:matrix", "size") },
    { role: "value", target: "large" },
  ]),
);
addRfx(
  "s2-size-num",
  claim(710, A, [
    { role: "subject", ...subj("movie:matrix", "size") },
    { role: "value", target: 3 },
  ]),
);
addRfx(
  "n1-negates-t2",
  claim(300, B, [{ role: "negates", target: { delta: rfx["t2-title-b"]!.id } }]),
);
addRfx(
  "a1-keanu-name",
  claim(110, A, [
    { role: "subject", ...subj("actor:keanu", "name") },
    { role: "value", target: "Keanu Reeves" },
  ]),
);
addRfx(
  "c1-cast",
  claim(130, A, [
    { role: "movie", ...subj("movie:matrix", "cast") },
    { role: "actor", ...subj("actor:keanu", "filmography") },
    { role: "character", target: "Neo" },
  ]),
);

// A second root for the chain-composition cases (SPEC-5 §3 chain), so the movie pins above stay
// byte-stable: Alice holds two bio claims at different times; unranked Carol's is newest of all.
addRfx(
  "w1-bio-old",
  claim(100, A, [
    { role: "subject", ...subj("person:wren", "bio") },
    { role: "value", target: "Founder of the village archive" },
  ]),
);
addRfx(
  "w2-bio-new",
  claim(500, A, [
    { role: "subject", ...subj("person:wren", "bio") },
    { role: "value", target: "Archivist and cartographer" },
  ]),
);
addRfx(
  "f1-bio-unranked",
  claim(900, C, [
    { role: "subject", ...subj("person:wren", "bio") },
    { role: "value", target: "Retired from public life" },
  ]),
);
addRfx(
  "m1-motto-a",
  claim(400, A, [
    { role: "subject", ...subj("person:wren", "motto") },
    { role: "value", target: "measure twice" },
  ]),
);
addRfx(
  "m2-motto-b",
  claim(400, B, [
    { role: "subject", ...subj("person:wren", "motto") },
    { role: "value", target: "cut once" },
  ]),
);

// A second, newer name claim for keanu makes the child's reading OBSERVABLE: the ActorReading
// below picks the oldest name, while any latest-flavoured parent policy would pick this one —
// so resolve-nested-expansion now proves the expansion resolved through its own reading (#23).
addRfx(
  "a2-keanu-name-newer",
  claim(900, B, [
    { role: "subject", ...subj("actor:keanu", "name") },
    { role: "value", target: "K. Reeves" },
  ]),
);

// A third root for the overflow cases (issue #257, ERRATA-5 R10), so the pins above stay
// byte-stable. Each delta is finite; some sums of them are not. A sum whose fold result is not
// finite resolves to absent, because a View never holds a non-finite number (SPEC-1 §2.1).
addRfx(
  "o1-total-a",
  claim(100, A, [
    { role: "subject", ...subj("ledger:overflow", "total") },
    { role: "value", target: 1e308 },
  ]),
);
addRfx(
  "o2-total-b",
  claim(200, B, [
    { role: "subject", ...subj("ledger:overflow", "total") },
    { role: "value", target: 1e308 },
  ]),
);
addRfx(
  "o3-debt-a",
  claim(100, A, [
    { role: "subject", ...subj("ledger:overflow", "debt") },
    { role: "value", target: -1e308 },
  ]),
);
addRfx(
  "o4-debt-b",
  claim(200, B, [
    { role: "subject", ...subj("ledger:overflow", "debt") },
    { role: "value", target: -1e308 },
  ]),
);
// `net` holds 1e308, 1e308 and -1e308. The exact sum is 1e308, but the fold runs in ascending
// delta-id order, and the two positive claims sort first. The checks below the fixture pin that.
addRfx(
  "o5-net-a",
  claim(100, A, [
    { role: "subject", ...subj("ledger:overflow", "net") },
    { role: "value", target: 1e308 },
  ]),
);
addRfx(
  "o6-net-b",
  claim(200, B, [
    { role: "subject", ...subj("ledger:overflow", "net") },
    { role: "value", target: 1e308 },
  ]),
);
addRfx(
  "o7-net-c",
  claim(306, C, [
    { role: "subject", ...subj("ledger:overflow", "net") },
    { role: "value", target: -1e308 },
  ]),
);
// `swing` holds the same three values, but here the negative claim sorts between the positive
// ones. Every partial sum stays finite, so the sum is present: the rule reads the pinned fold,
// not a bound on the magnitudes.
addRfx(
  "o11-swing-a",
  claim(100, A, [
    { role: "subject", ...subj("ledger:overflow", "swing") },
    { role: "value", target: 1e308 },
  ]),
);
addRfx(
  "o12-swing-b",
  claim(200, B, [
    { role: "subject", ...subj("ledger:overflow", "swing") },
    { role: "value", target: 1e308 },
  ]),
);
addRfx(
  "o13-swing-c",
  claim(300, C, [
    { role: "subject", ...subj("ledger:overflow", "swing") },
    { role: "value", target: -1e308 },
  ]),
);
addRfx(
  "o8-small-a",
  claim(100, A, [
    { role: "subject", ...subj("ledger:overflow", "small") },
    { role: "value", target: 2 },
  ]),
);
addRfx(
  "o9-small-b",
  claim(200, B, [
    { role: "subject", ...subj("ledger:overflow", "small") },
    { role: "value", target: 3 },
  ]),
);
addRfx(
  "o10-label",
  claim(100, A, [
    { role: "subject", ...subj("ledger:overflow", "label") },
    { role: "value", target: "overflow ledger" },
  ]),
);
{
  const sortedIds = (names: string[]) => names.map((n) => rfx[n]!.id).sort();
  if (sortedIds(["o5-net-a", "o6-net-b", "o7-net-c"])[2] !== rfx["o7-net-c"]!.id) {
    throw new Error("o7-net-c must sort last, so the fold overflows before the negative claim");
  }
  if (sortedIds(["o11-swing-a", "o12-swing-b", "o13-swing-c"])[1] !== rfx["o13-swing-c"]!.id) {
    throw new Error("o13-swing-c must sort in the middle, so no partial sum overflows");
  }
}

const resolveFixtureSet = DeltaSet.from(
  Object.values(rfx).map((f) => makeDelta(parseClaims(f.claims))),
);

const rawBody = {
  op: "group",
  key: "byTargetContext",
  in: sel({ hasPointer: { targetEntity: { var: "root" } } }),
};
// The child's reading (issue #23): a named resolution Schema held by the registry. `name` picks
// the OLDEST claim — deliberately opposite to every latest-flavoured parent policy in this file.
const resolveReadings = [
  {
    name: "ActorReading",
    alg: 1,
    props: { name: { pick: { order: { byTimestamp: "asc" } } } },
    default: { pick: { order: { byTimestamp: "desc" } } },
  },
  {
    // ERRATA-5 R11: a reading order with an aliased match. Only the rejects below name it.
    name: "AliasedReading",
    alg: 1,
    props: {},
    default: {
      pick: {
        order: {
          byPred: {
            pred: { hasPointer: { role: { aliased: { name: "value" } } } },
            then: "lexById",
          },
        },
      },
    },
  },
];
const resolveSchemas = [
  { name: "MovieRaw", alg: 1, body: rawBody },
  { name: "PersonRaw", alg: 1, body: rawBody },
  { name: "LedgerRaw", alg: 1, body: rawBody },
  { name: "MovieView", alg: 1, body: canonicalBody },
  { name: "ActorNameV", alg: 1, body: canonicalBody },
  {
    name: "MovieCast",
    alg: 1,
    // The expand names BOTH halves of the child's lens: gather (schema) and reading (#23).
    body: {
      op: "expand",
      role: { exact: "actor" },
      schema: "ActorNameV",
      reading: "ActorReading",
      in: canonicalBody,
    },
  },
  {
    // ERRATA-5 R11: no pointer has the role "director", so nothing expands. The reading of the
    // expand is still refused: the refusal depends on the term alone.
    name: "MovieDirectorAliased",
    alg: 1,
    body: {
      op: "expand",
      role: { exact: "director" },
      schema: "ActorNameV",
      reading: "AliasedReading",
      in: canonicalBody,
    },
  },
];
const resolveRegistry = SchemaRegistry.build(
  resolveSchemas.map((s) => ({ name: s.name, alg: s.alg, body: parseTerm(s.body) })),
  resolveReadings.map((r) => parseSchema(r)),
);

const latest = { pick: { order: { byTimestamp: "desc" } } };
const fixMovie = (schema: string) => ({ op: "fix", schema, entity: "movie:matrix" });
const fixWren = { op: "fix", schema: "PersonRaw", entity: "person:wren" };
const fixLedger = { op: "fix", schema: "LedgerRaw", entity: "ledger:overflow" };
const res = (schema: unknown, of: unknown) => ({ op: "resolve", schema, in: of });

const resolveCases: Array<{ name: string; spec: string; term: unknown; note?: string }> = [
  {
    name: "pick-latest-superposed",
    spec: "SPEC-5 §3 pick/byTimestamp",
    term: res({ default: latest }, fixMovie("MovieRaw")),
    note: "no mask: both titles superposed; last-claim-wins picks Matrix Reloaded; size picks 3 (ts 710)",
  },
  {
    name: "pick-latest-after-mask-drop",
    spec: "SPEC-5 §4 (negation already happened upstream)",
    term: res({ default: latest }, fixMovie("MovieView")),
    note: "t2 negated by n1: title resolves to The Matrix",
  },
  {
    name: "pick-by-author-rank",
    spec: "SPEC-5 §3 byAuthorRank (the trust primitive)",
    term: res({ default: { pick: { order: { byAuthorRank: [A, B, C] } } } }, fixMovie("MovieRaw")),
  },
  {
    name: "pick-by-pred-prefers-carol",
    spec: "SPEC-5 §3 byPred",
    term: res(
      {
        default: {
          pick: {
            order: {
              byPred: {
                pred: { match: { field: "author", cmp: "eq", const: C } },
                then: { byTimestamp: "desc" },
              },
            },
          },
        },
      },
      fixMovie("MovieRaw"),
    ),
    note: "tag prefers scifi (Carol's), size prefers large (Carol's)",
  },
  {
    name: "all-ascending",
    spec: "SPEC-5 §3 all",
    term: res(
      { props: { tag: { all: { order: { byTimestamp: "asc" } } } }, default: latest },
      fixMovie("MovieRaw"),
    ),
  },
  {
    name: "merge-max-min-sum-count",
    spec: "SPEC-5 §3 MergeFn / ERRATA-5 R2",
    term: res(
      {
        props: {
          rating: { merge: "sum" },
          tag: { merge: "count" },
          size: { merge: "max" },
          releaseYear: { merge: "min" },
        },
        default: latest,
      },
      fixMovie("MovieRaw"),
    ),
    note: "sum folds in id order (8.7+9.1); size max is the STRING large by canonical type order",
  },
  {
    name: "merge-concat-sorted",
    spec: "SPEC-5 §3 MergeFn",
    term: res({ props: { tag: { merge: "concatSorted" } }, default: latest }, fixMovie("MovieRaw")),
  },
  {
    name: "conflicts-surfaces-disagreement",
    spec: "SPEC-5 §3 conflicts",
    term: res(
      {
        props: {
          title: { conflicts: { order: { byTimestamp: "desc" } } },
          releaseYear: { conflicts: { order: { byTimestamp: "desc" } } },
        },
        default: latest,
      },
      fixMovie("MovieRaw"),
    ),
    note: "title has 2 distinct claims -> surfaced; releaseYear has 1 -> absent",
  },
  {
    name: "absent-as-default",
    spec: "SPEC-5 §3 absentAs / §4 empty property",
    term: res(
      {
        props: { director: { absentAs: { const: "unknown", then: latest } } },
        default: latest,
      },
      fixMovie("MovieRaw"),
    ),
    note: "no director deltas exist; the schema names the property so absentAs fires",
  },
  {
    name: "resolve-nested-expansion",
    spec: "ERRATA-5 R1/R6 + issue #23 (the expansion resolves through ITS OWN reading, never the parent's Schema)",
    term: res({ default: latest }, fixMovie("MovieCast")),
    note: "ActorReading picks the OLDEST name: actor resolves to {filmography: true, name: Keanu Reeves} even though the parent policy is latest (which would pick K. Reeves) — the child's reading decided",
  },
  {
    name: "author-rank-terminal-ties-lexById",
    spec: "SPEC-5 §3 byAuthorRank (tie-permissive: ties fall to the structural lexById)",
    term: res(
      { props: { bio: { pick: { order: { byAuthorRank: [A] } } } }, default: latest },
      fixWren,
    ),
    note: "rank alone cannot see recency: Alice's two bios tie, whichever id sorts first wins",
  },
  {
    name: "chain-trusted-then-latest",
    spec: "SPEC-5 §3 chain (trusted, then latest)",
    term: res(
      {
        props: {
          bio: {
            pick: { order: { chain: [{ byAuthorRank: [A] }, { byTimestamp: "desc" }] } },
          },
        },
        default: latest,
      },
      fixWren,
    ),
    note: "unranked Carol's newest bio loses to Alice; among Alice's own, recency decides: Archivist and cartographer",
  },
  {
    name: "chain-latest-then-rank",
    spec: "SPEC-5 §3 chain (latest, rank as tiebreak)",
    term: res(
      {
        props: {
          motto: {
            all: { order: { chain: [{ byTimestamp: "desc" }, { byAuthorRank: [A, B, C] }] } },
          },
        },
        default: latest,
      },
      fixWren,
    ),
    note: "mottoes tie at ts 400; rank breaks the tie: Alice's first",
  },
  {
    name: "chain-indecisive-falls-to-lexById",
    spec: "SPEC-5 §3 chain / R3 (a fully tied chain ends at the implicit lexById)",
    term: res(
      { props: { bio: { pick: { order: { chain: [{ byAuthorRank: [A] }] } } } }, default: latest },
      fixWren,
    ),
    note: "a one-link chain is its link: same View as author-rank-terminal-ties-lexById",
  },
  {
    name: "chain-under-byPred",
    spec: "SPEC-5 §3 byPred + chain compose",
    term: res(
      {
        props: {
          bio: {
            pick: {
              order: {
                byPred: {
                  pred: { match: { field: "author", cmp: "eq", const: A } },
                  then: { chain: [{ byTimestamp: "asc" }] },
                },
              },
            },
          },
        },
        default: latest,
      },
      fixWren,
    ),
    note: "Alice's claims first, then her oldest: Founder of the village archive",
  },
  {
    name: "merge-sum-overflow-is-absent",
    spec: "SPEC-5 §3 MergeFn / ERRATA-5 R10 (issue #257)",
    term: res(
      {
        props: {
          total: { merge: "sum" },
          debt: { merge: "sum" },
          net: { merge: "sum" },
          swing: { merge: "sum" },
          small: { merge: "sum" },
        },
        default: latest,
      },
      fixLedger,
    ),
    note: "every claim is finite. total (1e308 + 1e308) and debt (-1e308 + -1e308) overflow, so both are absent. net holds 1e308, 1e308 and -1e308; its exact sum is 1e308, but the id-order fold overflows before the negative claim, so net is absent too. swing holds the same values in an order that stays finite: 1e308. small is 2 + 3 = 5",
  },
];

const resolveVectors = resolveCases.map(({ name, spec, term, note }) => {
  const result = evalTerm(
    parseTerm(term),
    resolveFixtureSet,
    1_000_000_000_000_000,
    undefined,
    resolveRegistry,
  );
  if (result.sort !== "view") throw new Error(`${name}: expected a View result`);
  return {
    name,
    spec,
    ...(note === undefined ? {} : { note }),
    term,
    expectedView: result.view,
    expectedCanonicalHex: resultCanonicalHex(result),
  };
});

// The legacy fate (issue #23): a body whose expand names no reading still parses and gathers,
// but resolving one of its expansions MUST fail loudly — never fall back to the parent's Schema.
// Verified at generation time so a regenerated vector can never ship a reject that resolves.
const aliasedOrder = {
  byPred: { pred: { hasPointer: { role: { aliased: { name: "value" } } } }, then: "lexById" },
};
const resolveRejects: {
  name: string;
  spec: string;
  reason: string;
  schemas?: { name: string; alg: number; body: unknown }[];
  term: unknown;
}[] = [
  {
    name: "legacy-expand-resolve-rejected",
    spec: "SPEC-5 §4 / issue #23 (no parent-Schema fallback)",
    reason:
      "MovieCastLegacy's expand carries no reading; resolving its expansion is a loud error, not a silent resolve under the parent's Schema",
    schemas: [
      { name: "ActorNameV", alg: 1, body: canonicalBody },
      {
        name: "MovieCastLegacy",
        alg: 1,
        body: { op: "expand", role: { exact: "actor" }, schema: "ActorNameV", in: canonicalBody },
      },
    ],
    term: res({ default: latest }, fixMovie("MovieCastLegacy")),
  },
  {
    name: "aliased-reading-order-one-entry",
    spec: "SPEC-5 §3 / ERRATA-5 R11 (a reading order has no alias closure)",
    reason:
      "releaseYear holds one entry, so its order never compares two; the aliased byPred is refused all the same, before any entry is read",
    term: res(
      { props: { releaseYear: { pick: { order: aliasedOrder } } }, default: latest },
      fixMovie("MovieRaw"),
    ),
  },
  {
    name: "aliased-reading-order-of-an-expand-that-expands-nothing",
    spec: "SPEC-5 §3 / ERRATA-5 R11 (a reading order has no alias closure)",
    reason:
      "MovieDirectorAliased expands no pointer, so its reading AliasedReading is never applied; it is refused all the same, before evaluation",
    term: res({ default: latest }, fixMovie("MovieDirectorAliased")),
  },
];
for (const r of resolveRejects) {
  const legacyRegistry =
    r.schemas === undefined
      ? resolveRegistry
      : SchemaRegistry.build(
          r.schemas.map((s) => ({ name: s.name, alg: s.alg, body: parseTerm(s.body) })),
        );
  let rejected = false;
  try {
    evalTerm(
      parseTerm(r.term),
      resolveFixtureSet,
      1_000_000_000_000_000,
      undefined,
      legacyRegistry,
    );
  } catch (e) {
    rejected = true;
    // Each reject names one rule: an aliased reject must be refused for its reading order.
    if (r.name.startsWith("aliased-") && !String(e).includes("aliased is not allowed"))
      throw new Error(`resolve reject "${r.name}" was refused for another reason: ${String(e)}`);
  }
  if (!rejected) {
    throw new Error(`resolve reject "${r.name}" was accepted; the legacy fate is violated (#23)`);
  }
  // With an exact match in place of the alias, in the term and in the registry's readings, the
  // reject resolves: only the alias refuses it.
  if (r.name.startsWith("aliased-")) {
    const exact = (v: unknown) =>
      JSON.parse(
        JSON.stringify(v).replaceAll('{"aliased":{"name":"value"}}', '{"exact":"value"}'),
      ) as unknown;
    const exactRegistry = SchemaRegistry.build(
      resolveSchemas.map((s) => ({ name: s.name, alg: s.alg, body: parseTerm(s.body) })),
      resolveReadings.map((x) => parseSchema(exact(x))),
    );
    evalTerm(
      parseTerm(exact(r.term)),
      resolveFixtureSet,
      1_000_000_000_000_000,
      undefined,
      exactRegistry,
    );
  }
}

const resolveOut = {
  fixture: {
    note: "superposed titles, competing ratings, mixed-type sizes, a negation, and a cast edge for nested resolution through the child's own reading (issue #23)",
    deltas: Object.entries(rfx).map(([name, f]) => ({ name, id: f.id, claims: f.claims })),
  },
  readings: resolveReadings,
  schemas: resolveSchemas,
  cases: resolveVectors,
  rejects: resolveRejects,
};
writeFileSync(resolve(evalDir, "eval-resolve.json"), `${JSON.stringify(resolveOut, null, 2)}\n`);
console.log(
  `wrote ${resolveVectors.length} resolve vectors over ${resolveFixtureSet.size} fixture deltas to vectors/l1-eval/eval-resolve.json`,
);

// --- l1-eval: schemas-as-deltas + the bootstrap (ERRATA-2 E12-E13, ERRATA-3 S1-S3) ---

const schemaHashes = schemas.map((s) => ({
  name: s.name,
  termJson: termToJson(parseTerm(s.body)),
  canonicalCborHex: termCanonicalHex(parseTerm(s.body)),
  termHash: termHash(parseTerm(s.body)),
}));

const movieWithCast = expandRegistry.get("MovieWithCast")!;
const publishedClaims = publishHyperSchemaClaims(movieWithCast, "schema:MovieWithCast", A, 1000);
const publishedDelta = makeDelta(publishedClaims);

// pinned-ref case: fix through the hash of MovieBasic must equal fix through its name
const movieBasicHash = termHash(expandRegistry.get("MovieBasic")!.body);
const pinnedTerm = { op: "fix", schema: { pinned: movieBasicHash }, entity: "movie:matrix" };
const pinnedResult = evalTerm(
  parseTerm(pinnedTerm),
  expandFixtureSet,
  1_000_000_000_000_000,
  undefined,
  expandRegistry,
);

// S6 (issue #11): a resolution Schema published + loaded back through SCHEMA_SCHEMA.
const publishedSchemaInput = {
  name: "MovieView",
  alg: 1,
  props: {
    title: { pick: { order: { byTimestamp: "desc" } } },
    rating: { merge: "max" },
  },
  default: { pick: { order: "lexById" } },
};
const publishedSchemaObj = parseSchema(publishedSchemaInput);
const schemaClaims = publishSchemaClaims(publishedSchemaObj, "schema:MovieView", A, 2000);
const schemaDelta = makeDelta(schemaClaims);
const loadedSchema = loadSchema(
  DeltaSet.from([schemaDelta]),
  "schema:MovieView",
  1_000_000_000_000_000,
);
if (schemaCanonicalHex(loadedSchema) !== schemaCanonicalHex(publishedSchemaObj)) {
  throw new Error("SCHEMA_SCHEMA round-trip failed in gen-vectors");
}

const schemaDeltasOut = {
  bootstrap: {
    name: HYPER_SCHEMA_SCHEMA.name,
    alg: HYPER_SCHEMA_SCHEMA.alg,
    termJson: termToJson(HYPER_SCHEMA_SCHEMA.body),
    canonicalCborHex: termCanonicalHex(HYPER_SCHEMA_SCHEMA.body),
    termHash: termHash(HYPER_SCHEMA_SCHEMA.body),
  },
  schemaSchema: {
    note: "SCHEMA_SCHEMA (rhizomatic.SchemaSchema): reuses the generic gather idiom (S6)",
    name: SCHEMA_SCHEMA.name,
    alg: SCHEMA_SCHEMA.alg,
    termHash: termHash(SCHEMA_SCHEMA.body),
  },
  publishedSchema: {
    note: "a resolution Schema published as a definition delta; loadSchema must round-trip it (S6)",
    schemaEntity: "schema:MovieView",
    schemaJson: publishedSchemaInput,
    claims: claimsToJson(schemaClaims),
    deltaId: schemaDelta.id,
    expectedSchemaHex: schemaCanonicalHex(publishedSchemaObj),
  },
  termHashes: schemaHashes,
  published: {
    note: "MovieWithCast published as a definition delta; loadHyperSchema must round-trip it",
    schemaEntity: "schema:MovieWithCast",
    claims: claimsToJson(publishedClaims),
    deltaId: publishedDelta.id,
    expectedTermHash: termHash(movieWithCast.body),
  },
  pinnedRef: {
    note: "fix through {pinned: hash} equals fix through the name",
    term: pinnedTerm,
    expectedCanonicalHex: resultCanonicalHex(pinnedResult),
  },
};
writeFileSync(
  resolve(evalDir, "schema-deltas.json"),
  `${JSON.stringify(schemaDeltasOut, null, 2)}\n`,
);
console.log(
  "wrote schema-deltas vectors (bootstrap " +
    schemaDeltasOut.bootstrap.termHash.slice(0, 14) +
    "...)",
);

// --- l0-pack: the pack round-trip vector (SPEC-8, ERRATA-8) ---

const packMembers = [
  ...Object.values(fx)
    .slice(0, 4)
    .map((f) => makeDelta(parseClaims(f.claims))),
  signClaims(
    parseClaims({
      timestamp: 4900,
      validFrom: 4800,
      validUntil: 5000,
      author: keys[0]!.author,
      pointers: [{ role: "note", target: "covered" }],
    }),
    keys[0]!.seedHex,
  ),
];
const packManifest = makeDelta(
  makeManifestClaims(
    "did:key:zBundler",
    5000,
    packMembers.map((m) => m.id),
    { intent: "pack fixture" },
  ),
);
const packManifest2 = makeDelta(
  makeManifestClaims("did:key:zBundler", 5001, [packMembers[0]!.id], { prior: packManifest.id }),
);
const packLoose = Object.values(fx)
  .slice(4, 8)
  .map((f) => makeDelta(parseClaims(f.claims)));
const packDeltas = [...packMembers, packManifest, packManifest2, ...packLoose];
const packFixtureSet = DeltaSet.from(packDeltas);
const packBytes = packSet(packFixtureSet);

mkdirSync(resolve(evalDir, "../l0-pack"), { recursive: true });
writeFileSync(
  resolve(evalDir, "../l0-pack/pack.json"),
  `${JSON.stringify(
    {
      note: "members incl. a divergent-author member, a signed member with a bounded validity interval, a multiply-claimed member; manifests + loose deltas. Rust must reproduce packHex byte-for-byte.",
      deltas: packDeltas.map((d) => ({
        claims: claimsToJson(d.claims),
        ...(d.sig === undefined ? {} : { sig: d.sig }),
      })),
      packHex: bytesToHex(packBytes),
      packId: packId(packBytes),
    },
    null,
    2,
  )}\n`,
);
console.log(
  `wrote pack vector (${packDeltas.length} deltas, packId ${packId(packBytes).slice(0, 14)}...)`,
);

// --- l0-pack: bytes-target pack round-trip (D12; promised since 0.4, first generated for #19/F1) ---
// Two bytes deltas sharing one mime (the `m` intern) + a raw un-interned `y` payload each, one of
// them signed, one loose string delta alongside. Pins the m/y Ptr records of SPEC-8 §3.
const packBytesDeltas = [
  makeDelta(
    parseClaims({
      timestamp: 6000,
      validFrom: 6000,
      author: "did:key:zAsset",
      pointers: [
        { role: "subject", target: { id: "entity:logo", context: "asset" } },
        { role: "data", target: bytesTarget("image/png", PNG4) },
      ],
    }),
  ),
  signClaims(
    parseClaims({
      timestamp: 6001,
      validFrom: 6001,
      author: keys[1]!.author,
      pointers: [{ role: "icon", target: bytesTarget("image/png", BLOB30) }],
    }),
    keys[1]!.seedHex,
  ),
  makeDelta(
    parseClaims({
      timestamp: 6002,
      validFrom: 5900,
      validUntil: 7000,
      author: "did:key:zAsset",
      pointers: [{ role: "alt", target: "the logo" }],
    }),
  ),
];
const packBytesSet = DeltaSet.from(packBytesDeltas);
const packBytesBytes = packSet(packBytesSet);
writeFileSync(
  resolve(evalDir, "../l0-pack/pack-bytes.json"),
  `${JSON.stringify(
    {
      note: "bytes-target pack round-trip: two bytes deltas sharing one mime (the m intern) with raw y payloads, one signed, one loose string delta (SPEC-8 §3, D12).",
      deltas: packBytesDeltas.map((d) => ({
        claims: claimsToJson(d.claims),
        ...(d.sig === undefined ? {} : { sig: d.sig }),
      })),
      packHex: bytesToHex(packBytesBytes),
      packId: packId(packBytesBytes),
    },
    null,
    2,
  )}\n`,
);
console.log(
  `wrote pack-bytes vector (${packBytesDeltas.length} deltas, packId ${packId(packBytesBytes).slice(0, 14)}...)`,
);

// --- l0-pack: members whose dt does not round-trip (SPEC-8 §3.1, ERRATA-8 P6, issue #249) ---
// The reader rebuilds a member's timestamp as `manifest.t + dt` in f64. Where that sum is not the
// member's timestamp, the packer stores the member loose, hydrated. Only the first claiming
// manifest counts. One near member keeps the dt form, as a control. The journal case of #249 used
// a manifest at 1e20; 1e21 fails the same way, and JSON spells it `1e+21`, not as an integer token
// above 2^53, which some witnesses read differently (Go GUESSES G3, Python G6).
const farAuthor = "did:key:zFar";
const farMember = (timestamp: number, note: string) =>
  makeDelta(
    parseClaims({
      timestamp,
      validFrom: timestamp,
      author: farAuthor,
      pointers: [{ role: "note", target: note }],
    }),
  );
const farManifest = (timestamp: number, members: readonly Delta[], intent: string) =>
  makeDelta(
    makeManifestClaims(
      farAuthor,
      timestamp,
      members.map((m) => m.id),
      { intent },
    ),
  );
const farCases = {
  far: farMember(1765000000000, "a manifest at 1e30"),
  journal: farMember(1, "a manifest at 1e21"),
  overflow: farMember(Number.MAX_VALUE, "dt overflows"),
  firstFar: farMember(1765000000002, "the first claimer is far"),
  near: farMember(1765000000001, "a near manifest"),
};
const farFirst = farManifest(1e25, [farCases.firstFar], "far first claimer");
let farSecondAt = 1765000000700;
let farSecond = farManifest(farSecondAt, [farCases.firstFar], "near second claimer");
while (farSecond.id < farFirst.id) {
  farSecondAt += 1;
  farSecond = farManifest(farSecondAt, [farCases.firstFar], "near second claimer");
}
const farManifests = [
  farManifest(1e30, [farCases.far], "far"),
  farManifest(1e21, [farCases.journal], "journal"),
  farManifest(-Number.MAX_VALUE, [farCases.overflow], "overflow"),
  farFirst,
  farSecond,
  farManifest(1765000000500, [farCases.near], "near"),
];
const farDeltas = [...Object.values(farCases), ...farManifests];
const farSet = DeltaSet.from(farDeltas);
const farBytes = packSet(farSet);
{
  // The generator refuses a vector that does not show the rule.
  const top = decode(farBytes);
  const section = (key: string) =>
    top.t === "map" ? top.v.find(([k]) => k === key)?.[1] : undefined;
  const size = (key: string) => {
    const s = section(key);
    return s?.t === "array" ? s.v.length : -1;
  };
  if (size("envelopes") !== 6 || size("members") !== 1 || size("loose") !== 4)
    throw new Error("pack-far-timestamp: the sections do not show the dt rule");
  if (unpackSet(farBytes).digest() !== farSet.digest())
    throw new Error("pack-far-timestamp: the pack does not unpack to its set");
}
writeFileSync(
  resolve(evalDir, "../l0-pack/pack-far-timestamp.json"),
  `${JSON.stringify(
    {
      note: "members whose dt does not give back their timestamp are stored loose (SPEC-8 §3.1, ERRATA-8 P6): a manifest at 1e30, a manifest at 1e21 over a member at 1, a dt that overflows, and a member whose first claiming manifest (by id) is far while its second is near. One near member keeps the dt form. The pack unpacks to the same set.",
      deltas: farDeltas.map((d) => ({
        claims: claimsToJson(d.claims),
        ...(d.sig === undefined ? {} : { sig: d.sig }),
      })),
      packHex: bytesToHex(farBytes),
      packId: packId(farBytes),
    },
    null,
    2,
  )}\n`,
);
console.log(
  `wrote pack-far-timestamp vector (${farDeltas.length} deltas, packId ${packId(farBytes).slice(0, 14)}...)`,
);

// the fixture ids double as documentation: surface two for sanity
console.log(
  `  d2=${idOf("d2-title-reloaded").slice(0, 12)}… d4=${idOf("d4-negates-d2").slice(0, 12)}…`,
);

// --- l1-eval: parameterized terms — hole(name) bound at fix (SPEC-2 §6, ERRATA-2 E15) ---

const hfx: Record<string, { claims: unknown; id: string }> = {};
const addHfx = (name: string, claims: unknown) => {
  hfx[name] = { claims, id: computeId(parseClaims(claims)) };
};

addHfx(
  "h1-title",
  claim(100, A, [
    { role: "movie", ...subj("movie:matrix", "title") },
    { role: "title", target: "The Matrix" },
  ]),
);
addHfx(
  "h2-rating-low",
  claim(150, A, [
    { role: "movie", ...subj("movie:matrix", "rating") },
    { role: "rating", target: 7.5 },
  ]),
);
addHfx(
  "h3-rating-high",
  claim(200, B, [
    { role: "movie", ...subj("movie:matrix", "rating") },
    { role: "rating", target: 9.2 },
  ]),
);
addHfx(
  "h4-cast-keanu",
  claim(250, A, [
    { role: "movie", ...subj("movie:matrix", "cast") },
    { role: "actor", target: { id: "entity:keanu", context: "filmography" } },
  ]),
);
addHfx(
  "h5-cast-carrie",
  claim(300, A, [
    { role: "movie", ...subj("movie:matrix", "cast") },
    { role: "actor", target: { id: "entity:carrie", context: "filmography" } },
  ]),
);

const holesFixtureSet = DeltaSet.from(
  Object.values(hfx).map((f) => makeDelta(parseClaims(f.claims))),
);

// Each schema body parameterizes a different Const position (E15).
const holeSchemas = [
  {
    name: "ViewAsOf",
    alg: 1,
    body: {
      op: "group",
      key: "byTargetContext",
      in: {
        op: "mask",
        policy: "drop",
        in: {
          op: "select",
          pred: { match: { field: "timestamp", cmp: "lte", const: { hole: "asOf" } } },
          in: "input",
        },
      },
    },
  },
  {
    name: "RatedAtLeast",
    alg: 1,
    body: {
      op: "group",
      key: "byTargetContext",
      in: {
        op: "mask",
        policy: "drop",
        in: {
          op: "select",
          pred: {
            or: [
              { not: { hasPointer: { context: { exact: "rating" } } } },
              { hasPointer: { targetValue: { vcmp: { cmp: "gte", value: { hole: "min" } } } } },
            ],
          },
          in: "input",
        },
      },
    },
  },
  {
    name: "LinkedTo",
    alg: 1,
    body: {
      op: "group",
      key: "byTargetContext",
      in: {
        op: "mask",
        policy: "drop",
        in: {
          op: "select",
          pred: { hasPointer: { targetEntity: { hole: "who" } } },
          in: "input",
        },
      },
    },
  },
];

const holesRegistry = SchemaRegistry.build(
  holeSchemas.map((s) => ({ name: s.name, alg: s.alg, body: parseTerm(s.body) })),
);

const holeCases: Array<{ name: string; spec: string; term: unknown; note?: string }> = [
  {
    name: "asof-150-sees-two",
    spec: "E15 (hole in match const)",
    term: { op: "fix", schema: "ViewAsOf", entity: "movie:matrix", bindings: { asOf: 150 } },
    note: "title + the t=150 rating; later deltas are outside the bound horizon",
  },
  {
    name: "asof-999-sees-all",
    spec: "E15 (same body, different binding, different view)",
    term: { op: "fix", schema: "ViewAsOf", entity: "movie:matrix", bindings: { asOf: 999 } },
  },
  {
    name: "rated-at-least-9",
    spec: "E15 (hole in vcmp value)",
    term: { op: "fix", schema: "RatedAtLeast", entity: "movie:matrix", bindings: { min: 9 } },
    note: "the 7.5 rating drops; non-rating properties pass through",
  },
  {
    name: "rated-at-least-5",
    spec: "E15 (hole in vcmp value)",
    term: { op: "fix", schema: "RatedAtLeast", entity: "movie:matrix", bindings: { min: 5 } },
  },
  {
    name: "cast-member-keanu",
    spec: "E15 (hole in targetEntity)",
    term: {
      op: "fix",
      schema: "LinkedTo",
      entity: "movie:matrix",
      bindings: { who: "entity:keanu" },
    },
    note: "only the edge that also points at the bound entity files",
  },
  {
    name: "cast-member-carrie",
    spec: "E15 (hole in targetEntity)",
    term: {
      op: "fix",
      schema: "LinkedTo",
      entity: "movie:matrix",
      bindings: { who: "entity:carrie" },
    },
  },
];

const holeVectors = holeCases.map(({ name, spec, term, note }) => {
  const parsed = parseTerm(term);
  const result = evalTerm(parsed, holesFixtureSet, 1_000_000_000_000_000, undefined, holesRegistry);
  if (result.sort !== "hview") throw new Error(`${name}: expected an HView result`);
  return {
    name,
    spec,
    ...(note === undefined ? {} : { note }),
    term,
    // The invocation term's content address: same body, different bindings => different hashes
    // (the bodies themselves keep a single hash however they are bound — asserted in unit tests).
    termHash: termHash(parsed),
    expectedCanonicalHex: resultCanonicalHex(result),
  };
});

const holesOut = {
  fixture: {
    note: "one movie with a title, two ratings, two cast edges; holes bind asOf/min/who",
    deltas: Object.entries(hfx).map(([name, f]) => ({ name, id: f.id, claims: f.claims })),
  },
  schemas: holeSchemas,
  cases: holeVectors,
};
writeFileSync(resolve(evalDir, "eval-holes.json"), `${JSON.stringify(holesOut, null, 2)}\n`);
console.log(
  `wrote ${holeVectors.length} hole vectors over ${holesFixtureSet.size} fixture deltas to vectors/l1-eval/eval-holes.json`,
);

// --- l1-eval: the aliased closure + relation signatures (SPEC-9) ---

const AF = `${VOCAB_PREFIX}.alias.fragment`;
const AS = `${VOCAB_PREFIX}.alias.slot`;
const AC = `${VOCAB_PREFIX}.alias.concept`;
const ACONF = `${VOCAB_PREFIX}.alias.confidence`;

const LIB = "did:key:zLibrarian";
const HUM = "did:key:zHuman";
const SLOPPY = "did:key:zSloppy";
const APP_A = "did:key:zAppA";
const APP_B = "did:key:zAppB";

const EMPLOYMENT = "concept:employment";
const WORKER = "concept:employment#worker";
const ORG = "concept:employment#organization";
const RESIDENCE = "concept:residence";
const LOCATION = "concept:residence#location";

const afx: Record<string, { claims: unknown; id: string }> = {};
const addAfx = (name: string, claims: unknown) => {
  afx[name] = { claims, id: computeId(parseClaims(claims)) };
};

// Two employment dialects (SPEC-9 §1's motivating drift), a decoy concept, and a stray edge.
addAfx(
  "a1-employment-ada",
  claim(100, APP_A, [
    { role: "worker", target: { id: "person:ada", context: "employer" } },
    { role: "organization", target: { id: "company:acme", context: "employees" } },
  ]),
);
addAfx(
  "b1-employment-bob",
  claim(200, APP_B, [
    { role: "worker", target: { id: "person:bob", context: "job" } },
    { role: "org", target: { id: "company:initech", context: "staff" } },
  ]),
);
addAfx(
  "b2-address-bob",
  claim(210, APP_B, [
    { role: "resident", target: { id: "person:bob", context: "address" } },
    { role: "place", target: "42 Elm St" },
  ]),
);
addAfx(
  "w1-manager-eve",
  claim(220, APP_A, [
    { role: "worker", target: { id: "person:eve", context: "manager" } },
    { role: "org", target: { id: "company:acme" } },
  ]),
);
addAfx("p1-note", claim(230, APP_B, [{ role: "note", target: "reorg pending" }]));

// Slot declarations (SPEC-9 §2): slots belong to concepts by claim, not by id convention.
const slotDecl = (slot: string, concept: string) => [
  { role: AS, target: { id: slot, context: AC } },
  { role: AC, target: { id: concept, context: `${VOCAB_PREFIX}.alias.slots` } },
];
addAfx("s1-slot-worker", claim(300, HUM, slotDecl(WORKER, EMPLOYMENT)));
addAfx("s2-slot-organization", claim(310, HUM, slotDecl(ORG, EMPLOYMENT)));
addAfx("s3-slot-location", claim(320, HUM, slotDecl(LOCATION, RESIDENCE)));

// Mapping claims (SPEC-9 §3): fragment -> slot, with confidence and provenance.
const mapping = (fragment: string, slot: string, confidence: number) => [
  { role: AF, target: fragment },
  { role: AS, target: { id: slot, context: `${VOCAB_PREFIX}.alias.mappings` } },
  { role: ACONF, target: confidence },
];
addAfx("m1-employer", claim(400, LIB, mapping("employer", ORG, 0.97)));
addAfx("m2-job", claim(410, LIB, mapping("job", ORG, 0.91)));
addAfx("m3-organization", claim(420, LIB, mapping("organization", ORG, 0.93)));
addAfx("m4-org", claim(430, LIB, mapping("org", ORG, 0.9)));
addAfx("m5-employees", claim(440, LIB, mapping("employees", WORKER, 0.95)));
addAfx("m6-staff", claim(450, LIB, mapping("staff", WORKER, 0.88)));
addAfx("m7-manager", claim(460, LIB, mapping("manager", WORKER, 0.55)));
addAfx("m8-address", claim(470, LIB, mapping("address", LOCATION, 0.92)));
// The cross-concept stray: a sloppy author gluing "employer" onto a residence slot.
addAfx("m9-employer-location", claim(480, SLOPPY, mapping("employer", LOCATION, 0.3)));
// One delta, two fragments: the cross-product rule (SPEC-9 §3).
addAfx(
  "m10-personnel-workforce",
  claim(490, LIB, [
    { role: AF, target: "personnel" },
    { role: AF, target: "workforce" },
    { role: AS, target: { id: WORKER, context: `${VOCAB_PREFIX}.alias.mappings` } },
    { role: ACONF, target: 0.85 },
  ]),
);
// A wrong mapping dies by one signed negation (SPEC-9 §3).
addAfx(
  "n1-negates-m7",
  claim(500, HUM, [
    { role: "negates", target: { delta: afx["m7-manager"]!.id } },
    { role: "reason", target: "manager names a different relation" },
  ]),
);

const aliasFixtureSet = DeltaSet.from(
  Object.values(afx).map((f) => makeDelta(parseClaims(f.claims))),
);

const confTrust = {
  hasPointer: { role: { exact: ACONF }, targetValue: { vcmp: { cmp: "gte", value: 0.8 } } },
};
const librarianTrust = { match: { field: "author", cmp: "eq", const: LIB } };

const aliasSchemas = [
  {
    name: "RecallWork",
    alg: 1,
    body: {
      op: "group",
      key: "byTargetContext",
      in: {
        op: "mask",
        policy: "drop",
        in: sel({
          and: [
            { hasPointer: { targetEntity: { var: "root" } } },
            { hasPointer: { context: { aliased: { name: "employer", via: EMPLOYMENT } } } },
          ],
        }),
      },
    },
  },
];
const aliasRegistry = SchemaRegistry.build(
  aliasSchemas.map((s) => ({ name: s.name, alg: s.alg, body: parseTerm(s.body) })),
);

interface AliasCase {
  name: string;
  spec: string;
  term: unknown;
  aliased?: { json: unknown; spec: AliasedSpec };
  note?: string;
}

const mkAliased = (name: string, via?: string, trustJson?: unknown) => {
  const json: Record<string, unknown> = { name };
  if (via !== undefined) json["via"] = via;
  if (trustJson !== undefined) json["trust"] = trustJson;
  const spec: AliasedSpec = {
    name,
    ...(via === undefined ? {} : { via }),
    ...(trustJson === undefined ? {} : { trust: parsePred(trustJson) }),
  };
  return { json: { aliased: json }, spec };
};

const alEmployerVia = mkAliased("employer", EMPLOYMENT);
const alEmployerBare = mkAliased("employer");
const alEmployerConf = mkAliased("employer", undefined, confTrust);
const alEmployeesVia = mkAliased("employees", EMPLOYMENT);
const alEmployeesLib = mkAliased("employees", undefined, librarianTrust);
const alIdentity = mkAliased("quarterly-review");
const alOrgRole = mkAliased("organization", EMPLOYMENT);

const aliasCases: AliasCase[] = [
  {
    name: "closure-via-restricted",
    spec: "SPEC-9 §4.1 (via restricts slots to the named concept)",
    term: sel({ hasPointer: { context: alEmployerVia.json } }),
    aliased: alEmployerVia,
    note: "employer/job converge through employment#organization; the residence stray is excluded by via",
  },
  {
    name: "closure-unrestricted-crosses-concepts",
    spec: "SPEC-9 §4.1 (no via: every slot the name maps to participates)",
    term: sel({ hasPointer: { context: alEmployerBare.json } }),
    aliased: alEmployerBare,
    note: "the sloppy employer->location mapping pulls in address — why via exists",
  },
  {
    name: "closure-trust-confidence-gate",
    spec: "SPEC-9 §4.1 (trust restricts every participant)",
    term: sel({ hasPointer: { context: alEmployerConf.json } }),
    aliased: alEmployerConf,
    note: "confidence >= 0.8 excludes the 0.3 stray without via; same closure as via-restricted, different mechanism",
  },
  {
    name: "closure-negated-mapping-dead",
    spec: "SPEC-9 §3 §4.1 (a wrong mapping dies by one signed negation)",
    term: sel({ hasPointer: { context: alEmployeesVia.json } }),
    aliased: alEmployeesVia,
    note: "manager->worker is negated by human review, so the misfiled manager edge stays out; the cross-product fragments enter",
  },
  {
    name: "closure-trust-excludes-the-negation",
    spec: "SPEC-9 §4.1 (negation chains are walked within the trusted set only — mask(trust) parity)",
    term: sel({ hasPointer: { context: alEmployeesLib.json } }),
    aliased: alEmployeesLib,
    note: "trusting only the librarian excludes the human's negation, so manager revives and the misfiled edge matches",
  },
  {
    name: "closure-identity",
    spec: "SPEC-9 §4.1 (the name is always in its own closure)",
    term: sel({ hasPointer: { context: alIdentity.json } }),
    aliased: alIdentity,
    note: "no mappings: degrades to exact(name); nothing in the fixture uses it",
  },
  {
    name: "closure-role-position",
    spec: "SPEC-9 §3 §4 (fragments are position-blind; the StrMatch position decides what is matched)",
    term: sel({ hasPointer: { role: alOrgRole.json } }),
    aliased: alOrgRole,
    note: "organization/org are role fragments of the same slot; matched in role position here",
  },
];

const aliasVectors = aliasCases.map(({ name, spec, term, aliased, note }) => {
  const parsed = parseTerm(term);
  const result = evalTerm(parsed, aliasFixtureSet, 1_000_000_000_000_000);
  if (result.sort !== "dset") throw new Error(`${name}: expected a DSet result`);
  return {
    name,
    spec,
    ...(note === undefined ? {} : { note }),
    term,
    termHash: termHash(parsed),
    ...(aliased === undefined
      ? {}
      : { expectedClosure: aliasClosure(aliasFixtureSet, aliased.spec) }),
    expected: { ids: result.set.ids() },
    expectedCanonicalHex: resultCanonicalHex(result),
  };
});

// Root-anchored recall: the closure matches across dialects; output keeps the target's own
// vocabulary (matching, never renaming — SPEC-9 §4.1).
const recallCases = [
  {
    name: "recall-bob-keeps-bobs-vocabulary",
    root: "person:bob",
    note: "bob's employment files under HIS dialect's name: job",
  },
  {
    name: "recall-ada-keeps-adas-vocabulary",
    root: "person:ada",
    note: "ada's employment files under employer",
  },
].map(({ name, root, note }) => {
  const term = { op: "fix", schema: "RecallWork", entity: root };
  const parsed = parseTerm(term);
  const result = evalTerm(parsed, aliasFixtureSet, 1_000_000_000_000_000, undefined, aliasRegistry);
  if (result.sort !== "hview") throw new Error(`${name}: expected an HView result`);
  const props: Record<string, string[]> = {};
  for (const [prop, entries] of [...result.hview.props.entries()].sort(([a], [b]) =>
    a < b ? -1 : 1,
  )) {
    props[prop] = entries.map((e) => e.delta.id);
  }
  return {
    name,
    spec: "SPEC-9 §4.1 (matching, never renaming) + §7",
    note,
    term,
    termHash: termHash(parsed),
    expected: { id: result.hview.id, props },
    expectedCanonicalHex: resultCanonicalHex(result),
  };
});

// Relation signatures (SPEC-9 §5).
const signatureCases = [
  { name: "sig-two-contexted-pairs", delta: "a1-employment-ada" },
  { name: "sig-contextless-pointer", delta: "w1-manager-eve" },
  { name: "sig-mapping-delta", delta: "m1-employer" },
  { name: "sig-no-entity-pointers", delta: "p1-note" },
].map(({ name, delta }) => {
  const d = makeDelta(parseClaims(afx[delta]!.claims));
  return {
    name,
    delta,
    signature: relationSignature(d),
    canonicalHex: relationSignatureCanonicalHex(d),
  };
});

const aliasOut = {
  fixture: {
    note: "two employment dialects, a decoy residence concept, mappings (one negated, one sloppy cross-concept stray, one two-fragment cross product), slot declarations",
    deltas: Object.entries(afx).map(([name, f]) => ({ name, id: f.id, claims: f.claims })),
  },
  schemas: aliasSchemas,
  cases: [...aliasVectors, ...recallCases],
  signatures: signatureCases,
};
writeFileSync(resolve(evalDir, "eval-aliased.json"), `${JSON.stringify(aliasOut, null, 2)}\n`);
console.log(
  `wrote ${aliasOut.cases.length} aliased vectors + ${signatureCases.length} signatures over ${aliasFixtureSet.size} fixture deltas to vectors/l1-eval/eval-aliased.json`,
);

// --- l1-eval: reflective predicates (SPEC-2 §3.1, ERRATA-2 E16) ---

// The village ACL: Alice operates; grants make Bob and Carol negation-worthy; Carol's grant is
// revoked; Dave was never granted. The trusted set is a VIEW over these deltas, always current.
const D = "did:key:zDave";
const vfx: Record<string, { claims: unknown; id: string }> = {};
const addVfx = (name: string, claims: unknown) => {
  vfx[name] = { claims, id: computeId(parseClaims(claims)) };
};

addVfx(
  "g1-grant-bob",
  claim(100, A, [
    { role: "grant", ...subj("acl:village", "grants") },
    { role: "grantee", target: B },
  ]),
);
addVfx(
  "g2-grant-carol",
  claim(110, A, [
    { role: "grant", ...subj("acl:village", "grants") },
    { role: "grantee", target: C },
  ]),
);
addVfx(
  "rv1-revoke-carol",
  claim(200, A, [{ role: "negates", target: { delta: vfx["g2-grant-carol"]!.id } }]),
);
addVfx(
  "c1-color-blue",
  claim(300, A, [
    { role: "subject", ...subj("topic:sky", "color") },
    { role: "value", target: "blue" },
  ]),
);
addVfx(
  "c2-color-green",
  claim(310, D, [
    { role: "subject", ...subj("topic:sky", "color") },
    { role: "value", target: "green" },
  ]),
);
addVfx(
  "n1-bob-negates-c1",
  claim(400, B, [{ role: "negates", target: { delta: vfx["c1-color-blue"]!.id } }]),
);
addVfx(
  "n2-carol-negates-c2",
  claim(410, C, [{ role: "negates", target: { delta: vfx["c2-color-green"]!.id } }]),
);
addVfx(
  "n3-dave-negates-c2",
  claim(420, D, [{ role: "negates", target: { delta: vfx["c2-color-green"]!.id } }]),
);
addVfx("e1-endorse-bob", claim(500, B, [{ role: "member", ...subj("club:endorsed", "members") }]));
addVfx("e2-endorse-dave", claim(510, D, [{ role: "member", ...subj("club:endorsed", "members") }]));

const reflectiveFixtureSet = DeltaSet.from(
  Object.values(vfx).map((f) => makeDelta(parseClaims(f.claims))),
);

// Surviving, operator-rooted grants: Alice's deltas, negation chains walked among them (rv1
// revokes g2), then the grant edges — the sub-view every trust surface below shares.
const grantView = {
  op: "select",
  pred: { hasPointer: { role: { exact: "grant" }, targetEntity: "acl:village" } },
  in: { op: "mask", policy: "drop", in: sel({ match: { field: "author", cmp: "eq", const: A } }) },
};
const trustedGrantees = {
  inView: { term: grantView, field: "author", extract: { role: "grantee" } },
};

const reflectiveCases: Array<{ name: string; spec: string; term: unknown; note?: string }> = [
  {
    name: "reflective-roster-select",
    spec: "SPEC-2 §3.1 (aggregator admission as a view)",
    term: sel(trustedGrantees),
    note: "admits deltas authored by CURRENT grantees: Bob's only — Carol is revoked, Dave was never granted",
  },
  {
    name: "reflective-trust-mask",
    spec: "SPEC-2 §3.1 + §4.3 (the heckler's veto, closed)",
    term: { op: "mask", policy: { trust: trustedGrantees }, in: "input" },
    note: "Bob's negation suppresses c1; Carol's (revoked) and Dave's (never granted) do not — c2 survives; rv1 is Alice's own and Alice is no grantee, so g2 survives the OUTER mask while the sub-view already dropped it",
  },
  {
    name: "reflective-as-of-before-revocation",
    spec: "SPEC-2 §3.1 (the roster time-travels with the store)",
    term: {
      op: "mask",
      policy: {
        trust: {
          inView: {
            term: {
              op: "select",
              pred: { hasPointer: { role: { exact: "grant" }, targetEntity: "acl:village" } },
              in: {
                op: "mask",
                policy: "drop",
                in: sel({ match: { field: "timestamp", cmp: "lte", const: 150 } }),
              },
            },
            field: "author",
            extract: { role: "grantee" },
          },
        },
      },
      in: "input",
    },
    note: "the sub-view is time-filtered to before the revocation, so Carol still holds standing: her negation counts and c2 is suppressed too",
  },
  {
    name: "reflective-extract-author",
    spec: "SPEC-2 §3.1 (extract by delta facet)",
    term: sel({
      inView: {
        term: sel({ hasPointer: { targetEntity: "club:endorsed" } }),
        field: "author",
        extract: { field: "author" },
      },
    }),
    note: "anyone who endorsed may speak: Bob's and Dave's deltas are admitted",
  },
  {
    name: "reflective-id-membership-equals-mask",
    spec: "SPEC-2 §3.1 (id-extract membership reproduces the sub-view exactly)",
    term: sel({
      inView: {
        term: { op: "mask", policy: "drop", in: "input" },
        field: "id",
        extract: { field: "id" },
      },
    }),
    note: "select-by-membership-in-a-view is the view: identical ids to mask(drop, input)",
  },
];

const reflectiveVectors = reflectiveCases.map(({ name, spec, term, note }) => {
  const parsed = parseTerm(term);
  const result = evalTerm(parsed, reflectiveFixtureSet, 1_000_000_000_000_000);
  if (result.sort !== "dset") throw new Error(`${name}: expected a DSet result`);
  return {
    name,
    spec,
    ...(note === undefined ? {} : { note }),
    term,
    expected: { ids: result.set.ids() },
    expectedCanonicalHex: resultCanonicalHex(result),
  };
});

const reflectiveOut = {
  fixture: {
    note: "operator-rooted grants (one revoked), color claims, negations by granted/revoked/never-granted authors, endorsement edges",
    deltas: Object.entries(vfx).map(([name, f]) => ({ name, id: f.id, claims: f.claims })),
  },
  cases: reflectiveVectors,
};
writeFileSync(
  resolve(evalDir, "eval-reflective.json"),
  `${JSON.stringify(reflectiveOut, null, 2)}\n`,
);
console.log(
  `wrote ${reflectiveVectors.length} reflective vectors over ${reflectiveFixtureSet.size} fixture deltas to vectors/l1-eval/eval-reflective.json`,
);

// --- l1-eval: all(distinct) — opt-in value-dedup at the resolve boundary (R9, issue #33) ---------
// Order first, keep the first occurrence of each distinct value; equality is the resolved View's
// canonical CBOR bytes (the same equality `conflicts` dedups by). Default off: the control case
// pins that plain `all` is byte-identical to its pre-R9 behavior.
const dfx: Record<string, { claims: unknown; id: string }> = {};
const addDfx = (name: string, claims: unknown) => {
  dfx[name] = { claims, id: computeId(parseClaims(claims)) };
};
const poster = (ctx: string) => subj("media:poster", ctx);
addDfx(
  "tag-scifi-c",
  claim(120, C, [
    { role: "subject", ...poster("tag") },
    { role: "value", target: "scifi" },
  ]),
);
addDfx(
  "tag-action-b",
  claim(200, B, [
    { role: "subject", ...poster("tag") },
    { role: "value", target: "action" },
  ]),
);
addDfx(
  "tag-anime-a",
  claim(300, A, [
    { role: "subject", ...poster("tag") },
    { role: "value", target: "anime" },
  ]),
);
addDfx(
  "tag-scifi-b",
  claim(350, B, [
    { role: "subject", ...poster("tag") },
    { role: "value", target: "scifi" },
  ]),
);
addDfx(
  "year-a",
  claim(100, A, [
    { role: "subject", ...poster("year") },
    { role: "value", target: 1999 },
  ]),
);
addDfx(
  "year-b",
  claim(210, B, [
    { role: "subject", ...poster("year") },
    { role: "value", target: 1999 },
  ]),
);
addDfx(
  "size-large-c",
  claim(700, C, [
    { role: "subject", ...poster("size") },
    { role: "value", target: "large" },
  ]),
);
addDfx(
  "size-3-a",
  claim(710, A, [
    { role: "subject", ...poster("size") },
    { role: "value", target: 3 },
  ]),
);
addDfx(
  "size-3-b",
  claim(720, B, [
    { role: "subject", ...poster("size") },
    { role: "value", target: 3 },
  ]),
);
addDfx(
  "icon-png-a",
  claim(400, A, [
    { role: "subject", ...poster("icon") },
    { role: "icon", target: { mime: "image/png", value: "iVBORw0KGgo" } },
  ]),
);
addDfx(
  "icon-png-b",
  claim(410, B, [
    { role: "subject", ...poster("icon") },
    { role: "icon", target: { mime: "image/png", value: "iVBORw0KGgo" } },
  ]),
);
addDfx(
  "icon-wasm-c",
  claim(420, C, [
    { role: "subject", ...poster("icon") },
    { role: "icon", target: { mime: "application/wasm", value: "iVBORw0KGgo" } },
  ]),
);

const distinctFixtureSet = DeltaSet.from(
  Object.values(dfx).map((f) => makeDelta(parseClaims(f.claims))),
);
const distinctSchemas = [
  { name: "PosterRaw", alg: 1, body: { op: "group", key: "byTargetContext", in: "input" } },
];
const distinctRegistry = SchemaRegistry.build(
  distinctSchemas.map((s) => ({ name: s.name, alg: s.alg, body: parseTerm(s.body) })),
  [],
);
const asc = { byTimestamp: "asc" };
const desc = { byTimestamp: "desc" };
const allOf = (order: unknown, distinct?: true) => ({
  all: { order, ...(distinct === undefined ? {} : { distinct }) },
});
const dRes = (props: Record<string, unknown>) => ({
  op: "resolve",
  schema: { props, default: allOf(asc) },
  in: { op: "fix", schema: "PosterRaw", entity: "media:poster" },
});

const distinctCases: Array<{ name: string; spec: string; term: unknown; note?: string }> = [
  {
    name: "all-without-distinct-control",
    spec: "SPEC-5 §3 (default off: plain `all` keeps every claim, duplicates included — pre-R9 behavior byte-identical)",
    note: "tag asc = [scifi, action, anime, scifi]",
    term: dRes({}),
  },
  {
    name: "all-distinct-asc",
    spec: "SPEC-5 §3 / R9 (order first, first occurrence survives)",
    note: "tag asc dedups to [scifi, action, anime]",
    term: dRes({ tag: allOf(asc, true) }),
  },
  {
    name: "all-distinct-desc-representative-order",
    spec: "SPEC-5 §3 / R9 (the array order is first-occurrence order, so asc and desc legitimately differ)",
    note: "tag desc = scifi(350), anime(300), action(200), scifi(120) → [scifi, anime, action]",
    term: dRes({ tag: allOf(desc, true) }),
  },
  {
    name: "distinct-numeric-collapse",
    spec: "SPEC-5 §3 / R9 (equality is canonical bytes: one number type, two authors' 1999 collapse)",
    note: "year = [1999]",
    term: dRes({ year: allOf(asc, true) }),
  },
  {
    name: "distinct-mixed-types-never-collide",
    spec: "SPEC-5 §3 / R9 + SPEC-2 §3 (type rank is in the bytes)",
    note: 'size asc = large(700), 3(710), 3(720) → ["large", 3]',
    term: dRes({ size: allOf(asc, true) }),
  },
  {
    name: "distinct-bytes-leaves",
    spec: "SPEC-5 §3 / R9 + D12 (bytes leaves dedup by (mime, bytes) jointly; same bytes under a different mime stay distinct)",
    note: "icon = [png leaf, wasm leaf] — the duplicate png (two authors) collapses",
    term: dRes({ icon: allOf(asc, true) }),
  },
  {
    name: "distinct-composes-with-absentAs",
    spec: "SPEC-5 §3 / R9 (absentAs(then: all-distinct) fires on the empty property)",
    note: 'ghost = "none"',
    term: dRes({ ghost: { absentAs: { const: "none", then: allOf(asc, true) } } }),
  },
];

const distinctVectors = distinctCases.map(({ name, spec, term, note }) => {
  const result = evalTerm(
    parseTerm(term),
    distinctFixtureSet,
    1_000_000_000_000_000,
    undefined,
    distinctRegistry,
  );
  if (result.sort !== "view") throw new Error(`${name}: expected a View result`);
  return {
    name,
    spec,
    ...(note === undefined ? {} : { note }),
    term,
    // The first expectedView to carry a bytes leaf: rendered per SPEC-5 §5 (value as base64url).
    // The canonical hex stays the byte-normative check; this rendering is for inspection and
    // structural comparison in tests.
    expectedView: viewToJson(result.view),
    expectedCanonicalHex: resultCanonicalHex(result),
  };
});

// R9's boundary discipline, verified-to-reject at generation like every reject.
const distinctRejects: Array<{ name: string; spec: string; reason: string; term: unknown }> = [
  {
    name: "distinct-false-rejected",
    spec: "SPEC-5 §3 / R9 (literal true only — one spelling per meaning)",
    reason:
      "`distinct: false` is not a synonym for omitted; a schema has exactly one spelling per meaning, so hashing needs no normalization rule",
    term: dRes({ tag: { all: { order: asc, distinct: false } } }),
  },
  {
    name: "distinct-nonboolean-rejected",
    spec: "SPEC-5 §3 / R9",
    reason: "`distinct` takes the literal true, never a truthy stand-in",
    term: dRes({ tag: { all: { order: asc, distinct: "yes" } } }),
  },
  {
    name: "pick-distinct-unknown-key-rejected",
    spec: "SPEC-2 §8 / issue #25 (closed records: `distinct` exists on `all` only)",
    reason:
      "pick collapses to one value; `distinct` is an unknown key on its closed record and fails closed",
    term: dRes({ tag: { pick: { order: desc, distinct: true } } }),
  },
];
for (const r of distinctRejects) {
  let rejected = false;
  try {
    evalTerm(
      parseTerm(r.term),
      distinctFixtureSet,
      1_000_000_000_000_000,
      undefined,
      distinctRegistry,
    );
  } catch {
    rejected = true;
  }
  if (!rejected) {
    throw new Error(`distinct reject "${r.name}" was accepted; R9 boundary discipline is violated`);
  }
}

const distinctOut = {
  note: "all(order, distinct: true) — opt-in value-dedup at the resolve boundary (SPEC-5 §3/§7, ERRATA-5 R9, issue #33; designed in NOTE-13 §4). Order first, first occurrence survives; equality is the resolved View's canonical CBOR bytes. `rejects` pin the literal-true rule and the closed-record boundary.",
  fixture: {
    note: "media:poster — duplicate tags across authors, numerically equal years, mixed-type sizes, and bytes icons (duplicate (mime,bytes) pair + same bytes under a different mime)",
    deltas: Object.entries(dfx).map(([name, f]) => ({ name, id: f.id, claims: f.claims })),
  },
  schemas: distinctSchemas,
  cases: distinctVectors,
  rejects: distinctRejects,
};
writeFileSync(resolve(evalDir, "eval-distinct.json"), `${JSON.stringify(distinctOut, null, 2)}\n`);
console.log(
  `wrote ${distinctVectors.length} distinct vectors + ${distinctRejects.length} rejects to vectors/l1-eval/eval-distinct.json`,
);

// --- l1-eval: resolve over bytes candidates (D12, 0.4) — the family the vectors README promised -
// vectors/README.md documented eval-bytes.json ("pick yielding a bytes View leaf, conflicts over
// identical-vs-differing (mime, bytes), merge folding past bytes while count counts them") but the
// file never existed — the behavior was pinned only by per-witness unit tests. Issue #34 territory:
// shared truth or it didn't happen.
const bfx: Record<string, { claims: unknown; id: string }> = {};
const addBfx = (name: string, claims: unknown) => {
  bfx[name] = { claims, id: computeId(parseClaims(claims)) };
};
const logo = (ctx: string) => subj("media:logo", ctx);
const pngX = { mime: "image/png", value: "iVBORw0KGgo" };
const wasmX = { mime: "application/wasm", value: "iVBORw0KGgo" };
addBfx(
  "icon-png-a",
  claim(100, A, [
    { role: "subject", ...logo("icon") },
    { role: "icon", target: pngX },
  ]),
);
addBfx(
  "icon-png-b",
  claim(200, B, [
    { role: "subject", ...logo("icon") },
    { role: "icon", target: pngX },
  ]),
);
addBfx(
  "icon-wasm-c",
  claim(300, C, [
    { role: "subject", ...logo("icon") },
    { role: "icon", target: wasmX },
  ]),
);
addBfx(
  "weight-2-a",
  claim(400, A, [
    { role: "subject", ...logo("weight") },
    { role: "value", target: 2 },
  ]),
);
addBfx(
  "weight-3-b",
  claim(410, B, [
    { role: "subject", ...logo("weight") },
    { role: "value", target: 3 },
  ]),
);
addBfx(
  "weight-bytes-c",
  claim(420, C, [
    { role: "subject", ...logo("weight") },
    { role: "value", target: pngX },
  ]),
);
addBfx(
  "stamp-png-a",
  claim(500, A, [
    { role: "subject", ...logo("stamp") },
    { role: "stamp", target: pngX },
  ]),
);
addBfx(
  "stamp-png-b",
  claim(510, B, [
    { role: "subject", ...logo("stamp") },
    { role: "stamp", target: pngX },
  ]),
);

const bytesFixtureSet = DeltaSet.from(
  Object.values(bfx).map((f) => makeDelta(parseClaims(f.claims))),
);
const bytesSchemas = [
  { name: "LogoRaw", alg: 1, body: { op: "group", key: "byTargetContext", in: "input" } },
];
const bytesRegistry = SchemaRegistry.build(
  bytesSchemas.map((s) => ({ name: s.name, alg: s.alg, body: parseTerm(s.body) })),
  [],
);
const bRes = (props: Record<string, unknown>) => ({
  op: "resolve",
  // default merge(count) keeps the untested properties small in every expectedView
  schema: { props, default: { merge: "count" } },
  in: { op: "fix", schema: "LogoRaw", entity: "media:logo" },
});

const bytesCases: Array<{
  name: string;
  spec: string;
  term: unknown;
  note?: string;
  leafProp?: string;
}> = [
  {
    name: "pick-yields-bytes-leaf",
    spec: "SPEC-5 §2.1/§5 + D12 (a bytes target renders as the { mime, value } View leaf; its canonical CBOR is exactly the target's)",
    note: "icon pick byTimestamp desc → C's wasm leaf; leafCanonicalHex pins the leaf bytes themselves",
    term: bRes({ icon: { pick: { order: { byTimestamp: "desc" } } } }),
    leafProp: "icon",
  },
  {
    name: "conflicts-identical-pair-is-quiet",
    spec: "SPEC-5 §3 (conflicts dedups by the View's canonical hex: two authors asserting identical (mime, bytes) raise no conflict)",
    note: "stamp: png-X by A and B → one distinct value → absent",
    term: bRes({ stamp: { conflicts: { order: { byTimestamp: "asc" } } } }),
  },
  {
    name: "conflicts-differing-mime-fires",
    spec: "SPEC-5 §3 + D12 (same bytes under a different mime is a different claim → a real conflict)",
    note: "icon: png-X (×2, dedups) vs wasm-X → two distinct leaves",
    term: bRes({ icon: { conflicts: { order: { byTimestamp: "asc" } } } }),
  },
  {
    name: "merge-sum-transparent-to-bytes",
    spec: "SPEC-5 §3 (bytes are transparent to merge folds: sum sees only the numeric candidates)",
    note: "weight: 2 + 3 = 5; the bytes candidate is skipped, not an error",
    term: bRes({ weight: { merge: "sum" } }),
  },
  {
    name: "merge-count-counts-bytes",
    spec: "SPEC-5 §3 (count counts all surviving entries regardless of type — bytes included)",
    note: "weight: 3 entries",
    term: bRes({ weight: { merge: "count" } }),
  },
  {
    name: "all-bytes-leaves-ordered",
    spec: "SPEC-5 §3 (bytes are full participants in all: ordering is by entry metadata, never by comparing byte values)",
    note: "icon asc → [png-X(A), png-X(B), wasm-X(C)]",
    term: bRes({ icon: { all: { order: { byTimestamp: "asc" } } } }),
  },
];

const bytesVectors = bytesCases.map(({ name, spec, term, note, leafProp }) => {
  const result = evalTerm(
    parseTerm(term),
    bytesFixtureSet,
    1_000_000_000_000_000,
    undefined,
    bytesRegistry,
  );
  if (result.sort !== "view") throw new Error(`${name}: expected a View result`);
  const extra: Record<string, unknown> = {};
  if (leafProp !== undefined) {
    const leaf = (result.view as Record<string, View>)[leafProp];
    if (leaf === undefined) throw new Error(`${name}: leaf property ${leafProp} is absent`);
    extra["leafProp"] = leafProp;
    extra["leafCanonicalHex"] = viewCanonicalHex(leaf);
  }
  return {
    name,
    spec,
    ...(note === undefined ? {} : { note }),
    term,
    ...extra,
    expectedView: viewToJson(result.view),
    expectedCanonicalHex: resultCanonicalHex(result),
  };
});

const evalBytesOut = {
  note: "Resolution over bytes candidates (SPEC-5 §2.1/§3/§5, D12): pick yields the bytes View leaf (leafCanonicalHex pins the leaf's own canonical CBOR — identical to the target's), conflicts dedups by canonical hex so identical (mime, bytes) pairs are quiet while a differing mime fires, and merge folds are bytes-transparent except count. Promised by vectors/README.md since 0.4; shared truth as of issue #34.",
  fixture: {
    note: "media:logo — an icon under two mimes (same payload), a numeric weight property with a bytes interloper, and a stamp asserted identically by two authors",
    deltas: Object.entries(bfx).map(([name, f]) => ({ name, id: f.id, claims: f.claims })),
  },
  schemas: bytesSchemas,
  cases: bytesVectors,
};
writeFileSync(resolve(evalDir, "eval-bytes.json"), `${JSON.stringify(evalBytesOut, null, 2)}\n`);
console.log(
  `wrote ${bytesVectors.length} bytes-resolve vectors to vectors/l1-eval/eval-bytes.json`,
);

// SPEC-2 §8: parser diagnostics are portable even though their human messages are not (#39).
// Each case isolates one fault, so no tie-breaking rule between simultaneous faults is implied.
const parseErrorCases = [
  {
    name: "unknown-term-op",
    parse: "term",
    input: { op: "futureOperator", in: "input" },
    error: { kind: "unknown-op", path: "/op" },
  },
  {
    name: "missing-term-op",
    parse: "term",
    input: { in: "input" },
    error: { kind: "unknown-op", path: "/op" },
  },
  {
    name: "removed-difference-op",
    parse: "term",
    input: { op: "difference", of: "input", without: "input" },
    error: { kind: "unknown-op", path: "/op" },
  },
  {
    name: "removed-op-under-a-valid-actsfor-select",
    parse: "term",
    input: {
      op: "select",
      pred: {
        actsFor: { root: "ed25519:" + "0".repeat(64), policy: { kind: "exact", scope: "s" } },
      },
      in: { op: "difference", of: "input", without: "input" },
    },
    error: { kind: "unknown-op", path: "/in/op" },
  },
  {
    name: "unknown-nested-term-op",
    parse: "term",
    input: { op: "union", left: "input", right: { op: "futureOperator" } },
    error: { kind: "unknown-op", path: "/right/op" },
  },
  {
    name: "unknown-term-key",
    parse: "term",
    input: { op: "select", pred: "true", in: "input", "a/b~c": true },
    error: { kind: "unknown-key", path: "/a~1b~0c" },
  },
  {
    name: "unknown-nested-pred-key",
    parse: "term",
    input: {
      op: "select",
      pred: { match: { field: "author", cmp: "eq", const: "a", nope: true } },
      in: "input",
    },
    error: { kind: "unknown-key", path: "/pred/match/nope" },
  },
  {
    name: "unknown-pred-key",
    parse: "pred",
    input: { match: { field: "author", cmp: "eq", const: "a", nope: true } },
    error: { kind: "unknown-key", path: "/match/nope" },
  },
  {
    name: "unknown-schema-policy-key",
    parse: "term",
    input: {
      op: "resolve",
      schema: {
        props: {},
        default: { pick: { order: "lexById", extra: true } },
      },
      in: "input",
    },
    error: { kind: "unknown-key", path: "/schema/default/pick/extra" },
  },
  {
    name: "unknown-pointer-match-key",
    parse: "pred",
    input: { hasPointer: { role: { exact: "r", extra: true } } },
    error: { kind: "unknown-key", path: "/hasPointer/role/extra" },
  },
  {
    name: "unknown-mask-trust-key",
    parse: "term",
    input: {
      op: "mask",
      policy: { trust: { match: { field: "author", cmp: "eq", const: "a", extra: true } } },
      in: "input",
    },
    error: { kind: "unknown-key", path: "/policy/trust/match/extra" },
  },
  {
    name: "unknown-expand-role-trust-key",
    parse: "term",
    input: {
      op: "expand",
      role: {
        aliased: {
          name: "r",
          trust: { match: { field: "author", cmp: "eq", const: "a", extra: true } },
        },
      },
      schema: "S",
      in: "input",
    },
    error: { kind: "unknown-key", path: "/role/aliased/trust/match/extra" },
  },
  {
    name: "unknown-schema-property-policy-key",
    parse: "term",
    input: {
      op: "resolve",
      schema: {
        props: { title: { pick: { order: "lexById", extra: true } } },
        default: { pick: { order: "lexById" } },
      },
      in: "input",
    },
    error: { kind: "unknown-key", path: "/schema/props/title/pick/extra" },
  },
  {
    name: "removed-group-const-key",
    parse: "term",
    input: { op: "group", key: { const: "x" }, in: "input" },
    error: { kind: "unknown-key", path: "/key/const" },
  },
  {
    name: "removed-group-const-key-wins-over-another-field",
    parse: "term",
    input: { op: "group", key: { a: 0, const: "p" }, in: "input" },
    error: { kind: "unknown-key", path: "/key/const" },
  },
  {
    name: "unknown-group-key-field",
    parse: "term",
    input: { op: "group", key: { extra: true }, in: "input" },
    error: { kind: "unknown-key", path: "/key/extra" },
  },
  {
    name: "removed-group-const-key-under-a-valid-actsfor-reading",
    parse: "term",
    input: {
      op: "resolve",
      schema: {
        props: {},
        default: {
          pick: {
            order: {
              byPred: {
                pred: {
                  actsFor: {
                    root: "ed25519:" + "0".repeat(64),
                    policy: { kind: "exact", scope: "s" },
                  },
                },
                then: "lexById",
              },
            },
          },
        },
      },
      in: { op: "group", key: { const: "p" }, in: "input" },
    },
    error: { kind: "unknown-key", path: "/in/key/const" },
  },
  {
    name: "unknown-inview-extract-key",
    parse: "pred",
    input: { inView: { term: "input", field: "id", extract: { field: "id", extra: true } } },
    error: { kind: "unknown-key", path: "/inView/extract/extra" },
  },
  {
    name: "ambiguous-pred-arms",
    parse: "pred",
    input: { and: ["true", "false"], not: "true" },
    error: { kind: "invalid-shape", path: "" },
  },
  {
    name: "missing-term-pred",
    parse: "term",
    input: { op: "select", in: "input" },
    error: { kind: "invalid-shape", path: "" },
  },
  {
    name: "repeated-primitive-does-not-mislocate-right",
    parse: "term",
    input: {
      op: "union",
      left: {
        op: "select",
        pred: { match: { field: "id", cmp: "eq", const: "x" } },
        in: "input",
      },
      right: "x",
    },
    error: { kind: "invalid-shape", paths: ["", "/right"] },
  },
  {
    name: "repeated-primitive-does-not-mislocate-in",
    parse: "term",
    input: {
      op: "select",
      pred: { match: { field: "timestamp", cmp: "eq", const: 3 } },
      in: 3,
    },
    error: { kind: "invalid-shape", paths: ["", "/in"] },
  },
] as const;

for (const test of parseErrorCases) {
  try {
    if (test.parse === "term") parseTerm(test.input);
    else parsePred(test.input);
    throw new Error(`${test.name}: parsed but must reject`);
  } catch (error) {
    if (!(error instanceof ParseError)) throw error;
    const paths: readonly string[] = "path" in test.error ? [test.error.path] : test.error.paths;
    if (error.kind !== test.error.kind || !paths.includes(error.path)) {
      throw new Error(
        `${test.name}: expected ${JSON.stringify(test.error)}, got ${error.kind} ${error.path}`,
      );
    }
  }
}
writeFileSync(
  resolve(evalDir, "eval-parse-errors.json"),
  `${JSON.stringify({ note: "SPEC-2 §8 (#39). Kind and JSON Pointer are normative; human messages are not.", cases: parseErrorCases }, null, 2)}\n`,
);

// --- vNext time: signed intervals and per-property ordering (SPEC-1 §6, SPEC-2 §5, SPEC-5 §3) ---
const timeClaims = (
  timestamp: number,
  validFrom: number,
  validUntil: number | undefined,
  author: string,
  value: string,
) => ({
  timestamp,
  validFrom,
  ...(validUntil === undefined ? {} : { validUntil }),
  author,
  pointers: [
    { role: "subject", target: { id: "entity:time", context: "value" } },
    { role: "payload", target: value },
  ],
});
const timeFx: Record<string, ReturnType<typeof makeDelta>> = {};
const addTime = (name: string, claims: unknown) => {
  timeFx[name] = makeDelta(parseClaims(claims));
};
addTime("fact-later", timeClaims(100, 200, 300, "author:a", "fact-later"));
addTime("statement-later", timeClaims(150, 100, undefined, "author:b", "statement-later"));
addTime("validity-tie", timeClaims(90, 200, undefined, "author:c", "validity-tie"));
addTime("creation-tie", timeClaims(150, 100, undefined, "author:d", "creation-tie"));
addTime("bounded-negation", {
  timestamp: 160,
  validFrom: 260,
  validUntil: 280,
  author: "author:a",
  pointers: [{ role: "negates", target: { delta: timeFx["fact-later"]!.id } }],
});
const timeMasked = { op: "mask", policy: "drop", in: "input" };
const timeFactOnly = {
  op: "select",
  pred: { match: { field: "id", cmp: "eq", const: timeFx["fact-later"]!.id } },
  in: timeMasked,
};
const TIME_ROOT = "entity:time";
const timeOrderTerm = (order: unknown) => ({
  op: "resolve",
  schema: { props: { value: { pick: { order } } }, default: { all: { order: "lexById" } } },
  in: { op: "group", key: "byTargetContext", in: "input" },
});
const timeCases = [
  ...[199, 200, 201, 299, 300, 301].map((now) => ({
    name: `plain-interval-${now}`,
    now,
    input: ["fact-later"],
    term: timeFactOnly,
  })),
  ...[279, 280, 281].map((now) => ({
    name: `bounded-negation-${now}`,
    now,
    input: ["fact-later", "bounded-negation"],
    term: timeFactOnly,
  })),
  // A grouped case names its root (issue #260): `group` needs one (ERRATA-2 E9).
  {
    name: "creation-order",
    now: 225,
    root: TIME_ROOT,
    input: ["fact-later", "statement-later"],
    term: timeOrderTerm({ byTimestamp: "desc" }),
  },
  {
    name: "validity-order",
    now: 225,
    root: TIME_ROOT,
    input: ["fact-later", "statement-later"],
    term: timeOrderTerm({ byValidFrom: "desc" }),
  },
  {
    name: "creation-order-id-tie",
    now: 225,
    root: TIME_ROOT,
    input: ["statement-later", "creation-tie"],
    term: timeOrderTerm({ byTimestamp: "desc" }),
  },
  {
    name: "validity-order-id-tie",
    now: 225,
    root: TIME_ROOT,
    input: ["fact-later", "validity-tie"],
    term: timeOrderTerm({ byValidFrom: "desc" }),
  },
] as const;
const timeVectors = timeCases.map((c) => {
  const input = DeltaSet.from(c.input.map((name) => timeFx[name]!));
  const root = "root" in c ? c.root : undefined;
  const result = evalTerm(parseTerm(c.term), input, c.now, root);
  return {
    name: c.name,
    now: c.now,
    ...(root === undefined ? {} : { root }),
    input: c.input,
    term: c.term,
    expectedCanonicalHex: resultCanonicalHex(result),
    ...(result.sort === "dset" ? { expectedIds: result.set.ids() } : {}),
    ...(result.sort === "view" ? { expectedView: viewToJson(result.view) } : {}),
  };
});
// SPEC-2 §5: `now` is a required, finite number (issue #261). JSON cannot hold NaN or an infinity,
// so a reject spells `now` as the string "NaN", "Infinity" or "-Infinity" (vectors/README.md,
// "Non-finite numbers"). Each reject would evaluate at a finite now: the check of `now` is the only
// rule that can refuse it.
const NON_FINITE: Record<string, number> = {
  NaN: Number.NaN,
  Infinity: Number.POSITIVE_INFINITY,
  "-Infinity": Number.NEGATIVE_INFINITY,
};
const timeRejects = [
  ["now-nan-rejected", "NaN"],
  ["now-positive-infinity-rejected", "Infinity"],
  ["now-negative-infinity-rejected", "-Infinity"],
].map(([name, now]) => ({
  name: name!,
  spec: "SPEC-2 §5 (`now` is a required, finite, caller-supplied number) / issue #261",
  reason: `\`now\` is ${now}. An evaluation at a non-finite now is refused before it reads any delta; without the check, the read answers an empty set`,
  now: now!,
  input: ["fact-later"],
  term: timeFactOnly,
}));
for (const r of timeRejects) {
  const input = DeltaSet.from(r.input.map((name) => timeFx[name]!));
  const now = NON_FINITE[r.now];
  if (now === undefined || Number.isFinite(now))
    throw new Error(`${r.name}: not a spelled non-finite now`);
  let rejected = false;
  try {
    evalTerm(parseTerm(r.term), input, now);
  } catch {
    rejected = true;
  }
  if (!rejected) throw new Error(`time reject "${r.name}" was accepted; SPEC-2 §5 is violated`);
  // Control: the same read at a finite now evaluates.
  evalTerm(parseTerm(r.term), input, 250);
}
const expiringHyper = makeDelta({
  ...publishHyperSchemaClaims(movieWithCast, "schema:ExpiringHyper", A, 100),
  validUntil: 200,
});
const expiringSchema = makeDelta({
  ...publishSchemaClaims(publishedSchemaObj, "schema:ExpiringSchema", A, 100),
  validUntil: 200,
});
const expiringDefinitions = [
  {
    kind: "hyperschema",
    entity: "schema:ExpiringHyper",
    expectedName: movieWithCast.name,
    delta: expiringHyper,
  },
  {
    kind: "schema",
    entity: "schema:ExpiringSchema",
    expectedName: publishedSchemaObj.name,
    delta: expiringSchema,
  },
] as const;
for (const item of expiringDefinitions) {
  const set = DeltaSet.from([item.delta]);
  if (item.kind === "hyperschema") {
    if (loadHyperSchema(set, item.entity, 199).name !== item.expectedName)
      throw new Error("expired definition vector setup failed");
    try {
      loadHyperSchema(set, item.entity, 200);
      throw new Error("expired definition still loaded");
    } catch (error) {
      if (!(error instanceof Error) || !error.message.includes("no surviving schema definition"))
        throw error;
    }
  } else {
    if (loadSchema(set, item.entity, 199).name !== item.expectedName)
      throw new Error("expired definition vector setup failed");
    try {
      loadSchema(set, item.entity, 200);
      throw new Error("expired definition still loaded");
    } catch (error) {
      if (!(error instanceof Error) || !error.message.includes("no surviving schema definition"))
        throw error;
    }
  }
}
writeFileSync(
  resolve(evalDir, "eval-time.json"),
  `${JSON.stringify(
    {
      note: 'Validity is a read-time filter over [validFrom, validUntil); byTimestamp and byValidFrom are independent Schema orders with ascending-id ties. A case with `root` is evaluated at that root; a case without one at no root. `rejects` hold a non-finite `now`, spelled as a string (vectors/README.md, "Non-finite numbers"): each MUST be refused.',
      fixture: Object.fromEntries(
        Object.entries(timeFx).map(([name, d]) => [
          name,
          { id: d.id, claims: claimsToJson(d.claims) },
        ]),
      ),
      cases: timeVectors,
      rejects: timeRejects,
      expiringDefinitions: expiringDefinitions.map((item) => ({
        kind: item.kind,
        entity: item.entity,
        expectedName: item.expectedName,
        validAt: 199,
        expiredAt: 200,
        id: item.delta.id,
        claims: claimsToJson(item.delta.claims),
      })),
    },
    null,
    2,
  )}\n`,
);
console.log(
  `wrote ${timeVectors.length} vNext time vectors + ${timeRejects.length} rejects to vectors/l1-eval/eval-time.json`,
);
