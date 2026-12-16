# 2.2 · Recover a signed claim from binary AT records

**Landed in [PR #284](https://github.com/bombadil-labs/rhizomatic/pull/284) · historical brief** of [unit 2](atproto.md#unit-2). One private TypeScript PR.
A proof arrives from one account. A second account supplies the exact
assertion, inline or by blob. A reader with permission to combine the
two can recover the original signed file. A repost changes where the
reader got the evidence. Only the detached proof can verify the author.

Use [chapter 17](../../spec/alg2/17-at-records.md) §§1–3 and 5 and the
explicit selection rule in §4. Use the [Lexicon](../../spec/alg2/pub.rhizomatic.object2p1.json)
and [record cases](../../vectors/alg2/at-records.md). Implement the binary
form only. Keep the AT map and link grammar separate from chapter 02.
No change to the inner bytes, signing rules or file format.

## One record at a time

Provide independently testable operations. Names are local. Use typed
results and Uint8Array bytes. Do not trust a caller's prior check.

1. **Prepare** from one exact member. For length zero or above 8 MiB
   return local `unavailable` without an output. Otherwise apply
   [standalone inspection](../../spec/alg2/16-files.md#2-members).
   Preserve its refusal or capability error. For a body or shaped proof,
   return collection, key, canonical binary record and record CID. For
   a blob also return its exact bytes and raw CID. Do no signing or I/O.
2. **Check carrier bytes** from the stated repository DID, collection,
   key, binary record, advertised record CID and optional blob. Carry
   any reported revision separately. The caller supplies an established
   DID and retains the observations, including failures. Treat location
   and revision as supplied metadata with no inclusion proof. Missing
   required input is outside this operation. Wrong argument kinds throw
   TypeError. Check supplied strings and bytes in §3 order, including
   exact CID spelling. Ignore any blob on an inline record. Stop just
   after the member digest check in step 5. On failure report the first
   carrier reason and no candidate. On success expose the exact candidate
   bytes and separate carrier facts for pin resolution.
3. **Inspect a delivery** from the same raw inputs. Run operation 2
   once, then inspect the candidate under chapter 16 §2. Keep a member
   refusal distinct from a carrier failure. Preserve the candidate on a
   member refusal, with no admission. On success keep the exact member,
   its standalone outcome and the carrier facts. A shaped proof still
   needs its body and verification. A caller can use operation 2 alone
   to retain the candidate when inspection is unavailable.

Each preparation or delivery inspection gets a fresh [fraction
budget](2-1-fractions.md). A host stop throws `ExecutionLimit` and a
deferred domain throws `Unimplemented`. No completed inspection, missing
record, invalid member or pending signature follows from either throw.
A separate record still gets its own check. An explicit later file
batch has its usual single budget. Exercise file recovery using the
landed file operations. No batch API, discovery or source union needed.

## Bounds and integrity

Check collection and key before parsing the record. Reject impossible
lengths before allocating or copying payloads. The largest binary record
is 32,809 octets. Check supplied blob length against the validated
descriptor before copying or hashing it. Missing bytes differ from a
supplied empty blob. Keep checked bytes stable through hashing, inspection
and retention, including shared storage. No result aliases caller storage.
Charge work to this input only. Use linear byte work plus the existing
member costs. Avoid repeated growing concatenations, unbounded recursion,
generic map decoding and any scan of other records. Report the passes
and copies for each route. No new metering framework.

## Evidence for merge

- Match A and P in §1 and **all** assertion cases and binary fixtures
  in §5. Derive large test inputs from the recipes. Match the exact
  identifiers, lengths, threshold decisions and signed files. Check
  the records in both directions. Recover both claims after reversal,
  retries and reposting under another DID. Check pending, verified and
  failed proof states using the existing witness. A missing or substituted
  blob cannot complete the selection. No signer comes from the DID.
- Exercise all applicable binary cases in §3, including the blob faults
  on B. B itself can pass operation 2 using the existing descriptor.
  Full inspection of that typed value still throws `Unimplemented`.
  Check that the wrong key supplies no candidate and a correctly carried
  foreign generation retains its bytes with `unsupported`. No standalone
  program, typed value or Replay implementation.
- Check a wrong link tag or prefix, extra fields, a duplicate field,
  false advertised lengths, a nonminimal size, trailing bytes, an invalid
  CID final pad bit and a key with a trailing newline. Combine faults
  across successive steps to pin precedence. Include a supplied empty
  blob, and an inline success with unrelated blob bytes. Mutate inputs
  after success and verify the retained bytes.
- Use the [2.1](2-1-fractions.md) over-budget Fibonacci body in an
  independently assembled inline record. A wrong record CID still fails
  first. With correct identifiers the carrier check succeeds and full
  inspection stops. Two independent records each using the exact budget
  both pass. An earlier valid claim still verifies after another record
  stops.
- Run `npm ci`, `npm run check` and the original 101 cases on Node 24.0.0
  and local Node 24. Show named failures after separately bypassing
  record CID equality and accepting a substituted blob of the right
  length. Require exactly `blob-mismatch` for the substitution.
  Use disposable copies, a timeout, a bounded Node heap and at
  most four workers. Restore from saved copies. Report revision, commands,
  exits, gaps and costs. Return disagreements to Astra.

Edit only `typescript/src/` and `typescript/test/`. No new dependency,
fixture edits, JSON adapter, server, network integration, account,
retry engine, store, archive or release work. Use the reviewed expectations
directly. Never generate them from the witness.
