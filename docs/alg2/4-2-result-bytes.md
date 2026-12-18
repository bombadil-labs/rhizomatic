# 4.2 · What did the recipient actually receive?

**Landed in [PR #341](https://github.com/bombadil-labs/rhizomatic/pull/341) · historical brief** for [Unit 4](../../ALG2.md#unit-4).
One private TypeScript PR by Opus 5.5. A colleague has two
131-octet answers. Can the colleague tell whether b contributed?
What additional disclosure settles that? Why can two readers
agree on the surviving mappings at Start and Restore yet send
different results? Can the recipient distinguish two failures
inside identical calls without either program?

Use [result cases §§1–8](../../vectors/alg2/result-bytes.md)
and [the handoff §3](../../vectors/alg2/handoff.md#3-what-changed).
Implement the result parts of [12 §§1, 2 and 4](../../spec/alg2/12-result-bytes.md).
Use [01 §1](../../spec/alg2/01-values.md),
[02 §§1 and 4](../../spec/alg2/02-assertion-bytes.md),
[05 §§1, 2 and 4](../../spec/alg2/05-typed-bytes.md),
[09 §4](../../spec/alg2/09-programs.md) and
[10 §1](../../spec/alg2/10-observations.md).
Keep [4.1](4-1-observed-outputs.md) intact.

## Send and receive one result

1. Encode a sealed 4.1 observation at its own level. Decode
   one supplied item with an optional expected SHA-256. Both
   paths give a checked portable result with its exact form,
   canonical bytes and 32 digest octets. Provide fresh bytes
   on request. Use exactly the three result forms of 12 §1.
   A refusal travels unchanged at either level. A missing
   observation, interruption or withholding has no encoding.
2. Keep the portable result distinct from the local observation.
   A recipient can inspect the complete reason and site or the
   labels, types and checked Values by record and position.
   No program, pin, selection, store, receipt or execution
   claim is needed or implied. Provide no path from supplied
   bytes to a local run or to a 4.1 observation. Keep sealing
   and all unchecked state private, including across internal
   imports. No new constructor from arbitrary host records.
3. Order each record independently by unsigned UTF-8 of its
   labels. Move the payload with its label. Preserve local
   presentation order. Use [3.2](3-2-typed-bytes.md) embedded
   pairs, including every row type and every nested element.
   Allow both forms of record row, including the empty named
   record. Check the relation type even with no rows. Never
   sort or coalesce received fields or elements. Never sort
   rows by encoded bytes. Labels must be nonempty and unique
   across both records. Only candidates may have zero fields.
4. Project a portable Candidates success to a portable Answer.
   Keep the exact outputs pair, change the outer form and
   compute the new digest. Do not retain access to candidates
   through the projection, including through a backing buffer.
   Answer and refusal project to themselves. Never upgrade an
   Answer. Encoding a local projection must give the same bytes.
5. At a common available level compare actual bytes in the tests,
   projecting first as necessary. Check agreement with 4.1
   equality on runs. Use the digest only as a commitment. Never
   choose a result by digest alone in place of checking content.
   This slice needs no new comparison API or digest index.

## Accept exactly the wire representation

1. Check the host arguments first. Use the true extent of each
   Uint8Array or Buffer. An expected digest, if supplied, must
   have exactly 32 octets. Any other length throws TypeError.
   Check the input extent before copying.
   Own the result independently of both views, even with shared
   storage. Frame, decode, hash and retain the same snapshot.
   Reject forged or proxied handles, invalid meters, detached
   buffers and other API misuse with TypeError. Use RangeError
   for a bad field position. Let unexpected host errors escape.
2. Require one full restricted item and the result domain.
   Failure gives `invalid-encoding`. Only then check generation
   and profile (`unsupported`), then exact shape and contents
   (`invalid-result`), finally any supplied digest
   (`address-mismatch`). Hash the whole item once on a valid
   representation, including a mismatch. No hashing before
   the form and both records or the refusal have passed.
   A decoding error returns only the error, never a result,
   digest or local semantic refusal. A pair fault after framing
   gives `invalid-result`. Keep the four decoder errors above.
3. Implement the entire reason and path table of 12 §1, including
   reasons outside the current runner. Check every prefix step
   and the final section, root eligibility, exact step arity and
   nonnegative integer ordinals. Keep arbitrary ordinals exact,
   including bignums. Do no declaration lookup. An unknown
   profile on the envelope and an encoded `unsupported` refusal
   are different outcomes. Check the same site table when
   encoding a local refusal. A violation there is a witness
   defect. Throw and emit no bytes.

## Bound work before materializing the output

- Private ceilings, inclusive, for either direction. Use
  16,777,216 octets for the **whole** result, 64 fields across
  both records together, 1,024 steps per site. Apply 128 type
  levels and 65,536 expanded type plus payload nodes **per
  embedded pair**, counting the outer named record once in each
  of type and payload. Count shared subtrees per appearance.
  Reuse the existing numeric guards and one fraction budget
  across both records on decode. Preserve the landed behavior
  of a reused Work. Other allowances start fresh per operation.
- Excess throws ExecutionLimit with no partial result. The
  envelope can exceed a limit even when every field fits.
  A local observation remains usable if its encoding stops.
  Finish framing before applying structural limits. Apply the
  field, step, level and node ceilings only inside the shape
  check, after generation and profile. A well-framed result
  with another generation or profile gives `unsupported` at any
  size within the octet ceiling. Bound lengths and counts
  before allocation or descent. On encode size the expanded
  result before allocating its output.
  Stop on a crossing prefix. Avoid expanding a shared type
  or copying repeated payloads just to measure them. Reuse
  checked fields without exposing the internal constructor.
- Keep work linear in the supplied and expanded representation
  plus label sorting on encode and the actual typed checks.
  Bound sorting to O(f log(f+1)) comparisons for f labels.
  Check adjacent wire order once per neighboring pair. No
  searches through unrelated data, per-field rescans of the
  whole item, repeated encoding of growing prefixes or global
  caches. No host routes, permission checks or execution.
- Show input and output lengths, bytes framed, hashed and
  copied, fields, site steps and ordering work. Use existing
  Work and ValueWork for the work they cover, including typed
  decoding and comparison. State any extra passes, temporary
  storage and work outside the counters. Inspection returns
  independent copies or sealed values.

## Evidence for merge

Derive the expected items before running the witness. Compare
bytes, lengths and raw digests. Re-encode the checked contents
independently in tests so retaining an input cannot hide a
misread field. Use signed evidence for runs that read stores.
Arm all routes and decisions to throw after the runs.

1. Run the result cases of §§1–5. Include P, Q and their parents,
   the nested Inspect refusal, both observations with witnesses,
   the common projection and the zero-witness item. Decode
   every supplied result with and without its digest. Reject a
   support report in the result reader. Cover every §5 result
   mutation and combine faults across each adjacent pair of
   validation phases. Check every truncation of a small item.
2. Run §6 in both tool orders. Check the exact contributor
   rows after receipt, including the two sources for ship
   in Loose. Withhold each I(b) separately. Check One and Two
   at all three snapshots, including projection, and withhold
   17 at Withdraw. Compare the exact
   [Start](../../vectors/alg2/handoff/start.cbor) and
   [Two at Withdraw](../../vectors/alg2/handoff/two-withdraw.cbor)
   files. Run Trace and check its projection at all three
   snapshots. Inspect the two decisions at Restore and check
   all three candidate labels
   in declaration order locally and in Text order on receipt.
3. Run §7, plus permutations of declarations and selections.
   Include U+FEFF, prefix names, canonically equivalent but
   distinct Unicode spellings and `__proto__`. Test a tuple
   row, an empty record row, zero rows, a changed empty schema,
   Target versus its scalar, nested sets whose typed order differs
   from byte order, a list with repeats and an unreduced Number.
   Check both records for malformed types and payloads, empty,
   repeated, overlapping and descending names, missing fields,
   wrong arity and wrong containers.
4. Run §8. Check both pairs of local refusals with
   `compareObservations` at both levels and after encoding.
   Exercise each reason with legal and illegal paths, including
   an import chain, a call chain, a wrong middle step, root,
   a negative ordinal and adjacent integers at 2⁵³, at
   2⁶⁴ − 1 and 2⁶⁴, and beyond 2⁶⁴.
   Correct the old test comment about which refusals walk
   the answer dependencies if touching that test.
5. Check ownership before and after projection, including
   altered views, offset, shared, shadowed and detached inputs,
   forged handles, bad positions and meter reuse. Fit and cross
   each ceiling. Lower the octet limit privately for the tests.
   Cross the step ceiling under a wrong generation and require
   `unsupported`. Include a late framing fault under a wrong
   profile, a huge declared length on a short input and a
   shared value repeated across labels.
   With two fields each holding one tuple row
   with one List(Bool) of length 32,760, the pair costs 65,536
   nodes. Add one element in one list to cross it. Also split
   those fields across records and show each gets its own node
   allowance. Split a fraction allowance across the same two
   records using Number fields instead. A single large checked
   field repeated under many labels must stop without first
   copying all appearances.
6. Run a named test alone on clean code and then on each
   disposable fault. Restore from a saved copy and compare bytes.
   Require a failure for the intended reason.
   - Use declaration order, UTF-16 order or encoded Text order.
     Move names without payloads. Wrap a standalone value inside
     the result. Accept a scalar Set as a relation. Ignore a
     repeated label across records. Repair a descending input.
   - Drop a designated empty field. Omit the empty candidate
     record. Expose candidates through projection. Hash only
     the outputs pair. Keep the stronger digest on projection.
   - Compare local refusal paths by length and last step alone.
     Ignore the section. Accept a wrong intermediate section.
     Round an ordinary unsigned ordinal above 2⁵³. Confuse an
     unsupported program with an unsupported envelope.
   - Check the profile before framing. Apply the step limit
     before checking the generation. Return the pair reader’s
     own error. Check a digest before the payload. Accept a
     corrupted expected digest. Retain a caller view. Reset
     fractions between pairs. Reset the field limit per record.
     Count a shared field's nodes once.
     Omit the wrapper from the octet limit.

Change only private TypeScript source and tests. Keep the
101 claims unchanged. Run typecheck, full suite and claims on
Node 24.0.0 and 24.14.0. No support calculation or report,
invocation, Basis, Replay, file or AT intake, authority change,
new language feature, package or public API in this slice.
