// Ed25519 signing & verification (SPEC-1 §5, ERRATA D8-D9). Deterministic (RFC 8032), so
// signatures are reproducible across implementations and pinned in vectors.

import { ed25519 } from "@noble/curves/ed25519";
import { sha512 } from "@noble/hashes/sha2";
import { bytesToHex, concatBytes, hexToBytes } from "@noble/hashes/utils";
import { claimsWithId, idOfOwn, ownCheckedDelta } from "./delta.js";
import { ownDelta, ownField } from "./own.js";
import type { Claims, Delta } from "./types.js";

export const AUTHOR_PREFIX = "ed25519:";

export function publicKeyFromSeed(seedHex: string): string {
  return bytesToHex(ed25519.getPublicKey(hexToBytes(seedHex)));
}

// The author string a signed delta MUST carry for this seed (ERRATA D8).
export function authorForSeed(seedHex: string): string {
  return AUTHOR_PREFIX + publicKeyFromSeed(seedHex);
}

// The signing options have no prototype. The library reads `context` from them, so a field of that
// name set on `Object.prototype` would change or refuse the signature.
const SIGN_OPTIONS: { context?: Uint8Array } = Object.freeze(Object.create(null) as object);

// Sign claims, producing a complete delta that holds the own copy of the claims (`ownClaims`).
// Refuses to sign claims whose author does not match the signing key — a signature contradicting
// its own author field is born broken (ERRATA D8).
export function signClaims(claims: Claims, seedHex: string): Delta {
  const { own, id } = claimsWithId(claims);
  const expected = authorForSeed(seedHex);
  if (own.author !== expected) {
    throw new Error(`author must be ${expected} for this signing key, got ${own.author}`);
  }
  const sig = bytesToHex(ed25519.sign(hexToBytes(id), hexToBytes(seedHex), SIGN_OPTIONS));
  return { id, claims: own, sig };
}

export type Verification = "verified" | "unsigned" | "invalid";

const Point = ed25519.ExtendedPoint;
const L = ed25519.CURVE.n;

function bytesToNumberLE(bytes: Uint8Array): bigint {
  let n = 0n;
  for (let i = bytes.length - 1; i >= 0; i--) n = (n << 8n) | BigInt(bytes[i]!);
  return n;
}

// The SPEC-1 §5.1 strict criterion (ERRATA D13), implemented check by check — deliberately NOT a
// library default, because "strict" varies subtly between libraries and the spec text is the
// criterion. Pinned by vectors/l0-delta/deltas-sig-edge.json.
export function verifySigStrict(sig: Uint8Array, msg: Uint8Array, pub: Uint8Array): boolean {
  if (sig.length !== 64 || pub.length !== 32) return false;
  const rBytes = sig.subarray(0, 32);
  // 1. canonical scalar: S < L
  const s = bytesToNumberLE(sig.subarray(32));
  if (s >= L) return false;
  // 2./3. canonical point encodings (fromHex without zip215 rejects y ≥ p and -0)
  let A: InstanceType<typeof Point>;
  let R: InstanceType<typeof Point>;
  try {
    A = Point.fromHex(pub, false);
    R = Point.fromHex(rBytes, false);
  } catch {
    return false;
  }
  // 4. no small-order components
  if (A.isSmallOrder() || R.isSmallOrder()) return false;
  // 5. cofactorless equation: [S]B = R + [k]A, k = SHA-512(R ‖ A ‖ M) mod L
  const k = bytesToNumberLE(sha512(concatBytes(rBytes, pub, msg))) % L;
  const lhs = Point.BASE.multiplyUnsafe(s);
  const rhs = R.add(A.multiplyUnsafe(k));
  return lhs.equals(rhs);
}

// Successful strict checks, keyed by id and signature. The id commits to the claims and so to the
// author, which makes the check a pure function of this key once the id is recomputed. Only
// successes enter. The set is bounded; clearing it costs only repeated work.
const verifiedSigs = new Set<string>();
const VERIFIED_SIGS_MAX = 65536;

// Full verification per ERRATA D9: content addressing must hold, then the signature must verify
// over the raw id bytes against the key named in `author`, under the §5.1 strict criterion. It
// reads the own copy of the delta (`ownDelta`) and throws for a delta of the wrong shape.
export function verifyDelta(delta: Delta): Verification {
  return verifyOwn(ownCheckedDelta(delta));
}

/**
 * `verifyDelta` on a delta that is already an own copy (`ownDelta`) whose claims hash to `id`. The
 * package root does not export it; only code that holds such a copy calls it.
 */
export function verifyOwnDelta(own: Delta, id: string): Verification {
  return verifyOwn({ own, id });
}

function verifyOwn({ own: delta, id }: { own: Delta; id: string }): Verification {
  if (id !== delta.id) return "invalid";
  const sig = ownField(delta, "sig");
  if (sig === undefined) return "unsigned";
  if (!delta.claims.author.startsWith(AUTHOR_PREFIX)) return "invalid";
  const key = delta.id + sig;
  if (verifiedSigs.has(key)) return "verified";
  const pubHex = delta.claims.author.slice(AUTHOR_PREFIX.length);
  try {
    if (!verifySigStrict(hexToBytes(sig), hexToBytes(delta.id), hexToBytes(pubHex)))
      return "invalid";
  } catch {
    return "invalid";
  }
  if (verifiedSigs.size >= VERIFIED_SIGS_MAX) verifiedSigs.clear();
  verifiedSigs.add(key);
  return "verified";
}

// SPEC-1 §5 names one spelling of a signed delta's author key and of its `sig` (ERRATA D19).
function canonicalSpelling(own: Delta): boolean {
  const sig = ownField(own, "sig");
  return (
    /^ed25519:[0-9a-f]{64}$/.test(own.claims.author) &&
    (sig === undefined || /^[0-9a-f]{128}$/.test(sig))
  );
}

/** Strict debug-profile appearance verification; preserves the legacy byte verifier API. */
export function verifyCanonicalDelta(delta: Delta): Verification {
  const own = ownDelta(delta);
  if (!canonicalSpelling(own)) return "invalid";
  return verifyOwn({ own, id: idOfOwn(own.claims) });
}

/**
 * `verifyCanonicalDelta` on a delta that is already an own copy (`ownDelta`) whose claims hash to
 * `id`. The package root does not export it; only code that holds such a copy calls it.
 */
export function verifyOwnCanonicalDelta(own: Delta, id: string): Verification {
  return canonicalSpelling(own) ? verifyOwn({ own, id }) : "invalid";
}
