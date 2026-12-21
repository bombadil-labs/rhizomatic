# 4.28 · Which readings are exactly at tolerance?

**Agreed** for [Unit 4](../../ALG2.md#unit-4).
One private TypeScript PR by Opus 5.6. Only typescript/test
may change.

Why does h disappear under Strict while b stays? The
differences at b and f are both zero. Which has a ratio?
Can a recipient tell that the sender changed a rejected
reading, even with identical Answer and Candidates?

Use [Replay §56](../../vectors/alg2/replay.md#56-which-readings-are-exactly-at-tolerance)
and [relations §19](../../vectors/alg2/relations.md#19-are-the-sensors-within-tolerance).
Read [01 §1](../../spec/alg2/01-values.md),
[02 §1](../../spec/alg2/02-assertion-bytes.md),
[05 §§1–2](../../spec/alg2/05-typed-bytes.md),
[07 §§1–2 and 6](../../spec/alg2/07-relations.md),
[09 §§1–5](../../spec/alg2/09-programs.md),
[10 §§1–3](../../spec/alg2/10-observations.md),
[11 §§1–3](../../spec/alg2/11-program-bytes.md),
[12 §§1–2](../../spec/alg2/12-result-bytes.md),
[13 §1](../../spec/alg2/13-invocations.md),
[14 §§1–3](../../spec/alg2/14-basis.md) and
[15 §§1–4](../../spec/alg2/15-replay.md).
This closes the expression cases in the
[coverage inventory](4-coverage.md). Source indexes wait.
No new operations, limits, API, transport, credentials or
changes to the 101 claims.

## Evidence for merge

1. Rebuild both programs from §56. Compare the original
   with the committed bytes and both with the pins. Derive
   expectations separately with exact integers and fractions
   before consulting any witness output. Keep the derivation
   with the tests for the Rust export. Check every intermediate
   row, including i's rejection and §19's four standalone digests
   for Input, Differences, Inclusive and Strict. Check the typed
   empty input under both settings. Omit raw instead and require
   invalid-binding at the root. Distinguish collapsing c when
   forming the Set from refusing a duplicate in encoded bytes.
2. With each policy on both programs run Answer and Candidates
   directly, produce Basis at Basis and retain Replay at Replay.
   Check the actual execution decision, output labels, rows,
   exact result bytes and what each interface discloses. Answer
   exposes no candidate. The Basis produced at Basis equals
   the one retained at Replay. Use the independent bound
   questions of §56 to check the six items and the level table.
   Check the Set edit's Replay table and derive the other
   levels from its pin. Check the honest rerun with changed i
   under its own and the original question, then mix its Basis
   with the original Evaluation as in §56. Use the verification
   counters to distinguish a failed invocation comparison before
   execution from a failed Basis comparison after execution.
   As in [§19](../../vectors/alg2/replay.md#19-what-survives-a-change-in-disclosure),
   also check all four levels by offline verification with
   independent permission for the full evidence. Each claim
   passes under its own choices and fails under every other
   level, the other policy or the other pin. No request or
   route is needed. Deny execution and check that nothing
   runs or is retained.
3. On execution and on calculation from transported Basis,
   start at each Answer row. Follow shown, kept, diff,
   readings, opened and numeric to the exact raw tuple. At
   each hop assert the positions and actual values against
   the independent model. Start separately from every
   designated difference, including rejected alternatives.
   Check both filters' complete decisions and every expansion
   range. For the edited expansion open each Set with
   inspectItems and check both link directions. Distinguish
   two written producers from one element and one expanded row.
   Check §56's two changed Bases at fresh addresses. Inspect
   the actual changed Text at i on calculation. No stale input
   or earlier eligibility decision may substitute for it.
4. Costs below are local to this witness. On execution and
   calculation fit and stop one below each total for the two
   original full runs. Check the six per-instruction occurrence
   charges. Changing the expansion adds 72 occurrences per run,
   with the same operand rows. Empty raw spends zero of both.
   At one occurrence below the full run check the last step
   reached as well as the stop, using available counters.

   | Policy | Operand rows | Executed occurrences in order | Total |
   |---|---:|---|---:|
   | Inclusive | 45 | 36, 32, 136, 224, 125, 28 | 581 |
   | Strict | 42 | 36, 32, 136, 224, 120, 7 | 555 |

   The first four expressions take 4, 4, 17 and 28 visits
   per row. The Set variant visits 1 + 2 × 6 instead of 4
   at opened. In kept all eight rows spend five visits on
   the first gate. Six spend ten more reaching the lower
   bound. The upper bound costs five for each of five or
   four rows respectively. Each shown row takes seven.
   The last visit is the zero literal of ne. Without it
   the last comparison and record construction cannot finish.
5. Try one fault at a time in a disposable copy, with each
   named test green alone first. Check that it fails for the
   intended reason. Restore saved bytes and compare after
   each. Report earlier stops, approximations and survivors.
   - Read the wrong tuple position. Accept the Text as numeric.
     Round the timestamps or the seconds through binary64.
     Reduce both timestamps modulo 2^64 and check the bound
     inputs. Reverse each subtraction separately. Check D in
     Candidates since the band is symmetric. Turn a zero
     denominator into Some(0). Drop a nonzero offset.
   - Open either inclusive boundary. Admit the zero baseline.
     Run the skipped upper test. Lose one repeated Set producer.
     Follow kept position as raw position.
   - Leak candidates at Answer. Accept the other level.
     Trust a changed ratio. Skip checking the rebuilt Basis
     when the output pairs agree. Forgive the final occurrence.

Follow the branch install and machine rules. Use bounded inputs
and timeouts. Run typecheck, the full suite with the spec reporter
and at most four workers, and the unchanged claims on Node 24.0.0
and 24.14.0. Compare claim stdout byte for byte with the agreed
base on each. Stop and report any shared contract conflict or
missing public capability. Report any disagreement with the
local charges before changing expectations.
