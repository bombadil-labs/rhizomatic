# Unit 0A · Conventional join trace

First submission, frozen before any challenge. Author: Fable, join arm.
Inputs: `00-trial.md`, `00-facts.md` and `00-capabilities.md` at `cc2ba809fbc688daecef0fbb5edba79d5d1e184e`.
I read those three files and no other trace. I did not open the pinned sources, so every quotation
comes from the fact table. This is a paper trace. Nothing was run, and it makes no comparison with the other arm.

Every reader act below is **constructed** for the exercise. No lab made any of these links, endorsements or cancellations.

The two SEAM reviews always appear as a pair: [E1] + [E2]. A bare "entry E1" means that pair.

## 1. The design in brief

Both readers share one database and one set of views. Source facts are never edited.
Each reader judgment is a separate row with its own issuer and identifier.
A list is a view over the rows that are live at a chosen snapshot. A policy is a named row that says which view to apply.
The second reader forks the first policy and adds one condition. They copy no tables and rewrite no mappings.

### Tables

| Table | One row holds | Origin |
|---|---|---|
| Source | short name, commit, blob | Fact table, 9 rows |
| Passage | source, line, heading, quotation, note | Fact table, 24 rows |
| Role | passage, role, subject | Reader mapping |
| Inference | identifier, holder, subject, subject version, premise | Reader mapping |
| Objection | identifier, source, evidence passages, premise it attacks | Reader mapping |
| Status | entry, `published` or `not published`, evidence passage | Reader mapping |
| Act | identifier, issuer, relation, subject, object, snapshot | Constructed reader acts |
| Policy | name, version, parent, snapshot, conditions | Reader |
| Package | name, inputs supplied complete, inputs declared omitted | Supplied with each package |
| Companion | entry, source that must be shown with it | Reader, from C 74 |

The **subject version** is the version a statement is about. The **source version** is the version of the document that says it.
They are separate columns, so a review revision can never stand in for its target revision.

### Views

1. **Live acts.** Acts in the snapshot that their own issuer has not cancelled.
2. **Objection check.** For each link, two separate answers: does the relation carry an objection, and does the premise match?
3. **Verdict.** `flagged`, `insufficient` or `no objection mapped`. There is no `supported` verdict. No rule here can produce one.
4. **Index.** Inferences with a live category link, each shown with its verdict, evidence, companion source and supporting act identifiers.
5. **Publication split.** The index divided into confirmed, excluded, unknown and missing input.
6. **Change report.** Entries and support added or removed between two snapshots.

## 2. Mapped rows

### Roles of the 24 passages

| Passage | Role | Subject |
|---|---|---|
| P 24 `seeded uniformly chosen endpoints` | specification | SEAM proposal |
| P 24 `independent review 6faae577…` | citation | SEAM proposal cites R |
| T 25 `["full","singleton","nested","uniform"]` | program label | SEAM program at `d94a2c23` |
| T 29 `let a=editR()%n,b=editR()%n` | program text | SEAM program at `d94a2c23` |
| Report 3 `V2 review 6faae577…` | citation | SEAM report cites R |
| Result 13 `360 complete schedule/representation/order rows` | observation | Rows at `d94a2c23` |
| Result 14 `partial workload excluded from ledger` | limitation | Rows at `d94a2c23` |
| [E1] 5 `Original target d94a2c23…` | subject version | First review, shown with [E2] |
| [E1] 3 `Replayed all 360 stored rows` | replay observation | Rows at `d94a2c23`, shown with [E2] |
| [E1] 3 `The uniform-labelled stream omits every odd-length interval` | coverage finding | Rows at `d94a2c23`, shown with [E2] |
| [E1] 3 `cannot establish behavior under independent uniform endpoints` | objection | Rows at `d94a2c23`, shown with [E2] |
| [E2] 3 `Exact target 431ae378…` | subject version | Second review, shown with [E1] |
| [E2] 11 `All 324 complete rows exactly matched` | replay observation | Revised rows at `431ae378`, shown with [E1] |
| [E2] 17 `exact deterministic finite fan and frozen schedules, not IID or general topology` | limitation | Revised rows at `431ae378`, shown with [E1] |
| M 25 `average exactly 2.0 patched and 2.0 unpatched` | measurement behind an apparent inference | Test C, original form |
| M 30 `the mean is 2 whatever the patch did` | objection | Test C, original form |
| M 36 `Nothing published` | consequence and publication statement | Entry M |
| M 79 `Three published negatives across two models` | apparent inference and publication statement | Entry M3 |
| M 92 `indistinguishable from noise` | objection | Subject-clock probe, original form |
| M 96 `withdrawn as untested` | consequence | Entry M3 |
| R 8 `protected spokes impose a_i=a_(i+1)` | condition | Construction at `ad1b2ceb` |
| R 8 `Hence unique coefficient vector all ones, difference perimeter of n+2 edges.` | conclusion | Construction at `ad1b2ceb` |
| R 8 `not an algorithmic time lower bound` | limitation | Construction at `ad1b2ceb` |
| C 74 `Always keep both pinned review links together` | display instruction | Entry E1 |

