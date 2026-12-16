# 3.11 · Which acts did the reader count?

**Landed in [PR #303](https://github.com/bombadil-labs/rhizomatic/pull/303) · historical brief** of [Unit 3](../../ALG2.md#unit-3).
One private TypeScript PR. Count the supplied mapping acts for
the question in [both lab rules](../../vectors/alg2/handoff.md#2-run-each-rule).
Let a second reader find the acts, even when replacing one
changes neither the count nor the positions of its contributors.

Use [07 §§1, 4 and 6](../../spec/alg2/07-relations.md),
[01 §1](../../spec/alg2/01-values.md#1-types-and-comparison),
[09 §§1–2 and 4](../../spec/alg2/09-programs.md),
[11 §§1–3](../../spec/alg2/11-program-bytes.md) and the immediate
links of [10 §2](../../spec/alg2/10-observations.md#2-what-the-basis-contains).
Keep the result and its evidence relative to the supplied sets.

## Check one summary

1. Support exactly `["summarize", [K], [A], E, reducers]` in
   memory. Both operands name relation parameters. Allow one
   parameter in both roles. Require K of named records with
   exactly one field key of type T. Check E once on A's row
   with the [landed expressions](3-4-target-options.md).
   Require result type T exactly. K supplies no current row.
2. Accept zero or more `[name, ["count"]]` pairs in declaration
   order. Each name is Text, possibly empty, distinct and
   different from "key". Infer the Set of records with key of
   type T and a Number for each reducer. Check the schema even
   on empty. Keep declaration order inspectable separately from
   chapter 01 field order. Check names with the same Text rules
   and charged comparisons as record fields. Avoid hashing
   caller strings by content.
3. Preserve [3.5](3-5-filter-project.md#check-and-run-one-operation)
   ownership, single reads per appearance, errors and misuse
   rules. Bad structure or type gives invalid-program. Keep
   earlier-instruction operands, deferred expressions and the
   other five known reducer tags at Unimplemented. Unknown
   reducer tags and wrong count arity give invalid-program.
   A separate checked handle and run as in [3.9](3-9-values.md)
   are fine. Preserve existing APIs. Refresh the operation
   comments that still omit expand.

## Run and follow the links

1. Bind every declared argument once before execution, even on
   empty. Missing or mistyped arguments give invalid-binding.
   Check room for the entire result before evaluating E. Counts
   each take one payload node regardless of group size. A stop
   throws ExecutionLimit with no partial result or links.
2. Evaluate E once for every distinct row of A in input order,
   even for empty K or zero reducers. Use whole typed keys.
   For every request emit exactly one row. Give every count
   field the number of distinct matching A rows, including zero,
   as an exact Number with denominator one and correct widths.
   Multiple names can share that Number. Omit unrequested
   groups. With no reducers return K and keep the groups.
3. Order the result by the whole output row. A reducer name
   can precede key. Preserve the permutation through ordering.
   Retain the operation, bindings, K, A and checked result for
   reuse. From any result position expose the K position and
   its complete group of A positions ascending, including an
   empty group. Expose the key, rows and reducer names via the
   retained handles. Support inspection of one group without
   listing all groups. Share the group across reducers. Return
   fresh link arrays. A position belongs to its set and role.

## Work and local limits

- Keep the [3.6 check allowances](3-6-match.md#work-and-limits)
  including the comparison of E's type with T. Borrow row types
  from declarations. Check 128 levels and 65,536 type nodes.
  With r reducers, the inferred type costs the K type size
  plus r. Check room for r before allocating by that length
  or reading reducer entries. Use O(r log(r+1)) name comparisons.
- For m requests the exact combined size is the K value's
  combined size plus (m+1) × r. Use stored sizes and enforce
  65,536 nodes. Count repeated fields even if they share a
  Number. Keep cached sizes correct on reuse. Keep both fresh
  [run allowances](3-5-filter-project.md#work-and-local-limits)
  across evaluation, grouping, lookup and output ordering.
  Preserve Number guards. Use checked parts directly.
- For n rows of A use O((m+n) log(m+n+1)) whole-key or row
  comparisons outside E, plus O(m+n+mr) other work beyond
  binding, evaluation and the cost of each comparison. Use
  O(m+n+r) positions and references beyond keys, expressions
  and actual output. Avoid repeating a group scan per key or
  reducer. Charge serialization separately. Report executions,
  comparisons, visits, sizes, link counts, copies and unmetered
  costs. Aggregate Text, byte and integer work remains open.

## Evidence for merge

1. Exercise [§17](../../vectors/alg2/relations.md#17-what-does-the-count-include)
   through public calls. Hand translate instructions 27–29,
   substituting relation parameters for earlier results. Use
   the domain built in §15. The grouping expression checks six
   occurrences and runs six per act. Confirm all ten standalone
   lengths and digests, schemas, groups, permutations and later
   traces. Reverse and repeat deliveries. Reuse plans, change
   arguments and inspected copies, check old runs again.
2. Cover §5 and §8 in scope. Test tied counts, a tuple A,
   a self summary, empty A with several requests and a nested
   key differing in its last component. Include distinct names
   ordered differently by UTF-16 and UTF-8. Refuse a positional,
   missing or extra K field, a value operand, an E using a field
   only in K, mismatched key types under empty sets, a bad dead
   arm, malformed reducer entries, duplicate names and "key".
   Check unused and missing bindings, even with zero reducers.
3. With one Boolean key in K and K also serving as A, r = 32,765
   gives 6 + 2r = 65,536 nodes. One more count checks but must
   stop before E runs. A missing binding still wins. A supplied
   reducer length of 65,534 exceeds the type limit even on empty.
   Stop before reading any entry. Separately test count widths
   at 255 and 256 against independently made Numbers. Wrap a
   smaller result and an individual row in Some and compare
   their sizes with equal rebuilt values.
4. Use 4,096 requested Time keys and 4,096 rows grouped by
   distinct Time in reverse key order. With one count require
   12,293 result nodes, all original positions and at most
   262,144 whole comparisons outside E. Repeat with one constant
   grouping key in K. One request gets all positions, the other
   4,095 get none. Test without a timing threshold.
5. For E double a true literal nine times with and(E,E), then
   negate once. With 1,024 distinct A rows and a requested
   false key this spends exactly 1,048,576 executed occurrences.
   Repeat on a shared meter. One extra row stops. Separately
   compare two equal List(Bool) arguments of 1,023 flags and
   double that equality nine times with and. Over two A rows
   the evaluations spend exactly 1,048,576 component visits.
   Request true and require a stop on the next comparison.
6. Show named failures for dropping an empty group, admitting
   an unrequested key, returning rows in K order regardless
   of field names, leaving links in K order after sorting,
   exposing the inverse of the result-to-request positions,
   skipping grouping with no reducers, charging shared counts
   only once and resetting the allowance after E. Run each
   targeted test alone on the unchanged source first. Use
   disposable copies, saved originals, time and heap limits,
   at most four workers and inputs safe even without the tested
   guard. Follow branch npm safeguards. Run the private check
   and unchanged 101 claim cases on Node 24.0.0 and 24.14.0.

Change only `typescript/src` and `typescript/test`. Keep other
reducers, new expressions, source reads, corrections, authority,
program decoding and full Basis for later. No dependency, command,
workflow, service trial or archive changes.
