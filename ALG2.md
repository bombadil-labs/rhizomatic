# Rhizomatic with alg 2

Working roadmap · 15 December 2026 · integration branch `alg2`

**Specification checkpoint.** The [cross-chapter review](docs/alg2/validation.md)
of the [specification](spec/alg2/README.md) is complete. Fable agreed to
[the first signed claim packet](docs/alg2/03-signed-claim.md) and its
101 portable cases. [The review record](docs/alg2/status.md#unit-1b--signed-claim-exchange)
distinguishes that agreement from implementation evidence. Myk supports the overall
design and delegated its stewardship to Astra. Specify one unit at a time with independently checked
examples. Preserve the ability to fork a published interpretation and explain a change in support.
The corrections witness in [PR 279](https://github.com/bombadil-labs/rhizomatic/pull/279) is provisional.
Revisit it against the agreed model. No further implementation or archive removal during this phase.

Read the [whole proposal](spec/alg2/algebra.PROPOSAL.md), the [worked cases](spec/alg2/pressure-tests.md)
and the [review record](docs/alg2/status.md#whole-algebra-review). The example in §7 takes one question
from source selection through a policy fork and a change in its support.

**Can a stranger connect two tools after both have shipped, explain the connection and revise it without changing either tool?**
That is the release test. Our first users are three labs. Their work already has independent evidence standards.
The format must let them keep those standards.

## Commitments inherited from [SPEC-0 §2](https://github.com/bombadil-labs/rhizomatic/blob/86a8440f/spec/00-overview.md#2-load-bearing-principles)

| Principle | Disposition and consequence |
|---|---|
| P1 Context | Keep. An assertion stands on its own. Fork by taking a subset and merge by union. A judgment can change after union. |
| P2 Immutability | Keep. Corrections add assertions. Local availability, erasure and loss of access are separate observations. |
| P3 One primitive | Keep the delta as the single authored unit. Programs, policies and mappings travel as attributable, content-addressed, forkable claims. Decide their exact encoding in the model. Indexes and receipts need no independent authority. |
| P4 Closed algebra | Keep. Only finite, declared operations travel as executable meaning. External computation can contribute attributed results. |
| P5 Determinism | Keep. Bind every observable input. Equal inputs give equal canonical results. Readers may choose different policies. |
| P6 Identity | Keep. Anyone can derive content identity from canonical bytes. Retries and distinct acts must be distinguishable where intended. |
| P7 Bounded access | Keep the later cost requirement. Charge reads to declared inputs and reached evidence. Count work, including refusals. |

## What earns a preview

A reader asks which uses of a method deserve another look after someone narrows its scope.
They can find the exact assertions, supporting records, objections, mapping and policy responsible for the answer.
Two readers can disagree and locate why. A change in support can be visible even when the answer stays fixed.
We call that last capability **epistemic telemetry**. It reports observable changes to the basis of a judgment.
It cannot establish truth, independence of people, or what a model thought.

Use one cleared export per lab. Research and Engineering [share an exchange contract](https://github.com/bombadil-labs/engineering-lab/blob/main/exchange/README.md).
Keep the method revision, assumptions and destination's disposition distinct. A catalog match is a lead.
MechInterp has [instrument corrections and a circuit catalog](https://github.com/bombadil-labs/mechinterp-lab).
Use a real correction to test impact on a dependent result. Never invent a scientific link between labs.
Use a clearly synthetic fixture for the three-way case if the evidence doesn't connect.

1. Freeze two independently shaped exports. Record any identifiers and vocabulary they already share.
2. A third party adds an attributed, contestable mapping. Neither original exporter changes.
   Include a negative control where the mapping is unjustified. Withhold or negate it and rerun.
3. Recover the same judgment and explanation offline and over AT Protocol for identical logical inputs.
   Change policy with sources disconnected. Indicate when the new question needs more evidence.
4. Someone uninvolved in design, implementation and review starts from a clean install and public instructions.
   They author a previously unseen mapping across different schemas, predict the effect, check it, then retract it.
   They fork a received policy and locate the resulting difference. No author assists. Record time, edits and mistakes.
   A synthetic cross-schema case tests mechanics only. An honest connection between real exports is required to claim utility.

### Learn from the working pilot

[Unit 0A](docs/alg2/00-result.md) found no advantage in reader decisions inside a shared system.
Its score stands. A paper count cannot tell us what a new consumer has to rebuild.
Use realistic scenarios to challenge the algebra. No second market comparison is required.

When working bindings are available, use the lab handoff above to see which rules and corrections
a separately maintained reader can reuse unchanged. Record new translation work, mistakes and missing context.
Include the cost of getting each producer ready. Report where ordinary shared views would suffice.
Use the evidence to choose the scope of integrations and to qualify claims about savings.
The functional release test still requires independent use, correct attribution and reproducible answers.
A comparative win is not a release requirement.

A shareable preview includes the TypeScript package, public spec, portable vectors, working AT adapter,
a small offline example, reproducible three-account trial, cost limits and known gaps.
Label it single-implementation until independent reproduction. Keep a local, synthetic demo available without credentials.

## Ownership and cadence

Myk sets goals and resolves disputed scope or irreversible choices. Astra owns the roadmap, specifications,
review and merge. Fable 5.2 challenges the plan, then prosecutes each unit through its acceptance criteria.
Opus 5.5 builds from the agreed packet. Each model gets the counterexamples and can object.
Fable is the default reviewer. When unavailable, Gemini 4 Neon may cover a focused review
and give the required independent verdict. Use this fallback sparingly and avoid duplicate reviews.

- Obtain Fable's explicit agreement on the roadmap first. Record objections, amendments and the reviewed revision.
  Then do the same for **one unit**. Silence or a tool failure leaves the gate open.
- Each packet states the problem, inputs, outputs, refusals, invariants, non-goals, example bytes where applicable,
  adversarial vectors, costs, compatibility, files in scope and exit test. No feature code before both agreements.
- Have Opus work on a separate branch based on the agreed `alg2` commit. Put the spec and portable vectors
  before or beside the code. Unresolved behavior returns to the packet. Expected results need independent reasoning.
- Fable checks scope and missing cases. Astra reviews the pinned implementation head against the contract,
  reproduces findings and asks for revisions. For changes Astra authored, use an independent reviewer.
  Recheck new heads. Merge to `alg2` only with independent review and green applicable checks.
  Record the result, remaining risks and next decision. Never batch future units into an implementation brief.
- This owner-directed branch uses TypeScript first. Release the Rust team only after the preview.
  Give them a separate export of spec, vectors and the neutral runner protocol.
  Exclude TypeScript code, tests, comments, generators and implementation discussions.
  Capture every guess, correct the contract, rerun both and compare canonical bytes.
  Earlier witnesses remain historical. Language count is no substitute for independent reproduction.

## Boundary of the rewrite

`alg1-final` pins `86a8440f98ebb9135c36b1933c367a90f29279d4`. Freeze contributions to alg 1.
Leave existing PRs as evidence until disposition. Carry relevant findings, including verification before admission.
No compatibility runtime, data migration, silent reinterpretation or release from the archive.
A program must name its generation. Reject absent and unsupported generations before execution.
A content ID survives only where its original byte contract survives. Pin executable meanings transitively.
Loam stays on its existing dependency until a separate adoption decision.

Reserve the pair `(alg = 2, profile = preview.1)` for the first published experiment.
Both fields are mandatory in its executable identity and bound into signatures over that meaning.
Every signed preview claim, executable or not, binds its generation and profile in the signed, content-addressed bytes.
A file and an AT record carry the same binding. A reader refuses a claim that lacks it.
Use a dedicated preview Lexicon NSID. Never treat bare 2 as the preview.
Any change to published bytes or meaning requires a new profile and corresponding transport namespace.
Old signatures retain only their old interpretation. An unsupported profile fails closed.
Warn users that records may not carry forward. Preserve the corresponding spec and vectors with each release.
Before a live pilot someone independent derives identity, signing and refusal bytes from the text alone.
Record the derivation, check the vectors and reconcile disagreements before publication.

Work in this repository. Start with new spec, vectors and a small TypeScript package.
At bootstrap remove historical build targets from the active tree after inventory and review.
Keep the licenses, notices and design history available. Bring forward code only behind a named contract and tests.
Candidates include codecs, signed assertion bytes and indexes. Reconsider each layer independently.
Prefer a finite direct evaluator. Add an optimized path only with a measured need and an equivalence test.
No automatic resurrection of the command system, six-package release, peer journal, reactor or derivation engine.
Keep product vocabulary, lab exporters and policy choices outside the substrate.
Keep the transport contract and its vectors here. The adapter may live in
[rhizomatic-atp](https://github.com/bombadil-labs/rhizomatic-atp) behind public exports.

## Sequence and exit criteria

These are milestones. Split each into small agreed packets as evidence arrives.

**0 · Decide the semantics before the syntax.** Work out the finite model and distinguishing examples on paper.
Define content, occurrences, attribution, source scope, time, declared dependencies, typed projection,
judgment, explanation and replay. Specify which distinctions each consumer observes.
Test the cases below. Show the smallest operation set that can express the trial.
Start the read-only inventory now. Settle the native AT reference case in the transport brief.
Validate the complete algebra and its interactions before any further implementation. Bring the proposal and open objections to Myk.

**1 · Establish the executable contract.** First replace historical agent instructions and CI for this branch. Inventory the archive by behavior. For each family of old vectors,
keep the invariant, replace a changed answer with a rationale, or defer the capability explicitly.
Create a clean tree with a minimal runner, CI, version refusal, portable fixture format and one hand-computed success and failure.
An empty, skipped or misread suite must fail. Prove an intentional wrong expectation fails.
Keep release automation off until reviewed.

**2 · Exchange one immutable claim.** Specify scalar domains, roles, references, identity, canonical representation,
signatures and verification evidence. Test invalid and duplicate inputs, conflicting evidence, signature upgrades,
permutations, erasure boundaries and fork/union laws. Deliver a signed file round trip.
In the same milestone, pass those bytes through a local AT repository and back. Discover carrier constraints early.
Use local fixtures. Myk deferred live account decisions until the AT bindings are ready.

**3 · Evaluate one bounded question.** Pin a finite program, typed bindings, explicit sources and policy dependencies.
Transmit a signed program, policy and mapping as claims and validate their transitive references.
Validate the whole program before looking at data. Gather a role-aware graph, apply edge judgments and project typed values.
Test a self-reference, disputed correction, correction of a correction, authority changes and an empty dependency.
A finite batch evaluation is the oracle. Bound work, memory and output. Refuse incomplete work as specified.
Ordinary reads must name indexed roots and scale with reached evidence. Full import and explicit batch jobs account for all input.

**4 · Explain and replay.** Package deterministic, sufficient and bounded evidence for a declared question and observer,
including coverage, provenance, relevant absences and bound policy inputs. Define canonical order and stable reason identities.
Have a recipient fork one part of a published rule and identify the change in the explanation.
Run a second policy offline, compare two revisions, and show an unchanged answer with lost support. Report package size.
Replay must distinguish an incomplete package from completed empty evidence. Limit disclosure to authorized scope.
Test the two-export mapping and its removal. Reopen the language if this requires application callbacks in the evaluator.

**5 · Ship a first-class AT transport.** Complete the [transport plan](docs/alg2/atproto.md).
Prove file and repository parity, retries, updates, deletions, outages, resumption and identity changes locally.
Once the bindings work, settle account custody, key bindings and publication authority. Run the cleared three-account pilot. Document what can be independently verified after the PDS disappears.
Block preview on any case where an interrupted read manufactures certainty.

Before milestone 6 agree with Myk on package names, preview dist-tag and the switch to main.
Propose a reviewed integration PR from `alg2` to `main` after acceptance. Retain the archive tag.

**6 · Hand it to a stranger.** Freeze a candidate, run the release test above, install the packed package in a clean consumer,
and rebuild examples from public inputs. Check bounded reads against unrelated data using counted work.
Publish the evidence for each claim, including the transport's trust assumptions and scope of the tests.
Require explicit release authorization. Record failures as design input. A local demo alone does not meet the preview goal.

**7 · Independent Rust witness.** Run the clean-room process above. Require identical canonical success and refusal bytes.
Where the text permits two results, change text and vectors before either witness. Only then claim portable agreement.
Decide on further languages, durable storage, subscriptions and derived writes from observed demand.

## Cases that must survive simplification

- Subject and object can both be X. A typed reference and the string X can display alike.
  An extra provenance role cannot accidentally turn a scalar comparison into an object comparison.
  State when order, multiplicity and content IDs are observable.
- A correction can sit outside a candidate set. Compute suppression over its declared evidence.
  A single act can retract the signer's own claim and dispute someone else's. Match role and target on the same edge.
- A grant and the claim it enables can come from separate peers. Joining their answers can miss the claim.
  Adding evidence can shrink membership. Require proofs for each pushed filter and each observer.
- A mapping can determine relevance. Keep its orientation, authority and withdrawal visible.
  Record zero-result dependencies. No hidden lookup during resolution. Scope can narrow through a hop.
- Two assertions from one key need not be independent supports. The same signature arriving twice adds no support.
  Shared ancestors in an explanation graph must not grow into an exponentially copied tree.
- Old trusted coverage and recent revoked coverage never combine into one recent trusted act.
  A result can recur as 8, 9, 8. Distinguish a new adoption from an idempotent retry.
  Keep these as design constraints even when automated derivation is deferred.

Each optimization must name what it preserves, the hypotheses and how to falsify it.
For every new abstraction ask which case fails if we remove it.
