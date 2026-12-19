# 3.54 · Who nominated Engineering twice?

**Landed in [PR #367](https://github.com/bombadil-labs/rhizomatic/pull/367) · historical brief** for [Unit 3](../../ALG2.md#unit-3).
One private TypeScript PR by Opus 5.5.

Two desks send equal panels. Which nominations put Engineering
on the board? Can those contributors change while all four
calls still pass the same values? When the tools are closed,
can a reader tell those nominations apart from the evidence
for the first ship?

Start with [Replay §§32–33](../../vectors/alg2/replay.md#32-who-nominated-engineering-twice)
and §§24–25 and 30–31 there. Read [two tools](../../vectors/alg2/two-tools.md),
[3.41](3-41-calls.md), [3.52](3-52-collection-items.md) and
[3.53](3-53-panel-items.md). Use [07 §§1 and 6](../../spec/alg2/07-relations.md),
[09 §§2–5](../../spec/alg2/09-programs.md),
[10 §§1–3](../../spec/alg2/10-observations.md),
[11 §§1–3](../../spec/alg2/11-program-bytes.md),
[12](../../spec/alg2/12-result-bytes.md),
[13 §§1 and 3](../../spec/alg2/13-invocations.md),
[14](../../spec/alg2/14-basis.md) and [15](../../spec/alg2/15-replay.md).

## One argument in its caller

Convene already runs and verifies. Let the reader open the
local List and Set item links inside a call's value argument.
Give one typed entry on a successful program run and one on
a successful calculation from the received Basis. Both take
the parent instance, the instruction within that parent, the
argument position and an optional cumulative ExpressionWork.
Accept every successful run handle accepted by runCall,
including §33's context run. Use the instance numbering of
runInstance and calculationInputs respectively. Recover each
path from the parent and local call instruction on both paths.
Keep existing APIs, wire bytes, demand, authority, verification
and ordinary charges unchanged. Leave rule inspection for later.

1. Check the handle and meter first, including their brands.
   Reject proxies, forgeries and wrong kinds with TypeError.
   Check the instance, instruction, that it names a call, then
   the position in the imported parameter sequence. Use the
   runCall position convention and RangeError throughout these
   checks. A relation argument has an operand link already.
   Asking for its expression gives TypeError. Validate even
   on a skipped call, then return null for its valid value
   argument with no preparation or charge.
2. On an entered call open the written expression at
   [2,j,2] within the call operation for argument j. Count
   intervening relation arguments. Use the actual caller's
   checked declarations and bound values with no current row.
   Keep sparse positions in the root calculation. Use the
   actual parent even when two parents share a program pin.
   Include every value argument, even one the child ignores.
3. Return a sealed inspection as in 3.52. Identify the call
   argument and its ordinal. Report sites in tree order, with
   paths relative to the expression root. Keep all contributors
   in both directions, including repeated equal items. A copied
   parameter can have zero constructor sites. A reached empty
   List and an unchosen List are two more distinct outcomes.
   Follow the chosen arm and keep the choice input separate.
   Preserve the old guards, position errors and fresh copies.
4. Use existing instance, port, expression and operand links
   to continue through a copy, including a direct export.
   At a supplied root value the trace ends. A second call
   passing an equal value adds no link. No global provenance
   search, new proof, flattened path list or extra Replay field.

## Work and storage

Use one bounded evaluation of the selected expression. Reuse
the item trace and the **call argument** evaluation rules.
Each preparation gets fresh arithmetic and a fresh allowance
of 1,048,576 comparison components for Set construction, shared
by all Sets in that argument. Ordinary comparisons outside
Set construction do not draw on it. Count the actual executed
occurrences, construction, comparisons and arithmetic on the
inspection meter only. Reading the prepared links runs nothing.

Ordinary comparison work has the same exposure here as in
argument execution. Report component visits on ExpressionWork.values.
There is no separate stop for them. For repeated equalities
of two parameters, 65,536 expression occurrences allow at most
21,845 such triples. A loose ceiling of 65,537 component visits
per large equality gives about 1.43 billion visits on paper.
Connectives, value size and program framing further constrain
what fits. This estimate covers that repeated comparison shape
only. Do not run that product. Keep existing limits in this
slice and track [the budget decision](https://github.com/bombadil-labs/rhizomatic/issues/366)
separately.

Locate the call and argument by position. Bound preparation by
the caller's parameter declarations, the selected expression
tree and its own evaluation, including typed work. No walking
relation rows, searching other instances, evaluating siblings,
replaying the child, decoding inputs, calling the host or
reopening routes. Keep paths shared by prefix. Read a position
in constant work plus the returned data. Document indexes,
charges and storage outside the counters. Keep internal access
to checked roots and bindings private. Bound large products
on paper before running small controls.

## Evidence for merge

Derive answers first from the shared cases. Keep independent
expectations for links, costs and bytes. Record derivations
of private controls for the Rust export.

1. Rebuild all four programs and the edit. For §32 check all
   128 reports, eight concatenations, the full example's six
   items and four call items, and each change and level.
   Trace the immediate parent of every call. Derive the
   positions column from actual links twice, on execution
   and on calculation after transport. Check both directions
   for every constructor. Build a's team positions starting
   at each element of the board domain key. Assert every hop
   before comparing the digest. Follow a.panels to panels in
   instance [0], then emit.panels to [0,0] panel.rows. From
   values expression 0 follow the copy of Card parameter 0
   (team) back to its parent and call. Inspect argument 0
   at instruction 0 of [0]. It has zero constructor sites.
   Follow Desk parameter 0 to argument 0 at instruction 0
   of the root. Use the constructor's contributors there.
   Check the equal Set at b separately. Follow each trail
   item through the chosen arm and the corresponding Desk
   argument back to root parameter 3 for x or 4 for y,
   even when x = y. Use the pinned expression spans to
   distinguish copies. Show that the edit keeps all argument
   values but changes a's contributors
   and all four call identities. Include x = y, where even
   the two trail values agree. Verify each report offline.
   Require its own program and level. Run Answer and Candidates
   too. With §32's substituted Basis, inspect both reserves.
   Items 0 and 1 give {L} on calculation and {J} on the
   original run. Calculation succeeds and verification fails.
   Check the argument values as well as the links. In a
   control replace Set[z,z] by Set[z,x] and repin both
   programs. Repeat the substitution within this variant.
   Since J < K < L and x = K, the item positions now map
   to elements [0,1] on the run and [1,0] on calculation.
   For §32's three other Basis edits identify the first
   failed check. The trail answer with eligible fails candidate
   selection. Omitting z or adding idle fails exact argument
   demand. Each gives the [4.11](4-11-basis-inputs.md)
   negative before calculation, and verification fails.
2. Check §33's seven holdings, uses, entries, authenticating
   proofs, callback order, Answer and Candidates. Calculate
   and verify after transport. At 05 follow both nominations
   of K, both ships and both blocks on each path. Name the
   contributing call, port, pair side and item at each step
   where applicable. Follow the tool rows to the exact
   received entry, component body and author proof. Test
   both missing deliveries at 01, including absence of calls.
3. Exercise §32's other selections, static faults and empty
   arm. Repin Convene's import for each changed Desk. Check
   one child called twice with different bindings,
   an earlier omitted value parameter, the intervening relation
   and a parameter used only for an ignored argument. Use
   nested constructors with a local case binder, equal siblings
   and an equal unrelated root value. A literal Set argument
   has zero constructor sites and ends at the literal. Cover
   bad coordinates and handles on both paths, validation order on a skipped
   call, returned copies, direct imports and each changed
   module loaded first in a fresh process.
4. At §32's full example fit and cross by one on execution
   and calculation at 31 operand rows (12 across the calls,
   6 + 9 + 4 elsewhere), 200 shared result nodes (join 172,
   board 28) and 222 executed occurrences. Count five
   instances including the root, eleven executed instructions,
   four calls, four relation arguments and sixteen value
   arguments. The calls spend 8 at a, 9 at b and 10 at
   each emit. Each Card spends 4 on its two values rows.
   Cross, pairs and board spend 24, 90 and 63 respectively.
   One inspection of every value argument spends 37 occurrences
   on a reused meter. Check each preparation separately, on
   both paths. Skipped calls cost zero.

   | Call | Value arguments in written order | Occurrences |
   |---|---|---|
   | a | team, flip, x, y, z | 4, 1, 1, 1, 1 |
   | b | team, flip, x, y, z | 4, 2, 1, 1, 1 |
   | each emit | team, trail, reserve | 1, 6, 3 |

   In a bounded control observe actual reads of unrelated
   relation rows during preparation, independently of typed
   comparison counters. Guard the retained rows at their
   origin, including aliases through the bound Values. Prove
   the guard trips on an intentional read. Report the paths
   it covers and any gaps. Test the same nested instruction
   in alternating parent instances.

   For a comparison control use two separately supplied equal
   Lists of 16,383 Bools. In a balanced and of 64 equality
   tests compare those parameters each time. If true return
   Set(Bool,[true,false]), else the empty Set. This argument
   fits at 259 occurrences. The ordinary equalities visit
   64 × 16,384 components before the one Set comparison.
   An operation's shared comparison limit here would stop.
   Separately construct a Set of 1,025 copies of a parameter
   holding a List of 1,023 Bools. Its 1,024 equal merges fit
   exactly. Repeat preparation on one meter. One more copy
   in the program stops execution. In one record argument
   construct two such Sets of 513 copies each. They fit
   together. One extra copy in the second Set stops the run.
5. Probe the following single faults in a disposable copy.
   Run each named test alone green, then alone red for the
   intended reason. Restore saved bytes and compare after
   each. Report survivors, earlier stops and approximations.
   - Count value arguments only. Use entered-call order as
     instruction position. Use the first instance of the
     parent body. Use child bindings. Compact sparse values.
     Drop an ignored argument. Accept park's `["row"]` item
     when only board is selected. Require invalid-program
     at instructions[1].
   - Open a skipped call. Return null before checking the
     argument. Admit a relation argument. Accept a forged
     meter on the skipped call park. Accept a forged run or
     calculation.
   - Attribute an equal sibling's items to a. Follow only
     the first K item. Collapse equal List positions. Trace
     both arms. Mark an empty constructor skipped. Reuse an
     earlier instance's trace. Treat a copied Set as a new
     constructor. Swap the two call operand links returned
     for cross by programInstruction. At §33's 05 require
     pair 2's ship to reach p through b.eligible on the right.
   - Run a sibling expression. Scan the relation argument.
     Charge no inspection work. Reuse an exhausted allowance.
     Apply the operation comparison limit. Reset the Set
     allowance per constructor. Read root values from the
     invocation or run instead of the received Basis when
     inspecting a calculation. If the invocation is unavailable,
     substitute the original J for the changed z at inspection
     of Set[z,x] on calculation. Report the approximation.

Change only `typescript/src` and `typescript/test`. Run typecheck,
the full private suite and all 101 unchanged claims against
the pin on Node 24.0.0 and 24.14.0. Compare stdout byte for
byte. Use NODE_OPTIONS for worker heap limits and one heavy
job at a time. Stop and report any shared contract conflict.
