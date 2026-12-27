// Recognize file members without loading their decoders (spec/alg2/16-files.md §2).
import { ASSERTION_DOMAIN } from "./assertion.ts";
import { SIGNATURE_DOMAIN } from "./proof.ts";

/** The literal domains of 16 §2, in its table order. */
export const MEMBER_DOMAINS: readonly string[] = Object.freeze([
  ASSERTION_DOMAIN,
  SIGNATURE_DOMAIN,
  "rhizomatic.value",
  "rhizomatic.request",
  "rhizomatic.program",
  "rhizomatic.result",
  "rhizomatic.support",
  "rhizomatic.invocation",
  "rhizomatic.call",
  "rhizomatic.basis",
  "rhizomatic.evaluation",
  "rhizomatic.replay",
]);

/** Every refusal one of the twelve standalone checks can give with no expected address or type. */
export type MemberRefusal =
  | "invalid-encoding"
  | "unsupported"
  | "invalid-body"
  | "invalid-proof"
  | "invalid-value"
  | "invalid-request"
  | "invalid-program"
  | "invalid-result"
  | "invalid-comparison"
  | "invalid-invocation"
  | "invalid-basis"
  | "invalid-evaluation"
  | "invalid-replay";
