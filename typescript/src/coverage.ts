// Requests, portable coverage evidence, coverage checks and slot acquisition: spec/alg2/04-coverage.md and 06-receipts.md.

import type { Access, Column } from "./internal/acquire.ts";
import { freshBudget, type Limits } from "./internal/budget.ts";
import { compareAcquisition } from "./internal/comparison.ts";
import { assembleReportsIn, type ProbeReports } from "./internal/probe.ts";
import type { IndexName } from "./internal/request.ts";
import { assembleStrictIn, type StrictRead } from "./internal/strict.ts";
import type { Value } from "./value.ts";

export {
  decodeRequest,
  encodeRequest,
  inspectRequest,
  isIndexName,
  isRequest,
  makeRequest,
  Request,
  REQUEST_DOMAIN,
  responseType,
  sameRequest,
  sameScope,
  type Cutoff,
  type DecodeRequestResult,
  type IndexName,
  type MakeRequestResult,
  type RequestFields,
  type RequestInput,
} from "./internal/request.ts";

export {
  decodeEvidence,
  EVIDENCE_MEDIA,
  makeObservation,
  makeReceipt,
  OBSERVATION_ROLE,
  RECEIPT_ROLE,
  type DecodeEvidenceResult,
  type MakeEvidenceResult,
  type Observation,
  type ObservationInput,
  type Qualification,
  type Receipt,
  type ReceiptInput,
} from "./internal/evidence.ts";

export {
  type Candidates,
  type Disposition,
  type Lookup,
  type Pin,
  type RosterEntry,
} from "./internal/coverage.ts";

export {
  checkResponse,
  Coverage,
  decideCoverage,
  IndividualResponse,
  inspectCoverage,
  inspectResponse,
  isCoverage,
  isIndividualResponse,
  rowEvidence,
  type BodyEvidence,
  type CoverageFields,
  type CoverageResult,
  type IssuerEvidence,
  type ResponseFields,
  type ResponseResult,
  type RowEvidence,
} from "./internal/decisions.ts";

export { type Access, type Column, type StrictAnswer } from "./internal/acquire.ts";
export { type DemandEntry, Demands } from "./internal/demands.ts";
export { demandAt, demandCount, isDemands } from "./internal/demands-api.ts";
export { type Contribution } from "./internal/links.ts";
export {
  contributorsAt,
  inspectStrict,
  isStrictRead,
  strictDemand,
  strictMisses,
  strictRange,
  StrictRead,
  strictValue,
  type StrictDemandLink,
  type StrictFields,
  type StrictRange,
} from "./internal/strict.ts";
export {
  inspectReports,
  isProbeReports,
  ProbeReports,
  reportAt,
  reportsValue,
  type ReportLinks,
  type ReportsFields,
} from "./internal/probe.ts";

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
