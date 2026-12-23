// Standalone evaluation and Replay items: spec/alg2/15-replay.md §§1–3 and 5.

import { freshBudget, type Limits } from "./internal/budget.ts";
import { decodeReplayIn, sameReplayItemIn, type DecodeReplayItem, type ReplayItem, type ReplayKind } from "./internal/replay.ts";

export {
  evaluationAuthentication, evaluationAuthentications, evaluationContext, evaluationInvocation, evaluationRequest, evaluationRequests,
  evaluationRevision, evaluationRevisions, isReplayItem, replayBasis, replayEvaluation, ReplayItem, replayItemBytes, replayItemDigest,
  replayItemKind, replayItemLength,
  type DecodeReplayItem, type ReplayKind, type ReplayRefusal,
} from "./internal/replay.ts";

export function decodeReplayItem(domain: ReplayKind, bytes: Uint8Array, expected?: Uint8Array, limits?: Limits): DecodeReplayItem {
  return decodeReplayIn(domain, bytes, expected, freshBudget(limits));
}

/** Whether two items of the same kind are byte-equal: lengths, then octets through the first difference. */
export function sameReplayItem(a: ReplayItem, b: ReplayItem): boolean {
  return sameReplayItemIn(a, b);
}
