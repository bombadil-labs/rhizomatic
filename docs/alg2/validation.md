# Can the reader still change the rule?

**Reviewed at `5a9ef242`.** Read the [alert case](../../vectors/alg2/handoff.md)
first. The first reader sends one file after a withdrawal. A second
reader should be able to verify the original alert, change one threshold
and explain why the same evidence now leaves the alert list empty.
Both readers must refuse to decide if the archive lookup is lost.

The test has a sharper implication for [epistemic telemetry](../../spec/alg2/10-observations.md).
Before withdrawal and after reinstatement, even the support sets agree.
The later Basis records an ineffective withdrawal. It cannot tell us
whether anyone actually saw the intermediate decision. A monitor promising
to report that interval must retain observations from it, with grounds
for ordering them. Two endpoint digests cannot deliver that promise.
Counting mappings as corroborating people would also mislead the reader.
In this case the two acts share both a key and a measurement.

Fable independently rebuilt the 54-member export byte for byte, checked
every single-member omission and reproduced both comparisons at `5a9ef242`;
static checks and the fourteen challenges were checked by reasoning.
This closes the design check for specifying the first signed claim.

## What the fourteen challenges require

Each row revisits one [design challenge](../../spec/alg2/pressure-tests.md)
under the [accepted chapters](../../spec/alg2/README.md). These are
specific ways a future witness could get the wrong answer. The examples
give reasoning and fixtures, with no claim that a witness has passed them.

