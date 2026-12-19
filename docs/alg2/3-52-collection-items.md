# 3.52 · Which side supplied the verdict?

**Landed in [PR #364](https://github.com/bombadil-labs/rhizomatic/pull/364) · historical brief** for [Unit 3](../../ALG2.md#unit-3).
One private TypeScript PR by Opus 5.5.

A pair of mappings says ship twice. Why is there one ship
in its Set? Two pairs disagree in opposite orders. Why do
they share a result row? Can a reader follow both blocks
to the same signed verdict after the tools go offline?

Start with [Replay §§28–29](../../vectors/alg2/replay.md#28-which-side-supplied-the-verdict),
[program bytes §4](../../vectors/alg2/program-bytes.md#4-syntax-distinctions),
[relations §§15–16 and 21](../../vectors/alg2/relations.md)
and [two tools](../../vectors/alg2/two-tools.md).
Read [01 §1](../../spec/alg2/01-values.md),
[05](../../spec/alg2/05-typed-bytes.md),
[07 §§1–4 and 6](../../spec/alg2/07-relations.md),
[08](../../spec/alg2/08-discovery.md),
[09](../../spec/alg2/09-programs.md),
[10 §§1–3](../../spec/alg2/10-observations.md),
[11 §§1–4 and 6](../../spec/alg2/11-program-bytes.md)
and the item contracts [12](../../spec/alg2/12-result-bytes.md),
[13](../../spec/alg2/13-invocations.md),
[14](../../spec/alg2/14-basis.md) and
[15](../../spec/alg2/15-replay.md).

## Two expressions

1. Admit `["list", T, items]` and `["set", T, items]` wherever
   an ordinary expression is allowed, including attached
   expressions of correction rules. Keep the existing list
   reducer, literal payloads and relation operands distinct.
   Leave the other deferred forms at their earlier local stops.
   Keep earlier APIs and replace superseded stops with controls.
2. Use the type syntax of `none` on each path. Check arity,
   T, then the items array. Check room for its length in
   the remaining occurrence allowance before allocating by
   it or reading entries. Check each entry from left to right
   against T by full type equality, stopping at the first
   fault. Check the inferred collection type including its
   wrapper, even on empty. Keep a rule’s syntax and endpoint
   pass ahead of typing. Read the type in that pass once.
   Check all arms and idle instructions. Preserve sites,
   import prefixes, binder scope, access to the current row
   and the restrictions on forms inside rule arguments.
3. Keep every syntactic occurrence, even two references to
   the same host syntax. Read caller fields once per
   appearance. Preserve program expression spans with the
   items in written order. In the tree the jth expression
   sits at [2,j] relative to its constructor. Keep these
   children visible to parameter demand, sparse checking,
   endpoint resolution and site numbering. A parameter
   used only in a skipped item branch still belongs to
   the Basis of a demanded instruction.
4. Evaluate each reached item once, left to right, before
   any Set ordering. Use existing branch and rule-site
   behavior. Keep List positions exactly. Order Set results
   by chapter 01 and coalesce equals. No re-evaluation in
   comparison. Keep a typed empty List or Set. A literal
   duplicate Set element is still invalid. Use one evaluator
   on supplied rows, programs, conditional Basis calculation
   and offline verification.

## Follow the item

From a successful project or expand operation and input
position, let a reader recover the constructors reached in
that expression on that input. This is local inspection.
It works both on execution and from the calculated Basis.
Identify each site unambiguously in the checked expression,
including nested sites and identical siblings. Distinguish
an evaluated empty constructor from one in an unchosen arm.

- For each such site expose the kind and resulting collection,
  the result element position per written item and the ascending
  item positions per result element. On a List both links are
  the position itself. Use zero-based positions. Keep the
  item expressions identifiable even when results are equal.
- The existing projection links give every contributing
  input row. Compose the two steps. Through an expansion
  use the original input and local position or Set element.
  Follow fields, selected value arms, copies, call arguments
  and returned ports under 10 §2. Keep the choice input
  separate. An unrelated equal value contributes nothing.
  Stop at a supplied argument with no producer.
- The witness may save the local links or derive them from
  the checked tree and bound inputs on request. If deriving,
  use one bounded evaluation of just the selected input
  with a fresh meter or a caller-supplied meter and fresh
  allowances. Read no host tables, stores or original syntax.
  No rerun of the relation or the program. Once prepared,
  open a position in constant work plus the data returned.
  Keep handles sealed. Reject a forged or proxied run or a
  wrong operation kind with TypeError and bad positions with
  RangeError. Return fresh copies of position arrays.
- This slice adds item inspection to project and expand only.
  For values rows, where predicates, relational keys, summary
  grouping, reducer values and order terms, rule expressions
  and call argument expressions, evidence 4 checks values,
  bytes and existing demand and work rules. Follow copies
  through existing call links. Direct item inspection at
  these other producers remains on the [roadmap](../../ALG2.md#unit-3).
  Keep the dependencies of 10 §2 derivable from checked
  expressions and bound inputs. No general graph query API,
  path enumeration or new wire data. A calculation explains
  the reported inputs. Verification independently establishes
  the evidence and repeats the program.

## Local costs

- Keep [3.3](3-3-row-keys.md#work-and-local-limits) and
  [3.4](3-4-target-options.md#bound-checking). Each supplied
  T shares the 65,536 expanded declaration nodes with the
  other types of the check. Include the wrapper in inferred
  size and depth. Charge the ordinary structural visits for
  each item type check. Keep the 128-level limits and
  65,536 expression occurrences per check. Count the
  constructor and each child occurrence, with no extra
  occurrence for T or the items array.
- Count type plus payload against 65,536 expanded nodes
  per constructed value. Include every copy on a List.
  Add each item's payload immediately after it runs and
  stop on excess before the next. For a Set check each
  item's own construction as usual, then charge the
  collection for distinct elements only. Thousands of
  copies of one value may fit. Use stored counts, including
  repeated subtrees, without expanding shared input.
- Share existing step, comparison and arithmetic allowances
  with the enclosing operation or rule. Keep their scope
  across rows and rule pairs. Where no comparison allowance
  exists, give Set construction one inclusive 1,048,576
  component allowance per root expression evaluation, shared
  by all its constructors. This includes one runExpression
  call or evaluation of one value argument at a call site.
  Keep prior limits on other work. Stop before the crossing
  visit. Preserve the Number guard and charges on interruption.
  A local stop throws ExecutionLimit with no partial result.
- For n items take O(n) references and links and O(n) work
  outside item evaluation for a List. For a Set merge
  contiguous halves of sizes floor(n/2) and ceil(n/2).
  Combine equal heads in the merge, preserving both groups
  of item positions in written order. Each comparison
  advances at least one head. Use no separate equality pass.
  For n > 0 and h = ceil(log₂ n) this takes at most
  n×h − 2ʰ + 1 whole-element comparisons. Empty takes zero.
  Charge actual components, octets and integer work as
  elsewhere. No scan per distinct value or output
  element. Preserve the existing run-wide charges for
  joins, expansions and summaries. Report storage and
  costs outside the meters.

## Evidence for merge

Derive expectations before witness calls. Record private
compositions and their derivations for the Rust export.

1. Rebuild both fixtures. Check §28's six items and levels,
   all 32 reports and seven concatenations with an independent
   model. Calculate from transported bytes, inspect both link
   directions for every item of every pair and verify offline.
   Check the actual Answer and Candidates runs. A level
   change requires matching recipient inputs. At mask 7
   change [ship,ship] to [ship] or remove a distinct row,
   keeping the result canonical. Calculation and verification
   must fail under fresh addresses. A claimed switch to a
   different pin with the same outputs must still meet
   the recipient’s own selection.
2. Repeat all seven §29 cases. Check questions, uses,
   entries and signed holdings against §25. At 05 trace both
   paths for each element and position to its own mapping,
   source, component row and author proof on execution and
   after transport. Check both withheld deliveries, the
   co-signature and the reuse at 09 revision 03. Require
   verification with original routes closed.
3. Check §28's expansion and all static edits, standalone
   and resolved, including idle and imported sites. Include
   [§4's constructor and literal](../../vectors/alg2/program-bytes.md#4-syntax-distinctions).
   Test supplied and wire types, bad arity and counts,
   cycle versus repeated host syntax, armed getters, name
   capture, type and depth edges. Compare Text by scalar
   order where encoded length disagrees, exact Numbers,
   nested Sets, Options and record elements. Exercise
   membership of a constructed Set and a List inside a Set.
4. Include collections in values, a summary term, a rule
   and a call. Put a direct endpoint selection inside a
   skipped item arm and contrast a homonym. Use two rule
   sites in the items. Pass a collection through a child,
   coalesce two copies and expand it beside an equal
   unrelated input. Exercise an empty arm, a skipped arm,
   a chosen option binder and equal sibling sites. Repeat
   the child with different inputs. Test sparse checking
   with an absent spare argument and a repeated item
   containing a parameter. Count the extra binding visits
   separately from executed work. Check misuse, mutable
   return copies, meter reuse and fresh module loads.
5. Fit and cross by one on execution and calculation.
   Compare variant 0 at mask 7 takes four instructions,
   21 operand rows (6 + 9 + 3 + 3), 172 shared result nodes
   for the join (18 + 1 + 9×17) and 141 occurrences
   (12 for the keys, 63 for where, 33 per projection).
   Variant 3 adds nine occurrences. Ordered and distinct
   result Sets take 29 and 21 combined nodes respectively.
   Check a later call crossing, a comparison crossing
   inside a Set, an arithmetic crossing on a repeated item
   and a List size stop before a later expensive item.
   Use checkExpression and runExpression directly for a
   List of 65,533 Bools. It fits at 65,536 nodes. One more
   stops. A Set of 65,534 equal Bools must fit at four
   nodes (two type and two payload). Each half has one distinct
   element, so each merge uses one comparison. Expect
   65,533 components in all.
   Include a wide shared payload and modest all-equal and
   all-distinct growth.

   Isolate the first Set comparison in a supplied values
   operation with one row and one field. Use a conditional
   choosing Set(Bool, [true,false]) over an empty Set.
   Conjoin 1,024 true equalities in a balanced tree. The
   first 1,023 compare two equal List(Bool) parameters
   of length 1,023. The last compares another equal pair
   of length 1,022. The condition spends 1,023×1,024 +
   1,023 = 1,048,575 components. The two Bool items need
   one comparison and fit exactly. Lengthen both last
   lists by one. Now the condition spends 1,048,576 and
   the first Set comparison stops before its first component.
6. Run named single faults in a disposable copy. Pass the
   named test alone first, fail it alone for the intended
   reason, restore saved bytes and compare after each.
   Report survivors, approximations and earlier stops.
   - Accept missing T. Infer T from the first item. Skip
     the last type check. Accept a duplicate literal Set.
     Skip an idle fault. Drop an item-only parameter.
     Omit a repeated item in sparse checking. Miss a
     hidden endpoint. Reuse a rule site.
   - Reverse a List. Drop equal positions. Keep Set
     duplicates. Compare encoded Text. Order expressions
     before evaluating them. Skip the second occurrence.
     Execute the other arm. Treat an empty constructor as
     absent. Drop a nested constructor.
   - Keep one contributor per element. Return an output
     position as an input. Merge identical siblings. Link an
     unrelated copy. Use the first call’s links in the next.
     Trust a changed result in calculation.
   - Count shared List payload once. Charge every duplicate
     to the Set result. Reset comparison work per Set.
     Skip constructor work on calculation. Reset run work
     at a call.

Run typecheck, the full private suite and unchanged claims
on Node 24.0.0 and 24.14.0. Compare claim stdout with the
agreed pin byte for byte. Run one heavy job at a time.
Change only `typescript/src` and `typescript/test`. Stop and
report any contradiction in the shared contract.
