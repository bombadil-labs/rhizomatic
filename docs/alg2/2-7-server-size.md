# 2.7 · Which members fit this server?

**Landed in [PR #289](https://github.com/bombadil-labs/rhizomatic/pull/289) · historical brief** of [unit 2](atproto.md#unit-2). One private trial PR.
Can a reader recover Maximum when the server allows 8 MiB, and tell
why the same member did not travel under the default settings? Can
an author detect an oversized selection before writing any of it?

Extend only [the trial](../../typescript/trials/pds/README.md).
Keep [2.5](2-5-local-pds.md) and [2.6](2-6-signed-blob.md) working,
including their controls, isolation, timeouts, cleanup and secrets
rules. Use the same locked PDS 0.7.1, disk storage, disposable local
accounts and create-only writes. No new dependencies or witness changes.

## Keep the selection intact

Before broadening the fixtures, close the gap in the trial’s
`recover` helper. The reader selects deliveries explicitly. Report
the admitted sources, gaps and evidence for the requested Ref even
when the exact signed export is unavailable. Require every read to
succeed and the export to contain exactly the distinct selected
members under [chapter 16 §3](../../spec/alg2/16-files.md#3-export-one-signed-claim).
The trial already encodes the admitted members for receipt. Comparing
that file with the proposed export suffices once gaps are ruled out.

Exercise the same recovery path with the following selections. For
each, keep the verified K and true author flag. Count repeated reads
as sources and identical members once in the file.

| Reads | Gaps | Signed export |
|---|---|---|
| A, P, and P with its last bit flipped, admitted at its own recomputed key and CID | 0 | None |
| A, P, and separately either Proof for Large or Large itself | 0 | None |
| A, P, A from the second repository | 0 | The exact 278 octets |
| Proof, good Large, failed second read of Large | 1 | None |

Show the first row returning the smaller file on the landed code.
This is an export condition. An independent selection of the good
pair still works. Use fixture or control deliveries for extra cases.

## Change one setting

Use the [§5 recipes and identifiers](../../vectors/alg2/at-records.md#5-signed-assertions-at-the-size-boundaries).
Astra independently replaced A’s target, encoded the records by hand
from [chapter 17 §§1–2](../../spec/alg2/17-at-records.md) and checked
the member hashes, record CIDs and raw CIDs. Generate large inputs
locally. Compare to those fixed values before any write. Inline,
Maximum and Over are bodies without proofs. A recovered body alone
gives no signer, false author and no signed export. Inclusion stays
unproven. Do not generate signatures.

1. Check the planned selection [Inline, Maximum, Over] before any
   upload or create. Over is a valid 8,388,609-octet assertion with
   the published Ref. The carrier cannot prepare it. Require an
   unavailable selection and zero writes, including for Inline.
   Use one selection writer here and for the Inline and Maximum
   writes below. Through that writer and the control server, show
   that [Inline, Maximum] sends exactly create, upload, create.
   Count requests at the server for both selections. Each subsequent
   case has its own authorized selection.
2. In a fresh default run keep the original 30 checks. Separately
   write and read Inline, 32,768 octets in a 32,809-octet record.
   Require byte equality from the reply and no blob operation for
   Inline. Large must still use the blob path.
3. In that run make one deliberate upload probe with Maximum,
   8,388,608 octets, application/octet-stream and exact Content-Length.
   The default limit is 5,242,880. Require evidence of size rejection,
   no create and no read for Maximum. The pinned XRPC source maps an
   excessive declared length to HTTP 413. Record the actual response.
   Report these outcomes separately.
   - An exact signed export is unavailable. Show gaps and evidence.
   - A member has no carrier record.
   - The server refused the upload. Show the complete HTTP 413
     response’s error name and the effective upload limit.
   - The upload was interrupted. No complete response arrived.

   Only the third establishes a server size limit. In separate controls,
   send 413 as soon as the request head arrives without reading the
   body, then test a connection reset before any response. Neither
   allows a create. Never classify a reset as a size refusal. If a
   reset hides the 413 in the service run, fail the run. Do not retry
   within it. Report a discrepancy to Astra if the service differs.
4. Start a separate fresh run with only the service upload limit
   changed to 8,388,608 (`blobUploadLimit` in the settings passed to
   `envToCfg`). Check the effective limit in both runs, for example
   via describeServer. Use the same Maximum bytes. Require a matching
   upload descriptor, one create with the expected path and record CID,
   one unauthenticated record read and one unauthenticated blob read.
   Apply the 2.6 checks including the selected CID before download.
   Require the recovered bytes to equal Maximum and retain the source
   DID, key, record CID and raw CID. No other account, prior download
   or preparation can supply a missing read.

## Bound each transfer

On getBlob use the selected member’s exact length as the inclusive
body ceiling, at most 8,388,608. Never take this bound from an unchecked
reply. Keep Large at 32,769. Retain the 1 MiB JSON, 16 KiB header and
10 second absolute request limits. Check declared lengths before
buffering and each chunk before retaining it. Keep the existing
record ceiling and the 60 second startup and five minute run limits.
Work is linear in the bytes plus existing inspection and proof costs.

Through the same client and isolated controls, require a complete
chunked Maximum to pass. One extra byte, declared or chunked, stops
without delivery. A complete one-byte-short body or one changed byte
at the same length gives `blob-mismatch`. For each failure require
no admitted body, no follow-up and no fallback to the known bytes.
Keep the Large overflow controls. Show that HTTP 413 on upload
prevents a create. Clarify the HTTP comment and report. The received
body count is unknown if the head is refused before counting starts.
Record request body length separately from evidence of bytes actually
received by a server that rejects early.

## Evidence for merge

Repeat the two settings from clean state twice on Node 24.14.0.
Record each request once inside the `http.ts` transport with method,
operation and member when applicable. Exclude secrets. After startup
require the exact ordered requests for each scenario, including the
refused upload. Keep separate expected check lists for the two settings.
The command passes only if both settings ran and both lists are complete.
Fail on an unexpected outcome or incomplete cleanup.
Report per scenario the effective setting, calls, statuses, lengths,
digests, costs and limits. Keep identifiers and outcomes separate
from credentials. Run the trial typecheck, tests and existing mutations.
Show named failures when allowing a partial signed export, ignoring
a gap, writing Inline before checking Over, giving every download
the full 8 MiB allowance, reporting any failed upload as a size
refusal, or sending a second getBlob.
Use disposable copies, at most four workers,
a 512 MiB Node heap and a 180 second timeout per mutation. Run the
ordinary witness install, npm run check and all 101 portable cases
on Node 24.0.0 and 24.14.0. Keep the trial install and offline native
build separate.

Defer media detection, earlier uploads with different metadata,
reconciliation and retries. No live work, archive change, release,
repository proof, typed value support or general client.
