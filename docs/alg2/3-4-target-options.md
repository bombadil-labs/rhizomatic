# 3.4 · Did the mapping miss, or did the tool return a Bool?

**Landed in [PR #296](https://github.com/bombadil-labs/rhizomatic/pull/296) · historical brief** of [Unit 3](../../ALG2.md#unit-3).
One private TypeScript PR. A reader uses the same checked rule
on rows from a tool that returns a Target. Keep a missing mapping,
a match without Text and a match with Text distinct. Pass the
[worked decisions and scope cases](../../vectors/alg2/relations.md#10-did-the-row-match-and-was-the-result-text)
without building any tool vocabulary into the witness.

Extend [3.3](3-3-row-keys.md) in memory. Use [07 §1](../../spec/alg2/07-relations.md#1-relations-and-expressions)
for meaning, [09 §1](../../spec/alg2/09-programs.md#1-what-can-run)
and [11 §2](../../spec/alg2/11-program-bytes.md#2-expressions)
for names and syntax, and [05 §2](../../spec/alg2/05-typed-bytes.md#2-schema-and-payload)
for the exact types and result pairs. No change to the language or wire format.

## Add seven forms

Use the existing check, result type and run operations. Keep exact
array arities, checked literals and 3.1 types. Reject malformed
or ill-typed uses with `invalid-program` before supplying a row.

- `["inject", tag, E]` requires E of the corresponding scalar type.
  Return a Target. Use a fixed integer code 0 through 9. Apply
  the same integer spelling rule as for tuple positions.
- `["is", tag, E]` and `["extract", tag, E]` require a Target.
  Test the variant to give Bool. Extract to give Option(T) of
  the requested scalar type, Some(payload) on a match and None
  on a miss. Preserve the tag distinction even for equal octets.
  Testing a tag never changes the static type of E.
- `["none", T]` takes a 3.1 type description. `["some", E]`
  takes an expression of type T. Both give Option(T), including
  when T is itself an Option.
- `["case", E, F, name, G]` requires Option(T) for E. Check
  both arms for identical result types even if E is constant.
  Evaluate E once, then F on None or G on Some. Bind the
  payload of type T only in G. Never test its truthiness.
- `["local", name]` refers to an enclosing Some binding. Use
  nonempty Text names with exact equality. Reject shadowing
  of any parameter, including an unused relation, or of any
  enclosing active binder. Allow disjoint reuse and field
  names. Keep parameter and local references distinct.
  Checking against all slot, import and instruction names,
  including later ones, belongs to whole-program checking.

Resolve names during checking. A scan of the active binders
bounded by expression depth is fine. Charge name comparisons.
Keep 3.3 ownership, misuse, binding and host-error behavior.
Read each caller field once per appearance. Runs share no local
state. Reuse checked payloads and canonical sizes. Wrapping a
value or taking its payload needs no traversal, copy of its
contents or Number reduction. Expose no live storage.

## Bound checking

Keep the [3.3 limits](3-3-row-keys.md#work-and-local-limits).
Count each supplied T in `none` together with the current row type
and parameter declarations against the same 65,536 expanded
type nodes per check, including repeated appearances. Report
all these nodes in `declarationNodes`. Include the Option
wrapper in the inferred type. Check inferred
depth and size in every arm and constructed size on the chosen
path. A tag, type argument or binder adds no expression occurrence.

Give each call of `checkExpression` a fresh allowance of 1,048,576
type-node visits for structural equality across the whole check.
Use the existing `typeChecks` counting rule. Count a root even
on identity, then each visited child. Include comparisons of
case arms. Reading a scalar tag or checking the outer constructor
alone spends no structural visits. Stop before visit 1,048,577
with `ExecutionLimit`, no plan and no semantic outcome. Keep
counters cumulative on a shared meter. Nested calls get their own allowances. Leave
ordinary value operations and run-time binding checks alone.
This local guard bounds one measured cost. Report remaining
costs, including aggregate Text work and repeated run-time
comparisons. No overall byte or elapsed-time guarantee.

## Evidence for merge

1. Use the [127 and 63 octets](../../vectors/alg2/typed-bytes.md#7-whole-mapping-keys)
   and {m} with the same checked rules. Check every §10 result,
   exact pair, display and invalid edit. Reverse visits. M checks
   12 occurrences, E checks 19 and D checks 25. On a hit E runs
   18 and D runs 22. On a miss they run 14 and 16. No rechecking.
2. Inject each of the ten variants. Test and extract each one
   against all ten tags. Include false, empty Text, matching
   Entity, Key and Ref octets and the [3.3](3-3-row-keys.md) Number
   limits. Inject and extract an already checked x/(x+1) with
   x = 2^8184 and verify no extra reduction. Reject wrong tags,
   types, arities, implicit unwrapping and access through a tag test.
   Compare injected Targets to constructed and decoded Targets.
   Use `case` on the supplied ticket.area of t and u to distinguish
   None from Some("").
3. Exercise nested locals of equal and different types, including
   outer references from both inner arms, sibling reuse, a name
   shared with a field, invalid names, parameter collisions and
   unbound references. Read the outer binding again after the
   inner case returns. Vary bindings between runs. Cover mutation
   after checking, cycles, getters and host errors. Put the
   stopping Number comparison from 3.3 in either arm. Only the
   chosen arm runs. A bad binding wins before execution.
4. Check the 128-level boundary using Option types. Double
   `eq(none(T),none(T))` seven times via shared `and(E,E)` for
   T a tuple of 255 Bools. The 256 supplied types use 65,536
   nodes and fit. One unused Bool parameter stops the check.
   Wrapping a List(Bool) parameter of length 65,531 in Some or
   a one-item tuple costs 3 type and 65,533 payload nodes.
   One more element stops either run. Refuse an excessive binding
   count with zero entry reads. For T a tuple of 65,533 Bools,
   `none(T)` runs at exactly 65,536 nodes. With 65,534 Bools
   the type still fits but constructing the value stops.
5. Declare p and q separately as tuples of 1,023 Bools each.
   Double `eq(param(p),param(q))` ten times via shared `and(E,E)`.
   The 4,095 occurrences fit. The 1,024 equalities spend exactly
   1,048,576 visits. Append via `and` one equality of Bool literals
   or, separately, `case(none(Bool),true,"x",local("x"))`.
   Each stops with exactly that much spent. Repeat the fitting
   check with the same meter.
6. Show named failures for losing Some(false), choosing the
   wrong enclosing binder, skipping a constant’s unchosen arm
   during checking and resetting the visit allowance per equality.
   Use disposable copies, timeouts, bounded heaps and at most
   four workers. Follow the branch npm safeguards. Run the
   private check and unchanged 101 claim cases on Node 24.0.0
   and 24.14.0.

Change only `typescript/src` and `typescript/test`. Keep remaining
expression forms deferred, including scalar component access,
collection construction, arithmetic, prefix and Occurrence
formation. No new dependencies, commands, relation instructions,
program bytes, reads, dispatch, trial or archive changes.
