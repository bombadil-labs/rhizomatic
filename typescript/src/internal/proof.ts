// Detached proofs over assertions: spec/alg2/03-proofs.md §§1–3 and 5.

import { bound, decodeAssertion, GENERATION, PROFILE, readHead, type DecodeRefusal } from "./assertion.ts";
import { ed25519Cacheable, ed25519Predicate, ed25519Signer } from "./ed25519.ts";
import { latin1 } from "./octets.ts";
import { equal, Reader } from "./restricted.ts";

const VERIFIED_PROOF_CACHE_MAX = 65536;
const verifiedProofs = new Set<string>();

export type SignMode = "author" | "co-sign";

export type SignRefusal = Exclude<DecodeRefusal, "address-mismatch"> | "author-mismatch";
export type VerifyRefusal = DecodeRefusal | "invalid-proof";

export type SignResult =
  | { readonly ok: true; readonly message: Uint8Array; readonly proof: Uint8Array }
  | { readonly ok: false; readonly reason: SignRefusal };

export type VerifyResult =
  | {
      readonly ok: true;
      readonly ref: Uint8Array;
      readonly signer: Uint8Array;
      /** The exact input proof octets: the identity of this proof. */
      readonly proof: Uint8Array;
      /** The signer equals the claimed author. False says only that another key signed. */
      readonly supportsAuthor: boolean;
    }
  | { readonly ok: false; readonly reason: VerifyRefusal };

export const SIGNATURE_DOMAIN = "rhizomatic.signature";
const MESSAGE_DOMAIN = "rhizomatic.proof";
const ascii = (text: string): number[] => [...Buffer.from(text, "ascii")];
// The fixed heads of the two arrays: length, domain, generation 2 and the profile.
const BINDING = [GENERATION, 0x69, ...ascii(PROFILE)];
const MESSAGE_HEAD = [0x85, 0x70, ...ascii(MESSAGE_DOMAIN), ...BINDING];
const PROOF_HEAD = [0x86, 0x74, ...ascii(SIGNATURE_DOMAIN), ...BINDING];
const KEY_HEAD = [0x58, 0x20];
const SIGNATURE_HEAD = [0x58, 0x40];

/** Mode "author" requires the seed's key to match the claimed author; "co-sign" permits any key. Mode never enters the signed bytes. */
export function signAssertion(
  bodyBytes: Uint8Array,
  mode: SignMode,
  seed: Uint8Array,
): SignResult {
  if (!(bodyBytes instanceof Uint8Array)) throw new TypeError("the body must be a Uint8Array");
  if (mode !== "author" && mode !== "co-sign") throw new TypeError('the mode must be "author" or "co-sign"');
  if (!(seed instanceof Uint8Array) || seed.length !== 32) throw new TypeError("the seed must be 32 octets");

  const body = decodeAssertion(bodyBytes, undefined);
  if (!body.ok) return body.reason === "address-mismatch" ? unreachable() : { ok: false, reason: body.reason };
  const signer = ed25519Signer(seed);
  if (mode === "author" && !equal(signer.key, body.body.author)) return { ok: false, reason: "author-mismatch" };

  const { message, proof } = signRef(body.ref, body.body.author, signer.key, signer.sign);
  return { ok: true, message, proof };
}

/** Builds a 167-octet chapter 03 proof from an external signer and self-checks it against ref and author. */
export function signRef(
  ref: Uint8Array,
  author: Uint8Array,
  key: Uint8Array,
  sign: (message: Uint8Array) => Uint8Array,
): { readonly message: Uint8Array; readonly proof: Uint8Array } {
  const message = signingMessage(key, ref);
  const signature = sign(new Uint8Array(message));
  if (!(signature instanceof Uint8Array) || signature.length !== 64) {
    throw new TypeError("the signer must return a 64-octet signature");
  }
  const proof = Uint8Array.from([
    ...PROOF_HEAD,
    ...KEY_HEAD,
    ...key,
    ...KEY_HEAD,
    ...ref,
    ...SIGNATURE_HEAD,
    ...signature,
  ]);
  // Release only a proof that satisfies 03 §3 against this same accepted body.
  const check = checkProof(ref, author, proof);
  if (!check.ok || !equal(check.signer, key)) throw new Error("a generated proof failed its own check");
  return { message, proof };
}

