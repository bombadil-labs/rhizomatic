# 3.62 · Who cited this finding, and where did the search end?

**Agreed next slice** for [Unit 3](../../ALG2.md#unit-3).
One private TypeScript PR by Opus 5.5.

How does a reader know the search reached a leaf? Can a
second reader tell which store stopped supporting a citation
while both the citing assertions and the pointers stayed
the same? Can two calls share a reply without inheriting
each other's scope?

Start with [Replay §§48–49](../../vectors/alg2/replay.md#48-who-cited-this-finding-and-where-did-the-search-end)
and [discovery §§7–8](../../vectors/alg2/discovery.md#7-where-exploration-stops-on-failure).
Use [the index](../../spec/alg2/README.md), chapters 01–06,
07 §§1–3, [08 §§1–2,5,7](../../spec/alg2/08-discovery.md),
[09](../../spec/alg2/09-programs.md), 10 §§1–3, 11 §§1–3,6
and 12–15. Keep the evidence, limits and ownership rules
of [3.26](3-26-whole.md), [3.45](3-45-shared-evidence.md),
[3.46](3-46-handoff.md) and [4.13](4-13-incoming.md)
except as stated here.

## One program instruction

1. Check exactly `["discover", S, K, roles, mode]`. Check
   arity, indexed slot, then the two relation operands in
   order, then mode. Apply the common name, declaration
   and site rules of 3.46. Require exactly Set({ref Ref})
   and Set({role Text}), from parameters or earlier ports.
   For "whole" supply only rows, Set(Pointer). Preserve
   both operand appearances, the slot ordinal and the mode
   in the plan. Check idle sites too. Unknown mode is a
   static fault. At "whole-and-parts" keep a local stop
   after checking arity, slot, K and roles. Earlier faults
   win. This stop can hide a fault in a later declaration.
   Keep batch slots, all and program probe deferred.
2. As in [3.43](3-43-restrictions.md) and 3.46, ask for
   an explicit decision on this recursive flow of keys,
   combination and reuse at every declared site. Identify
   discovery separately with its call path, instruction,
   effective slot and ordered column positions. Mode is
   fixed by the pinned site. No input rows. Cover skipped
   calls, idle sites and empty operands. A missing or denied
   decision refuses invalid-binding there with call prefixes
   before any data access. Preserve the explicit prior
   authorization premise of earlier entries without a
   decision lookup. Caller policy can distinguish a fixed
   incoming read, a discovery and a correction.
3. Demand both operands when rows are needed. Run once,
   at the usual point in instruction and call order. Each
   occurrence has its own reached set. No seeds means
   nothing reached. With zero roles keep all seeds reached
   and make no visits. With roles, enqueue the seeds in
   typed order, marked on entry. Even the empty Text is
   a role. Complete a visit for each reached Ref, including
   every leaf. Ask incoming at each role and tagged Ref in
   role order, then effective slot order. Omit context.
   No pointers read or rule decision. Never follow an
   Occurrence, an unasked role or an extra pointer seen
   only in a body.
4. Extend the shared execution of 3.46. Each discovery
   is one step. Use the same index of global column and
   complete q through reads, discoveries and corrections.
   Within a visit prepare and size the batch, then take
   pins, answers and evidence in 3.26 order for new
   entries only. Log every use including hits and misses.
   Apply the same exploration to reused replies. No second
   callback, checking of signatures or replay through a
   simulated store. Keep one identity and inventory check.
5. Follow each individually valid response in demand
   order, its rows in typed order. Queue each new citing
   Ref on first encounter. Keep every returned Pointer
   and every contributing copy even for known Refs.
   A failed component adds nothing. Keep exploring other
   branches. At batch end a known identity conflict wins.
   Otherwise complete exploration before refusing for
   failed requests or inconsistencies. Apply the cumulative
   implied-row checks of 3.45 at step end, including prior
   strict entries. No cycle refusal in discovery. Refuse
   at the original instruction with all call prefixes
   and no later execution, partial result or sealed links.

## After transport

- Carry this through the result, invocation, Evaluation,
  Basis and Replay producers and the offline reader of
  [4.20](4-20-verify-replay.md). No new wire items. Keep
  shared entries once in canonical order and every use
  separately. One visit can lead to many component entries
  and the same entry can serve multiple sites. Restore
  labels by site, slot and exact key. Keep empty responses.
- During [conditional calculation](4-12-calculation.md)
  use only the received arguments, graph, bindings and
  table. Compute the same queue from the matching rows.
  Require the exact entry for each use in order. Stop at
  the first absent one. Reject unused entries, wrong
  selections and unequal outputs as usual. Preserve the
  4.11 row and key checks. Even a negative fractional
  claimed position is a Number. Compare full Pointers.
  Do not index into a body or check a signature here.
  No calls to a store. Verification independently requires
  permission, pins, deliveries, bodies and the exact report.
- On both paths start at any output and follow the
  operation, operands, call ports and selected instance to
  the actual discovery. Expose the seed and role inputs,
  reached Set, visits, typed results and links of 3.26.
  Keep visit order apart from typed Ref order. Give all
  contributing (demand, response row) pairs per result in
  demand order. From any demand recover the visit, role,
  component, use, exact entry and response, including
  a completed miss. Recover the uses of each entry.
  Preserve the local slot and parent restriction links.
  Link demands to replay evidence through existing tables.
  Calculation alone attests to no signature.
- Follow existing handle and copy rules. Brand checks,
  TypeError on misuse, RangeError for positions, fresh
  arrays. Keep earlier APIs for earlier runs. Use the
  shared inspection path for a demanded discovery even
  with no correction. Never report only the ordinary
  reads. Preserve the sequence path for runs with neither.
  No need for a new supplied multi-step API. Document
  widened types, counters and work outside them. Check
  affected consumers and report any break.

## Work and limits

- Extend the program limits of 3.46 and 4.13. Count reads,
  discoveries and corrections together against 16 per body
  and 16 demanded source steps over the run. One slot width
  per executed discovery against 1,024 positions, even with
  no demands. Preserve the width preflight of execution.
  Charge both input row counts before discovery. Charge
  repeated arguments and their uses as usual.
- Share 1,024 logical uses. Only demanded discoveries
  reserve uses. Reserve |K| × |roles| × width
  together. On execution reserve during preflight when both
  inputs are known, including unchanged forwarded arguments.
  With a computed operand reserve at the instruction before
  its first batch. Calculation reserves at the instruction.
  Reserve |roles| × width for each new citing Ref before
  enqueueing. Check products before allocation. No double
  reservation on visit. Charge every logical q against the
  16,777,216 execution octets, even on hits. Count physical
  work only on new entries. Keep 3.45's joint limits.
  Charge the complete embedded key pair per use before
  lookup against 16,777,216 octets in calculation.
- Preserve 3.26's per-Set 65,536 expanded nodes and
  comparison and fraction rules. Reached costs 4 + 2v for
  v Refs, result 9 + 6u + h for u distinct Pointers with h
  present contexts. Check before growth. No shared join,
  expansion or summary node charge. A local limit throws
  ExecutionLimit without a semantic result. Counts persist
  on a reused meter, allowances are fresh per run.
- Queue and index reached Refs, entries and reverse links.
  Apart from typed ordering, encoding, admission and
  cumulative checks, use linear work and storage in inputs,
  reached Refs, requests and received rows. Include repeated
  logical uses. Apply 3.26's assembly bound. No product
  matrix, path enumeration or scan of earlier responses
  per Ref. Single link lookup takes constant work plus
  the requested copies. Test construction and later
  inspection separately. Watch actual table or loop visits
  beyond self-reported counters. Account for copies.

## Evidence for merge

Derive expectations before reading any witness output.
Keep the derivations and private program constructions
for the isolated Rust export. Start from the supplied
contracts and fixture inputs. Do not use the standalone
discovery result to generate expectations.

1. **Echoes.** Rebuild the program and pin. Derive the
   four levels, example and all seven columns in §48.
   Check all 60 reports and verify offline with the
   original stores closed. Compare actual Answer and
   Candidates runs with the projections. Verify the
   example at each level only under its own selection,
   question and level. Rebuild Positions from real links
   twice, on execution and from the transported Basis.
   Check every value and entry along the way. Locate
   canonical table positions by name, index and key.
   Compare the result with the independent model.
   - At c follow both paths to f and at a follow all
     three positions, both store copies of each and
     their exact body positions. Follow each entry to
     the corresponding observation, receipts and author
     proofs. Show all four completed misses at d. Repeat
     with reversed bindings. Check callbacks, including
     every question and their order, against discovery
     §8. Verify the second holding independently before
     substituting its Basis under the first Evaluation.
   - Exercise every change in §48. Use fresh digests
     for edits. Check the first failed stage. Omitting
     entry 7 stops at use 16 (the seventeenth lookup)
     with one missing entry and no projection. Withholding a delivery also
     defeats verification. The conditional cycle adds
     one row, one copy and no new use. Require the same
     twenty uses even though f is now in citing.
2. **Scopes.** Rebuild the bytes, pins, level table,
   both call items and the six root items of §49.
   Verify offline and follow the same links on both
   paths. Check selections, restrictions, every use and
   callback, both refusal paths and the narrower success.
   Alternate queries to the two children. The second
   has no new answer callback. It still needs its own
   frontier, links and six logical uses. Check that an
   idle child is checked and authorized but runs no step.
   Select just narrow with localHits under a six-use limit.
   Both paths fit. The idle read and wide call reserve
   nothing.
   Reverse the order of read and searches in a repinned
   control. Keep the same entries and evidence. Require
   the ordinary read to reuse both completed misses.
3. **Integration and failures.**
   - Test every static change standalone, resolved and
     before data access. Put a faulty discovery in an
     idle declaration and an imported child, checking
     full sites. Test an allowed and denied flow, including
     in a skipped call. Check an unused discovered port
     cannot supply candidates. Supply K and roles from
     earlier instructions, including a call port.
   - Run discovery and a correction in both orders in
     one program. Use f and both roles as in §48, the
     same slot for S,H,P and constant ignore. The
     correction visits just f and needs four incoming
     uses. Require 24 uses of 20 entries, two distinct
     steps, no endpoint read and no extra pin or delivery
     on a hit. Exercise both execution and calculation,
     and verify after transport. Include a separate
     earlier strict read that disagrees in inventory or
     implied rows with a later discovery. Show both pass
     alone and refuse together at the later instruction.
   - Run the failed branches of discovery §8, “A conflict
     behind an omission”, through the program, including
     the two failures that hide the descendant, then the
     additional seed. Assert exact later requests and
     the absence of any following step. Use the existing
     private symbolic comparison only for the identity
     collision, with no usable run. Include the real
     distinct-body case. Keep failed answers out of the
     queue even if they include relevant candidates.
   - Cover invalid handles and positions, copies, one
     read per host field, exceptions and a fresh process
     loading each changed module first. Preserve earlier
     behavior and test any superseded local stops.
4. **Exact work.** Use default ceilings or internal
   lowered limits on small inputs. Never add a public
   limit switch. Derive larger products on paper.
   - Echoes at f with both roles, L,R, takes two
     instructions, one step, two slot positions, ten
     operand rows (1 + 2 + 7) and 21 projection
     occurrences (record, field, row). Reached, found
     and distinct cost 14, 52 and 12 expanded nodes.
     Count five visits and ten generated keys. Twenty
     uses take 2,220 q octets on execution. Calculation
     charges 1,260 embedded key octets (ten at 64 and
     ten at 62). No rule steps. The 13 empty replies
     are present hits on lookup.
   - Scopes takes three instances, seven instructions,
     three source steps, five slot positions, 24 operand
     rows (1 read key, 6 arguments, 10 and 7 in the
     children) and 33 projection occurrences. Count
     28 uses, 20 entries and eight reuses. Execution
     takes 224 + 2,220 + 666 = 3,110 logical q octets.
     Calculation takes 128 + 1,260 + 378 = 1,766 key
     octets. Physical answers and evidence are the same
     as in the wide search alone.
   - Exercise the full 1,024-use ceiling on execution.
     Supply distinct seed Refs, one role and one component.
     As in 3.26, use missing pins and null answers. At
     1,024 seeds reach the first request. At 1,025 stop
     in preflight before any data callback. With no roles
     keep all 1,025 seeds reached and make no visits.
   - Fit and stop one short on both paths for operand
     rows, occurrences, uses and the respective octet
     limits. Check the last completed work and untouched
     callbacks or lookups. At 19 uses Echoes stops on
     discovering d at c, after 16 component requests
     and before asking at d. Show the seed reservation
     stop before data callbacks for known inputs, and
     before discovery's first callback for computed
     inputs. Exercise shared limits inside the second
     child. Fit and cross source step and width limits.
     Repeat a run and calculation on accumulating meters.
   - Use small converging and branching examples with
     repeated copies and misses. Check queue growth
     and actual access to the response tables, including
     on repeated queries. Keep schedule and implementation
     counts separate from logical obligations.
5. **Single faults.** Each named test alone green, then
   red in a disposable copy. Restore saved bytes and
   compare. Report approximations, earlier stops and
   survivors.
   - Admit the wrong mode, extra field or a value operand.
     Skip an idle fault or a skipped child's permission.
     Drop the role demand for empty seeds.
   - Follow a's position 3. Constrain context to None.
     Treat empty Text as zero roles. Suppress a second
     citation or store copy. Skip the leaf requests.
     Queue the same source twice. Follow a body from
     a failed answer. Stop at a failed sibling. Skip a
     cross-step consistency check.
   - Reuse a frontier across calls. Ignore the child
     restriction. Reissue a completed miss. Lose an
     ordinary or correction use. Use discovery order
     as canonical table order. Confuse the citing
     position with the local response position.
   - On calculation accept a missing leaf entry, drop
     a back edge or reject a fractional position. Trust
     the edited results. Skip comparison with the rebuilt
     Basis. Check where the first difference is detected.
   - Skip operand charges on execution and calculation
     separately. Reset use room at a call. Charge only
     new entries. Rescan earlier responses per visit.
     Use bounded inputs even under a broken queue guard.

Change only typescript/src and typescript/test. Run
typecheck, the full private suite with the spec reporter
and the unchanged 101 claims against the pin on Node
24.0.0 and 24.14.0. Compare stdout byte for byte.
Use NODE_OPTIONS to bound workers' heaps, at most
four workers and one heavy job at a time. Stop and
report any shared contract conflict.
