# Trial 2.5 · Recover the inline claim through a disposable local PDS

The private trial of [docs/alg2/2-5-local-pds.md](../../../docs/alg2/2-5-local-pds.md).
This private package runs separately from the witness and its CI.
It imports the witness from `../../src`. The witness does not import it.

One run writes P, then A, to a first repository, and A again to a
second repository. Both repositories are on one unmodified
@atproto/pds 0.7.1 on isolated loopback. The trial reads each record
back with unauthenticated getRecord and recovers the 278-octet
`claim.cbor` only from admitted reply bytes. The [run report](REPORT.md)
holds the evidence.

## What this shows and what it does not

The trial shows that the actual service accepts, stores and returns
the prepared records, with the expected keys and CIDs. It also shows
that the existing reply, record, file and proof checks recover the
fixture from those replies. The trial tests transport refusals against
a local control server.

The trial does not show DID history, repository inclusion, recovery
after a host outage or access by a live lab. Both repositories are on
one host. The identity directory is a local stand-in. Inclusion stays
`unproven` in every delivery.

## Prerequisites

- Linux with unprivileged user namespaces, `/usr/bin/unshare` from
  util-linux 2.37 or later (it needs `--kill-child`), and `ip(8)`.
- Node 24.14.0 exactly. The command refuses another version. The
  service requires `^22.22.3 || ^24.11.1 || >=25.1.0`.
- To build better-sqlite3: `python3`, `make`, `g++`, and the headers
  of the Node 24.14.0 installation (`<prefix>/include/node`).
- The witness installed: `cd typescript && npm ci`.

## Install, separately from execution

Install with scripts disabled. Then build the one native module
offline with npm's bundled node-gyp, the local headers and two jobs.
`unshare -rn` removes the network for the build.

```sh
cd typescript/trials/pds
npm ci --ignore-scripts
N="$(dirname "$(dirname "$(command -v node)")")"   # the Node 24.14.0 prefix
B="$(mktemp -d)"
(cd node_modules/better-sqlite3 && unshare -rn env -i PATH="$N/bin:/usr/bin:/bin" HOME="$B" \
  node "$N/lib/node_modules/npm/node_modules/node-gyp/bin/node-gyp.js" rebuild --release --nodedir="$N" -j 2)
rm -r "$B"
npm audit signatures
```

The install has two install scripts, and neither runs. better-sqlite3
12.11.1 (`prebuild-install || node-gyp rebuild`) is built by the command
above, without the prebuild download. The protobufjs 7.6.6
`postinstall` only prints a version warning, so the trial skips it.

## Commands

| Command | What it does |
|---|---|
| `npm run typecheck` | The trial-specific typecheck: `src/`, `test/` and the witness modules they import |
| `npm test` | The control table on isolated loopback, both host refusals and cleanup after timeouts or signals |
| `npm run trial -- --runs 2` | Two independent runs from empty state. Add `--report <file>` for the full JSON |
| `npm run mutations` | The four named mutations, each in a disposable copy outside the repository |

`npm run trial` exits 0 only when every expected check ran and passed
and every run cleaned up. `--hang --timeout-ms N` starts the services,
holds them and lets the outer deadline kill the namespace. Use this
only to test cleanup after a timeout or interruption.

## How a run is isolated

`src/outer.ts` runs on the host. For each run it creates a private
temporary directory (mode 0700) and starts:

```
unshare -Urn --fork --pid --kill-child -- /bin/sh -c '<ip> link set lo up && exec <node> inner.ts <dir>'
```

The command has an empty environment. The limit of five minutes is
enforced outside the namespace. At the limit the outer process sends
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
leave the runs active until their deadlines. Keep stdout open until
exit. A closed pipe during a later run can leave its directory behind.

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
all fields so late encoding headers cannot disappear. Success requires
a single JSON content type.

The only transfer coding allowed is chunked. The 1 MiB body limit
counts payload octets after dechunking. The client rejects a trailer
declaration immediately and any received trailer fields at completion.
Chunk framing and trailers lie outside the head and payload counters.
The 10-second deadline covers the entire request.

The namespace isolates the network only. The processes can still
read and write the owner's files.

## Settings and the one stand-in

The PDS gets its configuration from `envToCfg` and `envToSecrets`. The
settings come from a file of mode 0600 in the run directory, not from
the environment. The PDS process has an empty environment, except for
`TMPDIR` and `HOME`, which point into the run directory.

| Setting | Value | Why |
|---|---|---|
| port | 2583 | Inside the namespace only |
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
| `src/xrpc.ts` | createAccount, createRecord, getRecord and explicit recovery |
| `src/fixture.ts` | Checks the claim file and both prepared records before any write |
| `src/witness.ts` | The only module that names the witness or the vectors by path |
| `test/controls.test.ts`, `test/control.ts` | The control table and its local server |
| `test/isolation.test.ts` | Host refusals and cleanup after timeouts or signals |
| `test/mutations.ts` | The four named mutations |
