// Observations, portable results and declared support comparison: spec/alg2/10-observations.md and 12-result-bytes.md.

import { freshBudget, type Limits } from "./internal/budget.ts";
import type { Observation } from "./internal/observation.ts";
import type { SelectionRefusal } from "./internal/publication.ts";
import {
  decodeResultIn, encodeObservationIn, encodeSelectionRefusalIn, projectResultIn, type DecodeResult, type PortableResult,
} from "./internal/result.ts";
import { compareSupportIn, decodeSupportIn, type DecodeSupport, type SupportReport, type SupportSideInput } from "./internal/support.ts";
import { verifySupportIn, type ExpectedSide, type Lookup, type Verification } from "./internal/verify.ts";

export {
  compareObservations, isObservation, Observation, observationField, observationFields,
  observationForm, observationLabels, observationRefusal, projectObservation,
  type Comparison, type ObservationForm, type ObservationLevel, type RefusalReason,
} from "./internal/observation.ts";

export {
  isPortableResult, PortableResult, resultBytes, resultDigest, resultField, resultFields, resultForm, resultLabels, resultLength, resultRefusal,
  type DecodeResult, type ResultDecodeRefusal, type ResultForm, type ResultReason, type ResultSite,
} from "./internal/result.ts";

export {
  isSupportReport, SUPPORT_CHANGES, supportBytes, supportChange, supportDigest, supportLength, supportOutcome, SupportReport, supportSide, supportTypes,
  type DecodeSupport, type SideObservation, type SideStatus, type SupportChange, type SupportDecodeRefusal, type SupportOutcome, type SupportSide,
  type SupportSideInput,
} from "./internal/support.ts";

export { type ExpectedSide, type ExpectedSuccess, type Lookup, type Verification } from "./internal/verify.ts";

export function encodeObservation(observation: Observation, limits?: Limits): PortableResult {
  return encodeObservationIn(observation, freshBudget(limits));
}

export function encodeSelectionRefusal(failure: SelectionRefusal, limits?: Limits): PortableResult {
  return encodeSelectionRefusalIn(failure, freshBudget(limits));
}

export function decodeResult(bytes: Uint8Array, expected?: Uint8Array, limits?: Limits): DecodeResult {
  return decodeResultIn(bytes, expected, freshBudget(limits));
}

export function projectResult(result: PortableResult): PortableResult {
  return projectResultIn(result);
}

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
