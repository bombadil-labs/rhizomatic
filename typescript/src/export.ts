// The sender of one exact Replay export: spec/alg2/16-files.md §§1, 4 and 5, under the local policy
// of docs/alg2/4-24-export-replay.md. The record comes from ./retain.ts (4.17); the recipient's
// checks are ./file.ts (4.21) and ./reproduce.ts (4.20), unchanged.
//
// exportReplay(record, policy, meter?, limits?) is one decision to send, for a trusted local sender.
//
// Inputs. record is a ReplayRecord sealed by runReplay, or null for a run that refused. policy is the
// sender's local disclosure policy for one intended recipient and purpose: a synchronous function
// that closes over them, or undefined or null for no policy. meter is an ExportWork; limits lower the
// two ceilings below. Validation in this order, each misuse a TypeError: the meter (a genuine
// ExportWork, never a proxy), the limits, the record (null or a genuine record; a forged or proxied
// record is refused), the policy (a function, undefined or null; any other value throws even with a
// null record). After validation a null record or an absent policy gives unavailable without
// visiting a member. There is no entry from a decoded Replay, an execution grant, a bare success or a
// caller's list of dependencies: only a record that 4.17 sealed after one authorized success.
//
// The selection (16 §4). The record's own retained bytes are read in place, in this walk order:
//   1. the Replay, the evaluation, the Basis and the root invocation (files §6 step 1);
//   2. every distinct standalone program of the pinned closure in first-visit order (graphPrograms
//      and graphProgram of ./program.ts over the root's selection), unused imports included; then
//      the body of every selected publication in selectionLinks order, once per link, even where
//      several paths share one body;
//   3. each Basis table entry once, in table order (the evaluation's request order): for each
//      accepted issuer in Key order its pinned observation, silence included, then its receipt when
//      present; then, for an entry with a strict use, the supporting body of each response row in
//      typed order, proof rows included and repeated for each row. An entry used only by probes
//      contributes its coverage alone; a later strict use of the same entry supplies the rows once,
//      because the record keeps one entry per table position.
// Nothing else enters: no pointer target, no look inside an opaque context or a Bytes payload, no
// unselected candidate or publication, no loose proof, no standalone response or call item. The
// evaluation carries the coverage proofs and the Basis the strict responses (16 §4), so neither is
// copied out as a member. Nothing is executed, resolved, bound, routed, signed, verified or read
// again from a host input or store.
//
// Positions. A successful export also returns the file position of every appearance of that walk, in
// walk order, each use of a shared body included: a local account of each inclusion, never part of
// the file. Entry p's first appearance is at index 4 + P + L + Σ over q < p of (Iq + Zq + Rq), with
// P = graphPrograms of the root selection's graph, L = selectionLinks, Iq the accepted issuers of
// entry q, Zq those with a receipt and Rq the rows of q's strict response (0 for a probe-only entry):
// inspectCoverage and inspectResponse of the entry from replayRecordEntry give each count.
//
// The file (16 §1). Equal bytes merge into one member whatever storage holds them, members are ordered
// by unsigned octets, a proper prefix first, and the envelope ["rhizomatic.file", 2, "preview.1",
// items] is written once with nothing added.
//
// Why every member passes its standalone check (16 §2), so no export omits one. The record exists only
// after the 4.17 driver completed one authorized success: the evaluation and Replay were each checked
// and sealed by the default 4.16 reader (./internal/retain.ts); the Basis by the default 4.9 reader
// when 4.10 assembled it (./internal/produce.ts); the root by the 4.7 producer under chapter 13 and the
// invocation reader's ceilings (./internal/root.ts); each program by the chapter 11 standalone check
// that resolved the selection's graph (./internal/program.ts); each publication body by chapter 02 at
// admission (./internal/publication.ts); each observation and receipt by chapter 02 when its coverage
// was decided (./evidence.ts, ./internal/coverage.ts); and each row body by chapter 02 as an accepted
// candidate of its individually valid response (./internal/response.ts). The same construction rules
// out a missing link: a decided coverage holds the pinned observation of every accepted issuer and
// the receipt of every issuer that spoke; every row of an individually valid response indexes a kept
// body; the root binding holds the resolved graph and every selected link. So no required member can
// be absent from a record, and no way to build an incomplete record is added here.
//
// Disclosure. Before anything is written the policy is asked once per distinct member, in file order,
// with frozen metadata only: the record's retained Replay digest (the association), the member's file
// position, the distinct member count, its standalone length and its SHA-256, both digests as
// lowercase hex. A grant covers that entire member, embedded data included, in every role it has in
// this one disclosure. Only the literal true grants. The first other return (false, undefined, a
// truthy object, a promise) stops at once with unavailable; an exception propagates. Nothing grants
// across calls: a decision about another recipient, run or attempt is the policy's own business and
// this function keeps none. The policy is a local check, never a callback to the recipient.
//
// Result. Success gives fresh file bytes, the SHA-256 of those bytes and the positions, all owned by
// the caller. Unavailable gives { ok: false, reason: "unavailable" } with no bytes, digest, positions
// or partial result; the meter still shows the work and decisions so far. No prefix is streamed and
// the record never changes. A local ceiling throws ExecutionLimit with the earlier charges intact.
//
// Trust boundary. Run only trusted sender code, including the policy, in this JavaScript realm.
// Code that replaces built-ins can intercept borrowed bytes and corrupt the record.
// Only ./internal/export.ts holds the key to the retained storage accessors. Direct imports
// require the same key. The returned file owns its bytes. Each policy call receives just
// strings and numbers. Each export has its own
// allowances and state, so a policy may call exportReplay again, with the same record and meter.
//
// Work and storage. Ceilings: 65,536 selection appearances, each checked before it is admitted, and
// 67,108,864 encoded file octets including framing, checked after merging and before any policy call
// or output buffer. The appearance lengths are only added up (selectedOctets, files §6's descriptive
// total); that sum is no work on bytes and no ceiling. For s appearances, d distinct stored items and m
// members of M octets in a file of F octets: O(s) to walk and group by storage identity (one Map
// lookup and one position write each, no copy, comparison or charge per row of a shared body);
// O(d log(d + 1)) byte comparisons in a stable merge sort plus d − 1 to merge equal neighbours, each
// charged the prefix it examined; M octets hashed for the policy and F for the file; one copy of each
// member into the file. On paper, with s ≤ 65,536 and B the octets of the d stored items: each merge
// round advances every item once and a comparison examines at most the advancing item's length plus
// one, so at most (B + d)(⌈log2 d⌉ + 1) octets are examined, about 17 (B + d) at the ceiling. B is
// storage the record already holds, admitted under the run's own ceilings; no comparison runs per
// row of a shared body, and the 67,108,864-octet file ceiling is checked before any hash or copy of
// a member. No import path beyond the recorded links is enumerated, no earlier selection is
// scanned per row and the file is not scanned per grant. Transient storage: the storage Map and the
// appearance array (s), the stored list and two Int32Arrays of the order and member numbers (d), the
// member list (m) and one frozen metadata record at a time. Retained: the returned file and positions.
// Counters (ExportWork): exports, available, unavailable, selections, selectedOctets, lookups, stored,
// entries, issuers, rows, members, memberOctets, comparisons, compared, positions, sizedOctets,
// decisions, hashes, hashedOctets, copies and writtenOctets.

import { EXPORT_LIMITS, exportReplayWith, ExportWork, type DisclosurePolicy, type ExportLimits, type ExportReplayResult } from "./internal/export.ts";
import type { ReplayRecord } from "./internal/retain.ts";

export { EXPORT_LIMITS, ExportWork, type DisclosurePolicy, type ExportLimits, type ExportReplayResult, type MemberDisclosure } from "./internal/export.ts";

/** One decision to send the exact export of a retained Replay (see the module comment). */
export function exportReplay(
  record: ReplayRecord | null,
  policy: DisclosurePolicy | null | undefined,
  meter: ExportWork = new ExportWork(),
  limits: ExportLimits = EXPORT_LIMITS,
): ExportReplayResult {
  return exportReplayWith(record, policy, meter, limits);
}