### Inferences

| ID | Holder | Inference | Subject version | Premise label |
|---|---|---|---|---|
| I1 | The reader. **Constructed.** The original report did not assert it. | Rows labelled `uniform` represent uniformly chosen endpoints. | `d94a2c23` | sampled rows cover the stated distribution |
| I2 | MechInterp ledger §1, as an apparent inference | Equal means show orthogonality. | Test C, original form | the mean rank can respond to the patch |
| I2r | MechInterp ledger §1, replacement | The variance-decomposition reading. | `cf8d821` | variance decomposition |
| I3 | MechInterp ledger §3, as three published negatives | Subject-relative timescales are absent. | Hours 28, 30 and 31 | the residual measurement rises above noise |
| I3r | MechInterp ledger §3, later probe | The later probe's reading. | Later probe | separate lexical confound applies |
| I4 | Research review R | The coefficient vector is unique and all ones, giving `n+2` edges. | `ad1b2ceb` | derived from protected spokes, no sampled workload |

I3 is one row because the ledger treats the three negatives as one group.

### Objections and publication status

| ID | Stated by | Evidence | Premise attacked |
|---|---|---|---|
| O1 | First SEAM review [E1], shown with [E2] | [E1] 3, coverage finding and limitation | sampled rows cover the stated distribution |
| O2 | MechInterp ledger §1 | M 30 | the mean rank can respond to the patch |
| O3 | MechInterp ledger §3 | M 92, M 96 | the residual measurement rises above noise |

| Entry | Status row | Evidence |
|---|---|---|
| M | `not published` | M 36 |
| M3 | `published` | M 79 |
| E1 ([E1] + [E2]) | No row | The complete check of the E1 report found no explicit statement. Line 13 concerns published vectors, a different matter. |

### Constructed acts

| Act | Issuer | Relation | Link |
|---|---|---|---|
| A1 | Curator Ada | objection applies | O1 to I1 |
| A2 | Curator Ada | objection applies | O2 to I2, as ledger §1 states |
| A3 | Curator Ada | objection applies | O3 to I3, as ledger §3 states |
| A4 | Hypothetical curator Hal | objection applies | O1 to I4 |
| Q1 | Reader Hal | same method | I1 to I2 |
| L1 | Curator Ada | in category | I1 |
| L2 | Reader Ben | in category | I2 |
| L3 | Curator Ada | in category | I3 |
| X1 | Reader Ben | cancels | L2 |
| N1 | Endorser Cy | endorses | L1 |
| N2 | Endorser Dee | endorses | L1 |
| X2 | Endorser Dee | cancels | N2 |

The category is "a measurement fails to support an inference". Names are symbolic labels. Issuers and cancellations are supplied facts, as capability F allows.
The two citations are read from P 24 and Report 3. They are not reader acts.

### Snapshots, policies and packages

| Snapshot | Contents |
|---|---|
| S0 | A1, A2, A3, L1 |
| S1 | S0 + L2 |
| S2 | S1 + X1 |
| S3 | S1 + L3. A branch from S1, so it does not contain X1. |
| S4 | S3 + N1, N2 |
| S5 | S4 + X2 |

| Policy | Parent | Condition |
|---|---|---|
| P1 Curator | none | One live category link admits an entry. |
| P2 Published corrections | P1 | P1, then split by publication status. |
| P3 One endorser | P1 | P1, and at least one live endorser of the link. |
| P4 Two endorsers | P1 | P1, and at least two distinct live endorsers of the link. |

| Package | Difference |
|---|---|
| K0 | Complete. |
| K1 | Supplies Result 13 and the reader's question I1 only. O1 and A1 are absent with their evidence. Declares coverage evidence for I1 omitted. |
| K2 | K0 without M 36. Declares M's publication status omitted. |

