// Fixed read and probe acquisition: spec/alg2/04-coverage.md §§1–5 and 06-receipts.md.

import { compareAcquisition } from "./internal/comparison.ts";
import type { Access, Column } from "./internal/acquire.ts";
import { freshBudget, type Limits } from "./internal/budget.ts";
import { assembleReportsIn, type ProbeReports } from "./internal/probe.ts";
import type { IndexName } from "./request.ts";
import { assembleStrictIn, type StrictRead } from "./internal/strict.ts";
import type { Value } from "./value.ts";

export { type Access, type Column, type StrictAnswer } from "./internal/acquire.ts";

export type ProbeAcquisition =
  | { readonly ok: true; readonly reports: ProbeReports }
  | { readonly ok: false; readonly reason: "identity-conflict" | "incomplete" };

export type StrictAcquisition =
  | { readonly ok: true; readonly read: StrictRead }
  | { readonly ok: false; readonly reason: "identity-conflict" | "incomplete" };

export function acquire(
  mode: "probe", index: IndexName, keys: Value, access: Access, at: bigint | null, slot: readonly Column[], limits?: Limits,
): ProbeAcquisition;
export function acquire(
  mode: "strict", index: IndexName, keys: Value, access: Access, at: bigint | null, slot: readonly Column[], limits?: Limits,
): StrictAcquisition;
export function acquire(
  mode: "probe" | "strict", index: IndexName, keys: Value, access: Access, at: bigint | null, slot: readonly Column[], limits?: Limits,
): ProbeAcquisition | StrictAcquisition;
export function acquire(
  mode: "probe" | "strict",
  index: IndexName,
  keys: Value,
  access: Access,
  at: bigint | null,
  slot: readonly Column[],
  limits?: Limits,
): ProbeAcquisition | StrictAcquisition {
  const budget = freshBudget(limits);
  const compared = compareAcquisition({ mode, index, keys, access, at, slot }, budget);
  if (!compared.ok) return compared;
  if (mode === "probe") return { ok: true, reports: assembleReportsIn(index, keys, compared.names, compared.demands, budget) };
  return assembleStrictIn(index, keys, compared.names, compared.demands, budget);
}
