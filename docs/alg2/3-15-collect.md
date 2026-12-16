# 3.15 · Which acts support each collected finding?

**Landed in [PR #307](https://github.com/bombadil-labs/rhizomatic/pull/307) · historical brief** of [Unit 3](../../ALG2.md#unit-3).
One private TypeScript PR. A reader opens a collected set
twice, once directly and once after projection merges two
copies. The output bytes stay fixed through a replacement
and an addition. Show which element gained support and which
kept exactly the same acts.

Use [07 §§1, 2, 4 and 6](../../spec/alg2/07-relations.md),
[01 §1](../../spec/alg2/01-values.md#1-types-and-comparison),
[05 §2](../../spec/alg2/05-typed-bytes.md#2-schema-and-payload),
[09 §§1–2 and 4](../../spec/alg2/09-programs.md),
[10 §2](../../spec/alg2/10-observations.md#2-what-the-basis-contains),
[11 §§2–3](../../spec/alg2/11-program-bytes.md) and
[relations §21](../../vectors/alg2/relations.md#21-which-acts-support-each-collected-finding).

## Check one summary

Extend [3.14](3-14-means.md) with `["collect", V]`. Accept
any checked type U for V, including a whole row, Option, List
or Set. The field type is Set(U). Open no inner collection.
Mix collect freely with count, sum and mean. Each V sees only
A's row and its own local scope. Preserve checking order,
shared allowances, ownership and single reads. Reject bad
arity, names, scope and type with invalid-program even on
empty input. Keep list, first and deferred expressions at
Unimplemented. Update the deferred tests.

For r reducers check room for r nodes beyond K's type before
reading entries. In declaration order keep 3.14's Option
charge for sum and mean. For collect the reserved node is
the Set. Check V after arity, then charge the full type of
V per appearance before the next entry. Enforce 65,536 type
nodes and 128 levels on the inferred result including the
outer Set and record. Check both limits before reading the
next entry. Use stored type sizes and depths.

## Run and follow each element

1. Check all bindings first. A missing or mistyped binding
   gives invalid-binding. Before E runs check the size of
   the full result type plus K's payload and m×r payload
   nodes for m requests. This includes one Set node per
   collect field. Evaluate E and group A as in 3.14. Before
   any V add h×q for the Some contents of h nonempty requests
   and q numeric reducers (sum or mean). Stop above 65,536
   nodes at either check.
2. Visit requests in K order and reducers in declaration
   order. For one collect evaluate V once per group row in
   ascending A position. On empty give a typed empty Set.
   Evaluate no term on unrequested rows. Order this field's
   values by chapter 01 and merge equals. Add each distinct
   payload's stored expanded size once in this field. Charge
   it again in another field or request. Check the running
   result total as each distinct element is admitted. Finish
   this field before starting the next reducer. Cache sizes
   for reuse of each Set, row and result.
3. Preserve 3.14 result order, group links, tags and existing
   inspection shapes. Given a **result position, reducer
   position in declaration order and element position in
   Set order**, expose the ascending A positions of all and
   only that element's producers. A reader must be able to
   look up one element without listing other groups, scanning
   the group or rerunning V. Return fresh arrays. Reject bad
   positions with RangeError and a non-collect reducer with
   TypeError. Check the result position first, then the
   reducer position and tag, then the element position.
   Keep the complete group separately.
4. Follow exact copies through the retained calls in §21.
   For a direct [expansion](3-10-expand.md) the offset in
   the input row's range gives the element position. After
   [projection](3-5-filter-project.md), follow every copy
   contributing to that projected row. Public handles and
   known field selections suffice. Do not infer history
   from value equality or attach origin metadata to Value.
   Automatic tracing across arbitrary programs stays in Unit 4.

## Work and local limits

- Share one run's 1,048,576 executed occurrences, 1,048,576
  component visits and 1,048,576 arithmetic units across all
  stages, including element ordering and final row ordering.
  A stop throws ExecutionLimit with no result or links.
- For a group of g rows allow g evaluations and at most
  g⌈log₂ g⌉ + g − 1 whole-element comparisons per collect
  when g is positive. Reuse the existing order and grouping
  machinery where practical. Retain one producer position
  per participating row per collect. With c collect reducers
  and s participating rows this costs c×s positions, bounded
  by executed occurrences, even if few elements survive.
  Expose this count without changing storage()'s old shape.
  Account separately for group boundaries and the index
  into each field. The result size bounds the number of
  collection fields and distinct elements across rows.
  Use at most linear scratch in g for the current field
  beyond evaluated values. Avoid arrays sized by the product
  of all rows and reducers before work is charged.
- Keep [3.11](3-11-count.md) grouping and output comparison
  bounds. Report costs outside counters, including temporary
  values, link storage, inspection and serialization. Aggregate
  Text, byte and comparison costs remain open.

## Evidence for merge

1. Derive and reproduce all seven §21 lengths and digests.
   Check every position, group and element through public
   calls. Resolve the acts in each state. Check the unrelated
   copy, empty inputs, omitted bindings and reuse after
   changing inspected arrays and bindings. The findings-only
   plan checks four occurrences. Start runs 18 and Add runs
   22. Both results have 19 nodes. Both collections on Add
   run 32 occurrences and cost 29 nodes. Retain ten producer
   positions in that last run.
   Repeat both collections on Add with a count named n
   declared first. Reducer 1 is still sources and reducer 2
   findings. In m's row their element 1 comes from [1] and
   [1,2] respectively. Looking up reducer 0 throws TypeError.
   This run has 33 nodes and 32 occurrences.
2. Complete [§1](../../vectors/alg2/relations.md#1-use-a-published-result-as-input)
   step 4 from the supplied headers. Check §5 with count,
   collect, sum and mean together, and §8 with whole roster
   rows including empty. Collect Some(false), None and a
   nested Set as values at their respective types. Test
   equality of computed and supplied fractions. Cover bad
   arity, a leaked binder, a duplicate name across tags,
   an invalid dead arm and a stopping unrequested term.
3. With one Bool key, collect a List(Bool) parameter of f
   flags from two distinct matching rows. The result costs
   11 + f nodes with both contributors. At 65,525 it fits,
   one more stops. With two Bool requests each hit once
   the same parameter costs 15 + 2f. At 32,760 it fits and
   32,761 stops. Check cumulative sizing across two fields
   too. With one hit and two such fields, 32,760 flags
   cost 65,536 nodes and one more flag stops. Put a later
   arithmetic term after a collection that
   exceeds the limit and prove the term never runs. Compare
   cached sizes of smaller sets, rows and results against
   independently rebuilt copies in a constructor.
4. A term type of depth 125 fits and 126 stops during
   checking. With K in both roles, group on row.key and
   collect row.key. A tuple key of b Bools gives a result
   type of 2b + 5 nodes. With b = 32,765 the empty result
   fits exactly. Adding count checks but stops at run time.
   With b = 32,766 even collect alone stops during checking.
5. Request true and group 4,096 distinct IDs under true.
   Collect Time(37i mod 64) from a supplied field for IDs
   i = 0 through 4,095. Require 64 elements, every original
   position, 73 result nodes and at most 131,072 whole
   comparisons including grouping. Use two distinct rows
   grouped by literal true for a separate stop. In V use an if whose
   condition joins 512 equalities with balanced and. Each
   compares equal List(Bool) parameters of 1,022 flags.
   Both arms return a List(Bool) parameter of 1,021 flags.
   The two conditions spend 1,047,552 components. Grouping
   uses three more. The first element comparison needs
   1,022 and stops at 1,048,576 spent.
6. Pin the 3.14 review case. Request false and true, one A
   row each, with Number v equal to 1 and 256^1022 respectively.
   Group on row.k. Declare s = sum(row.v × row.v), then
   t = sum(1 × 1). The stop on true retains 12 units and
   17 executed occurrences. Running s for both keys first
   would retain six units and 14 occurrences. Repeat with
   collect in place of each sum. Also collect the fitting
   [3.12 product](3-12-product.md#evidence-for-merge) on
   one row before mean(0). The division must stop with the
   entire arithmetic allowance spent.
7. Show named failures for losing a duplicate producer,
   assigning the entire group to one element, mixing up
   declaration and field order, numbering only the collect
   reducers in a lookup, using request positions as result
   positions, charging equal elements twice, counting
   a repeated set only once across requests and resetting
   component visits before element ordering. Use disposable
   copies, one small named test per mutant after passing it
   alone on the original. Restore saved copies and compare.
   Bound time and heap, disable core dumps and keep inputs
   small even without guards. Use at most four workers.
   Follow branch npm safeguards. Run the private check and
   unchanged 101 claims on Node 24.0.0 and 24.14.0.

Only typescript/src and typescript/test change in the PR.
Leave order reducers, collection constructors, source reads,
program bytes and full Basis open. No dependency, command,
workflow, service, other witness or archive work.
