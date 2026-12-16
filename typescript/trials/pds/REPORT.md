# Run report · trials 2.5 to 2.9

## 2.9 · Inline reconciliation

Opus 5.5 recorded these runs on 2026-12-16 on Linux (WSL2, kernel
6.18). The base is `alg2` at `a3aafd28`. Versions, install, disk
storage, namespace, identity stand-in, deadlines and secrets policy
are those of 2.8. Before each install the project directory was
verified as an absolute path inside this worktree, with its own
`package.json` and `package-lock.json` naming the expected package.
npm ran only with `--prefix` set to that directory. The trial install
used `npm ci --ignore-scripts`, exit 0, 404 packages. better-sqlite3
was built offline as the README says, exit 0. `npm audit signatures`
exited 0: 404 verified registry signatures and 164 verified
attestations. No new dependency, no witness change and no shared
vector change. The report holds no token, password, private key or
raw account response. The DIDs belong to accounts destroyed with
their runs.

### Two settings, two runs each, from clean state

`npm run trial -- --runs 2`: exit 0 in 10 s. All four settings passed
and cleaned up: directory removed, no process left. Before the runs
no trial process or run directory existed.

| Setting | Checks | Requests after startup | Elapsed, service start |
|---|---|---|---|
| default | 47, unchanged | 25, exactly the expected list | 2.5 s, 1.5 s; then 2.5 s, 1.5 s |
| raised | 27: the 15 of 2.8 and the 12 below | 12, exactly the expected list | 2.5 s, 1.5 s; then 2.5 s, 1.5 s |

The default setting is unchanged in requests and checks. Its report
row for the second account's create now comes from the fixed summary
(below). In both default runs it still says HTTP 400,
`InvalidMimeType`, unresolved, stored `application/pdf`, supplied
`application/octet-stream`.

### Before the six requests

The run checked A and P against §1 again: bytes, keys, record CIDs,
record bytes, P over A under K and `claim.cbor`. No earlier request of
the raised run named A or P. The account DID had 32 characters. The
run then authorized the exact selection [P, A] at that DID and fixed
each intended member before dispatch: DID, collection, key, record
CID and an owned copy of the bytes.

The second publisher's attempt for A was arranged on two fixture
premises, recorded as such: an earlier unresolved dispatch (logical
tick 1) and a vacancy at A's path established after it (tick 2).
Both precede the first publisher's create of A (tick 4). The retry
gate allowed one create-only retry of the identical bytes with no
request. That create was held until the first publisher had settled.

### The six requests, as observed

The same in both runs. Octets exclude headers. Every response had a
1 MiB ceiling. Every write used the first account's one session.

| # | Request | Status | Sent / received | Decision |
|---|---|---|---|---|
| 1 | create P | 200 | 448 / 335 | Matching acknowledgment shown to the publisher. |
| 2 | getRecord P | 200 | 0 / 494 | P admitted. P alone: pending, author null, no signer, no file. |
| 3 | create A, first publisher | 200 | 328 / 335 | Matching acknowledgment kept in the experiment log and **withheld** from the publisher: a simulated loss. The publisher saw an uncertain write. |
| 4 | getRecord A, first publisher | 200 | 0 / 375 | Satisfied: selected location, A's record CID, member byte-equal to A. |
| 5 | create A, second publisher | **500** | 328 / 65 | Complete error response, `InternalServerError`, message `Internal Server Error`. Request body SHA-256 equal to request 3's. Uncertain. |
| 6 | getRecord A, second publisher | 200 | 0 / 375 | Satisfied by this read alone. The failed create stays in the report beside it. |

The locked service answered the occupied key as predicted from its
source. The 500 alone proves neither occupancy nor delivery. Only
the fresh read settled the attempt. The measured lengths equal the brief's: 448 and
328 create octets for a 32-character DID, and the compact getRecord
spelling without padding at 494 and 375. Both A reads returned the
same 375 octets (one SHA-256 per run), with the DID, key and record
CID of A.

Each A read, combined separately with the one P read, gave K alone,
author true, export status exact and the 278 octets of `claim.cbor`
with SHA-256 `29ee20fc…2a2bfa`. Both recoveries name the same two
sources: P and A at the first account's DID. Inclusion stays
`unproven`.

### Calls, timings and work on the initial build

The six requests sent 1,104 octets and received 1,979. They took 3
to 19 ms each. Each reconciliation read was charged under the same
meter as every other read: 654 octets framed, 33 items, one member
decoded, 715 octets copied, 274 hashed, 239 retained, and one
78-octet byte comparison against the intended member. Each recovery
of P with one A read verified the proof twice (receive and export),
decoded two bodies and copied 2,037 octets. Work stays linear in the
transferred octets plus the existing inspection and verification
costs. The full JSON report of these runs holds every request, check,
attempt, settlement and recovery in order.

### Controls

`npm test`: 9 isolation tests and 145 HTTP controls passed, 38 more
than 2.8. The largest process used 348 MB. The new controls run in
`test/retry.test.ts` and `test/media.test.ts` through the trial's own
publisher, reconciliation read, retry gate and report row. A write
control server and a read control server stand for two services. The
binding resolves the same DID to the second. Each read is checked for
method, exact path and query without a CID, no credential and no
body. Each create is checked for its dummy session label, media type
and exact body.

- An uncertain create whose connection closes after the body arrives,
  then each row of the retry table read at the second service. A in
  another permitted JSON spelling is satisfied and exports the 278
  octets. P at A's URI and the descriptor of §4 at A's key are
  conflicts, keeping `member-mismatch` and `blob-unavailable`, and no
  getBlob is sent. P advertised with A's CID and A with P's CID give
  `record-mismatch`, unresolved. A at a repost's URI is unresolved.
  RecordNotFound (400, error name kept), no response (no status, no
  error) and a duplicate-key error alone are unresolved. So are failed
  resolution (no request), an invalid inner record, a duplicate
  wrapper value and a local record limit (`local-limit`, HTTP 200
  kept). Overwriting the caller's buffer after the call does not
  change the create body or the comparison.
- A matching acknowledgment withheld at the same boundary as step 2,
  then a 500 read: unresolved, no A.
- After a successful recovery, four new attempts each meet an
  occupied-key 500 followed separately by RecordNotFound, a failed
  read, a conflicting occupant and exact A. Only the last gives a
  file. P stays pending and unchanged on each failure.
