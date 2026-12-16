# 1B.2 · Sign and check one assertion

**Landed in [PR #281](https://github.com/bombadil-labs/rhizomatic/pull/281) · historical brief** of [unit 1B](03-signed-claim.md). One PR to
`alg2` after agreement. Given just the body of A and a detached proof,
a reader must be able to establish that J signed A while K remains its
claimed author. Changing the signer changes the message and proof.
The assertion and its Ref stay fixed.

Follow [01 §§2–4](../../spec/alg2/01-values.md),
[02](../../spec/alg2/02-assertion-bytes.md) and
[03 §§1–3 and 5](../../spec/alg2/03-proofs.md). Section 4 limits what
one success establishes. Use the [proof examples](../../vectors/alg2/proofs.md)
and [runner contract](../../vectors/alg2/claim.md). No new wire rules.

## Two operations

In the private TypeScript witness expose these synchronous functions
and their result types from `src/proof.ts`. Use Uint8Array for octets,
the existing discriminated success or refusal convention and no implicit
signing mode. A refusal gives only `ok: false` and its reason.

- `signAssertion(bodyBytes, mode, seed)` takes a 32-octet Ed25519 seed
  and mode `author` or `co-sign`. Wrong argument kinds, seed length or
  mode are API misuse (TypeError). Accept the body as in 1B.1 with no
  pin. Preserve its refusal. Derive K from the signing material. In
  author mode refuse `author-mismatch` before signing if K differs
  from the claimed key. Explicit co-signing permits either key.
  Return the exact 97-octet `message` and 167-octet `proof`. Check the
  generated proof under the same predicate against that accepted body
  before release. A signing or self-check failure throws with no result.
  Never log, return, alter or retain the seed. Keep fixture keys in tests.
- `verifyProof(bodyBytes, proofBytes)` accepts arbitrary octet strings.
  Return `ref`, `signer`, the exact input `proof` and Boolean
  `supportsAuthor` on success. The flag is signer equality with the
  claimed key. False establishes only that this proof is by another key.
  Do not look up other evidence. Do not reconstruct a signature by
  re-signing. P and P2 must remain distinct.

For verification use the first failing step of chapter 03 §3. Decode
the body first without a pin. Then check full proof framing and domain
(`invalid-encoding`), binding (`unsupported`), shape and field lengths
(`invalid-proof`), Ref (`address-mismatch`), then the verification
predicate (`invalid-proof`). A total length check cannot decide the
earlier steps. Keep signature shape inspection separable from matching
and cryptography. A shaped proof alone grants no signer.

## Implementation boundaries

- Use [Node crypto](https://nodejs.org/docs/latest-v24.x/api/crypto.html)
  for key derivation, pure Ed25519 signing and verification of the
  complete message. Use the real public key derived from the seed.
  No caller-supplied public half, prehash or context. Use formats
  supported at the Node 24 floor.
- Pin [@noble/ed25519 3.3.0](https://www.npmjs.com/package/@noble/ed25519/v/3.3.0)
  (MIT, no runtime dependencies) solely for the missing public point
  checks. Astra inspected the published package's Point methods.
  Use strict decoding (`Point.fromBytes(bytes, false)`), exact
  re-encoding, nonidentity and `isTorsionFree()` on **both** K and R.
  Check unsigned little-endian S < L separately. Require the signature
  equation as well. Explain in code how each check implements §3.
  No local curve arithmetic, permissive fallback or global library
  configuration. Report any obstacle before changing this choice.
- A malformed point is a refusal. Scope exception handling to known
  input failures. Host exhaustion, an unavailable algorithm or an
  unexpected provider error must escape without a semantic result.
  Never alias caller-owned memory in a result, including Buffer views.
- Reuse assertion decoding. Share only the restricted byte handling
  needed twice, including iterative framing and checked lengths. Keep
  the assertion API and all 1B.1 behavior. Validate and hash the body
  once per operation, including self-check. Charge actual input bytes,
  nesting and integer work, then fixed-size cryptographic work. No
  global evidence cache or general CBOR tree.
- Limit changes to `typescript/src/`, `typescript/test/`, the private
  package manifest and lockfile. Keep strict types and the existing CI
  command. No other dependencies, shared vector edits, workflow changes, archive edits,
  correction changes, file exchange, evidence sets, AT, key management or release work.

## Portable command

Extend `node test/claim-runner.ts <suite-path>` from `typescript/`.
Accept any ordered mix of body, sign and verify, including each alone.
Only the test prepares the projection. Check the unmodified corpus hash
and six counts before projecting. Compare **all 70 rows out of 101**
independently in order. Keep the 47 body rows and round trips. Expect
three signing successes and one author mismatch. Verification gives
four successes, ten invalid proofs, three invalid encodings, one
unsupported and one address mismatch.

Validate all suite shapes before running. Use only the two published
test seeds via the sign fixture field. Unknown fixtures, modes, malformed
expected shapes and unsupported operations anywhere give exit 2 and no
rows. A sign input must contain an acceptable body. If the operation
refuses that precondition, fail the run with exit 2 and no rows.
Malformed bytes on verify are ordinary inputs. Check retained proof
identity on every verification success even though the output row
omits it. As with round trips, report any disagreement by ID and exit 1
while preserving every actual row. Exit 0 requires complete agreement.
Keep diagnostics on stderr. No dispatch by ID or expected result.

## Evidence for merge

1. Clean `npm ci` and `npm run check`. Run the actual command on Node
   24.0.0 and the local Node 24. Check output and status for the 70,
   a missing file and a changed expected authorship flag on C. The
   last must still report all actual rows, C false and only its ID as
   mismatched. Exercise invalid fixture, mode, flag, proof hex, sign
   precondition and mixed-in file rows. Keep existing negative tests.
2. Match messages and proofs byte for byte. Explicitly co-sign A as K
   and obtain P. Check P, P2, Q and C including exact proof identity.
   Check a non-fixture signing key, altered input buffers after success,
   and that invalid modes cannot default to co-signing. Exercise a bad
   body before signing and before an independently malformed proof.
   Make `Point.fromBytes` throw an unrelated `RangeError` while verifying
   P and require that same error to escape. Treat only the pinned
   library's known decoding errors as refusals.
3. Cover every [point and scalar row](../../vectors/alg2/proofs.md#point-and-scalar-checks)
   directly at its predicate. Include the three equation-valid point
   failures through normal verification and the
   [supplementary cases](../../vectors/alg2/claim.md#checks-beyond-the-json-suite)
   for extra proof fields and S + L. Give P a wrong Ref and a bad
   signature together and expect address mismatch. Also break the
   signature field length with that wrong Ref and expect invalid proof.
   Verify these independent variations against A. Change the last octet
   of P's domain from `65` to `66` (`invalid-encoding`). Change the
   profile to `preview.2` (`unsupported`). Supply a one-item array
   containing only the signature domain (`unsupported`). Shorten P's
   Ref to its first 31 octets with header `58 1f` (`invalid-proof`).
4. In a disposable copy bypass the added point checks and show which
   complete proofs the provider alone admits. If none, force acceptance
   of one failing proof instead. Require a named failure. Restore from a
   saved copy. Use timeouts, a bounded Node heap and at most four test
   workers for probes. Report head, commands, exits, dependency and
   limits. Take any contract disagreement to Astra. Never regenerate
   expected results from this witness.

After merge, decide what the file reader can reuse for pending proofs
and how it can verify several proofs without rehashing a large body.
Keep those decisions out of this slice.
