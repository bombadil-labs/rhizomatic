# 4.24 · Can I send the evidence behind the alert?

**Landed in [PR #382](https://github.com/bombadil-labs/rhizomatic/pull/382) · historical brief** for [Unit 4](../../ALG2.md#unit-4).
One private TypeScript PR by Opus 5.5.

The sender ran One at Withdraw. The stores have closed.
Why does the file need two observations of the same absence?
Can the reader see both pointers of O1 if its body travels
only once? What may leave if the lab withholds permission
to share just the archive observation?

Implement the sender of [16 §§1, 4 and 5](../../spec/alg2/16-files.md)
from a [4.17 success](4-17-retain-replay.md). Use
[files §§2 and 5–6](../../vectors/alg2/files.md),
[handoff §§1–7](../../vectors/alg2/handoff.md) and
[Replay §§1–3 and 9–11](../../vectors/alg2/replay.md).
Read [15](../../spec/alg2/15-replay.md),
[14 §§2–3](../../spec/alg2/14-basis.md),
[13 §1](../../spec/alg2/13-invocations.md),
[06 §2](../../spec/alg2/06-receipts.md) and
[04](../../spec/alg2/04-coverage.md).
Use the existing [reader](4-22-check-one.md) and
[fork](4-23-fork-two.md) unchanged. A private fixture still
supplies the sender's trusted inputs. Keep live accounts,
AT, a new command and a general recipient out of this PR.

## One decision to send

1. Give the trusted sender one operation taking a local
   ReplayRecord or null, its local disclosure policy for this
   recipient, and optional work meter and lowered limits.
   Check the meter and limits first, then the handle and policy.
   Reject misuse with TypeError, including forged and proxied
   records and meters. Only undefined and null mean an absent
   policy. Any other nonfunction throws even for a null record.
   After validation a null record (a refused run) or absent
   policy gives unavailable without visiting a member.
   No entry from a decoded Replay, an execution grant, a bare
   success or a proposed dependency list.
2. Use the exact retained bytes. In this order select the four
   items of [files §6](../../vectors/alg2/files.md#6-which-members-did-the-run-select),
   each distinct standalone program in first-visit order
   (graphPrograms and graphProgram), and each selected
   publication body in selectionLinks order. Include
   unused imports and every selected path even through a shared
   body. Visit each entry once in Basis table order. For each
   issuer in Key order take its observation, then its receipt
   when present. Keep silent observations. For a strict entry
   append the supporting body of each row in typed order,
   including proof rows. A probe alone contributes coverage
   only. A later strict use of the same entry supplies the
   rows once. Never follow targets or look inside opaque
   context for more members. No unselected candidate, loose
   proof, separate response or call item.
3. Use [16 §1](../../spec/alg2/16-files.md#1-one-file) byte
   order and equality. Keep the file position of each selection
   as it merges, including every use of a shared body. Return
   this local position list with a successful export so the
   sender can account for each inclusion. Add nothing to the
   envelope. No execution, resolution, binding, route, signing,
   verification, fresh reading of host inputs or store fallback.
   Missing required evidence makes the export unavailable.
   If a checked record rules out a missing link, document where
   that is guaranteed. For each kind identify the earlier
   checks or construction that ensure standalone acceptance
   under 16 §2. Do not add a way to forge incomplete records.
4. Before writing the file ask once per distinct member in
   file order. A trusted synchronous sender function closes
   over the intended recipient and purpose. Give it only the
   Replay digest, file position, distinct count, standalone
   length and SHA-256 of this member. Use immutable metadata
   with lowercase hex digests. A grant covers this entire
   member including embedded data, in every role in this
   particular disclosure. A decision about a different
   recipient, run or previous attempt grants nothing here.
   Only literal true grants. Stop at the first other return
   with unavailable. Exceptions propagate. This is a local
   policy check, never a callback to the recipient.
5. Success gives fresh file bytes, the SHA-256 of those bytes
   and the positions. Unavailable gives no bytes, digest,
   positions, partial result or reusable grant. The sender's
   local work and decisions so far remain observable to it.
   Never stream a prefix to a sink or modify the record.
   Document the API, trust boundary and cost in source. Show
   how to recover each entry’s starting offset by walking the
   preceding counts in step 2.

## Work and local stops

Use local ceilings of 65,536 selections and 67,108,864
encoded file octets including framing. Check the count before
admitting each appearance. Each appearance costs a count
and a position write. Its length can contribute to the
descriptive total in files §6 by addition alone. That total
is neither work on bytes nor a ceiling.

Group s selections by retained storage in O(s) work before
sorting. Rows of one response already index shared bodies.
For d distinct stored items use O(d log(d+1)) byte comparisons,
charging the inspected prefix each time. Compare exact bytes
to merge equal copies in different storage. A digest alone
cannot settle equality. Carry each resulting file position
back to every selection. No copy, comparison or byte charge
per row for a shared body. Use checked lengths and references
from the retained handles. Do not call a copying inspection
of a whole response to find one row. Private access must keep
the original protections, including on direct module imports.
Never expose borrowed storage.

After merging, size the complete file before policy or
allocation of its output buffer. A crossing throws ExecutionLimit
with earlier charges intact and no result. Allow tests to lower
each ceiling separately to a nonnegative integer including zero.
Each call has fresh allowances and private state, including
during a policy callback. A reused meter accumulates work.

Use the retained Replay digest for the association. Compute
the member digest once just before asking about that member.
Count the final file hash once on success. Account for
selections, distinct stored items, entry, issuer and row
visits, distinct file members and their octets, comparison
counts and octets examined, position writes, policy calls,
hashes and bytes hashed, copies and bytes written. Include
the existing file writer's work if used. No new admission or
index for the receiver during export.

Require linear work in the selected links outside ordering,
charged octets and the caller’s own policy. No enumeration
of import paths beyond the recorded links, no scan of earlier
selections per row or of the file per grant. Document transient
and retained storage. Bound large products on paper.

## Evidence

1. Derive [files §6](../../vectors/alg2/files.md#6-which-members-did-the-run-select)
   before running the witness. Produce all three files from
   genuine successes using public modules. Generate Withdraw's
   coverage and proofs from the stipulated holdings and test
   keys. The old handoff setup reads withdrawal.cbor for some
   coverage. Prove the new sender can run without that file
   or any of the three expected envelopes available, including
   at module load. Use separate fixture inputs and existing
   deterministic test signing. Close the routes before export.
   Compare the returned positions and the bytes at every hop
   with the independent expectations, each policy transcript
   with the member lengths and digest column, and each whole
   file byte for byte. Inspect all members. Account for 65
   selections, 21 entries, 21 issuers, 16 rows and 54 members
   at Withdraw. Explain entries 4 and 12 and both uses of 50
   at 19. Vary delivery order and include an unrelated candidate.
2. Pass only generated file bytes across to the recipient as
   the file input. Use the two existing trial main functions
   with injected local reads. Supply the reader's expected
   Replay digest, pins, authority, context and choices separately
   as in handoff §§6–7. Exercise verification, the fresh One
   and Two decisions, first difference, and withholding 21.
   Show the missing member supplied separately restores One.
   Add m to the intact file. Charge the extra intake, retain
   verification with unchanged requested evidence work after
   intake and distinguish the changed set. Change the expected
   Replay digest alone and an observation pin alone. Neither
   verifies. Also generate a consistent report with another
   test observer for all 21 requests. Derive its signed
   observations and independent pins from the fixture terms.
   Check under its own choices and show the original reader
   refuses the substitution. Even when given the new expected
   Replay digest alone the old authority choices must fail.
   Keep these controls local. Never derive trust from the delivery.
3. Exercise Relay's idle call and publication (Replay §10),
   repeated paths to one program, and §9 with both issuers.
   With two names for the same q retain both observations
   including silence, just one receipt and one A after merging.
   Check the exact set by hand. Include an unused publication
   candidate, a pointer whose target is otherwise absent and
   a body needed by a proof alone. Exercise empty demand and
   repeated uses. Include a probe-only success from the existing
   fixtures. Defer the full Survey export vector and strict
   upgrade pressure test to the next brief.
4. Deny each distinct member in turn on all three files. Require
   exactly position + 1 decisions, no file write or file hash,
   and a clean retry. Cover missing policy, null from a real
   refusal, false, undefined, a truthy object, a promise,
   a throw, different recipients, changed returned arrays,
   forged handles, direct imports and fresh module loads.
   Retain the policy metadata and try to change it. Re-enter
   the export from the policy, once to success and once to
   a denial, with the same record and meter. Compare both
   outputs and all counters against isolated calls. Keep the
   outer success exact in both cases.
   For Withdraw fit at 65 and 41,847, then stop one below
   each. The selection crossing admits 64. The file crossing
   admits all 65. Require zero policy calls and file writes
   on each crossing. Check 54 member hashes of 41,674 octets
   in total on success, before the final file hash.
   Use a small shared body with repeated rows and a guard
   on accesses or copies independent of the meter to expose
   a rescan or a body copy per row. Show that adding references
   to the same storage leaves only one representative of
   that storage to sort. Include equal bytes in separate storage.
5. Run single faults in disposable copies. Each named test
   passes alone first, then fails for the intended reason.
   Restore from saved bytes and compare each time. Report
   earlier stops, approximations and survivors.

   - Omit the invocation, an idle program, a published standalone
     program or its selected publication. Add an unselected
     publication, a loose proof, a target or an embedded response.
   - Use first-use order for the table. Skip silence, one empty
     archive observation, a proof row or the second pointer link.
     Merge equal responses before visiting their coverage.
   - Sort by length or digest. Keep duplicate bodies. Return a
     selection ordinal as a file position. Copy the body per row.
   - Accept a truthy denial. Ask per appearance. Reuse the first
     recipient's grant. Continue after refusal. Write before the
     final grant. Skip framing in sizing. Compare or charge
     a shared body once per row. Reset a ceiling per request.
     Share write state across calls.
   - Reopen a route. Take the expected pin from the new observation
     in the recipient control. Treat the extra m as required.

Only typescript/src and typescript/test may change. Keep test
derivations beside the tests. Report any new portable derivations
separately for Astra to record before the isolated Rust export.
Follow the branch machine rules. Run typecheck, the full private
suite with the spec reporter
and at most four workers, and the unchanged 101 claims on Node
24.0.0 and 24.14.0. Compare stdout of the claims byte for byte
with the agreed pin on both. Stop and report a shared contract
conflict. Do not change the reader, trials or shared wire formats.
