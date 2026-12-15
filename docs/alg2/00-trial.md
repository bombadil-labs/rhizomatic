# Unit 0A · Can a reader reuse a correction?

Design experiment under the [roadmap](../../ALG2.md). No implementation.
Astra writes the Rhizomatic trace. Fable writes the join. Freeze each before its author sees the other.
Each author then challenges the other trace and proposes both counts. Allow each arm one logged repair round.
Keep facts, tasks, answers and metric fixed. Judge correctness after repair and report failures before repair.
An unresolved difference that changes the verdict makes the result inconclusive. Record disagreements. Keep scientific claims with their sources.

## Inputs to freeze

Use public records in their native structures. Pin each excerpt to the heading, revision and disposition below.
A lab does not endorse our interpretation. Do not issue claims as a lab.
These are references for a paper exercise. Publication from a lab account needs separate authority.

The first output is a [common fact table](00-facts.md). Record source, revision, heading, short quotation,
native identifier and extraction note. Quote limitations. Exclude category membership, cross-source applicability
and expected answers. Fable confirms the table before either trace starts. Log any amendments for both arms.

- **P and T** identify the [frozen proposal](https://github.com/bombadil-labs/engineering-lab/blob/45ba85058e437501053c029e122da70a83986b91/ops/commands/E2-propose-SEAM-boundary-readout-r166-20261215.json)
  and [original target](https://github.com/bombadil-labs/engineering-lab/tree/d94a2c23fd6b5a01ea890d6a120822a4f652eae4/ops/runs/SEAM-boundary-readout/E2-SEAM-readout-r176-20261215).
- **E1 and E2** always travel together. Every E1 index entry displays E2 alongside it. Use the
  [first SEAM review](https://github.com/bombadil-labs/engineering-lab/blob/597f1dca2babd6957affe88f2e52f746d9d8d4e3/ops/runs/review:SEAM-boundary-readout/V3-SEAM-a079016d/REPORT.md)
  (verdict and coverage) and the
  [second SEAM review](https://github.com/bombadil-labs/engineering-lab/blob/8aff894a9df9ef5fd3e06781c908ed16eddfedac/ops/runs/review:SEAM-workload-coverage/V1-SEAM-coverage-r196-20261215T1312Z/REPORT.md)
  (verdict and limitations). Preserve target revision separately from review revision.
  The first independent agent check narrows a workload claim despite successful row replay.
  The second checks a revised, bounded workload. Neither establishes a general speedup.
- **M** uses [MechInterp's instrument ledger §1](https://github.com/bombadil-labs/mechinterp-lab/blob/84e1885f2d2a895f776c67b5623bf682087963f4/docs/INSTRUMENTS.md#1-a-cross-talk-rank-pinned-at-chance-by-construction-hour-6).
  Keep the measurement, apparent inference, reason for failure, replacement and publication status separate.
  The rank mean is fixed by construction. This example was corrected before publication.
- **M3** uses §3 of the same MechInterp ledger. Preserve the distinction between the three published negatives
  and the later probe. One index entry identifies the group.
- **R** is a negative control. Keep the conditions of the
  [Research ZIGCERT review](https://github.com/bombadil-labs/research-lab/blob/6faae57756393724ad10257710afe45cef35d02e/lab/factory/reviews/ZIGCERT26-A1-R-ad1b2ceb/V2-ZIGCERT26-review-r2129-20261215/REPORT.md)
  with its conclusion. A reference to the same family of constructions is insufficient to transfer a workload criticism.
- Check [source clearances and caveats](https://github.com/bombadil-labs/bombadil-labs.github.io/blob/d6c850ba9f1dfaadad8df6d2cf42928b4e5832c5/PROJECTS.md)
  and the public ledger. Stop a real-data claim if superseded or outside clearance.
  The Engineering report and MechInterp ledger were designed independently. Neither uses the labs' shared exchange schema.
  Both are prose. Supply the same hand-extracted source facts and extraction costs to both arms.
  Document any shared identifiers. Do not generalize the result to automatic text understanding.

## Reader task and expected answers

A curator wants examples where a measurement fails to support an inference.
A second reader wants only cases that require a correction to a finding already published.
These are our questions. The sources supply evidence. They never assert a relationship between the two investigations.

1. Separate the stored-row replay, the proposal's specification of uniformly chosen endpoints, the program's
   `uniform` label, the first reviewer's finding about missing coverage and the revised workload.
   Flag the reader's inference that the labelled rows represent uniformly chosen endpoints.
   Attribute the objection to the first review. The original report did not assert this inference. Preserve the replay observation. Do not upgrade the revised scope.
   With only a replay count and no coverage evidence, answer insufficient. That case deliberately withholds input.
2. Flag the MechInterp inference from the constant mean. Never extend the objection to the replacement by association.
   The second reader excludes M as a published correction. E1 alone does not establish prior publication status.
   Require affirmative evidence for either status. For R consider two links.
   The actual SEAM citation of the ZIGCERT review fails the relation check. A hypothetical curator's
   "objection applies to R" link passes the relation check but fails scope. The objection concerns sampled workloads.
   R proves its conclusion without such a workload. Both arms must give both reasons.
3. Start with a curator's index containing E1. A different reader supplies an attributed link from M's invalidated
   inference to the same category. Predict the first list grows from {E1} to {E1, M}.
   Retract that link. The list returns to {E1}. M remains locally available.
   A false link equating the two methods fails the explicit relation and scope check.
   Never infer method identity, causal dependence or cross-lab verification from category membership.
4. Return to the snapshot just before retraction. Fork the first policy to apply the second reader's publication condition. Hold facts and mappings fixed.
   Published means the source explicitly reports publication of the finding before correction.
   A public repository alone establishes no such status.
   With the M link live, the confirmed published list is empty, M is excluded and E1 remains unknown.
   An incomplete package lacking M's status must report missing evidence on that branch.
   With complete inputs and M still linked, a curator links M3's invalidated inference to the same category.
   Expect {E1, M, M3} and confirmed {M3}. M stays excluded. E1 remains unknown.
5. Starting there, give the E1 category link two separately attributed curatorial endorsements.
   Remove one by a signed correction in the model. A policy requiring one keeps E1 and loses one support.
   A policy requiring two distinct endorsers loses eligibility. A replay of one endorsement never counts twice.
   These hypothetical acts test mechanics. They supply no scientific evidence and no independent lab corroboration.

For every step identify the source version, affected inference, mapper, decision rule, available evidence,
answer and reason for change. A missing mapping differs from a missing source.
Exercise the policy fork and correction offline. Apply the same edits to both arms in the same order.

## Score before seeing outcomes

Compare a conventional join with reusable tables, views, version links and ordinary data files against the proposed portable rules.
Give both readers the same tools within each arm. Permit reuse and data-driven rules on both sides.
Count each distinct consumer-maintained transformation or judgment rule once across both readers.
A unit is one independently changeable decision, such as how an instrument entry identifies the affected inference.
Count mappings, filters, local glue and conventions needed to move or interpret revisions even if written declaratively.
A plain data row under an existing rule adds zero. Bundling decisions into one function saves nothing.
Count a shared rule once. Count a second adaptation only when the first cannot travel unchanged.
Freeze a [capability table](00-capabilities.md) before either trace. Define each behavior in one sentence.
Mark it existing, proposed or absent for each arm. Setup must work unchanged for both readers and name
none of the trial's sources, categories or policies. Treat equivalent behaviors identically in both arms,
including a written join convention. Add any newly required behavior to the table and offer it to both.
Compare decisions outside setup. Report setup size per arm and whether charging each for unbuilt setup changes the margin.
A desired primitive without defined behavior earns no credit. Report ambiguities and a plausible alternative count.

Publish the ledger of rule, consumer, reuse and reason for each count in the trial report.
Require every expected answer and source attribution. A single false inference fails that arm.
A win requires at least one fewer maintained decision with both passing, or a correctness advantage
that survives the repair round. The setup charge is a plausible recount. A win on count must keep a margin of at least one under every plausible recount. Otherwise the result is inconclusive.
Steps 1–4 use real facts with labelled, constructed reader acts. Only these steps can contribute to the margin.
The hypothetical transfer to R in step 2 and all of step 5 are mandatory pass/fail checks with no margin.
An arm that fails a control cannot win. That failure gives the other arm no correctness advantage.
Only a win can open milestone 1. A loss, tie, inconclusive count or failure of both arms stops that progression.
Return the value question to Myk. Two readers and hand extraction cannot establish adoption or extraction savings.
Apply the roadmap's stop conditions and report what would change the verdict. Do not tune the metric after scoring.

## Deliverable and limits

Produce two hand traces, a checked score and a list of ambiguities with the milestones they block.
Keep the report beside this packet. No syntax, cryptography, executable vectors or canonical bytes are decided here.
No new lab records, network publication, dependency installs or program changes. The next unit needs a separate agreement.