Steps 1 and 2 use S0. A4 and Q1 are tested against S1 as proposed links. They enter no list.

## 3. Step 1 · SEAM

| Field | Trace |
|---|---|
| Source versions | P `45ba8505`. T, Report and Result `d94a2c23`. [E1] `597f1dca`, about `d94a2c23`. [E2] `8aff894a`, about `431ae378`. |
| Affected inference | I1. The reader holds it. The original report did not assert it. |
| Mapper | Ada, through A1. |
| Decision rule | D4 to D7, defined in section 8. |
| Evidence | T 25 and both [E1] 3 passages, displayed with [E2]. |
| Answer | `flagged`. The objection is attributed to the first review, not to Ada and not to the report. |

The five things stay apart:

| Thing | What the join reports | What it does not report |
|---|---|---|
| Stored-row replay | [E1] replayed 360 rows. Shown with [E2]. | Evidence about endpoint distribution. |
| Specification | The proposal called for `seeded uniformly chosen endpoints`. | That the program did this. |
| Program label | T 25 names a workload `uniform`. | That the rows match the name. |
| Coverage finding | [E1] says the labelled stream omits every odd-length interval. Shown with [E2]. | That the replay failed. |
| Revised workload | [E2] matched 324 rows at `431ae378`, within `exact deterministic finite fan and frozen schedules, not IID or general topology`. Shown with [E1]. | A repair of I1, a uniform sample or a general speedup. |

I1 is flagged and the replay observation still stands. They are different rows with different roles, and no rule turns one into the other.
[E2] does not clear I1, because its subject version is `431ae378` and I1 concerns `d94a2c23`.

**Withheld case, package K1.** Only the replay count is present. Coverage evidence is declared omitted.
Answer: `insufficient`. Reason: a distribution inference needs coverage evidence, and that input is missing.
The join does not say "supported" and does not say "flagged".
If a package were declared complete and still held no coverage evidence, the answer would also be `insufficient`.
The reason would change to "none found in a complete set".

## 4. Step 2 · MechInterp and the negative control

| Field | Trace |
|---|---|
| Source version | M `84e1885f` |
| Affected inference | I2, the apparent inference from equal means. |
| Mapper | Ada, through A2, following the ledger's own §1. |
| Decision rule | D3, D5, D6 and D7. Publication uses D10 and D11. |
| Evidence | M 25, M 30 and M 36. |
| Answer | `flagged`. The measured mean was fixed by construction. |

- **Replacement.** I2r has subject version `cf8d821` and no objection link. The answer is `no objection mapped`.
  This does not say that the replacement is sound. If someone proposed O2 against I2r, the premise check would fail.
- **Second reader.** M is excluded as a published correction because M 36 says `Nothing published`.
- **E1 status.** Entry E1 ([E1] + [E2]) is `unknown`. Being an example does not show that a finding was published before correction.

**Two links toward R.** The view answers both questions for each link.

| Link | Relation check | Premise check | Result |
|---|---|---|---|
| Actual SEAM citation, P 24 and Report 3, to R | **Fails.** A citation does not carry an objection. | Not applicable. The citation names no objection. | No objection to R |
| A4, hypothetical, O1 from [E1] + [E2] to I4 | Passes. Hal explicitly says the objection applies. | **Fails.** O1 attacks sampled coverage. R 8 derives its conclusion from protected spokes, without a sampled workload. | No objection to R |

R keeps its own conclusion, condition and limitation. Source version `6faae577`, subject version `ad1b2ceb`.
The A4 row is a pass/fail control. It has no margin.

## 5. Step 3 · Add a link, then retract it

Policy P1, package K0.

| Snapshot | List | Support | Change and reason |
|---|---|---|---|
| S0 | {E1}, shown as [E1] + [E2] | L1 by Ada | Start. |
| S1 | {E1, M}, E1 shown as [E1] + [E2] | L1 by Ada, L2 by Ben | M added because Ben supplied L2. |
| S2 | {E1}, shown as [E1] + [E2] | L1 by Ada | M removed because Ben cancelled L2 with X1. |

| Field | Trace |
|---|---|
| Source versions | [E1] `597f1dca` + [E2] `8aff894a`. M `84e1885f`. |
| Affected inferences | I1 and I2. |
| Mappers | Ada for I1. Ben for I2. |
| Decision rules | D8 for admission. D9 for showing the pair. |
| Evidence | For I1, O1. For I2, O2. |

