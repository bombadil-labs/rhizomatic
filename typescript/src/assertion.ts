// Unsigned assertions and detached proofs: spec/alg2/01-values.md, 02-assertion-bytes.md and 03-proofs.md.

export {
  ASSERTION_DOMAIN,
  decodeAssertion,
  encodeAssertion,
  GENERATION,
  PROFILE,
  sha256,
  type AssertionBody,
  type DecodeRefusal,
  type DecodeResult,
  type EncodeRefusal,
  type EncodeResult,
  type Pointer,
  type Target,
} from "./internal/assertion.ts";

export { localSigner, type KeySigner } from "./internal/ed25519.ts";
export {
  SIGNATURE_DOMAIN,
  signAssertion,
  verifyProof,
  type SignMode,
  type SignRefusal,
  type SignResult,
  type VerifyRefusal,
  type VerifyResult,
} from "./internal/proof.ts";
