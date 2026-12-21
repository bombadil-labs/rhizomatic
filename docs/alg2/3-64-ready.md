# 3.64 · Who said the rows were available?

**Landed in [PR #380](https://github.com/bombadil-labs/rhizomatic/pull/380) · historical brief** for [Unit 3](../../ALG2.md#unit-3).
One private TypeScript PR by Opus 5.5.

L says it can answer for f. Why did the reader skip f?
How can another call use that same report and reach the
finding in f? With both stores closed, which claims can
a recipient still check if they lack the finding?

Read [Replay §§52–53](../../vectors/alg2/replay.md#52-who-said-the-rows-were-available),
[coverage §§9–12](../../vectors/alg2/coverage.md#9-which-component-reported-availability)
and [Basis §§2–3](../../vectors/alg2/basis.md#2-a-strict-read-and-a-probe).
Use [the index](../../spec/alg2/README.md), chapters 01–07,
08 §§5,7 and 09–15. Combine [3.22](3-22-probe.md)
and [3.25](3-25-reuse.md) with [3.40](3-40-computed-reads.md),
[3.43](3-43-restrictions.md), [3.63](3-63-inside.md)
and their references. Keep the existing local limits,
order, trust boundary and ownership except as stated here.
Leave both 3.63 position collectors unchanged in scope.
Probe links follow the uses of a question.

## A question before a read

1. Accept ["probe", S, index, K] everywhere in programs.
   Check arity, slot, index and relation as for read,
   even at idle sites. Keep the exact key schema on empty
   inputs, including all four incoming forms. Infer rows
   as the 3.22 Set, with the whole key record as key.
   Preserve spans and static demand on computed keys.
   Keep the local stops on batch slots and interfaces.
   The all index on an indexed slot is invalid-program.
2. Check disclosure of every key to every effective
   component, including combination and reuse. In the
   3.43 decision walk distinguish probe from strict read
   at the call path, instruction, slot and ordered columns.
   Keep the strict read decision record unchanged, including
   field order. Give a probe the same fields with kind
   "probe" in place of "key". Leave trials/handoff and
   its tests unchanged.
   Denial gives invalid-binding there with call prefixes,
   including on idle and empty sites, before data access.
   Preserve the explicit permission premise of earlier
   interfaces without a decision lookup.
3. A demanded probe requires its operand even when empty.
   Run once in place. Only columns of demanded strict
   operations require the answer route, even for zero
   keys. Never read that property for a probe-only column.
   Preserve the separate 4.20 function requirement.
4. In one shared sequence use key then slot order. Acquire
   pins and check coverage at first use. Acquire and check
   a delivery once at first strict use under those very
   pins, even after a probe. Apply 3.25's passes, including
   asking for an answer on a later strict demand after an
   unavailable report. Reuse across calls, slots, computed
   keys, corrections and both discovery modes. Keep the
   original report available after delivery. No response
   lookup, union, candidate scan or implied-row pass for
   a probe. Distinct names stay separate even at equal q.
5. Keep one continuing identity and inventory comparison.
   Include prior coverage on a hit. Check implied rows in
   both directions whenever strict answers are added as
   in 3.25 and 3.63. Preserve exploration after individual
   failures. Finish a failing probe step, prefer reached
   identity-conflict over incomplete, then stop at that
   instruction. No later callbacks or partial success.
   Established unavailability is a successful report.
   Silence alone, missing evidence and disagreement are
   incomplete. Only an actual strict answer can give a
   completed miss.

## Three response forms in one table

- Produce all four observations. In chapters 14 and 15
  decide strictness over **all** uses of each entry.
  Retain the full pair for any strict use, even a miss.
  Otherwise retain exactly the digest or null. Include
  every issuer, observation and authentication as before.
  Do not promote a probe because a delivery was available.
  Unused bindings and empty key sets keep their usual
  projections. Keep standalone codecs and wire unchanged.
- In [4.11](4-11-basis-inputs.md) admit all three forms
  when a probe is demanded, checking every supplied
  pair as before, even if unused. Preserve the early
  pair requirement when all demands are strict. In
  [4.12](4-12-calculation.md) reconstruct each use
  in schedule order. Stop at the first missing entry or
  strict use lacking a pair, also inside a discovery or
  correction. For a probe derive the disposition from the
  form and the qualification from the entry. For a pair
  recover the commitment once by chapter 05. Do not pass
  its rows to the probe. Reject extras and surplus pairs
  after reconstructing demands. Require both exact result
  records. No authority, store or proof check here.
- In [4.20](4-20-verify-replay.md) keep the single binding
  and the full 4.19 check before repetition. Match each
  new entry by column and complete q. Permit either flag
  for a probe. Require true for each first strict use,
  including a hit on a probe entry. Check the entire
  current pin group before its answer pass. For each
  existing batch the group includes the new pins and
  the first strict uses of previously probed entries.
  Fail on a missing entry or a false flag for a strict use
  there before requesting **any** delivery of the group.
  Request only first strict positions in execution order.
  After success require exact use and strict flags before
  assembly. Rebuild and compare as before. No data from
  claimed outputs, the Basis or an earlier calculation.
- On execution and calculation follow a result through
  the operation, instance, instruction, step, operand,
  key position and slot member to its local demand, run
  use and canonical table position. Invert report and
  entry links. Keep all uses, modes and actual delivery
  links distinct. A probe exposes its commitment if any,
  never a row link. Reach the existing issuer and proof
  links where present. Keep 3.63's inspection rules and
  document public type changes. Check all consumers.

## Work

Count probes with other source operations against 16
declarations per body and 16 demanded steps per run.
Reserve one slot width per step and keys × width uses
including repeats against separate 1,024 allowances.
Use 3.62's preflight for known inputs and reserve
computed uses on reaching the step before callbacks.
Charge operand rows and every execution q and calculation
key pair. Keep the shared limits across calls. Count
first pins, coverage checks, first strict answers,
strict comparisons, assemblies and links separately.
Use 3.22's bounds for result order, direct links and
node limits. No scan of a table per use, a delivery per
report or earlier uses per upgrade. Bound and account
for retained marks, digest work and temporary storage.
Check large products on paper.

## Evidence for merge

Derive expectations before running the witness. Leave
the derivations for the Rust export. Cover execution
and calculation from transported bytes throughout.

1. Rebuild Ready. Match every §52 item and column,
   reconstructing Positions from actual links both ways.
   Verify offline. Check each level only under its own
   invocation and compare actual Answer and Candidates
   runs with projections. Follow each found row and
   every excluded key back through the match and reports.
   Compare real keys, dispositions, qualifications,
   commitments, table forms, pins and proofs. Exercise
   every selection, substitution and withholding in §52.
2. Rebuild Split and both call items. Begin at local's
   finding and wide's exclusion. Check each hop in §53,
   first strict delivery order 0,2,1 and both edits.
   Flip strict to false at entry 2 of Ready. Expect no
   answer callback even for entry 0. Flip it to true
   at entry 1 instead. Expect deliveries 0,2 only and
   verification failure. Use fresh addresses throughout.
3. Run U and R from Basis §2, calculate S,T,V and test
   the [Replay §3 fork](../../vectors/alg2/replay.md#3-check-the-original-claim).
   Run coverage §12's five Withdraw steps in one program,
   selecting every result. Check its fifteen uses, six
   entries, callback order, aliases and late omissions.
   Distinguish first-use numbers from canonical positions.
   Exercise a probe before the pointers step of Inside
   and one after a correction's strict use. Include an
   unavailable probe followed by an unconditional read.
   For each private program derive the uses, distinct
   entries, callback order and any refusal site before
   running it. Record these derivations for export.
4. Check every indexed schema, omitted constraints versus
   None, empty keys, sparse arguments, equal coordinates,
   silence, qualification disagreement and other profiles.
   Revisit every superseded stop. Test arity, bad slot,
   unknown index, all, wrong key, wrong output and idle
   faults in a child. Check decisions, skipped calls,
   single reads, poisoned answer properties, handles,
   positions, fresh copies, meters and fresh module loads.
5. At §52's original selection expect 10 operand rows,
   20 occurrences (16 where, 4 match), four slot positions,
   six uses, 558 q octets and 270 key octets. The report
   Set takes 32 nodes (8 + 4 × 6). Split has
   ten uses, 930 q and 450 key octets. Fit and cross the
   shared row, use and octet limits by one on both paths
   where applicable. Show the last completed work and
   first untouched callback or union. Probe for scans
   independently of the code's counters.
6. Run single faults on disposable copies. For each,
   run the named test alone green then red, restore from
   saved bytes and compare. Report survivors, approximations
   and earlier stops.
   - Accept all or a malformed key. Skip an idle denial.
     Lose computed demand. Touch a probe-only answer.
     Reuse by q across aliases. Treat silence as unavailable.
     Ignore qualification. Sort by key before disposition.
   - Request rows at a probe. Repin at first strict use.
     Skip a strict hit on a probe. Forget a prior strict
     use. Return rows on a later probe. Lose a repeated
     use. Drop a strict miss. Skip the late implied check.
   - Store rows for a commitment. Substitute null for
     empty. Trust a changed report. Accept a surplus pair.
     Lose a call restriction. Use local demand as table
     position. Accept false on upgrade. Deliver before
     checking the last flag. Accept surplus true. Reset
     uses at a call. Scan earlier uses for each upgrade.

Change only typescript/src and typescript/test. Run
typecheck, the full private suite with the spec reporter
and the unchanged 101 claims against the pin on Node
24.0.0 and 24.14.0. Compare stdout byte for byte. Use
NODE_OPTIONS to bound worker heaps, core dumps off,
timeouts, at most four workers and one heavy job at a
time. Stop and report any shared contract conflict.
