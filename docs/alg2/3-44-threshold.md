# 3.44 · Which mappings reached the threshold?

**Landed in [PR #336](https://github.com/bombadil-labs/rhizomatic/pull/336) · historical brief** for [Unit 3](../../ALG2.md#unit-3).
One private TypeScript PR by Opus 5.5. Run the measurement
and count in two forks of the handoff. Why do two witnesses
give one verdict? How can a reading over budget and a signed
mapping still give no alert? Can a reader distinguish a
requested zero from an unrequested group or a missing answer?

Use [program bytes §12](../../vectors/alg2/program-bytes.md#12-which-mappings-reached-the-threshold),
§§7–8 of the same file, [the handoff](../../vectors/alg2/handoff.md),
[coverage §6](../../vectors/alg2/coverage.md#6-what-backs-each-response-at-withdraw)
and [relations §§13, 15–18](../../vectors/alg2/relations.md).
Read [04 §§1–5](../../spec/alg2/04-coverage.md),
[05 §2](../../spec/alg2/05-typed-bytes.md),
[06 §§1–3](../../spec/alg2/06-receipts.md),
[07 §§1–4 and 6](../../spec/alg2/07-relations.md),
[09 §§1–5](../../spec/alg2/09-programs.md),
[10 §2](../../spec/alg2/10-observations.md#2-what-the-basis-contains),
[11 §§1–3 and 6](../../spec/alg2/11-program-bytes.md)
and [21 §§2–3](../../spec/alg2/21-lab-authority.md).
Keep [3.41 calls](3-41-calls.md), [3.42 slots](3-42-slots.md)
and [3.43 permissions](3-43-restrictions.md) throughout.

## Check the whole program

1. Add exactly these forms to the program runner. Use
   the landed operation checks and evaluators, including
   [3.7 join](3-7-join.md), [3.10 expand](3-10-expand.md)
   and [3.11 count](3-11-count.md). Each instruction
   supplies the single relation port rows.

       ["expand", A, E]
       ["join", A, B, E, F]
       ["summarize", K, A, E, reducers]

   Each operand can name a relation parameter, a result
   of an earlier instruction or a selected call port.
   Record each role in order. Allow one operand twice.
   Preserve the distinction between two labels of one
   producer, even at equal types. Keep the shared checked
   types and program context of 3.39, including literals,
   type items, value parameter references and the whole
   binder namespace. Check unmarked instructions too.
2. Check E on A in every form, F on B in join. Expand
   requires Option, Set or List and carries a position
   only for List. Join requires identical key types.
   K requires exactly one named field key with the
   type of E. Check zero or more distinct reducer names
   with count, in declaration order. Permit empty Text,
   exclude "key". Infer fields in Text order. Infer full
   result schemas even with no data.
3. Preserve the resolver's fault order, declaration sites
   and import paths. Reject bad arities, types, labels,
   references, reducer entries, names, count shapes and
   unknown reducer tags as invalid-program at their
   declaration. On reaching a known deferred reducer tag
   (collect, list, first, sum or mean), stop locally with
   Unimplemented before checking its specific operands.
   Check duplicate names and collisions with "key" after
   reading the reducer entries, as in 3.11. A deferred
   tag therefore stops before those name checks.
   Keep the other local stops. In particular the original
   One and Two still reach the stop at correct, 24.

## Run and explain each chosen result

1. Support every applicable run entry. Mark all operand
   producers backwards, including both summary operands
   and both sides of a join. Follow each marked instruction
   once per instance, in declaration order, even when
   another operand is empty. Keep the distinction between
   checking all declared flows and executing the selected
   work. Do no extra store work on behalf of a pure operation.
2. Expand once per input. Retain the selected value,
   including None and empty collections. Keep repeated
   List elements at separate positions. Join on complete
   typed keys. Evaluate all left keys then all right keys
   once each. Emit every matching pair in result order,
   retaining requests and misses on the left and groups
   on the right. None matches None.
3. Evaluate the grouping key on every A row once even
   with empty K or zero reducers. Emit one row per
   request, with the size of its whole group as an exact
   Number for each count. With no reducers keep K.
   Order by the complete result record, carrying the
   link to K through any permutation. Keep unrequested
   input rows and their keys accessible.
4. At any entered instance expose the checked instruction,
   operands and value parameters, whether it ran, and
   for each execution the result and the existing operation
   or summary evidence. Allow direct inspection of an
   expansion row and its input and element, a join row and
   both positions, and a summary row and its K position
   and complete ascending group of A positions. Preserve
   reducer declaration order apart from field order.
   Follow an operand to its precise producer including
   a child port. Inspect one group without expanding all
   groups, running code again or calling a route.
5. Preserve sealed handles, single reads, owned bytes,
   fresh inspection copies, host exceptions, TypeError on
   misuse and RangeError on bad positions. A refusal or
   limit exposes no partial run. Keep older entries and
   standalone operations working. Document counter and
   inspection changes.

## Work and storage

1. Keep per-operation checks on expanded types, combined
   result nodes, expression occurrences, steps, comparison
   components and exact arithmetic. Charge shared parts
   per appearance without expanding the stored type.
   Share the 3.41 run limits across all instances. Charge
   operand rows before each operation, both roles even
   on a self join. Include every evaluated expression in
   the run total. Repeated or nested runs on one meter
   keep separate allowances.
2. Small operands can yield a large join or expand at
   every call. Bound the combined results of these three
   new forms to 4,194,304 expanded nodes per run across
   all instances (64 × 65,536). Charge once per executed
   instruction, including the whole result type and Set
   payload node even on empty. A row or field reused in
   the result costs its full size at each appearance.
   Returning the result twice adds nothing. Expose the
   charge on the program meter for completed instructions
   only. An instruction that exceeds the allowance adds
   no result nodes. No charge for older forms or standalone
   calls against this new limit.
3. Pass the remaining allowance into the existing size
   checks. Stop with ExecutionLimit before allocating the
   output rows or links for an excess. Use the stored
   counts of items and groups. Keep the join bound before
   forming any pair, expand's check per selected input and
   count's check before evaluating the grouping expression.
   No scratch space proportional to an unchecked product.
   Describe storage and work outside the counters. Keep
   lowered limits private and usable only to tighten bounds.

## Evidence for merge

1. Derive the two programs of §12, pins, every listed
   value and the four concatenations independently before
   calling the witness. Use signed Withdraw evidence.
   On each graph run both outputs in both orders and each
   alone over all eight allow subsets and all three roster
   editions. Compare bytes, labels, instruction selection,
   calls and exact requests. Include the extra output signed.
   Check all changes in §12, including signed Time(7)
   through runProgramContext and a history observation
   offered there. Check the first refusal and no later
   request. Exercise runProgramSlots on the same graph.
2. On the full run trace the verdict through both support
   rows to the tested count, each act and its proof, the
   two incoming occurrences per mapping and their keys.
   Follow over to both pointers and the policy match.
   At each step check positions, groups and immediate
   links. Trace the same count of one to different acts.
   Explain the missing alert at threshold two and the
   different zero at edition 03. Keep changes authorized
   and unused. Check these totals for either root with
   both outputs, edition 01 and allow b,a,n.

   | Work | Total |
   |---|---:|
   | Programs / entered instances | 2 / 2 |
   | Execution / slot / argument / key decisions | 1 / 5 / 1 / 7 |
   | Checked / executed expression occurrences | 201 / 315 |
   | Executed instructions / operand rows | 37 / 67 |
   | Expanded result nodes for 4, 9, 10, 27 | 25 + 25 + 50 + 22 |
   | Read steps / summed widths / assemblies | 7 / 7 / 7 |
   | Logical uses / distinct entries / question octets | 10 / 10 / 978 |
   | Cumulative checks / entries across them | 7 / 34 |
   | Evidence lookups / verifications | 20 / 23 |
   | Candidates / delivered octets | 52 / 15,084 |

   Supply exactly the assertion bodies each answer needs.
   Proof rows carry their own proofs. Require zero rejected
   candidates. With support alone expect 305 executed
   expression occurrences and 65 operand rows. With both
   labels and just a in allow expect 285 and 60 for At1,
   268 and 57 for At2.
   Empty allow gives 254 and 53. Edition 03 with b,a,n
   gives 229 and 52.
3. Use small programs on supplied relations for relations
   §§13 and 16–18. Cover all three expansion shapes, the
   empty cases, repeated list values, duplicate keys on
   both join sides, composite and absent keys, an empty
   opposite side, and the strict comparison at equality
   and both neighbours of 1 in §18. Keep the synthetic
   substitutions separate from signed data. Include K
   empty, A empty, a requested zero beside unrequested
   rows, several counts with a field before key changing
   row order, and zero reducers. Use the same operand
   twice and two ports of one call. Include a child
   running all three forms twice under different bindings.
4. Check faults even under an unused label and a nested
   import. Include wrong current rows, forward references,
   wrong result types, binder collisions with later names,
   deferred controls, an empty reducer name and every
   reducer error above. Exercise changed bytes and
   inspections, forged handles, host errors, bad positions,
   skipped producers and nested runs on one meter. Keep
   every route armed to throw during inspection.
5. Fit and stop one short at 315 occurrences, 67 operand
   rows and 122 new result nodes. Check the new bound
   across two calls, on an empty result and before a later
   independent read. Exercise each form separately with a
   small lowered limit, including a constant-key product
   and repeated List entries. Follow a count summary with
   a join that fits alone but exceeds the remaining nodes.
   Check that the meter keeps just the summary charge.
   Confirm each stop precedes emission. Check a large
   shared inferred type with small inputs. Use bounded
   examples throughout.
6. For each fault run one named small test alone green
   on clean code and red on a disposable mutant. Restore
   from a saved copy and compare the bytes each time.
   - Drop K's producer. Drop the right producer. Collapse
     two ports of one call. Check E on K. Miss a value
     parameter in F. Accept a later name as a binder.
     Skip a bad unmarked reducer.
   - Treat None as one row. Merge equal List elements.
     Skip right keys with no left rows. Keep one pair per
     key. Lose the right position. Round the product to
     binary64. Accept equality at the measurement test.
   - Count allow instead of verified acts. Count one per
     group. Drop a requested zero. Emit an unrequested
     group. Skip grouping without reducers. Lose the K
     permutation. Keep only one support contributor.
   - Force history through the context entry. Reuse an
     earlier call's result. Charge a repeated operand
     once. Omit an empty result's payload node. Forget
     the summary charge. Reset result nodes at a call.
     Check the join size only after making pairs.

Change only typescript/src and typescript/test. Keep
the provisional witness and 101 claims unchanged. No
correction in the runner, new reducer, batch access,
publication, candidate designation, Basis or Replay.
Run typecheck, the full private suite and claims on
Node 24.0.0 and 24.14.0 under the branch safeguards.
