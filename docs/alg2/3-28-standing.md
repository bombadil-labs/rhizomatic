# 3.28 · Which corrections still act?

**Landed in [PR #320](https://github.com/bombadil-labs/rhizomatic/pull/320) · historical brief** for [Unit 3](../../ALG2.md#unit-3).
One private TypeScript PR. Start and Restore have the same
survivors. Can a second reader explain why b stands at
Restore, distinguish a disputed correction from a suppressed
one, and tell exactly which decision accounts for each
direct cause even when the survivor set stays fixed?

Build the standing step of [08 §§3–7](../../spec/alg2/08-discovery.md#3-correctd-s-roles-h-p-rule).
Read [01 §1](../../spec/alg2/01-values.md#1-types-and-comparison),
[05](../../spec/alg2/05-typed-bytes.md), [10 §2](../../spec/alg2/10-observations.md#local-decisions-and-alternatives)
and the [restricted earlier case](../../spec/alg2/corrections.md).
Use [discovery §§3–7 and 10](../../vectors/alg2/discovery.md#10-which-corrections-still-act),
[handoff §§1–2](../../vectors/alg2/handoff.md),
[the symbolic fixtures](../../vectors/alg2/corrections.json)
and [typed bytes](../../vectors/alg2/typed-bytes.md).

## Boundary

In a full instruction the reader must first explore actual
answers, decide eligible pairs and compare evidence across
the closure. That work is still ahead. Here a private helper
judges an **already decided** graph. The index below is a
local way to supply those decisions. It establishes neither
authority nor completeness. Never accept a host function
as a rule of the language. Keep this step usable on an index
of the eventual checked pairs. No store access or hashes
are needed here.

1. Take a genuine checked D of type Set({ref Ref}), a
   synchronous lookup by target Ref and an optional meter.
   Check the handle, meter, exact schema and callable before
   any lookup, even on empty D. Give the lookup just a fresh
   32-octet copy with no receiver. It returns an array of
   records with source (32 octets) and disposition (exact
   Text ignore, dispute or suppress). An empty array is
   complete. For the incomplete fixtures only, null instead
   of the array or null as a disposition means a missing
   required input. Return only `incomplete` on that finding.
   No identity comparison belongs here. Earlier checks
   must already have settled conflicts before this step.
2. Start with D. Look up each reached target once, including
   each leaf. One source may occur at several targets. At
   one target each source occurs at most once. The caller
   has grouped all occurrences already. Follow suppress
   and dispute, keeping even edges to reached targets.
   Record ignore without following it. Never inspect an
   unrelated group. Any traversal order is fine. Omitted
   reached inputs take precedence over a cycle anywhere.
   It is safe to return on the first known missing input
   in this restricted step.
3. On complete input judge admitted sources before targets.
   An admitted cycle anywhere reached, including a self-loop
   or disputes alone, gives only `cycle`. A source acts on
   every admitted edge iff it stands. A target stands iff
   it has no effective suppressor. Preserve direct causes
   only. An ignored decision is always ineffective, even
   when the source is reached independently and stands.
4. Return all three genuine checked relations exactly as
   [08 §6](../../spec/alg2/08-discovery.md#6-standing-and-outputs)
   specifies. Keep every reached target in causes and only
   standing candidates in survivors. Keep every pair at a
   reached target in decisions. Make the run opaque. Expose
   D, the three relations and, by causes row, the target,
   standing and links from each field's elements in order
   to zero-based decisions rows. Include every direct link
   exactly once. By causes row also list every decisions
   row for that target in ascending order, including ignored
   and ineffective pairs. By decisions row expose its four
   fields and the causes row of its source, or null if the
   source was never reached. The source of an ignored pair
   has a row if it was reached another way.
   A consumer must be able to read one target
   and its links without scanning other rows or either full
   relation. The two Refs of a decision identify the pair
   for later attachment of its witnesses. No copied paths
   or new serialization. A refusal carries no run.
5. Malformed host inputs throw TypeError, including a
   duplicate source at one target even with equal decisions,
   holes or inherited entries, non-octet or wrong-width
   sources, undefined replies, unknown dispositions, forged
   handles and meters. Invalid row positions throw RangeError.
   Read each length once, then own entries in order, source
   once and copied before reading disposition once. Use
   actual view extents. Keep the first copy even on shared
   or offset storage. Later lookups and inspection copies
   cannot change retained data. Propagate host exceptions.
   Keep nested calls independent, including on one meter.
   If a null disposition precedes a malformed entry in
   the same group, either an early incomplete or a TypeError
   is allowed. Leave that combination out of the tests.

## Work and bounds

Use iterative traversal and adjacency lists. Before forming
the ordered results, work and space are linear in reached
Refs and supplied pairs with expected constant-time lookup
on fixed-width keys. Never enumerate paths. Count lookups,
pairs, admitted edges, vertices judged, edge visits during
judgment, effective pairs and retained cause, decision and
source links. The two extra indexes use P decision positions
and P source positions including nulls for P pairs.
State what is counted. Keep order and construction work visible
separately, including the Value meter. An indexed pass over
the ordered results suffices for links. Never rescan a whole
relation per cause. Bound extra sorting by O(N log(N+1))
for N vertices plus pairs. State temporary and retained
costs, including any copies outside counters.

Use a local ceiling of 65,536 supplied pairs per call, ignores
included. Charge the group count against the remaining total
before reading any entry. Reached vertices are bounded by
|D| plus that total. Use the existing 65,536 expanded nodes
**per output Value**, including the type. Apply output
limits after deciding completeness and cycles. Check room
before building an oversized output. For V reached targets,
P pairs, E effective pairs and S survivors the charges are
4 + 2S, 8 + 4V + E and 7 + 5P for survivors, causes and
decisions. Charge every appearance even on shared storage.
A host ceiling throws ExecutionLimit with no answer. Keep
bounds local to one call on a reused meter. Smaller private
limits can exercise the same checks in tests. No public
overrides. These are witness limits only.

## Evidence for merge

1. Derive the [§10](../../vectors/alg2/discovery.md#10-which-corrections-still-act)
   results, ordering, links, lengths and digests independently
   before running the witness. Check full bytes and all links
   including the reversed groups, Fork and Changed. Trace
   b at Restore to the ineffective decision and through
   its source to the effective one. Compare with a. Check
   empty D and nonempty D with all groups empty. Check
   [§§3–5](../../vectors/alg2/discovery.md#3-a-withdrawal-across-three-repositories)
   after decisions, including n ignored at d but disputing e
   and the added suppressor k. A missing required input
   supplies no decision. Do not simulate proof or rule
   evaluation. Reuse at least one output in a landed
   relational operation and check the three schemas even
   on empty outputs.
2. Recheck every unchanged provisional fixture through a
   test adapter. Give distinct symbols distinct 32-octet
   labels. Apply the fixture's scope and same-occurrence
   rule, group repeated pairs, translate allow to suppress
   and omissions to null. Compare survivors, causes and
   refusals with the published expectations and with the
   provisional witness. The adapter must derive its inputs
   from the fixture alone. Leave the original witness, runner
   and expectations intact. Include [§7](../../vectors/alg2/discovery.md#7-where-exploration-stops-on-failure)
   cycle cases after conflict checking. Omit a different
   seed's group beside a complete dispute cycle in both
   seed orders by changing Ref assignments.
3. Check single reads and callback arguments. Mutate the
   lookup key, a source from a disposition getter, a prior
   group on a later call and returned fields. Cover proxies,
   offset and shared buffers, a bad last entry, duplicates,
   an inherited entry, thrown errors, nesting and meter reuse.
   Guard unrelated lookups with a throw. Use labels differing
   only at the final octet.
4. Judge a chain of 13,105 suppressions from one candidate.
   The leaf stands and the candidate falls. Decisions use
   65,532 nodes. One extra edge gives 65,537 and stops.
   With 16,382 isolated seeds causes fit exactly. Add one
   effective edge between those seeds for 65,537. Replace
   it with a self-dispute and require cycle. Under a lowered
   output bound prove cycle precedes size even where decisions
   alone would exceed the bound. Split a small pair ceiling
   across two groups, fit then exceed it with an ignore.
   Stop before the second group's first entry. A 65,537-entry
   first group needs only a sparse array and a read guard.
5. Use the provisional test's 40 layers of two shared
   suppressors above one root. There are 81 reached Refs,
   158 pairs, 80 effective edges and one survivor. Require
   one lookup and one judgment per vertex and bounded edge
   visits. Use a small diamond with finite guards for faults.
6. Catch these faults separately. Follow ignore, drop an
   ignored decision, merge decisions by source alone, skip
   disputes in reach, treat dispute as suppression, let a
   suppressed source dispute, erase an ineffective suppression,
   lose a second effective suppressor, let a dispute block a
   source's own suppression, include standing noncandidates
   in survivors, drop empty causes, link by input order,
   omit an ineffective or ignored decision from its target's
   list, give an unreached source a row, return null for the
   source of an ignored pair that was reached another way,
   conflate a missing leaf with an empty group, return cycle
   before checking completeness, disregard a dispute-only
   cycle, revisit a shared source, reset the pair ceiling
   between groups. For each run one named small test alone
   green on unchanged source then failing alone on a disposable
   mutant. Restore a saved copy and compare. Use finite guards
   and no large inputs on mutants.

Use the branch npm safeguards, core dumps off, time and
heap limits, at most four workers. Run typecheck, the full
private suite and unchanged 101 claims on Node 24.0.0 and
24.14.0. Only typescript/src and typescript/test change.
No dependencies, other witnesses, archive work or live services.
Leave acquisition, rule syntax and execution, programs,
authorization, portable Basis and Replay for later.
