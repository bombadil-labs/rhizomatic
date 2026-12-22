// Fixed read and probe acquisition: spec/alg2/04-coverage.md §§1–5 and 06-receipts.md.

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
