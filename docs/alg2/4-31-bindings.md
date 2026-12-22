# 4.31 · Who authorized the unused call?

**Landed in [PR #389](https://github.com/bombadil-labs/rhizomatic/pull/389) · historical brief** for [Unit 4](../../ALG2.md#unit-4). One private
TypeScript PR by Opus 5.6. Only typescript/test may change.

If the result needs no store, can a recipient ignore the
choice of publication, the scope a child would have used
or the premises of the run? If two stores supplied identical
rows, can the reader still tell which one answered the last
read? Follow the [open binding questions](4-coverage.md)
through each of the four levels.

Use [Replay §§59–60](../../vectors/alg2/replay.md#59-who-authorized-the-unused-call)
and the earlier cases they cite. Read chapters
[09 §§3–5](../../spec/alg2/09-programs.md),
[10 §§1–3](../../spec/alg2/10-observations.md),
[11 §§3 and 5](../../spec/alg2/11-program-bytes.md),
[12 §1](../../spec/alg2/12-result-bytes.md),
[13](../../spec/alg2/13-invocations.md),
[14](../../spec/alg2/14-basis.md) and
[15](../../spec/alg2/15-replay.md).
Keep the local check order of [4.18](4-18-replay-question.md)
and [4.20](4-20-verify-replay.md). Use the existing public test
data and test signers only. No changes to limits, claims,
interfaces or disclosure. No live sources.

## Evidence for merge

1. Build the 192 Relay rows by hand before using any witness
   output. Check the earlier root, Basis and Replay examples
   and the six new columns. Derive lengths, order and distinct
   counts. Keep the reasoning by the tests for the later Rust
   export. Compare actual results to the hand bytes. Use the
   real entry for each requested level, including direct Answer
   and Candidates. At Basis and Replay check the actual Basis.
   At Replay compare all retained items. Independently bind
   each question. Check the root decision including the level,
   selection, publication path and Ref or its absence. Read the
   actual parent and C's inherited revision. Give the recipient
   the full independently built claim at every level. Require
   successful offline verification with three final comparisons
   and no source, roster, resolver or delivery calls. Relay
   has no requests. The [listed check](4-19-replay-coverage.md)
   has no position to ask a roster for or observation to
   resolve. Keep Answer free of the candidate record. Do
   not ask weaker entry points to export a stronger record.

2. On each Relay row change one recipient choice at a time.
   For each of the six axes take the next choice cyclically.
   Only C's inherited revision follows the changed bindings.
   Require 1,152 failed verifications, all before listing.
   Check where each stops.

   - Context fails before binding. Test the changed declaration
     against the original with the Boolean held fixed.
   - Selection, level, publication or parent fails at the
     root comparison after binding, before revision comparison.
     At 1200 with K's publication and Replay, the parent
     difference costs 175 octets through the first mismatch.
   - A changed revision at B fails after the root matches.
     Check five revision comparisons through B versus seven
     on success (count, then name and revision per component).
     Separately change only C in the received evaluation at
     1200, A 11, B 12, parent A, K's publication, empty
     context. Give C 12 and recompute Replay. Use each level.
     Require a stop at comparison seven. Separately recheck
     the unedited claim with an unbound D after A,B,C and
     then with D,C,B,A. In the reversed table bind s to
     (3,(2,3)) and narrow parent position 0 to column 1.
     The matched revision columns are 3,2,1. D stays unbound.
   - Deny just the idle argument flow with that unedited
     1200 claim through A. Check all four new refusals by
     full bytes and site with no partial success. Deny it
     separately on verification and check no listing.
     On both paths require [4.7](4-7-root.md)'s execution
     decision, root slot 0, then the denied argument at
     root instruction 1. No child slot decision follows.

3. On execution and after transport trace 2121's early and
   late through the same call output to the true row of r.
   Check the two parent positions even at equal revisions.
   At 1200 show no entered child. The restriction stays
   in the invocation and is absent from the Basis.
   On both selections distinguish publication path [0] from
   instruction path [1]. Check the substituted Bases of §59
   at each level. Follow the changed parent or publication
   in the calculation. Verification passes the question,
   listing, repetition and Evaluation comparison and fails
   at comparison two. Give each edit its own expected digest.
   Check the successful unedited control beside it.

4. Run all 16 Window cases. Derive the expected items from
   [Program bytes §11](../../vectors/alg2/program-bytes.md#11-which-keys-may-reach-a-narrower-store),
   [Invocations §8](../../vectors/alg2/invocations.md#8-whose-parent-authorized-d)
   and [Basis §§9 and 14](../../vectors/alg2/basis.md#9-which-arguments-belong-to-the-explanation)
   with the stated edits. Check §60's individual pins and
   all six columns against hand encodings before any run.
   Change only level Text and dependent digests when
   changing level. Compared with Replay the invocation
   gains four octets at Candidates, loses one at Basis
   and keeps its length at Answer. Compare direct results,
   bindings and retained items as in item 1. Independently
   verify all claims offline. Check the revision list, actual
   roster questions and exact strict deliveries by table
   position in first-use order. Only D's two answers drop
   out with original alone. Require the other restriction
   choice to fail at the root before any evidence lookup.
   Also check both Basis substitutions under both outputs
   at every level as in item 3.

   On execution and calculation start at limited's n. Follow
   Window to Parent to the second Compare, the last read and
   the supporting row. Check all use positions in §60 and
   their inverse, including empty answers. Trace both ways
   D derives from catalog and the alternative through M.
   Use the actual immediate parent positions. Compare the
   rows at each hop. Separate first-use order from Basis
   order. Entry numbers in program-bytes §11 are first-use
   numbers. Compare with original alone, where no child runs.

   Withhold just D's empty delivery as in §60. Check the
   first request for that delivery during verification and
   the refusal site on a fresh run. For the bad parent position
   show that binding reaches the bad slot without any source
   callback, even with original alone. For both failures
   run each level, compare full refusal bytes and require
   no successful item. Keep the successful controls.

5. Try single faults on disposable copies. For each, run
   the named test alone green, then red for the intended
   reason. Restore from saved bytes and compare each time.
   Report approximations, earlier stops and survivors.

   - Drop an idle import publication. Use the call path as
     the publication path. Forget the idle restriction in the
     invocation or keep it in the Basis. Forget it when Filter
     runs without making requests. Always use parent 0. Skip
     the decision for an idle argument flow.
   - Skip the last revision, use A's revision for C through
     B, keep the unbound column, use host order, ignore the
     reviewed declaration, bind before comparing context or
     accept the claim's level as permission.
   - On verification compare only the outputs at Answer,
     skip the Basis comparison, or skip repetition on an
     empty request list. Leave out the last D use, take the
     equal M row for D, use the root position as the immediate
     parent, forget the miss, or fetch a repeated entry twice.

Follow the branch install and machine rules, with timeouts,
bounded probes, one heavy job at a time and at most four
workers. Run typecheck, the full suite with the spec reporter
and the 101 unchanged claims on Node 24.0.0 and 24.14.0.
Compare claim stdout byte for byte with the agreed pin on
each. Stop and report any shared contract conflict or missing
public capability. Keep the remaining refusal inventory and
the Unit 4 exit decision separate.
