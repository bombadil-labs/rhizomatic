# 2.6 · Recover a signed claim whose body travels as a blob

**Landed in [PR #288](https://github.com/bombadil-labs/rhizomatic/pull/288) · historical brief** of [unit 2](atproto.md#unit-2). One private trial PR.
A reader has the proof and a matching record. Can they show that
the body came from the blob response and keep the proof pending
when that response is missing or wrong?

Extend only [the local trial](../../typescript/trials/pds/README.md).
Keep the [2.5](2-5-local-pds.md) service version, default upload limit,
disk storage, namespace and identity checks, disposable accounts,
deadlines, secrets policy and all inline cases. No new dependencies,
witness edits, live service, public account or publication. Use one
of the same fresh accounts for both new records. No retries or
changes to existing records. Run the new scenario in each normal run.

## Before another service run

Keep cleanup working when the output reader goes away. Fable observed
a closed stdout after the first summary leaving the next run’s private
directory behind. Treat a write failure as cancellation. Stop services,
remove the directory, start no further runs after detecting the error
and exit nonzero. Wait for each summary write to complete before
starting another run or choosing the exit code. Test a pipe broken
before a later run and one broken at the final summary. Use a private
temporary parent, check for leftover processes and directories and
bound each test even on failure. Run the outer Node process directly. Keep
the distinction between signalling npm and signalling the process
group in the instructions.

## One selection

Use [the §5 cases](../../vectors/alg2/at-records.md#5-signed-assertions-at-the-size-boundaries)
and [chapter 17](../../spec/alg2/17-at-records.md). Before writing,
construct Large from A as specified and take the exact 167-octet Proof
from its inline fixture. Do not sign. Verify [Proof against Large](../../spec/alg2/03-proofs.md#3-checking-one-proof-against-a-body) and check K, both keys, both record
CIDs, raw CID and prepared binary records against §5. Build the expected
file directly from the [chapter 16](../../spec/alg2/16-files.md)
headers and fixture members. Astra independently repeated this with
literal bytes, SHA-256 and base32. Proof followed by Large gives
32,970 octets and digest
`efefd01f95eea03ad881faac4d77c0425f3ab9228ff65e4f1beb4c867ff2d583`.

1. Create Proof and fetch it before uploading Large. As in 2.5,
   omit validate, check each create acknowledgment against the exact
   URI and CID, and use unauthenticated reads. Proof alone is pending.
2. POST the 32,769 original octets to `com.atproto.repo.uploadBlob`
   in that account’s session with Content-Type application/octet-stream.
   Require a successful JSON reply holding just blob. Check all four
   descriptor fields including the link, media type and integer size
   against the prepared Large record before sending any record for
   Large. Preserve duplicate names and number spelling for this check.
   One way is to insert the collection $type field into the raw outer
   object and check that record against the expected key, CID and
   uploaded bytes with the existing JSON carrier checker. Discard any
   candidate from this check. Only a match allows one createRecord
   with the prepared record. Keep upload, acknowledgment and read
   results separate.
3. Fetch Large by the expected DID, collection and key. Use the raw
   getRecord reply through [2.4](2-4-at-reply.md) and [2.3](2-3-at-json.md).
   Require the expected record CID and `blob-unavailable` when checked
   without blob bytes. This establishes the descriptor check through
   chapter 17 §3 step 4, including the link digest against the key.
   At this point show that Proof still has no signer, author null
   and no export. No earlier failure or other record permits a blob GET.
4. GET `com.atproto.sync.getBlob` once with did equal to the requested
   account and cid equal to the raw CID of the selected member. The
   key fixes this CID under §2. Send no credentials. Recheck the original
   extracted record with only the returned bytes through member inspection.
   Keep the queried DID and raw CID with the download and the DID,
   key and record CID with the record. Inclusion stays unproven.
   Recover from these two admitted reads alone. Require only K,
   verified authorship and the exact expected file. Reorder and repeat
   the admitted results without a second request. Expect the same file.
   Never fill a gap from the upload, prepared data,
   a previous download or the expected file.

## Transfer limits and controls

Keep the 2.5 raw head limit, 10-second absolute deadline per request,
no redirects, identity encoding and complete response checks. JSON
responses retain their 1 MiB ceiling. For this selection, accept a
blob response only on HTTP 200 with a single application/octet-stream
media type and no parameters. Bound all getBlob bodies to 32,769 octets
inclusive. Check declared length before buffering and each chunk before
retaining it. Report a transport failure separately from a completed
short or unequal blob. An interruption or limit gives no member or
evidence of absence. Keep work linear in transferred bytes plus the
existing member and proof checks. Count each request and body length,
including failed operations where known. Never log secrets or raw
account replies.

Use the isolated control server through the same client paths. Assert
request order, method, target, authorization presence and exact upload
bytes. For every failed read keep the earlier Proof pending with no
signer, null author and no file. Include a failed download and, separately,
a completed Marked body, each after a successful recovery.

| Case | Required observation |
|---|---|
| Correct upload descriptor with reordered fields | One create for Large |
| Upload fails, or change the link, size, mimeType or $type separately, omit a field, add a field beside blob or inside it, duplicate size or write 32769.0 | No create for Large |
| Wrong getRecord URI, invalid descriptor, wrong advertised CID, valid record for a different member under Large’s key, or a self-consistent descriptor with size 32770 and its own recomputed CID | No blob request |
| Exact blob sent in chunks without a length | Same verified file |
| HTTP 307, missing blob response (HTTP 400 `BlobNotFound`, as this server sends, and 404), JSON media type, compressed response or interrupted stream | Transport failure, no follow-up |
| One byte over, declared and separately chunked | Stop without a delivery |
| Complete 32,768-octet prefix or Marked in place of Large at the same length | `blob-mismatch` |

For the self-consistent descriptor, change only Large’s size from
`19 8001` to `19 8002`. Astra checked the new CID independently by
hashing the resulting 138 octets and applying chapter 17 §2. It is
`bafyreicgnudr2fsdwxnwowhhopyp5xs5gqjdy3vzk743rqkzq3y5m4hgee`.
The carrier reports `blob-unavailable` without a blob for either
descriptor. Only the selected record CID permits this download.

If the upload check uses the JSON carrier reader, exercise a correct
reply padded with 600,000 spaces. It fits the HTTP limit but exceeds
[the reader’s limit](2-3-at-json.md#bounds). Keep the upload unresolved
on this host stop. Send no create and report no record refusal.

## Evidence for merge

Run the trial twice from empty state on Node 24.14.0. Fail it on any
missing operation, skipped check or unexpected server result. Report
settings, versions, actual response metadata, costs and cleanup as
in 2.5. Confirm the original inline checks still pass. Show named
failures on separate disposable mutations that ignore `mimeType` in the
upload reply, fetch before checking the advertised CID, or reuse a
previous download on failure. Keep the four original mutations.
Limit each mutation to 180 seconds, a 512 MiB Node heap and four
workers. On Node 24.14.0 run the trial typecheck and tests. On Node
24.0.0 and 24.14.0 run the ordinary witness install, npm run check
and all 101 claim cases. Keep installs and offline native builds separate.

Report any disagreement to Astra. Defer varying server limits, media
detection on upload, pending upload conflicts, repair and reconciliation.
Marked is only a substitution in the control server here. No typed value,
Replay, inclusion proof, archive change, release or live work.
