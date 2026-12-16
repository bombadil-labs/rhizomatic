# 3.9 · Which expressions supplied the question?

**Landed in [PR #301](https://github.com/bombadil-labs/rhizomatic/pull/301) · historical brief** of [Unit 3](../../ALG2.md#unit-3).
One private TypeScript PR. Construct the five relations that
[the handoff](../../vectors/alg2/handoff.md#2-run-each-rule)
builds from arguments and constants. Let a reader follow the
same lookup through two byte-identical relations to different
expression positions.

Use [07 §§1–2 and 6](../../spec/alg2/07-relations.md),
[01 §1](../../spec/alg2/01-values.md#1-types-and-comparison),
[09 §§1–2 and 4](../../spec/alg2/09-programs.md),
[11 §§1–3](../../spec/alg2/11-program-bytes.md) and the immediate
links of [10 §2](../../spec/alg2/10-observations.md#2-what-the-basis-contains).
This slice uses in-memory expressions with stipulated arguments.
Program decoding, roster checks, reads and full Basis come later.

## Check, bind and run

1. Support exactly `["values", R, rows]` with the existing
   declarations and [expression subset](3-4-target-options.md).
   R is a [3.1 type](3-1-typed-keys.md) for a named record or a
   tuple, including the empty record. A Set type here is invalid.
   Supply rows as an ordered array of expressions. Use checked Values
   in literal slots and the existing in-memory types. Check the
   declarations, R and every expression before seeing any data.
   Check each expression with no current row and require type R
   exactly. Only value parameters can occur as expressions.
   Binders end at their own Some arms. Even an unchosen arm
   cannot use a row. Inspect the inferred Set(R) on the reusable
   plan even with no expressions.
2. Preserve the [operation rules](3-5-filter-project.md#check-and-run-one-operation)
   for errors, deferred forms, caller ownership and single reads
   of caller fields. Bind every declared parameter once, including
   unused relations on empty. A structural fault gives invalid-program.
   Missing or mistyped arguments give invalid-binding before execution.
   Host errors propagate. ExecutionLimit gives no plan or partial run.
3. After binding check room for the result type and Set payload
   node. Evaluate each expression once in sequence order, even
   on repeated syntax. Sort in whole-row order and coalesce
   equals. Check the combined limit on each constructed value
   and on the Set of distinct results. Preserve expanded counts
   when a row or the Set is reused. Return a checked Set directly
   usable by the other operations. Keep immutable parts shared.
4. Retain the checked operation, arguments, result, expression
   count and every contributing zero-based expression position
   per result row, ascending within each group. Return fresh
   copies of links. A position belongs to this operation’s
   sequence. There is no input relation, operand name or input
   row. Keep those distinctions visible in the API. Preserve
   existing callers and their types. A separate checked handle
   and run for values are fine if needed. Share the checker,
   binding code and ordering work where practical.

## Work and limits

- Give all declarations, R and every type supplied to none one
  shared allowance of 65,536 expanded type nodes. Count R once.
  Check the result type independently against 128 levels and
  65,536 nodes including Set. Keep the per-expression depth
  limit of 128. Share 65,536 expression occurrences across all
  roots, counting repeated syntax per appearance. Reject an
  excessive row count before reading elements or allocating for
  that count. Share the 1,048,576 static structural visits across
  all expressions including each comparison with R.
- Reuse the [3.5 run allowances](3-5-filter-project.md#work-and-local-limits)
  across evaluation, ordering and coalescing. Executions cannot
  exceed checked occurrences here. Keep the Number guard and
  exact typed comparator. With m expressions, use at most
  O(m log(m+1)) whole-row comparisons outside evaluation and
  O(m) row references and links beyond expressions and results.
  Charge serialization separately. Report counters, copies,
  retained sizes and costs outside the meters, including open
  aggregate Text, byte and integer work.

## Evidence for merge

1. Exercise [§15](../../vectors/alg2/relations.md#15-which-expressions-supplied-the-question)
   through public operations. Translate the five handoff items
   by hand. Use the stated argument types and values. No CBOR
   program parser. The items check and execute 2, 2, 10, 2 and 7
   occurrences respectively. Check every schema, result, digest
   and contributor group. Reuse the three-expression plan across
   all bindings and trace both attachments. Check the Number
   projection and both empty-record encodings. Change submitted
   arrays and inspected copies. Earlier runs stay fixed.
2. Cover the [§4 fragments](../../vectors/alg2/program-bytes.md#4-syntax-distinctions)
   in scope. Refuse bad arity, malformed rows, a scalar or Set
   schema, a current row in a dead arm, a relation used as a
   value, a leaked binder and a wrong last expression after equal
   rows. Accept reuse of the same binder name in two separate
   row expressions. Test a tuple row and a mismatch within an
   empty Set field. A bad unused binding wins over a later
   Number stop.
   Put a stopping comparison before a simple last row and then
   after it. Use executed counts to show sequence order.
3. With zero expressions, row depth 127 fits and 128 stops at
   check time. A tuple R of 65,533 Bools fits with its Set and
   empty payload at 65,536 nodes. One more Bool checks but stops
   at run time. One more again stops at check time. With R an
   empty record, 65,536 shared empty record expressions check.
   One more stops before the first entry is read. Separately,
   declare a value parameter of a tuple of 1,023 Bools and use
   a separately supplied equal R. Check 1,024 references to it
   at 1,048,576 static visits. One more stops. Repeat fitting
   checks on a shared meter. With no expressions, use the same
   tuple of 32,767 Bools for R and a parameter. Together they
   use exactly 65,536 supplied type nodes. One more Bool
   parameter must stop the check.

   Test both allowances across expressions. Starting with
   literal true, form `and(E,E)` fourteen times. Two records
   that each hold this expression in one Bool field use 65,536
   occurrences. Negating one condition stops the check.
   With R = {a Option(T)} and two rows of `none(T)` in field a,
   T a tuple of 21,843 Bools uses 65,534 supplied type nodes.
   Adding one Bool to T stops the check.
4. Use R = {flags List(Bool)}. Two references to one checked
   row of 65,529 flags give one result at exactly 65,536 nodes
   with contributors [0,1]. One more flag stops. Exercise the
   comparison allowance across expressions and ordering. In each
   of two expressions use 512 equalities of two equal 1,023-flag
   list parameters, joined by a balanced conjunction, as the
   condition choosing an empty record in either arm. The two
   evaluations spend 1,048,576 components. Ordering must stop
   before visiting another component. One expression alone fits.
5. Construct 4,096 one-field Time records by expression with
   values (i × 37) mod 64 at positions i. Recover every group
   in order with at most 65,536 whole-row comparisons. Bindings
   and expression checks never repeat per run position.
6. Show named failures for dropping a duplicate contributor,
   retaining sorted positions in place of expression positions,
   inferring R from the first expression, accepting a current row,
   and charging duplicate payloads to the final Set. Also show
   a named failure for each per-expression reset of structural
   visits, occurrences or the supplied type allowance for `none`.
   Use disposable copies, timeouts,
   bounded heaps and at most four workers. Follow branch npm
   safeguards. Run the private check and unchanged 101 claim
   cases on Node 24.0.0 and 24.14.0.

Change only `typescript/src` and `typescript/test`. Leave new
expression forms and all other new operations for later. No
dependency, workflow, command, service trial or archive changes.
