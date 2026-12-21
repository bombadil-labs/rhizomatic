// Observations of one run at the first two levels (spec/alg2/10-observations.md §1,
// 12-result-bytes.md §§1–2) under the local policy of docs/alg2/4-1-observed-outputs.md.
//
// runProgramObserved in ./program.ts returns a sealed Observation beside its local run. An
// Observation is one of the three forms of 12 §1: an Answer (the selected root outputs), a
// Candidates observation (those and a separate record of the designated outputs, possibly empty)
// or a semantic refusal (its exact reason and full site, the same at every level; the reasons are
// invalid-program, invalid-binding, identity-conflict, incomplete, ambiguous and cycle, ambiguous
// coming from an attach, docs/alg2/3-60-unique.md). Each record
// lists its fields in root declaration order; each field is the exact output label and its full
// checked Value, type included, borrowed from the run. Nothing else is exposed: no output
// ordinals, pins, arguments, decisions, omitted labels or way back to the local run. Exceptions,
// local stops and withheld observations produce no Observation.
//
// Inspection is by position and returns fresh lists and sites. projectObservation gives the
// Answer of a Candidates observation without revisiting any program or context; the projection
// cannot recover the candidates, and the original is unchanged. A refusal and an Answer project
// to themselves.
//
// compareObservations compares two observations at an explicit level, "answer" or "candidates";
// "basis" and "replay" stop locally with Unimplemented and anything else throws TypeError. Null
// or undefined stands for a missing observation; any other non-Observation throws TypeError, so a
// caller's imitation of a result is never a checked outcome. The answer is "unavailable" when
// either side is missing or is a success below the requested level (an Answer compared at
// Candidates), checked on both sides first. Otherwise two refusals are "equal" exactly when the
// reason and every step of the site agree, and a refusal differs from any available success.
// Two successes are compared by label within each included record (the answers, and at
// Candidates the candidates too): first the label sets of all included records, then answers
// before candidates in the left record's declaration order, each field's exact type before its
// value by the typed comparison of 01 §1, stopping at the first difference. Caller order,
// declaration order, sharing, program identity and provenance never take part, and there is no
// serialization or digest shortcut.
//
// Work: an ObservationWork counts comparisons, unavailable outcomes, labels looked up, matched
// field pairs (at most 64 per comparison, each pair once even when two labels share one value)
// and refusal site steps; its ValueWork shows the typed work of the field comparisons: type
// checks, comparisons, components, octets and width products. Outside the counters: each
// observation holds two frozen field lists and one label index per record, bounded by the root
// outputs; each inspection copies the requested site or field entry. Inspection, projection and
// comparison call no host route, consult no store and perform no execution.

export {
  compareObservations, isObservation, MAX_FIELD_PAIRS, Observation, observationField, observationFields,
  observationForm, observationLabels, observationRefusal, ObservationWork, projectObservation,
  type Comparison, type ObservationForm, type ObservationLevel, type RefusalReason,
} from "./internal/observation.ts";