- The gate sends nothing without a vacancy premise, with a vacancy
  for another key or DID, with changed bytes, without continuing
  permission, after a known removal, with a vacancy predating the
  uncertain create, and after a satisfied or a conflicting read with
  both premises. RecordNotFound supplies no vacancy. An unresolved
  attempt with both premises sends one create of its own snapshot,
  even after the caller overwrites its buffer. Acknowledged, nothing
  follows. Lost to a 500, it reads once and writes nothing more, also
  when that read fails. Lost to exact A, its one read satisfies it.
- Unequal member bytes at A's record CID give a conflict through the
  same decision as a real read.
- The 2.8 summary: with a changed second descriptor the create row
  has no request type, HTTP status or outcome (`not sent`). An
  acknowledged create is reported as acknowledged, never unresolved.
  An upload reply above the reader's own ceiling is `local-limit` with
  HTTP 200, distinct from an HTTP 400 refusal, which keeps `status`.
  The real conflict row keeps 400, `InvalidMimeType`, the message and
  both types.

### Mutations

`npm run mutations`: exit 0 in 30 s. The baseline copy passed all 145
HTTP controls, every named control included. All 19 mutants failed their named control. None timed
out. Each ran outside the repository with `--max-old-space-size=512`,
at most 4 workers and a 180-second timeout. The largest process used
243 MB resident. The checkout's sources hashed the same before and
after.

| Mutation | Named control that failed |
|---|---|
| The 15 of 2.5 to 2.8 | Their named controls, as before |
| Take an occupied key as success without a read | An occupied-key error is not success: one fresh read follows and RecordNotFound leaves it unresolved |
| Treat RecordNotFound as vacancy | RecordNotFound after an uncertain create establishes no vacancy: zero writes |
| Reuse the earlier A | Only exact A gives a file: RecordNotFound, a failed read and another occupant give none |
| Skip the byte comparison | Unequal member bytes at the intended record CID conflict through the same decision |

### Integration checks

On `2e849d2f` Astra called retry twice while the first call was
pending. The control server saw three creates including the original.
A satisfied attempt could also borrow a separate unresolved read at
the same path. A retry whose read failed could start another retry.
Overwriting the exposed JSON buffer changed a delayed create.

The trial now binds the original unresolved attempt to its own
observation and clock. It checks the premises again at dispatch and
consumes the retry before sending. It keeps the intended bytes private
and returns copies. Six additional controls cover these four cases,
a vacancy at the exact dispatch tick and a removal before dispatch.

Astra repeated both settings twice. All runs passed and cleaned up.
Rebuilding the create bodies and record replies for each DID in
Python reproduced their SHA-256 digests. The service emitted data
before $type in the returned record. Both recoveries reproduced the
278-octet file. The measured interval from create through reconciliation
now includes copies of the intended JSON and member. It counted 954
octets copied for the first publisher and 1,032 for the second,
including a second 78-octet comparison at retry dispatch. Both still
hashed 274 octets in the carrier checks. The report separately hashes
the HTTP bodies. The trial typecheck, 9 isolation tests and 151 HTTP
controls passed. On this revision the full mutation baseline passed
and all 19 mutants failed their named controls without timeouts.

### The ordinary witness

Under `taskset -c 0-3`, with no witness edit, each install verified
and run with an absolute `--prefix`:

| Node | `npm ci` | `npm run check` | Claim runner on `claim.json` |
|---|---|---|---|
| v24.0.0 (npm 11.3.0) | exit 0 | exit 0, 626 tests pass | exit 0, 101 rows, output SHA-256 prefix `1a248a8d94e08265` |
| v24.14.0 (npm 11.9.0) | exit 0 | exit 0, 626 tests pass | exit 0, 101 rows, byte-identical output |

### What this does not show

The loss of the first acknowledgment was simulated at the client
boundary: the service answered. Both attempts used one session on
one host. The earlier dispatch and the vacancy of the second
publisher are stipulated premises, not observations. A fresh read
shows what one service returned at one moment, not repository
inclusion, and no read proves vacancy. The controls bind the DID to a
second service by a fixed table: the trial resolves no DID. Blob
repair is not part of this slice.

### Cleanup

Each run removed its directory and left no process. The mutation
copies and the scratch files of these runs were deleted. The trial
`node_modules` and the native build stay in the worktree for review.

## 2.8 · Media handling

Opus 5.5 recorded these runs on 2026-12-16 on Linux (WSL2, kernel
6.18). The base is `alg2` at `05f7201a`. Versions, install, disk
storage, namespace, identity stand-in, deadlines and secrets policy
are those of 2.7. `npm ci --ignore-scripts` exited 0 with 404
packages. better-sqlite3 was built offline as the README says, exit 0.
`npm audit signatures` exited 0: 404 verified registry signatures and
164 verified attestations. No new dependency and no witness change.
The report holds no token, password, private key or raw account
response. The DIDs belong to accounts destroyed with their runs.

### The four 32,769-octet inputs

Before any write, the default setting checked Large and Marked again
(length, key, raw CID and record CID against the §5 literals) and
built B and B-marked from the §2 recipe and §7. B's record equals
`at/blob.cbor`. B-marked's record is that record with only the 32
digest octets replaced. Every key, raw CID and record CID matched the
published values. B and B-marked are standalone Text values that this
witness cannot inspect yet. The trial checks them without the witness,
never creates their records and never admits them as evidence.

### Two settings, two runs each, from clean state

`npm run trial -- --runs 2`: exit 0 in 10 s. All four settings passed
and cleaned up: directory removed, no process left. describeServer
reported 5,242,880 by default and 8,388,608 raised.

| Setting | Checks | Requests after startup | Elapsed, service start |
|---|---|---|---|
| default | 47: the 38 of 2.7, plus media fixture and the eight below | 25, exactly the expected list | 2.5 s, 1.5 s; then 2.5 s, 1.5 s |
| raised | 15, unchanged | 6, exactly the expected list | 2.4 s, 1.5 s; then 2.3 s, 1.5 s |

The expected list now holds, for every request, the method,
operation, member, account label, session flag, request media type,
response ceiling, status and outcome. Both settings use it.

### The six transfers, as observed

The same in both runs. Each row is one request, in this order. Octets
exclude headers. Every response had HTTP Content-Type
`application/json; charset=utf-8` and a ceiling of 1 MiB. The JSON
media type is the `mimeType` field inside the reply, kept apart from
the HTTP field.

