# 2.9 · Did the inline write reach the repository?

**Landed in [PR #291](https://github.com/bombadil-labs/rhizomatic/pull/291) · historical brief** of [unit 2](atproto.md#unit-2). One private trial PR.
A publisher loses a create response. Another attempt finds the key
occupied. Can each recover the exact signed claim without replacing a
record or borrowing evidence from the other attempt?

Extend only the [local trial](../../typescript/trials/pds/README.md).
Use [chapter 17 §§3–5](../../spec/alg2/17-at-records.md#3-checking-a-candidate)
and [the retry cases](../../vectors/alg2/at-records.md#an-uncertain-create-at-as-key).
Keep the locked PDS 0.7.1, existing limits, network and PID isolation,
disposable accounts, cleanup and secrets rules. Keep the default run
unchanged in requests. Use the raised run because its repository
has neither A nor P after the size trial. No dependency or witness change.

## One decision per observation

Fix the authorized selection and snapshot the intended member before
dispatch. Keep its DID, collection, key, record CID and exact bytes.
A writer’s acknowledgment, the result of reconciliation and the
reader’s evidence are separate facts. For an uncertain create or
occupied key, make one fresh unauthenticated getRecord at the
selected DID, collection and key, without a CID query. Do not list
records, follow redirects or use another repository. A new service
for that DID is an independent input. No service binding means no
request and an unresolved attempt.

Use the existing bounded reply, JSON carrier and member checks.
Preserve the stage and reason of any failure. On every failed read
retain and report the HTTP status and bounded XRPC error name when
available. Leave missing fields null. Neither field decides vacancy.

- **Satisfied** requires the selected location, the exact canonical
  record CID and an admitted member byte-equal to the intended one.
  Pass only that read to recovery. Compare bytes even after digest
  equality. Test unequal bytes at one symbolic digest through the
  same comparison used for the real read.
- **Conflict** applies when the record passes chapter 17 §3 steps 1–3
  and its CID differs from the intended CID, whatever a later step
  reports. Preserve that later result too. P at A’s URI can give
  `member-mismatch`. The descriptor in the retry table gives
  `blob-unavailable`. Both report another occupant. Send no blob
  request. Unequal member bytes at a shared digest also conflict.
- **Unresolved** includes transport and wrapper failures, invalid
  records, unverified CIDs and otherwise missing evidence. A local
  limit leaves the read unfinished and the attempt unresolved.
  No failed or stopped attempt admits evidence, proves vacancy or
  authorizes another write. Keep inclusion unproven.

The reconciliation read itself never writes. A caller may separately
authorize **one** create-only retry for the identical bytes. Require
an unresolved attempt, continuing permission and a vacancy at that
same path established after that attempt’s last dispatch. A satisfied
or conflicting read ends the retry even if a vacancy premise is
supplied. Use explicit test premises. Never derive either premise
from a server error. A known removal ends the old authorization.
Use the existing writer and recheck after a race. Stop after one
read of that retry’s result. No overwrite, delete or retry loop.

## Six more requests on the raised setting

Before any new request verify A and P from [§1](../../vectors/alg2/at-records.md#1-publish-the-signed-claim).
Authorize the exact selection. Arrange two attempts for A while the
path is still vacant. For the second publisher stipulate an earlier
unresolved dispatch, then a vacancy established after that dispatch,
before the first publisher creates A. These are fixture premises.
Send the second publisher through the same retry gate. Delay its
create to make the race repeatable.

1. Create P and read P. Require a matching acknowledgment. The admitted
   proof alone stays pending with a null author, no signer and no file.
2. Create A. Require the real service’s matching acknowledgment in
   the experiment log. Withhold it from the publisher at the client
   boundary. Report this simulated loss explicitly. The publisher
   sees an uncertain write. Read A to settle it.
3. Send the other attempt’s create of A at the same occupied key.
   Require the same request body octets in the same session as the
   first A create. Require a complete HTTP error response. Pin 500
   `InternalServerError` in the expected list. Read A again to settle
   this attempt independently. Keep the failed create visible even
   when the read succeeds.

The locked repository code throws a plain error at an occupied key.
The create handler has no special translation for it. Any other
result fails the run and goes to Astra with the evidence. The 500
alone proves neither occupancy nor delivery.

For each A read separately combine it with P. Require K alone, true
author and [claim.cbor](../../vectors/alg2/files/claim.cbor) byte
for byte. Astra rebuilt the envelope from P then A and checked all
278 octets and SHA-256
`29ee20fc955845ec79daa16e763112c6e1f21817d24d532c4a37f0f4d32a2bfa`.
For a 32-character ASCII DID the current create spelling takes 448
body octets for P and 328 for A. The observed compact getRecord
spelling without padding gives 494 and 375. These lengths describe
this experiment. Record measured sizes and the two read sources.

## Controls

Use the same client against isolated loopback controls. Inspect the
actual method, credentials by dummy label, path, query, body and order.

- Accept A’s create body and close without a response. Resolve
  the same DID to a second control port and read there. Run each row
  of the [retry table](../../vectors/alg2/at-records.md#an-uncertain-create-at-as-key).
  Also test failed resolution, an invalid inner record, a duplicate
  wrapper value and a local record limit. Keep a complete status
  failure distinct from a dropped connection. Show that caller buffer
  reuse cannot change the intended bytes.
- Withhold a matching acknowledgment at the same boundary as in
  step 2. Follow with a failed read. Require an unresolved attempt
  supplying no A.
- After a successful recovery, repeat with an occupied-key error
  followed separately by RecordNotFound, a failed read, a conflicting
  occupant and exact A. Only the last gives a file. Keep P pending
  and its independent evidence available on each failure.
- Count zero writes without the vacancy premise, with vacancy for
  another path or DID, with changed bytes, without continuing
  authorization and after known removal. Also require zero writes
  for a vacancy predating the uncertain create, a satisfied read
  with both premises and a conflicting read with both premises.
  For an unresolved attempt with both premises send one exact
  create. If it loses the race, require one fresh read, with no
  further write even on failure.
- Fix the [2.8](2-8-media.md) failure report. Exercise the actual summary
  with a changed second descriptor, an acknowledged create and a local
  upload-reply limit. An unsent create has no HTTP status or request type.
  An acknowledged create cannot say unresolved. Distinguish the reader
  limit from an HTTP refusal. Preserve the real conflict case.

## Evidence for merge

Repeat both settings twice and keep the [2.7 gates](2-7-server-size.md#evidence-for-merge)
and [2.8 controls](2-8-media.md#controls-and-evidence). Require exactly
25 default and 12 raised requests after startup. Record the complete
ordered calls and checks, response ceilings, timings, bytes and work.
Charge each fresh read and proof check. Work stays linear in the
transferred bytes plus existing inspection and verification costs.

Keep all 15 named mutations. Add named failures for taking an occupied
key as success without a read, treating RecordNotFound as vacancy,
reusing the earlier A and skipping the byte comparison. Run the full
baseline then only each named control in its disposable mutant.

Update the trial README install commands to verify the project and
lockfile and use absolute npm prefixes as in the branch instructions.
No live work, release, archive change, general client, repository proof,
DID resolution implementation or blob repair.
