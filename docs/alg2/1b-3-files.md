# 1B.3 · Exchange one signed claim

**Landed in [PR #282](https://github.com/bombadil-labs/rhizomatic/pull/282) · historical brief** of [unit 1B](03-signed-claim.md). One TypeScript
PR to `alg2`. Send P alone, then A. A second reader
must recover the exact [278-octet claim](../../vectors/alg2/files/claim.cbor)
without the signing key, regardless of order or retries. Keep three
questions separate. Which bytes arrived? What signatures check here?
Is this the exact set I expected?

Use [16 §§1–3 and 5](../../spec/alg2/16-files.md),
[01 §4](../../spec/alg2/01-values.md#4-body-identity-and-evidence),
[02](../../spec/alg2/02-assertion-bytes.md) and
[03](../../spec/alg2/03-proofs.md). See the
[file cases §§1 and 3](../../vectors/alg2/files.md) and the
[portable contract](../../vectors/alg2/claim.md). No Replay or source
coverage. Every selection here is local and explicit.

## Operations in the private witness

Use typed results, Uint8Array octets and existing refusal conventions.
Keep the following operations separately testable. Names below are
descriptive. No public API commitment.

1. **Encode an envelope** from a finite list of nonempty byte sequences.
   Deduplicate exact bytes and sort as in §1. Return bytes and SHA-256
   digest. Empty list is valid. A zero-length member is API misuse here.
   This low-level writer may reproduce even a file with refused members.
   It makes no claim of conforming export.
2. **Read an envelope** from bytes and an optional 32-octet file digest.
   Apply §1 in order. Return the digest and exact member bytes in file
   order. Wrong argument kinds or pin length throw TypeError. Never sort,
   deduplicate or inspect members first. No partial set on failure.
3. **Inspect** each member of an accepted file independently under §2.
   Preserve the original bytes and position alongside each outcome,
   including refusals. Separate the one-member operation so a later
   carrier can use it. A body supplies its validated Ref. A proof
   supplies shape and its stated Ref only. Neither requests the other.
   Apply framing, recognized domain and binding in that order. A signing
   message, nested file or unknown domain gives member `invalid-encoding`.
   For another recognized domain with the supported binding, stop with
   an explicit local capability error and no completed inspection.
   A wrong binding on a recognized domain still gives `unsupported`.
   Never inspect the payload of an ordinary Bytes target.
4. **Export a signed claim** from body bytes and an explicit list of
   proof bytes. Preserve body refusal before checking the selection.
   Verify every distinct selected proof against the accepted body.
   Require at least one author proof. Any rejected selection, including
   one bad extra, gives `unavailable` without file bytes. On success
   emit precisely that canonical envelope and digest. No new signature.
5. **Receive and resolve** from a finite list of file byte sequences
   and a required 32-octet assertion Ref. This batch operation accepts
   only deliveries of bodies and shaped proofs. For each file in input
   order, read the envelope, then inspect members in file order. Stop at
   the first envelope refusal, member refusal or capability error. Do
   no later work. Report a refusal with its location and no combined
   answer. Capability and execution errors escape. Standalone inspection
   in operation 3 still continues past ordinary member refusals.

   Union the exact accepted members. Pass every accepted body, as Ref
   and exact bytes, through the tested index without any earlier
   digest-only deduplication. Index proofs by their stated Ref. Resolve
   only the requested Ref. Retain unequal body candidates and refuse
   `identity-conflict` only on lookup of the conflicted Ref.

   With no body, return empty verified proof and signer lists with
   `author = null`, including for no deliveries. With a unique body,
   return its exact bytes, the distinct verified proof bytes for it,
   the distinct signer keys and the Boolean author membership.
   Also return the distinct shaped proof bytes naming the requested
   Ref that did not verify. They are pending if the body is absent.
   With a unique body they failed the predicate. They supply no signer
   and remove no support. Order all three lists by unsigned bytes.

   The caller's files remain the retained delivery. Never verify
   unrelated proofs or use prior calls as hidden holdings. The body
   and verified proofs must suffice to request a new export.

The received set can support authorship while differing from an expected
export. Check an exact commitment by the file digest or exact members.
Nothing establishes that all signatures in the world were supplied.

## Reuse and bounds

- Reuse the restricted reader, byte writer, body acceptance and proof
  checks. Factor internal functions as needed. Keep the 1B.1 and 1B.2
  APIs. A public operation must never trust a caller's purported
  validation result. Keep checked inputs stable through hashing,
  verification and retention, including shared buffers. No result
  aliases caller storage. Host and unexpected provider errors propagate.
- A file is an explicit batch. Bound lengths and counts against remaining
  input before allocation. Apply chapter 02's size limit. Charge input
  bytes, integer work, copies, member comparisons and retained results.
  Check adjacent members on read. Allow O(n log n) comparisons on write.
  No repeated concatenation of growing buffers.
- Replace the shared framing stack with one count of outstanding items.
  Start with one. Each item consumes one, and a definite array adds its
  child count. A bignum tag adds one and still constrains the next item
  to a canonical magnitude. Check the count against remaining octets
  before narrowing or adding. Zero must coincide with end of input.
  This pass needs no parent boundaries. The layout reader checks those.
  Preserve all existing outcomes without imposing a new depth cutoff.
- Decode and hash a body at most once per delivered occurrence, once
  for export. Within a batch, check each distinct relevant proof at
  most once. No body rehash or file scan per proof. Preserve exact
  equality inside any digest bucket. Use an internal index operation
  for the symbolic conflict test. Keep fake hashes out of production.
- Edit only `typescript/src/` and `typescript/test/`. No new dependency,
  shared fixture, workflow, archive, store, AT, CLI product or release.
  Preserve all provisional correction checks.

## Command and evidence for merge

1. Run `npm ci` and `npm run check` in `typescript/`. Extend
   `node test/claim-runner.ts <suite-path>` to all six operations.
   Pass the actual [claim.json](../../vectors/alg2/claim.json) directly
   on Node 24.0.0 and local Node 24. Independently check the existing
   raw hash, six counts and every ordered actual row. Expect **101**
   rows. File gives 10 successes, 3 invalid encodings, 1 unsupported,
   4 invalid files and 1 address mismatch. Export gives 2 successes
   and 4 unavailable. All 6 receives succeed.
2. Preserve suite validation, body round trips, proof identity and
   diagnostics. Replace the old exclusions with positive mixed and
   single-operation tests. For every successful file row, re-encode
   from all members including refused ones and compare exact bytes.
   Report only the portable fields. A violated export body or receive
   precondition, unsupported inspection, malformed suite or host error
   gives exit 2 and no rows. An ordinary member refusal in a file row
   is data. A mismatch gives exit 1, named IDs and all actual rows.
   Exercise a changed expected signer list, malformed new shapes,
   missing file, late failed precondition and shortened inventory.
3. Match all five lengths and digests in file cases §1 and the actual
   claim fixture. Check the [extra file field](../../vectors/alg2/claim.md#checks-beyond-the-json-suite),
   ordering by member bytes versus length, proper prefixes, duplicate
   input, huge advertised lengths and competing faults. A wrong pin on
   a valid envelope containing a malformed member gives address mismatch.
   A bad envelope with a wrong pin fails before the pin. Preserve the
   earlier deep wrapper tests and add nested siblings, empty arrays,
   required bignum payloads, truncation and trailing bytes.

   Apply each edit to claim.cbor independently with no pin. Maintain
   well-formed CBOR, adjusting outer lengths as needed.

   | Edit | Expected |
   |---|---|
   | Last domain octet `65` → `66` | `invalid-encoding` |
   | Profile `preview.2` | `unsupported` |
   | Array holding only the file domain | `unsupported` |
   | Generation 3 and a fifth field | `unsupported` |
   | Three fields, items missing | `invalid-file` |
   | Items is null or a Bstr | `invalid-file` |

   Check all ten recognized but unimplemented domains in chapter 16 §2.
   Each gives the capability error with a supported binding and
   `unsupported` with a wrong binding. A malformed program inside an
   ordinary assertion stays opaque. For a file containing the single
   octet `00` as its first member and a well-bound standalone program
   second, receive stops at the first member's `invalid-encoding`.
   Standalone inspection reaches the capability error and does not
   complete.
4. Demonstrate P pending, A alone unsigned, both together verified,
   C alone with A insufficient for signed export, and P plus P2 yielding
   two proofs and one signer. A sorted invalid extra alongside P leaves
   K verified, changes the digest and defeats export of the full selection.
   Test split, regrouped, repeated and reversed deliveries, an unrelated
   claim, a local fork and removal without changing the retained delivery.
   Check stability after input mutation.

   Compare P alone with no delivery, A plus bad P with A alone, and
   A plus P and bad P with A plus P. In each pair the portable fields
   agree. Only the first selection has an unverified proof, pending
   in the first pair and failed in the others. Use the last-bit change
   to P from file cases §1. Request A, B and an absent Ref separately
   from the same batch holding A, B, P and Q. Expect only P, only Q
   and no proof with `author = null`, respectively. Resolve symbolic
   unequal bodies at one Ref in both orders through the same index
   used by receive. Another Ref still resolves despite that conflict.
   Repeated equal bodies must still resolve.
5. Show work counts on a small batch with duplicates and unrelated proofs.
   In disposable copies bypass strict order and separately drop a bad
   selected proof on export. Require named failures for both. Bound
   probes by timeout, Node heap and four workers. Restore from saved
   copies. Report revision, commands, exits, costs, gaps and limits.
   Return any contract disagreement to Astra. Never derive expectations
   from the witness.

After merge, check the [unit exit criteria](03-signed-claim.md) before
choosing the next slice. Record which member operations a carrier can
reuse and what still prevents a reader from checking a real lab delivery.
