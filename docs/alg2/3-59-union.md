# 3.59 · Which inputs supplied the same row?

**Landed in [PR #375](https://github.com/bombadil-labs/rhizomatic/pull/375) · historical brief** for [Unit 3](../../ALG2.md#unit-3).
One private TypeScript PR by Opus 5.5.

Two calls return the same claim. Did they select the same
authored position? What happens to the support if the second
call asks for a missing position? Can someone check that
distinction after both stores close?

Start with [Replay §§42–43](../../vectors/alg2/replay.md#42-which-input-supplied-this-clip),
§§39–40, [relations §§2 and 8](../../vectors/alg2/relations.md)
and [discovery §8](../../vectors/alg2/discovery.md).
Read [01 §1](../../spec/alg2/01-values.md),
[04 §§1–4](../../spec/alg2/04-coverage.md),
[05 §2](../../spec/alg2/05-typed-bytes.md),
[06](../../spec/alg2/06-receipts.md),
[07 §§1–2 and 6](../../spec/alg2/07-relations.md),
[09 §§1–5](../../spec/alg2/09-programs.md),
[10 §§1–2](../../spec/alg2/10-observations.md),
[11 §§1–3](../../spec/alg2/11-program-bytes.md) and
[12](../../spec/alg2/12-result-bytes.md) through
[15](../../spec/alg2/15-replay.md).

## Combine two relations

1. Accept `["union", A, B]` on supplied relations and in programs.
   Apply [3.5](3-5-filter-project.md) and [3.6](3-6-match.md)
   to the handles, declarations, operands and bindings. Check
   arity three, resolve A then B as relations, then require
   exact row type equality, even on idle instructions. Compare
   the full structure, including names, on success. The result
   is rows with the same Set type. No expression, key, binder,
   mode or expression span. Do not insert a literal or a
   hidden row expression to fit a plan.
2. Keep both operand occurrences in order, including when the
   same declaration or port fills both roles. Demand both.
   Bind a repeated operand once. Respect sparse value bindings
   on calculation. A union by itself reads no value parameter.
   Preserve existing check order and failure sites through
   imports, authorization and execution. Keep program attach,
   walk, discover and probe deferred. This change concerns the
   relation instruction. Leave source flattening, request
   identity and the strict read of a union slot unchanged.
3. Merge the checked input sequences in chapter 01 order.
   Compare the two current whole rows once, emit the earlier
   and advance that side. On equality emit once and advance
   both. Append the remaining tail. Use this rule even on a
   self union. Keep the schema when both sides are empty.
   Use the same evaluator for supplied inputs, execution and
   Basis calculation. Share immutable payloads without
   serializing or recanonicalizing either input.

## Follow each role

Keep both bound inputs and the complete result on the operation
run. From any one output position recover all its immediate
contributors in left then right order, each with its role and
zero-based input position. Allow that query in constant work
without scanning either operand or building all links. Also
support the existing bulk links convention. Preserve both roles
when both point to one position. Keep links local to the actual
run and call instance. No link to an equal but unused result.

Give the reader the same access after transport through the
existing instruction and calculation views. Follow each role
back through the plan operand, the selected port and child
instance if any, and that input row's own producers. A position
belongs to one retained relation. Across runs compare typed
rows under their labels. A slot component, a call, a union
operand and an authored citation are different things to count.

Keep the existing error and copy conventions. Reject forged
handles and wrong operation kinds with TypeError, invalid
positions with RangeError. A union has no expression root for
item inspection. Document any widened public unions and check
affected consumers. No change to encoded items, result labels,
permissions, verification or public limits.

## Local work

- Check declarations once and charge the structural type walk
  even on identical references. Use the existing per-operation
  check and binding limits. Count both operand sizes against
  program work before merging, including repeated operands and
  later calls. A union uses zero expression occurrences.
- Charge one whole-row comparison and the visited components,
  widths and octets as in 3.5 per comparison. Keep the operation
  allowance of 1,048,576 components and existing Number guards.
  For m and n rows use at most max(0,m+n−1) comparisons and
  exactly m+n links. No sorting or lookup per row. Count work
  and bound storage outside meters, including empty cases,
  typed payloads, positions and requested copies. Take linear
  additional time and space apart from typed comparisons,
  binding, checking and requested serialization.
- Charge the full expanded union against 65,536 nodes including
  its type, Set payload and the full expanded payload of each
  emitted row. Check room as each distinct row is admitted,
  including the tail. Stop before the next comparison on
  excess. Do not precharge duplicates. Keep the shared result
  allowance for expand, join and summarize. Union has at most
  the number of rows already charged as operands, and can
  reuse each row as is. Keep its own result size observable.
  Throw ExecutionLimit without a partial run or semantic
  refusal. Use fresh allowances on a reused meter.

## Evidence for merge

Derive expected values, bytes, links and work before running
the witness. Keep private case derivations for the Rust export.

1. **Pool.** Rebuild both pins, the example, the level table
   and all seven columns of §42. Check all 1,024 Replay runs
   offline with no store. Rebuild positions from a separate
   model and twice from actual links, on execution and on
   calculation from the transported Basis. Check input and
   result values at every position including empty ranges.
   At (11,22) start from each alphabet row and follow all
   contributors to the exact operand, clip and local offset.
   Repeat with reversed operands, at (9,22) and with west
   twice. Compare real Answer and Candidates runs with the
   projections. Check each claim only under its own level
   and pin. Include both Basis edits with fresh digests.
2. **Cite.** Rebuild the two programs, all six columns for
   the 25 runs and the restricted case. Calculate and verify
   after transport. For the examples in §43 check both
   paths from each claim through shown, both, each selected
   child port, kept row and seen row. Include all decisions
   on a miss. Follow both component uses to the actual entry,
   response, receipt, observation and a's body at the authored
   position. Compare exact rows. Check parent and child call
   identities, use order, reuse, authentication counts and
   actual callbacks. At (0,0) run all four levels and check
   projections and verification. Check the substituted Basis
   and changed witness under new digests. Repeat (0,0) with
   the two restrictions. Swap the Bases as in §43.
   Withhold R on each binding. Check verification failure
   and the first refusal site on each fresh run.
3. **Forms.** Check every edit in §42 standalone and resolved,
   including the idle copies. Import Pool with a malformed
   union at spare through import 0, updating the pin. Expect
   invalid-program at imports[0], instructions[3]. In Cite
   change two's selected output to claims, leaving the union
   unchanged. Expect invalid-program at instructions[2].
   Deny the argument flow at two in original Cite. Expect
   invalid-binding at instructions[1] before any store access.
   Check both designations and self union demand in §42,
   including the empty case. Include an unused earlier value
   parameter on calculation. Keep a local stop for pending
   instructions.
   Revisit every superseded union stop without dropping its
   neighboring checks.
   - Use supplied rows for relations §2's final self union
     and inside a program follow both roles to both values
     positions through project. Include typed order against
     encoded order, negative and fractional Numbers, tuples,
     proper prefixes, empty records, a field called rows,
     identical inputs built apart and one checked input
     reused. Reverse delivery and repeat rows before forming
     the sets. Cover API misuse, bad bindings, single reads
     per appearance, fresh copies and changed modules loaded
     first in fresh processes.
4. **Work.** Check exact fits and one below on execution and
   calculation with the existing lowered limits. Check the
   prefix completed before a stop.
   - Pool (11,22) takes 23 operand rows (6+5+12), 99
     occurrences and 80 shared result nodes as in §40.
     Its union takes 20 nodes (4+1+5×3). In isolation the
     four comparisons e/a, a/a, c/b, c/d visit 9 components
     including the four row roots. The tail needs no
     comparison. With west 31 twice charge 10 union operand
     rows, five comparisons and ten links. Test stopping
     before the merge on nine rows of room, even with the
     same port twice, and after the merge before expand.
   - Cite (0,0) takes 15 operand rows, (0,1) takes 16.
     Per child count one relation argument row, one key and
     four rows filtered. Then count two operands of size
     one and one or two projection inputs. Each child costs
     two argument occurrences and 44 predicate occurrences.
     Include shown for totals of 99 and 106. Also cross the
     lowered occurrence limit inside the second call. At 91
     the last predicate of its where lacks its final step.
   - Use one-field records containing a List(Bool). Combine
     one empty List row and one row of n true values. The
     result costs 4 type nodes, one Set, two records and
     two Lists plus n. At 65,527 it fits. One more stops.
     Check both operand orders. Two copies of the long row
     fit together as one row.
   - Separately use records (i Number, l List(Bool)) with
     i = 0,2 on the left and 1,3 on the right. Give 0 and 1
     each 32,763 true values and the others empty Lists.
     Six fixed nodes plus 32,766 twice exceeds the limit.
     Stop after comparisons 0/1 and 2/1. Never compare 2/3.
     Supply these size cases directly. Use alternating disjoint
     integer rows and completely overlapping rows at modest
     scale. Test the comparison bound, the link count and a
     single-position query with unrelated rows guarded.
     Derive larger bounds on paper.
   - Add the #374 reviewer's 33-preparation check at a rule
     site's own predicate to the suite. On a supplied
     judgment use a matching predicate comparing a literal
     empty List(Number) by lt with a Bytes parameter's octets.
     Give it 32,768 octets. Inspect the same predicate at one
     member 33 times on one meter. Each preparation costs four
     occurrences and 32,771 constructed nodes. Sharing the
     conversion allowance per meter stops the 33rd. Probe
     that fault separately from the rule test itself.
5. **Single faults.** In disposable copies under time and
   memory limits run each named test alone green first, then
   red with one fault. Restore from saved bytes and compare.
   Record survivors, approximations and earlier stops.
   - Accept an extra operand, a value argument or mismatched
     row fields. Skip a fault in spare. Drop an operand from
     demand. Admit an unselected port. Demand the idle copy.
   - Compare encoded rows. Ignore id on a contents tie.
     Emit both copies. Drop the right tail. Reverse roles
     on equality. Keep only one role on a self union.
     Use the output position as an input position. Scan all
     links for one result. Reuse a previous union's links.
   - Lose one call at equal arguments. Use the first equal
     citation. Use an authored position as a seen position.
     Omit a component use on reuse. Apply the first call's
     restriction to both. Accept an edited candidate.
   - Charge a repeated operand once on execution and separately
     on calculation. Charge a duplicate row twice to result
     size. Skip sizing the tail. Compare after the size stop.
     Omit comparison work. Reset program work in the child.

Change only `typescript/src` and `typescript/test`. Report
a type error in a trial caused by this change to Astra before
widening scope. The main typecheck includes trials/handoff. Run
typecheck, the full private suite with the spec reporter and
all 101 unchanged claims against the pin on Node 24.0.0 and
24.14.0. Compare stdout byte for byte. Use NODE_OPTIONS for
worker heap limits and one heavy job at a time. Stop and
report any shared contract conflict.
