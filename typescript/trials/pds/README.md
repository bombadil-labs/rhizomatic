# Trials 2.5 to 2.10 · Recover signed claims through a disposable local PDS

The private trial of [docs/alg2/2-5-local-pds.md](../../../docs/alg2/2-5-local-pds.md),
[docs/alg2/2-6-signed-blob.md](../../../docs/alg2/2-6-signed-blob.md),
[docs/alg2/2-7-server-size.md](../../../docs/alg2/2-7-server-size.md),
[docs/alg2/2-8-media.md](../../../docs/alg2/2-8-media.md),
[docs/alg2/2-9-inline-retry.md](../../../docs/alg2/2-9-inline-retry.md) and
[docs/alg2/2-10-blob-repair.md](../../../docs/alg2/2-10-blob-repair.md).
This private package runs separately from the witness and its CI.
It imports the witness from `../../src`. The witness does not import it.

Each run starts with the default upload limit. It writes P, then A,
to a first repository, and A again to a second repository. Both repositories are on one unmodified
@atproto/pds 0.7.1 on isolated loopback. The trial reads each record
back with unauthenticated getRecord and recovers the 278-octet
`claim.cbor` only from admitted reply bytes.

Each run then carries the 2.6 selection in the first repository. It
writes and reads Proof, the 167-octet detached proof over Large. It
uploads the 32,769 octets of Large, checks the upload reply's
descriptor against the prepared record and only then creates the
record. It reads the record without bytes (`blob-unavailable`), makes
one unauthenticated getBlob for the raw CID that the key fixes and
recovers the 32,970-octet file from the two admitted reads alone.

Slice 2.7 adds a second setting to each run. It starts a fresh
service with only `blobUploadLimit` raised to 8,388,608 and uses one
account for Maximum. Both settings must pass. One selection writer
prepares every member before any request. [Inline, Maximum, Over] is
unavailable with zero requests, because the carrier cannot prepare the
8,388,609 octets of Over. Under the default setting the writer sends
[Inline, Maximum] as create, upload, and the service answers the
8,388,608-octet upload with a complete HTTP 413, so Maximum gets no
create and no read. Under the raised setting Maximum is uploaded,
created, read and downloaded once. A recovery reports its sources,
gaps, verified signers and author flag in every case, and exports a
signed file only when every read succeeded and the export is exactly
the distinct admitted members.

Slice 2.8 appends six requests to the default setting, after the
size checks, one request per row. In the first account it uploads B
and B-marked as probes only: no record is created for them and they
are never admitted evidence. Then the selection writer delivers
Marked. The service reports `application/dicom` for Marked, so the
strict check of the upload reply refuses the descriptor and no create
is sent. In the second account, which has never received Large, it
uploads Large once as `application/pdf`. This leaves a pending blob
without a record. Then the writer delivers the identical Large as
`application/octet-stream`. The reply matches exactly and the writer
sends its one create. The service answers HTTP 400 `InvalidMimeType`
and names the stored `application/pdf` and the supplied
`application/octet-stream`. The write stays unresolved: no read,
alternate descriptor, retry or metadata repair follows. A matched
upload is not a delivered member.

Slice 2.9 appends six requests to the raised setting, whose
repository holds neither A nor P after the size checks. The default
setting is unchanged. Before any new request the run checks A and P
against §1 again and authorizes the exact selection. A second
publisher's attempt for A then passes the retry gate on two fixture
premises, an earlier unresolved dispatch and a vacancy established
after it, before the first publisher creates A. Its create waits.
The run creates and reads P. It creates A and keeps the service's
matching acknowledgment in its own log, but withholds it from the
publisher at the client boundary, a simulated loss. The publisher
sees an uncertain write and settles it with one fresh getRecord.
The second publisher checks the retry conditions again at dispatch.
Only the original unresolved attempt and its own read can use this
retry, once. A known removal ends the old permission. The second
publisher sends the identical create body in the same session at
the now occupied key. The service answers a complete
HTTP 500 `InternalServerError`, and that publisher settles its own
attempt with its own fresh read. Each A read, combined separately
with P, gives K alone, a true author and the 278 octets of
`claim.cbor`. The failed create stays in the report beside the read
that settled it.

