# 3.47 · Which tool records produced each value?

**Landed in [PR #339](https://github.com/bombadil-labs/rhizomatic/pull/339) · historical brief** for [Unit 3](../../ALG2.md#unit-3).
One private TypeScript PR by Opus 5.5. Run the other
[exit example](../../vectors/alg2/two-tools.md) from its
program bytes. Why can a correct value set hide a false
match for b? When do two mappings support the same ship?
Which empty answers does the reader need even after
withdrawing both mappings?

Start with [pressure test 1](../../spec/alg2/pressure-tests.md#1-can-a-stranger-connect-two-tools-without-teaching-them-each-others-vocabulary),
[relations §§13 and 21](../../vectors/alg2/relations.md),
[Connect](../../vectors/alg2/connect.cbor) and
[program bytes §13](../../vectors/alg2/program-bytes.md#13-which-withdrawal-changed-the-alert).
Use [01 §§1–2](../../spec/alg2/01-values.md),
[02 §§1–3](../../spec/alg2/02-assertion-bytes.md),
[03 §§1–3](../../spec/alg2/03-proofs.md),
[04 §§1–5](../../spec/alg2/04-coverage.md),
[05 §§1–3](../../spec/alg2/05-typed-bytes.md),
[06 §§1–3](../../spec/alg2/06-receipts.md),
[07 §§1–4 and 6](../../spec/alg2/07-relations.md),
[08 §§3–6](../../spec/alg2/08-discovery.md),
[09 §§1–5](../../spec/alg2/09-programs.md),
[10 §2](../../spec/alg2/10-observations.md),
[11 §§1–4 and 6](../../spec/alg2/11-program-bytes.md)
and [13 §§1–2](../../spec/alg2/13-invocations.md).

## Collect values in a pinned program

1. Extend the [program summary](3-44-threshold.md) with
   exactly `["collect", V]`. Reuse [3.15](3-15-collect.md).
   Accept any supported result type U of V and emit Set(U).
   Keep nested collections intact. Support several fields
   and mixtures with count. Preserve the reducer sequence
   even when the result fields have a different order.
2. Check the grouping expression and every V in the scope
   of the input row, including unused instructions and
   empty inputs. Decode literals and type items in program
   context. Check binder names against the entire program.
   Record every referenced value parameter including one
   used only in V. Expose each V's span and each reducer
   tag on the plan. Keep the existing names in declaration
   order. Give E first at path `[3]`, then each V at
   `[4,i,1,1]` for reducer ordinal i. Count has no term.
   Preserve type sharing and charge the expanded type
   per appearance. Keep the landed shape,
   order and name checks. Malformed supported forms give
   invalid-program at the instruction with its import
   prefixes. Sum, mean, list and first still stop locally
   on the tag before their operands. Preserve the other
   local stops and the supplied summary entry.
3. Evaluate keys for all input rows. Run V once per
   member of a requested group per collect field, in
   request order, reducer order and ascending input
   position. Keep all producers of each distinct element.
   The count reducer counts group rows. Keep an empty
   set for a requested miss. Produce no output and run
   no term for an unrequested group.
4. Use the existing plan, run and SummaryRun inspection.
   From one element in a result row and a reducer ordinal
   reach all its producer positions without a group scan,
   any callback or re-evaluation. Keep producers in
   ascending input order. A reader must be able to follow
   the earlier instructions through projection, expansion,
   joins, correction ports, calls and signed reads. Preserve
   fresh copies and the existing misuse errors. No history
   inferred from equal values.

## Work and scope

Keep the [3.46](3-46-handoff.md) limits and reservations.
The type and payload of each summary still fit 65,536
expanded nodes together. Use the lesser of that bound
and the remaining run allowance of 4,194,304 nodes for
expand, join and summarize. Check the minimum before
grouping, including every empty Set node. Charge each
distinct payload once per group and field when admitted,
before starting another reducer. Charge the program meter
only for a completed instruction. Count every evaluated
term in both applicable expression allowances. Preserve
3.15's comparison, arithmetic, link and storage bounds.
No allocation proportional to all groups times all inputs.
List work and storage outside the counters.

Use only typescript/src and typescript/test. No dependency,
vector, spec, archive, other witness or public API project.
Keep the tests independent of lab accounts. Leave the
Engineering-first order, grant operands in program rules,
other operators, publications, Basis and Replay to later
work. No new interpreter or tool-specific code in src.

## Evidence for merge

1. Derive the nine cases of [two tools](../../vectors/alg2/two-tools.md)
   before running the witness. Use the actual Connect bytes
   and independently check the pin, instruction shapes, all
   body Refs, typed results and the nine concatenations.
   Derive the site, request, work and producer positions from
   the contract. Never take expected values from the runner.
   Supply real signatures for author, receipt and observation
   proofs. Run all nine on one checked plan. Also run
   variations 0a and 0b. Run the variation of 09 with
   E revision 03 too. Each of its two tests costs 18 rule
   steps, with 851 ordinary steps in the program. Ask every
   decision in order, including both corrections. Check
   exact callback order and no retries. With both outputs
   each of 01–03 checks 241 ordinary occurrences and 92
   rule occurrences. Each executes 40 instructions, takes
   eight steps and reserves 17 slot positions.

   | Both outputs | 01 | 02 | 03 |
   |---|---:|---:|---:|
   | Ordinary / rule steps | 851 / 0 | 492 / 42 | 89 / 84 |
   | Operand rows / result nodes | 167 / 776 | 101 / 526 | 27 / 235 |
   | Uses / distinct entries | 21 / 21 | 21 / 19 | 19 / 15 |
   | Entry links / logical question octets | 42 / 2,129 | 40 / 2,095 | 34 / 1,863 |
   | Cumulative checks / entries across them | 8 / 74 | 8 / 79 | 5 / 37 |
   | Lookups / verifications | 42 / 44 | 38 / 41 | 30 / 34 |
   | Candidates / delivered octets | 99 / 27,343 | 92 / 25,176 | 76 / 20,573 |

2. Run 01–03 with each selection and both orders of
   the two labels. Permute arguments, table, assignments,
   tools and delivery of candidates. Derive changed
   positions from each order. Check declaration order of
   outputs. Contributors alone skips 0 and 39. Answer
   alone needs 38. Both need the two corrections even
   at 03. Compare the fixed-slot and context routes.
   Deny the last correction before any store callback.
   Add unreachable holdings and require identical work.
   Withhold each distinct answer alone in 01–03, all
   55 runs. Require the first refusing site, the exact
   requests, no partial handle and no later instruction.
3. Arm every callback after success. At 01 trace block
   and ship to the signed responses in both directions.
   Identify the unmatched among e,s,b, where t and r
   fell out and why the build verdict still reached 32.
   At 02 follow w and both reused entries to the proof
   and author of n. Distinguish this from 07 and 08.
   At 03 trace the requested empty group. At 04 show
   the dispute. At 05 distinguish all three links and
   both producers of ship. At 06 show exactly why q
   fails. At 09 follow the correction of e while m survives,
   including the empty component answers.
4. Run [relations §21](../../vectors/alg2/relations.md#21-which-acts-support-each-collected-finding)
   through small programs for the supported forms. Check
   the K permutation, element producers through expansion
   and projection, multiple reducers, empty requests,
   unrequested groups and nested values. Include two
   calls with changed value arguments used only inside V,
   a case binder, a typed none, a literal, an unused bad
   term, an import fault, malformed collect, duplicate
   names and deferred controls. Check the plan's names,
   tags, expression paths and byte slices. At 39 the spans
   of E and V are [5474,5543) and [5561,5579) respectively.
   The whole `["collect", V]` form at `[4,0,1]` spans
   [5552,5579).
   Test forged handles, bad positions, caller mutation,
   repeated and nested runs on one meter.
   Replace only obsolete deferrals.
5. At 01 fit the exact occurrence and node totals and
   stop one short. The first 39 instructions spend 759
   result nodes and 837 ordinary steps. With a cap of 773
   the minimum of 15 for the last instruction must stop
   before grouping. With 775 the last distinct Text stops
   after all 851 steps. Both leave 759 nodes charged.
   Isolate a distinct element that crosses the
   remaining limit before a later term and a duplicate
   that fits. Follow a completed summary by a join or
   expand over the remaining allowance. Exercise this
   across a call. A local stop precedes the next read.
   Test a large shared inferred type with a small input.
   Use lowered limits and bounded inputs.
   Close two further gaps from 3.46. For S of width two
   and separate H and P of width one each, assert four
   reserved positions. For known D and computed roles
   with a later fixed read, fit the combined uses and
   stop one short at the correction before its first pin.
   An earlier independent read must already have run.
6. Show each fault caught by a named test run alone,
   clean then mutated, restoring from a saved copy and
   comparing bytes. Use disposable copies.
   - Skip a bad unused term. Omit a parameter used only
     in V. Permit a later binder collision. Defer collect.
     Check a deferred reducer's operands too early.
   - Evaluate V for unrequested rows. Flatten a nested
     set. Count distinct values instead of acts. Drop
     the second ship producer. Return group offsets.
     Index by result field order. Lose the K permutation.
     Reuse a child's first term result.
   - Admit b by taking the context and field from separate
     mappings. Coalesce q's repeated positions before
     checking uniqueness. Allow an unproved mapping.
     Drop the author filter at 7 and require 0a to fail.
     Drop the signer filter at 8 and require 0b to fail.
     Suppress on a dispute. Skip the source correction.
     Accept a withheld empty answer. Reissue n's proof.
   - Omit empty Set nodes. Charge a duplicate twice.
     Delay the distinct element check. Reset the allowance
     at a call. Omit the completed summary charge. Skip H
     or P in width reservation. Use only D to decide known
     uses. Omit mixed entry links.

   For policy faults edit a scratch program and recompute
   its pin. Require a behavioral assertion to fail even
   with that new pin accepted. Never edit shared bytes.

Run typecheck, the full private suite and the unchanged 101
claims on Node 24.0.0 and 24.14.0. Compare claim bytes.
Report costs, uncertainties, test repairs and any fault
that survives. Stop and report a contract contradiction.
