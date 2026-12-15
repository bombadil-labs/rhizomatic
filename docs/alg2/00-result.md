# Unit 0A · Can a reader reuse a correction?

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

## What the two authors predicted

| Input change | Expected observation common to the two submissions |
|---|---|
| Separate coverage from replay | The coverage inference fails. The stored-row observation stands. The revised run has its own scope. |
| Keep only replay evidence | Coverage is insufficient. The choice of passage needs the repair below. |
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

On that reading my count is 13 for Rhizomatic and 12 for the join. Treating admission as one decision on each side gives 12 each.
Excluding the mandated companion display subtracts one from each. Combining both publication choices subtracts another from each.
The two support thresholds and hypothetical transfer supply no margin.

For the scored work both use A, B and D–H. Rhizomatic uses seven capabilities, six proposed.
The join also uses I, bringing it to eight capabilities, six proposed. Charging as submitted gives 19 and 18.
Counting I in both arms adds one to Rhizomatic. Reading changes by hand in both subtracts one from the join.
No shared count in this comparison supports a robust Rhizomatic advantage. Setup counts are units of the experiment.
They do not estimate engineering time.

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