| Account | Request (request type) | Status | Sent / received | `mimeType` in the reply | Reply SHA-256 | Trial decision |
|---|---|---|---|---|---|---|
| first | upload B (`application/octet-stream`) | 200 | 32,769 / 154 | `application/octet-stream` | `2166e931…338b62` | Probe only. No record. |
| first | upload B-marked (`application/octet-stream`) | 200 | 32,769 / 147 | `application/dicom` | `0a4db657…b95f5f` | Probe only. No record. |
| first | upload Marked through the writer (`application/octet-stream`) | 200 | 32,769 / 147 | `application/dicom` | `65a253b4…7887f0` | Writer refused the descriptor, `invalid-record`. No create. |
| second | stage Large (`application/pdf`) | 200 | 32,769 / 145 | `application/pdf` | `62c75096…bb9c561` | Pending, outside the carrier. No record. |
| second | upload Large through the writer (`application/octet-stream`) | 200 | 32,769 / 154 | `application/octet-stream` | `9d14ad7c…b36c1` | Exact descriptor. The one create follows. |
| second | the writer's create for Large (`application/json`) | **400** | 356 / 144 | | | `InvalidMimeType`. Unresolved. |

The create's message was `Referenced Mimetype does not match stored
blob. Expected: application/pdf, Got: application/octet-stream`. The
trial checks the error name and both types. No read, alternate
descriptor, retry or metadata repair followed.

For each upload the trial read the link, size, `$type` and `mimeType`
with `JSON.parse`, apart from the writer's check. Each link was the
member's raw CID, each size 32,769 and each `$type` `blob`. The trial
also rebuilt the expected reply from the fixed raw CID and the
predicted type in the 2.6 order and compared all octets. All five
matched. Python reproduced the five digests from the same strings.
The digest for the matching Large upload equals the 2.6 digest.

### Outcomes, kept apart from format requirements

We observed the following behavior on the pinned service.

- The service detected `application/dicom` for both members with DICM
  at octet 128, B-marked and Marked. It kept
  `application/octet-stream` for B and Large.
- In the second account the first upload stored `application/pdf`.
  The later upload of the same octets reported the new request's
  `application/octet-stream`. The create checked the stored type and
  refused. This matches Astra's prediction from the pinned source.
- A matched upload did not deliver a member. The selection writer
  stopped. `delivered` was empty for Marked and for the second Large.
- The service refused the second account’s create. With Proof alone
  the reader still had a pending proof, no body, no signer, a null
  author and no export. The original selection still gave K, author
  true and the exact 32,970 octets (`efefd01f…2d583`) without another
  request. No claim about path absence or inclusion.

Under chapter 17 §1 and at-records §7, a descriptor with another
media type makes that delivery unavailable. Only the exact descriptor
permits the create.

### Controls

`npm run check` on Node 24.14.0: typecheck exit 0, 9 isolation tests
and 102 HTTP tests passed, in 83 s. The 10 new controls of
`test/media.test.ts` run through the trial's media paths with two
separate dummy sessions. They check the account, member octets,
request type, order and counts at the server, and the account,
request type and ceiling in the request log.

| Control | Observed |
|---|---|
| Expected reply and independent fields | The 2.6 order; a reordered reply gives the same fields; five malformed replies give none |
| Marked, exact descriptor with fields reordered | Its prepared create follows at Marked's key with the first session. `delivered` is Marked. |
| Marked, only the media type changed to `application/dicom` | `invalid-record`, no create. The expected-reply check passes. |
| A wrong link with the same changed type | The expected-reply check fails. No create. |
| A B reply that is not the prediction | The sequence stops after one request |
| The three second-account requests | `application/pdf` upload, `application/octet-stream` upload, then createRecord with the prepared record at Large's key in the second repository, all in the second session. `InvalidMimeType` is the observed conflict and `delivered` is empty. The staged type is not in the record. |
| A generic 400 | Not the observed conflict. Nothing delivered. |
| `InvalidMimeType` naming `image/png` as stored | Not the observed conflict. Nothing delivered. |
| A changed second upload descriptor (`application/pdf`) | No create: two requests only |
| A staged reply that is not the prediction | Stops before the writer: one request |

### Checks added during integration

Astra overwrote the caller’s buffers as soon as each account’s
sequence returned a promise. On `7791af3a` the first account sent
only two of three requests and the second staged different bytes.
Each sequence now copies its inputs before its first request. The
two controls check the bytes seen by the server. The four copies
add 131,076 octets of work to the default run.

Three more controls change one field at a time. A different media
type for B-marked stops the sequence before Marked. Changing only
the error name or only the supplied type rules out the predicted
conflict even when the service still returns HTTP 400.

After the fix Astra repeated both settings twice. All four runs
passed and cleaned up. A separate Python derivation reproduced
the four members’ keys and CIDs and the five upload reply digests.
The trial typecheck, 9 isolation tests and 107 HTTP tests passed.
The full mutation baseline passed and all 15 changes failed their
named controls. Both Node versions gave identical output for all
101 portable cases.

### Mutations

`npm run mutations`: exit 0 in 26 s. The baseline copy passed all
controls and each named control. All 15 mutants failed their named
control. None timed out. Each ran outside the repository with
`--max-old-space-size=512`, at most 4 workers and a 180-second
timeout. The largest process used 237 MB resident. The checkout's
sources hashed the same before and after.

| Mutation | Named control that failed |
|---|---|
| The 13 of 2.5 to 2.7 | Their named controls, as before |
| Count a matched upload as a successful write despite the refused create | A matching upload followed by InvalidMimeType leaves no delivered member |
| Accept a generic 400 as the observed conflict | A generic 400 is not the observed conflict |

### The ordinary witness

Under `taskset -c 0-3`, with no witness edit:

| Node | `npm ci` | `npm run check` | Claim runner on `claim.json` |
|---|---|---|---|
| v24.0.0 (npm 11.3.0) | exit 0 | exit 0, 626 tests pass | exit 0, 101 rows, output SHA-256 prefix `1a248a8d94e08265` |
| v24.14.0 (npm 11.9.0) | exit 0 | exit 0, 626 tests pass | exit 0, 101 rows, the same output |

### Costs

The six requests sent 163,845 upload octets and 356 create octets.
They received 891 octets. Each took 6 to 12 ms. The two recoveries
after them made no request. After the fix, the counters for each
default run across 2.5 to 2.8 showed 17,800,562 octets framed,
18,556,690 copied, 35,177,438 hashed and 17,474,333 retained.
The reader decoded 33 bodies and ran 20 verifications.
The raised counters are unchanged from 2.7. JSON replies stay at
1 MiB, downloads at the selected lengths.

### Limits

- The expected-reply comparison depends on this service's field
  order. It checks the experiment only. Chapter 17 accepts other
  orders.
- The second account's write stays unresolved. Recovery,
  reconciliation, occupied paths and retries are deferred.
- B and B-marked are probes. The service stored them as pending blobs
  in the first account. The trial never reads them.
- Inclusion stays `unproven`. Both accounts are on one host.

## 2.7 · Server size limits

Opus 5.5 recorded these runs on 2026-12-16 on Linux (WSL2, kernel
6.18). The base is `alg2` at `f6616856`. Versions, install, disk
storage, namespace, identity stand-in, deadlines and secrets policy
are those of 2.6. `npm ci --ignore-scripts` exited 0 with 404
packages. better-sqlite3 was built offline as the README says, exit 0.
`npm audit signatures` exited 0: 404 verified registry signatures and
164 verified attestations. No new dependency and no witness change.
The report holds no token, password, private key or raw account
response. The DIDs belong to accounts destroyed with their runs.

### The exact-export gap, before the fix

On the landed code at `f6616856` a control served A, P and P with its
last bit flipped. The flipped proof was admitted at its own key and
CID. `recover` returned K, author true, gaps 0 and a **278-octet file
equal to `claim.cbor`**: the smaller file stood for a three-member
selection. The recovery now compares the 16 §3 export with the file
of the distinct admitted members, octet for octet. It still reports
the sources, gaps, verified signers and the author flag.

| Selection (controls; rows 2 and 3 also from the service's own reads) | Gaps | Signers, author | Members | Export |
|---|---|---|---|---|
| A, P, P with its last bit flipped | 0 | K, true (1 verified, 1 failed) | 3 | none, `not-the-selection` |
| A, P, Proof for Large | 0 | K, true | 3 | none, `not-the-selection` |
| A, P, Large | 0 | K, true | 3 | none, `not-the-selection` |
| A, P, A from the second repository | 0 | K, true | 2 (3 sources) | the exact 278 octets |
| Proof, good Large, failed second read of Large | 1 | K, true | 2 | none, `gaps` |

The good pair A, P, and Proof with good Large, still export.

### Two settings, two runs each, from clean state

`npm run trial -- --runs 2`: exit 0 in 11.2 s. Each run started the
default setting, then the raised one, each in a fresh namespace and
directory. All four passed and cleaned up: directory removed, no
process left. The only difference between the settings is
`blobUploadLimit` given to `envToCfg`. describeServer reported the
effective limit: 5,242,880 by default, 8,388,608 raised.

| Setting | Checks | Requests after startup | Elapsed, service start |
|---|---|---|---|
| default | 38: the 30 of 2.5 and 2.6, plus size fixture, effective limit, extra members, plan Over, create Inline, refuse Maximum, read Inline, requests | 19, exactly the expected list | 3.8 s, 2.8 s; then 2.5 s, 1.5 s |
| raised | 15 | 6, exactly the expected list | 2.4 s, 1.5 s; then 2.3 s, 1.5 s |

The size fixture matched every §5 value before any write: Inline
(32,768 octets, record 32,809, `bafyreih2oyli…fhgmy`), Maximum
(8,388,608, record 140, `bafyreiemklo3…prgen4`, raw
`bafkreierzv7n…ldtt3nu`) and Over (8,388,609, Ref `e0a2f275…f9dbac`,
a valid body that the carrier cannot prepare).

The 2.7 requests, the same in both runs of each setting. Octets
exclude headers and chunk framing. "Sent" is the request body this
client offered, not what the server read.

| Setting | Request | Status | Sent / received | Ceiling | Time |
|---|---|---|---|---|---|
| both | [Inline, Maximum, Over] through the writer | none sent | 0 / 0 | | |
| both | describeServer | 200 | 0 / 140 | 1 MiB | 5–6 ms |
| default | createRecord Inline (session) | 200, acknowledged | 43,916 / 335 | 1 MiB | 18 ms |
| default | uploadBlob Maximum (session) | **413** `PayloadTooLarge`, "request entity too large" | 8,388,608 / 64 | 1 MiB | 3 ms |
| default | getRecord Inline | 200, bytes equal Inline | 0 / 43,962 | 1 MiB | 3 ms |
| raised | uploadBlob Maximum (session) | 200, descriptor matched | 8,388,608 / 156 | 1 MiB | 55–59 ms |
| raised | createRecord Maximum (session) | 200, acknowledged | 358 / 335 | 1 MiB | 35–43 ms |
| raised | getRecord Maximum | 200, `blob-unavailable` at the selected CID | 0 / 405 | 1 MiB | 5–6 ms |
| raised | getBlob Maximum | 200, `application/octet-stream`, declared length | 0 / 8,388,608 | 8,388,608 | 30–31 ms |

Outcomes of the default setting, kept apart:

- **The server refused the upload.** A complete HTTP 413 with error
  `PayloadTooLarge` under an effective limit of 5,242,880. The
  service refuses at the declared length; how many octets it read is
  unknown to the client.
- **Upload interrupted:** not observed in either run.
- **Over has no carrier record.** The writer sent nothing for
  [Inline, Maximum, Over]. Maximum fits the carrier. The default
  service refused its upload in the separate pair, so the client
  made zero creates and zero reads for Maximum.
- **Exact signed export unavailable.** Selecting A, P and Proof
  for Large left K verified for A with zero gaps. The smaller file
  would omit Proof. Inline on its own gave a body with no signer,
  false author and zero gaps.

Raised: the recheck admitted Maximum from that one download, SHA-256
`91cd7ed0…ce7b6d`. The recovery reports the source DID, key, record
CID and raw CID, a body, no signer, author false and no file. The
upload reply was 156 octets with SHA-256 `08ea08b5…836215`, equal to
the descriptor JSON in the order $type, ref, mimeType, size.

Witness counters per run (`Work`). Default, all of 2.5 to 2.7:
framed 17,602,140, copied 18,127,093, hashed 34,815,167, retained
17,309,267, bodies 29, verifications 18. Raised: framed 50,365,882,
copied 67,220,267, hashed 92,373,835, retained 42,020,451, bodies 5.
These are linear in the 8 MiB members: the size fixture builds and
checks Maximum and Over in every run.

### Checks during review

Astra changed the caller’s copy of Maximum while the Inline write
was in flight. The server received the changed bytes. The writer now
sends the owned snapshot it checked. A second test showed the
transport recorded only completed requests. It now reserves an entry
at dispatch so the final count includes pending requests. Both tests
failed before the fixes and passed afterwards.

Astra repeated both settings twice, independently reconstructed
the Inline and Maximum record CIDs and matched all four getRecord
reply hashes, the upload descriptor and the downloaded body digest.
The report now distinguishes Over from a server refusal of Maximum
and shows the export decision for the actual selected reads.

### Controls, mutations and gates

During review `npm run check` on Node 24.14.0 passed the typecheck,
9 isolation tests and 92 HTTP tests. The 20 new controls of
`test/size.test.ts` run through the trial's own client paths.

| Control | Observed |
|---|---|
| [Inline, Maximum, Over] | `unavailable` at Over, 0 requests at the server and in the log |
| [Inline, Maximum] | Exactly create, upload, create at the server; the server read all 8,388,608 octets |
| Complete 413 after the body | `size-refused`, no create |
| 413 when the head arrives, body unread, connection left open | `size-refused`, no create. Declared 8,388,608; the server read 65,288 in the recorded run. |
| Reset before any response | `interrupted`, `connection`, ECONNRESET or EPIPE, no create |
| 413 head with a body cut short, then a reset | `interrupted`, `incomplete`, no create |
| HTTP 500 | `unresolved` transport, no create |
| 413 then an immediate reset, 20 times | Each a complete 413 or an interruption, never a create. Here 20 complete 413s, 0 interruptions. |
| Maximum chunked in 64 KiB pieces | Admitted, one getBlob, ceiling 8,388,608 |
| Maximum plus one octet, declared or chunked | `declared-too-large`, `body-overflow`. No body, no follow-up. |
| Maximum one octet short; one changed octet | `blob-mismatch`. No body, no follow-up. |
| Large | Ceiling 32,769 octets; the 2.6 overflow controls pass unchanged |

Opus ran all controls on each mutant in 5 min 19 s. On a repeat
during review a worker reached about 5.5 GiB resident during the
second-download mutation, despite the 512 MiB JavaScript heap limit.
The runner now checks all controls on the baseline and requires each
named test to pass there. Each disposable mutant then runs its own
named test. Astra ran `npm run mutations` again. All 13 failed as
expected, none timed out and the checkout was unchanged.

Six mutations cover this slice.

| Mutation | Named control that failed |
|---|---|
| Allow a partial signed export | A, P and P with its last bit flipped |
| Ignore a gap | Proof, good Large and a failed second read of Large |
| Write Inline before checking Over | [Inline, Maximum, Over] is unavailable before any request |
| Give every download the full 8 MiB allowance | Large one byte over, separately chunked |
| Report any failed upload as a size refusal | A connection reset before any response |
| Send a second getBlob | A complete chunked Maximum passes with one getBlob |

The witness (`typescript/`, ordinary `npm ci`, then `npm run check`)
passed 626 tests on Node 24.0.0 and 24.14.0. The claim runner gave
all 101 rows with exit 0 on both, byte-identical output (SHA-256
`1a248a8d…e6433d`).

### Limits

- Fable's loopback probe lost 9 of 100 immediate refusals to a
  connection failure. This machine showed none in 20, and the service
  sent a complete 413 in both default runs. The race still
  exists. The run fails rather than retries if a reset replaces the
  413.
- A reset can arrive after a complete 413. The client keeps the
  complete response.
- Inclusion stays `unproven`. Both settings use one host. Media
  detection, earlier uploads, reconciliation and retries are not
  tested.


## 2.6 · Signed claim with a blob

Opus 5.5 recorded these runs on 2026-12-15 on Linux (WSL2, kernel
6.18). The base is `alg2` at `12f603e9`. The report holds no token,
password, private key or raw account response. The DIDs belong to
accounts that were destroyed with their runs. The service version,
default upload limit, disk storage, settings, namespace and identity
checks, deadlines and secrets policy are those of 2.5, unchanged.

### Versions and install

The versions are those of 2.5: Node v24.14.0 (npm 11.9.0),
@atproto/pds 0.7.1 unmodified, better-sqlite3 12.11.1 and
@did-plc/lib 1.0.0. `npm ci --ignore-scripts` exited 0 with 404
packages. better-sqlite3 was built offline as the README says
(`unshare -rn`, npm's node-gyp, `--nodedir` of v24.14.0, `-j 2`),
exit 0. `npm audit signatures` exited 0: 404 packages have verified
registry signatures and 164 have verified attestations. No new
dependency.

### A broken output pipe

This was fixed before any service run of this slice. Before the fix,
a write error on stdout was an unhandled event. The outer process
crashed after it had started the next run. The run's unshare kept
running and its directory stayed on disk. Now a failed write cancels
like a signal: the outer process kills the live unshare, removes its
directory, starts no further run and exits 1. Each summary write
finishes or fails before the next run starts and before the exit code
is chosen.

Three tests run the outer Node process directly, in its own process
group, with a private TMPDIR parent. Each test is bounded by a
120-second limit, and its finally block kills the group. Each test
checks that the parent is empty and that no process names it.
Astra also closed the reader before the first summary of two ordinary
runs. The first run passed, the command exited 1 and the report showed
no second run.

| Test | Fixed code | Red evidence in a disposable copy |
|---|---|---|
| Close the reader after the first summary of `--hang --runs 3` | Exit 1. Run 2 was cancelled at its first write. The report lists 2 runs, both cleaned up. No directory or process remained. | The code before the fix left `rhizomatic-pds-trial-3wI48Z` behind and wrote no report. A mutant that ignores write errors started a third run. |
| Close the reader before the final summary of a passing `--runs 1` | Exit 1. The report shows that the run itself passed and cleaned up. | A mutant that ignores write errors exited 0. |

The code before the fix also exited nonzero in the second case,
because the unhandled error crashed it. The mutant shows that the
test catches a late success.

### Two runs from empty state

`npm run trial -- --runs 2`: exit 0. Both runs passed all 30
expected checks in order: the 18 checks of 2.5 and the 12 checks
below. Each run took about 2.0 to 2.3 s, and the service started in
about 1.3 to 1.5 s. Run 1 used `did:plc:axeyclherjuxuo4x3duhfarl` for
the first repository. Run 2 used other DIDs. Each directory was
removed, and no process remained.

| Check | What passed |
|---|---|
| blob fixture | Large built from A, Marked from Large, Proof from its inline record. Keys, record CIDs, raw CIDs, both binary records, K, and the 32,970-octet expected file `efefd01f…2d583` |
| create Proof, read Proof | Acknowledged at the exact URI and CID. The read admitted the 167-octet proof. |
| recover Proof alone | No body, no signer, author null, 1 pending, no file |
| upload Large | One upload of the 32,769 octets. The reply descriptor matched the prepared record. |
| create Large | One create, after the match. Acknowledged with CID `bafyreihp3lnh…g4ali`. |
| describe Large | `blob-unavailable` at the selected record CID. No download yet. |
| recover Proof + described Large | Proof still pending: no signer, author null, no file |
| download Large | One getBlob with the first DID and raw CID `bafkreifb43c7…tjryy`. The recheck admitted Large. Inclusion is `unproven`. |
| recover Proof + Large | K verified, author true, the expected file. Sources: Proof at the first DID, and Large at the first DID with the download's DID and raw CID. |
| reorder and repeat | Large then Proof, and Proof, Large, Large, Proof: the same file, no further request |
| blob requests | 1 upload and 1 download in the run |

Requests of the blob selection in run 1. Run 2 had the same counts.
Transfer counts exclude HTTP headers and chunk framing.

| Request | Result | Octets sent / received | Response metadata |
|---|---|---|---|
| createRecord Proof | acknowledged | 448 / 335 | |
| getRecord Proof | admitted proof | 0 / 494 | |
| uploadBlob Large (session, `application/octet-stream`) | matched | 32,769 / 154 | `application/json; charset=utf-8`, Content-Length 154 |
| createRecord Large | acknowledged | 356 / 335 | |
| getRecord Large | `blob-unavailable` | 0 / 403 | |
| getBlob Large (no credentials) | admitted after the recheck | 0 / 32,769 | `application/octet-stream`, Content-Length 32,769, not chunked |

Witness counters per run (`Work`, without CID strings), for 2.5 and
2.6 together: framed 337,900, copied 607,795, hashed 598,211, retained
267,324, compared 66,060, bodies 16, verifications 12.

### Observed service details (not format requirements)

- The upload reply was 154 octets with the same SHA-256 in both runs,
  `9d14ad7c…b36c1`. It equals the SHA-256 of
  `{"blob":{"$type":"blob","ref":{"$link":"<raw CID>"},"mimeType":"application/octet-stream","size":32769}}`.
  The report identifies the reply by this digest and does not print it.
  In both of Astra’s repeat runs getRecord returned the nested fields
  in the order ref, size, $type, mimeType. Astra reconstructed the raw
  reply digests from the fixtures and disposable DIDs and verified
  both signatures with Python cryptography. The different field order
  left the record CID unchanged.
- The service kept `application/octet-stream` for Large. Its media
  detection found no other type for these bytes.
- getBlob answered with exactly `application/octet-stream`, no
  parameter, and a declared length. The body was the 32,769 octets.
- The getRecord value of Proof dropped the final base64 padding, as
  for P in 2.5. 17 §2 accepts that spelling.
- In the source of the pinned service, getBlob answers a blob with no
  record with HTTP 400 and `BlobNotFound`. A configured download URL
  gives HTTP 307. The trial's disk store gives no URL. The controls
  cover both answers and a 404.

### Controls and mutations

Astra reran `npm test` after the changes below. It exited 0.
Nine isolation tests cover both host refusals, a forced timeout,
three signals and three broken pipes. The 72 HTTP tests include
the 33 controls of 2.5 and 39 new ones. The blob controls use the
trial's own upload, record, download and recovery paths. They assert
request order, method, target and the presence of authorization. The
upload control also asserts the exact uploaded octets.

| Control | Observed |
|---|---|
| Correct descriptor with reordered fields | `matched`, then one create. Upload with authorization and `application/octet-stream`, then createRecord with authorization. |
| Upload fails (500) | `unresolved` transport, no create |
| Link changed to Marked's raw CID, size 32770 | `record-mismatch`, no create |
| mimeType `image/png`, descriptor $type `blub`, each of the four fields omitted, a field beside blob, a field inside blob, size duplicated, size `32769.0`, an empty reply object | `invalid-record`, no create |
| Correct reply padded with 600,000 spaces | `unresolved` host limit (above the 524,288-octet JSON reader limit), no create, no record refusal |
| Carrier check without bytes of Large's descriptor and of the size 32770 descriptor with `bafyreicgnudr…m4hgee` | `blob-unavailable` for both |
| Wrong getRecord URI | Reply `unavailable`, no blob request |
| Invalid descriptor, wrong advertised CID, Marked's valid record under Large's key | `invalid-record`, `record-mismatch`, `member-mismatch`. No blob request. |
| Self-consistent size 32770 descriptor with its own CID | `not-selected`, no blob request |
| Exact blob chunked in 4 KiB pieces without a length | The same verified file. Reordered and repeated: the same file. |
| 307, 400 `BlobNotFound`, 404, JSON media type, a media type parameter, two Content-Type fields, gzip, interrupted stream | Transport failure (`status` ×3, `media-type` ×3, `content-encoding`, `incomplete`), 1 blob request, no follow-up |
| One octet over, declared and separately chunked | `declared-too-large`, `body-overflow`. No delivery. |
| Complete 32,768-octet prefix, Marked in place of Large | `blob-mismatch` |
| After a successful recovery: a failed download (400), a completed Marked body | Proof pending in the new selection. 2 blob requests in all. |

In every failed read above, Proof with that read stays pending. The
reader has no body, no signer, null author and no file. After a good
download Astra tried 64 separate one-bit changes across Large. All
gave `blob-mismatch` and left Proof pending.

Astra found a reporting gap on a 20-octet HTTP 404 reply. A failed
create and both record readers discarded the measured length. The
regression failed at `7383dd44` and now reports 20 for all three.
The control for a successful read also checks the complete query for
each record.

`npm run mutations`: exit 0 in 170 s. The baseline copy passed, and the
command killed all seven mutants. The named control failed for each
one. Each copy ran outside the repository with
`--max-old-space-size=512`, at most 4 workers and a 180-second
timeout. The checkout's sources hashed the same before and after.

| Mutation | Named control that failed |
|---|---|
| Accept an oversized chunked reply | One more octet chunked without a length. Also the close-delimited case and the blob chunked case. |
| Ignore an acknowledgment CID | Acknowledgment with the wrong CID |
| Substitute the prepared A when its read fails | P alone while the required A read fails |
| Reuse the previously read A after the repost read fails | A failed repost read leaves P + repost pending. Also the failed download and `blob-mismatch` controls. |
| Ignore mimeType in the upload reply | The mimeType is changed: no create for Large |
| Fetch the blob before checking the advertised record CID against the selection | Self-consistent size 32770 descriptor: no blob request |
| Reuse a previous download when a download fails | A failed download leaves Proof pending. Also the 10 transport failure controls. |

`npm run typecheck`: exit 0.

### The ordinary witness

These ran in `typescript/` under `taskset -c 0-3`, after the trial
work, with no witness edit:

| Node | `npm ci` | `npm run check` | Claim runner on `claim.json` |
|---|---|---|---|
| v24.0.0 (npm 11.3.0) | exit 0 | exit 0, 626 tests pass | exit 0, 101 rows, output SHA-256 prefix `1a248a8d94e08265` |
| v24.14.0 (npm 11.9.0) | exit 0 | exit 0, 626 tests pass | exit 0, 101 rows, the same output |

### Costs

A service run took about 2.2 s. The six extra requests sent 33,573
body octets and received 34,490. The blob itself accounted for 32,769
octets each way. The second carrier check used the original record
reply and made no request. Opus’s test run took about 77 s, mostly
the two 10-second deadline controls, the forced timeout
and the first broken pipe test, which waits for a 15-second hang.
`npm run mutations` took 170 s. The blob client keeps at most 32,769
body octets per download and 1 MiB per JSON reply.

### Limits and gaps

- The trial does not vary the upload limit, media detection or the
  media type of a pending upload. It does not test a re-upload, an
  occupied key, a retry or reconciliation.
- Marked is only a substitution by the control server. The service
  never stored it.
- The service never answered 307, 400 or 404 for getBlob in these
  runs. Those answers are tested only against the control server.
- The outer process sees a closed pipe only when it writes. A run that
  started before that write runs to its end or its deadline, and is
  then cleaned up. SIGKILL of the outer process can still prevent
  teardown.
- Inclusion stays `unproven`. Both repositories are on one host.

## 2.5 · Inline claim through a local PDS

Opus 5.5 recorded the two service runs on 2026-12-15 on Linux (WSL2,
kernel 6.18). Astra repeated the trial and extended the controls. The base is `alg2` at `88192cfb`. The report contains no
token, password, private key or raw account response. The DIDs below
belong to accounts that were destroyed with their runs.

### Versions and install

| Item | Value |
|---|---|
| Node for the trial and controls | v24.14.0 (npm 11.9.0) |
| @atproto/pds | 0.7.1, unmodified |
| better-sqlite3 | 12.11.1, built offline under `unshare -rn` with npm's node-gyp, `--nodedir` of v24.14.0, `-j 2` |
| @did-plc/lib | 1.0.0 (also a dependency of the PDS) |
| `npm ci --ignore-scripts` | exit 0, 404 packages |
| `npm audit signatures` | exit 0: 404 packages have verified registry signatures, 164 have verified attestations |

### Isolation

Inside the namespace, every run passed the checks before any service
started:

- The only interface was `lo`, and `lo` was the only interface up.
- There were 0 IPv4 routes and 0 IPv6 routes off loopback.
- The connection to 192.0.2.1 failed with `ENETUNREACH`.
- The run's process was PID 1.

When `inner.ts` runs on the host, it exits 3 with the failure
`network isolation check failed: no service started`. The reason is
`an interface other than loopback exists` (the host has `eth0` and
`lo`). The outside probe did not run.

Forced timeout (`--hang --timeout-ms 15000`, then `20000` in `npm test`):
the services became healthy and were held. At the deadline, 3 processes
named the run directory. SIGTERM did not end unshare. The SIGKILL 5
seconds later did. Then the directory was removed, and 0 processes
remained. Exit 1, as the command requires for a timeout.

Each of SIGINT, SIGTERM and SIGHUP interrupted the first of two
requested runs after both services started. The command exited 1,
removed the directory and reported zero remaining processes. It
never started the second run.

### Two runs from empty state

`npm run trial -- --runs 2`: exit 0. Both runs passed all 18 expected
checks in order. Each run took about 2.2 s, and the service started in
about 1.5 s (60 s allowed). Each run had fresh secrets, fresh accounts
and a new directory. Each directory was removed, and no process was
left.

Run 1 used the first repository `did:plc:ikzsrdtl6f4wsypd5jtz4pnb` and
the second repository `did:plc:ow5tcmzxijuasyx5usr5b7l4`. Run 2 used
different DIDs. The service never answered with an unexpected
status. Each acknowledgment counted only after the exact URI and CID
matched.

| Step | Repo | Member | Result | Octets sent / received |
|---|---|---|---|---|
| createRecord | first | P | acknowledged, CID `bafyreidojqf3…v7zku` | 448 / 335 |
| getRecord | first | P | admitted proof, before A existed | 0 / 494 |
| createRecord | first | A | acknowledged, CID `bafyreibkvuqt…6icuy` | 328 / 335 |
| getRecord | first | A | admitted body | 0 / 375 |
| createRecord | second | A | acknowledged, same CID | 328 / 335 |
| getRecord | second | A | admitted body, same member and CID | 0 / 375 |

Astra repeated the two runs with body counters on account creation
and the strict control. In each run the first account sent 111 octets
and received 699. The second sent 113 and received 700. The strict
request sent 464 and received 85. All transfer counts exclude HTTP
headers and chunk framing.

These are the SHA-256 digests of the raw getRecord bodies from run 1.
Each reply names its own DID, so the digests change between runs.
The octet counts do not.

| Read | Octets | SHA-256 |
|---|---|---|
| P at first | 494 | `1c2106c51d59bb0688bbe9c859fb3b9633193ec432bb6a6b1f01ee38cdfdb1df` |
| A at first | 375 | `e40f8457f29d8ca51259e95f9bb66ef0c6738e11fe8aafecfebead6ec3315e8f` |
| A at second | 375 | `b3d11f18183ff692d5a62c37a59bf8fa884743183cd619e91454f28d915c395d` |

Recoveries in each run. Each uses only the admitted bytes of the
named reads:

| Selection | Sources | Result |
|---|---|---|
| P@first | first | No body, no signer, author null, 1 pending, no file |
| P@first + A@first | first, first | K verified, author true, 278-octet file `29ee20fc…a2bfa` |
| P@first + A@second | first, second | The same file and signer |
| P@first + A@first + A@second | first, first, second | The same file and signer |
| A@second alone | second | Body, no signer, author false, no file |
| P@first, separate lookup | first | Pending. The union of the two separate lookups gives no signer. |

The strict control was run after A's write succeeded in the second
repository, in the same session. It requested `validate: true` for P
at P's unused key. The result was HTTP 400 with error code
`InvalidRequest` and the message
`Unknown lexicon type: pub.rhizomatic.object2p1`. This is the expected
message. The control says nothing about vacancy.

Witness counters per run (`Work`, which excludes CID strings): framed
5,510, copied 9,678, hashed 4,980, retained 3,002, bodies 9,
verifications 6.

### Observed service details (not format requirements)

- The getRecord value dropped the final base64 padding of P's `$bytes`.
  17 §2 accepts that spelling. A has no padding to drop.
- Each acknowledgment returned `validationStatus: "unknown"` and a
  commit revision. The revisions were kept apart, for example
  `3n4qyyugols26` for P in run 1. No inclusion was checked. Each
  delivery keeps `inclusion: "unproven"`.
- Every reply of the service passed the media-type and identity-encoding
  checks of the transport.
- The PDS posted two genesis operations to the stand-in and read no
  DID documents. Its SSRF-protected resolver does not reach plain-HTTP
  loopback. In the service's code, account creation logs that failure
  and continues.
- With dev mode off, the service refuses to start with a `localhost`
  hostname: `Resource URL must use the https scheme`. The trial uses the
  hostname `pds.test`, and no request is sent to it. The service
  reserves the handles `alpha` and `beta`, so the accounts are
  `trialfirst` and `trialsecond`.

### Controls and mutations

All 39 tests passed with exit 0. The 33 HTTP controls use the trial
client and an isolated loopback server. Six tests cover both direct
host invocations, forced timeout cleanup and three interruptions.
The deadline cases wait for the real 10-second deadline.

Astra reproduced three false successes before the header fixes. The
client accepted a half-quoted charset and conflicting content types.
Node also hid a content encoding after 1,000 short headers. All three
controls now fail the transfer before delivery. A separate probe with
a missing unshare executable left a temporary directory behind. After
handling the launch error, the same probe exited 1 and removed it.

Fable found that Node's parsed header limit missed raw bytes. At
`7577f3cb` six controls admitted a delivery in error. A first fix
still missed an oversized head after two blank lines. The revised
client counts from the start of the status line and rejects a blank
preamble. Fable also found that SIGHUP could leave the service running
and SIGINT or SIGTERM could start a second run. The interruption
tests signal the outer Node process directly. Fable found that sending
the signal only to npm can leave the trial running. Closing stdout
after the first summary could strand the next run’s directory.

| Control | Observed |
|---|---|
| Acknowledgment with wrong URI, with wrong CID | `unresolved` with `wrong-uri` and with `wrong-cid`. 1 request each, no retry. |
| Valid reply chunked without a length, padded to exactly 1,048,576 octets | The same A admitted |
| One more octet: declared, oversized declared length, chunked, close-delimited | `declared-too-large` ×2, `body-overflow` ×2, no delivery |
| Dripping body | `deadline` after about 10.0 s, 1 request |
| Exactly 16 KiB through the last blank line, split across writes | A admitted |
| One octet over, 900,000 spaces, 10,000 short fields or a single oversized value | `header-overflow` |
| Blank preamble, repeated 103 responses, undeclared trailer, gzip before chunked | `invalid-head`, `interim`, `trailers`, `transfer-encoding`. No delivery. |
| Short body, no response, redirect, wrong media type, gzip, 203 with valid bytes | `incomplete`, `deadline`, `status`, `media-type`, `content-encoding`, `status`. 1 request each, no follow-up. |
| Half-quoted charset, two content types, late gzip header | Two media type failures and one content encoding failure |
| Repeated `value`, wrong URI | Reply `unavailable` |
| Duplicate `data` inside the record | `invalid-record` |
| P alone while A's read fails | P pending, 1 gap, no file |
| First recovery complete, then the repost read fails | P + repost: no body, no signer, author null, no file |

`npm run mutations` exit 0. The baseline copy passed. The command
killed each mutant, and the named control failed for each one. The
copies were made outside the repository, run with
`--max-old-space-size=512`, at most 4 workers and a 180-second
timeout. The checkout's sources hashed the same before and after.

| Mutation | Named control that failed |
|---|---|
| Accept an oversized chunked reply | One more octet chunked without a length (and the close-delimited case) |
| Ignore an acknowledgment CID | Acknowledgment with the wrong CID |
| Substitute the prepared A when its read fails | P alone while the required A read fails (and the repost case) |
| Reuse the previously read A after the repost read fails | A failed repost read leaves P + repost pending (and the P-alone case) |

`npm run typecheck` (the trial's TS 7.0.2 project, which includes the
witness modules it imports): exit 0.

### The ordinary witness

These ran in `typescript/` under `taskset -c 0-3`:

| Node | `npm ci` | `npm run check` | Claim runner on `claim.json` |
|---|---|---|---|
| v24.0.0 | exit 0 | exit 0, 626 tests pass | exit 0, 101 rows, output SHA-256 prefix `1a248a8d94e08265` |
| v24.14.0 | exit 0 | exit 0, 626 tests pass | exit 0, 101 rows, the same output |

### Limits

- Both repositories are on one host and one service. This trial cannot
  show recovery after an outage or any difference between hosts.
- The identity directory is a stand-in. Nothing here supports a claim
  about DID history, resolution or repository inclusion.
- The namespace isolates the network only. The processes can read and
  write the owner's files.
- SIGKILL of the outer process can prevent teardown. The HTTP limits
  bound the initial head and the payload separately. Chunk framing
  and rejected trailers have no separate raw byte count.
- Blobs, upload limits, media detection, redirects to other hosts,
  occupied keys and retry are out of scope.
- The trial and its controls ran only on Node 24.14.0, as the brief
  requires. The service does not support 24.0.0.