Slice 2.10 appends seven requests to the default setting, after 2.8,
all for the first account's Large. The raised setting is unchanged.
The publisher first fixes the intended delivery: DID, collection,
key, record CID, raw CID and an owned copy of the 32,769 octets,
checked against §5. Then the harness simulates disk loss. It moves
aside only the first account's permanent Large file, at
`<run>/pds/blobs/<first DID>/<raw CID>`, into a new private directory
`<run>/held-<random>` (see "The disk fault" below). One repair
sequence follows. A fresh getRecord at the intended path finds the
exact record, and one getBlob gets a complete HTTP 400
`InvalidRequest` with message `Blob not found`, one of the two
responses that offer a repair. The other is a complete 400 with
error `BlobNotFound`. Both require one JSON media type and unique
top-level field names after decoding escapes. At dispatch the publisher checks its
continuing permission for this exact delivery, the bound service and
the first account's session. It uploads the identical Large once. The
reply matches, but a matching upload alone is not a delivery: a
second fresh getRecord and getBlob still get the same 400, so the
repair stays unresolved. The locked service keeps the stored blob's
row and promotes an upload only while a row is pending, so the
permanent file stays missing. Only after that outcome is recorded
does a separate operator step put the held file back, without
overwriting anything. A new read, with no upload permission, then
recovers Large. With the earlier Proof it gives K alone, author true
and the exact 32,970-octet file. The repair attempt stays unresolved
in the report beside it. The [run report](REPORT.md) holds the
evidence.

## What this shows and what it does not

The trial shows that the actual service accepts, stores and returns
the prepared records, with the expected keys and CIDs. It also shows
that the existing reply, record, file and proof checks recover the
fixture from those replies. For the blob, it shows that the service's
upload descriptor equals the prepared one and that the bytes from one
getBlob pass the record check. The trial tests transport refusals
against a local control server.

The trial does not show DID history, repository inclusion, recovery
after a host outage or access by a live lab. Both repositories are on
one host. The identity directory is a local stand-in. Inclusion stays
`unproven` in every delivery. The trial varies only the service's
upload limit and, in 2.8, the media type of one pending upload at a
fixed length. B and B-marked are standalone Text values. The trial
uses them only as upload probes and never creates their records.

The reader can now identify all twelve file member kinds. Only
bodies and detached proofs participate in claim lookup. The exact
export check still compares the entire selection.

Reconciliation in 2.9 reads one record at the selected DID,
collection and key. It shows what that service returned at that
moment, not repository inclusion. The publisher's loss of the
acknowledgment is simulated at the client boundary: the service did
answer. Both attempts write through one session. The vacancy premise
and the earlier dispatch of the second publisher are stipulated, not
observed. The 2.9 reconciliation covers only inline members. Blob
repair is 2.10's subject, below. DID resolution and service discovery
are part of neither. The
controls stand in a second service for the same DID with a fixed
binding.

Blob repair in 2.10 tests one service build with one simulated loss of
stored bytes: a file moved aside by the harness, not a disk fault, a
deletion or a takedown. It shows what that build answered: the same
400 before and after a matching re-upload. It does not show how other
servers or other blob stores behave, and no service response is
treated as proof of deletion or as permission. The later successful
read follows an operator's restoration. It does not show that the
upload restored anything. Permission and the intent's state are
explicit inputs, not observed facts. The upload leaves a temporary
file in the service's own store, which the trial does not inspect.

## Prerequisites

- Linux with unprivileged user namespaces, `/usr/bin/unshare` from
  util-linux 2.37 or later (it needs `--kill-child`), and `ip(8)`.
- Node 24.14.0 exactly. The command refuses another version. The
  service requires `^22.22.3 || ^24.11.1 || >=25.1.0`.
- To build better-sqlite3: `python3`, `make`, `g++`, and the headers
  of the Node 24.14.0 installation (`<prefix>/include/node`).
- The witness installed. Use the same checked install as below, with
  the project directory `<checkout>/typescript` and the package name
  `rhizomatic-alg2`.

## Install, separately from execution

First verify the target. The project directory must be an absolute
path inside the intended checkout, must exist, and must hold
`package.json` and `package-lock.json` that both name
`rhizomatic-alg2-pds-trial`. Stop on any failed check or failed
directory change. Then run npm only with `--prefix` set to that
verified absolute directory. Never install from a parent directory
and never run a bare `npm ci`: npm can otherwise resolve a different
project and replace its dependencies.

Install with scripts disabled. Then build the one native module
offline with npm's bundled node-gyp, the local headers and two jobs.
`unshare -rn` removes the network for the build.