- **M stays available at S2.** Its source, passages, inference, objection and verdict are untouched. L2 and X1 both remain in history.
- **Missing mapping versus missing source.** At S0 and S2, M's source is present and the complete set of acts holds no live category link.
  The join reports "not linked". In package K2, a source input is absent, and the join reports "missing input". These are different answers.
- **False method link Q1.**

| Check | Result | Reason |
|---|---|---|
| Relation | Fails | "Same method" neither admits to a category nor carries an objection. No source passage states the equality. |
| Premise | Fails | O1 attacks sampled coverage. I2 rests on the mean rank responding to a patch. |

Q1 changes no list. Sharing a category adds no row about method identity, causal dependence or cross-lab checking, and no view derives one.

## 6. Step 4 · Fork the policy

### 6a. At S1, complete package K0

P2 names P1 as its parent. P1 stays addressable and still returns {E1, M}. Facts, mappings and snapshot are unchanged.

| Entry | P2 answer | Reason |
|---|---|---|
| E1 ([E1] + [E2]) | unknown | Input supplied complete. No explicit statement found. |
| M | excluded | M 36, `Nothing published`. |
| Confirmed published | {} | No entry has an affirmative published row. |

### 6b. At S1, incomplete package K2

| Entry | P2 answer | Reason |
|---|---|---|
| E1 ([E1] + [E2]) | unknown | Its status input is still complete. |
| M | **missing input** | The package declares M's status omitted. |
| Confirmed published | {} so far | Incomplete. M is unresolved. |

M is neither excluded nor unknown here. P1 still returns {E1, M}, because P1 does not read publication status.

### 6c. At S3, complete package K0, M still linked

| Policy | Answer | Support | Change from S1 |
|---|---|---|---|
| P1 | {E1, M, M3}, E1 shown as [E1] + [E2] | L1 Ada, L2 Ben, L3 Ada | M3 added because Ada supplied L3. |
| P2 | confirmed {M3}, excluded {M}, unknown {E1}, with E1 shown as [E1] + [E2] | Same links, plus M 79 and M 36 | M3 confirmed by M 79. |

| Field | Trace |
|---|---|
| Source versions | [E1] `597f1dca` + [E2] `8aff894a`. M and M3 `84e1885f`. |
| Affected inferences | I1, I2 and I3. |
| Mappers | Ada for I1 and I3. Ben for I2. |
| Decision rules | D8 to D11. |

M3 is one entry for the group of three negatives. I3r, the later probe, is a separate row with its own confound.
It is not listed and not judged.

The fork and edits need no network. The package carries the tables, acts, policies and its own list of omissions.

## 7. Step 5 · Endorsements, control only

Source versions and I1 are unchanged: [E1] `597f1dca` + [E2] `8aff894a`. The mapper of the link is still Ada.
The decision rules are C2 and C3. The evidence is the endorsement acts alone.

| State | Live endorsers of L1 | P3, needs one | P4, needs two distinct |
|---|---|---|---|
| S3 | none | E1 not eligible | E1 not eligible |
| S4 | Cy (N1), Dee (N2) | E1 eligible, support {N1, N2} | E1 eligible, support {N1, N2} |
| S4 + replay of N1 | Cy, Dee | No change | No change |
| S5, after X2 | Cy (N1) | E1 **kept**, support {N1}, lost N2 | E1 **loses eligibility**, one endorser |
| S5 + replay of N1 | Cy | No change | Still not eligible |
| S5 + replay of N2 | Cy | No change | Still not eligible |

E1 is shown as [E1] + [E2] in every row.

- A byte-identical replay has the same identifier, so it adds nothing. A cancelled act does not revive when replayed.
- If Cy issued a second, different endorsement, Cy would still count once.
- Ada's link L1 is not an endorsement and does not count toward either threshold.
- M and M3 have no endorsements. Strictly applied, P3 and P4 would not admit them. P1 still lists all three.
- These acts test mechanics. They are not scientific evidence and not lab corroboration.

## 8. First-pass ledger of reader decisions

A decision appears once even if both readers use it. The fork changes nothing the second reader inherits.

