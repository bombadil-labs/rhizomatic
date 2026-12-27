// Compare and verify declared support across observations (spec/alg2/10 §4 and 12 §§3–4).
import { freshBudget, type Limits } from "./internal/budget.ts";
import { compareSupportIn, decodeSupportIn, type DecodeSupport, type SupportReport, type SupportSideInput } from "./internal/support.ts";
import { verifySupportIn, type ExpectedSide, type Lookup, type Verification } from "./internal/verify.ts";

export {
  isSupportReport, SUPPORT_CHANGES, supportBytes, supportChange, supportDigest, supportLength, supportOutcome, SupportReport, supportSide, supportTypes,
  type DecodeSupport, type SideObservation, type SideStatus, type SupportChange, type SupportDecodeRefusal, type SupportOutcome, type SupportSide,
  type SupportSideInput,
} from "./internal/support.ts";

export { type ExpectedSide, type ExpectedSuccess, type Lookup, type Verification } from "./internal/verify.ts";

export function compareSupport(before: SupportSideInput, after: SupportSideInput, limits?: Limits): SupportReport {
  return compareSupportIn(before, after, freshBudget(limits));
}

export function decodeSupport(bytes: Uint8Array, expected?: Uint8Array, limits?: Limits): DecodeSupport {
  return decodeSupportIn(bytes, expected, freshBudget(limits));
}

export function verifySupport(
  report: SupportReport, before: ExpectedSide, after: ExpectedSide, lookup: Lookup, limits?: Limits,
): Verification {
  return verifySupportIn(report, before, after, lookup, freshBudget(limits));
}
