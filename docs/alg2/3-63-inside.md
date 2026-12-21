# 3.63 · Who exposed the position behind a citation?

**Agreed next slice** for [Unit 3](../../ALG2.md#unit-3).
One private TypeScript PR by Opus 5.5.

R has a citation of an inference in a. It lacks a itself.
How did the reader know to ask R about that position?
If a separate read already found the citation, can a
search restricted to R follow it? Which links survive
transport when the original stores are closed?

Read [Replay §§50–51](../../vectors/alg2/replay.md#50-who-exposed-the-position-behind-a-citation)
and [discovery §§1,7–9](../../vectors/alg2/discovery.md#9-which-store-exposed-the-position-and-which-found-its-citation).
Use [the index](../../spec/alg2/README.md), chapters 01–06,
07 §§1–3, [08 §§1–2,5,7](../../spec/alg2/08-discovery.md),
09, 10 §§1–3, 11 §§1–3,6 and 12–15.
Combine [3.27](3-27-parts.md) with
[3.62](3-62-echoes.md) and its references. Their limits,
ownership and evidence rules apply except as stated here.

## A second source of questions

1. Accept "whole-and-parts" in the existing discover
   instruction after the same arity, slot and operand
   checks. Keep the exact mode on the plan and through
   inspection. Both modes yield just rows of Set(Pointer).
   Check idle declarations and imports. Preserve the whole
   path, standalone discovery and mixed read and correction
   programs. Keep program probe, batch slots and all deferred.
2. Require prior authorization for reading pointers and
   recursively disclosing positions to every component
   of this particular slot. Use a distinct decision kind
   for this mode with the site, path, slot and ordered
   columns of 3.62. A policy granting just the previous
   discovery kind must not silently grant the new flow.
   Keep the old decision for whole. Include skipped calls,
   idle sites and empty inputs before data access. Denial
   gives invalid-binding at the original site with call
   prefixes. Preserve the prior authorization premise of
   entries without a decision callback. No wire change.
3. Demand both operands. Visit in the order of 3.62.
   With no roles retain all seeds and make no visits.
   Empty Text is one role. Each visit, leaves included,
   makes the two batches of 3.27 in order. First ask
   pointers in effective slot order. Use the distinct
   authored positions across individually successful
   replies. Keep every contributor. A body supplied as
   evidence adds no position by itself.
4. Ask incoming first for the tagged Ref, then for each
   tagged Occurrence in numeric position order. At each
   target ask all roles in typed order, then components
   in slot order. Omit context. Ask even components
   that exposed nothing. Only successful incoming rows
   contribute results and enqueue their citing Refs.
   Preserve every copy, even of a back edge.
5. Each batch uses the shared stepper. Size the batch,
   then pins, answers and evidence for new entries as
   in 3.62. Keep one exact question index and one
   cumulative comparison across both batches, every
   visit and all steps. Replay a hit's rows into this
   search only when this search generated that question.
   Reuse a completed miss. No second data callback.
6. Apply chapter 08 §5. On a failed pointers demand
   still ask about the Ref and positions from any good
   sibling. Follow partial answers that pass individually
   even when inconsistent. A known identity conflict
   wins at batch end. Otherwise finish exploration
   before deciding incomplete. Carry inventory and
   implied-row checks across indexes and prior strict
   steps. Refuse at this discovery with no later step,
   partial result or sealed success.

## What an offline reader can recover

- Use the existing producers, chapter 14 table and
  chapter 15 verifier. Keep each entry once and every
  logical use separately. On calculation use only the
  received graph, bindings, arguments and responses.
  Check each key in schedule order and stop at the
  first absent use. Reject extras and unequal outputs.
  No store, body, roster or signature lookup.
- Keep [4.11](4-11-basis-inputs.md)'s row checks. Calculation
  groups pointers rows by their actual Number position.
  Several distinct claimed rows can name one position,
  even inside one response. Keep each link. Do not
  impose the limits of an authored body on the claim.
  For each visit look up the entire pointers batch in
  schedule order, stopping at the first absent use.
  Then check positions in (use, row) order. A negative
  or fractional position defeats calculation there.
  Chapter 08 requires a target that cannot form an
  Occurrence under chapter 01 §3. Only after all positions
  pass, reserve the additional uses together and then
  generate the incoming keys. Do not round or silently
  drop a position. No such conversion applies to the
  position field of a returned incoming citation.
  Preserve 3.62's conditional case.
- Use exact integers at all widths accepted by the
  existing readers. Expose authored positions as bigint
  or checked Values on both paths. Include adjacent positions
  above binary64's exact range. Keep the target tag.
  No work or storage indexed by the position's magnitude.
  Leave implied rows and verification against bodies to
  full repetition. Do not trust the claimed outputs.
- Both paths must expose the two operands, mode, slot,
  instance, step, reached Set, visits, targets, results
  and all the links of 3.27 and 3.62. Number demands
  across both batches within a discovery, uses across
  the run. Keep whole and position zero distinct.
  From a visit and component find the pointers demand.
  From a visit, target, role and component find the
  incoming demand. Invert each lookup. Give each
  demand's size, misses by index, use, entry, response
  and every reverse use of that entry. Preserve the
  existing whole accessors on whole runs. Reject a
  missing or inapplicable coordinate on the new path.
- From a result row follow each incoming contributor
  to its exact target. From a position target recover
  every exposing demand and original response row, in
  demand then row order. Follow both chains to existing
  evidence links. No link from mere equality. Keep
  fresh copies, brand checks, TypeError on misuse and
  RangeError on bad positions. New inspection accessors
  reject numeric −0 as a host index with RangeError.
  Authored position 0n is valid. Document API changes,
  new counters and costs outside them. Check consumers.

## Work

- Count one demanded step and one slot width for the
  discovery, including zero roles. Keep 3.62's shared
  limits and per-batch order. For r positive roles and
  width w reserve (1 + r) × w uses per Ref. Reserve
  all seeds together in execution preflight when both
  operands are known, including unchanged forwarded
  arguments. Otherwise reserve at the instruction.
  Calculation reserves at the instruction. Check the
  reached-node limit before reserving uses for a new
  Ref, then reserve before queueing it. With zero roles
  reserve zero.
- At a visit with p distinct exposed positions reserve
  p × r × w additional uses together after the pointers
  batch and before generating incoming keys. On
  calculation finish the position checks first. Check
  products before allocation. Charge every use including
  hits. Keep one 1,024-use allowance. Preserve the
  separate execution q and calculation key octet limits,
  reached and result node bounds, comparisons, fraction
  charges and fresh allowances of 3.27 and 3.62.
- Share traversal and assembly where possible. Keep
  position collection linear in received rows plus at
  most O(p log(p+1)) position comparisons per visit.
  Count widths and key work. No intermediate pointers
  union must fit a Value. Index the variable demand
  ranges. One direct lookup costs constant work plus
  the returned data. Storage beyond inputs is linear
  in visits, positions, uses, entries, rows and links
  apart from the established encoding and evidence costs.
  Count both batches, exposures, copies and misses.
  Observe actual reads in construction and repeated
  inspection separately, beyond the helper counters.

## Evidence for merge

Derive all expectations from the contracts and inputs
before running the witness. Preserve derivations for
the isolated Rust export. Never generate expectations
from the standalone operation.

1. **Inside.** Rebuild §50, both programs' pins, all
   example items, levels and seven columns over 80 runs.
   Verify offline with the original routes closed. Check
   actual Answer and Candidates against projections and
   each level under its own and other levels. Rebuild
   Positions from actual links on execution and after
   transport. Check values and contributors at each hop,
   not just the concatenations. Match discovery §9's
   question, pin and response order and all its variants.
   Follow g to R and back to L's inference. Check both
   authored positions, bodies, author proofs, receipts
   and observations, including the reversed binding.
   Exercise every §50 edit, including fresh addresses,
   and locate the first failed check in each path.
2. **Across.** Rebuild §51 including both calls, every
   use, restriction, port and link, levels and edits.
   Verify offline. Follow each local demand to its
   run use and back, and every entry to its uses in
   order. Check this in both children on both paths.
   Alternate inspections. Distinguish j from g, the
   exact read from the generated question and an
   earlier answer from a justification for asking.
   No discovery link to the direct hit at position 9.
   Check Copy and narrow alone. Deny the idle child's
   decision. Test one allowed and one denied mode in
   the same program before any data callback.
3. **Adverse cases.**
   - Run discovery §9's full conflict table through
     the program, real controls and the existing private
     symbolic comparison only for the collision. Check
     actual requests including those after a failed
     sibling. Test the cross-index inventory disagreement
     of 3.27 evidence 2. Make h cite Occurrence(g,0)
     as in 3.27 evidence 3 and follow both consecutive
     position links on execution and calculation.
   - In a repinned program read pointers(a) before
     Inside on the same slot. Reuse both replies.
     With a negative position in the shared entry,
     the ordinary read succeeds on calculation and the
     discovery fails. Repeat the valid case with the
     read last. Combine both discovery modes in one run
     and check every shared incoming use. Feed one
     computed operand from an earlier port.
   - At a, separately add a distinct claimed pointers
     row at the same position by changing its role.
     Preserve both links. Also use positions 2^53 and
     2^53+1 together, then a position above 2^64, with
     matching claimed keys and results. Test negative
     and fractional generating positions. Keep the
     ordinary incoming control. Check conditional
     calculation separately from failed verification.
   - In Inside's example add a copy of L's inference
     with position −1 to entry 10 (use 6), in typed order.
     Remove entry 23 too. After 4.11 passes, calculation
     stops at missing use 7 with eight lookups and one
     miss. Restore entry 23 and lower the use limit to
     ten. The impossible position defeats calculation
     after eight lookups and zero misses, without an
     ExecutionLimit. Neither case asks incoming at a.
     The unedited example at ten uses stops instead
     with ExecutionLimit when reserving four more uses
     for the two positions at a.
   - Replace the superseded stop tests. Check static
     faults at roots, idle sites and imports, including
     a later fault formerly hidden by the stop. Cover
     handles, positions, fresh copies, single reads,
     thrown exceptions, reused meters and each changed
     module loaded first in a fresh process.
4. **Exact work.**
   - Inside's example takes two instructions, one step,
     width two, five operand rows and nine projection
     occurrences. Reached, found and distinct take 12,
     28 and 10 nodes. Four visits, five positions and
     nine targets give 26 uses, 19 misses and 52
     authentications. Charge 2,734 q octets or 1,486
     embedded key octets. Pointers costs 45 key octets,
     whole 62 and each position 63.
   - Across takes three instances, seven instructions,
     three steps, five slot positions, 12 operand rows
     (2 read keys, 4 forwarded rows, 4 child inputs,
     2 projected rows) and six projection occurrences.
     Count 26 uses of 22 entries, 2,753 logical q octets
     and 1,505 key octets. Fit narrow alone at two uses.
   - Fit and stop one short on both paths for uses,
     octets, operand rows and occurrences. At 25 uses
     Inside stops after both pointers replies at h
     (22 uses), before any incoming question there.
     In Copy two contributors per position at a still
     fit in 26 uses. Test shared limits inside a later
     call and preflight versus computed reservations.
   - At six reached nodes the seed f fits exactly on
     calculation. Echoes makes four lookups with the
     seed's four uses reserved. Inside makes six lookups
     with six uses reserved, four for f and two for f's
     position. Both stop at the node check before a
     reserves anything. Also stop before seeding at
     five. Test the last Ref's exact fit and one short.
     Use lowered internal limits.
   - Exercise the real initial and additional 1,024-use
     crossings on execution from 3.27 evidence 4. Use
     bounded inputs. Check a shared fraction allowance
     across batches. Bound larger products on paper.
5. **Single faults.** Each named test alone green, then
   red on a disposable copy. Restore saved bytes and
   compare. Report approximations, earlier stops and
   survivors. Use only small cases under faults.
   - Admit an unknown mode. Skip a later idle fault.
     Grant positions through a whole-only decision.
     Lose an operand on empty input. Skip pointers at
     a leaf. Treat empty Text as zero roles.
   - Use response ordinal as position. Fill positions
     from a body. Filter by role. Ask only the exposing
     component. Follow a failed answer. Drop a valid
     sibling. Stop at a partial response. Skip the
     whole target after pointers failure. Forget the
     comparison across indexes. Emit pointers rows.
   - Ask twice for a copied position. Lose one exposing
     row. Number only incoming demands. Return local
     demand as run use. Share exposures across calls.
     Reissue a hit. Follow the known citation at 9.
   - Drop or clamp a negative or fractional generating
     position on calculation. Reject it on the earlier
     ordinary read. Round a claimed position. Accept a missing
     pointers miss. Reject a duplicate exposure. Trust
     an edited result. Skip the seed or later growth
     check. Reserve positions after incoming. Charge
     only fresh requests. Rescan earlier rows per visit
     or query.

Change only typescript/src and typescript/test. Run
typecheck, the full private suite with the spec reporter
and the unchanged 101 claims against the pin on Node
24.0.0 and 24.14.0. Compare stdout byte for byte. Use
NODE_OPTIONS to bound worker heaps, core dumps off,
timeouts, at most four workers and one heavy job at a
time. Stop and report any shared contract conflict.
