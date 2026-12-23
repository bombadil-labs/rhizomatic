// Portable results (Answer, Candidates and refusals): spec/alg2/12-result-bytes.md §§1, 2 and 4.

import { freshBudget, type Limits } from "./internal/budget.ts";
import {
  decodeResultIn, encodeObservationIn, encodeSelectionRefusalIn, projectResultIn, type DecodeResult, type PortableResult,
} from "./internal/result.ts";
import type { Observation } from "./observation.ts";
import type { SelectionRefusal } from "./publication.ts";

export {
  isPortableResult, PortableResult, resultBytes, resultDigest, resultField, resultFields, resultForm, resultLabels, resultLength, resultRefusal,
  type DecodeResult, type ResultDecodeRefusal, type ResultForm, type ResultReason, type ResultSite,
} from "./internal/result.ts";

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
