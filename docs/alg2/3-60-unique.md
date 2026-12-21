# 3.60 · Does this claim have a unique supporting citation?

**Landed in [PR #376](https://github.com/bombadil-labs/rhizomatic/pull/376) · historical brief** for [Unit 3](../../ALG2.md#unit-3).
One private TypeScript PR by Opus 5.5.

A reader asks for one citation per claim. Can two requests
share the same citation? When do identical claims force a
refusal? Can the reader tell a miss among selected citations
from a missing response, even with the stores closed?

Start with [Replay §§44–45](../../vectors/alg2/replay.md#44-does-each-request-have-a-unique-citation),
§§39 and 43, [relations §§4, 12 and 14](../../vectors/alg2/relations.md)
and [discovery §8](../../vectors/alg2/discovery.md).
Read [01 §§1 and 3](../../spec/alg2/01-values.md),
[04 §§1–4](../../spec/alg2/04-coverage.md),
[05](../../spec/alg2/05-typed-bytes.md),
[06](../../spec/alg2/06-receipts.md),
[07 §§1–3 and 6](../../spec/alg2/07-relations.md),
[09](../../spec/alg2/09-programs.md),
[10 §§1–2](../../spec/alg2/10-observations.md),
[11 §§1–3](../../spec/alg2/11-program-bytes.md) and
[12](../../spec/alg2/12-result-bytes.md) through
[15](../../spec/alg2/15-replay.md).

## Require a unique match in a program

1. Bring the [supplied attachment](3-8-attach.md) into
   programs. Accept exactly `["attach", A, B, E, F]`.
   Check arity, then both operands as relations from left to
   right. Check E against A's row R, F against B's row S,
   then require identical key types. Keep the existing scopes,
   limits and binding order of join. Infer
   Set({left R, right Option(S)}) including the Option even
   on empty inputs. A program instruction gives one rows port.
   Preserve both operand links and expression spans [3] and [4].
   Include references from both keys in demand and sparse binding
   even when neither expression runs.
2. Use the same checker and evaluator on supplied rows, in
   programs and on a received Basis. Keep both operands even
   on an empty side. Bind a repeated operand once and charge
   both appearances. Use 3.8's key work and lookup order.
   Group by the whole typed key. Only a group requested on
   the left can refuse. Two distinct right rows suffice,
   including rows differing only in authored position.
   Neither two left requests for one row nor two producers
   of one right row suffice.
3. On success keep the complete result in left order. Reuse
   the existing inspection of both inputs, key expressions,
   typed keys, groups, right positions, misses and attachments
   at the actual instance on execution and calculation. Follow
   Some to the whole right row and None to a request and an
   empty group against that relation. Keep repeated requests
   separate. Preserve the existing errors and copies. A miss
   establishes nothing about rows outside the selection.

## Refuse at the instruction

A requested conflict gives `ambiguous` at the attachment,
with every enclosing call instruction in order. No run or
partial output. Obey chapter 09 priority, including complete
static checks of idle code, authorization before acquisition
and the first failing demanded instruction. Skip valid idle
attachments. Keep checking flows to idle calls. Preserve
the distinction between import and call paths.

Carry the same reason and site through every applicable
program entry, observed execution, result encoding, comparison,
Basis production and Replay retention. Keep the [call
diagnostic](3-41-calls.md) separate where already available.
No successful record, Basis, links or evidence accompanies
a semantic refusal. Never invent a wire format for a failed
calculation. With valid [4.11 inputs](4-11-basis-inputs.md),
ambiguity during [4.12 calculation](4-12-calculation.md)
defeats that calculation, like a cycle. Give no result or
partial links. A verified Replay requires success on actual
repetition under the original authority. Keep host errors
and ExecutionLimit separate from both outcomes.

Document widened public types including operation and refusal
unions. Check consumers and update comments describing the
shared allowance. Keep walk, discover, probe, batch and all
deferred. Preserve wire formats, permissions and claims.

## Work and stops

Use 3.8's limits and retain its comparison and storage bounds.
An attachment can repeat a wide singleton for each left row.
Charge its entire expanded result to the existing 4,194,304
shared nodes for join, expand and summarize, across instances,
on execution and calculation alike. Keep the 65,536-node
operation ceiling. Use the smaller remaining room at each check.

- Charge operand rows before the operation. Check room for
  the result type and Set node after binding, before keys.
- Evaluate all E then all F in input order. Build the right
  groups once. Look up requests in left order and refuse at
  the first ambiguous one. An earlier local stop still wins.
- Only after all requests pass, size the entire result from
  stored sizes. Count each left and each attached payload
  at full size on every appearance. Form no rows before it
  fits. Charge shared result nodes only on completion.
  Count attachments separately from join pairs. Do not build
  a join or rescan groups per request. Bound additional
  storage and work outside the meters, including empty cases.

## Evidence for merge

Derive expected values, bytes, links and costs before running
the witness. Keep the derivations of private controls for
the isolated Rust export.

1. **Unique.** Rebuild §44 and both complete inputs by hand.
   Check all 512 runs. Use the published example, levels,
   columns and every refusal. Rebuild Positions from the model
   and from actual links on execution and again from the
   transported Basis. Start at support, check every projection
   contributor, request, key, group and exact right row or
   miss. Check all left positions even with equal keys. Compare
   values at each hop. Verify every success offline without a
   store. Check the controls and edited Bases of §44 under
   fresh digests, including conditional success on (25,12).
2. **UniqueCite.** Rebuild §45 with the exact supplied imports.
   Check the 50 runs and all columns as above. Verify every
   success after transport. At (31,0,0) start at Some and
   follow b and c separately to the same witness. For each
   follow the actual calls, ports, union roles, decisions,
   two component uses per read, reused entries, signed
   responses, observations and receipts to a's body at the
   authored position. Compare proof and row bytes. Repeat
   with (31,0,4) and (31,2,3), including the misses. With
   (25,0,1) recover both unrequested rows. Check all §45
   changes, callbacks, first stops and idle selection.
   Include the withheld R delivery at (31,4,4).
   Deny the second call's argument flow before any access.
3. **Outcomes.** At both published success examples check
   actual Answer and Candidates against projections, the
   level table and verification only at the bound level.
   At (31,15) and (31,0,1) exercise plain entry, observed execution at all four levels, comparison, Basis production and Replay retention.
   Check the same reason and full site throughout. Use
   runProgramObserved at Answer and Candidates, runCalls
   at all four levels, runBasis at Basis and Replay and
   runReplay at Replay. Check the exact chapter 12 refusal
   bytes (64 and 79 octets respectively) for each refusal
   observation and the absence of every partial result.
   Use comparison at its supported levels.
   Compare refusals at different sites and
   a successful empty result. On the (31,0,1) refusal check
   the four entered calls through the call diagnostic alone.
   Make a separate root with two independent instructions,
   an ambiguous attachment and an incomplete read, both
   demanded. Run both instruction orders. The earlier one
   decides. As a local work check, after ambiguity require
   no request for evidence or delivery for the later read.
   Count route preflight separately.
4. **Other forms.** Exercise the §44 static edits, including
   the idle spare and imported fault. Run relations §14's table
   and both projections inside programs. Include a self
   attachment, two operand roles from different ports of one
   call, None keys and repeated delivery before Set formation.
   Use the same declaration twice and two distinct declarations.
   Inspect a collection constructor in each key in a program,
   including an unused right row and when the left side is empty.
   Supply a value parameter used only in F, with an unused
   earlier value parameter. Check demand with an empty right
   side and sparse binding lookups on calculation. Check fresh
   copies, wrong kinds, positions, forged handles, meter reuse
   and changed modules loaded first in fresh processes.
5. **Work.** Check both paths with existing private lower
   limits. For ambiguous calculations use the published
   successful Basis with the argument edit that causes the
   refusal. Prove the failure occurs during calculation.
   - Unique (31,13) takes 13 operand rows and 61 occurrences.
     E costs 5 per left row, F costs 7 per right row and
     shown costs 3 per left row. The attachment takes 17
     type nodes, one Set, five rows of six nodes before
     their optional witnesses and 9 + 9 + 10 + 9 witness
     nodes, giving 85. Five attachments and zero join pairs.
     Fit each total and stop one below. At 17 result nodes
     no key runs. At 84 all 46 key occurrences run but
     no attachment forms. At 60 occurrences all five formed.
   - At (31,15) the 53 key occurrences finish before
     ambiguity. Check stops at 52 occurrences or 17 nodes,
     then the semantic outcome at 53 with just 18 nodes.
     The earlier miss forms no row.
   - UniqueCite (31,0,0) takes 32 operand rows and 142
     occurrences. Count one argument row to Cite, 12 for
     Pointed calls and their reads and filters, two union
     operands, six rows passed to Unique, six attached
     input rows and five projected. Count three value
     arguments to Cite, 92 occurrences in its two calls,
     then 25 + 7 + 15 in Unique. Only the attachment draws
     on shared result nodes, 66 in all. Fit and cross each
     by one. At (31,0,1) the second right key takes the
     total to 134. At 133 stop before ambiguity.
   - Call Unique twice and demand both results on (31,13).
     Use a wrapper with no slots and only those two calls
     to the same import. Forward its two relation parameters
     as the same operands to each call. Each call selects
     support and details. Export the two support ports
     under distinct labels and select both.
     Fit at 170 nodes. At 169 finish the first attachment
     and its projection, then both sets of keys in the
     second, with only five attachments formed in all.
     Repeat on one meter with fresh allowances.
6. **Single faults.** In disposable copies run the named
   test alone green, then red with one fault. Restore saved
   bytes and compare. Record survivors, approximations and
   earlier stops.
   - Accept an extra operand, swap scopes, skip the idle
     fault, allow unequal keys, omit the Option wrapper,
     drop the second span or lose the parameter only in F.
   - Keep the first hit, count left requests as hits, count
     producers as hits, refuse an unrequested duplicate,
     ignore target, discard a miss, use group id as right
     position or charge a repeated operand once.
   - Drop the child prefix, give incomplete instead, run
     an idle attachment, make the later read win, expose a
     partial result, reuse the original y on calculation,
     throw on calculated ambiguity or accept an edited Basis.
   - Skip keys on an empty left side, charge the singleton
     once, size before deciding uniqueness, form rows before
     the size check, omit the shared charge on each path
     separately or reset room at a call.

Change only typescript/src and typescript/test. Report a trial
type error to Astra before widening scope. Use Node 24.0.0 and
24.14.0 for typecheck, the full private suite with the spec
reporter and the 101 unchanged claims against the pin. Compare
stdout byte for byte. Use NODE_OPTIONS for worker heap limits,
at most four workers, one heavy job at a time. Stop and report
a shared contract conflict.