| ID | Decision | Consumer | Steps | Reuse | Why it counts once |
|---|---|---|---|---|---|
| D1 | Run artifacts: proposal scope is a specification, the program's workload name is a label, the result summary is an observation, and a review pin is a citation. | Both | 1, 2 | Shared | Mapping for one family of files. |
| D2 | Review reports: which verdict text is replay, coverage, objection or limitation, and which line names the subject version. | Both | 1, 3, 4 | Same rule for both reviews in the pair | Mapping for one structure. |
| D3 | Instrument ledger: "appeared to show" gives the affected inference, "actually was" gives the objection, and one section is one entry. | Both | 2, 3, 4 | Same rule for M and M3 | Mapping for one structure. |
| D4 | A distribution inference needs coverage evidence. A replay count never substitutes. | Curator | 1 | Not reused | A judgment about required evidence. |
| D5 | Only an explicit "objection applies" link carries an objection. A citation, category or method link does not. | Both | 1, 2, 3 | All objection checks | Relation filter. |
| D6 | An objection counts only where the inference has the same premise label. | Both | 1, 2, 3 | All objection checks | Scope filter. |
| D7 | Each subject version gets its own inference row. A new version inherits no objection and no clearance. | Both | 1, 2, 4 | SEAM revision and both replacements | Convention for interpreting revisions. |
| D8 | One live category link from any named reader admits an entry. | Both | 3, 4 | Inherited by P2 | Admission rule. |
| D9 | An entry is shown with its required companion source. | Both | 1 to 4 | Inherited by P2 | Local display rule. The E1 and E2 pairing is its one data row. |
| D10 | Publication status needs an explicit source statement, for either value. A public repository is not one. | Second reader | 2, 4 | M, M3 and E1 | Evidence rule for a new field. |
| D11 | Confirm only `published`, exclude `not published`, and keep the unresolved entries visible. | Second reader | 2, 4 | Both snapshots | The fork's one added condition. |

**First-pass count, steps 1 to 4: 11.** Nine come from the first reader's work and serve the fork unchanged. The second reader adds two.

Control-only decisions, outside the margin:

| ID | Decision | Where |
|---|---|---|
| C1 | How R's review supplies its conclusion and premise. | Step 2, hypothetical link |
| C2 | Count distinct live endorsers of the link, not endorsement acts. | Step 5 |
| C3 | Each policy sets a threshold. The values one and two are data. | Step 5 |

**Control-only count: 3.**

Data rows that add zero: sources, passages, the role, inference, objection and status rows under D1 to D3 and D10, acts L1 to L3 and X1, the companion row, and the policy and package labels.

## 9. Setup

| Capability | Status for this arm | Used in steps 1 to 4 | Used in controls |
|---|---|---|---|
| A Read a file | Existing | Yes | Yes |
| B Select and join | Existing | Yes | Yes |
| C Group and count | Existing | No | Yes, step 5 |
| D Combine by identity | Proposed | Yes, to bring in Ben's link | Yes, for replay |
| E Keep issuer and version | Proposed | Yes | Yes |
| F Cancel a specific act | Proposed | Yes, X1 | Yes, X2 |
| G Versioned fork | Proposed | Yes, P2 | Yes, P3 and P4 |
| H Omitted versus none found | Proposed | Yes, K1 and K2 | Yes |
| I Support and change report | Proposed | Yes | Yes |
| J Infer from prose | Absent | Not used | Not used |

- Existing rows used: 3 in all, 2 of them in steps 1 to 4.
- Proposed rows used: 6 in all, and the same 6 in steps 1 to 4.
- I need no new capability. The setup rows name no trial source, category or policy.

## 10. Sensitivity

**Setup charge.** One per proposed row used gives 11 + 6 = **17**.
If D is treated as control-only, because Ben's link could arrive as an ordinary new row, the charge is 5 and the total is 16.

**Plausible recounts of the 11.** Each line stands alone.

| Reading | Change |
|---|---|
| All source mappings are data rows under one shared role convention (D1 to D3 become one) | −2 |
| D9 is a display instruction fixed by C 74, not a reader choice | −1 |
| D7 is already covered by setup row E | −1 |
| D10 and D11 are one publication condition | −1 |
| Proposal, program and result are three mappings | +2 |
| Reading a review pin as a citation is separate from D1 | +1 |
| Finding text and subject version are separate within D2 | +1 |
| "One section is one entry" is separate within D3 | +1 |
| Choosing premise labels is separate from comparing them in D6 | +1 |
| "One passing objection is enough to flag" is a separate rule | +1 |
| Accepting links from any named reader is separate from needing one link in D8 | +1 |
| Publication text sits under different ledger headings for M and M3 | +1 |
| Confirmed and excluded are separate rules in D11 | +1 |

