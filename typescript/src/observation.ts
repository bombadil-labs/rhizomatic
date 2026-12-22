// Run observations at Answer and Candidates levels: spec/alg2/10-observations.md §1 and 12-result-bytes.md §§1–2.

export {
  compareObservations, isObservation, MAX_FIELD_PAIRS, Observation, observationField, observationFields,
  observationForm, observationLabels, observationRefusal, ObservationWork, projectObservation,
  type Comparison, type ObservationForm, type ObservationLevel, type RefusalReason,
} from "./internal/observation.ts";
