# 3.10 · What did the reader open?

**Landed in [PR #302](https://github.com/bombadil-labs/rhizomatic/pull/302) · historical brief** of [Unit 3](../../ALG2.md#unit-3).
One private TypeScript PR. Open the two optional readings in
[the handoff](../../vectors/alg2/handoff.md#2-run-each-rule).
Then follow repeated findings through a projection that hides
a change of list order. Keep an empty expansion inspectable
even when the result has no rows.

Use [07 §§1–2 and 6](../../spec/alg2/07-relations.md),
[01 §1](../../spec/alg2/01-values.md#1-types-and-comparison),
[09 §§1–2 and 4](../../spec/alg2/09-programs.md),
[11 §§1–3](../../spec/alg2/11-program-bytes.md) and the immediate
links of [10 §2](../../spec/alg2/10-observations.md#2-what-the-basis-contains).

## Check and run one expansion

1. Extend the [3.5 operation interface](3-5-filter-project.md#check-and-run-one-operation)
   with exactly `["expand", [A], E]`. Check E once with current
   row R borrowed from the relation declaration Set(R). Use the
   landed expression subset. Require Option(T), Set(T) or List(T).
   Infer Set({left R, value T}) for the first two and
   Set({left R, position Number, value T}) for List. Check the
   full result type even on empty, counting R and T separately
   wherever they share parts. Preserve deferred forms, ownership,
   misuse and single reads of caller fields.
2. A structural error gives invalid-program. Bind all arguments
   before execution. Missing or mistyped arguments give
   invalid-binding. Check room for the result type and Set payload
   node. Evaluate E once per distinct input in chapter 01 order.
   Retain each selected option or collection. Add its contribution
   to the result size immediately. Stop at the first excess before
   evaluating the next input. Only after the whole result fits
   may the run form expanded rows or allocate by output count.
   A host stop throws ExecutionLimit with no partial run or links.
3. Open one level. Emit zero rows for None, one for Some(x),
   one per distinct Set element and one per List position. Keep
   the entire input row in left. Emit in input order, then Set
   order or increasing position. List positions start at zero
   for each list. Construct exact Numbers with denominator one
   and correct integer widths. Reuse checked elements without
   reduction or copying their contents. The field left sorts
   first and position before value. No sort, comparison or
   deduplication is needed after selection.
4. Keep the operation, bindings, input and result. From any input
   position let a reader retrieve the typed selection, including
   None or an empty collection, and identify its output range.
   From any output position recover the input position and the
   local list position when applicable. Preserve the selected
   element in value. Support individual lookups without listing
   all links. Return fresh copies of link arrays. A later operation
   takes the checked result directly. Follow the links across
   calls using the retained runs. Stop at supplied inputs. Leave
   element histories from future constructors and reducers for
   those operations and for Basis.

## Work and limits

Keep the [3.5 allowances](3-5-filter-project.md#work-and-local-limits),
including 128 type levels, 65,536 nodes, one shared run allowance
of 1,048,576 executed occurrences and another of 1,048,576
comparison components. Apply the combined node limit to each
constructed value and to the entire result Set.

Start with the result type size plus one. Let a count the input
row payload, c the number of emitted elements, s the selected
payload including its outer Option, Set or List node, and d be
one for List and zero otherwise. Add

    c × (1 + a + d) + (s − 1)

per input. A None or empty collection adds zero. Charge shared
parts on every appearance. Use stored sizes. Do not traverse
each selected element just to learn the total. Keep counts
correct when reusing the result or one of its rows.

For m inputs and p outputs, allow O(m) work to size during
selection and O(m+p) references, links and work to emit, beyond
expression work. Expose the count of expanded rows actually
formed, including on a stop. Report executions, comparisons,
sizes, copies, position construction and costs outside counters.
Charge serialization separately. Aggregate Text, byte and integer
work remains open.

## Evidence for merge

1. Exercise [§16](../../vectors/alg2/relations.md#16-what-did-the-reader-open)
   through public operations. Hand translate the two expressions
   with relation parameters in place of earlier results. Each
   checks four occurrences and runs four per input. Check all
   schemas, seven digests, rows, selections, empty ranges and
   links. Trace both copies of B for m in each list projection.
   Check reversed and repeated input delivery, reuse under
   changed bindings and changes to inspected copies.
2. Cover [§§1–2](../../vectors/alg2/relations.md#1-use-a-published-result-as-input)
   in scope. Include the join to supplied headers and projection,
   Some(false), Some(None), a list of sets opened twice and
   extraction of Ref among other variants. Test a tuple input.
   In [§8](../../vectors/alg2/relations.md#same-data-different-parameter-declarations)
   take the roster as a value through values, expand, project
   and match, including an empty roster. Refuse bad arity,
   a value operand, a bare Ref, a bad field on empty and an
   unchosen arm of the wrong type. A bad unused binding wins
   over a later Number stop. A stop at a later input exposes
   no earlier output.
3. With E = some(row), R of depth 126 fits and 127 stops at
   check time. A tuple R of 32,766 Bools gives a result type
   of exactly 65,536 nodes. Check it, refuse an omitted input
   and stop with zero executions on a supplied singleton.
   One more Bool stops during checking.
4. For one {id Time} row select a parameter. Use List(List(Bool))
   holding an empty list and f flags in a second list. The total
   is 18 + f. For a Set of the same two lists it is 15 + f.
   For Some holding the list of f flags it is 11 + f. Test
   exact fits and one more flag, with zero expanded rows
   formed on every stop.
   Reuse a smaller result and an individual row in constructors
   and compare their costs with equal rebuilt values.
5. For one {flags List(Bool)} row, expand flags itself. With n
   flags the total is 8 + n × (n + 5). Require exactly 65,282
   nodes at 253 flags and zero comparisons. At 254 it stops
   before forming any row. Separately bind a
   List(Bool) parameter of length n on two distinct {id Time}
   rows. The total is 7 + 10n. At 6,552 flags it fits. At 6,553
   the second input takes the total over the limit. Require zero
   rows formed.

   With E a direct parameter reference to 4,096 flags, use
   five distinct {id Time} rows. Three inputs cost 61,447 nodes.
   The fourth takes the total to 81,927. Require four executions,
   zero comparisons and zero rows formed. This prefix also settles
   the case of 4,096 inputs by calculation alone. Never run the
   full product, even on unmodified code.

   Separately expand a parameter of 257 flags on one row.
   Check the position Numbers through 256 by encoding, decoding
   and comparing. Compare the width charges at 255 and 256
   with independently constructed Numbers.
6. On 1,024 distinct one-field Time rows start with literal
   true, double it nine times with `and(E,E)` and wrap the final
   conjunction once with Some. That executes 1,024 occurrences
   per input. Separately use Some of the equality of two equal
   List(Bool) parameters of length 1,023 for 1,024 component
   visits per input. Each fits and fits again on a shared
   meter. One more input stops with the allowance spent.
7. Show named failures for losing an empty selection, conflating
   Some(false) with None, dropping a repeated list element,
   continuing positions across inputs, losing the input link,
   charging left once per input and forming rows before the
   size check. Use bounded disposable probes with timeouts,
   heap limits and at most four workers. Bound every probe by
   its size with the tested guard removed. Follow branch npm safeguards.
   Run the private check and unchanged 101 claim cases on Node
   24.0.0 and 24.14.0.

Change only `typescript/src` and `typescript/test`. No new
expression forms, other operations, program decoder, source
reads, authority checks, dependencies, commands, workflows,
service trials or archive changes.
