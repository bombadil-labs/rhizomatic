// Member file packaging, claim exchange and Replay file export: spec/alg2/16-files.md.

import { freshBudget, type Limits } from "./internal/budget.ts";
import { exportReplayIn, type DisclosurePolicy, type ExportReplayResult } from "./internal/export.ts";
import type { ReplayRecord } from "./internal/retain.ts";

export {
  encodeFile,
  exportClaim,
  FILE_DOMAIN,
  inspectFile,
  inspectMember,
  MEMBER_DOMAINS,
  readFile,
  receiveClaim,
  type ExportResult,
  type FileRefusal,
  type InspectedMember,
  type InspectResult,
  type MemberOutcome,
  type MemberRefusal,
  type MemberRefused,
  type ReadResult,
  type ReceiveResult,
} from "./internal/file.ts";

export { type DisclosurePolicy, type ExportReplayResult, type MemberDisclosure } from "./internal/export.ts";

export function exportReplay(
  record: ReplayRecord | null,
  policy: DisclosurePolicy | null | undefined,
  limits?: Limits,
): ExportReplayResult {
  return exportReplayIn(record, policy, freshBudget(limits));
}
