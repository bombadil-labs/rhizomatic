// Standalone evaluation and Replay items: spec/alg2/15-replay.md §§1–3 and 5.

import { decodeReplayWith, REPLAY_LIMITS, ReplayWork, sameReplayItemWith, type DecodeReplayItem, type ReplayItem, type ReplayKind } from "./internal/replay.ts";

export {
  evaluationAuthentication, evaluationAuthentications, evaluationContext, evaluationInvocation, evaluationRequest, evaluationRequests,
  evaluationRevision, evaluationRevisions, isReplayItem, replayBasis, replayEvaluation, ReplayItem, replayItemBytes, replayItemDigest,
  replayItemKind, replayItemLength, ReplayWork,
  type DecodeReplayItem, type ReplayKind, type ReplayRefusal,
} from "./internal/replay.ts";

export function decodeReplayItem(domain: ReplayKind, bytes: Uint8Array, expected?: Uint8Array, meter: ReplayWork = new ReplayWork()): DecodeReplayItem {
  return decodeReplayWith(domain, bytes, expected, meter, REPLAY_LIMITS);
}

/** Whether two items of the same kind are byte-equal: lengths, then octets through the first difference. */
export function sameReplayItem(a: ReplayItem, b: ReplayItem, meter: ReplayWork = new ReplayWork()): boolean {
  return sameReplayItemWith(a, b, meter);
}
