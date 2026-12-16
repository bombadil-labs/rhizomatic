# 3.6 · Which mappings still support a match?

**Landed in [PR #298](https://github.com/bombadil-labs/rhizomatic/pull/298) · historical brief** of [Unit 3](../../ALG2.md#unit-3).
One private TypeScript PR. A reader has two supplied relations with
different schemas. Select the tool rows with a mapping, or those
without one. Let a second reader find every matching mapping even
when removing one leaves both answers unchanged.

Use [07 §§1, 3 and 6](../../spec/alg2/07-relations.md) for behavior
and work, [01 §1](../../spec/alg2/01-values.md#1-types-and-comparison)
for order, [09 §§1–2](../../spec/alg2/09-programs.md) and
[11 §§1–3](../../spec/alg2/11-program-bytes.md) for operands and
forms, and [10 §2](../../spec/alg2/10-observations.md#2-what-the-basis-contains)
for the immediate links. The supplied rows establish no source
coverage or upstream history.

## Check and run

1. Extend the [3.5 operation interface](3-5-filter-project.md) with
   `["match", [A], [B], E, F, mode]` in memory. Require exact arity
   and mode "present" or "absent". Resolve both operands to declared
   relations Set(R) and Set(S). Allow the same parameter in both
   positions. Check E with row R and F with row S. Neither sees the
   other row or its local bindings. Both see the value parameters.
   Use the 3.4 expressions. Require identical key types, including
   under empty containers. Infer Set(R) for either mode.
2. Check before binding. Apply 3.5’s rules for invalid-program,
   deferred forms, misuse and host errors. Read each caller field
   once per appearance. Bind all arguments once, even on empty.
   Missing or mistyped arguments give invalid-binding before any
   execution. Reuse a checked operation with different inputs.
3. In this private evaluator compute E once per distinct left row
   then F once per distinct right row, each in whole-row order,
   including when the opposite relation is empty. Compare the
   entire typed keys. Keep the left row exactly once for present
   when at least one right row matches, or for absent when none
   does. Preserve left order and schema. Return a checked Set
   usable unchanged in another operation. A local stop throws
   ExecutionLimit with no partial result or links.

## Evidence a reader can inspect

Retain the checked operation, bindings, both operand roles and
input sets, mode and result. For every left row expose its typed
key, complete group of right rows in right input order, and
decision, even for rows dropped by the mode. Preserve misses and
the link from each output position to its left input. Keep roles
distinct on a self match. Each position belongs to its retained
set. Expose no mutable internal storage.

Share a group between requests for the same key. Allow inspection
of one group without enumerating pairs for every request. Give
tests a way to count group references and stored right positions.
Count all retained right positions, including any in unrequested
groups. Keep unrequested groups out of the list of requests.
In §4 no left row asks for the group containing g and h.
A shared empty list alone cannot identify the key that missed.

## Work and limits

- Borrow both row types from declarations. Use one check allowance
  across E and F for the 65,536 supplied type nodes, 65,536 expression
  occurrences and 1,048,576 structural type visits, including the
  final key type comparison. Keep the existing per-tree depth and
  inferred type limits. Count each declaration once even on a self
  match. Preserve existing APIs and their costs.
- Each run has the two [3.5 allowances](3-5-filter-project.md#work-and-local-limits).
  Share them across both sides and all grouping and lookup work.
  Keep the Number guards and the combined node limit per constructed
  value and result. Use checked parts directly. Never serialize
  a key to compare it. Charge requested serialization separately.
- With m left rows and n right rows take at most O((m+n) log(m+n+1))
  whole-key comparisons outside the expressions. Use O(m+n) references
  and positions in addition to expression, key and result storage.
  No pair matrix or scan of the right input per left row. Report
  key evaluations, comparisons, component visits, group and link
  sizes, binding work, copies and costs outside the meters. Aggregate
  Text, byte and integer costs remain open before untrusted programs.

## Evidence for merge

1. Run [§12](../../vectors/alg2/relations.md#12-which-mappings-still-support-a-match)
   in both modes across every change. Check exact keys, groups,
   decisions, positions, schemas, lengths and all seven digests.
   E has ten occurrences and F has two. Check twelve once per
   mode. Execute 78 initially, 76 without m, 74 without m and q,
   70 with no mappings and 8 with no tools and all four mappings.
   Trace e2 to both mappings, then q alone, then the empty group.
   Resolve positions to actual rows for s and t after removing m
   and for e and e2 after replacing m with m2 in the initial set.
   Reuse a result in a projection.
   Check reordered deliveries, repetitions and changed inspection
   copies. Show the present and absent partitions for §§3 and 4.
2. Exercise the [§8 roster and refusals](../../vectors/alg2/relations.md#8-static-refusals) in scope.
   Try each operand as a value, wrong modes and arities, a field
   from the other side, a Ref against Option(Ref), and different
   nested types on empty inputs. Omit each operand with the other
   empty. Check a wrong unused binding before a stopping key.
   Cover a self match with different field selectors, whole tuple
   rows, an empty record key, nested sets and exact rational keys
   that collide as floating point.
3. Match 4,096 distinct Time ids on each side with keys in opposite
   orders. Check every group and at most 262,144 whole-key comparisons.
   Then use a single common constant key. Keep all 4,096 left rows
   with one shared group holding 4,096 right positions. Inspect that
   group and every left reference without expanding 16,777,216 pairs.
4. Supply 512 distinct Time rows per side. For each key double
   literal true nine times with and(E,E), then negate. The run
   fits at 1,048,576 executed occurrences. One more right row stops
   there. Separately use two equal List(Bool) parameters of length
   1,023. Double their equality nine times with and on each side,
   one row each. The evaluations together spend 1,048,576 components.
   Comparing the two keys must stop. Repeat on a shared meter.
   For a separate static check declare p and q as separate tuples
   of 1,023 Bools each. On each side double their equality nine
   times with and. The two checks together use 1,048,576 structural
   visits. Comparing the two Bool key types must stop there.
5. Close the 3.5 review gaps. In where compare two Some(List(Bool))
   parameters with 1,022 flags each. 1,024 rows fit exactly at
   1,048,576 components and one more stops. Wrap a reused where
   result and a reused project result in some. Compare constructed
   node counts with independently rebuilt equal sets. Mutate copies
   of both decisions and kept and check fresh inspection. Correct
   the filter test comment that counts four nodes as three.
6. Show named failures for dropping a second witness, reversing
   absent, treating the missing right binding as empty, resetting
   an allowance between sides and scanning all right rows per left
   row. Use disposable copies, timeouts, bounded heaps and at most
   four workers. Follow branch npm safeguards. Run the private check
   and unchanged 101 claim cases on Node 24.0.0 and 24.14.0.

Change only `typescript/src` and `typescript/test`. Leave join,
attach, other instructions, new expressions, program bytes, source
reads and complete Basis for later. No dependency, command, CI,
trial, archive or dispatch changes.
