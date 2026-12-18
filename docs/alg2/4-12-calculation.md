# 4.12 · Which questions did the calculation need?

**Landed in [PR #351](https://github.com/bombadil-labs/rhizomatic/pull/351) · historical brief** for [Unit 4](../../ALG2.md#unit-4).
One private TypeScript PR by Opus 5.5.

Three readers send the same two results. One omits an answer
from x, one gives exactly the required answers, one adds a
completed miss. How can a recipient tell them apart?
Why do four of Window's 37 plausible claims wrongly keep n?
Can a recipient reproduce two different rows at one pointer
position without establishing either as an authored fact?

Complete the [conditional calculation](../../spec/alg2/14-basis.md#3-recovering-the-graph)
for programs with **no demanded correction**. Work from
[the shared cases](../../vectors/alg2/basis.md), especially
[§§17–20](../../vectors/alg2/basis.md#17-did-the-candidate-come-from-this-input).
Read 14 in full, [09 §§2–6](../../spec/alg2/09-programs.md),
[10 §§1–2](../../spec/alg2/10-observations.md),
[07 §§1–4 and 6](../../spec/alg2/07-relations.md),
[04 §§1–4](../../spec/alg2/04-coverage.md),
[06 §1](../../spec/alg2/06-receipts.md) and
[05](../../spec/alg2/05-typed-bytes.md).
Keep the [landed program scope](../../typescript/src/program.ts)
and the [4.11 prerequisites](4-11-basis-inputs.md).

## A local question

- The trusted recipient has permission to examine and
  calculate on this material. Take only a sealed 4.11
  BasisInputs and an optional meter. To start from bytes use
  the ordinary 4.9 reader, independent program resolution
  and 4.11 first. A negative at 4.11 already defeats the
  calculation. Local and received items take the same path.
- Return either a sealed description of the successful
  calculation with the inspection below or one negative
  answer with no reason, site, partial data or diagnostic.
  Keep the inputs usable in either case. No execution
  grant, verified flag, Run, Observation, new wire item,
  semantic refusal or evidence handle can result.
- Check handles, meter and any private lower limits first.
  Misuse throws TypeError. Before execution stop locally
  with Unimplemented if any marked instruction in any
  instance is correct, even after an earlier read. An
  idle correct or unused import does not stop this check.
  Count this scan. Other unsupported operators already
  stop at program checking. No supported operation here
  can give `ambiguous` or `cycle`.
- No ambient or caller-supplied responses, hooks, lookups,
  decisions, previous runs, proof checks or full invocation.
  No synthetic revisions, receipts, trust, permissions or
  parameter values. Never turn a conditional row into an
  authenticated one. Preserve the boundary through direct
  helper imports. Leave earlier entries and checks intact.

## Follow the marked calculation

1. Use the demands, declarations, selected ports, bindings
   and links of the supplied description. Do no new resolution,
   marking, binding walk, decoding or whole-item hashing.
   Within each instance run the marked instructions once
   in declaration order. Run each call in place. Produce
   every argument once in parameter order, including ignored
   arguments. Evaluate value arguments in the caller and
   retain the relation producers. Calculate all selected
   child outputs. Link each returned port to its own child
   output, even for equal values, equal pins or no instructions.
2. Use the landed checked expressions and relation operations
   with the actual Values. Handle values, where, project,
   match, expand, join and summarize with count and collect.
   Keep existing type, arithmetic and ordering checks.
   Root bindings are sparse at the **original** ordinals.
   A declared value parameter absent under 4.11 cannot
   be read. Avoid a full-environment requirement or a
   placeholder. Preserve the complete-binding check on
   existing entries. If a sparse path shares an evaluator,
   keep its inputs checked and inspection truthful. In
   particular no bindings list may contain an undefined
   value or invented argument. A broken internal invariant
   throws. A local limit still stops the calculation.
3. Each read uses the actual typed key Set at that point.
   Use the effective slot of that instance. Visit each
   key in typed order, then each component in slot order.
   Resolve the complete triple of component identity by
   name, index and exact typed key, including schema and
   every constraint. An index by the 4.11 component number
   is sufficient for the name. The table order compares
   encoded keys. It determines neither this visit order
   nor the typed result order.
4. Charge and look up each use, including repeats. The
   first absent triple defeats the check immediately.
   Keep every supplied miss and every repeat of it. Distinct
   names with identical coordinates still need separate
   entries. Use the same entry at every occurrence of its
   triple. Every supplied response here already carries
   strict rows. An empty Set of keys still gives a typed
   empty result and no use. An empty response for a key
   still needs its entry.
5. After finding all responses of that instruction, merge
   whole typed rows by Set union. Recover every contributor
   and each completed key range. The checked union machinery
   beneath [3.23](3-23-strict.md) may help. Never use an
   evidence entry point as a way to accept claimed inputs.
   Apply just the row checks already done by 4.11. In
   particular keep distinct Pointer rows under typed
   equality even if a single authored list cannot witness
   their common position. Leave body validity, implied
   rows, signer checks, inventory agreement and authorization
   to verification against a run. Revisit the use of pointer
   positions in discovery when adding corrections.
6. After all demanded instructions, fail on any unvisited
   entry. Then compare actual outputs followed by candidates
   in each record's Text order using the recovered links.
   Stop at the first mismatch. Compare the full typed
   relations exactly, including empty results. The prior
   checks fix the field sets, types and labels. Canonical
   equality by structure suffices, including reduced Number
   pairs without multiplication. Never read a claimed
   result as an operand, skip a candidate or use a digest
   as equality. No second encoding or fraction check of
   already checked values is needed.

## What a recipient can inspect

- Keep the exact inputs. Reuse their instance ordinals,
  parameter and operand links, table order, projected
  components and immediate parent positions. Recover by
  position the argument Values, every marked instruction's
  typed results, the call arguments and child results and
  the actual value behind every observed field. Keep aliases
  separate. Distinguish idle sites and absent parameters
  from a produced empty Set.
- Preserve the local decisions and alternatives in 10 §2.
  Expose the landed operation, values and summary inspection
  or equivalent links. Follow a rejected row, a miss, a
  pair, a repeated list position and all contributors to
  a coalesced value. Follow collected elements through
  copies and calls using the checked expressions, positions,
  group and producer links. Local links may compose by
  hand as in [3.47](3-47-two-tools.md). No path enumeration
  or new general explanation language. Equal values alone
  never supply an edge.
- From a read reach its site, local slot, strict operation,
  index, keys, union and each logical use. From a use reach
  its generating key row, slot position, projected component,
  table position and response size. From an entry recover
  every use in execution order. Together with the component,
  common clock and profile, table key, schema, issuers and
  qualification this restores the question without revision.
  It is never a chapter 06 request to send. For a union row
  recover all contributing uses in slot order and their
  exact response row positions. Preserve the range for
  every key including misses.
- Use direct positional access. No repeated execution,
  searches through unrelated links or callbacks during
  inspection. Share sealed handles. Give fresh copies of
  mutable data. Bad positions throw RangeError and forged,
  proxied or wrong handles throw TypeError.

## Local bounds and order

Use the [program](3-44-threshold.md) and [collect](3-47-two-tools.md)
limits for the work that runs. The following ceilings are
inclusive per calculation. Crossing one throws ExecutionLimit
and gives no answer. Allow private reductions for tests.
A meter accumulates work even on failure or a stop and never
supplies the next call's allowance.

- Use one program budget through all calls for 67,108,864
  expression occurrences, 8,388,608 operand rows and
  4,194,304 result nodes across expand, join and summarize.
  Charge operand rows before the instruction, including
  read keys, relation arguments and both roles even when
  shared. Apply existing operation limits, including
  arithmetic and the runtime Number comparison guard.
  Keep exact result comparison separate from arithmetic
  on expression inputs.
- Here there are no store callbacks to preflight. Apply
  each read's checks **when reached**. Count one read
  against 16, then its width against 1,024 total slot
  positions, then the whole key count times width against
  1,024 total uses. Check each before expanding that work.
  Count empty reads and their widths. Each actual lookup
  counts, through the first missing triple. Distinguish
  reservations from visits. An earlier missing triple
  decides before any later read's limits.
- Bound key work over repeated uses. Charge the size of the
  complete embedded key pair per logical use against
  16,777,216 octets total, before lookup. Use bounded sizing
  before materializing bytes. Never copy a long name or
  inherited source per use. No invented request envelope.
  The index may use exact encoded pairs or structural keys.
  Avoid an all-pairs scan, host string hash chains on long
  values, a scan per question or reordering response rows.
  For example index the supplied entries once and binary
  search within a component and index. Bound key comparisons
  by the supplied and reached data times at most a logarithmic
  number of rounds. Retain the 65,536-node Set bound and
  existing strict union guard on received rows per read.
- Count preparation and declarations visited, instructions,
  arguments, operand rows, typed and expression work,
  read widths, uses, entries used, reuses, key sizes,
  lookup work, received rows, union work, links and result
  comparisons. Bound temporary data by the plans, reached
  inputs, intermediate results and links. Document scans,
  copies and inspection costs outside counters. Keep
  prerequisite and prior-run budgets separate.

## Evidence for merge

1. Derive [§§17–20](../../vectors/alg2/basis.md#17-did-the-candidate-come-from-this-input)
   independently before calling the witness. Match the
   programs, each item, each decision, every concatenation
   and count, with the two 4.11 regressions in §§17 and 20.
   Resolve from bytes and decode every claim at its digest.
   Trace 212021 in both directions, then the omission,
   extra miss and wrong candidate. For Window account for
   the four failures after 4.11 and all three uses of n
   at D. Check inspection on successes against the hand
   model. Compare with [4.10](4-10-produce-basis.md)
   successes after transport with the routes armed to throw.
2. Recover P's rejected row, the direct export, S, its
   edits in §4 and the covered hit. All 140 Relay items
   that passed §13 must pass here. In §15 the seven Header items
   that passed the row check and the generation-3 control
   all pass. The 48 incoming items that passed the row
   check fail here at R's first read. The body entry is
   missing. Reconstruct all 68
   Pair successes in §10, including each entered Echo's
   second argument and the 88 uses. Vary the requested level
   at production, qualification and issuer silence without
   changing any response rows.
   Distinguish extra entries even for a bound name. Show
   the local stop for a marked correction in a child,
   for member 52 and for the omission at position 4.
   Leave a correction idle in a passing case.
3. Include every supported pure operation. Exercise
   missing value parameters before and after used ones,
   an untested branch, empty input, values in a child,
   self operations, several selected ports of one call,
   an ignored value argument and a skipped sibling.
   Trace a collect through a call, projection and expand
   back to all its producers, beside an unrelated equal
   collection. Check a wrong last result and a candidate
   that fails despite equal row counts.
4. Include reads on computed keys and on a returned port.
   Exercise all six supported indexes, two incoming schemas,
   a key differing only at its last scalar, None versus
   omitted context and a Target variant. Separate typed
   Set order from encoded key order and table order from
   slot order. Vary name only, index only and schema only.
   Check long common prefixes and repeated uses.
5. Fit and cross each new allowance by one, lowering for
   wasteful cases. Cross cumulative limits in a later
   instance. Combine a missing entry with a later crossing
   and an earlier crossing. Test unused entries against a
   result mismatch by counters. Cover the program budgets,
   typed union and arithmetic stops, and exact equality of
   wide fractions. Show indexed lookup growth and reuse
   of a meter after failure. Check copies, handles, positions
   and direct helper imports. No weakened binding checks
   on existing operations.
6. In a disposable copy show each named test passing alone
   then failing alone for its intended fault. Restore and
   byte-compare after each change.
   - Accept a candidate on an undemanded direct parameter.
     Compare only Number numerators in Header agreement,
     then separately in result equality. Fill a missing
     value parameter and expose it in bindings. Shift a
     sparse argument. Weaken ordinary complete binding.
     Run an idle instruction. Stop on an idle correction.
     Ignore a marked correction.
   - Skip an ignored argument. Use just the first selected
     child port. Merge siblings by pin. Substitute an equal
     producer. Lose a collect contributor. Skip a failed
     predicate. Take the claimed candidate as input.
   - Use just the component coordinates. Ignore the index.
     Ignore a key constraint. Treat a missing answer as
     empty. Ignore an extra entry. Omit the second use.
     Visit in table order. Use the original keys at the
     second read. Drop a union contributor. Collapse
     Pointers by position. Check implied rows.
   - Compare only the Answer. Compare only row counts.
     Reset the use allowance in a child. Charge a repeated
     key once. Count an empty read as zero width. Ignore
     the remaining result budget. Expose a mutable link.
     Issue a calculation on failure.

Run typecheck, the full private suite and the unchanged
101 claims on Node 24.0.0 and 24.14.0. Compare claim stdout
with the base. Keep changes in typescript/src and typescript/test.
No spec, vector, dependency, claim, new operator, correction
engine, Replay, file or AT changes in this build.
