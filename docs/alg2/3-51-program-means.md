# 3.51 · What did the mean count?

**Landed in [PR #363](https://github.com/bombadil-labs/rhizomatic/pull/363) · historical brief** for [Unit 3](../../ALG2.md#unit-3).
One private TypeScript PR by Opus 5.5.

At 05 why does one mean favor shipping while the other
is exactly zero? How can a new mapping change the first
without adding a single source term? Can an offline reader
tell a tie from a score they could not establish?

Start with [Replay §§26–27](../../vectors/alg2/replay.md#26-what-did-the-mean-count),
[relations §§5 and 19–20](../../vectors/alg2/relations.md),
[two tools](../../vectors/alg2/two-tools.md) and
[pressure tests 1 and 12](../../spec/alg2/pressure-tests.md).
Read [01 §1](../../spec/alg2/01-values.md),
[04 §§1–5](../../spec/alg2/04-coverage.md),
[05](../../spec/alg2/05-typed-bytes.md),
[06 §§1–3](../../spec/alg2/06-receipts.md),
[07 §§1–4 and 6](../../spec/alg2/07-relations.md),
[09](../../spec/alg2/09-programs.md),
[10 §§1–3](../../spec/alg2/10-observations.md),
[11 §§1–3 and 6](../../spec/alg2/11-program-bytes.md),
[12 §1](../../spec/alg2/12-result-bytes.md),
[13](../../spec/alg2/13-invocations.md),
[14](../../spec/alg2/14-basis.md) and
[15](../../spec/alg2/15-replay.md).

## Finish the six reducers in programs

1. Admit `["sum", V]` and `["mean", V]` in a program
   summary. Reuse [3.14](3-14-means.md) on the same terms
   as [3.50](3-50-ordered-choices.md) for the other reducers.
   Check V on A, in program context, with the whole namespace,
   literal and type checks, local scope and value parameters.
   Require Number exactly. Sum and mean each return Option(Number).
   Keep declaration order for checks. Check tag and arity,
   then room for the Option before V. A static fault belongs
   to the containing instruction even when idle. Apply the
   ordinary import prefix. Keep local stops for expressions
   and instructions still outside the witness.
2. On the instruction plan retain each numeric V’s exact
   span at [4,i,1,1], where i is the reducer ordinal.
   Keep grouping first and reducer expressions in declaration
   order, every occurrence included. Keep names, tags and
   directions (null for numeric reducers). Include a parameter
   used only in V, even under an unchosen arm or with no
   participating rows. Keep both operand links even on a
   self summary. Follow the same demand and candidate rules
   through calls, Basis inputs and sparse calculation.
3. Use one evaluator on supplied rows, in the authorized
   execution, on a received Basis and in offline repetition.
   Run the grouping expression once per A row. Visit K in
   typed order and the fields in declaration order. For each
   numeric field visit the complete group in ascending A
   position. Count a term per row including equal values and
   zero. No V on a miss or on an unrequested row. Return
   None on empty. Otherwise seed with the first Number, add
   each subsequent term immediately and reduce after each
   operation. For mean divide by the exact group size once,
   even on a singleton. Return Some, including Some(0).
   Evaluate a repeated V separately for every field.
4. Keep the links of SummaryRun. From each output position
   recover its actual K position and ascending group through
   the result permutation. A numeric field uses that whole
   group. When its input was a projection, follow each group
   member to all contributors. No new wire data or duplicate
   table of terms. Keep the ordered and collected links of
   other fields. Preserve calls with equal types or values
   as separate instances. A calculated Basis describes what
   follows from its reported inputs. Verification must still
   establish the evidence and reproduce the items.

## Local work and stops

- Keep [3.14’s charges](3-14-means.md#execution-and-local-cost)
  and [3.13’s arithmetic](3-13-sensors.md#local-allowance).
  One fresh arithmetic budget of 1,048,576 units per summary,
  shared by grouping, all terms, implicit additions and mean
  divisions. Charge actual reduced widths. Arithmetic adds
  no expression occurrences beyond the written expressions.
  Preserve term, comparison, type, level and binding guards.
- For r reducers, each numeric field adds one Option type
  node beyond the r reserved type nodes. Keep the other
  fields’ type costs. Reserve the minimum payload before
  grouping, then one Number per nonempty requested group
  per numeric field before any reducer runs. Preserve
  [3.50’s](3-50-ordered-choices.md) later charges for
  variable payloads. Limit a result to 65,536 combined nodes
  and the remaining shared nodes, whichever is smaller.
- Keep the current program and calculation totals across
  instances. Charge operand rows before the operation and
  count executed expressions as they run. Only completed
  summaries, joins and expansions spend the shared result
  nodes. Keep charges on interruption. A local crossing
  throws ExecutionLimit with no outcome. Keep semantic
  refusals, verification negatives and host errors distinct.
- For s participating rows, h nonempty groups and q numeric
  fields expect s×q term evaluations, (s−h)×q additions
  and h divisions per mean field. Reuse the grouping index.
  Keep one accumulator per current field and no work
  proportional to all groups times all input rows. Document
  any new costs outside the meters.

## Evidence for merge

Derive expectations before witness calls. Record derivations,
stops, gaps and private compositions for the Rust export.

1. Rebuild both program files from their declarations and
   earlier fixtures. Check §26’s six items, four levels and
   all 96 reports against a separate exact model. Check each
   group, projection contributors, result permutation, both
   result records, distinct counts and all six concatenations.
   Calculate after transport and verify offline with no store.
   Run Answer and Candidates at their own levels and compare
   with independent bytes. Check level mismatches. Drop credit
   from an idle-looking case and require rejection at inputs.
   Change a total, a denominator and Some(0) to None separately.
   Use well-formed edits and fresh addresses. Require negative
   calculation and verification with the original inputs.
2. Rebuild Weigh from Choose through 44. Check §27 including
   both credit changes at 05, both revisions at 09 and the
   co-signature case. Derive the expected questions from
   holdings, with §25’s exact uses and entries. Compare
   results with the §26 model. At 05 trace each source term
   through both summaries’ inputs to its mappings, components,
   bodies and matching proof rows on execution and again
   on the calculated Basis. Check verification separately
   after routes close. Test both withheld answers and the
   edited tie. Check a change to one signed input in a
   received response with consistent recalculated outputs.
   Show what calculation accepts and verification refuses.
3. Run [relations §20](../../vectors/alg2/relations.md#20-which-readings-did-the-mean-count)
   in programs. Start with the supplied expanded rows and
   project distinct ratios in the program. Match the published
   standalone results, including both different expressions,
   empty groups, missing requests and cancellation. Follow
   1/50 to c and h. Also run §5 with all six reducers together.
   Check at least one child summary called twice on different
   credits and one summary fed by a selected call port. Carry
   both through calculation and offline verification.
4. Run §26’s edits and controls standalone and in a resolved
   graph, including an import prefix, the idle instruction
   and both single-output selections. Test a value parameter
   used only inside a numeric arm that never runs, expression
   spans, mixed tags, the repeated V and binder scope. Keep
   the superseded stops as controls. Include forged handles,
   wrong tags, fresh inspection arrays, meter reuse and fresh
   process loads of changed source modules.
   Close two #362 gaps. In §24’s repeated-pair control check
   both spans within one order. Calculate a Basis that omits an
   undemanded root value parameter. For example, append
   spare of type Key to Prefer, mask 0, requests {t}. Use
   just the preferred-writer test once then twice in winner’s
   order, leaving verdicts alone. Expect four extra expression
   lookups in the sparse walk (eq, field, row, param) and
   no extra executed occurrences. Use the existing calculation
   meter without exposing any private evaluator key.
5. Fit and cross by one on both execution and calculation.
   At {t}, mask 7 and credit 1 expect 3 instructions, 10
   operand rows, 91 executed occurrences and 40 shared result
   nodes. Projection spends 3×7 occurrences. Each summary
   row of A spends 2 for grouping and 6 twice for V.
   Each result needs 10 type nodes, 5 for the K payload,
   3 initial field nodes and 2 Some payloads. At shared
   limit 37 the second summary stops before grouping.
   At 39 it stops after grouping and before V. Those two
   crossings leave 63 and 67 executed occurrences.
   In the full run byMapping spends 54 arithmetic units
   and bySource 30 (12 per addition, 6 per division).
   At both crossings bySource has spent none. Check a
   later child crossing and an interrupted nonempty reducer.
   Use [3.14 evidence 4](3-14-means.md#evidence-for-merge)
   for the exact arithmetic fit, a division crossing, the
   changed accumulation order and a shared allowance across
   fields. Check that two separate summaries can each fit.
   Check declared type costs and order of faults. Use
   modest growth controls for many groups and one large
   group. Count actual row visits by numeric reducers
   after grouping, including any row inspected and skipped.
   Expect exactly s×q visits per summary, six for byMapping
   and four for bySource in the full case. Empty requested
   groups visit no rows. Bound larger cases on paper.
6. In a disposable copy run focused single faults. Each
   named test alone must pass first and then fail for the
   intended reason. Restore from saved bytes and compare
   after each. Report survivors, repairs and approximations.

   - Accept Text. Unwrap Option implicitly. Skip an idle
     fault. Drop the second V span. Lose a parameter used
     only in a numeric arm. Skip the extra Option type node.
     Collapse a repeated order span. Omit order terms from
     sparse binding checks.
   - Deduplicate equal terms. Drop a zero. Return Some(0)
     on empty. Return None on cancellation. Divide by all
     input rows. Reuse total’s V for avg. Skip singleton
     division. Round the credit to binary64. Run V on an
     unrequested row. Run reducers in field-name order.
     Scan all A rows for each requested group.
   - Use a group ordinal as an input position. Ignore the
     output permutation. Keep just one projection contributor.
     Share a summary across child calls. Treat the co-signature
     as the author proof. Trust the reported average.
   - Ignore Some payloads. Reset arithmetic per field.
     Charge implicit addition as an occurrence. Skip numeric
     terms on the calculation allowance. Reset result nodes
     at a call.

Run typecheck, the full private suite and unchanged claims
on Node 24.0.0 and 24.14.0. Compare claim stdout with the
agreed pin byte for byte. Run one heavy job at a time.
Change only `typescript/src` and `typescript/test`. Stop and
report any contradiction in the shared contract.
