// Ed25519 verification predicate and signing: spec/alg2/03-proofs.md §§2–3.
// Node crypto derives keys, signs and checks the group equation; @noble/ed25519 enforces strict point decoding.

import { createPrivateKey, createPublicKey, sign, verify, type KeyObject } from "node:crypto";
import { Point } from "@noble/ed25519";
import { equal } from "./restricted.ts";

/** L, the order of the base point (RFC 8032 §5.1). */
const L = (1n << 252n) + 27742317777372353535851937790883648493n;

// DER wrappers for a raw Ed25519 key (RFC 8410): PKCS #8 around a seed, SPKI around a public key.
const PKCS8_PREFIX = Uint8Array.from(Buffer.from("302e020100300506032b657004220420", "hex"));
const SPKI_PREFIX = Uint8Array.from(Buffer.from("302a300506032b6570032100", "hex"));

/** S < L, with S read as an unsigned little-endian integer. Must be 32 octets. */
export function scalarBelowOrder(sBytes: Uint8Array): boolean {
  if (sBytes.length !== 32) throw new TypeError("a scalar must be 32 octets");
  let s = 0n;
  for (let i = 31; i >= 0; i -= 1) s = (s << 8n) | BigInt(sBytes[i]!);
  return s < L;
}

/** 03 §3 point check for both public keys and Rbytes: non-identity and torsion-free ([L]P = O), refusing small- and mixed-order points. */
export function primeOrderPoint(bytes: Uint8Array): boolean {
  const point = decodePoint(bytes);
  return point !== null && !point.is0() && point.isTorsionFree();
}

/** Strict RFC 8032 decoding (zip215 = false) plus exact re-encoding check so no alternate point spelling is admitted. */
export function decodePoint(bytes: Uint8Array): Point | null {
  if (bytes.length !== 32) throw new TypeError("a point must be 32 octets");
  let point: Point;
  try {
    point = Point.fromBytes(bytes, false);
  } catch (error) {
    if (knownDecodingFailure(error)) return null;
    throw error;
  }
  return equal(point.toBytes(), bytes) ? point : null;
}

/** The three failures @noble/ed25519 3.3.0 Point.fromBytes(bytes, false) throws on invalid 32-byte points (y >= p, no sqrt, odd x = 0).
 * Any other error is a host or library failure and must escape. */
function knownDecodingFailure(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const prototype = Object.getPrototypeOf(error);
  if (prototype === RangeError.prototype) return error.message === "bad number: out of range";
  return (
    prototype === Error.prototype &&
    (error.message === "bad point: y not sqrt" || error.message === "bad point: x==0, isLastByteOdd")
  );
}

/** Complete 03 §3 predicate. OpenSSL checks [S]G - [h]A by comparing encoded bytes to Rbytes, which equals point equality since Rbytes passed exact re-encoding. */
export function ed25519Predicate(key: Uint8Array, message: Uint8Array, signature: Uint8Array): boolean {
  if (key.length !== 32 || signature.length !== 64) throw new TypeError("wrong key or signature length");
  return (
    scalarBelowOrder(signature.subarray(32)) &&
    primeOrderPoint(key) &&
    primeOrderPoint(signature.subarray(0, 32)) &&
    verify(null, message, publicKey(key), signature)
  );
}

export function ed25519Signer(seed: Uint8Array): { key: Uint8Array; sign(message: Uint8Array): Uint8Array } {
  const secret = privateKey(seed);
  const spki = createPublicKey(secret).export({ format: "der", type: "spki" });
  if (spki.length !== SPKI_PREFIX.length + 32) throw new Error("unexpected public key encoding");
  return {
    key: new Uint8Array(spki.subarray(SPKI_PREFIX.length)),
    sign: (message) => new Uint8Array(sign(null, message, secret)),
  };
}

function privateKey(seed: Uint8Array): KeyObject {
  const der = new Uint8Array(PKCS8_PREFIX.length + 32);
  der.set(PKCS8_PREFIX);
  der.set(seed, PKCS8_PREFIX.length);
  try {
    return createPrivateKey({ key: Buffer.from(der.buffer), format: "der", type: "pkcs8" });
  } finally {
    der.fill(0); // the temporary copy of the seed
  }
}

function publicKey(key: Uint8Array): KeyObject {
  const der = new Uint8Array(SPKI_PREFIX.length + 32);
  der.set(SPKI_PREFIX);
  der.set(key, SPKI_PREFIX.length);
  return createPublicKey({ key: Buffer.from(der.buffer), format: "der", type: "spki" });
}
