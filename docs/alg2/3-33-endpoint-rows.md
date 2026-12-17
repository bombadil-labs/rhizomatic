# 3.33 · Which rows gave the rule its inputs?

**Landed in [PR #325](https://github.com/bombadil-labs/rhizomatic/pull/325) · historical brief** for [Unit 3](../../ALG2.md#unit-3).
One private TypeScript PR. Can a reader distinguish losing
a copy from losing a proof or a signer, trace an absent
header to every completed miss and tell which evidence
still matters behind a skipped test?

Connect [strict reads](3-23-strict.md) to [judgment on
supplied pairs](3-32-endpoints.md). Read [08 §§3–5](../../spec/alg2/08-discovery.md#4-one-decision-per-pair),
[03 §§1 and 4](../../spec/alg2/03-proofs.md),
[04 §§1–4](../../spec/alg2/04-coverage.md),
[01 §1](../../spec/alg2/01-values.md),
[05 §§1–3](../../spec/alg2/05-typed-bytes.md),
[10 §2](../../spec/alg2/10-observations.md#requests-and-evidence),
[11 §4](../../spec/alg2/11-program-bytes.md#4-correction-rules)
and [14 §2](../../spec/alg2/14-basis.md#2-the-request-table).
Use [discovery §§4, 8, 14 and 15](../../vectors/alg2/discovery.md#15-which-proofs-support-one-signer),
[coverage §§6, 8, 10 and 12](../../vectors/alg2/coverage.md#two-signatures-by-one-key)
and the [proofs](../../vectors/alg2/proofs.md).

## From an existing read to fields

1. Prepare one genuine StrictRead at a time. Accept only
   body for H or proof for P. Keep that exact read and
   one checked Value per key in K order, even for a key
   whose union range is empty. An empty K has no such
   values. Expose the index, original read and count.
   Allow direct inspection by key position.
2. For body give Option(Header). A hit gives Some with
   the whole Header, including all times. Equal copies
   give one Header with every contributor. At most one
   distinct Header is possible by identity and row checks.
   An empty range gives None.
3. For proof give Set(Key) of the distinct signers in
   Key order. An empty range gives the typed empty set.
   Never select by claimed author. Keep every distinct
   proof behind a signer and every copy behind each
   proof. A pin or coverage signature contributes nothing
   to this set. Nor can H supply a missing body in P.
4. For a present Header or a signer element expose its
   union row positions in increasing order. For any union
   row recover the key position and element position
   directly. Some has element 0. None has no element.
   Use the original StrictRead for ranges, misses and
   contributors. Follow a union row through every
   (demand, local row) to the exact q, commitment,
   receipts and row evidence. Do not conflate the two
   reads' position spaces.

## From fields to a pair

1. Take a genuine checked rule plan, a checked narrow
   {source Ref, target Ref} Value and prepared H and P
   inputs. A slot with no selected field may be null.
   Check every supplied handle and its kind. The reads
   can include other keys from the same slot. Link
   **only** the exact key of each selected field in
   [the resolved schema](3-32-endpoints.md#one-pair-type-before-checking-expressions).
   A header uses body, a signer set uses proof. Select
   by the source or target Ref as named. A pair with no
   selections needs neither read.
2. Return a sealed result with the plan, the narrow pair,
   the checked resolved pair and each field use in
   endpoint name order. Each use identifies the name,
   prepared read and key position. Keep both uses when
   the Refs coincide. They share the projection. A
   missing key in K is never an empty range. A reader
   can reach the exact demand for every component of
   every use, including a miss. The resolved pair works
   directly with judgeRule. No group or binding is
   needed to prepare fields or form the pair.
3. Authorization, the clock, the mapping of names to
   bindings and joint consistency across reads belong
   to the caller. Use [3.25](3-25-reuse.md) in tests
   for fixed compatible steps. This helper does not
   establish a citation, decide a rule, certify an
   instruction or combine arbitrary reads into a
   successful comparison. A missing response refuses
   earlier. There is no semantic refusal here. The
   existing 3.31 traversal must still stop on endpoint
   rules. Recursive discovery will need individual
   outcomes before the final consistency check.

## Work and ownership

- Forged or proxied handles and meters, the wrong input
  schema or read kind, a required null slot or a required
  Ref outside K throw TypeError. Bad positions throw
  RangeError. Return fresh inspection copies and genuine
  immutable handles. No callbacks, copies of payload
  trees, repeated checks of evidence or fractions, new
  hashes or wire conversions. A direct call to any
  exported Value helper must preserve type, order,
  uniqueness, depth and size even on unrelated inputs.
  Never expose a way to seal supplied evidence links.
- Prepare in linear work in keys, union rows and slot
  width. No scan of contributors needed. In preview.1
  the fields of Proof in order are proof, ref, signer.
  Its Bytes media and envelope prefix are fixed, followed
  by a fixed-width signer before the Ref and signature.
  Within a key the verified rows for one signer are
  consecutive in signer order. Explain the reliance on
  those checks. An arbitrary typed Bytes value carries
  no such guarantee.
- Use an index or binary search on the Ref keys. Form
  each pair with at most four key lookups and no scan
  of the proof rows or signer sets. Borrow projected
  payloads. Keep expanded counts per appearance, even
  on a self-pair. Preserve the 65,536-node Value limit.
  Show why genuine inputs here fit. Count preparation
  separately from pair assembly, including keys, rows,
  projected elements, key lookups and comparisons,
  uses, result nodes and retained positions. State
  temporary storage and work outside those counts.
  Inspection copies cost only what is inspected.
- Keep the conversion from checked rows to a field
  reusable. A later recursive instruction may have
  individually valid inputs despite an inconsistency
  that will refuse the instruction. Do not require it
  to pass the final row check at every visit.

## Evidence for merge

1. Before running the witness derive all §15 lengths,
   digests, ranges, links, misses and key positions by
   hand or separate code. Run the original H and P as
   two strict steps of one sequence, then assemble each.
   Check both slot orders and every change. Trace all
   copies to their actual bodies and proofs in both
   directions. With a fresh Zed revision follow (6,0)
   before and after. Show which values, rows and
   contributors changed. Withhold only the body in one
   P reply, then separately only an empty response.
   Require incomplete before projection.
2. Construct the three four-field pairs of §15 even
   though the first two examples use no matching group
   and the third is symbolic. Expect 60, 50 and 58
   expanded nodes. A → B without C has 59. Check the
   two distinct uses of each projection on A → A.
   Reverse the pair to B → A. Use H and P with different
   key sets and a missing key before a hit. Changing
   which other keys were requested can move a key's
   position without changing its value.
3. Use signed responses on a → f in §15. Recover W and
   W0 and run all four judgments of §14. Trace the
   matching witness through group index 2 and the
   target signer through the correct Proof to its
   component. For W0 with expected = W, test 3 is true
   but loses to test 2. Keep the target signer field use
   even with no hits. Check the three five-field cases
   including the absent source header, the winning
   test, and no proof question at f. Try all sixteen
   subsets from the §14 concatenation with both
   selection locations. Reuse the prepared reads.
   Verify only selected uses appear. Try no fields
   with null slots. Return to A in the first table of
   §15. In a shared component give a proof row for A
   and an empty body answer at A in the same scope.
   Require the fixed sequence to refuse at step 1 in
   either order. A different source permits the miss.
4. Check empty K and an all-miss K, including the
   wrong key on an all-miss read. Reject pointers,
   incoming, location, author and all even when their
   answers are empty. Try missing and interchanged
   slots, a bare Ref, an already widened pair, forged
   handles, invalid positions, changed inspection
   copies and repeated calls on one meter. Arm every
   route to throw after acquisition. Compare constructed
   Values and their sizes in a landed operation with
   independent rebuilds. Preserve earlier counts except
   for work actually performed on a shared meter.
5. Use k = 32 ordered proof keys. A has the three
   proofs of §15. All other keys have complete misses.
   Prepare once, then select sourceSigners and
   targetSigners on A → A 128 times. Expect three
   union proof rows visited once, two distinct signers
   at A, 256 field uses and at most six Ref comparisons
   per lookup using binary search or equivalent
   indexed work.
   Include misses on either side of A. Check linear
   storage from counts and formulas. No large load.
6. Probe these faults separately on small named cases.
   Pass each test alone on unchanged code, then fail
   it alone on its disposable mutant. Restore from
   a saved copy and compare after each. Use time and
   heap limits, core dumps off, four workers at most
   and the branch npm safeguards. Require typecheck,
   the full private suite and 101 unchanged claims on
   Node 24.0.0 and 24.14.0.

   - Skip an empty range. Treat an unasked key as a
     miss. Infer a header from P. Admit an author read
     as H. Drop a present time.
   - Keep only author proofs. Count proofs as signers.
     Keep just one proof per signer. Merge equal signers
     across Refs. Use a local row as a union position.
     Lose a reverse link.
   - Give a field the other endpoint. Use H's position
     for P. Drop one use on a self-pair. Include a
     field absent from the plan. Omit a field used
     only behind the true disjunction. Revisit the
     proof rows on every use. Charge a shared set only
     once in the size of a pair.

Only typescript/src and typescript/test change. No new
dependency, other witness, archive or live service. Keep
recursive acquisition, source pointers, earlier rows,
authority, program bytes, Basis and Replay for later work.
