# 4.15 · Which pointer counted for each target?

**Landed in [PR #354](https://github.com/bombadil-labs/rhizomatic/pull/354) · historical brief** for [Unit 4](../../ALG2.md#unit-4).
One private TypeScript PR by Opus 5.5.

C cites A and B. How can one read support both suppressions
with different witnesses? Why does true 00 still need
both answers to pointers(C)? At a → f, can two hits at
index 2 name different authored positions?

Complete the [recipient calculation](../../spec/alg2/14-basis.md#3-recovering-the-graph)
for corrections the current producer can send. Extend
[4.14](4-14-endpoints.md) through the **pointer** form of
a correction rule. Use [Basis §§28–29](../../vectors/alg2/basis.md#28-which-pointer-counted-for-each-target)
and [discovery §§17–18](../../vectors/alg2/discovery.md#17-which-pointer-did-the-rule-inspect).
Read 14 §§1–3, [08 §§1 and 3–7](../../spec/alg2/08-discovery.md),
[11 §§1–4](../../spec/alg2/11-program-bytes.md),
[10 §§1–2](../../spec/alg2/10-observations.md),
[09 §§4–5](../../spec/alg2/09-programs.md),
[04 §2](../../spec/alg2/04-coverage.md#2-the-exact-question),
[01 §1](../../spec/alg2/01-values.md#1-types-and-comparison)
and [05](../../spec/alg2/05-typed-bytes.md).

## One answer, separate decisions

1. Keep the entry, permission premise, checked inputs,
   single negative and sealed success of [4.12](4-12-calculation.md).
   Remove the local stop for a demanded correction with a
   source pointer test. Keep the existing program boundary,
   including the stops on exists and correlate. No store,
   callback, signature, coverage or implied-row check.
2. A pointer site anywhere in the checked rule requires
   one strict pointers(n) read **in S** for each distinct
   source n among the candidate pairs of this correction.
   This includes hidden sites, losing tests and ignored
   pairs. Matching alone requires no such read. No pair,
   no source question. An idle instruction does no work.
   A pointer predicate can select endpoint fields on the
   pair, even with no rows to test. Keep the whole rule's
   resolved type, original sparse parameter positions and
   complete child bindings.
3. Follow [4.13](4-13-incoming.md) for visits, grouping
   and standing. Finish all incoming lookups of a visit.
   For each pair n → t in encounter order take the 4.14
   endpoint fields, assemble and size the pair, then take
   its source read if needed. Judge and offer an admitted
   n before starting the next pair. This order makes local
   stops testable. The authorized runner batches endpoint
   reads before source reads within a visit. Preserve that
   runner. Neither order enters Basis equality.
4. Number source reads from zero on first need within one
   correction, separately from ordinary and endpoint reads.
   On first need reserve the whole S width, then charge and
   look up each component in slot order using the embedded
   {ref n} key and index pointers. Include every miss.
   A missing entry defeats calculation there, even if the
   answer was empty elsewhere or an earlier test won.
   No retry or further exploration. Reuse this read across
   pairs at later visits. Another correction, child or
   ordinary read can share entries but takes its own uses.
5. Form one typed union of the keyed responses. Merge
   exactly equal whole rows and keep all copies. Use its
   row order. Never index by claimed position. The
   [input check](4-11-basis-inputs.md) already matched
   keys and containing Refs. A completed empty union is
   valid even alongside incoming rows of n. A row need
   not be implied by the incoming answers or possible in
   a body. Leave [3.35](3-35-source-pointers.md) preparation
   checks intact for their existing callers. Expose no
   prepared source handle, verified response, judgment,
   rule binding or run from these inputs, including by
   direct helper imports.
6. Evaluate every pointer site on **every** source row
   for this pair, with p equal to its Pointer value and
   pair equal to the resolved pair. Matching still ranges
   over this pair's incoming members only. Keep the two
   domains distinct even where the same Pointer occurs
   in both. Do not filter the source by role or target.
   With zero rows each pointer site has no hits and
   answers false. Recompute all hits on reuse. Preserve
   every outcome, first winner or fallback, decision,
   admission and standing link. A cycle defeats the
   calculation as before. Require the exact entry set
   before comparing both result pairs.

## What a recipient can follow

- Extend the global sequence of component uses with source
  uses. Keep instance, instruction, kind, local slot,
  position, projected component, table entry, response
  size, full question without revision and the reverse
  list per entry. Include source blocks in the correction
  range. Keep each vertex's incoming range and pair range
  exact across intervening blocks. Preserve ordinary read
  numbers, endpoint numbers and all existing links.
- From a pair and from its decision reach the source read
  or learn there was none. From that read reach the Ref,
  slot, component uses, global miss numbers, keyed union
  and each pair using it in encounter order. Distinguish
  an empty answer from an unrequested one. From each union
  row recover its Pointer and all (global use, local row)
  contributors in use then row order. From **each** such
  address recover correction, source read and union row.
- At each test and site expose the kind, including when
  there are no hits. Keep hit positions in ascending
  domain order. Recover the corresponding matching member
  or source row and its contributors. Keep 4.13's typed
  Pointer order for matching inspection. Compare against
  an authorized run by the actual Pointer and use. Its
  matching positions may have a different order.
- Use stored positions and ranges. No new lookup, sort,
  predicate evaluation or scan of unrelated rows on
  inspection. Keep sealed Values and independent copies.
  TypeError on misuse including wrong use kind, RangeError
  on bad positions. Keep the earlier inspection entries.

## Work

- Preserve existing limits and first stops. The correction
  already paid for S, H and P. A fresh source read costs
  no further step or slot width. Reserve |S| against the
  shared 1,024 uses before any component lookup. Charge
  45 embedded key octets per component before its lookup
  against the common 16,777,216. No such charges on reuse.
  Apply one ceiling of 65,536 expanded nodes to each
  source or endpoint union before use. Never sum across
  unions. Only private tests may lower the ceiling.
- Share the rule and program allowances across all pairs
  and instances. Charge actual predicate work again for
  each pair. Index fixed-width Refs. Keep one union,
  row projection and contributor index per read. Never
  copy the union or contributors per pair or site. Allow
  temporary environments per judgment. Bound retained work
  and storage by inputs, actual uses, rows, executed rule
  work, links and results. No product of all pairs and
  all stored rows in advance.
- Count pair uses of source answers, fresh reads, reuses,
  reservations, lookups, rows, union work, predicate runs,
  hits and links. Make work up to a negative or local stop
  visible without disclosing a trace. Document charge
  points, storage and costs outside counters. Allowances
  reset per calculation on a reused meter.

## Evidence for merge

1. Derive Split, all §28 values, cases, orders and edits
   and the §29 grid before calling the witness. Resolve
   from program bytes. Check each digest, decision, total
   and both concatenations. Distinguish missing at use 11
   from four extras by counts. In true 35 follow each
   pointer hit to its union row and every copy, and each
   copy address back to its read and union row. No index
   from rows to hits is needed. Trace matching hits to
   their incoming copies. Check both empty source answers
   in true 00 and the separate matching and pointer hits
   of false 04. Cross a missing entry and an extra entry with
   wrong results. No output comparison on either failure.
2. Exercise [discovery §17](../../vectors/alg2/discovery.md#17-which-pointer-did-the-rule-inspect)
   through received items. Include the two hits at 2, the
   other role selections, all four local subsets and the
   negated test. Use the published union and environment
   bytes. Construct claims with exact requests and results
   for the chosen graph. Change a context alone. Keep two
   distinct rows at one position, including within one
   answer. Exercise an empty role and a context a body
   cannot carry. Prove the prepared input path still
   rejects those faults.
3. Run the §18 graph with W and W0 through [4.10](4-10-produce-basis.md)
   from signed deliveries, then calculate from transported
   bytes with routes closed. Include the S reversal with
   W and quotes alone in original order. Match the §18
   witnesses, keyed unions, contributor and decision links,
   including both uses of c and ignored and ineffective
   pairs. Compare the producer and recipient by site,
   request and row, accounting for their different orders.
   Check every vertex's standing, all ports and both
   results. In a separate control put Some context on an
   earlier authored occurrence and None on a later one
   in the same matching group. Compare the actual Pointers
   behind the hits when the two orders differ. In §18
   drop one nonempty and one empty source entry separately.
   Leave failed delivery exploration to the
   authorized runner. Retain the 4.14 lab and tool checks
   and compare standing at each vertex there too.
4. Share a pointers entry with an ordinary read before a
   correction, a second correction and a restricted child.
   Exercise a slot position different from the projected
   component. Verify global and local offsets both ways.
   Include several sources in one visit, unequal slots,
   a self-pair, a dispute cycle, a later winning test,
   a sparse parameter only in a skipped pointer predicate
   and no source site. Convert the superseded stops to
   controls. Include empty seeds, empty roles, an idle
   correction and a child after an earlier read. Check
   handles, copies, positions, direct imports and every
   source module loaded first in a fresh process.
5. True 35 costs one step, four slot positions, fifteen
   uses and 843 key octets. Check exact fits and crossings
   by one for uses, key octets, union nodes and rule work.
   Include a later pair, sibling correction and child.
   Cross a missing source entry against its own reservation,
   its preceding pair size check, a later key charge and
   the next pair's endpoint reservation. The first two
   stops precede the missing lookup. The last two lose
   to it. Check reuse after stops. Show growth for several
   targets sharing one source and several components
   supplying the same rows. Give a paper bound for retained
   hit lists under the shared rule allowance.
6. Probe these faults in disposable copies. Each named
   test must pass alone first, then fail alone for the
   intended reason. Restore from saved bytes and compare.
   Record approximations, survivors and repairs.

   - Stop on a demanded pointer rule. Run an idle one.
     Skip a hidden site. Skip a later test. Drop a field
     selected only inside a pointer predicate. Ignore a
     parameter used only there. Skip an ignored pair.
   - Read at t. Use H for S. Infer a missed component
     from another. Substitute the incoming group. Filter
     by roles. Filter by target. Merge by position.
     Sort by position. Reject an impossible Pointer.
     Treat empty as absent.
   - Read again per pair. Share reads across corrections.
     Reuse hits on a new target. Swap the two domains.
     Keep just the first hit. Lose a copy. Use slot
     position for component. Return a local use as global.
     Index the inverse by a global use without its base.
     Drop the offset of a later visit. Expose a mutable link.
   - Skip the width reservation. Charge one key per read.
     Charge reuse twice. Skip the source union limit.
     Reset rule work when a later pair reuses a source
     read. Accept extras. Weaken the prepared path.

Run typecheck, the full private suite at four workers
and all 101 claims on Node 24.0.0 and 24.14.0. Compare
claim stdout byte for byte with the pin. Follow the
branch's machine and install rules. Limit changes to
typescript/src and typescript/test. No spec, vector,
dependency, claim, evidence, Replay, file or AT change.
