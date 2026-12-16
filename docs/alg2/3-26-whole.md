# 3.26 · Who cited this assertion?

**Landed in [PR #318](https://github.com/bombadil-labs/rhizomatic/pull/318) · historical brief** for [Unit 3](../../ALG2.md#unit-3).
One private TypeScript PR. Start at b with role negates.
At Restore the reader has to discover n, then m, then ask
both stores about m. Can another reader follow each citation
to every copy, find the last two misses and tell which deeper
conflict a missing answer can hide?

Implement one authorized [discover in whole mode](../../spec/alg2/08-discovery.md#2-discovers-k-roles-mode)
in a fresh evaluation. Read [08 §§1–2, 5 and 7](../../spec/alg2/08-discovery.md),
[04](../../spec/alg2/04-coverage.md), [06](../../spec/alg2/06-receipts.md),
[01](../../spec/alg2/01-values.md), [02](../../spec/alg2/02-assertion-bytes.md),
[03](../../spec/alg2/03-proofs.md), [05](../../spec/alg2/05-typed-bytes.md),
[09 §§2 and 4](../../spec/alg2/09-programs.md),
[10 §2](../../spec/alg2/10-observations.md#requests-and-evidence),
[13 §2](../../spec/alg2/13-invocations.md#2-source-choices)
and [14 §§2–3](../../spec/alg2/14-basis.md#2-the-request-table).
Use [discovery §§1, 2, 7 and 8](../../vectors/alg2/discovery.md),
[coverage §§6–12](../../vectors/alg2/coverage.md),
[receipts](../../vectors/alg2/receipts.md),
[typed bytes](../../vectors/alg2/typed-bytes.md),
[proofs](../../vectors/alg2/proofs.md) and [handoff §§1–4](../../vectors/alg2/handoff.md).

## One instruction

1. Take checked seed and role relations, a common clock,
   one ordered flattened slot of strict [3.24 columns](3-24-acquire.md)
   and an optional DemandsWork. The caller has checked
   the instruction, established every binding and authorized
   incoming lookups including recursive disclosure of keys.
   Indexed and batch slots both permit this operation. No
   access switch needed. No prior observations in this call.
2. Before callbacks check genuine seed and role handles,
   meter, then exact schemas Set({ref Ref}) and Set({role Text}),
   then the clock and slot as in 3.24. Check the column
   count and initial demand count before reading entries.
   Require 1 to 1,024 columns. Check and snapshot each
   column once, including its answer function. Check names
   for distinctness. Keep exact Text. Do all checks even
   for an empty operand. With zero roles keep the seeds as
   reached, with no visits and no requests. With zero seeds
   reach nothing. Both return the typed empty Pointer relation.
3. With roles present, queue the seeds in typed order. At
   each reached Ref t, in role order then slot order, strictly
   ask incoming at {role, target = Ref(t)}. Omit context.
   Build and size all q for this Ref before its first callback.
   Use [3.24](3-24-acquire.md)'s three passes **per Ref**.
   Take all pins, then all answers, then resolve evidence
   and check positions in demand order. Preserve the
   snapshot rules and exception behavior of each pass.
   Every component has its own route even at equal q.
   Charge and check each position once. This queue and
   schedule fix local positions for the tests. Neither
   affects logical identity.
4. Use each [individually valid response](3-19-response.md)
   in that order and each of its rows in typed order.
   Enqueue the citing Ref (Pointer.ref) at its first
   encounter only. Mark it on entry, including seeds.
   Keep **all** occurrences and component contributions,
   including edges to Refs already queued or visited.
   Do not follow a pointer found only in a witness body,
   the target of a returned row, a candidate in a failed
   request or any part of an invalid response. Do not ask
   for the body of a seed. Visit leaves too.
5. Finish the instruction's [closure](../../spec/alg2/08-discovery.md#5-closure-under-failed-requests).
   No failed position or inconsistent answer can cut off
   another valid path. Continue the [3.20 comparisons](3-20-demands.md)
   across all visits, including inventory qualifications,
   all reached coverage bodies and every accepted strict
   candidate, even on failure. A known identity conflict
   suffices to refuse immediately. Otherwise finish exploring
   before refusing incomplete for failure or disagreement.
   If those checks pass, run [3.21](3-21-implied.md) once
   over the whole closure before assembling any result.
   An omission gives incomplete even if another answer
   supplies that occurrence. A complete empty closure
   needs no row check.
6. Refusal gives only the reason, identity-conflict or
   incomplete. Success gives a sealed run with the checked
   Set(Pointer), ordered and distinct by the five chapter
   04 fields. Retain the seed and role relations, reached
   Set({ref Ref}), visit order, names in slot order and
   the full checked strict demands in visit order. Keep
   zero-row responses. With r roles and c columns,
   demand (i × r + j) × c + k belongs to visit i,
   role j and component k. Make those positions and every
   completed miss recoverable without searching result rows.
   For each output position expose all (demand, local row)
   contributors in demand order. Each pair leads directly
   through the checked demand to q, evidence and the exact
   pointer. Allow group lookup in time proportional to its
   size. A reader can recover every route by following
   direct edges. Never enumerate paths.

## Work and ownership

- Factor the landed traversal, request and response checks.
  Keep one comparison across visits as in [3.25](3-25-reuse.md).
  A visit is inside an instruction. Calling a fixed sequence
  or strict union at every hop would stop on a failed branch
  and repeat earlier work. Avoid any repeated scan over all
  visits. No step limit of sixteen here. Preserve earlier
  entry points, refusal order and counter meanings. Only
  checked paths may seal results. No exported entry point
  may seal caller-supplied snapshots, state or claimed success.
  Symbolic conflict tests return no handles.
- Use the existing 3.24 prefix and cutoff ceilings over
  columns once. Share the inclusive [3.20 totals](3-20-demands.md#work-and-ownership)
  across the entire instruction. Reserve r × c demands per
  new Ref before queueing it, with the seed product checked
  together. Do not allocate a product to check its size.
  Limit 1,024 demands, 4,096 roster entries, 65,536 members,
  4,096 candidates and 16,777,216 delivered octets including
  every q. No duplicate charge for reservations. Keep all
  individual limits and one fraction allowance. On excess
  throw ExecutionLimit with no outcome. Bounds used by
  small tests can only lower internal ceilings.
- Keep queue work linear in reached Refs, demands and
  received rows with a keyed visited set, counting inputs
  and variable-size data separately. Do not inspect or
  copy the entire seed, role or answer relation per row.
  Charge comparisons, generated questions, shared checks,
  visits and received rows. Count result nodes, rows,
  contributors and misses. Disclose temporary and retained
  storage, including the cost of failed attempts.
- Use checked values directly. Avoid decoding, validating
  fractions or checking proofs again. Under one exact key
  the value fields in each response already have Pointer
  order. A balanced merge across responses can discard
  the attached key and combine ties. Another bounded method
  is fine. For s received rows permit O(s log(s+1)) whole
  Pointer comparisons and O(s + demands) additional positions
  for assembly. Keep existing comparison limits. Check
  result room before admitting each distinct row. No
  intermediate union of all {key,value} rows has to fit
  in one Value. Enforce the 65,536 combined node limit
  separately for each returned Set. For u distinct Pointers
  and h of them with context Some, charge 9 + 6u + h.
- Keep earlier handle and copy rules. A bad host input or
  forgery throws TypeError, a bad inspection position
  RangeError. Preserve callback exceptions. Copies and
  later calls cannot change earlier results. A nested call
  has its own queue, indexes and limits. Reusing a meter
  keeps its charges.

## Evidence for merge

1. Independently derive the lengths, orders, digests and
   Refs of [discovery §8](../../vectors/alg2/discovery.md#8-which-whole-assertions-did-the-reader-have-to-ask-about).
   Use signed evidence and keyed callbacks that reject
   any unlisted argument. Check the visit, role and column
   of every request, every link and miss, including reversed
   slots. Use the withdrawal file with independently chosen
   pins. Require 2,252 / 4,750 / 7,248 / 7,494 delivered
   octets at Start / Withdraw / Restore / Copy. At Withdraw
   there are four pins, four answers, eight lookups, eight
   verifications and four response decodes. Check the loss
   cases, unused m and the two final misses at Restore.
2. In the two-role case require five visits, twenty demands,
   forty lookups and verifications each, 25,178 delivered
   octets, ten received rows, seven output rows, 52 result
   nodes and thirteen misses. Check both paths into c.
   Seed c too and require the same answer, one visit per Ref,
   and the original two c occurrences. Repeat with uses alone,
   the empty Text, zero roles and zero seeds. With zero
   roles and 1,025 seeds keep all 1,025 reached, with no
   visits or requests. Try separately built inputs with
   permuted and repeated deliveries.
   Pass the answer into a landed projection. Wrap it and
   one row against equal rebuilt values to check size caches.
3. Exercise every §8 conflict and omission in both slot
   orders. Compare symbolic addresses only in the identity
   comparison. Under real addresses require the original
   refusals. Show a later conflict with an unused body of
   a failed earlier demand too. Put one note at the failed
   request about a and the other only at d. Authorize
   each delivery on its route. Change only R's qualification
   at one early question with fresh evidence. An inventory
   disagreement must still allow the conflict at d.
   Separately, at Withdraw change only A's qualification
   at n to 2, with fresh evidence. Every answer passes
   individually and no other visit repeats the disagreement.
   Require incomplete. Also test [§7](../../vectors/alg2/discovery.md#7-where-exploration-stops-on-failure)'s
   whole discovery through A when B fails. Withhold the only
   valid route as well and prove the deeper lookup disappears.
   Try a wrong commitment and a missing author proof on
   that route. A present candidate never rescues it.
4. Check the whole cases of §§1–2 before any standing
   filter. For the symbolic cycle use an internal test of
   the same queue with abstract links, no forged handles.
   Require the closing occurrence and termination. Also
   use a signed chain of at least 32 hops. Show one visit
   per Ref including the last miss, one implied-row check
   and no further lookup during inspection. Check malformed
   operands and columns even for empty inputs, distinct
   routes at equal coordinates, a changed cutoff, altered
   earlier replies and future routes, nested calls, hostile
   getters, copies, thrown errors and forged handles.
5. Use missing pins and null answers to fit 1,024 initial
   demands and stop at 1,025 before any column entry.
   Under small private bounds at Withdraw fit four demands
   and stop at three before asking at n. Fit 4,750 octets
   and stop one short. Confirm candidate limits carry
   between visits. Split fraction work between hops. For
   example, supply an unused [3.19 wide candidate](3-19-response.md)
   of widths 1,023 and 1,025 beside a leaf miss after one
   position 0 at the seed. The position costs one unit.
   Require 1,048,576 spent. With both widths 1,024 stop.
6. For result size use a seed f, role x and two distinct
   components. Give each one untimed body by K with copies
   of (x, Ref(f)), 5,460 in one and 5,461 in the other.
   Only position 0 in the second has context Some("c").
   Supply the two complete responses then all four leaf
   misses. Require 10,921 rows and exactly 65,536 nodes.
   Also offer the first response under a third name with
   its own evidence and all needed misses. Keep 16,381
   contributions with the same result. Give position 1
   in the second body that context too, rebuild its Ref,
   questions and evidence and stop at 65,537.
7. Catch at least these small faults individually. Skip
   leaf reads, skip the empty Text role, constrain context
   to None, follow other pointers in a body, skip an edge
   to an already reached Ref, visit a shared descendant
   twice, lose an equal contribution, collapse repeated
   positions, use a result position as a local row, stop
   on a failed component, expand a failed response, forget
   an earlier encounter, reset inventory between visits,
   skip cross-visit implied rows, check the whole graph
   at every visit, reset the demand allowance between
   visits, reset the fraction allowance between visits
   and charge a copied row twice. For each fault run one
   named small test alone on unchanged code, then alone
   on a disposable mutant.
   Restore from a saved copy and compare. Bound even faulty
   traversals with a finite callback guard. Never run large
   cases on mutants. Use heap and time limits, core dumps
   off, four workers at most and the branch npm safeguards.
   Run typecheck, private suite and unchanged 101 claims
   on Node 24.0.0 and 24.14.0.

Only typescript/src and typescript/test change. No new
dependencies, other witness, archive or live service.
Leave whole-and-parts, correction decisions, standing,
integration with prior instructions, program validation,
authority, portable Basis and Replay to later work.
