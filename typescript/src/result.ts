// Portable results (Answer, Candidates and refusals): spec/alg2/12-result-bytes.md §§1, 2 and 4.

import {
  decodeResultWith, encodeObservationWith, encodeSelectionRefusalWith, projectResultWith, RESULT_LIMITS, ResultWork, type DecodeResult, type PortableResult,
} from "./internal/result.ts";
import type { Observation } from "./observation.ts";
import type { SelectionRefusal } from "./publication.ts";

export {
  isPortableResult, PortableResult, resultBytes, resultDigest, resultField, resultFields, resultForm, resultLabels, resultLength, resultRefusal,
  ResultWork,
  type DecodeResult, type ResultDecodeRefusal, type ResultForm, type ResultReason, type ResultSite,
} from "./internal/result.ts";

export function encodeObservation(observation: Observation, meter: ResultWork = new ResultWork()): PortableResult {
  return encodeObservationWith(observation, meter, RESULT_LIMITS);
}

export function encodeSelectionRefusal(failure: SelectionRefusal, meter: ResultWork = new ResultWork()): PortableResult {
  return encodeSelectionRefusalWith(failure, meter, RESULT_LIMITS);
}

export function decodeResult(bytes: Uint8Array, expected?: Uint8Array, meter: ResultWork = new ResultWork()): DecodeResult {
  return decodeResultWith(bytes, expected, meter, RESULT_LIMITS);
}

export function projectResult(result: PortableResult, meter: ResultWork = new ResultWork()): PortableResult {
  return projectResultWith(result, meter);
}
