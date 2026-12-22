# Unit 4 · What can a reader check?

**Private TypeScript exit at [#391](https://github.com/bombadil-labs/rhizomatic/pull/391).**
The private TypeScript witness exercises all 15 instruction
tags. The table now accounts for all seven refusal reasons.
Two require controlled inputs to reach the execution paths.

## Reading the table

Use [10 §1](../../spec/alg2/10-observations.md#1-four-questions-about-one-run)
and [Replay §19](../../vectors/alg2/replay.md#19-what-survives-a-change-in-disclosure).
Keep the chosen outputs and candidate designations fixed.
Change the requested level in the invocation. A separate
permission allows the holder to retain the evidence even at
Answer. Verification repeats the program under the recipient's
choices and compares the reconstructed items, including the
Basis with its designated candidates. This does **not** grant
an Answer recipient permission to inspect a candidate.

Each program row below names a case with offline verification
at Answer, Candidates, Basis and Replay. These are four distinct
bound questions. Projecting one Replay to Answer alone would
establish only one of the four. Separate tests of the public
entry points cover [weaker observations](../../typescript/test/observed.test.ts),
[producing a Basis](../../typescript/test/produce.test.ts) and
[retaining Replay](../../typescript/test/retain.test.ts).
The table does not claim each case separately calls every
entry point. For example [Prefer](../../typescript/test/prefer.test.ts)
also executes Answer and Candidates directly.
[Ready](../../typescript/test/ready.test.ts) checks the four
questions by verification.

Astra ran 827 then 526 tests in 60 and 24 distinct test files
from a disposable export of `8a49b252` on Node 24.14.0.
Both passes were green. Temporary counters recorded executed
instructions, reducer declarations on those instructions,
visited rule sites and reached expression operators. Count
a verification only after all three item comparisons pass.
Use this to locate tests, never to generate expected results.
The search was selective. The links below include later
cases that filled gaps in that first pass.

## Program forms

Read [the grammar](../../spec/alg2/11-program-bytes.md) against
[the Replay cases](../../vectors/alg2/replay.md). Each test
link names the file with the level check. The same example can
exercise several forms.

| Cases | Instructions, reducers and rules | Expressions reached, including components |
|---|---|---|
| [One at Withdraw §19](../../typescript/test/reproduce-disclosure.test.ts) | values, where, project, expand, match present, join, summarize count, read body / pointers / incoming / proof, correct, call | literal, param, row, local, record, tuple, named field, inject, extract, none, case, and, or, not, eq, gt, ge, member, mul |
| [Prefer §24](../../typescript/test/prefer.test.ts) | summarize first, list, collect, count | some, case, local, eq |
| [Tally §26](../../typescript/test/tally.test.ts) | project, summarize sum and mean | if, literal, param |
| [Convene §32](../../typescript/test/convene.test.ts) | values, where, join, summarize, nested call | list and set constructors, lt, member, not, if |
| [Reasons §§34–35](../../typescript/test/reasons.test.ts) | correct with matching, pointer, exists and correlate | extract, some, list, set, if, member |
| [Series §36](../../typescript/test/series.test.ts) | project, where | External scheme, locator, version, prefix |
| [Addresses §38](../../typescript/test/addresses.test.ts) | project, expand Option | occurrence, Occurrence ref and position |
| [Alphabet §40](../../typescript/test/alphabet.test.ts) | project, expand List | Bytes media and octets |
| [Cite §43](../../typescript/test/cite.test.ts) | union, call, read pointers | occurrence, eq |
| [Unique §44](../../typescript/test/unique.test.ts) | attach | field, record |
| [Reach §46](../../typescript/test/reach.test.ts) | walk | No expression needed |
| [Echoes §48](../../typescript/test/echoes.test.ts) and [Inside §50](../../typescript/test/inside.test.ts) | discover whole and whole-and-parts respectively | field, record |
| [Ready §52](../../typescript/test/ready.test.ts) | probe pointers, match absent, read pointers | eq, literal |
| [Census §54](../../typescript/test/census.test.ts) | probe all and read all | field, record |
| [Tolerance §56](../../typescript/test/tolerance.test.ts) | where, expand Option and Set, project | tuple selection, is, extract, ne, le, add, Number and Time sub, div |
| [Attribution §57](../../typescript/test/attribution.test.ts) | read and probe location, author, body, proof and all four incoming key shapes | No expression needed |

Together these cover a read and a probe at each of the
seven indexes. [Attribution links](../../typescript/test/attribution-links.test.ts)
separate the delivered rows from the commitment. The
[shortened location answer](../../typescript/test/attribution-changes.test.ts)
exposes an omission only when the recipient has both
the location rows and the contradictory body.

## Bound questions, evidence and refusals

Check the [invocation](../../spec/alg2/13-invocations.md),
[demanded inputs](../../spec/alg2/14-basis.md) and
[verification inputs](../../spec/alg2/15-replay.md) separately.
The middle column covers all four levels or identifies
a check common to them before level selection.
Seeing one choice at four levels does not establish
that a change of choice was tested four times.

| Choice or outcome | Evidence at four levels or before level selection | What to compare or where to look |
|---|---|---|
| Program and import pins, entered calls | [Convene §32](../../typescript/test/convene.test.ts) | Equal arguments under different pins |
| Root publication | [One §19](../../typescript/test/reproduce-disclosure.test.ts#L99) | [The recipient](../../typescript/test/listed-fixture.ts#L159) selects J's publication at the empty path |
| Publication on an import, including an unused import | [Relay §59](../../typescript/test/bindings-relay.test.ts) | The invocation and Basis keep the publication even at 1200. [Resolve import 0 to Filter](../../typescript/test/bindings-links.test.ts#L166) |
| Root arguments, including unused values | [Convene §32](../../typescript/test/convene.test.ts) | Full invocation versus sparse Basis |
| Answer labels, candidate designations and requested level | [One §19](../../typescript/test/reproduce-disclosure.test.ts) | Same designations even at Answer |
| History, batch denied | [One §19](../../typescript/test/reproduce-disclosure.test.ts) | History has no effective time |
| Validity at an effective time | [Attribution §57](../../typescript/test/attribution.test.ts) | [Wrong clock and expired row](../../typescript/test/attribution-changes.test.ts) at Replay |
| Batch permitted, batch and indexed slots | [Survey §55](../../typescript/test/survey.test.ts) | Check each child's mode and the parent's permission |
| Ordered slot components and sources | [Survey §55](../../typescript/test/survey.test.ts) | L and R stay distinct. Both use boundary 01, trust (54,01) and no cutoffs |
| Narrower boundary on a demanded read | [Window §60](../../typescript/test/bindings-window.test.ts) with both outputs | [M uses 01 and D uses 03](../../typescript/test/bindings-fixture.ts#L206). D inherits trust. Both cutoff lists are empty |
| Authored-time cutoff on an idle call | [Relay §59](../../typescript/test/bindings-relay.test.ts) | The invocation records C's cutoff. With the call idle, the Basis omits that restriction |
| Call restriction used by the run | [Window §60](../../typescript/test/bindings-window.test.ts) | [Use 10](../../typescript/test/bindings-links.test.ts#L331) takes n from D or M. Uses 6 and 8 need D’s empty answer |
| Call restriction outside demand | [Window §60](../../typescript/test/bindings-window.test.ts) and [Relay §59](../../typescript/test/bindings-relay.test.ts) | Check the parent and argument permission before reading anything. The Basis omits the idle restriction |
| Revisions of used components | [One §19](../../typescript/test/reproduce-disclosure.test.ts) | Withdraw fixes the revisions |
| Revisions outside demand | [Relay §59](../../typescript/test/bindings-relay.test.ts) | The recipient checks A, B and C even without requests. A changed revision at C alone fails on comparison seven |
| Additional context premises | [One §19](../../typescript/test/reproduce-disclosure.test.ts#L99) and [Relay §59](../../typescript/test/bindings-relay.test.ts) | A changed declaration with the same Boolean fails before binding |
| Issuer roster, observation pins, receipts and author proofs | [Census §54](../../typescript/test/census.test.ts) | K's statements and J's observations |
| Silent issuer | [Attribution §57](../../typescript/test/attribution.test.ts) | K observes J’s silence. Withholding this observation defeats the probe |
| Qualification | [Census §54](../../typescript/test/census.test.ts) | None observed. [Attribution](../../typescript/test/attribution.test.ts) gives unknown. [Census §58](../../typescript/test/inventory.test.ts) gives other-profiles-observed |
| Probe-only commitment, probe-only unavailable and strict response | [Survey §55](../../typescript/test/survey.test.ts) | At f retain L's digest and R's null. Compare the strict entries for other keys |
| `unsupported` | Before level selection, [P3](../../typescript/test/refusal.test.ts) | Program at the root or under an unused import. Failed publication admission gives no item |
| `invalid-program` | Before level selection, [unused branch](../../typescript/test/refusal.test.ts) | Missing import, malformed declaration, faulty output or instruction. Check every step in the result |
| `invalid-binding` | [Twin](../../typescript/test/root-faults.test.ts) at binding and [Survey §58](../../typescript/test/inventory-refusals.test.ts#L114) | Deny the probe flow at detail. Full refusal bytes and no source callbacks |
| `identity-conflict` | [One §17](../../typescript/test/symbolic.test.ts) at 13 and 24 | Only earlier instructions supplied a's body. [Handoff calls](../../typescript/test/handoff-calls.test.ts) separately crosses a call |
| `incomplete` | [Survey §58](../../typescript/test/inventory-refusals.test.ts#L87) | Same site as the denied probe flow. Two all deliveries and ten pointers probes precede the refusal |
| `ambiguous` | [Unique §§44–45](../../typescript/test/unique-outcomes.test.ts) | Same refusal bytes and full site |
| `cycle` | [One §17](../../typescript/test/symbolic.test.ts) at 24 | The extra dispute closes the cycle only after all deliveries. [Standing](../../typescript/test/standing.test.ts) checks graphs separately |

For the last seven rows use [10 §1](../../spec/alg2/10-observations.md)
and [12 §1](../../spec/alg2/12-result-bytes.md). Compare the
reason and full site. A refusal supplies no successful Replay.
If a fault precedes level selection, document that ordering
and test the common refusal where it occurs. A reader that
accepts the [shape of the item](../../typescript/test/result-order.test.ts)
alone cannot establish why the program refused.

## Limits of the evidence

**Carried into Unit 5.** [Replay §13](../../typescript/test/question-requests.test.ts)
reconstructs the exact question with a cutoff from a claim
that cannot verify. [Computed reads](../../typescript/test/computed.test.ts#L659)
exercise the cutoff during execution. We have no verified
Replay here with a demanded read under a nonempty cutoff.
We also lack a four-level comparison varying the coverage
trust choice on an active read. Check both when exercising
[scope and time](../../spec/alg2/04-coverage.md#1-what-the-caller-fixes)
at a pinned store revision. Keep the boundary, authored time
and the caller's choice of coverage authority separate.

[4.30](4-30-inventory.md) closed the [Unit 3 cost findings](status.md#unit-3-exit-decision).
[Guarded lookups](../../typescript/test/batch-limits.test.ts#L380)
cover execution, listed evidence and repetition.
[Delivery limits](../../typescript/test/inventory-limits.test.ts)
check both the charge and the actual metered copies.

[4.31](4-31-bindings.md) checked the binding changes in
[Relay and Window](../../vectors/alg2/replay.md#59-who-authorized-the-unused-call).
[4.32](4-32-selection-refusals.md) covered selection before
any level, including invalid binding at the root.

[4.33](4-33-symbolic-refusals.md) exercises execution at each
level. [Result bytes §17](../../vectors/alg2/result-bytes.md#17-which-failure-was-reached)
supplies a symbolic address or a decided pair. The tests check
the actual inputs at the two boundaries. A reader can compare
the full refusal items. Neither substitution is in the signed
file. Separately, [Basis §22](../../typescript/test/incoming.test.ts)
checks a claimed graph. Declining that calculation produces
no reason or site to send.

## Two offline changes of rule

- [One to Two](../../vectors/alg2/handoff.md#7-change-the-threshold-at-withdraw).
  [Export](../../typescript/test/export-recipient.test.ts) supplies
  the same members used in the [fork](../../typescript/test/trial-fork-commands.test.ts).
  Only the threshold changes. Both rules already demand all
  21 responses. Withhold the archive observation at n and the
  old Replay cannot be verified. A fresh run refuses at 24.
  [Check the reports](../../typescript/test/verify-handoff.test.ts)
  with Start and the corresponding Withdraw items. [Compare the
  endpoints](../../typescript/test/support-handoff.test.ts).
  At Restore the withdrawal is itself suppressed. Start and
  Restore agree even on support, concealing the loss of b at
  Withdraw. [Both decisions at Restore](../../typescript/test/handoff.test.ts#L720)
  explain how m suppresses n and makes n's suppression of b
  ineffective. [AT delivery](../../typescript/test/at-handoff.test.ts)
  uses stipulated locations.
- [Connect to Loose](../../vectors/alg2/files.md#8-which-two-empty-answers-does-a-change-of-rule-need).
  [Two missing answers](../../typescript/test/fork-loose-answers.test.ts)
  leave the fresh run incomplete at 37. Only with both grants
  and deliveries can [the recipient](../../typescript/test/fork-loose-trace.test.ts)
  trace ship from b and e through m in the new export.

From the [archive inventory](inventory.md), keep the questions
about empty versus incomplete materialization, provenance after
partial transfer, and corrections over time. Use newly derived
portable bytes, fresh runs and explicit grants. Persistent
drivers, incremental maintenance and peer journals stay separate.
No archive removal, interoperability claim or live test follows.
