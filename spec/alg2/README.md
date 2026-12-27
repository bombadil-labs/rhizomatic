# Rhizomatic · Algebra 2 specification

**In development.** The [reviewed design](algebra.PROPOSAL.md) describes the whole system.
This specification turns it into requirements that independent implementations can follow.
Chapters 01–22 are accepted. The TypeScript alpha uses the provisional profile `preview.1`.

## What a reader must be able to do

Two tools have shipped. Their authors never coordinated. A third person publishes a mapping and
a policy that connect their records. A fourth person can take that work offline, check the evidence,
change the policy and explain exactly where the two answers diverge. Neither tool needs to change.

Sometimes both answers stay the same. One of two independent lines of support may have disappeared.
A reader who asks about support must be able to see that change and identify the unit counted.
A reader who lacks evidence must be able to tell what could not be checked. The system cannot infer
a person's beliefs, the independence of two people or the truth of a claim from a count.

Use [the proposed lab handoff](../../ROADMAP.md#what-earns-a-preview) to judge whether the parts work together.
The trial calls for three separate stores. Files and AT Protocol must preserve the same signed claim.
A party carrying that claim acquires no authorship by carrying it.

## Reading the contract

Accepted chapters define behavior. Their shared cases fix observable consequences. If an accepted
chapter and a case disagree, record the conflict and resolve it before building on that rule.
A proposal, an example, an implementation choice or the alg 1 archive cannot decide a missing rule.
Only the reviewed scope of each chapter becomes normative. A draft confers no permission to implement.

| Scope | Contract | Evidence | Status |
|---|---|---|---|
| Typed values, comparison, assertion bodies, occurrences and identity | [01 · Values and assertions](01-values.md) | [Hand-derived cases](../../vectors/alg2/values.md) | Accepted |
| Canonical assertion, Ref and exact signing input | [02 · Assertion bytes](02-assertion-bytes.md) | [Byte examples and refusals](../../vectors/alg2/assertion-bytes.md) | Accepted |
| Detached evidence, verification and authorship | [03 · Proofs](03-proofs.md) | [Proof bytes and decisions](../../vectors/alg2/proofs.md) | Accepted |
| Component bindings, time, strict reads, probes and receipt sets | [04 · Coverage](04-coverage.md) | [Coverage cases](../../vectors/alg2/coverage.md) | Accepted |
| Canonical values, typed sets and response digests | [05 · Typed bytes](05-typed-bytes.md) | [Value and digest cases](../../vectors/alg2/typed-bytes.md) | Accepted |
| Exact requests, receipt bodies and signed observations | [06 · Portable coverage evidence](06-receipts.md) | [Request and evidence cases](../../vectors/alg2/receipts.md) | Accepted |
| Expressions, expansion, keyed joins, summaries and reachability | [07 · Relations](07-relations.md) | [Composition and support cases](../../vectors/alg2/relations.md) | Accepted |
| Recursive discovery, correction rules and standing | [08 · Discovery and correction](08-discovery.md) | [Cross-source judgments](../../vectors/alg2/discovery.md) | Accepted |
| Program interfaces, authority, output demand and refusal sites | [09 · Programs and calls](09-programs.md) | [Fork and invocation cases](../../vectors/alg2/programs.md) | Accepted |
| Observation equality, explanations, replay and changes in support | [10 · Observations](10-observations.md) | [Epistemic telemetry cases](../../vectors/alg2/observations.md) | Accepted |
| Program grammar, import pins and publication identity | [11 · Program bytes](11-program-bytes.md) | [Filter, fork and publication](../../vectors/alg2/program-bytes.md) | Accepted |
| Answer, Candidates, refusal and support comparison bytes | [12 · Result bytes](12-result-bytes.md) | [Result and comparison cases](../../vectors/alg2/result-bytes.md) | Accepted |
| Bound questions, publication choices, restricted slots and entered calls | [13 · Invocation identity](13-invocations.md) | [Invocation cases](../../vectors/alg2/invocations.md) | Accepted |
| Basis identity, shared responses and reconstruction of dependencies | [14 · The identity of an explanation](14-basis.md) | [Basis cases](../../vectors/alg2/basis.md) | Accepted |
| Successful evaluation inputs, Replay identity and offline verification | [15 · Evaluation and replay](15-replay.md) | [Signed read and replay cases](../../vectors/alg2/replay.md) | Accepted |
| File intake, signed claims and exact offline exports | [16 · File exchange](16-files.md) | [Cases and binary fixtures](../../vectors/alg2/files.md) | Accepted |
| AT record and blob bytes, identity, delivery and file parity | [17 · AT Protocol records](17-at-records.md) · [Lexicon](pub.rhizomatic.object2p1.json) | [Record and CID cases](../../vectors/alg2/at-records.md) | Accepted |
| Native AT citations, supplied content and path observations | [18 · Citing a native AT record](18-at-references.md) | [Replacement and support cases](../../vectors/alg2/at-references.md) | Accepted |
| Signed AT commits and evidence of presence or absence at one path | [19 · Checking one repository path](19-at-paths.md) | [Tree proofs and signatures](../../vectors/alg2/at-paths.md) | Accepted |
| Observed AT heads, collection inventories and resumable member recovery | [20 · Synchronizing one AT collection](20-at-sync.md) | [Interrupted recovery and head changes](../../vectors/alg2/at-sync.md) | Accepted |
| Scoped lab eligibility under an independently chosen roster | [21 · Lab authority](21-lab-authority.md) | [Policy and signed roster cases](../../vectors/alg2/lab-authority.md) | Accepted |
| Programs as declaration assertions, fixed-point gathering and assembly | [22 · Programs as assertions](22-program-assertions.md) | [Census declarations and bytes](../../vectors/alg2/program-assertions.md) | Accepted |
| Incoming corrections with decisions already supplied | [Provisional subproblem](corrections.md) | [Symbolic cases](../../vectors/alg2/corrections.json) | Restricted cases under chapter 08 §6 |

Chapter 04 distinguishes a complete empty response, a report of unavailability and an unanswered
request. Chapter 05 fixes the bytes of the typed answer. Chapter 06 specifies how an offline
reader checks which receipts an observer saw. Chapter 07 describes what a reader can compute
from supplied relations, including results of another rule. Chapter 08 follows citations
and judges chains of corrections. Chapter 09 composes these operations into pinned programs.
Chapter 10 asks which answers, witnesses and underlying evidence changed between runs.
Chapter 11 binds program syntax and imported rules into portable bytes.
Chapter 12 gives the bytes of results and directed comparisons of their support.
Chapter 13 asks when a new run preserves the identity of a question.
Chapter 14 specifies how to recover the logical explanation from the pinned rules and recorded inputs.
Chapter 15 binds the inputs and explanation of a successful run for independent offline verification.
Chapter 16 packages signed claims and the evidence needed for offline replay.
Chapter 17 carries individual members through AT records and blobs.
Chapter 18 separates what a reader signed about a native record from what a repository held.
Chapter 19 checks a single path at a pinned commit under a declared key binding.
Chapter 20 separates an observed head from the last complete snapshot and specifies recovery.
Chapter 21 uses a portable policy to check key eligibility for one lab, purpose and scope.
Chapter 22 expresses programs as ordinary declaration assertions gathered and assembled into chapter 11 bytes.

For signed claim exchange, the [portable test interface](../../vectors/alg2/claim.md)
covers chapters 01–03 and the claim subset of 16. Its [101 cases](../../vectors/alg2/claim.json)
are available for independent implementations.

[The cross-chapter review](../../docs/alg2/validation.md) found no blocking ambiguity in the handoff.
Try the [offline handoff](../../vectors/alg2/handoff.md) to follow
one alert through a withdrawal, a policy fork and reinstatement.
The [worked scenarios](pressure-tests.md) remain cross-chapter checks. Each answer needs a derivation independent of implementation output.
See the [roadmap](../../ROADMAP.md) for the build and release sequence.