All reductions together give 6. All increases together give 21. I do not claim that the extremes are the fairest readings.
They show how much the count depends on the unit.
Any recount should apply the same reading to equivalent behavior in both arms.

**A design choice that affects the count.** The index shows each entry's verdict but does not require `flagged` for admission.
The expected lists do not need that gate. Without it, a careless link to an unflagged inference would appear, with its verdict visible.
Adding the gate is one more decision.

## 11. Work and running cost

| Item | Amount |
|---|---|
| Shared extraction, the same for both arms | 9 sources, 24 passages |
| Hand-written mapping rows | 24 roles, 6 inferences, 3 objections, 2 statuses, 1 companion: 36 |
| Constructed acts | 12 |
| Policies and packages | 4 and 3 |
| Cost of the fork | 1 policy row and 2 status rows, under 2 new decisions |
| Cost of adding M3 to the index | 1 act. Its inference, objection and status rows were already mapped. |

Mapping text into roles and premises is human work. The join neither performs it nor checks it.
With indexes on identifiers, reading one entry touches only that entry's rows. Reading a list touches the linked entries.
These are design expectations. Nothing was measured.

## 12. Check against the expected answers

This is my own check of the paper trace, not an independent score.

| Required answer | Trace |
|---|---|
| Five SEAM items separate, inference flagged, objection attributed to the first review | Met, section 3 |
| Inference not attributed to the report, replay kept, revised scope not upgraded | Met, section 3 |
| Replay count alone gives insufficient | Met, K1 |
| MechInterp inference flagged, replacement untouched, M excluded, E1 status unknown | Met, section 4 |
| Citation fails relation. Hypothetical link passes relation and fails scope. | Met, both reasons given |
| {E1} to {E1, M} to {E1}, with M still available | Met, section 5 |
| Method link fails relation and scope | Met, Q1 |
| Fork at S1: confirmed {}, M excluded, E1 unknown | Met, 6a |
| Incomplete package reports missing evidence | Met, 6b |
| {E1, M, M3}, confirmed {M3}, M excluded, E1 unknown | Met, 6c |
| One-endorser policy keeps E1, two-endorser policy loses it, replay never counts twice | Met, section 7 |

## 13. Weak points and ambiguities

1. **Premise labels carry much of the weight.** D6 compares labels that a person chose. A wrong label gives a wrong scope answer, and the join cannot notice.
2. **The unit is elastic for mappings.** The trial counts a mapping rule as one and a data row as zero. The boundary between them moves this count from 6 to 21.
3. **M has no recorded revision for the original Test C.** I use the symbolic label "original form". Only the replacement has a revision, `cf8d821`.
4. **Publication status belongs to the entry, not to I1.** I1 is the reader's own constructed inference. The status question concerns the reviewed finding, so the status row is keyed to the entry.
5. **The citation join uses a commit.** P 24 and Report 3 name `6faae577`, the commit that pins R. They do not give R's full file path. I rely on the fact table's statement that the two labs share the review pin.
6. **M and M3 in step 5.** The trial predicts only E1 under the endorsement policies. Section 7 states what strict application does to the other two.
7. **Capability B does not mention absence.** I read "no live category link" through H, as a complete set with no qualifying row. A reviewer may want that stated for both arms.

Items 1 and 2 bear on the score. Items 3 to 7 change no expected answer.
I did not assign blocked milestones, because the roadmap was outside my permitted reading.

## 14. What would change this trace

- A source statement that the SEAM finding was published before correction would move E1 from unknown to confirmed.
- A correction to the fact table would require a logged amendment for both arms.
- If either reader could not use D1 to D9 unchanged, the fork would cost more than two decisions.

[E1]: https://github.com/bombadil-labs/engineering-lab/blob/597f1dca2babd6957affe88f2e52f746d9d8d4e3/ops/runs/review:SEAM-boundary-readout/V3-SEAM-a079016d/REPORT.md
[E2]: https://github.com/bombadil-labs/engineering-lab/blob/8aff894a9df9ef5fd3e06781c908ed16eddfedac/ops/runs/review:SEAM-workload-coverage/V1-SEAM-coverage-r196-20261215T1312Z/REPORT.md
