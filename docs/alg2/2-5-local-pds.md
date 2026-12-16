# 2.5 · Recover an inline claim from a disposable PDS

**Landed in [PR #287](https://github.com/bombadil-labs/rhizomatic/pull/287) · historical brief** of [unit 2](atproto.md#unit-2). One private trial PR.
Can a reader fetch P first, verify it when A arrives and recover the
same file when another repository supplies A? Exercise the actual
repository service over HTTP. An in-memory imitation of its record
endpoints cannot answer this question.

## Trial boundary

Put the trial, its tests, commands and short run report under
`typescript/trials/pds/`. Use a separate private ESM package and
committed npm lock. The trial may import the existing TypeScript
witness. Keep the service out of the witness, its dependency graph
and ordinary CI. No reusable client API yet.

Use [@atproto/pds 0.7.1](https://www.npmjs.com/package/@atproto/pds/v/0.7.1)
on Linux with Node 24.14.0 and disk storage. Use the package unmodified.
Astra checked that its health endpoint answered in a new network
namespace. The service has its own Node requirements. Keep checking
the witness on Node 24.0.0 too.

- Separate installation from execution. Use npm with scripts disabled.
  For SQLite, npm's bundled node-gyp built better-sqlite3 12.11.1 here
  using the local Node headers, two jobs and no network. Document the
  prerequisites. Allow @did-plc/lib 1.0.0 directly if needed for setup.
- Provide one command using `unshare -Urn --fork --pid --kill-child`
  and `ip link set lo up`. Before starting any service, check from
  inside that loopback is the only interface and no external route
  exists. Fail closed on any failed check. Demonstrate that invoking
  the inner command directly on the host refuses to start. This
  isolates the network only. Processes can still access the owner's
  files.
- Use a clean environment, fresh keys and two disposable identities.
  Take no user endpoint, credentials or inherited service configuration.
  Never print credentials, tokens, raw account responses or private keys.
  Allow 60 seconds for startup and five minutes per run. Enforce the
  run limit outside the namespace with a hard kill if necessary. Have
  the outer process remove its private temporary directory after the
  services stop, including on failure. Demonstrate timeout cleanup.
- Only the identity directory may be a local stand-in for account
  setup. State exactly what it does. Use real PDS accounts with
  different DIDs and separate sessions. No external resolution, relay,
  AppView, crawlers or mail. Use only these hosted DIDs for records.
  Keep the preview Lexicon uninstalled. No claim about DID history,
  repository inclusion or access by a live lab follows from this test.

## One signed selection

Use [chapter 17 §§1–5](../../spec/alg2/17-at-records.md) and the
[inline cases](../../vectors/alg2/at-records.md#1-publish-the-signed-claim).
The fixture author K and both service identities have distinct roles.

1. Before writing anything to either repository, check the exact
   [claim file](../../vectors/alg2/files/claim.cbor), member identities,
   proof and both prepared records against §1. Authorize just P then A
   in the first repository and a repost of A in the second. In a
   separate control, request strict validation of P at its unused key
   in the second repository. Never sign or regenerate the claim.
2. For the normal writes use
   [createRecord](https://github.com/bluesky-social/atproto/blob/main/lexicons/com/atproto/repo/createRecord.json)
   with the corresponding session, DID, collection, explicit rkey,
   prepared record and validate omitted. Require the returned URI and
   CID to match before counting an acknowledgment. Record any reported
   revision separately. No update, overwrite, delete or automatic retry.
3. Use unauthenticated
   [getRecord](https://github.com/bluesky-social/atproto/blob/main/lexicons/com/atproto/repo/getRecord.json)
   by DID, collection and key without a version. Fetch P before creating
   A. Carry only the HTTP response bytes into [2.4](2-4-at-reply.md)
   and the extracted delivery into [2.3](2-3-at-json.md). The proof is
   pending with no signer and author null. Fetch the first A after
   creating it. Verify the pair together using the existing file and
   [proof checks](../../spec/alg2/03-proofs.md). Expect only K and
   verified authorship. Keep inclusion unproven.
4. Fetch the repost. Repeat recovery from P and the second A alone,
   then with both copies of A. Assert the source DID of each delivery
   used and keep both locations. Use only admitted bytes from the
   named reads in each recovery. Never fill a gap from
   the input file, prepared records, acknowledgment or a previous
   recovery. Compare each export byte for byte with the fixture.
   The reader explicitly combines deliveries into one selection.
   Separate proof-index lookups retain their own evidence boundaries.
5. After A's ordinary write succeeds in the second repository, use that
   same session for the strict control with validate set to true.
   Require HTTP 400 and a message identifying the unknown Lexicon and
   `pub.rhizomatic.object2p1`. In this build expect
   `Unknown lexicon type: pub.rhizomatic.object2p1`. Record the error
   code. A generic InvalidRequest alone cannot distinguish this from a
   bad key. A failure alone says nothing about vacancy. If the service
   behaves differently, report it and leave the trial failing. Never
   change the profile or lower a check to make the trial pass.

Astra decoded the fixture JSON data, rebuilt each AT map under §2,
hashed it and encoded the CID independently. Both binary fixtures,
keys and CIDs agree with the table. P is 167 octets and A is 78.
The records total 325 octets. The [file](../../spec/alg2/16-files.md)
with P then A is 278 octets, SHA-256
`29ee20fc955845ec79daa16e763112c6e1f21817d24d532c4a37f0f4d32a2bfa`.

## HTTP boundary

For the trial's XRPC calls, use a fixed loopback destination, a
10-second absolute deadline from request start through the last byte
and a 16 KiB response header limit. Never follow a redirect.
Request identity encoding. Accept success only on HTTP 200
with application/json, allowing a UTF-8 charset. Reject other content
encodings. Bound every response body, including errors, to 1,048,576
octets inclusive. Reject excess declared length early. Count chunks
before retaining them, abort at overflow and require a complete body.
Do not rely on Content-Length or buffer an unbounded body first.
Keep work linear in the bytes received. Pass the original getRecord
body through without parsing it into an object or reserializing it.

Record transport failures separately. A limit stop leaves the read
unfinished. Neither a failed request, a malformed reply nor a record
refusal supplies evidence of absence. Keep earlier independent results.
Only a fully checked selection gives a file. A local control server
may supply the following cases through the same HTTP paths.

| Control | Expected |
|---|---|
| Create acknowledgment with wrong URI or wrong CID | Unresolved write, no retry |
| Valid reply split across chunks without Content-Length, padded to the exact limit | Same admitted member |
| One more octet, with an oversized length or chunked without a length | Stop without a delivery |
| Body keeps dripping bytes past the deadline, or response headers exceed 16 KiB | Transport failure and no delivery |
| Short body against declared length, timeout, redirect, wrong media type, compressed response or non-200 with valid bytes | Transport failure, no delivery or follow-up request |
| HTTP 200 JSON with repeated value or wrong URI | Reply unavailable |
| HTTP 200 JSON with a duplicate data field inside the record | Record refused as invalid-record |
| P alone while a required A read fails | P stays pending and no complete export |
| First recovery complete, then the repost read fails for the selection of P plus the repost | P pending, no signer, null author and no export for that selection |

## Evidence for merge

Run twice from empty state. Fail the command on any missing check,
wrong outcome or skipped service. Report versions, settings, isolation,
per-operation status, validation result, byte counts and checked
identifiers. Label observed service details separately from format
requirements. Count transfer sizes directly. The witness retained
counter excludes CID strings. Keep the report free of secrets.

Show named failures for each separate mutation. Accept an oversized
chunked reply, ignore an acknowledgment CID, substitute the prepared A
when its read fails, or reuse the previously read A after the repost
read fails. Use disposable copies with saved originals, timeouts,
bounded Node heaps and at most four workers. Run the trial and its
controls on Node 24.14.0. Run the ordinary witness npm ci, npm run
check and 101 claim cases on both Node versions. Report exits and gaps.

No edits outside the trial directory. No changes to the witness, shared
vectors, CI or archive. No release or live publication. Blob experiments
and reconciliation wait for the next decision. A discrepancy goes
back to Astra.
