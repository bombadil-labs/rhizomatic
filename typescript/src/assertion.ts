// Unsigned assertion encoding and decoding: spec/alg2/01-values.md §§1–2 and spec/alg2/02-assertion-bytes.md.

export { ExecutionLimit } from "./restricted.ts";
export {
  acceptBody,
  ASSERTION_DOMAIN,
  bound,
  checkSize,
  decodeAssertion,
  encodeAssertion,
  GENERATION,
  PROFILE,
  readHead,
  reducedWithWidths,
  sha256,
  width,
  type AssertionBody,
  type DecodeRefusal,
  type DecodeResult,
  type EncodeRefusal,
  type EncodeResult,
  type Head,
  type Pointer,
  type Target,
} from "./internal/assertion.ts";
