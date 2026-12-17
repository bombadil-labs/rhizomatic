# 3.40 · Which mappings earn a second lookup?

**Landed in [PR #332](https://github.com/bombadil-labs/rhizomatic/pull/332) · historical brief** for [Unit 3](../../ALG2.md#unit-3).
One private TypeScript PR by Opus 5.5. Which two occurrences
caused the reader to ask for a particular proof? Why does
an empty proof answer let the reader finish when an empty
header answer stops the run? When the last read reuses an
earlier header, can a reader still see why it was wanted
a second time?

Run [program bytes §8](../../vectors/alg2/program-bytes.md#8-which-mappings-earn-a-second-lookup).
It uses eleven consecutive instructions from both handoff
programs, then reads again with keys computed from the
verified rows. Support any program within the bounds below.
The caller still pins the program and authorizes all
arguments, bindings, flows and reuse before execution.

Read [09](../../spec/alg2/09-programs.md),
[11 §§1–3 and 6](../../spec/alg2/11-program-bytes.md),
[07 §§1–3](../../spec/alg2/07-relations.md),
[04](../../spec/alg2/04-coverage.md),
[05](../../spec/alg2/05-typed-bytes.md),
[06](../../spec/alg2/06-receipts.md),
[10 §2](../../spec/alg2/10-observations.md#2-what-the-basis-contains)
and [14 §2](../../spec/alg2/14-basis.md#2-the-request-table).
Use the cases in §8 and those linked below. Preserve
[3.39](3-39-policy.md) except for the extensions here.

## Check the program before binding

1. Extend checkProgram and runProgram. Keep zero or one
   indexed slot and no imports. Accept values, where,
   project, match and bounded strict reads in any order.
   Keep the other local stops of 3.39, including calls,
   batch, multiple slots, probes and corrections. Keep
   the same expressions, declaration order and refusal
   sites. A later deferred form cannot hide an earlier
   declaration fault. Keep the standalone APIs working.
2. For values check the declared row type and every
   expression in order with no current row. Use
   [3.9](3-9-values.md), including tuple rows, empty
   sequences, per-operation limits, scope and coalescing.
   Resolve types and literal pairs from the program bytes.
   Apply 3.39's whole namespace rule to each binder.
   Expose the ordered expression spans at paths [2,i],
   checked occurrences and referenced value parameter
   positions. No relation operand supplies a row here.
3. A read takes a relation parameter or the rows of any
   earlier instruction. Check the exact index key schema
   against that type. Determine the exact response type.
   Apply both checks even with no demanded output using
   the read, and with no data. A prior body result used
   directly as body keys is invalid at the second read.
   Projecting its Ref into the correct record can pass.
   Preserve sharing of checked types. Compare against
   the bounded index schemas without expanding an arbitrary
   inferred operand into a fresh tree per use.

## Run in declaration order

1. Use 3.39's binding, demand marking and preflight.
   Check even unused arguments and slot bindings. Snapshot
   all columns and routes before callbacks. Require answer
   functions if any strict read is demanded, even with
   empty computed keys. With none demanded use the empty
   sequence preflight. No permission depends on future rows.
2. Execute each marked instruction once at its position.
   Use the actual checked results. A projection or match
   between two reads must finish before the second read
   issues a question. A local stop there permits no later
   callback. Do not run an unmarked instruction. A read
   on zero keys is an executed step with a typed empty
   result and no requests.
3. Carry **one** [3.25 comparison](3-25-reuse.md)
   through the program. Extend the landed loop so that
   keys can become known one step at a time. Each read
   still uses the whole slot. Build its questions in key
   then column order, then run the three acquisition passes
   with the existing snapshots and reuse. Preserve each
   component name at equal coordinates. Reuse only by
   column and whole question. A body candidate at an
   incoming read cannot answer a later body request.
4. Keep all earlier encounters, qualifications and distinct
   strict answers in the comparison. Finish the current
   read before deciding identity-conflict then incomplete.
   For a step adding strict answers check implied rows
   over the cumulative distinct strict entries. Assemble
   each passed step with [3.23](3-23-strict.md) for use
   by later instructions. Never rerun earlier steps.
   Stop at the first refusal and report only its reason
   and original instruction site. Keep the symbolic
   comparison for tests internal and return no handles
   from such a run.
5. On success retain the sealed run, the single sequence
   and the 3.39 inspection paths. From each read reach
   its operand, step and local demands. From each use
   reach its distinct request number. Keep the reverse
   step-to-instruction mapping and every local contributor
   and miss. For values retain the 3.9 run and expression
   positions for every output row. Keep the checked
   arguments and all intermediate and rejected rows
   inspectable by position. Inspection never calls out,
   searches the program or reevaluates an expression.
   Keep unfinished comparison state private. No exported
   helper may let a caller seal a sequence or program run
   from invented links or inspect a partial program run.

## Work and limits

- Keep the 3.39 ceilings and host rules. Count all read
  declarations against 16, even unused ones. Apply the
  landed type, depth, occurrence, execution and ordering
  limits per operation. Count expanded declaration sizes
  even on shared inputs. Use the checked values directly.
- Keep one set of 3.25 budgets across demanded reads.
  Before callbacks reserve the known slot widths and
  logical uses of reads with parameter keys. Count slot
  width once per demanded read, including computed and
  empty ones. Reserve the uses of a computed read when
  reached, before any callback for that step. A future
  computed key count cannot be required in advance.
  Preserve 3.39's refusal before any callback for 1,026
  known uses. Keep the 1,024 slot entry and 1,024 use
  limits separate. Charge every logical question including
  repeats, every distinct demand and all deliveries under
  the existing octet, candidate and fraction limits.
- Report marked and executed instructions, reached steps,
  assemblies, checked and executed expressions, distinct
  and reused questions, acquisitions and retained links.
  Keep 3.25's bound on cumulative implied checks and
  distinguish local assembly checks. No scanning earlier
  results for reuse. Account for temporary copies and
  work outside the counters. Reusing a plan or a meter
  never reuses answers or computed keys across runs.

## Evidence for merge

1. Independently derive §8 before running the witness.
   Rebuild the program, compare the eleven instructions
   with both files and check every digest. Use signed
   evidence from [Withdraw](../../vectors/alg2/handoff.md#4-what-must-travel).
   Check every selection, instruction, key order, row,
   decision, group, link, demand, miss and callback.
   Trace a from again through d to the proof match and
   back through ids to both incoming rows, their local
   demands and the two values expressions. Repeat after
   losing b's proof. Require fresh positions on the
   reused header. Run all 49 deliveries on one plan
   selecting checked, with exact request prefixes,
   results or sites. Rebind report and budget too.
2. With all three labels selected at Withdraw derive
   these counts. Give each incoming response both
   mapping bodies. Give each body or proof response
   just its own mapping body.

   | Work | Count |
   |---|---:|
   | Checked / executed expression occurrences | 65 / 144 |
   | Executed instructions / steps / assemblies | 12 / 4 / 4 |
   | Logical uses / question octets | 8 / 791 |
   | Distinct requests / reused uses | 6 / 2 |
   | Cumulative checks / entries across them | 3 / 12 |
   | Lookups / verifications | 12 / 14 |
   | Candidates / delivered octets | 32 / 9,335 |

   Instruction 0 spends ten steps. Each position filter
   spends six per wrong position and eleven per right
   one. The match at 4 spends twelve, ids eight, issued
   ten, verified twenty-eight and d eight. Check short circuits,
   duplicate and empty values, and expressions with
   a binder colliding with a later instruction.
3. Run [Inspect](../../vectors/alg2/programs.md#2-evidence-for-an-additional-output)
   without its parent, under the stipulated authorization.
   Include the hit, covered miss, empty keys, missing
   response and additional output. Keep a read on
   parameter keys after a pure instruction. Add two
   columns, reverse them, keep equal contributors and
   preserve one completed miss. Check different names
   at equal coordinates and an inventory disagreement
   across reads. Carry a cutoff and effective time
   to a computed read. Change a route and earlier
   replies during callbacks. Check nested and repeated
   runs on one meter, thrown errors, inspected copies,
   forged handles and bad positions.
4. Put a skipped instruction before a computed read.
   Expose a symbolic identity conflict between an
   earlier answer and a candidate on that failed read,
   as in [coverage §12](../../vectors/alg2/coverage.md#which-conflict-wins).
   Check the original site, both column orders and
   incomplete with real addresses. Move a separate
   demanded failure ahead of it. The later question
   must never be asked.
5. Check exact fits and one over for the read count,
   cumulative uses, logical question octets, candidates
   and delivered octets. Private lowered bounds are
   fine. Seven uses stop §8 before again can reuse
   anything. Five distinct demands stop before the first
   proof pin. Also demand a computed read first and
   a read on parameter keys later. Give each one key
   and one column. With a use limit of two both fit.
   With one, the later use is already reserved, so the
   computed read stops before its first callback.
   Split a fraction charge across reads.
   Put a small stopping expression between reads, then
   leave that instruction undemanded. Preserve all older
   tests except obsolete deferrals. Replace each of those
   with its new outcome and retain a deferred control.
6. Give each fault a named small test. Run it alone green
   then alone red on a disposable mutant. Restore from
   a saved copy and byte-compare after each.
   - Permit row inside values. Ignore a bad final
     expression. Drop a repeated contributor. Report
     sorted row numbers as expression positions.
   - Accept the wrong key schema on an unused read.
     Read parameter keys in place of computed ones.
     Skip a read on empty keys. Demand all declared
     reads. Ask a later question before an intervening
     operation stops.
   - Answer a body question from an incoming candidate.
     Index reuse by local position. Lose a second use.
     Merge equal coordinates across names. Repeat a
     callback for an equal computed question.
   - Restart inventory or identity at a computed read
     (test each). Check implied rows only within each
     step. Give incomplete priority over a reached
     conflict. Report the compressed step ordinal.
   - Reset the logical use, delivered octet or fraction
     allowance between reads (test each separately).

Leave publication, authority checks, imports, call
instances, additional operations, Basis and Replay to
later work. Change only typescript/src and typescript/test.
Keep the provisional witness and 101 claims unchanged.
Run typecheck, the full private suite and the claims
on Node 24.0.0 and 24.14.0 under the branch safeguards.
