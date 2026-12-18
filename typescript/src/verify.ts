// Verifying a support report against the intended results (spec/alg2/12-result-bytes.md §4, "To
// verify a comparison") under the local policy of docs/alg2/4-4-verify-support.md.
//
// verifySupport takes a sealed SupportReport of ./support.ts, received or computed locally (both
// undergo exactly the same checks), the recipient's two independently established side records in
// direction order, a synchronous lookup in one fixed local table and an optional VerifyWork. The
// caller chooses these inputs and authorizes their use. The verifier never takes an expectation
// from the report. It returns exactly one of four private answers about the comparison:
//
//   verified           the specified comparison follows from these inputs;
//   failed             a side field differs, a resolved item is not a valid success at the level
//                      named, or the recomputed report's bytes differ;
//   unverified         some requested success has no supplied item;
//   identity-conflict  unequal items match one requested digest.
//
// None of these confers authority, changes an evaluation outcome or attaches to the report. It
// cannot tell Start from Restore when their supplied records are identical, authenticate a run or
// establish what a unit means.
//
// Expectations. Each side gives an expected program pin, a verdict label, a support label, a unit,
// an actual pin or an explicit null, then the observation, read once each in that order: a success
// as { level, digest } (level "answer" or "candidates", read before the 32-octet digest), a sealed
// 4.2 refusal, or "missing", "withheld" or "interrupted". A sealed success as an expectation throws
// TypeError: only the lookup supplies success bytes. Each pin and digest is copied when read; Text
// must be well-formed and is kept exactly, empty or conflicting. Both expectations are owned before
// anything is compared. A malformed host input, a forged or proxied handle or meter, a lookup that
// is not a function or a malformed reply throws TypeError. Host exceptions escape unchanged.
//
// Order. (1) Compare all six fields of each side exactly, before then after, up to the first
// difference: failed, before any lookup. (2) Ask the lookup once per distinct success digest in
// first-use order, including on status and whatever the pins, labels or units say, each time with a
// fresh copy of the digest; never for a program or a refusal. Each reply is a dense Array: its
// length is read once, each own entry once in order, and each view is snapshot at once. Both
// requests finish even when the first reply is empty. (3) Every snapshot is hashed with SHA-256 and
// matched against either requested digest, whichever reply carried it; unrelated items are dropped.
// At each address byte-equal copies collapse; an unequal match gives identity-conflict, before any
// decoding and even when the other digest has no match. (4) Otherwise any digest with no match gives
// unverified, with no decoding. (5) Each use in order: a new digest is decoded once by a fresh 4.2
// reader with its fraction budget, given the expected digest; then the use's level is required.
// A decoder error, a refusal or another level gives failed at the first such use, before the next
// item is decoded. No projection or upgrade. (6) The 4.3 calculation runs once on the expectations
// and the resolved results, even for two nonsuccesses, with a fresh meter; its report's bytes are
// compared with the report's, length first then every octet up to the first difference: verified
// exactly on equality. No shortcut on a shared digest, identical sides, outcome or row counts.
//
// Limits, per check and fresh each time, inclusive: 16,777,216 UTF-8 octets for the six Texts
// together (each bounded by its UTF-16 length before its UTF-8 length is measured), at most two
// lookups, 64 candidate views and 33,554,432 supplied octets across both replies, each view at most
// 16,777,216 octets. The remaining view count is checked before any entry of a reply is read and
// each view's true extent before it is copied. The 4.2 and 4.3 ceilings apply to each decoding and
// to the recomputation, whose comparison guard can stop on two inputs that each fit their reader.
// Any excess throws ExecutionLimit with no answer, including during decoding or recomputation.
// Absence and conflict are decided before any decoding, so an unusable item at one digest cannot
// cross a reader limit while the other digest is missing.
//
// Work. A VerifyWork only accumulates: checks, Text octets, octets copied (pins, digests, request
// digests and snapshots), side fields and refusal steps compared, lookups, views and supplied
// octets, SHA-256 calls and octets over snapshots, comparisons with a representative and their
// octets, distinct decodes, recomputations and report octets compared. It also sums the counts of
// each fresh 4.2 reader and 4.3 meter, including their own copies and hashes, even when they stop.
// Outside the counters: each 4.2 reader copies its item once more and hashes it once more; the
// recomputation copies the pins and digests again and writes a report, which is dropped. Storage is
// bounded by reached inputs: one representative per requested digest and the snapshot in hand.
// Nothing is retained after return; no result, recomputed report or candidate escapes.

import { VERIFY_LIMITS, verifySupportWith, VerifyWork, type ExpectedSide, type Lookup, type Verification } from "./internal/verify.ts";
import type { SupportReport } from "./support.ts";

export { VerifyWork, type ExpectedSide, type ExpectedSuccess, type Lookup, type Verification } from "./internal/verify.ts";

/** Check one report against the recipient's expectations and supplied items (see the module comment). */
export function verifySupport(report: SupportReport, before: ExpectedSide, after: ExpectedSide, lookup: Lookup, meter: VerifyWork = new VerifyWork()): Verification {
  return verifySupportWith(report, before, after, lookup, meter, VERIFY_LIMITS);
}
