# 4.27 · Which question does the new rule add?

**Proposed** for [Unit 4](../../ALG2.md#unit-4).
One private TypeScript PR by Opus 5.6. Only typescript/test
may change.

Connect's file contains b, its pointers and the exact bytes
of the empty rows Loose will need. Why can't the reader
decide yet? Whose answer is missing after Engineering replies?
With both answers, which pointer now supplies ship?

Use [files §8](../../vectors/alg2/files.md#8-which-two-empty-answers-does-a-change-of-rule-need)
and the §6 walk, [two tools §§1–3](../../vectors/alg2/two-tools.md),
[observations §8](../../vectors/alg2/observations.md#8-same-answer-and-count-different-tool-records),
[result bytes §6](../../vectors/alg2/result-bytes.md#6-which-contributors-travel),
[invocations §7](../../vectors/alg2/invocations.md#7-same-count-different-questions)
and [Basis §12](../../vectors/alg2/basis.md#12-which-two-empty-answers-did-loose-need).
Read [04 §§2–5](../../spec/alg2/04-coverage.md),
[06](../../spec/alg2/06-receipts.md),
[08 §§3–6](../../spec/alg2/08-discovery.md),
[09 §§4–5](../../spec/alg2/09-programs.md),
[10 §§1–3](../../spec/alg2/10-observations.md),
[12 §1](../../spec/alg2/12-result-bytes.md),
[13](../../spec/alg2/13-invocations.md),
[14 §§1–3](../../spec/alg2/14-basis.md),
[15 §§1–4](../../spec/alg2/15-replay.md) and
[16 §§1–2 and 4–5](../../spec/alg2/16-files.md).

## One offline fork

1. Generate Connect at 01 through runReplay. Close the
   routes, grant disclosure and exportReplay. Independently
   build the two small files of §8 from the stipulated tool
   holdings and test proofs. Use the existing hand fixtures
   where applicable. Compare each file with its committed
   bytes outside the path under test, Loose only after step 5.
2. The recipient gets copies of the generated deliveries,
   the separately supplied Loose program and their own
   choices. Establish both pins, inputs, bindings, permissions
   and expected observation Refs independently of the files.
   Verify Connect against its expected Replay with verifyReplay.
   Require this before reusing its evidence in this trial.
   Calculate separately from the received Basis to inspect
   links. No access to the sender's stores, retained records,
   test keys for signing, expected results or Loose's export.
3. Start a fresh runReplay for Loose on a separate explicit
   grant. For the 21 reused answers match the component,
   binding, full q, authority and observation. Restore strict
   response bytes from Connect's Basis. Resolve their row
   bodies and coverage using the received file, including
   the evaluation's embedded proofs. No table positions from
   Loose may be used to find Connect's entries.
4. Each extra delivery is a separate source. Require its
   own permission for that component and q. Match its supplied
   request to the actual q. For that request take the response,
   bodies and detached proofs only from that permitted source.
   Match by role and identity after inspection. Use the
   recipient's pins even when nothing arrived. A missing,
   mismatched or denied supplement supplies neither coverage
   nor rows. A permitted but partial delivery supplies just
   what remains. Let the ordinary coverage and strict checks
   decide. Keep a log of which delivery and member supplied
   each input, including failures. A response digest cannot
   reconstruct that log.
5. On success close these routes too. Obtain new disclosure
   decisions, export Loose and verify it offline with independent
   choices from that file alone. Inspect the calculation from
   the new Basis. Recheck the original Connect claim unchanged.

Use the public operations unchanged and reuse applicable
handoff and [4.25](4-25-reuse-evidence.md) helpers. The 4.25
limit of 32,768 octets cannot admit these exports. Leave that
trial intact. Keep this case private and specific. No new
API, format, trust source, file merger, command, network,
live account or authorization scheme.

## Bounds and work

For one attempt admit at most three files, each at most
65,536 octets. Include repeated deliveries in the limit.
Check before copying or inspection. Lower each bound in
tests. Use fixed views of the inputs measured. Test a
changing getter and a false length with tiny inputs.
Keep the existing domain limits and Work meters.

Build each member index once per delivery. Keep sources
separate. Index verified requests once by component and
exact q. Count files, bytes, builds, visits, matches,
permissions, missing inputs and deliveries. Bound work by
the inputs, sorting and visited candidates. No per-question
scan of files or tables. Probe unrelated accesses independently
of work counters, including traversal of keys without touching
values. State which paths the guard cannot see. Account for
copies and any work outside the meters. Keep any change to
built-ins synchronous and restore in a finally block.

## Evidence for merge

Derive expected bytes, positions, work and refusal order first.
Keep the derivations for the isolated Rust export.

1. Reproduce all of §8. Check each selected member and its
   reason against the actual walk, including repeats. The
   71 and 75 selections give 38,182 and 40,793 member octets
   counting copies. Check framing, both position streams,
   intersections and one disclosure decision per distinct
   member. Deny b on the new export by its digest. Stop at
   position 51, after 52 decisions, without an output file.
   Then grant again. Check both complete exports and the
   six members of each new delivery. Check the author's
   signature on each coverage body through the actual run.
2. Run with neither, either and both supplements. Log
   every pin, answer and lookup in order. At 37 ask E then
   S at b, then at e, then at s. Keep the first missing
   delivery visible. Finish the correction's exploration
   even after a miss. Without both complete answers require
   the exact 66-octet refusal and no retained success.
   Connect remains verifiable.
   - With the two independent observation pins supplied,
     expect 23 pin and 23 answer callbacks. Each ordinary
     complete observation needs two lookups. An absent
     supplement gives one failed observation lookup and
     no receipt lookup. The four totals are 90, 91, 91
     and 92 callbacks. Compare the exact questions, including
     the six earlier answers with identical response bytes.
   - Reverse arrival order with grants unchanged. Repeat E
     in place of S. Separately swap the files assigned to
     the two grants, keeping the expected requests fixed.
     With both present deny each extra grant alone.
     Distinguish no source, wrong q and denied permission in
     the log. Deny the entire new run before access separately.
   - Reframe after removing each of members 0–4 from E,
     then from S, one at a time with the other tool intact.
     Retain the independent pin and permission. Show what
     was actually delivered before each refusal. In particular
     a missing response still leaves the two signed bodies.
     No substitution from another source is granted.
3. On success compare all 21 reused entries byte for byte.
   Check the two added entries, localized to 10 and 17,
   both empty Sets and the actual proof inputs in §8.
   Check the 24 response rows and all file links on each
   side. Follow block and each ship from the answer through
   the contributors, correction and join on execution and
   after transport. At 33 the rows b, e, s meet m, n.
   Connect has pairs (1,0), (2,1). Loose adds (0,0).
   Identify b's authored positions 0 and 1, the verdict role,
   m's status requirement and the signed coverage. Check
   m's own proof through C. The tools need no source author
   proof merely to contribute. Do not infer one from K's
   receipt. Use Connect at 05 as the equal Answer control
   of observations §8, separate from the fixed-01 fork.
4. Remove b from the received Connect file and reframe.
   The recipient still has the embedded pointers and the
   reported answer. Verification fails and the trial never
   starts Loose. Separately supply a wrong expected Replay
   digest. Neither successful intake nor successful prior
   verification gives the new permission.
5. Run single faults in disposable copies. Pass a named
   test alone first, then require failure for the intended
   reason. Restore saved bytes and compare each time. Change
   actual choices while keeping expectations fixed. Report
   earlier stops, equivalents, approximations and survivors.
   - Reuse without verification. Ignore the fork grant.
     Trust the received pin. Supply from a live fixture.
     Read bytes again after checking the bound.
   - Match only the key. Treat two E copies as E and S.
     Ignore a supplement grant. Substitute a previous empty
     response. Use the other file's proof. Accept a commitment
     without rows. Stop exploration after the first miss.
   - Use Loose's table ordinal in Connect. Skip the second
     ship. Identify both producers by value. Confuse b with
     e. Reuse a position after file reordering. Omit b on
     export. Traverse the whole request index per question.

Follow branch machine and install rules. Run typecheck,
the full private suite with the spec reporter and at most
four workers, and the unchanged 101 claims on Node 24.0.0
and 24.14.0. Compare claim stdout byte for byte against
the agreed pin on each. Stop and report a shared contract
conflict or a missing public capability.
