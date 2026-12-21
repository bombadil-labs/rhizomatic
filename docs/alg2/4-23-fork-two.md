# 4.23 · Can I change the rule with the same evidence?

**Landed in [PR #373](https://github.com/bombadil-labs/rhizomatic/pull/373) · historical brief** for [Unit 4](../../ALG2.md#unit-4).
One private TypeScript PR by Opus 5.5.

Keep the alert in view. Did the measurement change? Did the
surviving mapping disappear? Which program did J publish,
and who chose to run the new rule? Can a reader also
see an earlier loss of support that left the alert unchanged?

Read [handoff §§1–7](../../vectors/alg2/handoff.md), including
the five comparisons in §7. Use [10 §4](../../spec/alg2/10-observations.md#4-comparing-declared-support),
[12 §§1–4](../../spec/alg2/12-result-bytes.md),
[13 §§1–4](../../spec/alg2/13-invocations.md),
[14 §§1–3](../../spec/alg2/14-basis.md),
[15 §§1–4](../../spec/alg2/15-replay.md),
[16 §2](../../spec/alg2/16-files.md#2-members) and
[21 §§1–3](../../spec/alg2/21-lab-authority.md).
Keep [4.22](4-22-check-one.md) and follow the linked cases,
especially [program bytes §13](../../vectors/alg2/program-bytes.md#13-which-withdrawal-changed-the-alert),
[invocations §§6 and 11](../../vectors/alg2/invocations.md),
[Basis §11](../../vectors/alg2/basis.md#11-what-returned-with-the-second-mapping)
and [Replay §§11 and 16](../../vectors/alg2/replay.md).

## What a reader can try

Keep the four One commands. In the same guide add a short second
exercise. From the repository root run each separately.

    node typescript/trials/handoff/fork.ts --run-two
    node typescript/trials/handoff/fork.ts --run-two --with-start
    node typescript/trials/handoff/fork.ts --run-two --without-archive-observation

1. Check One. Run Two with a new grant. Explain the difference at
   Withdraw. Show the two pins, One's publication choice, Two's
   direct choice, which evidence was reused and both Replay digests.
   Show the elapsed time and budget, the surviving mapping and the
   count against each threshold. Name the first changed instruction
   result. Give the directed change, its unit and comparison digest.
   Explain why no verdict from Two leaves the budget test unchanged.
2. Add the independent Start Candidates and compare each rule from
   Start to Withdraw. Name the lost witness b and the continuing
   verdict for One. Explain why the change for Two names no lost
   witness. Label Start as a supplied result with a stipulated
   origin. Do not claim to have reproduced Start or Restore.
3. Prepare the reduced file once for **both** readers. Check One.
   Run Two under its own grant. Keep the unverified report separate
   from the fresh refusal. Print the actual site, reason and complete
   refusal digest. Give no change, verdict, inferred absence or
   account of standing. No successful One side is available here.

Give deterministic stdout. Show each check and execution separately.
Print a comparison only when One is verified and Two has an outcome.
The gap command, an admission failure and a rejected premise print
no comparison. Check the report against expectations fixed
independently of it, even when the reader made the report locally.

Status 0 requires a verified One, a successful Two, a checked
comparison and any requested Start comparisons checked. Status 1
means at least one could not be established, including the gap
command. Status 2 covers usage, missing fixture files and local stops.
A local stop yields no semantic conclusion. Reject unknown or
repeated flags, missing `--run-two` and the combination of
`--with-start` and `--without-archive-observation` as usage errors
before any input read. Accept either flag order. No implicit
execution, retry or additional run of One.

Use the [first reader's findings](status.md#first-reading-of-the-rehearsal).
Call One and Two rules, O1 the measurement report. Distinguish
the sender's file from the reader's choices and independently
obtained bytes. State whose evidence and authority go with each
result and account for each added input, size, origin and how
the recipient gets it. The reader adopts T's choices only for this
synthetic exercise. Trying a supplied fork leaves authoring untested.
Mention that with a populated npm cache the reader can add
`--offline --no-audit --no-fund` to the setup command.

## What travels and what changes

Only the five 4.22 fixtures, plus [two.cbor](../../vectors/alg2/handoff/two.cbor)
and, only by request, [start.cbor](../../vectors/alg2/handoff/start.cbor).
The latter two are standalone inputs outside the file. Bound each
read by its pinned size. Check exact size and SHA-256 before use.
No loose policy, publisher body, mapping, result for Withdraw,
expected change report or store lookup.
Keep reduced-file preparation outside the consumer. No access there
to the original, omission flag or alternate copies.

- Separate intake, authority and conclusions. Index the file once.
  Share fixed evidence and lookup mechanisms. T chooses each program
  pin, decisions, disclosure and grant explicitly. One keeps its
  original verification and context. A grant for One gives no grant
  for Two. Execute Two through the public `runReplay` with its own
  selection, binding and decision walk. No authority comes from a
  prior success or failure.
- Two needs its own program bytes, the imported policy from the file,
  the 21 independent pins, verified roster and new terms of
  [Replay §11](../../vectors/alg2/replay.md#what-can-two-reuse).
  Both programs require J as mapper. Check that choice independently
  of publisher, observer and roster issuer before each path. No
  publication selection, publisher permission or publication proof
  is required or carried by Two. One's verification still requires
  all three. Neither program can use a failed roster premise.
- For Two use the received request table and authenticating proofs
  as offered evidence. Rebuild each q from the reader's binding
  and the recorded index and key. Look up strict answers and pins
  by component name **and** entire q. Supply all candidates by Ref,
  preserving exact proof identities. Use fresh checks of the actual
  demands. No use of One's recorded outputs, steering by the
  reported verdict or shortcut through its verified decision.
- Calculate the new Basis. Follow the logical links through standing,
  count, threshold, support and verdict. Compare the two rules'
  results in root instruction order. Use the actual result relations
  including empty ones. Compare both the rule bytes and observations.
  The single changed byte and what instruction 28 means follow from
  the pinned programs in handoff §2. Do not patch a program or
  infer cause from a set difference alone.
- Use public `compareSupport` and `verifySupport` with separate side
  expectations and actual result bytes, as in [4.4](4-4-verify-support.md).
  Get actual pins from the respective roots. Start's two attributions
  are separate stipulations. Preserve side order, success level,
  unit and digest. Never learn expectations from the report.
  Explain a change only after checking it.

Keep the file and context limits, one intake Work, metering and
interruption semantics of 4.22. Keep the additional fixed inputs
outside the file allowance. Count the checks, fresh execution
and comparisons apart. Indexing a component's answers costs a
pass over the entries. Every subsequent lookup touches only its
key and candidates. No scan per question, search through outcomes
or product of the two support sets. State retained storage and
work outside the meters. Existing witness limits apply unchanged.

## Evidence for merge

1. Run all seven commands from a clean export with only runtime
   dependencies, public source tree, guide and fixtures. Check text
   and status on both Node versions. Remove Start and show the two fork
   commands that do not ask for it still work. Check invalid flags,
   a missing fixture and an interrupted intake. Compare reported
   identities, actors, positions and quantities to their sources.
2. Match Two's 425-octet invocation, 311-octet call, 7,196-octet
   Basis, 892-octet embedded context, 11,634-octet evaluation,
   98-octet Replay and both result projections against the shared
   cases. Verify Two's Replay from the encoded bytes of its four new
   items, together with the original file's members. Claim no new
   file or file digest. Use T's independent choices. Reject it
   under One's choices and vice versa.
   Changing back to the four-field context defeats verification.
   Verify the single byte change by comparing the whole programs.
   Confirm both children have the same arguments and program and
   different parent commitments.
3. Check the 22 uses in order, all 21 entries and eight empty
   answers. Table position 7 is run entry 6 and serves uses 6 and
   16, counting from zero. Compare the exact questions, responses,
   coverage, authorities and proof bytes. Recover the Replay §11
   columns and §16 positions. On both paths follow a and b through
   instruction 24. Compare all common root instruction results
   through 27 and check 28–31 on each side. Two retains a before
   the threshold but has both output labels present and empty.
   Show why the result differs from a false verdict and a refusal.
4. Rebuild every comparison of handoff §7. Row 5 tests the comparison
   layer. Take One's side from a check of the full file and Two's
   refusal from a separate Two run on the reduced evidence. Count
   the two intakes separately. Check the false report,
   reverse, Answer projections, absent actual pin and a conflicting
   unit. Reproduce the §3 loss and stop files from the separately
   supplied Start item and actual new sides. Check the committed
   reports with and without Start. Missing success bytes give
   `unverified`. Substitution of the wrong side gives `failed`.
   Check all six relations where applicable. Show the lookup and
   comparison work, including zero row comparisons for status.
5. Inject independent choices and evidence directly. Deny each
   execution separately. With no Two grant never enter its run.
   Deny repetition of One alone and still exercise Two. Reject
   a different mapper even with repetition denied or evidence
   missing. Require status 1 for each failure below.
   - Change only the publisher. One's premise fails and Two still
     succeeds. Change only the observer, or only the roster issuer.
     Neither can reach success. Each change is a separate test.
     Reject a changed roster proof at the consumer premise check
     before execution, with no site.
   - Check the two root publication faults of invocations §11.
     Withhold One's publication body while leaving Two's inputs
     intact. One cannot verify and Two still succeeds. Omit the
     imported policy instead. One is unverified and Two's run
     refuses `invalid-program` at `imports[0]` under 09 §4 phase 2.
   - Keep the consumer's Two grant. In Two's `decide` callback
     authorize only One's execution decision, with One's pin and
     its publication at `[]`. Two refuses `invalid-binding` at
     `[]` under 09 §4 phase 3. Print the root with no site label.
   - Change just the archive pin at entry 4 to M's at 12. Under
     06 §4 step 3 Two refuses `incomplete` at `instructions[24]`,
     the same 66 octets at `2f651451…` as the gap. Keep the gap
     distinct from a completed empty response. Check the missing
     lookup at the actual run, never a predicted site.
   - As a successful control, reverse just the rows of T's pin
     table. Two must reproduce the same Replay.
6. Compare work with 4.22. The complete fresh routes answer 21 pin
   and 21 response questions, look up 42 coverage bodies and 15
   distinct (entry, row Ref) pairs. Count program lookups separately.
   On the gap all 42 question lookups occur. Of the 41 coverage
   lookups the last observation is missing and its receipt is never
   requested. Instrument actual reads as well as counts. Test the
   fresh answer table directly with the same q at two column names
   and distinct rows. Test a second q for one name. Adding an
   unrelated file changes only intake and index work.
7. In disposable copies run single faults. Establish each named
   test alone green, then red for the intended reason. Restore
   saved bytes, compare and rerun green. Report survivors,
   approximations and earlier stops.
   - Inherit One's publication or its terms. Authorize Two from
     One's grant. Require One's verification for Two. Skip the
     roster check on the fork. Ignore mapper rejection on the gap.
     Require the publisher's key for Two's mapper. Print a dangling
     site label on a denied execution decision at the root.
   - Look up a fresh answer by q alone, by name alone or by
     ordinal. Reuse M's observation for A. Scan the answer table
     on each lookup. Fetch the withheld observation from the original.
   - Report the old verdict. Use emitted witnesses as the standing
     set. Forget b's withdrawal. Compare only the final outputs
     to locate the first difference. Treat an empty success as
     a refusal. Print the support loss when the verdict disappears.
   - Reverse the sides. Infer the actual pin from the expected pin.
     Skip the check of a false delta. Accept the loss report
     without Start. Print a site on failed verification.

Keep all code in `typescript/trials/handoff` and `typescript/test`.
No new dependencies, witness changes, signing, private keys,
internal imports, test helpers in the consumer, direct CBOR work
in the consumer, hard-coded file offsets, general exporter, AT or
live service. Document independent derivations for the Rust export.
Stop and report a missing public operation or contract conflict.
Run typecheck and the full private suite on Node 24.0.0 and 24.14.0,
then compare all 101 claims with the base byte for byte on both.
Follow the branch's machine and install limits. Use NODE_OPTIONS
for worker heap limits, four workers maximum, one heavy job at a time.
