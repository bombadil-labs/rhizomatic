# 3.5 · Which rows still contribute?

**Landed in [PR #297](https://github.com/bombadil-labs/rhizomatic/pull/297) · historical brief** of [Unit 3](../../ALG2.md#unit-3).
One private TypeScript PR. Apply a checked expression to a supplied
relation. In the [seven-row example](../../vectors/alg2/relations.md#11-same-display-different-contributors)
filtering removes three contributors to "unmapped". A fourth
actually said "unmapped", so the display set stays byte-identical.
Let a reader check that difference.

Use [07 §§1–2 and 6](../../spec/alg2/07-relations.md) for semantics
and costs, [01 §1](../../spec/alg2/01-values.md#1-types-and-comparison)
for order, [09 §§1–2](../../spec/alg2/09-programs.md) and
[11 §§1–3](../../spec/alg2/11-program-bytes.md) for names, operands
and forms. Keep immediate row links as in [10 §2](../../spec/alg2/10-observations.md#2-what-the-basis-contains).
These operations alone provide no source coverage or complete Basis.

## Check and run one operation

1. Given the [3.3 declarations](3-3-row-keys.md) and one operation
   item in memory, check it before seeing any arguments. Support
   `["where", [name], E]` and `["project", [name], E]` with exact
   arity. Resolve name to a relation parameter of type Set(R).
   Check E once with current row R and the same declarations,
   using the [3.4 subset](3-4-target-options.md). Only value
   parameters can occur as expressions. Reject a value used as
   a relation even when its type is Set(R).
2. For where require Bool and infer Set(R). For project require a
   record S, including a tuple or the empty record, and infer Set(S).
   Make the result type inspectable on the reusable checked operation.
   Malformed or mistyped uses give `invalid-program` with no plan.
   Other known instruction tags and earlier-instruction operands
   are outside this interface. Throw Unimplemented for those forms
   and the deferred expressions of 3.4.
3. Bind once per run. Check every parameter, even unused ones, by
   exact type before evaluating any row. No separate row argument.
   Apply the 3.3 rules for `invalid-binding`, API misuse and host
   errors. Read caller fields once per appearance. Keep checked
   handles and results independent of caller storage. A stop throws
   ExecutionLimit with no partial answer or links.
4. Evaluate E once per distinct input row in chapter 01 order.
   Keep each true row for where. For project order by the entire
   result record and coalesce equal rows. Return a checked Set
   Value, usable unchanged as a relation argument of another run.
   Preserve the schema on empty. Use immutable checked parts
   directly, without decoding, reducing, inspecting or rebuilding
   values to bind or compare them.

## Let a second reader inspect the links

Keep the checked operation, bound inputs and result together,
including on empty. Give tests a way to recover each where decision,
even false, and every project contributor grouped by result row.
Use exact rows or zero-based positions in the retained ordered
sets. A position only makes sense with its set and operand.
Expose no live arrays. Sort contributors by input row. Never
choose one representative and drop its other contributors.

Start each call at its own supplied relation. The caller can
retain both results and follow the kept rows back through where.
No claim about the upstream origin of a supplied set. Leave full
program sites, collection histories and portable explanations
to the later work on programs and Basis.

## Work and local limits

- Keep 3.4 checks and meters. Count each declaration once, including
  the input Set type. Borrow R from it. Check the inferred result
  Set including its wrapper against 128 levels and 65,536 type
  nodes, even on empty. Apply the 65,536 combined type and payload
  limit to each constructed row and the final Set. For the latter
  count only distinct output rows, including every occurrence of
  their contents. Do not expand shared data just to count it.
- Give one operation run two independent inclusive allowances,
  each 1,048,576. Count executed expression occurrences across all
  rows and value components visited in comparisons across evaluation,
  ordering and coalescing. Use the existing executed and components
  rules. Stop before the next visit. Fresh allowances on a shared
  meter, cumulative counts. Keep standalone APIs unchanged.
  These guards cover repeated work on shared syntax and values.
  Aggregate Text, byte and integer costs still need attention before
  untrusted input. Keep the Number comparison guard.
- For m supplied rows, use one pass for where and at most
  O(m log(m+1)) whole-row comparisons for project outside E.
  Store O(m) row references and links in addition to expression
  and result storage. Report input and output counts, expanded
  sizes, visits, comparisons, name and binding work, link counts,
  copies and costs outside the counters. Charge serialization
  separately when requested.

## Evidence for merge

1. Use the same checked operations across all [§11 cases](../../vectors/alg2/relations.md#11-same-display-different-contributors).
   Check exact rows, decisions, groups, schemas, bytes and digests.
   With all keys, M runs 84 occurrences over seven rows. Each project
   adds one record constructor per row to E or D, giving 121 or 143
   occurrences respectively. D in its record runs 92 over the four
   kept rows. Trace "unmapped" from kept position 1 to e2 at
   original position 2. Original position 1 is e.
   No new checking on a run. Show input permutation,
   repeated deliveries and changes to inspected copies leave links intact.
2. Cover the [§8 roster filter and static errors](../../vectors/alg2/relations.md#8-static-refusals)
   in scope, including a Text predicate, scalar projection, empty
   input with a wrong schema, missing and extra bindings and a wrong
   unused argument. Distinguish an empty result from one empty record
   using [both digests](../../vectors/alg2/typed-bytes.md#2-two-relations-of-the-empty-record-type).
   Include tuple input and output and exact rational ordering.
   A bad binding wins over a later stopping comparison. A stop on a
   later row returns nothing from earlier rows.
3. Project 4,096 rows with distinct Time IDs and scrambled repeated
   Time values to the value field in a record. Check every group
   and at most 65,536 whole-row comparisons. Filter the same input
   by a constant. Compare binding work on empty and full input.
   Check oversized binding counts before reading entries.
   Filter an empty relation of tuples of 65,533 Bools by literal
   true. Its one declaration costs 65,535 type nodes. Borrowing
   the row type costs no extra declaration nodes. The empty Set
   fits exactly at 65,536 combined nodes.
4. Project a single field holding a List(Bool) parameter from two
   different rows. With 65,529 flags the coalesced Set has 4 type
   nodes and 65,532 payload nodes. One more flag stops the run.
   For a one-field projection of a parameter of depth 126 the Set
   reaches 128 levels. With depth 127 stop during checking.
5. Supply 1,024 distinct one-field Time rows. For where, double
   literal true via `and(E,E)` nine times then negate it. All
   1,024 occurrences run on every row. Separately compare two
   independently built equal List(Bool) parameters of length
   1,023 for equality as the predicate. Each row visits 1,024
   components. Both runs fit exactly. With one extra input row
   each stops with the respective allowance spent. Repeat with
   a shared meter. For project, use just two rows. Double the
   same list equality nine times via conjunction and project it
   as one Bool field. The two evaluations use all 1,048,576
   component visits. Comparing the projected rows must stop.
6. Show named failures for dropping an equal row’s contribution,
   losing false decisions, accepting a value as a relation and
   resetting an allowance per row. Use disposable copies, timeouts,
   bounded heaps and at most four workers. Follow the branch npm
   safeguards. Run the private check and unchanged 101 claim cases
   on Node 24.0.0 and 24.14.0.

Change only `typescript/src` and `typescript/test`. No new dependency,
command, expression form, other instruction, program codec, read,
trial, archive or dispatch change.
