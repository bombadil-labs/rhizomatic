# 3.36 · Which decisions depend on this source read?

**Landed in [PR #328](https://github.com/bombadil-labs/rhizomatic/pull/328) · historical brief** for [Unit 3](../../ALG2.md#unit-3).
One private TypeScript PR. Can a reader follow one
source answer to two different judgments? Which stores
supplied the occurrence behind each kind of hit? When
can an empty answer reveal a conflict that withholding
the answer would hide?

Extend [3.34](3-34-acquire-endpoints.md) with
[3.35](3-35-source-pointers.md) in one authorized
correction. Carry their contracts forward with the
changes below. Use [discovery §18](../../vectors/alg2/discovery.md#18-one-source-read-behind-two-judgments)
with §§8, 16 and 17. Read [08 §§3–7](../../spec/alg2/08-discovery.md#3-correctd-s-roles-h-p-rule),
[04 §§1–4](../../spec/alg2/04-coverage.md),
[06](../../spec/alg2/06-receipts.md),
[10 §2](../../spec/alg2/10-observations.md#local-decisions-and-alternatives),
[11 §4](../../spec/alg2/11-program-bytes.md#4-correction-rules)
and [14 §2](../../spec/alg2/14-basis.md#2-the-request-table).
The caller establishes the binding, clock and permission
to read, combine, disclose and reuse.

## Ask once, judge each pair

1. Extend correctEndpoints and its underlying comparison
   and traversal. Keep its arguments, preflight, queue,
   groups, endpoint reads and previous results and charges
   for rules without pointer sites. Read the two independent
   requirement flags from the checked rule. Keep the stops
   in judgeRule, 3.31 and any direct session that still
   cannot take a prepared source. Replace only obsolete
   deferral expectations. Keep exists and correlate deferred.
2. Take the incoming batch in S at each target t. Every
   individually valid row contributes to a pair (n,t).
   If the rule has any pointer site, each such pair needs
   one strict pointers(n) read in S, across every column
   in that slot, regardless of the incoming roles. Count
   one use per pair, even for several sites, a skipped
   operand, a blocked pair or a source already reached.
   No pairs means no source reads. A pointer answer
   creates no pairs or visits of its own.
3. For this call the slot, columns, prefixes and clock
   are fixed. Index the new reads by the exact Ref n,
   separately from body and proof. Reuse every outcome
   including a complete miss or a failure across all
   visits. Each name retains its own demand even at equal
   q. Never retry. A read first needed at a blocked visit
   can still supply a later judgment.
4. Use one further batch at the visit if anything is
   new. Take all new endpoint demands in 3.34 order,
   then new pointers reads in first pair encounter order
   and S order within each. Reserve each width once
   before building its questions. Build and charge the
   whole batch before any pin callback. Finish all pins,
   then all answers, then evidence, using 3.24 ownership
   and routes. Finish either batch and stop on a known
   identity conflict before further work at that visit.
   These orders serve this helper and its inspection.
5. Every component must pass individually for a read
   to be available. Merge each complete source read
   once as a [3.23](3-23-strict.md) one-key union.
   Prepare the exact keyed Set once as in 3.35, including
   the empty Set. Keep its typed order, every role, target
   and context, and every local contribution. Use the
   merge below assembleStrict. A joint check here could
   stop exploration too soon. Never supply a missing
   answer or row from a body, the group or another route.
6. Block a pair once if its source read or any required
   endpoint read failed, or if matching is required and
   any incoming request at t failed. A pointer site alone
   does not require the whole incoming group. Neither
   a qualification disagreement nor an omission between
   individually valid responses blocks judgment. Use the
   actual rows. Judge each eligible pair once in encounter
   order under 3.35, including every site after a winner.
   Follow dispute and suppress. Continue other branches.
7. Keep one comparison across incoming, endpoint and
   source demands, including accepted candidates at
   failed requests. Apply 08 §5. Identity conflict wins,
   then incomplete, then cycle. Check implied rows once
   on all distinct demands together when due, after
   exploration. Run standing once only after those checks
   pass. Return only the reason on refusal. Symbolic runs
   expose only the outcome. A limit gives no semantic
   result.

## Inspection

Keep the incoming and endpoint numbers and links. Number
source reads and source component demands separately from
zero as in §18. On a successful run expose by direct index

- each source read's Ref, prepared input, union, demand
  range and all uses as decisions rows in encounter order,
  including ignored and ineffective pairs
- each source demand's read, S position and component name,
  exact question, pins, evidence, size and local rows,
  plus the list of completed source misses
- every union row's contributors as (source demand, local
  row) in S order and the inverse from each local row
- each decisions row's source read or null when unused.
  Its judgment retains that same prepared handle. A
  pointer hit indexes the union. A matching hit indexes
  the incoming group. Keep the kind with each site and
  both paths to the original evidence, even with no hits.

Earlier calls have no source reads or uses. Keep sealed
handles, fresh inspection copies and the earlier TypeError
and RangeError rules. No graph search, callback, judgment,
decoding or verification during inspection. No exported
route can seal caller-supplied evidence links.

## Work and limits

- Keep 3.34's host, ownership, nesting and limit rules.
  One allowance of 1,024 demands, one set of 3.20 totals
  and one fraction allowance span every batch. One rule
  budget for steps, components and arithmetic spans both
  kinds and all pairs. Charge each actual delivery. Reuse
  adds no demand, candidates or delivered octets. Keep
  65,536 nodes per materialized Value including each union.
  Private limits may only be lowered.
- Reuse the landed batch, merge, preparation and judgment
  code. Borrow rows. No second preparation, sort, union
  or validation of a source Set per use. Construct predicate
  environments at most once per input entry per judgment.
  Retain hits and links without copying a read's rows or
  contributors per pair. Keep links linear in demands,
  rows and uses. Account separately for the predicate work
  on every pair, including repeated uses of one source.
- Distinguish source demands, reads, uses, reuses, failed
  reads, union work, preparations and prepared rows from
  the earlier counts. Count failed reads after the batch
  conflict check. Report blocked visits, blocked pairs,
  judgments, rule costs, retained positions and temporary
  work outside counters. A meter can accumulate across
  calls. Cache entries and allowances cannot.

## Evidence for merge

1. Derive §18's bytes, order, links and counts before
   running the witness. Use signed replies and keyed
   routes with finite guards. Check both bindings, all
   callbacks and phases, every hit, miss, contributor,
   use and inverse, shared handles, decisions and output
   bytes. Follow both index 2 hits to the actual stores
   and authored positions. Assert demand and local row
   numbers on both paths. Reverse S, H and P separately.
   Run quotes alone. Arm routes to throw during inspection.

   | Count | expected W | expected W0 |
   |---|---:|---:|
   | Incoming, endpoint, source demands | 20,20,8 | 16,20,8 |
   | Source reads, uses, reuses | 4,5,1 | 4,4,0 |
   | Source preparations, rows, contributors | 4,8,12 | 4,8,12 |
   | Lookups, verifications | 96,102 | 88,94 |
   | Candidates, delivered octets | 215,60823 | 198,56063 |
   | Judgments, predicate runs, hits | 5,34,9 | 4,28,8 |
   | Executed occurrences | 406 | 332 |

2. Run the §18 losses in both S orders with true and
   symbolic addresses. Assert exact reach, which requests
   run, failed reads, blocked pairs and no retries. Check
   the moved conflict, both first uses at a or b and the
   negation case. Also split the notes between a failed
   proof request at a and a withheld pointers(a) response
   with candidates retained. With matching blocked by L's
   lost quotes at f the conflict must still win. Remove
   every valid incoming row for a and neither read at a
   occurs. Check a missing pin, bad commitment and lost
   observation proof on a source demand.
3. Test a pointer site only behind a true disjunction,
   an endpoint selected only inside a pointer predicate,
   a rule with no endpoint fields and a rule needing no
   source read. Include unequal widths, two S names at
   equal coordinates, a cutoff and clock, zero roles,
   empty Text and empty D. Check misuse, changed replies
   and routes, mutated inspection copies, thrown errors,
   nested and repeated calls on one meter.
4. Fit the demand, candidate, octet and step totals above
   and stop one short of each under lowered limits. At f,
   19 demands stop before any endpoint or source pin.
   Twenty allow the whole second batch before the queue
   needs more. Split a fraction charge across an incoming
   delivery and a pointers delivery as in 3.34. Show each
   fits alone and together they can exceed the allowance.
5. Probe the following faults separately. For each pass
   one named small test alone on unchanged code, fail it
   alone on the mutant, restore from a saved copy and
   compare. Report the failure mode. For the wrong slot
   check callback order or contributor positions. The
   two slots in §18 contain the same names.

   - Ask about t instead of n. Use the proof slot for
     pointers. Ask for every seed. Skip a hidden pointer
     site's read. Skip a source read at a blocked visit.
     Start endpoint answers before source pins finish.
   - Filter source rows by incoming roles. Take the group
     as the source. Sort by authored position. Lose one
     copy. Use an incoming demand number for a source link.
   - Prepare again on a second use. Retry a failed read.
     Reuse a judgment by source alone. Drop an ignored
     use. Lose the second use of c.
   - Require matching for a pointer-only rule. Treat a
     failed read as empty. Block on a committed omission.
     Forget candidates at a failed source request. Exclude
     source reads from the joint row check.
   - Reset demands before source reads. Reset rule steps
     between pairs.

Only typescript/src and typescript/test change. No new
dependency, other witness, archive or live service.
Require typecheck, the full private suite and all 101
unchanged claims on Node 24.0.0 and 24.14.0. Follow
the branch safeguards on installs and probes. Bound
inputs, time and memory, disable core dumps and use
at most four workers. Leave earlier relations, program
bytes, authority, cross-instruction reuse, Basis and
Replay for later work.
