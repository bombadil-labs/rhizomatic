// Exact Replay file export: spec/alg2/16-files.md §§1, 4 and 5.

import { EXPORT_LIMITS, exportReplayWith, ExportWork, type DisclosurePolicy, type ExportLimits, type ExportReplayResult } from "./internal/export.ts";
import type { ReplayRecord } from "./internal/retain.ts";

export { EXPORT_LIMITS, ExportWork, type DisclosurePolicy, type ExportLimits, type ExportReplayResult, type MemberDisclosure } from "./internal/export.ts";

export function exportReplay(
  record: ReplayRecord | null,
  policy: DisclosurePolicy | null | undefined,
  meter: ExportWork = new ExportWork(),
  limits: ExportLimits = EXPORT_LIMITS,
): ExportReplayResult {
  return exportReplayWith(record, policy, meter, limits);
}
