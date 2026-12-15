# Unit 0A · Rhizomatic trace

Astra · first submission · [packet](00-trial.md) at `cc2ba809` · paper model

## What travels

Each observation names its issuer, relation, typed target, source revision and passage.
The [source table](00-facts.md) supplies the keys below. A reference to a passage keeps its original attribution.
All mentions of the SEAM entry display both the [first review](https://github.com/bombadil-labs/engineering-lab/blob/597f1dca2babd6957affe88f2e52f746d9d8d4e3/ops/runs/review:SEAM-boundary-readout/V3-SEAM-a079016d/REPORT.md)
and the [revised review](https://github.com/bombadil-labs/engineering-lab/blob/8aff894a9df9ef5fd3e06781c908ed16eddfedac/ops/runs/review:SEAM-workload-coverage/V1-SEAM-coverage-r196-20261215T1312Z/REPORT.md).
The index key E1 names a question about the first target. The second review supplies context for display.

Curators Ada and Bo are fictitious. Their acts are supplied data. They sign for their interpretations only.
A source adapter preserves the exact field, line and excerpt for each passage. No operator reads prose.
The following typed links are the curators' work. Each one can be contested without changing the source.
The letters in parentheses refer to [capabilities](00-capabilities.md).

- Ada pairs a proposed kind of measurement with a reported observation and names the inference it might support.
  She supplies an objection with a specific target and records the limiting observation.
  Bo does the same for the ledger. This costs human judgment for every case, even when the rule is shared.
- The first program selects live category links, joins the exact target to objections with matching scope,
  and returns the target's label and its evidence. A reference to a paper supplies no objection.
  Preserve every distinct matching support. Do not transfer the objection to a replacement.
- The second program references the first and adds a condition on prior publication.
  At a complete check, admit an explicit yes, exclude an explicit no and record silence as unknown.
  At an omitted check report the missing dependency. No history is inferred from public visibility.
  The file carries each program, its authorship, input snapshot and the status checks. Execute both offline.

## 1 · Which inference fails?

Ada's target S is the inference from T 25/29 at d94a2c23 to coverage specified by P 24 at 45ba8505.
The label suggests the connection to the reader. Report 3 and Result 13–14 do not assert that inference.
Join the original target from E1 5 at 597f1dca to this version.
V3's E1 3 records both successful replay of all 360 stored rows and the omission of odd-length intervals.
Keep the replay. Flag S because the omitted lengths undermine the asserted coverage.
In the replay-only variant the missing coverage input makes the coverage judgment insufficient.
Neither a replay count nor an empty set of supplied objections can stand in for that check.

E2 3/11/17 at 8aff894a identifies target 431ae378, 324 matched cost rows and deterministic bounded schedules.
Keep that separate observation. Neither review authorizes a general speedup or an independent-sampling inference.
These are independent agent checks within their stated scopes.

## 2 · Which targets escape the objection?

Bo's target K is the orthogonality inference from Test C at 84e1885f §1.
M 25 and 30 show the same mean regardless of patch. Flag K. Preserve the measured mean.
The replacement at cf8d821 uses a different metric. The objection gives no verdict on that replacement.
M 36 explicitly places the correction before publication. The complete E1 check leaves S's prior publication unknown.

P 24 and Report 3 cite V2's review at 6faae577. The citation fails the relation test.
Bo's hypothetical applicability edge passes that test. Its sampled-workload scope fails against R 8,
a deduction from protected spokes for a fixed representative. Retain both reasons separately.
Neither link changes the bounded proof. No universal or timing conclusion follows.

## 3 · Add, retract and inspect

At snapshot 0 Ada's link a classifies S as a measurement that cannot support the inference.
The first program returns {E1}. Predict {E1, M} after Bo's link b classifies K.
At snapshot 1 live links a and b join to S and K respectively. The prediction holds.
An additional proposed method-equivalence link fails both the requested category relation and the target scope.
The two methods differ. Membership conveys neither causal dependence nor verification across labs.

At snapshot 2 Bo cancels b by ID. The live set loses b, leaving {E1}.
K, its source and its objection are all still present. Explanation records the cancellation against b.
Omitting the source for K while b is live would report an incomplete input instead.

## 4 · Fork offline

Return to snapshot 1. Bo forks Ada's program with only the publication condition changed.
At the same evidence revision the original gives {E1, M} and the fork gives {} confirmed.
The reason list gives S unknown after a complete check and K explicitly excluded.
Remove M 36 and declare its check missing. S is still unknown. K now lacks a required input.
The fork cannot certify a complete list. Restore the full package before continuing.

Ada classifies the three negatives together as one target N by link c.
The ledger at 84e1885f §3 records prior publication at M 79, noise at M 92 and withdrawal as untested at M 96.
The later probe stays separate. Live links a, b and c now give {E1, M, M3} and confirmed {M3}.
Neither S's unknown status nor K's explicit exclusion changed. M3 counts once for the grouped correction.

## 5 · Control for support

Add separate endorsements u by Ada and v by Bo of a. Receive u twice.
After union the supporting issuer set is {Ada, Bo}. Both one- and two-issuer policies admit E1.
Bo supplies a valid signed cancellation of v. The set is {Ada}. The one-issuer answer stays E1.
Its explanation loses v and names the cancellation. The two-issuer test now fails.
The base and publication lists in step 4 are unchanged. Endorsements do not establish scientific corroboration.

## Reader decisions before comparison

Each row changes independently. Ordinary links and per-case inputs under an existing rule cost zero additional rules.
The first reader makes decisions 1–6. The fork reuses them and adds 7. Both readers use the same file.

| # | Maintained decision | Why it counts |
|---|---|---|
| 1 | Match SEAM proposal, program and review on the exact target of the coverage question | Determines which artifacts constitute this inference. |
| 2 | Bind a ledger inference to the measurement and limitation in the same incident | Different native structure from SEAM. |
| 3 | Use a grouped incident as one index item | Three negatives can instead be three items. |
| 4 | Accept only an objection with the relevant relation | Excludes mere citations. |
| 5 | Require matching subject matter and target version | Stops transfer to other methods or revisions. |
| 6 | Require an active mapping into the curator's category | Selects the displayed cases independently of local findings. |
| 7 | Require explicit prior publication for the fork | Determines admission and keeps exclusion distinct from silence. |

The paired display obligation is common source handling. Counting it adds one shared decision.
Separating scope from version in row 5 adds one. Treating rows 1 and 2 as instance data for a shared
curation convention reduces two decisions to one. These are alternative counts to apply symmetrically.
The hypothetical applicability link and both support thresholds are controls only.

For steps 1–4 use A, B, D, E, F, G and H. Six of seven are proposed.
D supplies union of attributed statements. F supplies cancellation. G supplies offline fork and snapshot selection.
The trace uses references to input acts for each reason. Comparing those references across time automatically
and counting distinct endorsers require I and C only for the control. Total setup there adds two proposed rows.
The shared input effort was 24 hand-extracted rows from nine files and three status checks. No timings were taken.
