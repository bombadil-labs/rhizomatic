// Exact Replay file export: spec/alg2/16-files.md §§1, 4 and 5.

import { freshBudget, type Limits } from "./internal/budget.ts";
import { exportReplayIn, type DisclosurePolicy, type ExportReplayResult } from "./internal/export.ts";
import type { ReplayRecord } from "./internal/retain.ts";

export { type DisclosurePolicy, type ExportReplayResult, type MemberDisclosure } from "./internal/export.ts";

export function exportReplay(
  record: ReplayRecord | null,
  policy: DisclosurePolicy | null | undefined,
  limits?: Limits,
): ExportReplayResult {
  return exportReplayIn(record, policy, freshBudget(limits));
}
