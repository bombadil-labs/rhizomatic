# 3.25 · When can a reader reuse an answer?

**Landed in [PR #317](https://github.com/bombadil-labs/rhizomatic/pull/317) · historical brief** for [Unit 3](../../ALG2.md#unit-3).
One private TypeScript PR. At Withdraw there are fifteen
uses of six questions. Can a reader follow both uses of
one withdrawal and both misses at the archive, even when
the store answers each question only once? Which step
first proves an omission?

Acquire and compare a fixed sequence of already authorized
operations. Return the checked demands of each step on
overall success. Exercise the existing assemblers on them.
This is the part up to assembly. The caller already knows
the keys and the order. No dependency on a computed result,
recursion, program execution or portable request table yet.

Read [04](../../spec/alg2/04-coverage.md),
[06](../../spec/alg2/06-receipts.md),
[01 §§1–4](../../spec/alg2/01-values.md),
[02](../../spec/alg2/02-assertion-bytes.md),
[03](../../spec/alg2/03-proofs.md),
[05](../../spec/alg2/05-typed-bytes.md),
[08 §§1 and 5](../../spec/alg2/08-discovery.md),
[09 §§3–6](../../spec/alg2/09-programs.md),
[10 §2](../../spec/alg2/10-observations.md#requests-and-evidence),
[13 §2](../../spec/alg2/13-invocations.md#2-source-choices)
and [14 §§2–3](../../spec/alg2/14-basis.md#2-the-request-table).
Use [coverage §12](../../vectors/alg2/coverage.md#12-when-does-a-repeated-question-need-another-answer),
its earlier cases, [receipts](../../vectors/alg2/receipts.md),
[typed bytes](../../vectors/alg2/typed-bytes.md),
[handoff §4](../../vectors/alg2/handoff.md#4-what-must-travel),
[programs §6](../../vectors/alg2/programs.md#6-a-shared-program-has-distinct-call-sites)
and [Basis §§2–3](../../vectors/alg2/basis.md#3-reuse-without-losing-dependencies).

## A fixed sequence

1. Take a common clock, an array of [3.24 columns](3-24-acquire.md),
   an ordered array of steps and an optional DemandsWork.
   A step supplies mode, access, index, checked key Set
   and a flattened slot of distinct zero-based column
   positions in declared order. One column per distinct
   name throughout. Different columns may share coordinates.
   The caller has established every use, including permission
   to send each key, combine results and reuse the binding.
   No state survives into another evaluation, even on the
   same meter. Use generation 2, preview.1 throughout.
2. Before callbacks, check meter, clock, column and step
   array lengths, then steps in order. Per step check mode,
   access, index and exact key schema, permission for all
   as in 3.24, then slot length, cumulative slot and use
   limits, then slot entries. Require a nonempty slot
   even with zero keys. Check every column in array order
   as in 3.24, including distinct names after the entries.
   Read answer only for columns appearing in a declared
   strict slot. That is a function check even on empty keys.
   Accept an empty sequence, including with zero columns.
   Read required fields, lengths and own entries once.
   Reject inherited entries and holes. Snapshot as read,
   including future steps, routes and coordinates.
3. Execute steps in order. Build and size the current
   step's questions before its first callback, in key
   order then slot order. Stop at the first excess. Never
   issue or construct a later step's questions after
   refusal. Use the request codec and direct checked
   elements as in 3.24. The identity for reuse is the
   column and **complete q**. Equal typed keys constructed
   separately must work. The same column fixes the whole
   prefix, so its exact index and full key pair suffice
   there. Do not use only a digest, key payload, key
   position, slot ordinal or q without the binding.
4. Number distinct entries by first use as in §12.
   Within a step run the three 3.24 passes in demand
   order, skipping work already done. Ask pins once on
   first use. Ask for an answer once on first strict use,
   even after an unavailable probe. Resolve coverage only
   on first use, through that column's own lookup. Own
   every reply before the next callback. Check strict
   candidates and the response once on first strict use
   under that entry's original coverage. Include candidates
   behind an absent response or failed or unavailable
   coverage. Never borrow a witness from an earlier answer.
   Reuse the checked request, Coverage and any checked
   IndividualResponse. A probe after strict gets only
   the coverage and request. A later strict use cannot
   change a probe into a read.
5. Use [3.20](3-20-demands.md) with one continuing identity
   comparison and inventory comparison for this call.
   Include every reached body and every accepted strict
   candidate, including unused ones from earlier steps.
   Keep all the 3.18 rules for when to follow a list.
   A hit keeps its earlier facts in force. Finish the
   current step after a semantic failure. A reached
   identity conflict wins over incomplete in this step.
   Otherwise any failed use or inconsistent inventory
   gives incomplete. On passing those checks, whenever
   a step adds a strict answer, apply [3.21](3-21-implied.md)
   to all distinct strict entries so far. This checks
   earlier answers against new witnesses as well as
   the reverse. An omission gives incomplete. A step
   that adds no strict answer cannot change this row test.
   Never scan the contents of an index response for a probe.
6. On semantic refusal return only the reason and step
   number. Never return a prefix of the results. A host
   stop returns no semantic outcome. On success give
   direct access by step to mode, index, keys, slot names
   in order and a genuine Demands in local demand order.
   Give the shared entry number at each (step, demand)
   and the total distinct count. A reader can recover all
   uses by visiting those positions once. No reverse index
   required. Keep empty steps. No assembly in this helper.
   The caller can now use [3.22](3-22-probe.md) or
   [3.23](3-23-strict.md) on each step. Its local links
   still address that step alone.

## Limits and implementation

- Preserve earlier entry points, charges and refusal
  order. Factor the existing code for preparation,
  traversal and checking. Keep individual outcomes
  separate from comparison for later discovery. Give
  no caller a way to pass raw snapshots, mutable state
  or a claimed success into a constructor of checked
  results. A symbolic identity comparison for tests
  returns no handles. Inspection copies cannot change
  the run. Reject bad host inputs and forged handles
  with TypeError, invalid inspection positions with
  RangeError. Preserve thrown host exceptions.
- Local ceilings are inclusive. Allow 16 steps, 1,024
  columns, 1,024 slot entries summed over steps and
  1,024 logical uses summed over steps (each key count
  times slot width). Check each array length before
  allocation by it or reading its entries. Use the
  3.24 prefix and cutoff limits over columns once.
  Limit the sum of logical q lengths, repeats included,
  to 16,777,216. This bounds repeated construction
  and comparison even when the evidence is tiny.
- Separately share one set of 3.20 limits across the
  call. Count each distinct entry as a demand and its
  q once in delivered octets. Charge pins, evidence,
  responses and candidates only as obtained. On growth
  from probe to strict charge just the reply. Bound
  before copying or visiting as before. Keep one fraction
  allowance on the shared work meter. Never revalidate
  the checked rows, rehash deliveries or reverify proofs
  on a hit. Throw ExecutionLimit at a local excess.
- Count logical uses and q octets separately from
  distinct demands. Show pin and answer calls, lookups,
  verifications, response decodes and cumulative row
  checks. Use an index for reuse, with exact equality
  and a bound for long equal-length keys. No all-pairs
  comparison. A bounded repeat of 3.21 over the strict
  entries is acceptable here, at most once per step
  that adds one or more. Report its cost explicitly.
  Report separately the local row check that assembleStrict
  runs each time the caller assembles a strict step.
  This allowance does not extend to rechecking a whole
  graph at every recursive visit. State the costs of
  temporary copies, retained results and failures.

## Evidence for merge

1. Derive all §12 values independently. Run Withdraw
   from the file with independently stipulated pins.
   Each callback checks route, argument and order.
   The five steps make 4,2,0,0,0 pin calls and
   0,4,2,0,0 answer calls. Cumulative delivered octets
   are 4,048, 6,774, 7,002, 7,002, 7,002. In total
   require 15 uses, six entries, twelve lookups, twelve
   verifications, six typed response decodes and one
   strict candidate decode. The cumulative row checks
   cover four then six strict entries. Assembling the
   three strict steps checks four, four and one locally.
   Check every entry number,
   both assemblers' bytes and links and all paths to
   n and the misses. Use independently built equal keys.
   Repeat with lost inputs, only the first step, and
   Restore in a separate call on the same meter.
2. Exercise every §12 refusal and control, including the
   symbolic collision with the unused body and the earlier
   failing step. Through a symbolic comparison ensure
   that a reached coverage body from an earlier probe
   can conflict with a later strict candidate too.
   Check H then P with unused B, with and without the
   symbolic conflict, so both problems first appear
   at the same step.
   Test both orders of [§4](../../vectors/alg2/coverage.md#4-an-answer-changing-under-inspection)
   where specified, including equal coordinates under
   two names. Compare qualifications across a changed
   cutoff. Separate different boundaries. A step after
   refusal must never call out.
3. Test probe then two strict misses and the reverse
   under one binding with a silent issuer as in Basis §3.
   Use the two names at equal q of coverage §11 with
   different reports and again with identical replies.
   Distinguish body from proof at one Ref and omitted
   context from explicit None on the same Target.
   Check a reused batch all and reject it with indexed
   access even on an apparent hit. Keep empty steps.
   Count comparisons for several long equal-length keys
   sharing a prefix, including repeated uses. Check
   the count against the bound for the chosen index.
4. Pin preflight, ownership, nested calls and errors.
   Include a slot with an inherited entry and an answer
   whose candidates getter clears its response. Use
   both cases also on the original acquire. Change a
   later slot and column during the first callback,
   try a throwing answer getter on a probe-only column
   and alter inspection copies. A failed later strict
   step exposes no earlier probe. No cross-call reuse.
5. Check exact fit and one over for step, summed slot
   and use counts, including a repeated slot on empty
   keys and a use excess entirely from repeats. Use
   the [3.22 wide key](3-22-probe.md) in two probes.
   Both pass with 1,048,576 fraction units spent once.
   For D of §7, probe then strict H with A. Count 89
   question octets twice logically, 89 + 851 + 251 + 78
   = 1,269 delivered. Lower private limits in small
   tests to check logical q octets, delivered octets
   and candidates exactly and one over across steps.
   At 1,269 delivered octets the replayed q costs no
   extra delivery. At 1,268 stop on A. At four candidates
   stop before reading the one strict candidate after
   the four evidence items. Five fit.
   Keep test limits inaccessible to public callers
   and never raise a production ceiling.
6. Catch at least these small faults individually.
   Reusing by q across names, using local position as
   identity, ignoring the index, asking pins again on
   first strict use, treating a probe as a strict miss,
   repeating an answer call, returning strict rows to
   a later probe, losing a repeated use, dropping unused
   earlier candidates, resetting inventory between steps,
   testing implied rows only within steps, checking only
   new answers for omissions, running past the first
   refusal, resetting delivery limits, skipping the
   logical charge for hits and reading candidates before
   owning the response. Run one named test alone on
   unchanged code first, then alone on its disposable
   mutant. Restore from a saved copy and compare. No large
   mutant cases. Use time and heap limits, core dumps off,
   at most four workers and branch npm safeguards.
   Run typecheck, private suite and unchanged 101 claims
   on Node 24.0.0 and 24.14.0.

Only typescript/src and typescript/test change. No new
dependency, other witness, archive or live service. Leave
authority decisions, source declarations, recursive
requests, program sites, Basis and Replay to later work.
