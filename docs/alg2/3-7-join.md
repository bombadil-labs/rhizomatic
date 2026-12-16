# 3.7 · Which pairs produced the same answer?

**Landed in [PR #299](https://github.com/bombadil-labs/rhizomatic/pull/299) · historical brief** of [Unit 3](../../ALG2.md#unit-3).
One private TypeScript PR. Give the reader every pair behind a
whole-key match as a relation. Let them project it and trace each
contribution to both original rows. Check how large the result
would be before building it.

Use [07 §§1, 3 and 6](../../spec/alg2/07-relations.md),
[01 §1](../../spec/alg2/01-values.md#1-types-and-comparison),
[09 §§1–2](../../spec/alg2/09-programs.md),
[11 §§1–3](../../spec/alg2/11-program-bytes.md) and the immediate
links in [10 §2](../../spec/alg2/10-observations.md#2-what-the-basis-contains).
Work only with supplied relations. A computed pair carries no
new assertion of a relationship.

## Check and run

1. Extend the [3.6 operation interface](3-6-match.md) with exactly
   `["join", [A], [B], E, F]` in memory. Require relation parameters
   Set(R) and Set(S). Either name can occur in both positions.
   Check E on R and F on S. Require identical key types. Share
   the 3.6 checks, expressions, local allowances and failure rules.
   Infer Set({left R, right S}). Check the expanded type including
   both wrappers against 128 levels and 65,536 type nodes even on
   empty. Charge a self join’s declaration once and include its
   row type twice in the result.
2. Reject invalid programs before binding and invalid bindings
   before execution. Check the Set payload node after binding.
   Evaluate each key once per distinct row of its operand, all
   left then all right, even on an empty opposite side. Keep the
   two 3.6 run allowances across evaluation, grouping and lookup.
   Use the same whole-key groups as match, including None keys.
3. Emit every pair exactly once. In ascending left order visit its
   group in right input order. This is already result order under
   chapter 01. Two distinct input position pairs differ in at
   least one whole field. No result sort or deduplication pass is
   needed. Share checked parts and preserve combined node counts
   when another operation reuses the Set or a row.
4. Retain both roles, bindings, typed requests, groups and misses
   as for match. Link each result position to both input positions.
   Make one pair and its two source rows inspectable without
   expanding the other pairs. Preserve both input sets even with
   no result rows. Expose no mutable internal storage. Keep match
   decisions as the rows kept by the chosen mode.

## Bound the output before forming any pair

After indexing, obtain the size from the input rows and groups.
For each right group retain or derive once its count g and the
sum w of expanded payload nodes of its rows. A left row with
payload size a adds g pairs and **g × (1 + a) + w** payload nodes.
Both terms vanish for a miss. Start with the expanded result type
and one Set payload node. Use stored sizes and count shared rows
on each appearance. Stop as soon as the total exceeds 65,536.
Do this before any per-pair loop, pair allocation or allocation
of links sized by the output. Throw ExecutionLimit without partial
answers or links. Give tests a counter for pairs actually formed,
including on a stop. Keep existing counters meaningful.

With m left rows, n right rows and p output pairs, keep the
3.6 comparison bound and O(m+n) additional sizing work. Build
output and links in O(p) additional work and space. Preserve the
3.6 linear storage bound before output. Report evaluations,
comparisons, component visits, group and pair counts, expanded
sizes, copies and work outside counters. Count serialization
separately. A bounded node count still permits large shared Text
and byte strings. Aggregate octet and integer work remains open.

## Evidence for merge

1. Run [§13](../../vectors/alg2/relations.md#13-which-pairs-produced-the-same-answer)
   through the public operations. Check every row, key, group,
   position, schema, projection link and all seven digests. The
   initial join checks 12 expression occurrences and executes 78.
   Its six pairs use 17 type and 95 payload nodes. Follow e2 through
   the projection to both mappings, then to q alone. In the separate
   two-tool case check the exact triples, absent matches and display
   contributors before and after removing n. Repeat with input
   permutations and duplicates. Alter inspected copies and check
   the original runs.
2. Exercise [§§3 and 4](../../vectors/alg2/relations.md#3-connect-two-vocabularies)
   in scope, including the six pairs, three projection groups and
   fifteen constant-key pairs. In §4 the join on run has 8 type
   and 43 payload nodes. The group on w adds no output nodes.
   Cover a self join on different fields, whole tuple keys,
   exact rational near misses, malformed arity, a value operand,
   incompatible keys, crossed row scopes and a wrong or missing
   argument with the other input empty.
3. Join one {flags List(Bool)} row to one {id Time} row on a
   constant. With 65,523 flags the result fits at 65,536 nodes.
   One more stops with zero pairs formed. With two distinct id
   rows, 32,759 flags fit exactly and one more stops. Swap the
   sides and repeat. On success wrap the result in Some and check
   the resulting size stop. Also check reuse of a smaller result
   against a rebuilt equal set.
   Join one id row on the left to two flags rows on the
   right with the same constant key. Use an empty list and a
   list of 65,518 flags. The two pairs fit at 65,536 nodes.
   With 65,519 flags stop before forming either pair. A group
   sized from its first row alone would give 18 in both cases.
4. With 4,096 distinct {id Time} rows per side, join on id.
   Verify all 4,096 links, 20,487 result nodes and at most
   262,144 whole-key comparisons. With a common constant key
   the same inputs imply 16,777,216 pairs. Stop with zero pairs
   formed. Never remove the guard on that large case in a probe.
5. With constant keys and empty inputs use row types of depth
   126 and 127. The first fits and the second stops at check time.
   Self join an empty relation of tuples of 32,766 Bools. The
   result type alone has 65,536 nodes. Checking succeeds. Omit
   the binding for invalid-binding, then supply it and require a
   stop for the extra Set node. One more Bool in the tuple stops
   at check time even though the single declaration fits.
6. Close the 3.6 order gap for match and join. With one row per
   side use equality of the checked Number literals y/1 and 1/y
   for y = 2^8192 as E. Use its negation as F. Either would stop
   on comparison. Require three executed occurrences for E first.
   Repeat with empty left and require four for F. Check that an
   invalid binding wins with zero executions. Exercise a shared
   run allowance across both key expressions and grouping.
7. Show named failures for dropping a second pair, swapping source
   positions in a link, losing a missed key, charging a repeated
   row only once, using the first right row’s size for every row
   in the group and evaluating right keys first. Use small cases
   for size mutations. Use disposable copies, timeouts, bounded
   heaps and at most four workers. Follow branch npm safeguards.
   Run the private check and unchanged 101 claim cases on Node
   24.0.0 and 24.14.0.

Change only `typescript/src` and `typescript/test`. Preserve current
operations. Leave attach, other instructions, new expressions,
program bytes, reads, coverage, corrections and full Basis for
later. No new dependency, command, CI, trial or archive changes.
