# 4.18 · Did the recipient authorize the same question?

**Landed in [PR #357](https://github.com/bombadil-labs/rhizomatic/pull/357) · historical brief** for [Unit 4](../../ALG2.md#unit-4).
One private TypeScript PR by Opus 5.5.

Which revision does C inherit when Filter stays idle?
How can all three recorded questions be recovered exactly
even though Relay never asks one? Which two octets distinguish
the archive’s question at n from the mapper’s?

Start [15 §4](../../spec/alg2/15-replay.md#4-what-a-recipient-checks).
Identify the prior report, compare the premises and bind
the question independently. Reconstruct the complete q of
each recorded entry for inspection. Stop before deciding
the issuer sets and pins, proving coverage or executing.
A match leaves the prior claim unverified.

Read [Replay §§1–13](../../vectors/alg2/replay.md),
[invocations §§4, 6–10 and 12–15](../../vectors/alg2/invocations.md),
[handoff §§1 and 4–5](../../vectors/alg2/handoff.md),
[receipts §1](../../vectors/alg2/receipts.md),
[13 §§1–2 and 4](../../spec/alg2/13-invocations.md),
[06 §§1 and 3](../../spec/alg2/06-receipts.md),
[04 §§1–2](../../spec/alg2/04-coverage.md),
[05 §§1–2](../../spec/alg2/05-typed-bytes.md),
[09 §§3–6](../../spec/alg2/09-programs.md),
[10 §§1–3](../../spec/alg2/10-observations.md),
[11 §§5–6](../../spec/alg2/11-program-bytes.md)
and [14 §§1–3](../../spec/alg2/14-basis.md).

## Two independent inputs

1. The caller identifies the prior report by an independently
   supplied expected Replay digest. Require it even for a
   single candidate. Take four already decoded items, the
   [4.16](4-16-replay-reader.md) Replay and evaluation, the
   [4.9](4-9-basis-reader.md) Basis and the [4.5](4-5-invocation-items.md)
   root invocation. Their own readers handle decoding and
   optional address checks. An unavailable item prevents
   this check. No search or substitute.
2. Take the recipient’s inputs to [4.7](4-7-root.md) in
   full plus one checked named record of independently
   accepted context. Require a genuine [4.6](4-6-publications.md)
   selection even for direct supply. It fixes the resolved
   closure and every publication choice, including unused
   paths. Keep the earlier program scope. Use the recipient’s
   own arguments, answer and candidate labels, original
   requested level, batch permission, clock, column metadata,
   assignments, restrictions and decision function. Keep
   all four levels under 15 §3. Do not promote one to Replay.
3. The trusted caller must first establish the meaning
   and acceptability of the exact premises and coordinates.
   If unable to do so it cannot assert this match. Supply the
   empty record only for direct choices with no further
   premises. A caller may accept an independently established
   record of prior choices. Copying claims from the package
   does not establish authority. Require fresh permission
   for this recipient. No previous binding, producer record,
   earlier grant or calculation stands in for either input.
   Never derive the recipient’s choices from received items.

## One local check, in this order

This order is private TypeScript policy. In particular a
context mismatch stops before the binding callbacks.

1. Check the meter and private limits, the expected digest,
   the four handles in the order above and the context handle
   and named record constructor. Host misuse throws TypeError,
   including a call identity or wrong domain. Follow 4.16
   for the 32-octet Uint8Array’s true extent and snapshot.
   Check the remaining 4.7 inputs only when reaching binding.
2. Compare expected digest with Replay’s digest. Then check
   Replay’s evaluation address, Replay’s Basis address and
   the evaluation’s invocation address, each against the
   respective supplied item’s digest. Compare exact octets.
   Use sealed digests. No new hash here. No Basis inspection
   beyond its identity. Stop on the first mismatch.
3. Compare the context exactly by full type and canonical
   payload. Include every declaration, Bytes media type
   and contents. No document decoding, defaults, normalization,
   Number cross products or approximate equality. A comparison
   with the already bounded received tree suffices. Never
   expand an arbitrary shared caller Value into bytes first.
4. Bind once using the existing 4.7 path. Preserve its preflight,
   owned snapshot, execution decision, every other decision
   including idle flows and restrictions, denial and first
   failure. No recordCalls or new fields on decisions. No
   route getter, issuer lookup, answer, proof check, operation
   or call entry. On binding success emit the genuine root
   once and compare with the received invocation by length
   and octets through the first difference as in 4.7.
   Compare even if the digests agree.
5. From that same snapshot collect exactly the distinct
   bound names as in [4.17](4-17-retain-replay.md). Use
   flattened root slots and narrowings from every changed
   list, even at idle sites. Keep distinct names at equal
   coordinates. Exclude unused table columns. Reuse the
   ordering and collection code where practical. Compare
   the revision count, then each Text name and complete
   revision in order. Match each position to its original
   recipient table column. Never infer inheritance from
   equality of the resulting scopes. The binding walk
   must already have checked each immediate parent.
6. Walk the evaluation requests in wire order. Follow
   each 4.16 revision position directly to the matched
   column. Use its checked prefix including the clock,
   the entry’s index and its whole typed key to make
   the [3.16](3-16-requests.md) Request. Keep one
   position per entry even for identical q. All ten key
   schemas apply here, including indexes the current
   program subset cannot ask. Strict true and false
   both have q. Do not consult the Basis table, infer
   strictness, test pins, open proofs, predict which
   entries the program will reach or reject extras here.
   The 4.16 reader already checked the index and key
   against the same schemas as 3.16. A schema failure here
   is a witness defect. Throw an internal Error with no
   result. No caller-supplied prefix, pair bytes or q.

On a mismatch or a binding refusal return only a negative
answer. No reason, site, partial links, refusal observation
or fresh outcome. Propagate local stops and host exceptions
unchanged with no result. Earlier entries keep their own
outcomes. On success return a sealed local description.
From it reach the four supplied items and the reconstructed
root binding. From a revision reach its column position.
From a request reach its revision and column positions and
complete sealed q. The received evaluation already gives
the strict flag and authority triples. These are still
claims. No verified flag, reusable grant or authority to
disclose. No new wire form.

Inspection by position takes constant work, with fresh
copies for mutable results and shared sealed handles.
No scan, decoding, hashing, binding or callback. Reject
forged, proxied and wrong-kind handles and meters with
TypeError, bad positions with RangeError. Protect the
emitter, borrowed state and constructors even on direct
imports. No public hook into binding and no caller hook
that can capture a private key.

## Work and limits

- Keep all earlier limits. Use one fresh aggregate allowance
  of 16,777,216 octets inclusive across all reconstructed
  questions. Charge each entry’s q once in full, repeats
  included. This is private policy. The evaluation already
  bounds entries to 1,024. Fit each whole q against the
  remainder before allocating it or copying its prefix.
  Stop at the first crossing with ExecutionLimit.
  Permit private lowerings only. A crossing leaves earlier
  work counted and returns nothing.
- Share the checked column prefixes and request writer.
  An encoded key pair can be temporary. Never build an
  unchecked Request through a new helper. Avoid copying a
  large revision per request apart from writing q itself.
  No pass over all columns per request or inherited lists
  per path. Beyond binding and the landed typed checks,
  require at most O((N+B) log(N+1)) for ordering N bound
  names of B UTF-8 octets and linear work in the items,
  table, emitted questions and links. Keep storage linear.
- Count checks, matches, negatives, digest comparisons and
  octets examined, context work, the 4.7 work including
  byte comparison, bound appearances, distinct names,
  ordering work, revision comparisons and octets examined,
  questions sized, built and their octets, links and
  positions inspected. State charging points and storage
  outside the counters. Reused meters accumulate through
  stops. Allowances are per check, even on reentry.

## Evidence

Derive expectations from the contracts and fixtures before
calling the witness. Keep the tests independent of callback
logs and producer output as sources of expected values.

1. Reproduce [§12](../../vectors/alg2/replay.md#12-which-parent-did-the-recipient-authorize)
   including both parent rows, the 96 claims, all 2,304
   decisions, each discrepancy count and every concatenation.
   Check the address swaps and denials. Include D as a real
   but unbound table column. Reverse the table with positions
   adjusted. Test the same case with only C’s revision
   changed on each side separately.
2. Reproduce both §13 tables, every q and both concatenations.
   For the first case allow 271 and then 270 octets.
   Also test 178 and 177, counting the questions built
   before the stop. Compare the two equal q of §9 under
   both slot orders. Fit both together and cross by one.
   At Withdraw match the file’s four items under the
   stipulated choices, the 21 q of §11,
   both questions at n and every §5 edit with original and
   new expected digests. Build the recipient’s context
   from the files in handoff §1 and the terms line in §4,
   independently of member 51. Use Two’s own selections and
   premises and cross with One’s. Verify each link by
   position. Keep all routes closed throughout.
3. Use §§1–3 and 8. Change each address separately, then
   one context field’s name, type, declaration, media or
   last octet. Exercise empty collections of different types,
   unequal Number denominators, an opaque ff document and
   distinct valid receipt proofs. A changed proof set with
   fresh addresses preserves this question. Exercise all ten
   key schemas, an empty response, both strict flags, no
   requests, a proper prefix, empty Text, U+FEFF, UTF-8
   against UTF-16 and canonically equivalent spellings.
4. Vary level, batch, clock, trust, unused arguments,
   publication paths, candidate designation and slot order.
   Exercise Window’s two derivations of D, the idle variant
   and the impossible grandchild position, two paths to one
   program and a repeated component across slots. Compare
   decision sequences and root work with 4.7. Test armed
   route getters, changes to supplied views during decisions,
   host exceptions, reentry, forged handles, copies, direct
   imports and each changed module loaded first.
5. Cross an address or context mismatch with a throwing
   argument getter, a denial with a root crossing, an
   invocation or revision mismatch with zero question room.
   Check the first stop by counters. Fit and cross the new
   allowance in a later entry. Test growth with long common
   prefixes and repeated revisions. Use small lowerings and
   calculate large expansions on paper.
6. Probe each fault alone in a disposable copy. Run its
   named test green alone then red alone for the intended
   reason. Restore saved bytes and compare. Report repairs,
   equivalent faults and survivors.

   - Ignore the expected digest. Skip each of the three
     internal address links separately. Bind before context.
     Compare context by payload alone. Ignore a declaration.
     Parse a Bytes document. Compare only Number numerators.
   - Skip a denied idle flow. Substitute the claimed parent.
     Promote the requested level. Drop an unused publication.
     Compare just program pins. Read a route getter. Reread
     metadata after a decision. Bind twice.
   - Drop an idle derived name. Include an unbound column.
     Merge names at equal coordinates. Order names by UTF-16.
     Check revision count alone. Ignore the last revision.
     Return a sorted position as the original column.
   - Drop a false strict entry. Collapse equal q. Use the
     parent’s boundary. Append the parent’s cutoffs. Use
     history at time zero. Use the first revision throughout.
     Charge a shared prefix once. Write a crossing q.
     Accept a forged description.

Run typecheck, the full suite at four workers and all 101
claims on Node 24.0.0 and 24.14.0. Compare claim stdout
byte for byte with the pin. Follow the branch’s install,
machine and probe rules. Only typescript/src and
typescript/test may change. Keep spec, vectors, dependencies,
claim runner and earlier behavior fixed.
