// Portable results: the bytes of an Answer, a Candidates observation or a refusal that a recipient
// actually receives (spec/alg2/12-result-bytes.md §§1, 2 and 4) under the local policy of
// docs/alg2/4-2-result-bytes.md and docs/alg2/4-32-selection-refusals.md.
//
// encodeObservation turns a sealed Observation of ./observation.ts into a PortableResult at the
// observation's own level. encodeSelectionRefusal does so for a failure that precedes any run: the
// refusal with a site that selectPublications of ./publication.ts returned. decodeResult checks one
// supplied item, with an optional expected SHA-256, and returns a PortableResult or exactly one
// decoder error. projectResult turns a Candidates result into its Answer. These are the only ways
// to obtain a PortableResult: there is no constructor from host records and no path back to a
// local run or an Observation.
//
// A PortableResult is one of the three forms of 12 §1. A success carries its outputs record and,
// at Candidates, its candidate record, possibly empty. Each record lists its fields in the strict
// Text order of their labels (unsigned UTF-8, a proper prefix first), independently, each payload
// with its own label; the local Observation keeps its declaration order. Each field is an exact
// label and a checked relation, Set(T) with T a named record or a tuple, with its whole type even
// on zero rows. A refusal carries one of the seven reasons of 12 §1 and its full site of
// [section, ordinal] steps with exact bigint ordinals, checked against the site table of 12 §1
// (unsupported: imports steps only; invalid-program: the root, or imports steps then one step of
// any section; invalid-binding: the root, or instructions steps then a parameters, slots or
// instructions step; the other four: one or more instructions steps). Inspection gives the form,
// fresh copies of the exact bytes and the 32 digest octets, the length, the reason and a fresh
// site, or the labels and checked Values by record and position. No program, pin, selection,
// store, receipt or execution claim is needed or implied.
//
// Encoding: a success sorts each record's labels with O(f log(f+1)) comparisons, checks them
// nonempty and disjoint, then bounds each pair's type levels and expanded nodes and the whole
// item's octets before allocating it, measuring each distinct field value once and adding it per
// appearance; then it writes each record once. A refusal checks its site against the table; a
// violation is a defect of this witness and throws Error with no bytes. The observation stays
// usable when its encoding stops.
//
// A selection refusal takes the same writer: unsupported or invalid-program from resolving the
// programs, or invalid-binding at the root from checking a publication path. The argument is the
// returned value itself, recognized by identity after the meter and before any property is read or
// anything is charged. Any other value throws TypeError: a copy, a proxy, a reason and path of the
// caller's own, the failure of another check, a successful selection, or an admission or framing
// refusal, which has no site and no result item. A refusal has the same bytes at all four levels.
// They identify no program, publication or run, and no Observation, Invocation, Basis, Evaluation or
// Replay comes with them. To check the diagnosis, repeat the selection from independent inputs.
//
// Decoding: the meter, the input and the expected digest are checked first (TypeError for a
// forged meter, a non-Uint8Array, a detached buffer or a digest of any length but 32), then the
// input's true extent against the octet ceiling (ExecutionLimit), before the input and digest are
// copied once; the result owns its snapshot independently of both views. Then 12 §4 in order:
// one complete restricted item whose first item is "rhizomatic.result" (invalid-encoding), the
// integer 2 and "preview.1" (unsupported), the exact form, both records or the refusal
// (invalid-result), then the expected digest (address-mismatch). The fields, steps, levels and
// nodes are bounded only inside the shape check, so another generation or profile is unsupported
// at any size within the octet ceiling. Nothing received is sorted, coalesced or repaired. The
// whole item is hashed once, only after the representation has passed, a mismatch included. A
// decoder error carries no result, digest or semantic refusal; an encoded "unsupported" refusal is
// a result.
//
// Projection keeps the exact outputs pair, changes the envelope to Answer and hashes the new
// item. It copies the pair into fresh storage, so nothing of the candidates is reachable from it.
// Answer and refusal project to themselves; nothing upgrades an Answer.
//
// Private ceilings, inclusive, in either direction: 16,777,216 octets for the whole item, 64
// fields across both records, 1,024 steps per site, and per embedded pair 128 type levels and
// 65,536 expanded type and payload nodes (the outer record counts once in each, shared subtrees
// per appearance). Excess throws ExecutionLimit with no partial result. On decode both records
// share the fraction budget of the meter's Work with any earlier use of that Work. On encode the
// sizer checks one fresh reader's budget across both records, counting stored width products per
// appearance even for a shared field. If widths could exceed the comparison guard, it also checks
// adjacent Set elements in typed order on ValueWork. Sizing spends no caller fraction budget.
//
// Encoding a selection refusal repeats no admission, resolution, lookup, signature check or
// execution. It costs one encoding, one visit per site step, the output once and one hash of those
// octets, with time and temporary space linear in the site and the output. Past the step ceiling no
// step is visited, and past the octet ceiling nothing is written or hashed. The refusal can be
// encoded again after any stop. The result keeps its own bytes, digest and site.
//
// Work: a ResultWork counts encodings, decodings and projections, the input and output octets,
// fields, site steps and label comparisons; its ValueWork counts the typed decoding and writing,
// and that ValueWork's Work the octets framed, copied (the input snapshot, the expected digest,
// received byte strings and the projected pair) and hashed. The record reader can also be
// called on its own. It frames each pair once more within the owned input and charges that
// scan, without another copy of the item. Outside the counters: on encode one
// temporary array of fields per record, one map of measured sizes per distinct value and the
// output buffer; on decode the snapshot, the frozen field lists and the site; inspection copies.
// Nothing here calls a host route, checks a permission, consults a store or executes a program.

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

/** Encodes a sealed observation at its own level (see the module comment). */
export function encodeObservation(observation: Observation, meter: ResultWork = new ResultWork()): PortableResult {
  return encodeObservationWith(observation, meter, RESULT_LIMITS);
}

/** Encodes the refusal with a site that selectPublications itself returned (see the module comment). */
export function encodeSelectionRefusal(failure: SelectionRefusal, meter: ResultWork = new ResultWork()): PortableResult {
  return encodeSelectionRefusalWith(failure, meter, RESULT_LIMITS);
}

/** Decodes one supplied item, with an optional expected 32-octet SHA-256 (see the module comment). */
export function decodeResult(bytes: Uint8Array, expected?: Uint8Array, meter: ResultWork = new ResultWork()): DecodeResult {
  return decodeResultWith(bytes, expected, meter, RESULT_LIMITS);
}

/** The Answer of a Candidates result; Answer and refusal project to themselves (see the module comment). */
export function projectResult(result: PortableResult, meter: ResultWork = new ResultWork()): PortableResult {
  return projectResultWith(result, meter);
}
