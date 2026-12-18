# 4.9 · What can a recipient read from a Basis?

**Landed in [PR #348](https://github.com/bombadil-labs/rhizomatic/pull/348) · historical brief** for [Unit 4](../../ALG2.md#unit-4).
One private TypeScript PR by Opus 5.5.

Which of five empty responses with one digest answers the
archive question at n? How can two probes return the same
Answer when only one carries a commitment? Why do "z" and
"aa" sort one way as targets in a key and the other way
as request names?

Implement the standalone check of [14 §§1, 2 and 4](../../spec/alg2/14-basis.md)
and projection to [12 §§1–2](../../spec/alg2/12-result-bytes.md).
Start with the [Basis cases](../../vectors/alg2/basis.md) and
[withdrawal file](../../vectors/alg2/handoff.md#4-what-must-travel).
Use [01 §1](../../spec/alg2/01-values.md),
[02 §§1 and 4](../../spec/alg2/02-assertion-bytes.md),
[04 §2](../../spec/alg2/04-coverage.md),
[05](../../spec/alg2/05-typed-bytes.md),
[06 §§1–2](../../spec/alg2/06-receipts.md) and
[13 §§1, 2 and 4](../../spec/alg2/13-invocations.md).
Read [10 §§1–2](../../spec/alg2/10-observations.md) and
14 §3 for the boundary of this check.

## One claim and two projections

1. Take a byte view, an optional expected SHA-256 and an
   optional work meter. On success give a sealed Basis item
   with its exact bytes, digest, length and every field in
   received order. Expose each argument, key and strict
   response as a checked Value. Distinguish unavailable,
   commitment only and rows. Show the commitment with rows
   too. Keep ordinals and times exact as bigint.
2. Use the [4.5 host rules](4-5-invocation-items.md#what-the-recipient-gets).
   Validate host arguments first, including the meter and
   32-octet digest. Bound the true extent before copying.
   Frame, check, hash and retain one owned snapshot even for
   shared input and overlapping views. Take a separate copy
   of the expected digest. Return independent copies of
   exposed bytes, lists and records. Checked handles may
   be shared. Inspection by position needs no scan of other
   entries, decoding, hashing, lookup or callback. Use
   TypeError for misuse and RangeError for bad positions.
   Keep these guarantees through direct helper imports.
3. In order require one complete restricted array with literal
   domain "rhizomatic.basis" (`invalid-encoding`), integer 2
   and Text "preview.1" (`unsupported`), the exact twelve fields
   and all checks below (`invalid-basis`), then equality with
   the expected digest if supplied (`address-mismatch`).
   Return only failure and reason. No partial data or site.
   A chapter 12 refusal belongs to the result reader. Never
   repair incoming data or leak a nested reader's error.
4. Hash the whole snapshot once after shape succeeds, including
   on mismatch. After digest acceptance derive each strict
   commitment once. Hash the five-item standalone value with
   its full prefix and the unchanged type and payload. Omit
   the embedded pair head. Never hash a probe field as rows.
   Compare two sealed Basis items by length then actual bytes
   through the first difference inclusive. No digest shortcut.
5. On explicit projection give a [4.2 PortableResult](4-2-result-bytes.md)
   at Candidates using the two exact pairs. Use its ordinary
   projection for Answer. The records alone must suffice.
   It is fine to assemble the Candidates bytes and use the
   existing reader with a fresh budget. Charge this work
   separately. The default result reader must accept both
   projections. A refusal or local stop there is a witness
   defect and throws. No reference back to the Basis from a result.
   No unvalidated route to either kind of handle.
6. Read untrusted bytes only. Keep program resolution, binding,
   authorization, execution, Basis production, calculation
   checking, signature and evidence checks, Replay and file
   intake outside this slice. No verified flag, issuer lookup,
   run, local diagnostic or constructor from host records.
   Extracting a member from a fixture is test work only.

## What the bytes can decide

- Require the root pin and all Refs to occupy 32 octets. Read
  publications in strict import path order, the empty path
  first if present. Read at as null or an integer. Arguments
  are sparse [ordinal, pair] entries in strictly increasing
  parameter order. Check the whole pair under chapter 05.
  No standalone range check against a program declaration.
- Apply 13 §4 to retained fields as in [4.5](4-5-invocation-items.md#which-checks-are-local).
  Components here have exactly four fields. Keep every slot
  and its component order. Reject empty slots, duplicate
  names within one slot and unequal projected components for
  one name across slots. Check source, boundary and cutoffs.
  Reject trust, revision and other extra coordinates.
  Keep import paths separate from call paths. Check restrictions
  in strict path then slot order, both retained forms, increasing
  parent positions and distinct explicit names per retained
  list. Defer every other name comparison involving a narrowing.
- Each request is exactly [name, index, key, issuers,
  qualification, response]. Name is Text, including empty
  Text. Preserve U+FEFF and normalization distinctions.
  Check all seven index names and all ten key schemas,
  including all four incoming schemas and the empty record for
  `all`.
  The key must be a canonical typed pair even on a probe.
  Reuse the request schema rules without inventing a revision
  or constructing a request for a store.
- Require strict order by name, index, then complete encoded
  key pair. The first two use Text order. The last compares
  unsigned octets and may cross schemas. A repeated triple
  fails even with different issuer lists or responses.
  Compare adjacent triples as soon as the second key checks.
  Do this before adding that key's nodes to the aggregate.
  A repeated or misordered triple on the crossing key gives
  `invalid-basis`.
  Never use wire order inside a typed Set.
- Require strictly increasing 32-octet issuer keys in unsigned
  byte order and Boolean spoke flags with at least one true.
  Keep every false. Require integer qualification 0, 1 or 2.
  Accept only null, a 32-octet Bstr or a pair with the exact
  Set of key and value records for that index and key type.
  Check typed validity to the last element, even in a proof
  row. Do not interpret Bytes contents. Leave correspondence
  of row keys to requests, Header agreement, demand, binding
  of names, response form required by use and consistency of
  qualifications to later checks. Empty tables are allowed.
- Apply the result reader's record rules to outputs and
  candidates, including disjoint nonempty labels, at least
  one answer field and typed relation fields. Keep an empty
  candidate record distinct from an empty designated relation.

## Work and local stops

Use the [4.5 ceilings](4-5-invocation-items.md#work-and-limits)
for the whole item, publications, arguments and their aggregate
nodes, slots, components, restrictions, path ordinals, retained
entries and cutoffs. In place of selection ordinals allow 64
fields across the two result records. In addition allow 1,024
request entries, 1,024 issuers per entry, 65,536 issuer
appearances in total and 262,144 expanded nodes across request
keys and strict responses together. Use 128 type levels and
65,536 expanded type plus payload nodes per embedded pair,
including each result record separately. These private bounds
are inclusive. Crossing one throws ExecutionLimit with no item.
They do not constrain the wire format.

- Finish framing before generation and profile. Apply shape
  ceilings only after those checks. Visit fields and sequence
  entries in wire order. Check each sequence count against
  remaining allowances before reading or allocating entries.
  The first fault or crossing reached decides. Within each
  pair use the landed reader's order. Finish the pair and
  check its required schema before adding its nodes to an
  aggregate. Stop on the crossing pair before reading another.
- One fresh allowance of 1,048,576 fraction units covers all
  embedded pairs together, including Numbers within Target.
  Keep the existing Number comparison guard. A reused meter
  accumulates work without carrying limits between calls.
- Bound work by bytes, expanded nodes and integer work.
  Use adjacent comparisons, one ordered pass for disjoint
  records and the bounded name checks of 4.5. No all-pairs
  scans, sorting, unbounded content-keyed string indexes or
  repeated copies of the entire input per pair. Bound all
  lengths against remaining bytes before allocation.
- Expose input, copies, framing including rescans, counts of
  sequences and entries, typed and fraction work, name and
  path work, table and issuer comparisons, octets examined,
  whole-item and response hashes and octets, equality work
  and projection work. Preserve work on stops. State what
  each counter charges, including temporary storage and
  inspection costs outside the counts.

## Evidence for merge

Derive expectations before calling the witness. Rebuild each
accepted fixture from inspected fields with a separate encoder
and compare exact bytes. Check both projections and digests.
Keep spec, vectors, dependencies and the 101 claims unchanged.

1. Cover [§§1–5](../../vectors/alg2/basis.md) at the standalone
   boundary. Include the K-only variant, F with the wrong
   attached key, both direct exports, each §4 edit and the
   [462-octet hit](../../vectors/alg2/replay.md#2-one-covered-read).
   For §3 and §5 cases without bytes, test the relevant
   shapes on S. No new program pin is needed. Recover both
   input rows from P. Distinguish S's
   strict miss, T's unavailable probe and V's commitment.
   V and S agree on a response digest. T and V agree at
   Candidates. Show what cannot be decided from these bytes.
2. Extract member 52 from the committed file, verify its pin
   and reproduce all [§6](../../vectors/alg2/basis.md#6-which-empty-answer-would-be-missing)
   counts and concatenations. Inspect each indexed proof
   against its fixture. Read all three changes with their
   own and the original digest. Entries 0 and 1 also share
   the digest V carries. As a separate test, replace the
   proof contents at entry 20 of the original with the single
   octet ff. This still decodes in 7,313 octets with digest
   `4f67efee0144b812ac00553df2a8e76b0fe1af30dad053e9143fc60de88c5170`.
   Compare claims, including equal copies, length differences
   and a last-octet difference. Use the received Candidates
   with the committed Start result to verify the loss report
   through 4.4. Omit Start and require `unverified` for the
   original and the three §6 edits. Explain
   why that check cannot detect any of the three edits.
3. Reproduce Mixed, Wide, every §7 change and each §8 case.
   Derive individual outcomes, orders, strict commitments
   and concatenations. Vary one required field at a time in
   every key and response schema. Include omitted versus None,
   a scalar in place of Target, a duplicate Set row, a nested
   Set whose typed order reverses byte order, bad labels in
   both records, a designated empty relation and a label
   shared between records.
4. Exercise prefixes, reversals, duplicate and sparse ordinals
   around 2⁵³ and 2⁶⁴, both signs of time, cutoffs in a
   narrowing, conflicting root names, repeated names across
   retained lists, a higher slot on a shorter prefix path,
   long shared prefixes and a split within UTF-8. Name two
   entries U+E000 then U+10000. Accept that order and refuse
   the reverse. Use two copies of S's entry, changing only
   their names. The two items occupy 610 octets each. Their
   SHA-256 digests in accepted then refused order are
   `c3f2291b319ee600155378fe04f27255abd5c707cf7bcd95e1c329dbdd16e4f9`
   and `66897e1ff9304f64eadeb7eed3650b876f6dfd2cb858f32995b235c6bc310f95`.
   Try both shorter-prefix cases from 4.6. Check malformed
   arities and fields, an empty input with its own
   digest, another domain, huge counts on short input, all
   truncations of S, wrong last digest octet and adjacent
   phases in conflict. Pin zero hash work before shape passes
   and only the outer hash on a mismatch.
5. Check offset, shadowed, overlapping, shared and detached
   views, forged and proxied handles and meters, bad positions,
   independent copies and repeated use. Fit every ceiling and
   cross by one, lowering limits for expensive or unreachable
   cases. Cross shared totals in later lists. Put a bad key
   before an oversized issuer list and a bad first issuer in
   an oversized list. Repeat under another profile and with
   truncation. Cross aggregate nodes with a mistyped response
   and with a valid one. Cross it on a key that repeats the
   previous triple. As a control, use a strictly increasing
   triple at the same limit and require ExecutionLimit.
   Divide one fraction budget between
   arguments, keys, strict responses and both result records.
   Fit exactly then exceed by a unit. Show linear counts with
   repeated long names, keys and identical empty commitments.
6. Run each following fault separately on a disposable copy.
   Require its named test green alone first and red on the
   fault for the intended reason. Restore saved bytes and
   compare after each probe. Follow the branch machine rules.

   - Hash before shape. Accept trust in a component. Ignore
     repeated root names. Round an argument ordinal. Permit
     duplicate argument positions. Sort restrictions by slot
     first. Share narrowing names between lists.
   - Sort names by encoded length. Compare names by UTF-16
     code units. Compare keys by typed value. Compare only
     key schemas. Ignore the index in
     table order. Let different issuers excuse a repeated
     triple. Drop silent issuers. Accept all silent. Treat a
     Boolean as a qualification. Accept an unordered issuer list.
   - Accept an unknown index on a probe. Treat absent context
     as None. Check only the value half of the response schema.
     Accept a digest of 31 octets. Replace null with a miss.
     Hash the embedded pair. Discard the second equal commitment.
     Demand a matching attached key. Resolve request names
     against slots. Require CBOR framing inside a proof row.
   - Allow a shared result label. Drop a designated empty field.
     Compare only digests. Retain caller bytes. Reset the issuer
     allowance per list. Omit response nodes from the aggregate.
     Reset fractions at outputs. Reuse a previous item's budget.
