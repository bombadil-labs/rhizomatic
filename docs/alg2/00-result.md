# Unit 0A · Can a reader reuse a correction?

**Result · Inconclusive.** After one repair round, both paper traces meet the expected answers and controls.
The authors independently identified the same twelve common decisions. Neither design wins across the required recounts.
Milestone 1 stays closed pending Myk's decision about the value question.

Both second readers could reuse the first reader's work. Neither had to move that work into an independently maintained system.
The experiment supplies no reason for a team already sharing tables and views to switch for this task alone.

## Evidence and independence

The [experiment](00-trial.md), [source observations](00-facts.md) and [capabilities](00-capabilities.md)
were fixed at `cc2ba809`. The two submissions at `93562dc2` preserve the original files byte for byte.

| Author | First submission | SHA-256 before exchange |
|---|---|---|
| Astra | [Rhizomatic](00-rhizomatic.md) | `52bb9c2c7b16aa13eaf0c2f6c4c65050d6ea34f5e7c75bfb60568678694d31f5` |
| Fable 5.2 | [Conventional join](00-join.md) | `4def5e570f662f5e0b4862b4a1056ee6bbacadf5d2ef4c4eee7f105d0bd8e8f9` |

Astra sealed the first file before Fable wrote the join in a fresh context.
Fable worked from the packet without opening the original lab files. Each author knew the expected answers.
Astra checked both hashes before comparing. The repair log below governs any differences from the first submissions.
All curation acts are examples. E1 always displays the [original review](https://github.com/bombadil-labs/engineering-lab/blob/597f1dca2babd6957affe88f2e52f746d9d8d4e3/ops/runs/review:SEAM-boundary-readout/V3-SEAM-a079016d/REPORT.md)
with the [revised review](https://github.com/bombadil-labs/engineering-lab/blob/8aff894a9df9ef5fd3e06781c908ed16eddfedac/ops/runs/review:SEAM-workload-coverage/V1-SEAM-coverage-r196-20261215T1312Z/REPORT.md).
These were independent agent checks within their stated scopes.

## One repair round

Fable accepted Astra's challenges to the join. Astra accepts Fable's challenges to the Rhizomatic trace.
These corrections apply to the two first submissions above. The sources, tasks, answers and scoring rules stay frozen.

### Shared evidence corrections

- In [table order](00-facts.md#passages), P 24a is the specification and P 24b the citation.
  E1 3a is replay, 3b the missing lengths and 3c the limitation. R 8a–c give the condition, conclusion and limit.
  The letters distinguish passages that share a line number.
- **Replay only.** The join wrongly supplied Result 13, which counts completed rows. Rhizomatic left the passage unnamed.
  Both now supply just the question and E1 3a. Both links remain visible. No coverage evidence or E2 text is supplied.
  The reader knows that the rows replayed and lacks the input needed to assess coverage.
  E2 11 in the full package records an independent cost check of the revised rows at `431ae378`.
  The join incorrectly called it a replay.
- **Missing status.** Neither submission fully specified which derived rows survive when M 36 is omitted.
  Drop the passage, its role, the status assertion and the replacement reference derived from its note, including I2r.
  Keep M 25, M 30, the original inference, its objection and both applicable links.
  The original list still contains M. The fork reports missing status for M and cannot certify completeness.
  The complete E1 status check applies to the reviewed entry, never to Ada's proposed inference.
- **Missing source.** The join initially confused a missing status with a missing source.
  For contrast, if the source and all its derived material are omitted while the independently issued link survives,
  report a missing source and an incomplete list. If the source is present and the link cancelled, report no live mapping.
  This distinction illustrates capability H and adds no scored input.

### Attribution and admission

- **Rhizomatic.** My wording wrongly credited Ada with the objection. The first reviewer raises it at E1 3b–c.
  Ada issues only the applicability link to S. Ledger §1 supplies the objection to K at M 30. Bo links it to K.
  I also omitted the link to N. Ada links the ledger's M 92 and M 96 to N, separately from her category link c.
  The source describes the noise and withdrawal. Ada groups the three negatives into one index item.
- **Method equivalence.** My proposal had no issuer and overstated the sources. In both traces, fictional Hal proposes
  that the methods are the same. Hal acts independently of the two readers. No source asserts that equality.
  The proposed relation supplies neither a category link nor an objection. Its scopes also differ.
  Sampling coverage and a mean fixed by construction test different premises. Reject the proposed link.
- **Admission.** The join's P1 requires a live category link and displays a separate verdict.
  Rhizomatic's first program requires both a live link and an applicable objection to appear in the list.
  With complete evidence and no matching objection the latter omits the entry.
  With missing required evidence the program reports incompleteness. None of the frozen predictions changes.
- **Support.** Distinct issuers are counted only within the declared policy. The one- and two-endorser policies
  exclude M and M3 because neither has endorsements. The original lists remain intact.
  Ada endorses her own link in the Rhizomatic example. Two issuer labels establish no independence.

Fable and Astra both identified attribution or evidence failures before repair.
Astra applied the corrections above and checked each case against the frozen packet.
Both repaired traces give the observations below. No implementation was run.

## Answers after repair

| Input change | Expected observation common to the two submissions |
|---|---|
| Separate coverage from replay | The coverage inference fails. The stored-row observation stands. The revised run has its own scope. |
| Keep only replay evidence | Coverage is insufficient. Only E1 3a supplies the replay observation. |
| Follow the SEAM citation to Research | A citation carries no objection. An explicit transfer fails on scope because the proof uses no sampled workload. |
| Evaluate the original rank metric | A fixed mean undermines the inference about orthogonality. The replacement receives no such objection. |
| Add and cancel the category link | The list grows from {E1} to {E1, M} and returns to {E1}. The underlying evidence remains. |
| Fork before cancellation | The confirmed list is empty. E1 is unknown and M explicitly excluded. |
| Omit the status input for M | M lacks required evidence. E1 stays unknown after a complete check. The fork cannot certify completeness. |
| Restore it and link the three published negatives | The base list is {E1, M, M3}. Only M3 is confirmed. |
| Replay one endorsement and cancel another | The first issuer counts once. One-support eligibility survives with changed evidence. Two-support eligibility ends. |

The hypothetical transfer and endorsement cases are controls only.

## Astra's comparison of the two ledgers

My initial seven and Fable's eleven count different units. For instance, I counted explicit prior publication once.
Fable separated what qualifies as evidence from what the second reader does with that evidence.
Those choices can change independently. Conversely, my grouping decision sits inside Fable's ledger mapping.
The following recount applies the same distinctions to both submissions. D numbers refer to the join, numbers alone to Rhizomatic.

| Decision maintained across steps 1–4 | Rhizomatic | Join | Consumer and reuse |
|---|---|---|---|
| Interpret the run artifacts by role | 1 | D1 | First reader, inherited |
| Interpret a review and identify its target | 1 | D2 | First reader, reused across reviews |
| Bind ledger observations to incidents | 2 | D3 | First reader, reused across sections |
| Treat a grouped correction as one item | 3 | D3 | First reader, inherited |
| Require coverage evidence for the distribution inference | §1, omitted from my ledger | D4 | First reader |
| Require an applicable objection relation | 4 | D5 | First reader, inherited |
| Compare the premise being challenged | 5 | D6 | First reader, inherited |
| Keep objections local to the target revision | 5 | D7 | First reader, inherited |
| Require a live category mapping | 6 | D8 | First reader, inherited |
| Display paired reviews together | Preamble, omitted from my ledger | D9 | First reader, inherited |
| Accept only explicit publication evidence | 7 | D10 | Second reader |
| Split the list according to publication status | 7 | D11 | Second reader |

The twelve shared decisions include ten in the first question and two for the fork.
A direct test of this count is to keep the evidence rule and reverse which publication status the fork selects.
The source interpretation survives that change. Separating the two is defensible in both designs.

I read my first program's join to a matching objection as an additional admission condition.
The conventional index admits a live category link and displays its verdict.
This is a real design difference. Take an intact, linked item with no applicable objection.
One index omits it and the other displays it with its verdict. None of the scored lists contains such an item.
This thought experiment clarifies the policy. It earns neither arm a correctness point.

## Checked score

Fable independently proposed the same twelve common decisions. We agree that the original gap of seven versus eleven
came from inconsistent accounting. I accept Fable's charge for capability I. My trace uses support identifiers
and explains their disappearance before the endorsement control. Both traces use A, B and D through I in steps 1–4.
Seven of those eight capabilities are proposed for Rhizomatic and six for the join.
The extra one is B, typed selection and joins. Capability C enters only in the endorsement control.

| Recount | Rhizomatic | Join |
|---|---:|---:|
| One admission decision per reader design, Fable's base count | 12 | 12 |
| Same count with proposed setup charged | 19 | 18 |
| Count my matching-objection requirement separately | 13 | 12 |
| Same separate requirement with proposed setup charged | 20 | 18 |
| Treat change reporting as control-only, charge remaining setup on the base count | 18 | 17 |
| Treat the three source mappings as one convention, without setup | 10 | 10 |
| Combine the two publication choices, without setup | 11 | 11 |

My preferred count keeps the extra condition visible because a reader can change it independently.
Fable counted admission once per design and also tested the separate condition.
The difference cannot reverse the verdict. Neither side has the required lead under every plausible recount.
There is no correctness advantage after repair. The hypothetical transfer and endorsement controls add no margin.
These counts measure decisions under the agreed convention. They cannot estimate development effort.

## Open questions and their consequences

| Question | What it blocks |
|---|---|
| Can an independent consumer reuse an interpretation with less integration work? | Milestone 1 awaits Myk's decision on the value test. |
| Can a linked entry lack an objection? How does each policy expose it? | A model claiming the two programs are equivalent. Add a distinguishing case before specifying admission in milestone 3. |
| Who asserts a premise match, and which revision does it cover? | Automatic propagation of objections in milestone 3. A reader can contest a curator's scope label. |
| What identifies passages on the same line and a measurement without its own revision? | A portable evidence format in milestones 2 and 4. The trial suffixes and symbolic labels work only inside this packet. |
| How does a recipient detect stale, derived assertions after a dependency disappears? | Replay in milestone 4. The missing-status case requires removal or invalidation of dependent statements. |

## What the comparison can establish

Both authors were given a single operating context for their two readers.
They could share conventions for versioning, cancellation, offline policy forks, coverage and support.
Both had nine pinned source files, 24 hand-extracted observations and three status checks.
The cost of extracting those facts is identical by construction. We measured neither time nor implementation size.
Fable itemized 36 hand-written mapping rows. My trace used prose and links and did not inventory equivalent rows.
That difference in reporting provides no evidence of labor saved.

The trial tests whether a shared substrate removes scientific and editorial decisions inside a cooperating group.
It leaves open whether independent groups can exchange those decisions intact.
The join author wrote down a perfectly plausible agreement between two readers.
Any project that already shares that agreement should count the cost of switching.

A concrete question for Myk is whether to prioritize portability across independently maintained readers.
One way to investigate it would be to freeze the producer's exports, then hand them to a new consumer with its own schema.
Allow ordinary SQL, documented views, portable files and existing version-control tools on the conventional side.
Let both sides ship reusable conventions. Charge their creation once, separately from each consumer's integration work.
Ask a third party to publish a correction and a fourth to replay the old judgment and check the new one offline.
Check whether the consumer can explain a changed answer and a changed basis with an unchanged answer.
Count changes to previously shipped artifacts, new translations, unresolved interpretations and incorrect conclusions.
Require a real independent handoff before making a claim about adoption. This is a proposal for a different experiment.
It cannot change this trial's result.
