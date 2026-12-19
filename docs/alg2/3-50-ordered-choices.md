# 3.50 · Which ship came first?

**Landed in [PR #362](https://github.com/bombadil-labs/rhizomatic/pull/362) · historical brief** for [Unit 3](../../ALG2.md#unit-3).
One private TypeScript PR by Opus 5.5.

When two mappings say ship, which row wins? What can change
while the verdict stays fixed? Why does the reader still
need Support’s empty proof answer for Engineering’s record?

Start with [Replay §§24–25](../../vectors/alg2/replay.md#24-which-ship-came-first),
[two tools](../../vectors/alg2/two-tools.md),
[pressure test 1](../../spec/alg2/pressure-tests.md#1-can-a-stranger-connect-two-tools-without-teaching-them-each-others-vocabulary)
and [relations §§5–6 and 21](../../vectors/alg2/relations.md).
Read [01 §1](../../spec/alg2/01-values.md),
[04 §§1–5](../../spec/alg2/04-coverage.md),
[05](../../spec/alg2/05-typed-bytes.md),
[06 §§1–3](../../spec/alg2/06-receipts.md),
[07 §§1–4 and 6](../../spec/alg2/07-relations.md),
[09](../../spec/alg2/09-programs.md),
[10 §§1–3](../../spec/alg2/10-observations.md),
[11 §§1–3 and 6](../../spec/alg2/11-program-bytes.md),
[12 §1](../../spec/alg2/12-result-bytes.md),
[13](../../spec/alg2/13-invocations.md),
[14](../../spec/alg2/14-basis.md) and
[15](../../spec/alg2/15-replay.md).

## Two ordered reducers

1. Add `["list", V, order]` and `["first", order]` to
   [supplied summaries](3-15-collect.md) and
   [program summaries](3-47-two-tools.md). Support every
   mixture with the reducers already admitted on that path.
   Sum and mean in programs still stop on the tag. The
   expression constructor named list still stops locally.
   Keep the other local stops and the old entries.
2. Check the grouping expression, then each reducer in
   declaration order. After shape, name, tag and exact arity,
   check V for list. Infer List(U) for V of type U and
   Option(R) for first on rows of R. Both U and R can be
   compound. Reserve one wrapper per reducer as in 3.15.
   Add the full type of U or R per appearance and enforce
   65,536 type nodes and 128 levels including the outer
   Set and record before reading this order.
3. Accept an array of zero or more [expression, direction]
   pairs. Check room for at least that many occurrences
   before allocating by the length or reading entries.
   For each pair check its shape, expression, then exactly
   asc or desc. Compare any supported type. Each expression
   has the input row, the same value parameters and its own
   local scope. Preserve the shared compiler limits, single
   reads per appearance, program namespace and literal
   checks. Check reducer name conflicts after entries.
   Keep invalid-program sites and import prefixes, including
   faults on idle paths.
4. Keep reducer names and tags in declaration order and
   expose each ordered reducer’s directions. On the plan
   keep the exact spans of grouping at [3], each collect
   or list value at [4,i,1,1], then order terms within
   reducer i at [4,i,1,k,j,0] for k = 2 on list, 1 on
   first and order ordinal j. Preserve repeats. No implicit
   term in the program or its spans. Include every value
   parameter reference in demand and sparse calculation,
   even inside a later term or with no requests.

## Run and explain each choice

1. Use the same evaluator on supplied rows, in programs,
   in conditional Basis calculation and during offline
   repetition. Keep grouping, request order and output
   permutation from [3.11](3-11-count.md). Evaluate the
   grouping key on all A rows. Visit requests in K order,
   then reducers in declaration order. No reducer runs
   a term on an unrequested row.
2. For each ordered reducer visit its group in ascending
   input position. On each row evaluate V first for list,
   then the written order terms left to right. Evaluate
   every appearance once, including repeats, singleton
   groups and terms that never break a tie. Compare saved
   keys in order by chapter 01, reversing only the current
   descending term. Always break remaining ties by the
   entire A row ascending. Empty order already has that
   order. Keep equal V results in separate list positions.
   First gives Some of the entire winning row. A miss
   gives an empty List or None.
3. From a SummaryRun, given the result position and
   declaration ordinal of the reducer, expose the ordered
   A positions and the winning A position or absence for
   first. For list, expose the single producer of any
   position directly. Keep the complete ascending group,
   request link and existing collect inspection. Resolve
   through the output permutation. Inspect one position
   in constant work and a full sequence in its own length.
   No re-evaluation or scanning other results. Return fresh
   arrays. Reject forged or proxied handles with TypeError.
   Check result and reducer positions, then applicable tag,
   then any list position. Bad positions give RangeError,
   a different tag gives TypeError.
4. Follow positions through copies with retained instruction
   links under 10 §2. The expansion offset, producer link
   and known field selections suffice. Keep each contributing
   copy after coalescing and the separate dependency on the
   complete group. No invented history from equal values,
   new wire fields or general provenance engine.

## Work and stops

These are private execution choices. Keep the checks of
[3.15](3-15-collect.md), [3.44](3-44-threshold.md) and
[4.12](4-12-calculation.md) on their respective paths.

- Check the minimum size before grouping. It includes the
  whole result type, the full payload of K (including the
  Set and its row records) and one payload node per requested
  key and reducer, covering every empty List and Option.
  Keep the supplied numeric check after grouping.
  While visiting one group charge every V payload of list
  at full stored size immediately after evaluation, before
  that row’s order terms. For first add the winner’s full
  payload after ordering and before the next reducer.
  Cache sizes on the resulting values. A repeated payload
  costs its size again.
- Enforce the lesser of 65,536 combined nodes and the
  remaining shared result allowance (4,194,304 per program
  run or calculation for join, expand and summarize).
  Charge the run total for completed instructions only.
  Share the operation’s allowances for executed expressions,
  comparison components and arithmetic across all fields
  and stages. Include every executed occurrence in the
  program or calculation total across instances.
- For g members use at most g⌈log₂ g⌉ comparisons of
  decorated rows per nonempty order when g is positive.
  Charge component visits including tie breaks. Bound
  temporary positions and keys by O(g + g×t) for t written
  terms. Grow with evaluated keys, without reserving an
  unchecked product. The sorted A group already serves
  empty orders. In particular many first([]) reducers must
  not copy or scan the entire group per field.
- Beyond existing grouping and collect storage allow one
  descriptor per request per ordered field and at most
  one retained position per participating row per written
  nonempty order. Bound those positions by executed terms.
  Expose work and retained counts for tests. Document costs
  outside the meters. Keep stops distinct from refusals.
  A reused meter accumulates counts with fresh allowances.

## Evidence for merge

Derive expected results before calling the witness. Keep the
derivations with the tests and describe them in the PR.

1. Rebuild [Prefer](../../vectors/alg2/prefer.cbor). Run
   every §24 case, check all six concatenations and the
   position stream. Inspect every group, order, winner,
   list position and collect producer on execution and
   calculation after transport. Verify all reports offline.
   Compare Answer and Candidates runs with the projections.
   Check the level table and cross-level refusals. Omit
   preferred from an empty-request Basis. Require input
   rejection. Substitute p for the winning m with choice
   unchanged, swap two unequal verdicts and drop one ship,
   separately. Require negative calculations and failed
   verification under fresh addresses.
2. Use [Choose](../../vectors/alg2/choose.cbor) from §25.
   Run all six snapshots and the co-signature case with K.
   Also run 05 with L and J. Check positions and both
   results against §24. Derive demands from the holdings.
   Follow both ship positions to the mappings, the verified
   author and the actual component rows. Check the four
   reuses in the last case. Calculate the transported Bases
   and verify with routes closed. Check both withheld cases
   as fresh runs and as verification attempts. No live
   accounts or fixture-specific code in the witness.
3. Run relations §5 with all six reducers supplied, including
   the order variants and repeated delivery. Check the §24
   copy example, also after passing the collection through
   a call. Test a child summary called twice with different
   preferences. Check separate winners, equal sibling ports,
   a parameter read only in a later order term and an idle
   sibling on execution and calculation. Carry the private
   call compositions forward for the Rust export.
4. Check every §24 static edit standalone and resolved.
   Test an imported fault, deferred forms, order spans and
   typed orders where CBOR order disagrees (negative Number
   and different-length Text). Include Options, tuples,
   compound V, repeated expressions, an empty reducer name,
   one relation in both roles, bad bindings, single reads,
   mutation of copies, wrong tags, forged handles and fresh
   process loads of every changed source module.
5. For Prefer at t with mask 7 and K expect 2 instructions,
   5 operand rows and 69 executed occurrences. Each offer
   takes 2 for grouping, 6 for winner, 8 for verdicts,
   2 for mappings and 2 for values. Choice takes 9.
   At mask 1 check 29 executed occurrences on both paths.
   A singleton still evaluates every order term and needs
   zero comparisons between group members.
   Board’s minimum of 31 nodes includes 21 for the type,
   1 for the requests Set, 4 for its one row and 5 for
   the reducer fields. At mask 7 the total reaches 39
   after winner, 42 after verdicts, 45 after mappings
   and 47 after values. Check exact fits and
   stops one below on both paths for operand rows,
   occurrences and result nodes. Check intermediate
   crossings by work done. Cross a shared allowance in
   the second child on both paths. Check type and depth
   edges on empty, a comparison crossing during a tie
   and an arithmetic crossing in a later term. Use modest
   growth tests for one large group, many singleton groups,
   many empty orders and misses. Bound larger cases on paper.
6. Run these single faults in disposable copies. Run the
   named test alone green, then red for the intended reason.
   Restore from saved bytes and compare after each. Report
   approximations, survivors and repairs.

   - Admit a missing direction. Accept a reducer field in
     its own order. Capture a foreign binder. Skip an idle
     fault. Drop a repeated span. Lose a parameter used
     only in the order. Charge the first row type once
     across two fields.
   - Compare encoded Text. Ignore desc. Ignore the second
     term. Reverse the whole-row tie break after desc.
     Sort by V. Collapse equal values. Use a different
     reducer’s order. Skip the order terms of a singleton
     group. Evaluate V on an unrequested group. Skip a
     later order term.
     Evaluate order expressions in the comparator.
   - Give a group offset as a producer. Return the winning
     list value instead of the row. Ignore the result
     permutation. Lose a coalesced copy. Share winners
     across calls. Omit the losing alternative.
   - Charge a repeated V once. Skip the winner’s payload.
     Reset comparison work per field. Omit order work
     from the calculation allowance. Trust the claimed
     winner. Skip a completed proof miss in repetition.

Run typecheck, the full private suite and unchanged claims
on Node 24.0.0 and 24.14.0. Compare claim stdout with the
agreed pin byte for byte. Run one heavy job at a time.
Keep changes under `typescript/src` and `typescript/test`.
Stop and report any contradiction in the shared contract.
