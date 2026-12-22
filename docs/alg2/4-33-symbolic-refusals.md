# 4.33 · Which failure was reached?

**Landed in [PR #391](https://github.com/bombadil-labs/rhizomatic/pull/391) · historical brief** for [Unit 4](../../ALG2.md#unit-4). One private
TypeScript PR by Opus 5.6. Only typescript/test may change.

A colleague reports a cycle in the withdrawal example.
Did the correction ever get far enough to check standing?
If two readers report the same failure at the same instruction,
did they miss the same evidence? What could either reader
show someone who has the signed handoff file?

Use [Result bytes §17](../../vectors/alg2/result-bytes.md#17-which-failure-was-reached)
and the cases it cites. Read chapters [01 §4](../../spec/alg2/01-values.md),
[04 §4](../../spec/alg2/04-coverage.md),
[08 §§3–7](../../spec/alg2/08-discovery.md),
[09 §§4–6](../../spec/alg2/09-programs.md),
[10 §1](../../spec/alg2/10-observations.md),
[12 §§1–2 and 4](../../spec/alg2/12-result-bytes.md),
[13 §§1 and 3–4](../../spec/alg2/13-invocations.md),
[14 §§1–3](../../spec/alg2/14-basis.md) and
[15 §§1–3](../../spec/alg2/15-replay.md).
Keep the local order of [3.46](3-46-handoff.md) and
the disclosure rules of [4.8](4-8-calls.md),
[4.10](4-10-produce-basis.md) and [4.17](4-17-retain-replay.md).

## Two controlled inputs

Exercise the real refusal paths. Keep both substitutions
inside a fresh test process. For example, install synchronous
Node module hooks before importing the witness, redirect
only the two imports below to forwarding modules in the
tests and remove the hooks after loading. Bound the child,
check its exit and case totals and let it exit with the
modified imports. No source rewriting, general patch loader,
test option on a witness entry or change to host built-ins.

- At the import of Encounters by internal/decisions.ts,
  give the real continuing comparison the label in §17.
  Log the actual Refs that reach it. Preserve the ordinary
  response checker and every use of real addresses elsewhere.
- At the import of standing by correct.ts, pass the original
  candidates and meter. Wrap only the group lookup. Check
  each original group before supplying the specified extra
  dispute. Use the real standing algorithm. Observe its
  outcome before the correction consumes it.

Check that both boundaries are used. The comparison must
actually encounter both unequal bodies in a conflict. The
cycle must come from judging the graph. Never inject an
outcome, alter a proof or hash, or attempt to construct
a signed example of either symbolic case. Never export a
run, observation or claim from the experiment. Use only
the existing offline test data. No new trust choices.

The test substitutes inputs below the public entry points.
The runner therefore takes its ordinary path and can seal
internal positions. In the child require every changed
comparison or added edge to end in refusal. Fail immediately
on an unexpected success. Only the unchanged control can
succeed. Keep the usual symbolic runner's no-handle rule
intact.

## Evidence for merge

1. Derive §17 before consulting witness output. Record
   how you derived the order, graph, first failure,
   sizes and bytes in test comments for the Rust export.
   Check the five result pins and the column by hand.
   Run every case fresh at
   each level, using runCalls at Answer and Candidates,
   runBasis at Basis and runReplay at Replay. Check the
   actual execution decision, including level, outputs
   and designations. Keep the label and extra pair local
   to one run. The 128 runs include four successes. Match
   those at their respective levels to Handoff §3,
   the Withdraw Basis and Replay §19. Repeat the original
   control after the changes to detect leaked state.
2. For each refusal check the actual outcome, reason and
   full site. Compare the sealed observation and its
   projection. Encode it through encodeObservation.
   Check exact bytes, digest, size, decoding against
   the expected digest, projection and absence of fields.
   Derive the column independently from the actual items
   at each level. No program run or partial outputs. With
   runCalls the authorized diagnostic still records the
   policy call at [1]. Keep it separate. With runBasis
   and runReplay require null Basis and links, and with
   runReplay a null record. Compare refusals locally at
   Answer and Candidates. Missing 16 and missing 17 give
   equal observations. Change only the reason at 24 or
   only the site for identity-conflict and they differ.
3. Check the TypeScript plan for regressions. Its callback
   counts and order, early stops on a known conflict and
   standing lookup order are local choices under 09 §6.
   Check every new question and callback in order against
   Program bytes §13 and Coverage §6. Include the last
   batch and exclude later work. Each fresh question
   has one pins, one answer and two evidence lookups.
   Withhold only the delivery. At 13 both link questions
   finish. At 24 a conflict on n still permits the callback
   for 16 but no endpoint batch. With ordinary addresses
   and 16 missing, count one judgment and three visits.
   The repeated header request for b adds no callback.
   With either 16 or 17 missing, standing never runs.
   With complete data and distinct addresses, check b, a
   and n in that order. Check that n suppresses b and
   that the other two original groups are empty.
   Only the last lookup can introduce the return edge.
   No callback during result inspection or encoding.
4. Keep the independent [standing cases](../../typescript/test/standing.test.ts),
   the [nested symbolic run](../../typescript/test/handoff-calls.test.ts)
   and [Basis §22](../../vectors/alg2/basis.md#22-which-cycles-are-reached)
   green. Explain what each establishes. The conditional
   calculation declines 183 of 512 claims. It supplies
   no semantic outcome to encode. The original signed
   file still verifies. These tests make no new claim
   about the file's contents.
5. Probe single faults on disposable copies. Pass the named
   test alone first. Require each fault to fail for the
   intended reason. Restore the saved bytes and compare
   after each. Report approximations, early stops and
   survivors. Keep the test substitutions active and
   verify the fault reached the intended code.
   - Forget earlier addresses at the correction. Use n with
     a and complete data. Check the failure on the outcome
     itself before checking callback counts. Compare only
     within each response in a separate probe. Prefer
     missing 16 over the conflict in another.
   - Probe regressions in the TypeScript plan separately.
     Stop at missing 16 with ordinary addresses. Continue
     to the endpoint batch after the conflict. Reissue
     the header of b.
   - Disregard dispute edges in cycle detection. Convert
     the cycle to incomplete or drop the conflict on
     return. Drop a call prefix. Report 23 for 24.
   - Discard the diagnostic on refusal. Lose the requested
     level. Misreport a refusal in the Basis or Replay
     entry alone. Omit the reason or the site in local
     equality. Encode a different reason on the wire.

Run typecheck, the full suite with the spec reporter and
the 101 unchanged claims on Node 24.0.0 and 24.14.0.
Compare claim stdout byte for byte against the agreed pin
on each. Follow the branch install and machine rules with
a private temporary directory, bounded probes, timeouts,
at most four workers and one heavy job at a time. Stop
and report any shared contract conflict. Keep the Unit 4
exit review separate.
