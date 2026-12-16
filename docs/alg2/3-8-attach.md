# 3.8 · Is the mapping unique?

**Landed in [PR #300](https://github.com/bombadil-labs/rhizomatic/pull/300) · historical brief** of [Unit 3](../../ALG2.md#unit-3).
One private TypeScript PR. A reader asks for at most one mapping
per tool row. Preserve every tool row on success. Show why a
lookup for a unique key can succeed where a lookup for a unique
mapping refuses.

Use [07 §§1, 3 and 6](../../spec/alg2/07-relations.md),
[01 §1](../../spec/alg2/01-values.md#1-types-and-comparison),
[09 §§1–2 and 4](../../spec/alg2/09-programs.md),
[11 §§1–3](../../spec/alg2/11-program-bytes.md) and the outcomes
and immediate links in [10 §§1–2](../../spec/alg2/10-observations.md).

## Check one operation

Extend the [3.7 interface](3-7-join.md) with exactly
`["attach", [A], [B], E, F]` in memory. Use the same relation
parameters Set(R) and Set(S), row scopes, identical key types,
static allowances and binding rules as join. Infer
Set({left R, right Option(S)}). Include the extra Option in
depth and expanded size even on empty inputs. Count one
declaration and both row appearances on a self attachment.

Preserve the existing operations, deferred forms and misuse
rules. Check before binding. Bind before execution, including
when one side is empty. An omitted relation gives invalid-binding.
A local stop throws ExecutionLimit. Neither supplies a missing row.

## Decide uniqueness, then form rows

1. After binding check room for the result type and Set payload
   node. Use [3.6’s key work](3-6-match.md#work-and-limits).
   Evaluate once per distinct row, all left then all right even
   on an empty opposite side. Index the complete right groups.
   Compare whole keys, including None. Keep both run allowances
   across evaluation, grouping and lookup.
2. Look up requests in left order. Refuse the whole operation
   at the first requested group with two or more distinct right
   rows. A limit reached before or during that lookup still stops.
   Ignore ambiguity in unrequested groups.
   Return only `{ok: false, reason: "ambiguous"}` at
   this private boundary. No run, partial rows, offending key or
   links accompany it. The enclosing instruction will supply the
   site when programs arrive. Repeated requests for one singleton
   are fine. Repeated delivery of one identical row is still one
   row after Set construction.
3. On success emit one row per left position in order. A miss
   gives None and a singleton gives Some of the whole right row.
   Size the output rows only after every request has passed
   the uniqueness check. Check the 65,536-node bound before forming any
   of them. This local order lets a later ambiguous group refuse
   even if earlier rows alone would exceed the result limit.
   Count the type and Set node once. For left and right payload sizes
   `a` and `b`, add `2 + a` for a miss or `2 + a + b` for a hit.
   Count shared rows on each appearance. Preserve sizes
   of the result, rows and Option values when reused.
4. Retain the checked operation, bindings, both roles and inputs,
   typed requests, groups, misses and result. Make each result
   position traceable to the left position and its right position
   or explicit miss, without copying other links. Keep right
   positions distinct from group ids. Preserve the typed key and
   right relation even on a miss. Return copies for inspection
   and let another operation use the checked Set directly.

Keep the [3.6 comparison and storage bounds](3-6-match.md#work-and-limits).
After lookup use stored sizes and linear work in the left row count.
Do not form a join to check uniqueness. Expose a count of
attachment rows actually formed, including on a stop. Keep the
join pair counter specific to join. Report key evaluations,
comparisons, component visits, sizes, copies, serialization and
costs outside counters. Aggregate Text, byte and integer work
remains open.

## Evidence for merge

1. Check [§14](../../vectors/alg2/relations.md#14-is-the-mapping-unique)
   through public operations. Verify schemas, all six attachment
   digests and the right projection digest. Trace the shared None
   to three different keys and Some(q) to both contributors.
   Check every right position and miss, the projection to keys
   and the projection back to tools. With n, p, q the result has 18 type and 97
   payload nodes. The keys execute 76 occurrences. Check reverse
   and repeated delivery. Alter inspected copies. Reuse one
   checked operation across refusal and success in both directions.
2. Include the [§4 cases](../../vectors/alg2/relations.md#4-membership-unique-lookup-and-pairs).
   Distinguish two pointer rows by position, then project it
   away and follow both contributors. Test an empty right record
   under Some against a miss under the same schema. Check a self
   attachment with separate roles. Refuse bad arity, a value
   operand, crossed scopes and unlike key types. A missing or
   mistyped binding wins with zero executions. Exercise left-first
   evaluation, empty sides and shared allowances as in 3.7.
   With 1,023 distinct left ids and two distinct right ids use
   one List(Bool) value parameter of 1,023 flags as both keys.
   The first lookup must give ambiguous. Looking up all requests
   before checking uniqueness would exhaust the component allowance
   with the 3.7 index. Require zero rows formed.
3. On a constant key attach one {id Time} to one {flags List(Bool)}
   with f flags. Nine nodes precede the rows and one hit adds
   6 + f. At 65,521 flags the result fits exactly. One more stops
   with zero formed. With two ids and one shared flags row,
   32,757 flags fit and 32,758 stop. Swap the schemas and use
   no id rows. A missed flags row fits at 65,523 flags and stops
   at 65,524. Check reuse against independently rebuilt values.
   Also request a large singleton twice followed by an ambiguous
   key. Require ambiguous with zero rows formed even if the
   first two attachments alone would exceed the size bound.
   For example, use left ids 0, 1 and 2, with the first two
   requesting key false and the last requesting true. Supply
   right rows with a Bool key and a flags list. Give false one
   list of 33,000 flags and true two lists of lengths 0 and 1.
4. Empty inputs with row depths 126 left and 125 right check.
   Increase either by one and stop while checking. Self attach
   empty inputs of tuples of 32,765 Bools on a constant. Type
   and Set payload together reach 65,536. One more Bool stops
   at check time. Separately declare two such relations with
   widths 32,765 and 32,766. The type alone fits at 65,536.
   Omit one binding for invalid-binding, then supply one row on
   each side and require a stop with zero executed occurrences.
   The two singleton inputs fit at 65,534 and 65,536 nodes.
5. Attach 4,096 distinct {id Time} rows per side on id. Check
   every link and 24,584 result nodes within 262,144 whole-key
   comparisons. The same inputs on a constant give ambiguous
   with zero rows formed. Also test a last-position ambiguity
   after both a miss and a singleton. Neither survives.
6. Show named failures for choosing the first of two matches,
   refusing an unrequested group, dropping misses, confusing a
   group id with a right position, charging a repeated right row
   only once and emitting before the last ambiguity check.
   Use disposable copies, timeouts, bounded heaps and up to four
   workers. Use small outputs for size mutations. Follow branch
   npm safeguards. Run the private check and unchanged 101 claim
   cases on Node 24.0.0 and 24.14.0.

Change only `typescript/src` and `typescript/test`. Leave other
instructions, new expressions, program execution and sites,
source coverage, corrections and full Basis for later. No new
dependency, command, workflow, service trial or archive edits.
