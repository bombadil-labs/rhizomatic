# Unit 4 · What can a reader check?

**Working inventory at [#385](https://github.com/bombadil-labs/rhizomatic/pull/385).**
The private TypeScript witness exercises all 15 instruction
tags. Keep Unit 4 open. Some expressions and source choices
still need evidence.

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

A row below names a case with successful offline verification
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
The search was selective. A blank means evidence still needed
here, even if another test already covers it.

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

## Bound questions, evidence and refusals

Check the [invocation](../../spec/alg2/13-invocations.md),
[demanded inputs](../../spec/alg2/14-basis.md) and
[verification inputs](../../spec/alg2/15-replay.md) separately.
A case in the middle column exercises the stated choice at all
four levels. An open cell means we still need to locate or add
that check. A partial case in the last column gives a starting
point. Seeing one choice at four levels does not establish
that a change of choice was tested four times.

| Choice or outcome | Evidence at four levels | What to compare or where to look |
|---|---|---|
| Program and import pins, entered calls | [Convene §32](../../typescript/test/convene.test.ts) | Equal arguments under different pins |
| Publication on the root or an import, including an unused import | Open | [Relay](../../typescript/test/reproduce-lab.test.ts) keeps an unused selection at Replay |
| Root arguments, including unused values | [Convene §32](../../typescript/test/convene.test.ts) | Full invocation versus sparse Basis |
| Answer labels, candidate designations and requested level | [One §19](../../typescript/test/reproduce-disclosure.test.ts) | Same designations even at Answer |
| History, batch denied | [One §19](../../typescript/test/reproduce-disclosure.test.ts) | History has no effective time |
| Validity at an effective time | Open | [Relay root](../../typescript/test/root-grid.test.ts) compares time zero with history |
| Batch permitted, batch and indexed slots | [Survey §55](../../typescript/test/survey.test.ts) | Check each child's mode and the parent's permission |
| Ordered slot components, sources, boundaries, cutoffs and trust choices | [Survey §55](../../typescript/test/survey.test.ts) | L and R stay distinct |
| Call restriction used by the run | Open | [Window](../../typescript/test/reproduce-lab.test.ts) reads the derived component twice |
| Call restriction outside demand | Open | [Window and Relay](../../typescript/test/reproduce-lab.test.ts) retain the restriction without reading the component |
| Revisions of used components | [One §19](../../typescript/test/reproduce-disclosure.test.ts) | Withdraw fixes the revisions |
| Revisions outside demand | Open | [Relay](../../typescript/test/reproduce-lab.test.ts) keeps three revisions with no requests |
| Additional context premises | Open | [Relay](../../typescript/test/reproduce-lab.test.ts) changes a premise and denies an idle flow separately |
| Issuer roster, observation pins, receipts and author proofs | [Census §54](../../typescript/test/census.test.ts) | K's statements and J's observations |
| Silent issuer | Open | [Two trust choices §15](../../typescript/test/reproduce-needed.test.ts) changes whether J is silent at z |
| Qualification | [Census §54](../../typescript/test/census.test.ts) | Complete with none observed. Check the other qualification against [§14](../../vectors/alg2/replay.md) |
| Probe-only commitment, probe-only unavailable and strict response | [Survey §55](../../typescript/test/survey.test.ts) | At f retain L's digest and R's null. Compare the strict entries for other keys |
| `unsupported` | Open | [Publication paths](../../typescript/test/publication-paths.test.ts) reaches an unsupported nested import before binding |
| `invalid-program` | Open | [Publication paths](../../typescript/test/publication-paths.test.ts) gives the full nested fault site before binding |
| `invalid-binding` | [Twin](../../typescript/test/root-faults.test.ts) at binding | Root reason and site. Check separate result evidence where available |
| `identity-conflict` | Open | [Handoff calls](../../typescript/test/handoff-calls.test.ts) uses a controlled collision |
| `incomplete` | Open | [Loose](../../typescript/test/result-runs.test.ts) refuses at instruction 37 |
| `ambiguous` | [Unique §§44–45](../../typescript/test/unique-outcomes.test.ts) | Same refusal bytes and full site |
| `cycle` | Open | [Standing](../../typescript/test/standing.test.ts) exercises the standalone case |

For the last seven rows use [10 §1](../../spec/alg2/10-observations.md)
and [12 §1](../../spec/alg2/12-result-bytes.md). Compare the
reason and full site. A refusal supplies no successful Replay.
If a fault precedes level selection, document that ordering
and test the common refusal where it occurs. A reader that
accepts the [shape of the item](../../typescript/test/result-order.test.ts)
alone cannot establish why the program refused.

## What remains

1. A tuple constructor leaves tuple **selection** untested.
   Likewise extracting a Target does not test `is`. Account
   for these, `ne`, `le`, `add`, both Number and Time `sub`,
   and `div` together. [Relations §19](../../vectors/alg2/relations.md#19-are-the-sensors-within-tolerance)
   already gives exact results. Include Set expansion beside
   Option expansion in [4.28](4-28-tolerance.md). The mean of supplied expanded
   rows cannot test the division that should have produced them.
2. Check source index choices explicitly. [Calculation](../../typescript/test/calculation-reads.test.ts)
   includes author and location reads. [Other probes](../../typescript/test/ready-programs.test.ts)
   include body and incoming. Find or add four-level cases for
   read author and location, and probe body, incoming, author,
   location and proof. Include both incoming key shapes where
   relevant. Check that a strict answer cannot be inferred from
   a commitment. Revisit the inventory scan and strict all
   delivery limit from the [Unit 3 decision](status.md#unit-3-exit-decision)
   when testing source costs.
3. Alongside that check, resolve the open cells above. Look
   for existing evidence first. Split out any new cases that
   require a different setup. Record what each check covers
   before deciding whether Unit 4 can close.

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
  Withdraw. [AT delivery](../../typescript/test/at-handoff.test.ts)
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
