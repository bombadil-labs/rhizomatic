# 3.34 · Which endpoint reads can change the next question?

**Landed in [PR #326](https://github.com/bombadil-labs/rhizomatic/pull/326) · historical brief** for [Unit 3](../../ALG2.md#unit-3).
One private TypeScript PR. Why do two bindings with the same
survivors ask different incoming questions but the same
endpoint questions? Can a reader trace one proof to all
the decisions that needed it? When does a failed request
hide a deeper conflict?

Run one authorized [correct](../../spec/alg2/08-discovery.md#3-correctd-s-roles-h-p-rule)
with explicit S, H and P. Use [discovery §16](../../vectors/alg2/discovery.md#16-which-endpoint-requests-survive-a-blocked-path)
with §§7–8 and 11–15. Carry forward [3.31](3-31-follow.md),
[3.32](3-32-endpoints.md) and [3.33](3-33-endpoint-rows.md)
with their contracts and the changes below. In particular
read [08 §§1 and 3–7](../../spec/alg2/08-discovery.md),
[04 §§1–4](../../spec/alg2/04-coverage.md),
[06](../../spec/alg2/06-receipts.md),
[10 §2](../../spec/alg2/10-observations.md#local-decisions-and-alternatives),
[11 §4](../../spec/alg2/11-program-bytes.md#4-correction-rules)
and [14 §2](../../spec/alg2/14-basis.md#2-the-request-table).
The caller establishes the binding, clock and permission
for every combination, disclosure and reuse.

## One traversal

1. Offer a separate call. Take D, roles, a bound rule,
   the common clock, [3.25 columns](3-25-reuse.md), S,
   H, P and an optional DemandsWork. Check the rule handle
   first. As in 3.31 check D and roles handles, meter,
   exact schemas and clock. Then check column count,
   the three slots in order, seed reservation and columns
   in array order. Each slot is a nonempty, flattened
   array of distinct zero-based column positions. Check
   lengths before entries and each position before use.
   One column per name. Permit overlapping slots and
   different names at equal coordinates. Check every
   column as in 3.24 including the strict answer route
   for every referenced column, then distinct names.
   Never read answer on an unreferenced column. Even
   empty D, zero roles and an endpoint-free plan require
   these checks. Finish before any callback.
2. Use 3.31's seed and queue order, whole incoming batch
   in S and first encounter order of pairs at each t.
   **Group every individually valid row**, even when a
   failed sibling blocks matching here. Keep every local
   contribution. Failed responses supply no pairs.
   An empty role Text still asks. No roles or no seeds
   means no visits, batches or pairs. With zero roles
   every seed stands.
3. For each witnessed pair in order, take the selected
   fields in [3.32 order](3-32-endpoints.md). For each
   use, find or reserve one complete strict read for the
   exact index and Ref. H always supplies body, P always
   supplies proof. Slots and prefixes are fixed for this
   call, so (index, Ref) suffices for a read, and within
   it each column has its own component demand. Never
   conflate columns at equal q. Reuse successes, complete
   misses **and failures** across either endpoint and all
   visits. Never retry or change pins. A Ref is enough
   to identify neither an index nor a component.
4. At each visit take one further batch of all new
   endpoint demands in first use then slot order. Omit
   empty batches. As for incoming, build and charge all
   questions in that batch before its first callback.
   Finish pins, then answers, then evidence in order,
   using the original column routes, individual checks
   and ownership of [3.24](3-24-acquire.md). Never skip
   a required input because another failed, a winner
   seems certain, a source is already reached or a test
   will be skipped. Finish a batch, then stop on a known
   identity conflict before further work at that visit.
5. A read needs **every** component response individually
   valid. For a complete read use exactly those rows,
   merging equal copies and projecting as in 3.33.
   A complete miss gives None or the empty signer set.
   A failed read blocks every pair using it. If the
   rule uses matching anywhere, a failed incoming
   request at t also blocks every pair there as in
   3.31. Otherwise it leaves witnessed pairs eligible.
   Judge each eligible pair once in encounter order,
   using its exact resolved pair and sorted group.
   Follow dispute and suppress. Continue all remaining
   branches. Neither a qualification disagreement nor
   a provable omission blocks a pair or changes a field.
6. Use **one** continuing comparison across S, H, P and
   all visits. Include accepted candidates even at failed
   requests. Keep 3.31's refusal priority, one implied-row
   check on all distinct demands together when due and
   one standing run only after success. No handles on
   refusal or from a symbolic comparison. No semantic
   result on a host limit.

## What a reader can follow

Keep 3.31's inspection paths and incoming numbering.
Retain the original rule and the ordered slot names.
Number endpoint reads and their component demands
separately as in §16. For unequal widths concatenate
each read's demands in order. Give direct access to
each read's index, Ref, projected value and demand range.
From an endpoint demand recover its read and component,
exact q, pins, evidence, response size and local rows.
List completed misses. Keep the union, element and
contributor links of 3.33 in both directions, including
every distinct proof and each store copy.

By decisions row expose each selected field's name
and read number. By read list every use as (decisions
row, field) in encounter then field order. Keep ignored
and ineffective decisions. The judgment's resolved pair
must agree with these inputs. Follow a matching witness
through its occurrence to the incoming demands as before.
Keep links even for a test without hits. Use direct
indexes and fresh inspection copies. Reading one link
or list requires no other graph search, evaluation,
lookup or verification.

## Work and safety

- Reuse the queue, column checks, batches, comparison,
  strict union, projection, rule and standing code where
  they coincide. Use the checked row conversions beneath
  the public assemblers. Calling assembleStrict during
  exploration can refuse too early. Keep intermediate
  state private. No new entry point may seal evidence
  or a successful run from caller assertions. Keep the
  old entry points, results and charges, including the
  3.31 stop on rules needing H or P.
- Read caller fields, lengths and own array entries
  once per appearance. Reject holes and inherited entries.
  Snapshot as read. Keep 3.31's host exceptions, TypeError
  on misuse or forgeries and RangeError on bad positions.
  No cache survives a call. Nested calls on one cumulative
  meter have independent state and allowances.
- Allow up to 1,024 columns and 1,024 entries per slot.
  Apply 3.24's prefix and cutoff limits once across
  columns. Share one set of 3.20 totals and one fraction
  allowance. Reserve incoming demands as in 3.31.
  Reserve the slot width once per new endpoint read
  before building its questions. Repeated uses add no
  demand, q bytes or candidates. Charge all actual uses.
  Keep 3.31's single rule allowances and 3.28's standing
  limits. Keep the 65,536-node limit per materialized
  Value including each one-key union and each resolved
  pair. Never require one combined Set over all reads.
  Private tests may only lower limits.
- Preserve previous work bounds. Use exact fixed-width
  indexes for reuse. Process each distinct complete
  read at most once, including union and projection.
  Borrow payloads. No scan or copy of the whole signer
  set per use outside actual rule work. No repeated
  sorting of slot names per key. Keep work and storage
  for links linear in demands, rows, pairs and uses.
  Report incoming and endpoint demands, distinct reads,
  field uses, reuse, failed reads, visits blocked by
  matching, blocked pairs counted once, judgments, row
  checks and standing separately. Account for temporary
  arrays, retained positions, type checks and other
  work outside counters.

## Evidence for merge

1. Before running the witness derive the §16 table,
   links and digests independently. Run both bindings
   with signed replies. Trace every call in order and
   every miss, contributor, decision, field and reverse
   use. Test each slot reversed, the added proof on f
   and the two witnesses it supports. Check the three
   output Sets, causes, all test results and matching
   witnesses. Arm all routes to throw during inspection.

   | Count | expected W | expected W0 |
   |---|---:|---:|
   | Incoming demands | 20 | 16 |
   | Endpoint demands | 20 | 20 |
   | Reads / uses | 10 / 20 | 10 / 16 |
   | Lookups / verifications | 80 / 86 | 72 / 78 |
   | Candidates / delivered octets | 178 / 50,090 | 161 / 45,330 |
   | Judgments / predicate runs | 5 / 7 | 4 / 6 |
   | Executed occurrences | 192 | 158 |

2. Run every §16 loss and conflict with both S orders,
   true and symbolic addresses. Check actual visits,
   blocked pairs and requested keys, including no retry
   of a failed read. Put one note at a failed incoming
   request and the other at an endpoint of its surviving
   sibling. Repeat one endpoint loss with a bad commitment,
   then with a missing observation proof. Omit a proof
   row at c under a third P name with L's coordinates
   and its own pins. Have that name agree everywhere
   else. Both answers pass individually. Use L's K
   proof to reach the conflict at d. With real addresses
   require incomplete. With the same complete rows
   keep both copies. With a different boundary permit
   the different answers.
3. Exercise all sixteen selections using §14's direct
   equalities on the a → f pair with just a as a source
   of citations. Check exactly the selected inputs.
   Run the two-test policy separately and show that
   missing proofs at f cannot affect it. Use unequal
   widths, overlapping slots, one component in all
   three slots, a shared key with different body and
   proof results, a cutoff and a common validity clock.
   For a rule without endpoints compare outcomes,
   requests and judgments with 3.31 on the §13 graph
   including a failed incoming request. Grouping counts
   can differ because 3.31 skips a blocked visit's rows.
4. Test empty operands, empty Text, bad handles, slots,
   duplicate names, a malformed last column, single reads,
   hostile getters, changed replies and routes, mutation
   of returned copies, exceptions, bad positions and
   nested and repeated calls on one meter. Under lowered
   limits fit the demand, candidate, octet and step
   totals above and stop one short of each. At f under
   expected W, 15 demands must stop before any endpoint
   pin. Sixteen allow all twelve endpoint demands there
   before the queue needs more. Split a fraction charge
   across S and H with distinct deliveries of a body
   carrying an extra Number. Show that each fits alone
   and together they can exceed the shared allowance.
   If touching the direct pair helper, test the size
   guard with a small lowered limit in scratch and
   document its temporary storage and checks.
5. Probe these faults separately. For each pass one
   named small test alone on the original, fail it
   alone on the mutant, restore from a saved copy and
   compare. Report the failure mode.

   - Skip endpoints at a blocked visit. Skip a field
     behind a true disjunction. Omit an ignored pair's
     uses. Require matching completeness for a pair-only
     test. Follow a pair missing one endpoint response.
   - Retry a failed read. Forget reads between visits.
     Separate source and target uses of one read. Merge
     body and proof by Ref. Merge aliases at equal q.
     Route P by H's column positions.
   - Substitute an incoming body for a missing header.
     Treat an omission as a failed input. Stop on a
     qualification disagreement. Drop accepted bodies
     at a failed request. Check implied rows only within
     each slot.
   - Keep one use per read. Keep one copy per proof.
     Give a field its encounter number as decisions row.
     Reset the demand limit between batches. Reset rule
     steps between visits.

Only typescript/src and typescript/test change. No new
dependency, other witness, archive or live service.
Require typecheck, the full private suite and the 101
unchanged claims on Node 24.0.0 and 24.14.0. Follow the
branch safeguards on installs and probes. Use time and
heap limits, core dumps off and four workers at most.
Leave source pointer and earlier relation tests, program
bytes, authority, cross-instruction reuse, Basis and
Replay for later work.
