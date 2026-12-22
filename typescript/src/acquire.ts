// Acquire one fixed read or probe: the questions that leave the reader for one fixed set of keys
// (spec/alg2/04-coverage.md §§1–5 with 06), under the local policy of docs/alg2/3-24-acquire.md.
//
// acquire takes probe or strict, the fixed index, the checked key Set K, the slot's declared
// access, one common clock and an already flattened slot. Each column of the slot supplies its
// name, source, revision, boundary and cutoffs and three plain synchronous functions: the
// caller's pins for q, the evidence lookup by Ref and, for strict only, the answer for q. The
// reader derives every q itself, at position i × c + j for key i in K order and column j in slot
// order, before any function is called. Then three passes, each in demand order: the pins, the
// strict answers, and the evidence through one 3.20 comparison. On success the result is the
// existing sealed 3.22 report relation or 3.23 strict read, with every position traced through to
// its q, pins and evidence.
//
// The caller's responsibilities. It has established the binding, permissions including key
// disclosure and combination, batch authority where needed and immutable routes and trust
// choices. Nothing here validates a program or a policy, discovers keys, retries, pages or scans.
// A missing page must already be represented as a missing response.
//
// Misuse throws TypeError: a forged K or meter, then the mode, access, index and exact key
// schema, the all index on indexed access and the clock shape, then the slot, column by column,
// then duplicate names. A local limit throws ExecutionLimit with no result: more than 1,024
// columns or positions, more than 65,536 cutoffs or 16,777,216 prefix octets across the columns,
// more than 16,777,216 octets of questions, and the 3.20 ceilings over the whole operation. A
// semantic refusal returns only its reason. Exceptions from getters and callbacks propagate
// unchanged; a host stop has no semantic result.

import { DemandsWork } from "./demands.ts";
import { compareAcquisition } from "./internal/comparison.ts";
import { AcquireWork } from "./internal/acquire-work.ts";
import type { Access, Column } from "./internal/acquire.ts";
import { assembleReports, type ProbeReports } from "./probe.ts";
import type { IndexName } from "./request.ts";
import { assembleStrict, type StrictRead } from "./strict.ts";
import type { Value } from "./value.ts";

export { AcquireWork } from "./internal/acquire-work.ts";
export { MAX_COLUMNS, MAX_POSITIONS, type Access, type Column, type StrictAnswer } from "./internal/acquire.ts";

export type ProbeAcquisition =
  | { readonly ok: true; readonly reports: ProbeReports }
  | { readonly ok: false; readonly reason: "identity-conflict" | "incomplete" };

export type StrictAcquisition =
  | { readonly ok: true; readonly read: StrictRead }
  | { readonly ok: false; readonly reason: "identity-conflict" | "incomplete" };

/**
 * Acquires one fixed probe or strict read (see the module comment). All checks, every column and
 * every q come first; then the pin pass, the strict answer pass and one joint comparison, each in
 * demand order; then the 3.22 or 3.23 assembly unchanged. The meter receives every count, and one
 * set of 3.20 totals covers the whole operation, each q included once.
 */
export function acquire(
  mode: "probe", index: IndexName, keys: Value, access: Access, at: bigint | null, slot: readonly Column[], meter?: DemandsWork,
): ProbeAcquisition;
export function acquire(
  mode: "strict", index: IndexName, keys: Value, access: Access, at: bigint | null, slot: readonly Column[], meter?: DemandsWork,
): StrictAcquisition;
export function acquire(
  mode: "probe" | "strict", index: IndexName, keys: Value, access: Access, at: bigint | null, slot: readonly Column[], meter?: DemandsWork,
): ProbeAcquisition | StrictAcquisition;
export function acquire(
  mode: "probe" | "strict",
  index: IndexName,
  keys: Value,
  access: Access,
  at: bigint | null,
  slot: readonly Column[],
  meter: DemandsWork = new DemandsWork(),
): ProbeAcquisition | StrictAcquisition {
  const compared = compareAcquisition({ mode, index, keys, access, at, slot }, meter);
  if (!compared.ok) {
    AcquireWork.refuse(DemandsWork.acquireMeter(meter));
    return compared;
  }
  if (mode === "probe") return { ok: true, reports: assembleReports(index, keys, compared.names, compared.demands, meter) };
  const result = assembleStrict(index, keys, compared.names, compared.demands, meter);
  if (!result.ok) AcquireWork.refuse(DemandsWork.acquireMeter(meter));
  return result;
}
