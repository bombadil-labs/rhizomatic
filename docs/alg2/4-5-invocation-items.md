# 4.5 · Which question did the reader ask?

**Landed in [PR #344](https://github.com/bombadil-labs/rhizomatic/pull/344) · historical brief** for [Unit 4](../../ALG2.md#unit-4).
One private TypeScript PR by Opus 5.5. At Start, One and Two
give identical Candidates. Which part of their calls to the
lab policy differs? What can change between Start and Restore
without changing One's invocation? Why can a recipient read
Window's last restriction yet miss an impossible parent position?

Read the [invocation cases](../../vectors/alg2/invocations.md)
and [handoff §§1–4](../../vectors/alg2/handoff.md). Implement
both standalone checks of [13 §4](../../spec/alg2/13-invocations.md#4-checking-an-identity)
under §§1–3. Use [01 §1](../../spec/alg2/01-values.md),
[02 §§1 and 4](../../spec/alg2/02-assertion-bytes.md),
[04 §1](../../spec/alg2/04-coverage.md),
[05 §§1, 2 and 4](../../spec/alg2/05-typed-bytes.md),
[06 §1](../../spec/alg2/06-receipts.md) and the
[4.2](4-2-result-bytes.md) host rules. Consult
[09 §§3–5](../../spec/alg2/09-programs.md),
[10 §1](../../spec/alg2/10-observations.md) and
[11 §5](../../spec/alg2/11-program-bytes.md) for checks that
require other inputs.

## What the recipient gets

1. Given the expected domain (root or call), one byte view
   and optionally the expected SHA-256 and a work meter, check
   one complete item. Give a sealed identity with its kind,
   exact bytes, digest and all decoded fields. Allow a recipient
   to read each sequence in its original order, including each
   complete argument as a checked Value. Keep ordinals and times
   exact as bigint. Keep the two kinds of path separate.
2. Validate host arguments first. Use the true extent of a
   Uint8Array or Buffer. Check the input ceiling before copying.
   Require exactly 32 octets for a supplied digest. Own the bytes
   even with shared or overlapping storage. Frame, decode, hash
   and retain the same snapshot. Return fresh copies of exposed
   arrays, records and bytes. Checked Values can be shared.
   Inspection needs no decoding, hashing, lookup or callback.
   Throw TypeError for misuse including the wrong kind of
   handle or accessor, a bad meter, a forged or proxied handle,
   a detached view or a bad digest length.
   Use RangeError for an invalid inspection position.
3. In order check framing and expected literal domain
   (`invalid-encoding`), generation and profile (`unsupported`),
   shape and contents (`invalid-invocation`), then supplied
   digest (`address-mismatch`). A pair or cutoff fault after
   framing is a shape fault. Never repair a received item.
   Hash the whole snapshot once after all shape checks, even
   on a digest mismatch. On refusal return only failure and
   reason. No partial fields, digest, execution site or handle.
4. This item makes a claim. A correct digest cannot establish
   the program, publication admission, authorization, child
   entry, demand or argument provenance. Provide no verified
   flag, run handle, alternate constructor from host records or
   way to bypass validation through a helper. Leave the sender
   that derives these items from runs for later.

## Which checks are local?

1. Require the exact 13-item root or six-item call. Check
   each pin, Ref and parent digest as 32 octets. Read every
   argument as one embedded [type, payload] pair under the
   exact [3.2](3-2-typed-bytes.md) rules. Preserve even an
   empty relation's type and a repeated or ignored argument.
   A call carries only its immediate parent digest, one
   instruction ordinal and its argument sequence after the
   prefix. No parent item or declaration is needed.
2. On a root, check every [import path, Ref] in strict
   lexicographic path order by mathematical ordinals, proper
   prefix first. Allow [] for the root and gaps in the paths.
   A Ref can repeat at different paths. Require strictly
   increasing outputs and candidates, disjoint, outputs
   nonempty. Keep designations even at Answer. Accept exactly
   the four level tags, null or an integer for time and a
   Boolean batch permission. Allow batch true without slots.
3. Each root slot must be nonempty. Keep component order.
   Check exact Text names including empty Text. Require
   nonempty byte strings for source, boundary and both trust
   fields. No revision travels here. Check every cutoff
   [op, time, includeUntimed] under 06 §1, including strict
   order by op, signed time and false before true. Allow an
   empty list and contradictory restrictions on time.
4. Within a slot reject any repeated name. Across slots require
   byte-identical components for a repeated name, including
   trust and all cutoffs. Equal coordinates under different
   names are allowed. Use exact scalar sequences, preserving
   an initial U+FEFF and normalization differences.
5. Check each [call path, slot, retained] in strict order
   by path, then slot. Require nonempty paths and nonempty
   retained lists. Parent ordinals strictly increase within
   each list. Check both forms in 13 §2 exactly. For a
   narrowing check Text, nonempty boundary and the complete
   ordered cutoff list. Require distinct explicit narrowing
   names within that list. Defer every other name comparison
   involving a restriction, including against root names.
6. All ordinals are nonnegative. No standalone ordinal range
   depends on the receiving witness's limits for programs.
   Defer existence, correspondence to declarations, effective
   slots, actual narrowing, omission of unchanged bindings and
   inheritance to reconstruction. A restriction may name an
   unused call. Do not consult any program or holding.

## Work and limits

Private ceilings per item, inclusive. They bound work in
this witness. They add no wire constraint.

| Count | Ceiling |
|---|---:|
| Whole item including envelope | 16,777,216 octets |
| Arguments | 64 |
| Type levels per pair | 128 |
| Expanded type plus payload nodes per pair | 65,536 |
| Expanded nodes across arguments | 262,144 |
| Outputs and candidates together | 64 |
| Publications | 1,024 |
| Root slots | 64 |
| Root component appearances | 1,024 |
| Restrictions | 1,024 |
| Path ordinals across publications and restrictions | 16,384 |
| Retained entries across restrictions | 16,384 |
| Cutoff triples across components and narrowings | 65,536 |

- Exceeding a ceiling throws ExecutionLimit with no identity.
  Finish framing before checking generation and profile.
  Apply the structural ceilings only within shape checking.
  Within shape checking visit the fields in item order and
  the entries of each sequence in order. On reaching a sequence,
  check its count against the remaining allowance before
  allocating for or reading any entry. The first fault or
  crossing met in this order decides. Read and check a complete
  argument pair before adding its nodes to the aggregate, so
  a fault inside the crossing pair gives `invalid-invocation`.
  Stop at the crossing pair before retaining it or reading
  the next. Do not expand sparse paths or allocate by ordinal.
  Keep the landed Number comparison guard and one fraction
  budget across every argument of one item. Give each new
  item fresh allowances, including when accumulating counts
  on one invocation meter.
- Use adjacent comparisons for strict order and an ordered
  pass for disjointness. Index names once per occurrence.
  Compare each repeated component against one representative.
  No all-pairs scan, digest shortcut for equality, global cache
  or search beyond the input. Count repeated fields and paths
  per appearance. Bound retained storage by input and checked
  values. Keep meter updates private to the reader.
- Show items begun, input, copies, framing, hashes and hashed
  octets, argument pairs and typed work including fraction
  units, publication entries, each kind of path's ordinals,
  selected and designated ordinals, slots, components,
  restrictions, retained entries and cutoffs. Show the work
  of ordering, name checks and component comparisons. Include
  integer widths and octets compared. Document temporary
  storage, any extra scans of embedded items and inspection
  copies. No need for a general CBOR tree.

## Evidence for merge

Derive expected bytes and counts before using the witness.
For every positive table item check the digest, inspection
and retained bytes. Rebuild the item in the test from the
inspected fields with an independent encoder. Reading back
the retained bytes alone would miss an incorrect field.

1. Reproduce invocations A–E and the child of E, including
   the complete hex where given. Exercise all standalone rows
   of §4, including those that cannot verify. Two calls with
   identical arguments at sites 2 and 7 in §3 give distinct
   items. Do not claim which calls entered from item shape.
2. Derive every row of §§6–8. Compare One's item with the
   actual member in the committed file using a test helper.
   Check the child arguments and parent digests separately.
   Distinguish edition from store revision, an Answer request
   from a weaker disclosure, and the two orderings of tools.
   Inspect Window's three restrictions, both explicit D names,
   the three retained entries at positions 1, 1 and 0 and the
   three calls. Identify the single differing octet in the
   Compare items. Check the alternative parent digest and the
   bad position that still decode. Explain the three opening
   questions.
3. Reproduce §9 and every change. Exercise neighbours at 2^53
   and across 2^64 in **each** ordinal role, negative ordinals,
   either sign of bignum time and exact cutoff order. Include
   comparisons decided late in long common prefixes. Check
   all 4,096 choices of §10, outcomes individually and the
   accepted concatenation. Also change only source, boundary,
   a cutoff flag or trust authority on a repeated root name.
   Check both pairs of distinct root names at the end of §10.
   Repeat one publication Ref at two distinct paths.
4. Check malformed arities and types throughout both domains,
   each required nonempty field, extra revision or trust fields,
   wrong levels, Boolean versus integer, bad pins and paths,
   malformed typed pairs in first and later positions, nested
   Sets out of typed order, an unreduced fraction and a valid
   unused argument of a different type. Cross adjacent error
   phases. Try every truncation of A, D and the sparse root,
   an empty input with its own digest, trailing bytes and an
   enormous declared count in a short input. Require zero
   hashes through a shape fault and one on a digest mismatch.
5. Cover ownership, forged handles and meters, wrong accessors,
   offset, shadowed, shared and detached views, digest within
   the input buffer, independent copies and successive uses
   of one meter. Fit and cross each ceiling with small lowered
   limits where useful. Cross aggregate limits in later lists.
   Cross a path limit under a wrong profile and after truncation.
   Reuse [§15's heavy fraction](../../vectors/alg2/result-bytes.md#15-the-work-behind-two-digests)
   in two arguments, then in separate items with one meter.
   A list of 65,533 Bools has 65,536 nodes including the type.
   Check the first excess. Use counters for scaling.
   - Give a root level `"Replay"` and 1,025 restrictions.
     Require `invalid-invocation`. With `"replay"` instead,
     require ExecutionLimit before reading any restriction.
   - Give a call four such Lists, filling 262,144 nodes.
     Append `[1,[2,4]]` as the fifth argument. Require
     `invalid-invocation`. Replace it with `[1,[1,2]]` and
     require ExecutionLimit even with a malformed sixth pair.
6. Run one named test alone green, then red for each disposable
   fault below. Confirm the cause, restore saved bytes and compare.
   - Accept the other domain. Check profile before framing.
     Apply a path limit before profile. Hash before shape.
     Ignore the last digest octet. Keep an input view.
     Return a mutable internal path.
   - Lose a call argument. Treat a pair as opaque. Round a
     large ordinal. Compare paths by length first. Ignore the
     slot tie-break. Admit a duplicate publication path.
     Allow the empty restriction path. Miss a nonadjacent
     overlap of the selections. Discard designations at Answer.
   - Sort a slot by name. Collapse equal coordinates under
     different names. Accept a repeated name in one slot.
     Normalize root names. Strip an initial U+FEFF from a
     root name. Ignore trust choice on a repeated component.
     Ignore its last cutoff. Compare time as unsigned. Accept
     repeated cutoffs. Drop the strict parent order. Share
     one narrowing-name index across lists. Admit duplicate
     narrowing names in one list.
   - Reset the cutoff allowance at each list. Reset the
     path allowance at the first restriction. Reset
     fraction work per argument. Carry it across reads.
     Omit type nodes from the aggregate argument charge.

Only private TypeScript source and tests. Keep the 101 claims
unchanged. Run typecheck, full suite and claims on Node 24.0.0
and 24.14.0. No changes to the runner, admission, execution,
Basis, Replay, file or AT integration, dependencies or public
packages.
