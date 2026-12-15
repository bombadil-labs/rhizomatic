# Rhizomatic · Algebra 2 specification

**In development.** The [reviewed design](algebra.PROPOSAL.md) describes the whole system.
This specification turns it into requirements that independent implementations can follow.
Chapter 01 is accepted for abstract semantics. No published profile or package exists yet.

## What a reader must be able to do

Two tools have shipped. Their authors never coordinated. A third person publishes a mapping and
a policy that connect their records. A fourth person can take that work offline, check the evidence,
change the policy and explain exactly where the two answers diverge. Neither tool needs to change.

Sometimes both answers stay the same. One of two independent lines of support may have disappeared.
A reader who asks about support must be able to see that change and identify the unit counted.
A reader who lacks evidence must be able to tell what could not be checked. The system cannot infer
a person's beliefs, the independence of two people or the truth of a claim from a count.

Use [the lab handoff](../../ALG2.md#what-earns-a-preview) to judge whether the parts work together.
The three labs keep separate stores. Files and AT Protocol must preserve the same signed claim.
A party carrying that claim acquires no authorship by carrying it.

## Reading the contract

Accepted chapters define behavior. Their shared cases fix observable consequences. If an accepted
chapter and a case disagree, record the conflict and resolve it before building on that rule.
A proposal, an example, an implementation choice or the alg 1 archive cannot decide a missing rule.
Only the reviewed scope of each chapter becomes normative. A draft confers no permission to implement.

| Scope | Contract | Evidence | Status |
|---|---|---|---|
| Typed values, comparison, assertion bodies, occurrences and identity | [01 · Values and assertions](01-values.md) | [Hand-derived cases](../../vectors/alg2/values.md) | Accepted |
| Canonical assertion, Ref and exact signing input | [02 · Assertion bytes](02-assertion-bytes.md) | [Byte examples and refusals](../../vectors/alg2/assertion-bytes.md) | Draft |
| Incoming corrections with decisions already supplied | [Provisional subproblem](corrections.md) | [Symbolic cases](../../vectors/alg2/corrections.json) | To reconcile with full judgment |

Chapter 02 specifies what a signer commits to. The next dependency is verification of detached
proofs, including the distinction between a co-signer and a verified author. Further chapters must
settle coverage, the closed program language and judgment, the observable basis and replay, and exchange. The [worked scenarios](pressure-tests.md)
remain cross-chapter checks. Each answer needs a derivation independent of implementation output.
See the [roadmap](../../ALG2.md) for the build and release sequence.
