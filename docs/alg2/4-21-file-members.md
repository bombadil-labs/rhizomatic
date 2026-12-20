# 4.21 · What arrived in the file?

**Landed in [PR #371](https://github.com/bombadil-labs/rhizomatic/pull/371) · historical brief** for [Unit 4](../../ALG2.md#unit-4).
One private TypeScript PR by Opus 5.5.

Can I open the withdrawal file and identify the two programs?
If one is missing, what can I still read? Can I inspect a call
without its parent? If three items are bad, can I give the sender
their exact positions and still recover the other nine?

Begin with [files §§1–5](../../vectors/alg2/files.md) and
[16 §§1–3 and 5](../../spec/alg2/16-files.md). Follow the links
in §2 to each standalone check. Read §4, [handoff §4](../../vectors/alg2/handoff.md#4-what-must-travel)
and [15 §4](../../spec/alg2/15-replay.md#4-what-a-recipient-checks)
for the limits of this step. Keep [17 §§1–3 and 5](../../spec/alg2/17-at-records.md),
[AT records §§1–3](../../vectors/alg2/at-records.md) and the
[signed claim cases](../../vectors/alg2/claim.md).

## One dispatch for twelve member kinds

1. Keep envelope reading and set writing opaque. Check the whole
   envelope, including any expected file digest, before opening
   member zero. Use the same standalone inspection for a single
   member, each member in a file, claim receipt and a member
   carried by either existing AT representation.
2. Require exactly one fully framed restricted array with a domain
   listed in 16 §2. Otherwise return `invalid-encoding`. A signing
   input, a nested file and an unknown domain fail here. For a
   recognized domain require integer 2 and Text "preview.1" next.
   Missing, mistyped or different values give `unsupported`.
   Then use the existing standalone reader for that literal
   domain. Supply no expected type, address, invocation, program
   table or other authority. Keep the result shapes and stage order.
   Widen member refusals to every standalone refusal of the twelve
   readers. Carry the `invalid-program` site wherever a member
   refusal is returned.
3. Keep the body and proof outcomes. Widen the discriminated
   member result so a public consumer can distinguish all ten
   additional domains and use the checked Value, request,
   standalone program plan, result, support report, root or call
   identity, Basis, evaluation or Replay directly. Exercise the
   public accessors. Reading an item again to prove a test
   expectation is fine. Requiring the consumer to parse it again
   to get the handle is outside this design.
4. Return one outcome per member in file order past semantic
   refusals. Retain the original bytes even on refusal. A later
   caller can present those exact bytes at a pin. Do no resolution
   during inspection. In particular, check a program alone even
   when its imports are present. Keep the existing local stops on
   deferred forms inside a program. Propagate `Unimplemented` and
   `ExecutionLimit` without any completed result or partial set.
5. Keep the first refusal and its coordinates in `receiveClaim`.
   Inspect each reached member. Only bodies and detached proofs
   participate in the claim lookup. A proof inside an evaluation
   or a Basis supplies no detached proof. A publication remains
   a body. No automatic verification, signing, execution, recursive
   inspection or admission. At the AT boundary keep carrier checks
   first, including the key and blob checks. Preserve the original
   candidate on a member refusal after carrier success.

## Work and storage

- Bound the true byte extent before copying. Inspect, hash and
  retain the same snapshot, including on subviews, shared storage
  and views with shadowed properties. Preserve ownership of returned
  member bytes and the standalone readers' guarantees on checked
  handles. Validate host inputs including the Work brand. Keep
  meter updates private. No caller property access to obtain counts
  or apply charges. Keep existing call forms and direct imports.
- Keep [2.1](2-1-fractions.md) across domains. One Work allows
  1,048,576 fraction units inclusive, shared across every reduction
  check it pays for, including embedded pairs, earlier refusals,
  two files and repeated deliveries. Charge width(n) × width(d)
  once before the first remainder when d is positive. On a crossing
  leave earlier charges, spend nothing for that pair and stop
  immediately. Summing receipts after decoding cannot enforce this.
  A fresh operation with no supplied meter starts fresh.
- Keep the existing standalone APIs and their own allowance rules.
  In particular [4.5](4-5-invocation-items.md), [4.9](4-9-basis-reader.md)
  and [4.16](4-16-replay-reader.md) still give each direct read
  fresh allowances on a reused diagnostic meter. When invoked
  for a member, bind the fraction check to the intake Work as
  well. An internal path sharing that budget is fine. Other
  per-item limits stay local. No second implementation of a reader,
  global budget, new wire limit or general quota framework.
- Account for all executed framing, copies, hashes, comparisons,
  admission and verification work. Include nested reader work
  on success, refusal and interruption. Make the number of member
  attempts and the cumulative Work charges observable. Keep the
  existing domain counters for their specialized work and document
  what is visible where. Avoid double counting a single pass.
  A second framing pass in an existing reader is real work.
  Document temporary and retained storage including copies outside
  the counters. Bound intake by the envelope plus the sum of the
  individual checks. No scan of earlier members per item. Do not
  retain parser state or an extra copy of the file per member.

## Evidence for merge

Derive the answers, bytes, refusals and costs before witness runs.
Record the derivations in test comments for later transfer
to the independent Rust export.

1. Rebuild [mixed.cbor](../../vectors/alg2/files/mixed.cbor) from
   the two files and five standalone items in files §4.
   Check the bytes, digest, order, lengths and every member digest.
   Compare all twelve outcomes with their independent expectations
   both singly and in the file. Check meaningful fields through
   each handle, including the call's parent versus the supplied
   root. Reassemble the exact file. Repeat for the three simultaneous
   edits, including the old digest. Check files §4's twelve short
   arrays, missing and mistyped bindings, wrong generation plus
   bad framing, both unrecognized domains at generation 3 and
   a deeper fault per new reader from its own vectors. Exercise
   files §3's malformed program at its actual pin through explicit
   parent resolution after inspection.
2. Read every member of filter, read and withdrawal at the
   published file digests. Use public modules alone for the
   withdrawal consumer test. Check the four named items, both
   program pins and all 48 body Refs against their positions
   and original bytes. Follow One's declared import to the
   matching pin. Repeat without the imported program. No store,
   private key, test helper, internal import or fixture-specific decoder
   is needed to open the file. Inspecting the file performs zero
   proof verifications. Do not claim to have verified the Replay.
3. Claim receipt on mixed gives the same answer for A as
   claim.cbor. Check the first refusal on the three edits, also
   after a valid earlier delivery. Receive withdrawal alone for n.
   Require its body and no verified signer. Then remove n and
   request it again. Even though the Basis still carries its
   proof, require null for both `body` and `author` and empty
   `verified`, `signers`, `pending` and `failed`. Check a malformed
   publication payload as an ordinary body. Exercise all twelve
   domains through the existing binary and JSON AT APIs locally.
   Check I and B at the inline and blob boundary, a bad carrier
   before a bad member and exact candidate recovery on member
   refusal. With only the WHERE edit, check the instruction site
   in claim receipt, AT preparation and AT delivery as well as in
   inspection. Update superseded file, AT and runner tests. Keep a
   genuine deferred program form for the runner's late host stop
   with no rows. Check fresh process loads in different orders.
4. Measure attempts and charges on mixed, its edits and an
   envelope failure. Exercise subviews, changed input and returned
   bytes, shared and shadowed views, forged meters, reuse and a
   later local stop after an ordinary refusal. Use these small
   checks for the shared fraction budget.

   - Let x = 2^8184. Form the embedded pair [1,[x,x+1]].
     The two 1,024-octet magnitudes each have a four-octet
     bignum header. The pair takes 2,059 octets and exactly
     the whole allowance. Use the same bignum spelling as 2.1.
   - In mixed members 2, 10 and 11 separately, replace the
     16-octet relation pair in the sole argument by that pair.
     Keep the Basis ordinal. At 8 instead replace the five-octet
     context pair with the record pair for one Number field x
     holding that fraction (2,066 octets). The resulting call,
     Basis, root and evaluation have 2,123, 2,159, 2,143 and
     2,137 octets respectively. Each passes alone. No program
     or context agreement is tested here.
   - Put each in a two-member file after the standalone Number
     1/1 (type 1, payload [1,1], array head 85). Each stops
     with one unit spent. Replacing x+1 by x+2 gives an
     unreduced fraction. It still stops, while alone it gives
     the domain refusal with the whole allowance spent. Repeat
     across files and on separate member calls using one Work.
     Probe entry to the reduction loop in a disposable copy if
     the public counters cannot distinguish a late check which
     throws anyway.
     Check the reverse boundary with the heavy standalone Number
     followed by a one-unit assertion from 2.1. Check a heavy
     result from [result bytes §15](../../vectors/alg2/result-bytes.md#15-the-work-behind-two-digests).
     Include receipt and AT inspection with reused Work. Keep
     controls for the direct readers' own meter reuse.
5. For each single fault run a named test alone green first,
   then red for the intended reason in a disposable copy. Restore
   saved bytes and compare after each. Report approximations,
   earlier stops and survivors.
   - Inspect before the file pin check. Accept a trailing octet
     at a wrong generation. Send an unknown domain to binding.
     Admit a short recognized item on its header alone. Treat
     a call as a root. Use the result reader for support.
   - Resolve imports during inspection. Lose the instruction
     site. Drop a refused member. Stop at the first member
     refusal in inspection. Continue past it in claim receipt.
     Count an embedded signature as pending. Trust a shaped
     signature. Turn a deferred program into invalid-program.
   - Skip member checking after carrier success. Drop a bad
     candidate. Read outside a subview. Keep borrowed bytes
     in a checked handle. Omit nested hash work.
   - Reset fraction work per file, per member, or inside each
     of the invocation, Basis and evaluation readers separately.
     Forgive a charged refusal. Check the remaining allowance
     only after decoding the unreduced fraction. Convert a late
     host stop to a member refusal.

Change only `typescript/src` and `typescript/test`, with one compatibility
exception for the existing private trial under `typescript/trials/pds`.
In its `src/xrpc.ts`, type the successful `Read.kind` as the `kind` of
the successful `DeliveryResult` outcome, imported as a type through
the existing `src/witness.ts` bridge. Leave the bridge unchanged.
This keeps all twelve member kinds. In its `README.md` and the comments
in `src/fixture.ts`, correct the description of B and B-marked. They
remain upload probes only. Keep the trial's code paths, fixture bytes
and historical reports unchanged. Typecheck the trial offline on Node
24.14.0 with its existing locked install, without running a service.
If that install is missing, stop and report. Do not install.

No file resolver, general Replay export, new carrier, trust selection, product code,
publication or network. Run typecheck, the full private suite and
the 101 unchanged claims against the pin on Node 24.0.0 and 24.14.0.
Compare stdout byte for byte. Use NODE_OPTIONS for worker heap limits
and one heavy job at a time. Stop and report any shared contract conflict.
