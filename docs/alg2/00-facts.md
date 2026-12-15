# Unit 0A · Shared source facts

Astra extracted the following passages by hand. Both readers get the same table and links.
Each row is one source observation. Short names identify files within this exercise.
Source pins give the full revision and Git blob ID. Line numbers refer to those exact bytes.
E1 and E2 below name paired reviews, distinct from the authors' own worker labels.
Display both links together wherever the pair is used. No passage is a new statement by a lab.

## Sources

| File | Commit | Blob |
|---|---|---|
| [P](https://github.com/bombadil-labs/engineering-lab/blob/45ba85058e437501053c029e122da70a83986b91/ops/commands/E2-propose-SEAM-boundary-readout-r166-20261215.json) | `45ba85058e437501053c029e122da70a83986b91` | `8180ed27c7b3898ff12d1089e399894f572a37a1` |
| [T](https://github.com/bombadil-labs/engineering-lab/blob/d94a2c23fd6b5a01ea890d6a120822a4f652eae4/ops/runs/SEAM-boundary-readout/E2-SEAM-readout-r176-20261215/replay.js) | `d94a2c23fd6b5a01ea890d6a120822a4f652eae4` | `20c63665fa5ec5400aecb825aac761d3cbe4cd7f` |
| [Report](https://github.com/bombadil-labs/engineering-lab/blob/d94a2c23fd6b5a01ea890d6a120822a4f652eae4/ops/runs/SEAM-boundary-readout/E2-SEAM-readout-r176-20261215/REPORT.md) | `d94a2c23fd6b5a01ea890d6a120822a4f652eae4` | `91ada5d557315e99478fc302d15f3b70ef83403a` |
| [Result](https://github.com/bombadil-labs/engineering-lab/blob/d94a2c23fd6b5a01ea890d6a120822a4f652eae4/ops/runs/SEAM-boundary-readout/E2-SEAM-readout-r176-20261215/RESULT.json) | `d94a2c23fd6b5a01ea890d6a120822a4f652eae4` | `3456d652a0cefd630dcaf46d2cc0800fb506508b` |
| [E1](https://github.com/bombadil-labs/engineering-lab/blob/597f1dca2babd6957affe88f2e52f746d9d8d4e3/ops/runs/review:SEAM-boundary-readout/V3-SEAM-a079016d/REPORT.md) | `597f1dca2babd6957affe88f2e52f746d9d8d4e3` | `09582af3769c04e05f534744a848771fe5636b25` |
| [E2](https://github.com/bombadil-labs/engineering-lab/blob/8aff894a9df9ef5fd3e06781c908ed16eddfedac/ops/runs/review:SEAM-workload-coverage/V1-SEAM-coverage-r196-20261215T1312Z/REPORT.md) | `8aff894a9df9ef5fd3e06781c908ed16eddfedac` | `584c2032d16080923c865146ddb1644b9cc52e9a` |
| [M](https://github.com/bombadil-labs/mechinterp-lab/blob/84e1885f2d2a895f776c67b5623bf682087963f4/docs/INSTRUMENTS.md) | `84e1885f2d2a895f776c67b5623bf682087963f4` | `6578ccec2764d7700fa03e845ccb4e5399ef3989` |
| [R](https://github.com/bombadil-labs/research-lab/blob/6faae57756393724ad10257710afe45cef35d02e/lab/factory/reviews/ZIGCERT26-A1-R-ad1b2ceb/V2-ZIGCERT26-review-r2129-20261215/REPORT.md) | `6faae57756393724ad10257710afe45cef35d02e` | `2aaacab524773cf28989610c778650888155cc00` |
| [C](https://github.com/bombadil-labs/bombadil-labs.github.io/blob/d6c850ba9f1dfaadad8df6d2cf42928b4e5832c5/PROJECTS.md) | `d6c850ba9f1dfaadad8df6d2cf42928b4e5832c5` | `024a2ce3f8f85491abaf3368ea7f8a3a61e1a630` |

## Passages

| Source and line | Heading or native field | Quoted passage | Extraction note |
|---|---|---|---|
| P 24 | data.task.scope | `seeded uniformly chosen endpoints` | SEAM-boundary-readout, proposal by Engineering E2. |
| P 24 | data.task.scope | `independent review 6faae57756393724ad10257710afe45cef35d02e` | Source pin in proposal. |
| T 25 | run / workload | `["full","singleton","nested","uniform"]` | Enumeration in E2-SEAM-readout-r176-20261215. |
| T 29 | run / epoch | `let a=editR()%n,b=editR()%n` | Last generator branch. |
| Report 3 | SEAM exact boundary readout | `V2 review 6faae57756393724ad10257710afe45cef35d02e` | Report citation. The frozen proposal is 45ba8505. |
| Result 13 | summary | `360 complete schedule/representation/order rows` | E2-SEAM-readout-r176-20261215. Literal search for uniform in Report and Result found no occurrence. |
| Result 14 | limitations | `partial workload excluded from ledger` | Limit on the stored rows. |
| E1 5 | SEAM boundary readout review | `Original target d94a2c23fd6b5a01ea890d6a120822a4f652eae4` | V3-SEAM-a079016d. Independent agent check. |
| E1 3 | Verdict | `Replayed all 360 stored rows` | Replay statement. |
| E1 3 | Verdict | `The uniform-labelled stream omits every odd-length interval` | Coverage statement. |
| E1 3 | Verdict | `cannot establish behavior under independent uniform endpoints` | Limitation recorded in the same verdict. |
| E2 3 | SEAM workload coverage | `Exact target 431ae3780a6601349ec1241685942415b6129c70` | V1-SEAM-coverage-r196-20261215T1312Z. Independent agent check. |
| E2 11 | Verdict | `All 324 complete rows exactly matched` | Revised cost vectors. |
| E2 17 | Limitations | `exact deterministic finite fan and frozen schedules, not IID or general topology` | Scope of the later review. |
| M 25 | §1 · What it appeared to show | `average exactly 2.0 patched and 2.0 unpatched` | Test C, C_voice_under_era and C_era_under_voice. The ledger describes an apparent inference of orthogonality. |
| M 30 | §1 · What it actually was | `the mean is 2 whatever the patch did` | Ranking the same three candidates. |
| M 36 | §1 · What it invalidated | `Nothing published` | Test C. Replacement at cf8d821 uses variance decomposition. |
| M 79 | §3 · What it appeared to show | `Three published negatives across two models` | M3, subject-clock probe, hours 28, 30 and 31. Reported absence of subject-relative timescales. |
| M 92 | §3 · What it actually was | `indistinguishable from noise` | Residual measurement. |
| M 96 | §3 · What it invalidated | `withdrawn as untested` | The three negatives. The replacement has a separate lexical confound. |
| R 8 | Comparison and mathematical audit | `protected spokes impose a_i=a_(i+1)` | V2-ZIGCERT26-review-r2129-20261215. Independent agent check of ad1b2cebdc8adb185d55b5ec0474a610d8c18f91. |
| R 8 | Comparison and mathematical audit | `Hence unique coefficient vector all ones, difference perimeter of n+2 edges.` | Derivation under the specified fan construction and fixed representative. |
| R 8 | Comparison and mathematical audit | `not an algorithmic time lower bound` | Limit on certificate size interpretation. No benchmark claim. |
| C 74 | ENG-SEAM-20261215 | `Always keep both pinned review links together` | Clearance metadata only. Preserve scope and avoid any general speedup claim. |

The complete package includes a publication-status check for E1, M and M3. The pinned E1 report contains no explicit statement that the finding was published before correction. M 36 and M 79 supply the statements for M and M3. The incomplete package omits M 36 and declares that M's status input is missing.

The complete check covers E1 in full. Line 13 describes published vectors, distinct from the inference under review.

The Engineering artifacts share task names and commit references. Research and Engineering share the review pin.
The two MechInterp entries share ledger headings. No common identifier connects those measurements to SEAM.
No signatures or publication histories have been independently reconstructed. These are observations of documents.
