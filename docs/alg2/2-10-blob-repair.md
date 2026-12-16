# 2.10 · Can a reader fetch the blob again?

**Landed in [PR #292](https://github.com/bombadil-labs/rhizomatic/pull/292) · historical brief** of [unit 2](atproto.md#unit-2). One private trial PR.
A record still names Large. The download that worked earlier now
fails. Can an authorized publisher restore access by uploading
the identical bytes once? What can a new reader verify afterwards?

Extend only the [local trial](../../typescript/trials/pds/README.md).
Keep the locked disk-backed PDS 0.7.1, network and PID isolation,
disposable identities, cleanup, secrets rules and transfer bounds.
Keep all earlier checks. Follow [chapter 17 §§3–5](../../spec/alg2/17-at-records.md#3-checking-a-candidate)
and the [repair cases](../../vectors/alg2/at-records.md#an-unavailable-blob-at-larges-key).
This tests one upload with the record in place. No create, update,
delete, listing, inline retry gate or vacancy premise.

## What permits an upload

Use the first account’s Large and the Proof read in [2.6](2-6-signed-blob.md).
Before starting, freeze the intended DID, collection, key, record CID,
raw CID and exact member bytes. Check against the §5 fixtures.
Use the independent service binding for that DID. In this trial
the binding stays fixed. Use the same bounded, unauthenticated
record and blob reads and strict upload check as in 2.6.

1. Read the record afresh at the intended path without a CID query.
   Require the checked, selected descriptor before requesting the
   blob once. Bound the response by 32,769 octets. The intermediate
   `blob-unavailable` from inspecting a descriptor without its bytes
   says nothing about the result of that GET.
2. If the download checks and equals the intended bytes, use it
   and stop. For this trial offer repair only on a complete HTTP
   400 whose error is `InvalidRequest` and whose message is exactly
   `Blob not found`, or a complete HTTP 400 whose error is `BlobNotFound`.
   Preserve the failure. This policy limits the experiment. No
   service response proves deletion or grants permission.
3. At dispatch require explicit continuing permission for this exact
   delivery, the bound service and the first account’s session. A known
   deliberate removal ends that permission. Keep the decision inside
   this one sequence. No saved failure can authorize a later send.
   POST the exact Large once as application/octet-stream using
   uploadBlob alone. A failed, stopped or mismatched upload ends
   the attempt unresolved. Never send a record.
4. After a matching upload repeat step 1 once. Decide from that read
   alone. Satisfied says that this read recovered the delivery. It
   does not show that the upload restored it. No second repair.
   At either read report a different verified occupant as conflict
   even if the carrier also reports a later fault.
   An unchecked CID, missing evidence or a local stop leaves the
   attempt unresolved. Keep the failure stage and reason. Preserve
   inclusion as unproven.

For each selection combine Proof with only the newly admitted read.
With no body require one pending proof, no signer, null author and no
file. Keep the earlier successful selection separately reproducible.
Never fill the gap from it, the upload, the disk or the prepared bytes.

## Seven more requests at the default setting

After the existing scenarios pass, simulate disk loss in the isolated
harness only. Move aside **only** the first account’s permanent Large
file into a new private directory inside this very run. Derive the
source from the run’s own disk root, fresh first DID and fixed raw CID.
Require a fresh private trial root, safe single path components, real
directories contained there, no symlinks, a single-link regular file
and the exact fixture length and bytes. Stop before moving anything on
a mismatch. No external path option, store scan, database edit or PDS
change. Keep both paths under the existing outer cleanup. This models
loss of stored bytes while the publisher’s intent continues.

| Requests | Predicted observation |
|---|---|
| 1–2 · getRecord, getBlob | Exact record, then complete HTTP 400 `InvalidRequest` with message `Blob not found`. Proof stays pending. |
| 3 · uploadBlob | HTTP 200 and matching descriptor. Still no delivery. |
| 4–5 · getRecord, getBlob | Same record and same failed download. Repair unresolved. Proof stays pending. |
| 6–7 · getRecord, getBlob after separate harness restoration | Same record, then all 32,769 bytes. Only K verifies as author. Exact 32,970-octet file. |

The locked disk store looks for a permanent file. Its blob reader
translates a missing file to a generic request error. The upload
handler tries to promote an upload for an indexed record, but the
transactor updates the temporary key only on an already pending row
and promotes only with a temporary key. These are predictions for
this build. A different result fails the run. Preserve the observed
evidence and return it to Astra before changing expectations.

Only after recording the unresolved outcome, restore the held file
at the original path without overwriting anything. Fail if the path
has reappeared. Mark this as a separate operator intervention.
Keep filesystem access out of the publisher and reader. The last
two requests are a new read, with no upload permission. Check the
[§5 file digest](../../vectors/alg2/at-records.md#5-signed-assertions-at-the-size-boundaries)
and exact bytes as in 2.6. Require the run report to show the
earlier repair attempt still unresolved after requests 6–7.

## Controls and evidence

- Run the repair cases against isolated controls through that same
  decision path. Count actual requests and check method, path, query,
  account, type, upload bytes and order. Include a successful repair
  with no harness intervention. Also start with a healthy download.
- Test a missing binding, wrong session, permission withdrawn while
  the first download is outstanding, known removal, permission for
  another DID or member and caller buffer reuse. Check the actual
  sent bytes on the permitted path. Require zero writes otherwise.
- Exercise each complete 400 in step 2 with continuing permission.
  Each permits one exact upload. `InvalidRequest` with any other
  message permits none. A redirect, reset, truncated 400, unrelated
  400 or Marked in place of Large also permits no upload. A complete
  400 refusal of the upload, wrong descriptor or lost upload response
  permits no further request.
- Test both conflicting records at the first read and again after
  a matching upload. Keep `member-mismatch` for Marked’s record
  and `blob-unavailable` for size 32770. Neither permits a blob GET
  at that read. At the first read neither permits an upload.
  A failed record read after upload also permits no blob GET.
  A second missing blob or Marked in the download permits no retry.
  Test a local record limit and keep its unfinished outcome visible.
- Test the actual disk guard in disposable directories, including a
  symlink, changed bytes and an occupied restore path. Show that
  unrelated files stay untouched and a failed run cleans up.
- Keep the [2.7 gates](2-7-server-size.md#evidence-for-merge).
  Run both settings twice with exactly 32 default and 12 raised
  requests after startup. Preserve the ordered check lists and
  record statuses, bounded error details, lengths, hashes, limits,
  timings and work per phase. Account separately for the disk check.
  Bound work by the fixed calls and bytes plus member and proof checks.
  Label the two 145-control figures in the 2.9 report as first-build
  results. The merged head passed 151.
- Keep the 19 mutations. Add named failures for uploading after
  known removal, claiming success from a matching upload alone,
  using the old descriptor after upload and uploading again after
  the second failed download. Run the full baseline then each named
  control in its own bounded disposable mutant. Limit the control
  server’s script so a faulty retry cannot loop.

No dependency, witness, archive or CI change. No live service,
general retry queue, repository proof, external identity lookup
or claim that other servers behave this way.
