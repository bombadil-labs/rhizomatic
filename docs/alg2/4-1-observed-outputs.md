# 4.1 · Which records produced this answer?

**Landed in [PR #340](https://github.com/bombadil-labs/rhizomatic/pull/340) · historical brief** for [Unit 4](../../ALG2.md#unit-4).
One private TypeScript PR by Opus 5.5. Two readers agree on
the values and the count. Can a colleague see that the records
differ? Can the local reader trace the extra build verdict to
the missing field check? When can the colleague ask
for another relation without asking a store another question?
What distinguishes zero contributors from missing evidence?

Start with [observation cases §§1, 3, 7–10](../../vectors/alg2/observations.md).
Use [01 §1](../../spec/alg2/01-values.md),
[09 §§4–5](../../spec/alg2/09-programs.md),
[10 §§1–2](../../spec/alg2/10-observations.md),
[12 §§1–2](../../spec/alg2/12-result-bytes.md) for content and equality,
[13 §1](../../spec/alg2/13-invocations.md) for the selections and
[14 §1](../../spec/alg2/14-basis.md) for direct parameters.
Build the two lowest levels in memory. Preserve the current
program subset, its local stops and all older entry points.

## Ask before execution

1. Add an entry alongside [the authorized context run](3-43-restrictions.md).
   Take the same checked plan or resolved graph and context inputs.
   Take the answer selection, a separate candidate list defaulting
   to empty and an explicit level, `answer` or `candidates`.
   Keep these choices independent. Require the same execution
   permission, extended here to cover this whole request. Give
   the trusted decision function the existing frozen execution
   input plus the level and candidate labels. Give both lists in
   caller order, including duplicate or unknown strings. Require
   a positive decision. Assume the caller has authority to see
   local diagnostics and the decision covers the intended disclosure.
   No new authority service.
2. Snapshot the new fields with the answer selection. Use the
   existing host checks, including own entries only. A malformed
   list, non-string entry or unknown level throws TypeError.
   The known levels `basis` and `replay` stop locally with
   Unimplemented. Apply the same level checks on comparison.
   Keep the order of shape checks, unresolved imports, context
   preparation and binding. At the root ask execution first.
   Check designations with the other root faults, before parameter
   and slot faults. Use `invalid-binding` at [] for an empty,
   repeated or unknown answer selection, or a repeated, unknown,
   overlapping or undemanded candidate. Even at Answer. No later
   decision, route lookup, instruction or store callback on this
   refusal. Column metadata and answer routes remain separate.
3. Use one static demand walk from the **answer only**. For
   each candidate check the root export's actual operand.
   Mark a relation parameter even when a selected output simply
   returns it. Follow every operand of each demanded instruction,
   including each argument producer of a demanded call. All
   three ports of a demanded correction qualify. All ports
   selected at a demanded call qualify, including one the
   caller never consumes. Keep checking port validity when
   checking the program. Distinct labels can name one operand.
   An equal result, shared argument object, identical instruction
   or another call of the same pin confers no demand.
4. Reuse the root marks during execution. Preserve binding checks
   even in skipped calls. Never let designation or level change
   marking, reservations, order, questions, assembly, charges
   for running instructions or the first execution refusal for
   fixed permissions. Keep the landed separation of logical uses
   and physical entries. A caller wanting new work must change
   the answer selection.

## Separate the observation from the local run

1. On success keep the usual local run. Its selected results
   are just the answers. Also retain the requested level and
   designation, both selections in declaration order, the exact
   decision inputs and links from each designated output ordinal
   to its checked operand and local value. Use the existing
   instance, argument, instruction, correction and call links.
   A local reader can check where a candidate came from even
   when disclosing only Answer.
2. Give the caller a separate sealed observation. Answer exposes
   just the answer fields. Candidates includes all answer fields
   and a separate record of designated fields, even when that
   record has no fields. Present each in root declaration order.
   Keep every label and the full checked value with its type.
   Do not expose output ordinals, pins, arguments, decisions,
   the local run, omitted labels or a way back to them through
   this view. Allow projection to Answer without revisiting
   a program or context. Projection cannot be undone from the
   projected observation. It leaves the original intact.
3. A semantic refusal from this entry gives a sealed refusal
   with only the exact reason and full site, available at
   either level. No run, partial result or candidate list.
   Propagate exceptions and local stops without an observation.
   A withheld observation supplies nothing to compare. Do not
   accept a caller's imitation of a result as a checked outcome.
   Leave the earlier check and resolve results unchanged. This
   entry starts with a checked plan or graph.
4. Compare two observations at an explicit level. Distinguish
   **equal**, **different** and **unavailable**. Check availability
   on both sides first, including when one side refused. A
   missing observation or a success below the requested level
   means unavailable. Refusals agree exactly on reason and site
   and differ from any available success. Compare successes
   by label within each included record. Require the same label
   set, exact types and equal values. A schema mismatch makes
   observations different even on empty relations. Ignore caller
   order, declaration order, sharing, program identity and
   provenance. Use the [typed comparison](3-1-typed-keys.md).
   After availability and refusals check the label sets of
   all included records. Then take answers before candidates
   and follow the left record's declaration order. Check each
   field's type before its value. Stop at the first difference.
   No serialization or digest shortcut.

## Work and ownership

- Keep all landed limits, including 64 outputs per body and
  128 entries in the answer selection. Allow 128 candidate entries
  separately. Over the limit throws ExecutionLimit before reading
  any of that list's entries. A duplicate inside the limit is
  a binding fault. Keep all allowances local per call.
- Index labels once. Use at most one root mark per instruction
  and one visit per demanded operand edge, including selected
  exports. Count them as before on success. Allow one extra
  mark per relation parameter. Bound the extra storage by
  the input lists, root declarations and exposed fields. Borrow
  sealed values. Do not expand shared types, copy rows or
  retain whole runs through observations. Require direct local
  inspection by position and fresh copies of exposed lists,
  links and sites. Guard constructors, handles and meters.
- Compare in work proportional to the labels, sites and typed
  contents examined. At most 64 matched field pairs across both
  records. Compare each at most once, counting each label even
  when several share a value. Keep the existing numeric limits.
  Count designation inputs, exposed fields and field pairs
  separately from execution. Show typed work on a ValueWork,
  including type checks, components, octets and width products.
  State what storage and work remain outside the counters.
  Inspection, projection and comparison must call no host route,
  consult no store and perform no execution.

## Evidence for merge

Derive expectations before invoking the witness. Use signed
fixtures where a store is involved. Check successes, exact
refusals and no later callbacks.

1. Run [§8](../../vectors/alg2/observations.md#8-same-answer-and-count-different-tool-records)
   including both controls, both tool orders and both missing
   responses. Rebuild Loose and the typed values independently.
   Compare at each level, before and after projection. Match
   the full ordered request and use lists against a hand model.
   With the same answer selection compare the old run, no
   designation and a valid designation at both levels. Keep
   40 executed instructions with answer, 38 with contributors
   alone. With every route and decision armed after success,
   follow both producers of ship at 05 in both directions to
   e and the separate mappings m and p, including the proof
   match, receipt and observation. Use actual row links even
   where positions coincide. Show where b enters Loose.
   The candidate rows identify the differing sources. Only
   the local trace here explains the mismatch of roles.
2. Run [One and Two](../../vectors/alg2/program-bytes.md#13-which-withdrawal-changed-the-alert)
   with verdicts selected and support designated at all three
   snapshots. One from Start to Withdraw agrees at Answer and
   differs at Candidates. Two changes at both. Start and Restore
   agree at both for each root. With Trace select survivors
   and designate signed, causes and decisions. Show the two
   decisions at Restore. Select signed alone and try to designate
   decisions. Refuse at the root. Withhold A's observation for
   17 at Withdraw. Compare the refusals at 24, the refusal at
   18 without 8 and a denial at 24. Include a nested site with
   an equal last ordinal but different call prefix.
3. Enumerate [Twin](../../vectors/alg2/observations.md#9-which-equal-rows-can-be-named)
   independently at both levels, with shared and empty inputs.
   Check all labels, declaration order, valid operand links,
   marks and the refusal counts. Include the seventh label.
   Run §7's Inspect and every [§10 call case](../../vectors/alg2/observations.md#10-which-results-of-a-call-can-be-named).
   Trace the additional selected port, the unused argument's
   producer and the undemanded call of the same pin. Test
   skipped denials and a missing import.
4. Compare the first two levels of observation §1 and the
   [filter cases](../../vectors/alg2/result-bytes.md#1-same-result-from-different-programs).
   Permute declarations and supplied names independently.
   Change only a label, only an empty schema, only a value,
   or which record holds a field. Compare absent observations,
   the empty candidate record, a designated empty relation and
   a success with zero answer rows. Include nested values and
   equal Numbers with different supplied representations.
5. Check the exact execution decision, denial and root fault
   order with conflicting faults. Exercise holes, getters,
   changed inputs during decisions, malformed replies, host
   exceptions, forged and proxied handles, bad positions and
   inspection copies. Reuse a meter across successive and nested
   calls. Test 128 and 129 designations, and 64 fields sharing
   one value across both records. Show no additional key work
   or result materialization at tight execution limits.
6. For each fault run a named test alone green, then red on a
   disposable mutant. Restore from a saved copy and compare bytes.
   Include each of these faults.
   - Demand a candidate. Accept an equal undemanded result.
     Miss a direct parameter, an unused argument producer,
     a selected call port or a sibling correction result.
   - Skip validation at Answer. Check after a parameter fault.
     Omit candidates or level from the decision. Skip a denial
     in an idle child. Return candidates as selected answers.
   - Expose a designated field at Answer. Leak a field after
     projection. Treat unavailable as empty. Report different
     for a refusal against a success below the requested level.
     Ignore a candidate, a label, a schema or the answer inside
     Candidates. Compare by position or pin. Compare refusals
     by reason alone or only by the last site.
   - Recompute a result to inspect it. Charge the root walk
     twice. Count one comparison for two labels sharing a value.

Change only `typescript/src` and `typescript/test`. No wire
codec, publication resolution, invocation identity, Basis,
Replay, support deltas, new operators or dependencies here.
Keep the provisional witness and shared cases intact. Require
typecheck, the full private suite and the unchanged 101 claims
on Node 24.0.0 and 24.14.0, identical claim output, fresh
independent review and green CI on the proposed head.
Report any surviving mutant, uncertainty or test repair. Stop
and report a contract contradiction.