/** Checks one proposed proof against body octets, in the order of 03 §3. */
export function verifyProof(bodyBytes: Uint8Array, proofBytes: Uint8Array): VerifyResult {
  if (!(bodyBytes instanceof Uint8Array) || !(proofBytes instanceof Uint8Array)) {
    throw new TypeError("the body and the proof must be Uint8Arrays");
  }
  // Step 1: accept the body and recompute its Ref, without an expected Ref.
  const body = decodeAssertion(bodyBytes, undefined);
  if (!body.ok) return body;
  return checkProof(body.ref, body.body.author, proofBytes);
}

/** Steps 2–4 of 03 §3 against an already accepted body, given by its Ref and claimed author. */
export function checkProof(
  ref: Uint8Array,
  author: Uint8Array,
  proofBytes: Uint8Array,
): VerifyResult {
  const shape = readProof(proofBytes);
  if (!shape.ok) return shape;
  return checkShape(ref, author, shape, proofBytes);
}

/** Steps 3 and 4 from the Ref comparison on, for a shape read from exactly these proof octets. */
export function checkShape(
  ref: Uint8Array,
  author: Uint8Array,
  shape: ProofShapeOk,
  proofBytes: Uint8Array,
): VerifyResult {
  if (!equal(shape.ref, ref)) return { ok: false, reason: "address-mismatch" };
  const cacheable = ed25519Cacheable(), pk = cacheable ? latin1(proofBytes) : "";
  if (!cacheable || !verifiedProofs.has(pk)) {
    if (!ed25519Predicate(shape.signer, signingMessage(shape.signer, ref), shape.signature)) {
      return { ok: false, reason: "invalid-proof" };
    }
    if (cacheable) {
      if (verifiedProofs.size >= VERIFIED_PROOF_CACHE_MAX) verifiedProofs.clear();
      verifiedProofs.add(pk);
    }
  }
  return {
    ok: true,
    ref: new Uint8Array(ref),
    signer: new Uint8Array(shape.signer),
    proof: new Uint8Array(proofBytes),
    supportsAuthor: equal(shape.signer, author),
  };
}

export type ProofShapeOk = {
  readonly ok: true;
  readonly signer: Uint8Array;
  readonly ref: Uint8Array;
  readonly signature: Uint8Array;
};
type ProofShape =
  | ProofShapeOk
  | { readonly ok: false; readonly reason: "invalid-encoding" | "unsupported" | "invalid-proof" };

function readProof(bytes: Uint8Array): ProofShape {
  const head = readHead(bytes);
  if (!head.ok || head.domain !== SIGNATURE_DOMAIN) return { ok: false, reason: "invalid-encoding" };
  if (!bound(head.reader, head.count)) return { ok: false, reason: "unsupported" };
  return proofFields(head.reader, head.count);
}

/** Step 3 through the field lengths, for a framed proof whose head and binding are read. */
export function proofFields(r: Reader, count: number): ProofShape {
  if (count !== 6) return { ok: false, reason: "invalid-proof" };
  const signer = r.fixed();
  const ref = signer === null ? null : r.fixed();
  const signature = ref === null ? null : r.bstr();
  if (signer === null || ref === null || signature === null || signature.length !== 64) {
    return { ok: false, reason: "invalid-proof" };
  }
  return { ok: true, signer, ref, signature };
}

/** The 97-octet message of 02 §3 for signer K and a Ref payload. */
function signingMessage(key: Uint8Array, ref: Uint8Array): Uint8Array {
  return Uint8Array.from([...MESSAGE_HEAD, ...KEY_HEAD, ...key, ...KEY_HEAD, ...ref]);
}

function unreachable(): never {
  throw new Error("a body decoded without an expected Ref reported address-mismatch");
}
