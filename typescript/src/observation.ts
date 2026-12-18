// Observations of one run at the first two levels (spec/alg2/10-observations.md §1,
// 12-result-bytes.md §§1–2) under the local policy of docs/alg2/4-1-observed-outputs.md.
//
// runProgramObserved in ./program.ts returns a sealed Observation beside its local run. An
// Observation is one of the three forms of 12 §1: an Answer (the selected root outputs), a
// Candidates observation (those and a separate record of the designated outputs, possibly empty)
// or a semantic refusal (its exact reason and full site, the same at every level). Each record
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

import {
  compareStates, isObservation, MAX_FIELD_PAIRS, Observation, observationState, ObservationWork, projectState,
  type Comparison, type ObservationForm, type ObservationLevel, type RefusalReason,
} from "./internal/observation.ts";
import type { Site } from "./internal/program.ts";
import type { Value } from "./value.ts";

export { isObservation, MAX_FIELD_PAIRS, Observation, ObservationWork, type Comparison, type ObservationForm, type ObservationLevel, type RefusalReason };

/** The form of an observation: "answer", "candidates" or "refusal". */
export function observationForm(observation: Observation): ObservationForm {
  return observationState(observation).form;
}

/** A refusal's exact reason and a fresh copy of its full site. A success throws TypeError. */
export function observationRefusal(observation: Observation): { readonly reason: RefusalReason; readonly site: Site } {
  const s = observationState(observation);
  if (s.form !== "refusal") throw new TypeError("a successful observation has no refusal");
  return { reason: s.reason!, site: s.site!.map(([section, ordinal]) => [section, ordinal] as const) };
}

function recordOf(observation: Observation, record: unknown) {
  const s = observationState(observation);
  if (s.form === "refusal") throw new TypeError("a refusal has no fields");
  if (record === "answer") return s.answer!;
  if (record === "candidates") {
    if (s.candidates === null) throw new TypeError("an Answer observation exposes no candidates");
    return s.candidates;
  }
  throw new TypeError("a record is \"answer\" or \"candidates\"");
}

/** The number of fields in one record of a success. */
export function observationFields(observation: Observation, record: "answer" | "candidates"): number {
  return recordOf(observation, record).fields.length;
}

/** Field i of one record in root declaration order: its label and its checked Value. Bad positions throw RangeError. */
export function observationField(observation: Observation, record: "answer" | "candidates", i: number): { readonly label: string; readonly value: Value } {
  const r = recordOf(observation, record);
  if (typeof i !== "number" || !Number.isInteger(i) || i < 0 || i >= r.fields.length) throw new RangeError("a field position is within the record");
  const f = r.fields[i]!;
  return { label: f.label, value: f.value };
}

/** The labels of one record, a fresh array in root declaration order. */
export function observationLabels(observation: Observation, record: "answer" | "candidates"): string[] {
  return recordOf(observation, record).fields.map((f) => f.label);
}

/** The Answer projection of a success; a refusal or an Answer is returned unchanged. */
export function projectObservation(observation: Observation): Observation {
  return projectState(observationState(observation), observation);
}

/** Compare two observations at an explicit level (see the module comment). */
export function compareObservations(
  a: Observation | null | undefined,
  b: Observation | null | undefined,
  level: ObservationLevel,
  meter: ObservationWork = new ObservationWork(),
): Comparison {
  return compareStates(a, b, level, meter);
}
