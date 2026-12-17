# 3.29 · Which occurrences led to one correction decision?

**Landed in [PR #321](https://github.com/bombadil-labs/rhizomatic/pull/321) · historical brief** for [Unit 3](../../ALG2.md#unit-3).
One private TypeScript PR. At Restore three rules keep the
same survivors. Can another reader tell why the requests
differ, trace a single decision to every occurrence and
store, and tell when a failed request can hide a conflict?

Run one authorized [correct](../../spec/alg2/08-discovery.md#3-correctd-s-roles-h-p-rule)
with no tests and an explicit constant fallback. Read
[08 §§1 and 3–7](../../spec/alg2/08-discovery.md),
[10 §2](../../spec/alg2/10-observations.md#local-decisions-and-alternatives),
[3.26](3-26-whole.md) and [3.28](3-28-standing.md) with
their references, especially [04 §4](../../spec/alg2/04-coverage.md#4-deciding-a-request),
[05](../../spec/alg2/05-typed-bytes.md) and [06 §4](../../spec/alg2/06-receipts.md#4-checking-portable-evidence).
Use [discovery §§7–8 and 10–11](../../vectors/alg2/discovery.md#11-which-occurrences-led-to-one-correction-decision),
[coverage §§6–12](../../vectors/alg2/coverage.md),
[receipts](../../vectors/alg2/receipts.md) and
[handoff §§1–4](../../vectors/alg2/handoff.md).

## One instruction

1. Take checked D and roles, the fallback, a common clock,
   S as an ordered slot of strict [3.24 columns](3-24-acquire.md)
   and an optional DemandsWork. Start fresh with no earlier
   observations. The caller has checked the instruction and
   all bindings including H and P, and authorized recursive
   disclosure of keys. Only S supplies requests. Accept no
   rule callback. Require exactly ignore, dispute or suppress
   as primitive Text. Reject a missing or bad fallback,
   including allow, with TypeError before reading the slot.
2. Keep 3.26's checks of handles, meter, exact schemas
   Set({ref Ref}) and Set({role Text}), clock, counts,
   columns and distinct names. Snapshot the slot once,
   even on empty inputs. With no seeds make no requests.
   With zero roles make no visits and keep D reached.
   Both cases still judge standing. A single empty Text
   role still needs its requests.
3. With roles present use 3.26's whole Ref queue, strict
   incoming questions and three passes per visit. Queue
   all seeds in typed order. At each t ask at Ref(t) and
   each role with context omitted. For r roles and c columns
   demand (i × r + j) × c + k belongs to visit i, role j
   and column k, from zero. Size and build all questions of
   the visit, take all pins, then all answers, then resolve
   evidence and check individual responses in demand order.
   Visit leaves. No pointers, header or proof index requests.
4. Read rows of individually valid responses in demand
   order then local row order. Each Pointer with citing Ref n
   witnesses the ordered pair (n,t). Decide **once per pair**
   across all roles, positions and components. Apply the
   same fallback at every depth. Keep the pair even if n
   is already reached. Ignore records the pair without
   following it. Dispute and suppress enqueue n on first
   encounter unless already queued or visited. Never wait
   for standing to choose the next request. Never expand a
   failed answer, an unused candidate or another pointer in
   a supporting body. Retain only actual matching rows.
5. A constant rule needs no group test. A single witnessed
   pair suffices to follow it under dispute or suppress,
   even if a sibling request failed. Explore all such paths
   despite an omission, qualification disagreement or other
   failure. A known identity conflict may stop the run at
   the end of its visit. Use one [comparison](3-20-demands.md)
   over all visits including failed encounters. If there is
   no conflict, failed demand or inventory disagreement, run
   [3.21](3-21-implied.md) once across all demands together,
   skipping it only for zero demands.
6. Only after those checks pass, run [standing](3-28-standing.md)
   once over D and the indexed decisions. Supply one local
   group per reached target, empty at leaves. This step
   makes no store calls. Refuse identity-conflict ahead
   of incomplete, then cycle. Give only the reason on
   refusal. No partial run. Never seal unchecked caller
   state. Symbolic conflict tests can return only outcomes.

## What must remain traceable

On success keep a sealed run with D, roles, the fallback,
names in slot order, visits by Ref in encounter order, checked
strict Demands, response sizes, completed misses and the
3.28 run with its three relations and all links. A reader
can go from a demand to visit, role and component and back.
Retain empty responses even at targets with other hits.

From each **decisions row**, including an ineffective or
ignored one, expose the matching occurrences in increasing
authored position. Within this pair each position identifies
one occurrence. Give every (demand, local row) for it in
demand order. Keep the role and context recoverable through
the actual row. Conversely from every such local row give
the decisions row and occurrence within its group. These
links must agree in both directions. Follow demandAt and
rowEvidence to the exact q, receipt evidence, containing
body and authored position. A completed miss has no row.
Use direct indexes. Inspect only the requested entries or
lists, without another graph scan or lookup.

## Work and bounds

Share the existing traversal and checks where they coincide.
Keep both discovery modes and the standalone standing step
working with unchanged meanings and charges. Group with
fixed-width Ref keys and exact position numbers. One indexed
pass can connect groups to the ordered decisions. Apart from
existing checks and standing, allow linear work and storage
in the inputs, reached Refs, demands and received rows with
expected constant-time indexing, plus O(p log(p+1)) to
order p distinct positions per pair. Never enumerate paths
or scan every row for each pair. Count visits, requests,
received rows, pairs, occurrences and links. Show the work
of standing separately, including its local lookups. State
temporary and retained costs and copies outside counters.

Keep 3.24's prefix bounds, 3.26's reservations and one set
of 3.20 totals for the whole call. Reserve r × c per Ref
before queuing, all seeds together before column entries.
Share one fraction allowance and Value meter through the
entire run. Apply 3.28's pair and output limits there.
An intermediate Set(Pointer) is unnecessary and its size
cannot be a reason to stop. The checked input responses
and the three output Sets each have their own node limits.
ExecutionLimit gives no semantic result. Private tests can
lower limits only. Keep the existing host checks, copy and
single-read rules. Propagate exceptions unchanged. Reject
malformed arguments and forgeries with TypeError, bad
positions with RangeError. Each call has its own state and
limits even when nested. A reused meter keeps its charges.

## Evidence for merge

1. Independently derive all [§11](../../vectors/alg2/discovery.md#11-which-occurrences-led-to-one-correction-decision)
   orders, lengths and digests before checking the witness.
   Use signed evidence and keyed callbacks that reject
   unlisted requests. Check every row, link in both directions,
   source row, visit, component, miss and demand, including
   reversed slots. For suppress at Start, Withdraw, Restore
   and Copy require 4,504 / 7,002 / 9,500 / 9,746 delivered
   octets. Check both Start question hashes. Correct the
   Start fixture in typescript/test/discover.test.ts too.
   Its M column and evidence use revision 02 instead of
   01. Assert the actual questions from that run. Leave
   Withdraw at 02. At Withdraw use the file and independent pins.
   Require six pins and answers each, twelve lookups and
   verifications each, six response decodes and 25 candidates.
   Ignore at Restore uses 4,750 octets. Check the added seed,
   both withheld responses separately and the unused m.
2. Run all three rules on the two-role graph. Check §8's
   twenty demands and 25,178 octets for suppress and dispute.
   Require ten received rows, seven positions, five decisions
   and thirteen misses. Under ignore require four demands,
   6,461 octets, seven rows, four positions and two decisions.
   Try uses alone, empty Text, zero roles, empty D and c
   also seeded.
   Repeat with a's position 0 given context Some("c").
   Rebuild all dependent bodies and evidence. Derive the new
   decision order too. Under dispute a → f moves from row 2
   to row 4. Require 25,186 octets. In a uses response
   position 1 now precedes 0. Check each local
   row and its reverse link. Try equal coordinates under
   two names and repeated deliveries. Use a landed relation
   operation on a result.
3. Exercise the §7 constant cases and every §11 conflict
   and loss in both slot orders. Check the exact reach with
   and without symbolic identification. Put one unused note
   at a failed earlier request and the other only at d, as
   in 3.26. Try losing the only valid route by wrong digest
   and by missing proof. Keep the candidate. Separately
   change only A's qualification at n at Withdraw. Under
   suppress or dispute require incomplete across visits.
   Ignore still passes with the original seeds. Check that
   standing never runs after an earlier check failed.
   Leave abstract cycles to the existing 3.28 tests.
4. Check invalid fallback, bad schemas and a bad last
   column even on empty operands. Try forged handles and
   meters, hostile getters, editing earlier answers and
   future routes, changed inspection copies, nested calls,
   reused meters and thrown exceptions. Arm every callback
   to throw during inspection. Use a signed chain of at
   least 32 hops with a final miss. Require one visit per
   Ref and one implied-row check over the closure.
5. Under private limits at Withdraw fit six demands with
   suppress. At five stop on reserving n after the two pin
   calls at b, before asking at a or n. Fit four with ignore.
   Fit 7,002 octets and 25 candidates independently and
   stop one short of each. Split fraction work between
   visits as in 3.26 item 5, fitting exactly and exceeding
   by one. With zero roles fit 16,382 isolated seeds and
   stop at 16,383 on causes.
6. Use [3.26 item 6](3-26-whole.md#evidence-for-merge)
   with context Some("c") at **both** positions 0 and 1
   in the second body. Suppress. The two responses imply
   a Pointer union of 65,537 nodes. Still pass with three
   visits, six demands, two decisions and 10,921 occurrences.
   Repeat the first response under a third name. Require
   nine demands and 16,381 contributions to the same two
   decisions. Check the links including local rows for
   both context-bearing positions.
7. Catch these faults individually. Follow an ignore,
   drop an ignored pair, skip a dispute, treat dispute as
   suppress, decide separately by role, decide separately
   by component, merge pairs by source alone, collapse
   repeated positions, lose an equal contribution, use
   local row as authored position, use encounter order as
   decision order, lose a reverse link, skip a pair to a
   seed, stop on a failed sibling, expand a failed answer,
   forget a failed encounter, reset inventory between
   visits, skip implied rows, check all rows at every visit,
   reset the demand allowance or reset the fraction
   allowance between visits. For each run one named small
   test alone on unchanged code and then alone on its
   disposable mutant. Restore from a saved copy and compare.
   Bound even faulty traversals with a finite callback guard.
   Never run large cases on mutants. Use heap and time
   limits, core dumps off, four workers at most and the
   branch npm safeguards. Run typecheck, private suite and
   unchanged 101 claims on Node 24.0.0 and 24.14.0.

Only typescript/src and typescript/test change. No new
dependencies, other witness, archive or live service.
Leave tests on matching groups, endpoint and source reads,
earlier rows, program validation, authority, cross-instruction
reuse, portable Basis and Replay to later slices.