| Case | Chapters | Distinction to preserve |
|---|---|---|
| 1 · Mapping | 04, 07–09, 11 | Match the entire role and context combination. Matching fields independently admits b. Withdrawing n leaves ship. See [relations §3](../../vectors/alg2/relations.md) and the alert's two partial links. |
| 2 · Incident response | 07 | Two reviews and three deployments produce six usable pairs. Membership returns two reviews and unique attachment refuses. See [relations §4](../../vectors/alg2/relations.md). |
| 3 · Reflexivity | 01, 02, 07 | Exclude the filing by position. Keep three occurrences, two targets and one distinct Entity. A permutation can change the Ref while preserving the target set. See [values](../../vectors/alg2/values.md). |
| 4 · Distributed grants | 04, 07–09 | Both local views can be empty while the combined read succeeds. Recompute on withdrawal. Keep the run in each delegation vertex. See [walk](../../vectors/alg2/relations.md#7-walk-only-the-given-edges). |
| 5 · One act, two effects | 08 | Decide each ordered pair once. Repeated pointers give one suppression, the other target a dispute. Suppressing the source removes both effects. See [discovery §§3–5](../../vectors/alg2/discovery.md). |
| 6 · Lost support | 03, 10, 12, 14 | Require proof under the claimed key. Count three acts by two authors before, two by one after. A co-signer cannot fill the gap. See [observations §1](../../vectors/alg2/observations.md). |
| 7 · Dropped evidence | 04–06, 08, 15, 16 | Traverse the union before judging. Revisions bind each receipt. Losing the archive response cannot make a withdrawal stand. See [handoff §5](../../vectors/alg2/handoff.md#5-try-to-get-the-wrong-answer). |
| 8 · Partial disclosure | 04, 06, 09, 13 | Probe 100 known keys, read 99, keep 98 stated and one checked miss. An unavailable key needs affirmative evidence. A private grant cannot fill that miss. See [coverage](../../vectors/alg2/coverage.md) and [calls](../../vectors/alg2/programs.md). |
| 9 · Expiry and replacement | 01, 04, 07, 08 | Intersect date and standing on the same act. To express the example's replacement policy, project predecessors from all eligible replacements, then use absent match on standing acts. Withdrawing act three revives no predecessor. See [time cases](../../vectors/alg2/coverage.md#3-exact-keys-and-time). |
| 10 · Dependency paths | 01, 07, 08 | Discover whole and part citations at every hop. Walk again after removing edges. A disconnected descendant disappears. An omitted deep lookup still refuses. See [discovery §§1–2](../../vectors/alg2/discovery.md). |
| 11 · Backdating | 08, 21 | Match one scope pointer to one grant and test its interval on that row. Historical existence needs a separately trusted observation. Roster eligibility alone cannot supply it. See [grants](../../vectors/alg2/discovery.md#6-a-grant-must-fit-one-withdrawal). |
| 12 · Precision | 01, 05, 07 | At exactly two percent, inclusive passes and strict fails. Retain reading IDs before taking a mean. See [ordering and grouping](../../vectors/alg2/relations.md#5-preserve-an-empty-group-and-resolve-ties). |
| 13 · Native records | 04, 15–21 | A locator can match two versions. Only the exact CID fixes content. A path proof concerns one commit. A failed refresh can prevent a current answer without erasing history. See [citations](../../vectors/alg2/at-references.md), [paths](../../vectors/alg2/at-paths.md) and [recovery](../../vectors/alg2/at-sync.md). |
| 14 · Optimization | 04, 07–11 | Check unused imports and permissions, demand only selected work, report the first failing instruction. Finish each recursive closure before settling its local refusal. A host limit supplies no semantic answer. See [programs §§4–6](../../vectors/alg2/programs.md) and [failure order](../../vectors/alg2/discovery.md#7-where-exploration-stops-on-failure). |

## Where the argument depends on composition

Apply the [design laws](../../spec/alg2/algebra.PROPOSAL.md#11-laws-and-limits) to the
accepted operations. They need the following qualifications.

1. **Determinacy and termination.** Fix the complete invocation, revisions,
   evidence, observation pins and premises. Expand the acyclic import graph
   by call site. Static demand then gives a finite instruction sequence.
   Each ordinary step has unique finite inputs or an earlier refusal.
   Expansion opens one finite collection per row. The two source closures
   have a finite supply of Refs from their pinned components and seeds.
   Their individually valid responses fix reach even when a consistency
   check later fails. On success the acyclic suppression graph has a
   unique standing assignment by induction from its leaves. This argument
   assumes the requested operation can finish within the host's limits.
2. **Authorship and scope.** Construction and projection return data.
   An imported eligibility rule cannot sign it. Each matched signer needs
   verification in a component holding the body. The first changed answer
   from an otherwise identical authorized read would require a changed
   demanded input. Include coverage, contradictions and qualifications in
   that check. A change outside one index result can change the inventory
   qualification. An unchanged Answer alone gives no license to reuse a Basis.
3. **Replay.** Fix the ordered program, arguments and the recorded responses.
   Their equality gives the same keys for the next instruction, including
   the empty group and every recursive step. This proves the calculation
   conditional on those inputs. Chapters 13–16 additionally bind revisions,
   observations, authentication and external premises. A recipient must
   establish permission and trust separately. A withheld input leaves an
   old claim unverified. A fresh attempt can have its own refusal.
4. **Unsafe rewrites.** Case 4 defeats merging answers by union. Case 7
   defeats filtering incoming sources down to candidates. Case 3 defeats
   reordering pointers before identity or occurrence selection. Even an
   Answer-preserving rewrite can change a comparison, an explanation or
   the first refusal. Name the observer before claiming equivalence.

## Limits of this check

The alert uses ten instruction kinds. It needs values for the seeds,
read for evidence, call for the imported policy, where and expand for
typed measurements, join to compare them, match for existence, project
for distinct acts and verdicts, correct for standing and summarize for
the threshold. The other five have separate tests. Probe distinguishes
availability in case 8. Attach demands uniqueness in case 2. Walk and
discover separate acquisition from impact in case 10. Relation union
combines already computed rows, distinct from the source union in the
alert. No minimality claim follows from a single program.

The complete export is a test of sufficiency for one declared question.
It has no evidence for a new budget proof lookup. A related fork succeeds
offline only while its own inputs are covered. The exchange file can be
checked without a live service. An actual AT round trip, a reader creating
a new mapping unaided, store cost, resource limits and independent witness
agreement remain separate tests in the [roadmap](../../ROADMAP.md).
