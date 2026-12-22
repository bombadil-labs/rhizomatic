// Portable results (Answer, Candidates and refusals): spec/alg2/12-result-bytes.md §§1, 2 and 4.

import {
  decodeResultWith, encodeObservationWith, encodeSelectionRefusalWith, projectResultWith, RESULT_LIMITS, type DecodeResult, type PortableResult,
} from "./internal/result.ts";
import type { Observation } from "./observation.ts";
import type { SelectionRefusal } from "./publication.ts";

export {
  isPortableResult, PortableResult, resultBytes, resultDigest, resultField, resultFields, resultForm, resultLabels, resultLength, resultRefusal,
  type DecodeResult, type ResultDecodeRefusal, type ResultForm, type ResultReason, type ResultSite,
} from "./internal/result.ts";

export function encodeObservation(observation: Observation): PortableResult {
  return encodeObservationWith(observation, RESULT_LIMITS);
}

export function encodeSelectionRefusal(failure: SelectionRefusal): PortableResult {
  return encodeSelectionRefusalWith(failure, RESULT_LIMITS);
}

export function decodeResult(bytes: Uint8Array, expected?: Uint8Array): DecodeResult {
  return decodeResultWith(bytes, expected, RESULT_LIMITS);
}

export function projectResult(result: PortableResult): PortableResult {
  return projectResultWith(result);
}
