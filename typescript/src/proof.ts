// One detached proof over one assertion: spec/alg2/03-proofs.md §§1–3 and 5.
//
// signAssertion produces the 97-octet message of 02 §3 and the 167-octet proof of 03 §1.
// verifyProof applies the checks of 03 §3 in order and returns the first failure. A semantic
// refusal is a returned reason. A misuse of the API, a host limit or a provider failure throws
// and has no semantic result.

import { bound, decodeAssertion, GENERATION, PROFILE, readHead, type DecodeRefusal } from "./assertion.ts";
import { ed25519Predicate, ed25519Signer } from "./ed25519.ts";
import { equal, Reader, stableBytes, Work } from "./restricted.ts";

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

/**
 * Signs the accepted body with a 32-octet Ed25519 seed. Mode "author" refuses `author-mismatch`
 * when the seed's key differs from the claimed author. Mode "co-sign" permits either key.
 * The mode never enters the signed bytes.
 */
export function signAssertion(
  bodyBytes: Uint8Array,
  mode: SignMode,
  seed: Uint8Array,
  work: Work = new Work(),
): SignResult {
  if (!(bodyBytes instanceof Uint8Array)) throw new TypeError("the body must be a Uint8Array");
  if (mode !== "author" && mode !== "co-sign") throw new TypeError('the mode must be "author" or "co-sign"');
  if (!(seed instanceof Uint8Array) || seed.length !== 32) throw new TypeError("the seed must be 32 octets");

  const body = decodeAssertion(bodyBytes, undefined, work);
  if (!body.ok) return body.reason === "address-mismatch" ? unreachable() : { ok: false, reason: body.reason };
  const signer = ed25519Signer(seed);
  if (mode === "author" && !equal(signer.key, body.body.author)) return { ok: false, reason: "author-mismatch" };

  const message = signingMessage(signer.key, body.ref);
  const signature = signer.sign(message);
  if (signature.length !== 64) throw new Error("the provider returned a signature of the wrong length");
  const proof = Uint8Array.from([
    ...PROOF_HEAD,
    ...KEY_HEAD,
    ...signer.key,
    ...KEY_HEAD,
    ...body.ref,
    ...SIGNATURE_HEAD,
    ...signature,
  ]);
  // Release only a proof that satisfies 03 §3 against this same accepted body.
  const check = checkProof(body.ref, body.body.author, proof, work);
  if (!check.ok || !equal(check.signer, signer.key)) throw new Error("a generated proof failed its own check");
  return { ok: true, message, proof };
}

/** Checks one proposed proof against body octets, in the order of 03 §3. */
export function verifyProof(bodyBytes: Uint8Array, proofBytes: Uint8Array, work: Work = new Work()): VerifyResult {
  if (!(bodyBytes instanceof Uint8Array) || !(proofBytes instanceof Uint8Array)) {
    throw new TypeError("the body and the proof must be Uint8Arrays");
  }
  // Step 1: accept the body and recompute its Ref, without an expected Ref.
  const body = decodeAssertion(bodyBytes, undefined, work);
  if (!body.ok) return body;
  return checkProof(body.ref, body.body.author, stableBytes(proofBytes), work);
}

/** Steps 2–4 of 03 §3 against an already accepted body, given by its Ref and claimed author. */
export function checkProof(
  ref: Uint8Array,
  author: Uint8Array,
  proofBytes: Uint8Array,
  work: Work = new Work(),
): VerifyResult {
  const shape = readProof(proofBytes, work);
  if (!shape.ok) return shape;
  return checkShape(ref, author, shape, proofBytes, work);
}

/** Steps 3 and 4 from the Ref comparison on, for a shape read from exactly these proof octets. */
export function checkShape(
  ref: Uint8Array,
  author: Uint8Array,
  shape: ProofShapeOk,
  proofBytes: Uint8Array,
  work: Work = new Work(),
): VerifyResult {
  if (!equal(shape.ref, ref)) return { ok: false, reason: "address-mismatch" };
  work.verifications += 1;
  if (!ed25519Predicate(shape.signer, signingMessage(shape.signer, ref), shape.signature)) {
    return { ok: false, reason: "invalid-proof" };
  }
  work.copied += proofBytes.length;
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

/**
 * Steps 2 and 3 up to the Ref comparison: framing and domain, binding, then shape and lengths.
 * A shaped proof grants nothing. Every returned field is a fresh copy.
 */
function readProof(bytes: Uint8Array, work: Work): ProofShape {
  const head = readHead(bytes, work);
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
