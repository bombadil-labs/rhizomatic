# 3.14 · Which readings did the mean count?

**Landed in [PR #306](https://github.com/bombadil-labs/rhizomatic/pull/306) · historical brief** of [Unit 3](../../ALG2.md#unit-3).
One private TypeScript PR. Answer the mean question in
[pressure test 12](../../spec/alg2/pressure-tests.md#12-can-two-labs-disagree-by-less-than-a-rounding-error).
Let a reader follow a mean back through a projection that
merged two readings into one term. Distinguish an empty group,
a zero sum and a key the reader never requested.

Use [01 §1](../../spec/alg2/01-values.md#1-types-and-comparison),
[05 §2](../../spec/alg2/05-typed-bytes.md#2-schema-and-payload),
[07 §§1, 4 and 6](../../spec/alg2/07-relations.md),
[09 §§1–2 and 4](../../spec/alg2/09-programs.md),
[10 §2](../../spec/alg2/10-observations.md#2-what-the-basis-contains),
[11 §§2–3](../../spec/alg2/11-program-bytes.md)
and [§20](../../vectors/alg2/relations.md#20-which-readings-did-the-mean-count).

## Extend the checked summary

1. Keep [3.11](3-11-count.md) APIs, grouping, count, name
   rules and ownership. Mix any number of count, ["sum", V]
   and ["mean", V] reducers. Each V must give Number on A's
   row. Both new reducers give Option(Number). Check every
   V, including on empty inputs. Only A supplies the current
   row. No reducer can read another reducer's output. Wrong
   arity, type or scope gives invalid-program. Keep collect,
   list, first and deferred expressions at Unimplemented.
   Update the old deferred tests and checkExpression comment.
2. Check the grouping expression E, then reducer entries in
   declaration order. Give each expression a fresh local scope.
   Share the 65,536 supplied type nodes, 65,536 expression
   occurrences and 1,048,576 structural type visits across
   the entire check. Keep the key comparison charged. As for
   arithmetic, testing the Number tag alone needs no structural
   visit. Borrow A's row type. Preserve the 128-level limits.
3. Bind all arguments before any work on groups. A fault gives
   invalid-binding. Keep the operation, bindings, K, A, result,
   typed keys and links of 3.11. Keep SummaryLinks and reducers()
   unchanged, and expose each corresponding tag in declaration
   order as a fresh array on both CheckedSummary and SummaryRun.
   Preserve the result-to-request permutation through whole-row
   sorting. For each result row its one complete group explains
   all its numeric fields. Return fresh inspection arrays.

## Execution and local cost

The following evaluation order and charges belong to this
witness. They determine where a host limit can stop the run.

- Let m and n be the sizes of K and A. Of r reducers, q are
  sum or mean. The result type costs K's type plus r+q nodes.
  Check room for at least r before allocating by the length or
  reading entries. For each entry in declaration order, check
  its shape, Text name, tag and arity first. For sum or mean,
  add one node for Option and stop above 65,536 before checking V.
- After binding, check the minimum result size before E runs.
  It is K's combined size plus r+q type nodes and m×r payload
  nodes. Evaluate E once per A row in whole-row order even
  with no requests. Group and look up as in 3.11. With h
  nonempty requests add h×q for the Number inside each Some.
  Check that exact total before any reducer expression runs.
  Enforce 65,536 nodes including every repeated appearance.
- Visit requests in K order, then reducers in declaration
  order. For each numeric reducer visit its group in ascending
  A position. Evaluate V once per group row. Use the first
  Number as the running sum. Add each later term immediately,
  reducing after every addition. For mean divide the completed
  sum by the exact group count, even for one row. Return Some
  of the result, including Some(0). On empty return None with
  no term or arithmetic. Skip V on all unrequested rows.
- Use one fresh [3.13 allowance](3-13-sensors.md#local-allowance)
  across E, every V, the additions and the final divisions.
  Charge each reducer separately even when two use the same
  expression. Retain charges on a stop. Use the actual reduced
  widths in subsequent work. Implicit additions and divisions
  spend arithmetic units only. Count executed occurrences for
  E and V as usual. Keep the step and comparison allowances
  shared across the run, including output ordering. A stop
  throws ExecutionLimit and returns no result or links.
- With s participating A rows, expect s×q term evaluations,
  (s−h)×q additions and h divisions per mean field. Reuse the
  grouping index. Beyond evaluation, arithmetic and comparison
  costs, allow O(m+n+r+m×r+s×q) work and O(m+n+r) references
  beyond values and actual output. Keep 3.11 comparison bounds.
  Avoid materializing a table of terms for every reducer and
  row. Cache correct row, Option and Set sizes for reuse.
  Report costs outside the meters, including integer storage,
  inspection and serialization. Total Text, byte and comparison
  costs remain open.

## Evidence for merge

1. Reproduce [§20](../../vectors/alg2/relations.md#20-which-readings-did-the-mean-count)
   through public operations, including both [§19](../../vectors/alg2/relations.md#19-are-the-sensors-within-tolerance)
   paths from the readings. Check seven lengths and digests,
   every group, both traces and the mixed expressions. For the
   six readings the summary alone checks five occurrences
   and runs 30. Require 2,046 arithmetic units. For five
   ratios run 25 and spend 2,022. Repeat and reverse deliveries.
   Change bindings and inspected copies and recheck old runs.
   Wrap a nonempty result row, a Some field and the result
   Set in Some. Compare constructedNodes with the counts for
   independently rebuilt values. Check both tag arrays.
2. Cover [§§5 and 8](../../vectors/alg2/relations.md#5-preserve-an-empty-group-and-resolve-ties)
   in scope. Refuse sum of Text, mean of Time or an unopened
   quotient, a bad dead arm, a leaked binder, duplicate names
   across tags and attempts to read a sibling field. Show that
   an over-budget term only on an unrequested row never runs.
   At check time put an invalid reducer before a deferred one,
   then reverse them. At run time give two reducers different
   stopping costs. In each case the first failure in declaration
   order wins even when its name sorts last. Check that omitting
   either K or A fails binding before execution.
   One literal grouping key and a sum expression made
   by doubling a Number literal 15 times with add use 65,536
   checked occurrences. A further mean of a literal must stop
   during checking. Do not run the doubled expression.
3. With one List(Bool) key of f flags, K has f+7 combined
   nodes. Use one sum of a literal and one A row. A hit fits
   at f = 65,525. At 65,526 a miss fits and a hit stops after
   grouping with no V executed. At 65,527 stop before E.
   Separately use an empty K in both roles, grouping on
   row.key with count, sum and mean of constants. A tuple key
   of 65,528 Bools gives a 65,536-node result type. It checks
   and stops on the Set payload. One fewer Bool runs and
   one more stops at check time. With 65,531 Bools and two
   entries, ["sum"] as the first reducer gives invalid-program.
   A two-item sum there stops on the Option node with zero
   reads of V or the second entry.
4. Take F and G as the two fitting add operands in
   [3.13 evidence 3](3-13-sensors.md#evidence-for-merge).
   Assign ascending IDs ahead of the Number field in A.
   For [F,G] sum fits with exactly 1,048,576 spent and mean
   stops on division. [F,G,−G] stops on the second addition.
   [G,−G,F] sums to F and costs 721,662. Check both orders of
   delivery. Use a grouping expression spending one or more
   units to make the formerly fitting sum stop. Repeat the
   fit on the same meter. Check a one-row group with mean(0)
   spending six units, and a one-row mean stopping on division
   when E leaves too few units.
   Run two sum reducers on [G,−G,F] and one sum across two
   requested [G,−G,F] groups. Both must stop on the second
   sum with 721,662 retained. Finally widen G's numerator
   from 252 to 253 octets to get G′. For [F,G′,−G] stop on
   the first addition before evaluating V on the last row.
5. For E double true nine times with and. With one requested
   true key and sum of a literal, 1,024 distinct A rows spend
   exactly 1,048,576 executed occurrences. One extra row stops.
   Check 4,096 distinct requested Time keys and 4,096 rows of
   distinct IDs with one unit each, using count, sum and mean.
   Group once by the corresponding Time and once under one
   requested constant. Check links and at most 262,144 whole
   comparisons outside expressions in each run. The results
   cost 28,681 and 20,491 nodes respectively.
6. Show named failures for deduplicating equal terms, returning
   Some(0) on empty, dividing by the whole input size, swapping
   two reducer expressions, using field order for execution,
   ignoring the Some payload in sizing, running unrequested
   terms, skipping division on a one-row mean, and resetting
   the allowance before the final division, between reducers
   or between requests.
   Use disposable copies and saved originals, one small named
   test per mutation after passing it alone on unchanged source.
   Keep inputs safe without guards. Use time and heap limits,
   core dumps off and at most four workers. Follow branch npm
   safeguards. Run the private check and unchanged 101 claims
   on Node 24.0.0 and 24.14.0.

Change only `typescript/src` and `typescript/test`. Leave other
reducers, orders, collection constructors, source reads, program
bytes and full Basis open. No dependency, command, workflow,
service trial or archive changes.