```sh
set -eu
CHECKOUT=/absolute/path/to/your/checkout          # the intended checkout, absolute
P="$(realpath -e "$CHECKOUT/typescript/trials/pds")"
case "$P" in "$(realpath -e "$CHECKOUT")"/*) ;; *) echo "outside the checkout"; exit 1 ;; esac
cd "$P"
test -f "$P/package.json" && test -f "$P/package-lock.json"
test "$(node -p 'require(process.argv[1]).name' "$P/package.json")" = rhizomatic-alg2-pds-trial
test "$(node -p 'require(process.argv[1]).name' "$P/package-lock.json")" = rhizomatic-alg2-pds-trial
npm --prefix "$P" ci --ignore-scripts
N="$(dirname "$(dirname "$(command -v node)")")"   # the Node 24.14.0 prefix
B="$(mktemp -d)"
(cd "$P/node_modules/better-sqlite3" && unshare -rn env -i PATH="$N/bin:/usr/bin:/bin" HOME="$B" \
  node "$N/lib/node_modules/npm/node_modules/node-gyp/bin/node-gyp.js" rebuild --release --nodedir="$N" -j 2)
rm -r "$B"
npm --prefix "$P" audit signatures
```

Run the commands below the same way, for example
`npm --prefix "$P" run trial -- --runs 2`.

The install has two install scripts, and neither runs. better-sqlite3
12.11.1 (`prebuild-install || node-gyp rebuild`) is built by the command
above, without the prebuild download. The protobufjs 7.6.6
`postinstall` only prints a version warning, so the trial skips it.

## Commands

| Command | What it does |
|---|---|
| `npm run typecheck` | The trial-specific typecheck: `src/`, `test/` and the witness modules they import |
| `npm test` | The control tables of 2.5 to 2.10 on isolated loopback, both host refusals, cleanup after timeouts, signals and a broken output pipe, and the 2.10 disk guard in disposable directories |
| `npm run trial -- --runs 2` | Two independent runs, each with the default and then the raised setting, every setting from empty state. Add `--report <file>` for the full JSON |
| `npm run mutations` | All HTTP controls on a clean copy, then one named test for each of twenty-three disposable mutants |

`npm run trial` exits 0 only when both settings ran in every run, every
expected check of each setting ran and passed, the requests after
startup were exactly the expected ones, and every run cleaned up. `--hang --timeout-ms N` starts the services,
holds them and lets the outer deadline kill the namespace. Use this
only to test cleanup after a timeout or interruption.

## How a run is isolated

`src/outer.ts` runs on the host. For each run it creates a private
temporary directory (mode 0700) and starts:

```
unshare -Urn --fork --pid --kill-child -- /bin/sh -c '<ip> link set lo up && exec <node> inner.ts <dir> <setting>'
```

The command has an empty environment. The limit of five minutes per setting
is enforced outside the namespace. At the limit the outer process sends
SIGTERM to unshare, then SIGKILL 5 seconds later. When unshare dies,
`--kill-child` kills the first process of the namespace. The kernel
then kills every other process in the PID namespace. After unshare
exits, the outer process checks for processes whose command lines still
name the run directory, then deletes the directory. A failed launch
also runs this cleanup.

On SIGINT, SIGTERM or SIGHUP the outer process kills unshare, waits
for cleanup and exits with failure without starting another run. It
cannot catch SIGKILL. Killing the outer process that way can leave
services and a private directory containing disposable secrets behind.

For scripted interruption use `node --max-old-space-size=512 src/outer.ts --runs 2`
and signal that process or its group. A signal sent only to npm can
leave the runs active until their deadlines, because npm does not pass
it to the outer process.

A failed write to stdout cancels the command like a signal. This
happens when the reader of the output goes away (EPIPE). The outer
process kills the live run's unshare, removes its directory, starts
no further run and exits 1. It waits for each summary write to finish
or fail before it starts the next run or chooses the exit code. So a
pipe closed at the final summary of a passing run still gives exit 1.
The process can find a closed pipe only when it writes: a run that
started before the next write still runs to its end or its deadline,
and is then cleaned up. With `--report <file>` the JSON report is
still written.

Before `src/inner.ts` starts any service, `src/isolation.ts` checks
the network namespace of its own process. Every condition below must
hold:

- `/proc/self/net/dev` lists only `lo`.
- `lo` is the only interface that is up, and it has 127.0.0.1.
- No IPv4 route exists, and every IPv6 route uses `lo`.
- A TCP connection to 192.0.2.1 fails with `ENETUNREACH`.

`/sys/class/net` is not used. Without a mount namespace, it shows the
interfaces of the host. If any check fails, inner.ts exits 3 with no
service started. This is what happens when inner.ts runs directly on
the host.

