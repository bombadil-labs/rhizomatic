# 2.8 · Can this host carry these exact bytes?

**Landed in [PR #290](https://github.com/bombadil-labs/rhizomatic/pull/290) · historical brief** of [unit 2](atproto.md#unit-2). One private trial PR.
Hold the size fixed. Change four bytes in a Text, then separately
change the history of an upload. Can a reader distinguish a changed
descriptor from a failed write after a matching descriptor?

Extend only [the local trial](../../typescript/trials/pds/README.md).
Keep the [2.7](2-7-server-size.md) gates, locked PDS 0.7.1, network
and PID isolation, disposable identities, cleanup, deadlines and
secrets policy. Keep the raised run unchanged in behavior. Append
the cases below to the default run after the size checks. No new
dependencies, witness changes or live work.

## What decides delivery

Use [chapter 17 §§1–4](../../spec/alg2/17-at-records.md) and
[the record cases §§2, 5 and 7](../../vectors/alg2/at-records.md).
Before any write check all four 32,769-octet inputs, keys, raw CIDs
and record CIDs against the published values. Use the §2 literal
recipe for B. Keep B and B-marked strictly as upload probes. This
witness cannot inspect standalone typed values yet. Never create
their records or count them as admitted evidence.

For a carrier write use the existing selection writer. Send the exact
member as application/octet-stream. Keep the strict check on the
original upload reply before creating. Do not normalize its fields,
patch a media type or synthesize a replacement. Only the exact
descriptor permits a create of the prepared record at its key.

Record the request type, response status, body lengths and digest,
and check the returned link, size, $type and mimeType independently
of the write decision. Distinguish HTTP Content-Type from the media
type inside the JSON. An `invalid-record` result alone cannot tell
which field changed. For this pinned service the following observed
[2.6](2-6-signed-blob.md) JSON order gives a simple independent check.
Construct the expected bytes from the fixed raw CID and type, then
compare to the complete reply. This checks the experiment only.
Chapter 17 still accepts other field orders.

    {"blob":{"$type":"blob","ref":{"$link":"<raw CID>"},"mimeType":"<type>","size":32769}}

## Six further requests

Use the existing first and second repositories. Large has already
succeeded in the first. The second holds the inline repost of A and
has never received Large. Require the following additional authenticated
POSTs in order. Each row has exactly one request. Stop on a discrepancy.

| Account | Operation | Expected on this service |
|---|---|---|
| First | Upload B | 200, application/octet-stream, probe only |
| First | Upload B-marked | 200, application/dicom, probe only |
| First | Deliver Marked through the writer | Upload 200, application/dicom. Refuse the descriptor and send no create |
| Second | Stage Large as application/pdf, once | 200, application/pdf. Leave pending without a record |
| Second | Deliver identical Large through the writer | Upload 200, application/octet-stream, exact match |
| Second | The writer’s one create for Large | HTTP 400, InvalidMimeType, stored application/pdf and supplied application/octet-stream |

The fourth row sets up a pending blob outside the carrier. Restrict
that header to this test. Never put it in a record. Use the second
account’s own session for both uploads and its create. Check the error
name and the two types in the service message. Keep the write unresolved.
No read, alternate descriptor, retry or metadata repair follows.

Astra reproduced both media detections with the locked file-type
22.3.0 stream parser. In the pinned service source the first pending
upload stores the type. A later upload at that CID changes the temporary
file key while reporting the new request’s type. The create checks
the stored type. These are predictions for the running service.
Report a difference to Astra with the actual evidence.

Reuse the first account’s admitted Proof. With only that proof and
no second-account body, require one pending proof, no signer, null
author and no export. Neither upload supplies a read. The original
selection from the first account still gives K and the exact 32,970
octets without another fetch. No claim about path absence or inclusion.

## Controls and evidence

Use the isolated control server through the same client. Check the
account, member bytes, request type, order and counts. Use separate
dummy sessions. Never retain credentials in the report.

- For Marked return its exact descriptor with fields reordered.
  Require its prepared create. Change only its media type to
  application/dicom and require no create. A wrong link with the
  same changed type must fail the experiment’s expected-reply check.
- Reproduce the three second-account requests. Inspect the submitted
  record and path. A matching upload followed by InvalidMimeType
  leaves no delivered member. A generic 400 or a wrong stored type
  cannot pass as that observation. A changed second upload descriptor
  prevents even the create.

Count each request at dispatch and check the full ordered list for
both settings. Include the per-request response ceiling in the check.
Keep JSON at 1 MiB, downloads bounded to the selected lengths and
work linear in the transferred bytes. Update the README launch line
with the setting argument. Report the six transfers and actual outcomes
separately from format requirements.

Repeat both settings twice from clean state. Keep all prior tests,
the full baseline and the 13 named mutations. Add named failures for
counting a matched upload as a successful write despite the refused
create and for accepting a generic 400 as the observed conflict.
Keep the [2.7 evidence gates](2-7-server-size.md#evidence-for-merge),
including mutation bounds, both witness runtimes and all 101 cases.
Defer recovery, reconciliation and occupied paths. No archive,
release, repository proof or general client work.
