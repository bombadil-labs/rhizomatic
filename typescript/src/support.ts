// Portable comparisons of declared support: spec/alg2/10-observations.md §4 and 12-result-bytes.md §§3–4.

import { compareSupportWith, decodeSupportWith, SUPPORT_LIMITS, SupportWork, type DecodeSupport, type SupportReport, type SupportSideInput } from "./internal/support.ts";

export {
  isSupportReport, SUPPORT_CHANGES, supportBytes, supportChange, supportDigest, supportLength, supportOutcome, SupportReport, supportSide, supportTypes,
  SupportWork,
  type DecodeSupport, type SideObservation, type SideStatus, type SupportChange, type SupportDecodeRefusal, type SupportOutcome, type SupportSide,
  type SupportSideInput,
} from "./internal/support.ts";

export function compareSupport(before: SupportSideInput, after: SupportSideInput, meter: SupportWork = new SupportWork()): SupportReport {
  return compareSupportWith(before, after, meter, SUPPORT_LIMITS);
}

export function decodeSupport(bytes: Uint8Array, expected?: Uint8Array, meter: SupportWork = new SupportWork()): DecodeSupport {
  return decodeSupportWith(bytes, expected, meter, SUPPORT_LIMITS);
}
