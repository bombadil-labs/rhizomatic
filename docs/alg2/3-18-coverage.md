# 3.18 · Who agreed that the archive answered?

**Landed in [PR #310](https://github.com/bombadil-labs/rhizomatic/pull/310) · historical brief** for [Unit 3](../../ALG2.md#unit-3).
One private TypeScript PR. Decide coverage for one already
authorized question from independently pinned evidence. Can
a second reader distinguish a retry, a second authentication,
a silent issuer and a second issuer who agrees? Can losing
one proof prevent a decision even when a receipt still
verifies?

Use [06 §§2–4](../../spec/alg2/06-receipts.md),
[04 §§3–5](../../spec/alg2/04-coverage.md),
[01 §4](../../spec/alg2/01-values.md#4-body-identity-and-evidence),
[02 §4](../../spec/alg2/02-assertion-bytes.md#4-acceptance-and-cost),
[03 §§3–5](../../spec/alg2/03-proofs.md) and
[05 §3](../../spec/alg2/05-typed-bytes.md).
Keep the evidence required later by
[10](../../spec/alg2/10-observations.md),
[14 §2](../../spec/alg2/14-basis.md#2-the-request-table) and
[15 §2](../../spec/alg2/15-replay.md#2-the-evidence-used).
Work from [receipts §§1–6](../../vectors/alg2/receipts.md),
[coverage §1](../../vectors/alg2/coverage.md#1-one-request)
and [handoff §4](../../vectors/alg2/handoff.md#4-what-must-travel).

## One decision inside a probe

1. Take an expected checked [request](3-16-requests.md),
   the caller's finite roster and a synchronous lookup by
   Ref over a fixed authorized snapshot. Program and source
   binding checks are premises here. The roster names each
   accepted issuer once with either a pin (trusted observer
   Key and observation Ref) or an explicit missing pin.
   Never take a pin or an issuer from the delivery.
   Accept either roster order. Snapshot the entire roster
   before lookup. Reject duplicate issuers, malformed host
   inputs and forged handles with TypeError. A missing pin
   is an evidence failure. Keep checking the other pins.
2. Ask only for the exact pinned Refs and the members
   reached below. Give the lookup an independent copy of
   the Ref. It returns candidate body and proof byte arrays
   for that address, or a missing result. Empty arrays are
   allowed. A malformed reply throws TypeError. A missing
   result establishes nothing. Provider
   exceptions and unsupported routes propagate as host
   failures. Never enumerate the holdings, fetch result
   rows or ask for coverage of a proof. Resolve each
   distinct reached address at most once per call, misses
   included. Cache evidence by address, never a conclusion
   that an address fits every use. No reuse between calls.
3. Recompute addresses. Only accepted chapter 02 bodies
   at the demanded Ref enter that bucket. Ignore refused
   candidates and wrong addresses. Compare whole bytes.
   Exact repeats agree. Unequal accepted bytes at that
   Ref conflict, even if one body lacks the evidence form.
   Keep the conflict and follow no list from that bucket.
   Use [3.17](3-17-evidence.md) for recognition and chapter
   03 for authentication. Require the expected claimed
   author and at least one verified author proof. Check
   every distinct candidate proof for a unique required
   body. A refused proof adds nothing. A co-signature
   never substitutes for an author proof. Keep **all**
   distinct valid author proofs by full bytes.
4. Follow a list only from a unique authenticated
   observation matching the pinned observer, issuer and
   entire q. Follow **every** listed Ref, even after a
   missing pin, failed member or disagreement elsewhere.
   Require a unique authenticated receipt from that issuer
   for the entire q at each. Establish silence only from
   an eligible empty observation. Check every pin. One
   visit per address must still check each issuer's use.
5. At the end return only `identity-conflict` for a
   reached conflict, else only `incomplete` for any
   unestablished set, no receipts or disagreement on
   disposition, qualification or digest. Return no partial
   evidence on refusal. Otherwise report complete with
   the agreed digest or unavailable with null, and the
   common qualification. Keep the exact q. A probe needs
   no rows, even to report complete.

On success let a reader inspect each issuer in unsigned
Key order with its pin, observation, and receipt or silence.
Expose the exact accepted bytes, Refs and author proofs
for each body, with proofs in increasing whole-byte order.
Repetition and delivery order cannot change this evidence.
Keep the checked request and evidence private. Read each
caller field or entry once, take independent copies as read
using actual view extents, and expose fresh copies. Caller
code, input changes and later runs cannot change the result.

## Bounded work

- Visit issuers in Key order, each observation then its
  members in Ref order. Use keyed access for addresses.
  Compare a repeated body to one representative. Never
  scan all earlier deliveries for each repeat. Require
  linear work in supplied octets plus keyed access,
  ordering of fixed-width keys and proofs, cryptography
  and existing integer costs. Avoid repeated long q
  comparisons on reuse of one address. Check each distinct
  relevant proof once without decoding or hashing the body
  per proof. A length other than 167 cannot authenticate.
- Share the evidence meter and [fraction budget](2-1-fractions.md)
  across reached bodies and keys. A fresh call gets fresh
  limits below even with a shared meter. Existing shared
  fraction accounting still accumulates. Bound before
  copying, allocating by counts or reading entries. Stop
  with ExecutionLimit and no result on local excess. These
  inclusive ceilings concern this private call only.

| Count | Limit | Charge before |
|---|---:|---|
| Roster entries | 1,024 | Reading roster entries |
| Member references across eligible lists, repeats included | 65,536 | Following each list, using its length |
| Body and proof candidates together across lookups | 4,096 | Reading entries of each returned pair of arrays |
| Sum of candidate octets, including repeats and refused inputs | 16,777,216 | Copying each candidate |

Count every supplied candidate in reached buckets, including
proofs with no usable body. Such proofs need no cryptographic
check. Keep 3.17's per-body limits. Report issuer visits,
lookups, members, deliveries, octets, body hashes, signature
checks and retained evidence with counters or probes. Include
costs of refusals, deduplication, temporary storage and any
work outside counters. Say how co-signatures are checked
and counted. Do not let a callback mutate private
state through a meter or share a cache with a nested call.

## Evidence for merge

1. Derive [§6](../../vectors/alg2/receipts.md#6-who-agreed-that-the-archive-answered)
   independently. Check every new length and Ref and the
   extra proof. Test every decision and reached set there,
   the probe column of §3 and the one-question distinctions
   in coverage §1. Use real author proofs and co-signatures.
   With P and SJ, J is silent and K speaks. With S2 and
   PJ they reverse. Check the retained
   proof bytes and identities, even when both accepted
   proofs name K and Z. Verify every agreed qualification
   and accept a sole complete all-zero digest as a claim.
2. Check wrong observer, issuer, claimed author, q on
   either body, stale revision, history versus Time(0),
   wrong boundary, malformed inner form, missing pin,
   absent or wrong body at a pin and refused extra proofs.
   Try two issuer entries sharing one observation Ref
   and two valid observations for different issuers
   listing the same receipt. Require one lookup per Ref
   and incomplete in each case.
   Make the issuer and claimed-author checks decisive.
   With K pinned to (J, P), pin J to (J, S2). S2 reports
   K's silence and cannot establish J's. Pin K to (J, Self)
   and add J's valid co-signature on Self. In the
   shared-receipt case, where J's observation lists Z,
   add J's valid co-signature on Z. Each remains incomplete.
   A signature by the expected key never replaces the
   body's claimed author.
   Reverse inputs, repeat
   deliveries, mutate earlier fields during later lookups,
   change returned copies, try shared and offset views,
   reuse a meter and reenter from a lookup.
3. For symbolic collisions exercise the actual resolution
   and traversal logic with a private test seam like the
   [file index](1b-3-files.md). Do not weaken the public
   address check or substitute a second digest algorithm.
   Test both arrival orders. A falsely labeled candidate
   alone cannot conflict. Show the exact reached addresses
   with a bad first pin, a missing first member, and an
   unauthenticated observation whose unreachable member
   would conflict. A lookup of an unrelated Ref must fail
   the test. A provider exception must escape unchanged.
4. P and Z alone require two lookups, two body hashes,
   two verifications and 899 candidate octets. P with SJ
   requires three lookups and 1,334 octets. P with PJ
   requires four and 1,798. Repeat proof deliveries and
   require unchanged verification counts. Run each of the
   21 Withdraw questions separately from the supplied
   bodies and author proofs with the stipulated pins
   fixed before delivery. Use §6’s transcription check.
   Expect 42 lookups, 42 author verifications, 18,339
   candidate octets and eight commitments to the typed
   empty set. No response or proof-index lookup. Test
   setup may transcribe the pins and proofs. No evaluation
   decoder is required.
5. Test each local ceiling exactly and one over. Use
   missing pins, missing members and empty proof candidates
   to avoid bulk signing. Use two eligible lists of 1 and
   65,535 or 65,536 absent Refs. Above the limit stop
   before following the second list. At P and Z add 4,092
   empty proof candidates at Z for the exact candidate
   limit. One more stops before reading Z's entries. For the octet
   limit add one malformed proof of 16,777,216 − 899
   octets last. For the fraction budget use the 3.17
   large Number q in a signed observation and its receipt.
   Checking q inside the first spends 1,048,576 units.
   Checking it inside the second stops. No partial answer.
6. Show named failures for treating a missing pin as
   silence, following an unauthenticated observation,
   accepting an observation about another issuer,
   accepting an expected signer in place of the claimed author,
   accepting another question's receipt, counting a
   co-signature as authorship, keeping only one valid
   author proof, ignoring a digest or qualification
   disagreement separately, stopping before a later
   conflict and verifying every duplicate proof.
   For each mutant pass one small named test alone first,
   run only that test in a disposable copy, restore from
   a saved copy and compare. No large cases on mutants.
   Bound time and heap, disable core dumps and use at most
   four workers. Follow branch npm safeguards. Run the
   private check and unchanged 101 claims on Node 24.0.0
   and 24.14.0.

Only typescript/src and typescript/test change. No new
dependencies or services. Leave probe relation assembly,
strict reads, authorization, comparisons across questions,
program execution, file intake changes, Basis and Replay
for later. No other witness or archive work.