The PDS entry point repeats the isolation check before reading its
settings. The scripted HTTP controls and their mutation runs start in
fresh namespaces through `test/controls.sh` and check isolation before
listening.

The client counts the raw response from the first byte of the HTTP
status line through the blank line that ends the headers. The limit
is 16,384 octets including whitespace and line endings. It rejects a
blank preamble, interim responses and protocol upgrades. It reads
all fields so late encoding headers cannot disappear. All successful
responses except getBlob require a single JSON content type.

The only transfer coding allowed is chunked. The 1 MiB JSON response limit
counts payload octets after dechunking. The client rejects a trailer
declaration immediately and any received trailer fields at completion.
Chunk framing and trailers lie outside the head and payload counters.
The 10-second deadline covers the entire request.

getBlob is the one other response kind. Success requires HTTP 200 and
a single Content-Type of exactly `application/octet-stream` with no
parameter. Every getBlob body, an error body included, is bounded to
the selected member's exact length, inclusive: 32,769 octets for Large
and 8,388,608 for Maximum, never more than 8,388,608 and never a length
taken from a reply. A declared length above it fails before the body
is read, and each chunk is counted before it is kept. A transfer
failure (status, media type, coding, interruption or a limit) is kept
apart from a completed body that fails the record check
(`blob-mismatch`). The upload sends the member octets as
`application/octet-stream` in the account's session. Its reply is a
JSON reply under the 1 MiB limit. The one exception is the 2.8 pending
upload of Large, which sends `application/pdf` outside the carrier.
That type never enters a record.

A server may answer an upload before it has read the body. A complete
response decides the outcome even if the client could not finish
sending. Only a complete HTTP 413 is a size refusal. A connection
failure before a response head, or a response cut short, is an
interrupted upload, never a size refusal. Neither is retried and
neither allows a create. The request body length is what the client
offered: it is not evidence of what a server that refuses early read.

The transport logs each request when it starts and updates that entry
when it finishes. It keeps the method, XRPC operation, member, the
account's safe label (`first` or `second`), whether it carried a
session, the request body's media type, status, outcome, octets offered
and received, body ceiling and time. The exact expected list checks
all of these except the octet counts and time. A refused head leaves the received body count
unknown. The log excludes queries, tokens, passwords and bodies. A run compares the requests after
startup with the exact expected list of its setting.

The namespace isolates the network only. The processes can still
read and write the owner's files.

## The disk fault (2.10)

`src/disk.ts` is the only code that changes a file the service wrote,
and only `src/inner.ts` and the disk tests import it. The publisher
and the reader (`src/repair.ts`, `src/xrpc.ts`) never touch the
filesystem, and a test checks their imports. When a run starts,
`inner.ts` claims its run directory: an absolute path with no
symlink in it, named by the outer command's prefix, a real directory
of mode 0700 owned by this user, and empty. Its device and inode are
kept. The fault takes no path option. It derives the one source from
that root, `pds/blobs`, the run's fresh first DID (a `did:plc`
identifier) and the raw CID that Large's bytes fix, which must equal
the fixed raw CID. Before moving anything it requires each directory
to be real (no symlink), on the root's device and at its own real
path, and the file to be regular, with one link, 32,769 octets and
the exact bytes, read through `O_NOFOLLOW` from the same inode. Any
mismatch stops the run with nothing moved. The hold is a new directory
of mode 0700 at the root of the run, outside the blob store. The move
is an exclusive hard link into it, then the removal of the original
name. No store scan, database edit or service change.

The restoration is a separate operator step. It checks the same
conditions, refuses if the original path has reappeared, links the
held file back exclusively (never overwriting) and only then removes
the held name and the holding directory. Both paths stay inside the
run directory, so the outer cleanup removes them whether or not the
run passes. The report keeps the disk work apart from the reader's.

## Settings and the one stand-in

The PDS gets its configuration from `envToCfg` and `envToSecrets`. The
settings come from a file of mode 0600 in the run directory, not from
the environment. The PDS process has an empty environment, except for
`TMPDIR` and `HOME`, which point into the run directory.

