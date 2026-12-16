# Unit 1B · Exchange one signed claim

**Landed · [exit record](status.md#1b3--signed-file-exchange-landed).** The [roadmap](../../ALG2.md) selects one
implementation slice at a time. The earlier
[combined packet](https://github.com/bombadil-labs/rhizomatic/blob/aa74f4b36a9148bdac1314296c700dbb591dffcc/docs/alg2/03-signed-claim.md)
preserves the review history and exit checks. Its one-PR instruction and
implementation pause have been superseded.

The unit succeeds when a reader can reconstruct an exact signed claim
from separate deliveries and tell a verified author from a co-signer,
a pending proof and an invalid extra proof. Its contract is the claim
subset of [chapters 01–03 and 16](../../spec/alg2/README.md), the
[portable runner interface and supplementary cases](../../vectors/alg2/claim.md)
and the [101 reviewed rows](../../vectors/alg2/claim.json). All operations
must run by unit exit. Record any gaps in the [decision record](status.md).
No partial run establishes full conformance.

Preserve the checks that a stock signature verifier can miss, exact proof
identity, proof arrival before the body, independent envelope and member
outcomes, and conflict handling in both arrival orders. Keep fixture data
out of the witness. No release, live account, general program evaluation,
store or complete file-domain implementation is required for this unit.
