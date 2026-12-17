# 3.27 · Who cited this inference?

**Landed in [PR #319](https://github.com/bombadil-labs/rhizomatic/pull/319) · historical brief** for [Unit 3](../../ALG2.md#unit-3).
One private TypeScript PR. L holds an inference. R has
a citation of it and lacks the body that contains it.
Can another reader tell why we asked R about that position,
who supplied the citation and which later conflict would
be unreachable without the first answer?

Add one authorized [whole-and-parts discovery](../../spec/alg2/08-discovery.md#2-discovers-k-roles-mode)
in a fresh evaluation. Read the [3.26 brief](3-26-whole.md)
and its references, especially [08 §§1–2, 5 and 7](../../spec/alg2/08-discovery.md),
[04 §§2–4](../../spec/alg2/04-coverage.md), [01 §§1–3](../../spec/alg2/01-values.md),
[02 §2](../../spec/alg2/02-assertion-bytes.md#2-one-assertion),
[05](../../spec/alg2/05-typed-bytes.md), [06](../../spec/alg2/06-receipts.md)
and [10 §2](../../spec/alg2/10-observations.md#requests-and-evidence).
Use [discovery §§1, 7–9](../../vectors/alg2/discovery.md),
[coverage §§6–12](../../vectors/alg2/coverage.md), the
[receipt cases](../../vectors/alg2/receipts.md) and
[handoff §4](../../vectors/alg2/handoff.md#4-what-must-travel).

## One instruction

1. Keep whole discovery available with its present call,
   order, results, links and counters. Add a separate call
   for whole-and-parts with the same operands. Here the caller
   has also authorized strict pointers reads and recursive
   disclosure of positions to every component. Keep 3.26's
   preflight and ownership rules. Snapshot each column once
   even with empty operands. Zero roles gives no visits
   and leaves the seeds reached. Empty seeds give no visits.
   Both give the typed empty Pointer relation. The single
   empty Text role still asks questions.
2. Queue and mark seeds as in 3.26. At each reached Ref t,
   including every leaf, make two batches in order. Within
   **each** batch use the three passes of [3.24](3-24-acquire.md).
   Build and size all its questions before its first callback.
   Take all pins, then all answers, then resolve evidence
   and decide individual requests in demand order. Keep
   one comparison across batches and visits. The schedule
   here fixes local positions only.
3. First strictly ask pointers at {ref = t} on every column
   in slot order. Collect exactly the distinct **position
   values** from rows of individually valid responses.
   Keep all contributing (demand, local row) pairs at each
   position in slot order. The same position returned by
   two stores creates one target. Positions with identical
   pointer contents are distinct. A position is independent
   of row ordinal, response length, role, context and the
   pointer's own target. Never fill gaps, scan a witness
   body for positions, follow its outgoing edges or emit
   rows on the strength of this batch.
4. Then strictly ask incoming for Ref(t) first, followed by
   Occurrence(t,i) in increasing numeric order of the positions
   just collected. At **each** target take every supplied role
   in Text order, then every component in slot order, even
   those whose pointers request missed or failed. Use exactly
   {role, target} with tagged Target and no context constraint.
   A complete pointers miss, a failed request and a committed
   empty answer each supply zero positions. None can remove
   the whole target or a position returned elsewhere.
5. Only incoming rows of individually valid responses emit
   citations. Feed each such row's citing Ref to the same
   queue as in 3.26, in demand then local row order. Keep all
   occurrences and contributions to earlier Refs. Use mixed
   discovery again at every new Ref. Never enumerate paths.
6. Apply [08 §5](../../spec/alg2/08-discovery.md#5-closure-under-failed-requests)
   across **both** indexes. A known identity conflict can end
   the instruction. Otherwise finish exploring even after
   failure or disagreement. Count all reached coverage bodies
   and accepted candidates for identity, including failures,
   and compare inventory qualifications across both batches
   and all visits. A failed demand contributes no rows.
   A partial answer that passes individually contributes
   exactly its actual rows. If no conflict, failure or
   disagreement has decided the outcome, check implied rows
   once over **all** strict demands together before assembly.
   Skip this check for zero demands. Refuse identity-conflict
   ahead of incomplete, returning only the reason.
7. Success returns a sealed run retaining both operands,
   names, visit order, reached Set, checked strict Demands,
   sizes and completed misses of both indexes, with the same
   inspection safety as 3.26. Return a checked Set(Pointer)
   of the incoming hits alone. Each result row leads directly
   to every (demand, local row) contribution in demand order.
   All demand numbers count **both** batches from zero.
   Keep the original response row number in every link.

## What must remain traceable

For each visit expose the ordered targets, with their
containing Ref and optional position, and all the pointers
contributors of each position. The whole target belongs to
the visit itself. Give direct access to the pointers demand
of a visit and component and to the incoming demand of a
visit, target, role and component. A reader starting with
a result contributor must also be able to recover its visit,
target, role and component without searching the graph.
For each demand retain its size even when zero. Each link
must lead through demandAt and rowEvidence to the original
question, pins, response, body and authored position.

Use checked handles and fresh copies. Bad handles or host
shapes throw TypeError, invalid inspection positions RangeError.
Propagate host exceptions. A nested call starts fresh.
Reuse of a meter preserves charges. Symbolic comparisons
return only an outcome. No public or internal entry point
may seal a caller's claimed success, raw state or supplied
links as a checked discovery.

## Work and ownership

- Factor the common traversal and checks. Carry the
  [3.20 totals](3-20-demands.md#work-and-ownership),
  3.24 prefix and cutoff limits and one fraction allowance
  through the entire call as in 3.26. No repeated inspection,
  copying or decoding of a body per pointer. The private
  3.19 row records already keep the verified position.
  Never infer positions from the retained body's length.
  Use the existing comparison and 65,536-node limits.
  Directly callable helpers must preserve checked Value
  invariants independently of this schedule.
- For r positive roles and c columns reserve c × (1 + r)
  demands per Ref before queueing, checking the seed product
  together before reading any column. With no roles reserve
  zero. After pointers, reserve p × r × c **additional**
  demands for p distinct exposed positions at this visit,
  before building or calling out for any incoming question
  here. Check the count without allocating the product.
  No double charge. At 1,024 demands the reservation fits.
  An excess throws ExecutionLimit without a semantic outcome.
  Private test ceilings can only lower limits.
- Keep position collection proportional to actual received
  rows plus at most O(p log(p+1)) position comparisons
  per visit. Avoid work proportional to the largest position,
  a scan per role or a scan per component for each position.
  A numeric index and a single sort of distinct positions
  suffice. Merge only incoming answers with the 3.26 bounds,
  retaining their original demand numbers. No intermediate
  union of pointers responses has to fit in a Value.
- Keep additional positions linear in visits, demands and
  received rows. Permit constant time for direct lookups
  and time proportional to the group for copies of links.
  Count generated questions, visits, distinct positions,
  pointers rows and their links, incoming rows and their
  links, misses, comparisons, result nodes and retained
  positions. Report costs outside the meters including
  failed attempts. Correct the 3.26 marks comment. Seed
  insertions have their own count. Only incoming rows probe
  the visited set.

## Evidence for merge

1. Independently derive every length, Ref, digest, order
   and link of [discovery §9](../../vectors/alg2/discovery.md#9-which-store-exposed-the-position-and-which-found-its-citation)
   before calling the witness. Use real author proofs and
   keyed callbacks rejecting any unlisted input. Check the
   two batches, every request and miss, both slot orders
   and both directions of the trace from g to a at 1.
   Require 26 demands, 52 lookups and verifications each,
   111 candidates, 30,314 delivered octets, five positions,
   three incoming hits and 28 result nodes. No repeat
   callbacks during inspection. Check Copy, the absent
   seed body and the second role. Use the result in a
   landed relation operation. Check size caches against
   rebuilt values.
2. Exercise the entire conflict table with both slot and
   note delivery orders, real controls and symbolic comparison
   only as in 3.26. Assert which targets were asked about.
   Also fail L's pointers(a) by a wrong digest and by a
   missing observation proof. Keep its candidate a. Neither
   reaches g. In Copy, R's pointers(a) alone still does.
   Put one unused note among the candidates of a failed
   pointers request and the other only in the whole incoming
   answer at the same visit. Require the reached conflict.
   Change only L's qualification on pointers(f) with fresh
   evidence. All requests pass individually. Together they
   refuse. A conflict at g must still win. Also use just
   f in one store and one role, uses. Give pointers(f)
   qualification 2 and both incoming misses qualification 1.
   Only a comparison across indexes exposes that disagreement.
   With 1 throughout require success.
3. Cover the original [§1](../../vectors/alg2/discovery.md#1-a-citation-changes-shape-twice)
   and [§7](../../vectors/alg2/discovery.md#one-missing-component-in-mixed-discovery)
   mixed cases, including the separate exact lookup at 9
   and whole mode controls. Make h cite Occurrence(g,0)
   instead in a fresh variant, proving positions are used
   at consecutive visits. Also change g's role to quotes
   and use quotes and uses. Ask both roles at a's position
   1 and follow the hit under quotes. Rebuild all affected
   Refs and evidence. Separately seed just a with
   a pointer to an unseeded f and no incoming hits. Only
   a is reached and the result is empty. Try two names at
   identical coordinates. Check the empty Text, no roles,
   no seeds, an invalid final column, changed earlier replies
   and future routes, thrown errors, inspection copies,
   bad positions, forged handles and nesting on one meter.
4. Fit 1,024 initial demands with 512 seeds, one column
   and one role. With one seed, one column and 1,024 roles
   stop at 1,025 before reading the column. Use missing pins
   and null answers for the fitting initial case. Separately
   give one seed 1,022 identical (x, Bool true) pointers
   with absent context, one role and one column. Supply
   a signed full pointers response and missing pins and
   null answers for incoming. Require 1,024 demands and
   incomplete. Verify the whole target first and then
   positions 0 through 1,021 in numeric order, including
   2 before 10. At 1,023 positions stop after pointers
   before any incoming call. Also return only the last
   position of that larger body with a matching commitment
   and complete incoming misses. Ask at Ref and position
   1,022 only, then refuse for the omission.
5. Under lowered private limits fit §9 exactly and stop
   one short in demands, candidates and delivered octets.
   Fit Copy in 26 demands. Under a small demand limit
   prove that repeated copies require no extra position
   charge and a new Ref is reserved before its first visit.
   Split fraction work within a visit. In one column supply
   just f from §9, then two complete incoming misses.
   Beside the last miss deliver an unused [wide candidate](3-19-response.md)
   of widths 1,023 and 1,025. Position zero costs one,
   so require 1,048,576 spent. Two widths of 1,024 stop.
6. Catch these small faults individually. Skip a leaf's
   pointers request, use a local row as a position, fill
   positions from a witness body, filter exposed positions
   by role, ask only the exposing component, ask twice
   for a copied position, lose one position contributor,
   skip whole targets on pointers failure, drop the good
   component on another's failure, follow a failed position
   response, stop before exploring a partial response,
   follow outgoing targets, emit pointers rows, number
   contributors among incoming demands alone, forget
   encounters or inventory across indexes, check implied
   rows separately by index, reset demand or fraction
   limits between batches. For each fault run one named
   small test alone green on unchanged source then alone
   failing on a disposable mutant. Restore a saved copy
   and compare. Use finite callback guards even on faulty
   traversals. No large cases on mutants.

Use the branch npm safeguards, heap and time limits,
core dumps off and at most four workers. Run typecheck,
the private suite and unchanged 101 claims on Node 24.0.0
and 24.14.0. Only typescript/src and typescript/test change.
No new dependency, other witness, archive or live service.
Leave standing, correction rules, prior instructions,
programs, authorization, portable Basis and Replay for later.
