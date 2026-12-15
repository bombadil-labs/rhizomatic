# Alg 2 decision record

## Roadmap

- Myk asked Astra to lead, Fable 5.2 to challenge each unit and Opus 5.5 to implement.
  Start with TypeScript. Give Rust the frozen spec and vectors after the shareable preview.
- Fable requested revisions to `fc157add`. The second draft `a9b64c4e` restored the principles, required forkable rules,
  moved the value test forward, added native AT references and isolated the provisional profile.
- Fable authorized agreement conditional on three exact changes. [The amended roadmap](../../ALG2.md)
  at `e2e18bad` applies all three. Require independent schemas, independent scoring with a release stop,
  and signature binding of generation and profile on every preview claim.
  The roadmap agreement covers no unit. The branch override in `44024eee` records Myk's process directions.
- Unit [0A](00-result.md) is complete. The result is inconclusive.
- Myk specified [three intended account names](atproto.md) and separate stores via AT Protocol.
  Defer live setup until the bindings are ready. No domain or provisioning decision yet. Use disposable identities locally.

## Historical inputs

Keep the [archive](https://github.com/bombadil-labs/rhizomatic/tree/alg1-final) and outstanding
[algebra proposal](https://github.com/bombadil-labs/rhizomatic/pull/205),
[verification work](https://github.com/bombadil-labs/rhizomatic/pull/278) and
[erasure work](https://github.com/bombadil-labs/rhizomatic/pull/99) as evidence during inventory.
No alg 1 merges are planned.

## Unit 0A

Fable confirmed the roadmap and requested five amendments to the experiment at `defb078d`.
The revised [packet](00-trial.md) attributes the coverage inference to the reader, freezes [shared facts](00-facts.md),
tests both citation and scope, includes a positive publication case and fixes [setup costs](00-capabilities.md).
It also specifies independent traces, symmetric repairs and a stop on an inconclusive result.
Fable's review of `59b43a1a` granted agreement on adoption of three specified edits.
This freeze applies all three. The package declares publication coverage, the setup recount can erase a win,
and a control failure cannot give the other arm a correctness advantage. That agreement covered inputs only.

Astra checked the full E1 report, including its reference to published vectors.
The [pinned source C](00-facts.md#sources) names the public MechInterp ledger on line 11.
Sections 1 and 3 are used as documentary examples only. Lines 70–77 and 79–84 cover SEAM and ZIGCERT
within their stated scope. No approval for new scientific claims or lab publication is inferred.
Both arms receive the same 24 extracted rows, nine source files and three publication checks.

The freeze is `cc2ba809`. The independent submissions are preserved at `93562dc2`.
[The checked result and repair log](00-result.md) record one round for each author.
Both corrected paper traces pass the tasks. Neither has an advantage across plausible recounts.
Under the original plan this returned the value question to Myk. He asked Astra to exercise judgment
about the cost of that pause. Astra retired the comparative gate. The result stands.
Observe integration work during the working pilot. Continue with [unit 0B](01-corrections.md).
No second market test or additional scoring round is planned.

## Units 0B and 1A

Fable agreed to the revised roadmap and finite corrections at `e3e40f6e`.
It checked the twelve cases by hand and requested a dispute-only cycle in the vectors.
The [first TypeScript unit](02-first-witness.md) brings up that operation with its own CI.
Its scope supersedes the older bootstrap order for this unit. Archive removal remains separate.

Fable agreed to 1A at `206c3d73`. [PR 279](https://github.com/bombadil-labs/rhizomatic/pull/279)
merged at `71b6c9b1` with 95 passing tests. The implementation is provisional.
Myk restored the original order. The whole algebra comes first. Stop implementation and test the design
against hypothetical uses and counterexamples. The earlier local agreements do not approve the whole.

## Whole algebra review

Astra's [proposal](../../spec/alg2/algebra.PROPOSAL.md) defines the meaning of a read from inputs through
explanation and replay. [Fourteen worked cases](../../spec/alg2/pressure-tests.md) give predicted outcomes
and counterexamples. These are paper derivations. The existing TypeScript tests cover a subproblem only.

The first independent review by Fable at `8663757e` returned REVISE. Revision `303e6aa6` addresses the
following objections. Agreement on the revisions is pending.

| Objection | Proposed resolution | Worked case |
|---|---|---|
| A withdrawal held by another peer can disappear | Combine covered incoming evidence at every reached key before judgment | 7 |
| A subset can retain a stale completeness claim | Bind each response to its authority, request, revision and exact row set | 7, 8 |
| Foreign profiles can mislead readers | Name the interpreted profile and preserve inventory qualifications | 7 |
| A reader cannot expose partial availability | Probe explicitly, then read the covered keys strictly | 8 |
| A fixed correction role and two dispositions misclassify evidence | Bind roles and endpoint sources, ignore ineligible pairs and judge verified withdrawals against the claimed target key | 5, 7, 9, 11 |
| A challenge cannot name one inference | Allow an occurrence address as a pointer target | 10 |
| The reader must guess how deep a dependency chain goes | Discover indexed incoming uses, judge them, then walk the admitted graph | 10 |

Astra added explicit keyed joins after working through case 2. An authored relationship and a computed
pair have different authority. The new design also makes exact arithmetic, approval intervals and
comparison of declared support explicit. These choices remain open to review. No implementation authorized.