| Setting | Value | Why |
|---|---|---|
| port | 2583 | Inside the namespace only |
| blobUploadLimit | unset (5,242,880) in the default setting; 8,388,608 in the raised setting | The only difference between the two settings. describeServer reports the effective value. |
| hostname | `pds.test` | Without dev mode, the service refuses a non-HTTPS public URL, and `localhost` gives `http://`. With `pds.test` the public URL is `https://pds.test`. No request goes to that URL. Handles end in `.pds.test`. |
| dataDirectory, blobstoreDiskLocation | `<run>/pds`, `<run>/pds/blobs` | Disk storage, deleted with the run |
| didPlcUrl | `http://127.0.0.1:2582` | The identity directory stand-in |
| inviteRequired | false | Two accounts with no invite codes |
| crawlers | none | No relay |
| devMode | unset (false) | Dev mode is not turned on |
| jwtSecret, adminPassword, PLC rotation key | fresh random values for each run | Never printed |

No email, AppView, moderation service or relay is configured. The
accounts are `trialfirst.pds.test` and `trialsecond.pds.test`. Each
has a fresh random password, an `@example.com` address that the
service never mails, and its own session. Tokens stay in memory.

**The identity directory stand-in** (`src/plc.ts`) is the only
stand-in in the trial. It does exactly these things:

- It accepts `POST /<did>` with a JSON body of at most 64 KiB. The
  body is checked by `assureValidCreationOp` of @did-plc/lib 1.0.0.
  That function checks the signature against the rotation keys of the
  operation, and it checks that the DID is the hash of the operation.
  The stand-in keeps a valid genesis operation for a new DID in memory
  and answers 200. It refuses anything else with 400.
- It serves `GET /<did>` and `GET /<did>/data` for a DID that it holds.
- It answers every other request with 404.

The stand-in keeps no history, audit log or export. In the recorded
runs, the PDS posted two genesis operations and read no documents. Its
own DID resolution uses SSRF-protected fetch, which does not reach
plain-HTTP loopback. A resolution failure during account creation is
logged and ignored by the service.

## Layout

| File | Role |
|---|---|
| `src/outer.ts` | The command: namespace, run limit, cleanup, summary |
| `src/inner.ts` | One run: isolation check, fixture check, services, the selection, the report |
| `src/isolation.ts` | The fail-closed network check |
| `src/service.ts` | The PDS process |
| `src/plc.ts` | The identity directory stand-in |
| `src/http.ts` | The bounded transport of the HTTP boundary |
| `src/xrpc.ts` | createAccount, createRecord, getRecord, uploadBlob, getBlob, describeServer, the selection writer and explicit recovery |
| `src/fixture.ts` | Checks the claim file, both prepared records, Large, Proof, Marked, the expected 2.6 file, Inline, Maximum and Over, and B and B-marked before any write |
| `src/media.ts` | The 2.8 requests: the probes, the pending upload, the writer's deliveries, the independent reply check, the observed conflict and the report row of the second account's create |
| `src/reconcile.ts` | The 2.9 publisher: the intended snapshot, one dispatch and the withheld-reply boundary, the reconciliation read and its one decision, and the retry gate |
| `src/repair.ts` | The 2.10 publisher and reader: the intended blob delivery, one fresh read and its decision, the two exact missing-blob responses, the dispatch check and one repair sequence. No filesystem access |
| `src/disk.ts` | The 2.10 harness: the run-root claim, the simulated disk loss of one file and the operator's restoration |
| `src/rundir.ts` | Creates and removes a run directory, for the outer command and the disk tests |
| `src/witness.ts` | The only module that names the witness or the vectors by path |
| `test/controls.test.ts`, `test/control.ts` | The 2.5 control table and the local server |
| `test/blob.test.ts` | The 2.6 control table: upload descriptors, records before download, downloads, and failures after a recovery |
| `test/size.test.ts` | The 2.7 control table: exact export, the selection writer, upload outcomes and Maximum downloads |
| `test/media.test.ts` | The 2.8 controls: upload replies, the first account's probes and Marked, the second account's pending upload and conflict, and its report row |
| `test/retry.test.ts` | The 2.9 controls: an uncertain create read at a second service, every row of the retry table, a withheld acknowledgment, reads after a successful recovery, the retry gate and the byte comparison |
| `test/repair.test.ts` | The 2.10 controls: the repair cases, each missing-blob response and refusal, both conflicts before and after the upload, the dispatch check, caller buffer reuse and a later restoration by another party |
| `test/disk.test.ts` | The 2.10 disk guard in disposable directories: symlinks, changed bytes, extra links, unsafe components, the run-root claim, an occupied restore path and cleanup after a failed run |
| `test/isolation.test.ts` | Host refusals and cleanup after timeouts, signals or a broken output pipe |
| `test/mutations.ts` | The twenty-three named mutations |
