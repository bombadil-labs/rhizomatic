# Unit 1B · Exchange one signed claim

**Contract accepted at `8299051a`. Implementation is paused.** The question
is whether a second reader can recover the exact claim and distinguish
its author's signature from a co-signature, a pending proof and an invalid
extra proof. The [provisional experiment](02-first-witness.md) supplies
no rule for this work.

## Contract

Use the [portable cases and runner interface](../../vectors/alg2/claim.md)
and the accepted [chapters](../../spec/alg2/README.md). This unit covers
chapter 01 body and evidence identity, chapters 02–03 and chapter 16
§§1–3 for claims. The handoff and pressure tests remain later integration
targets. This packet authorizes no live work or public API commitment.

1. Decode and encode a typed assertion with all ten variants, optional
   integer times, exact fractions and ordered repeated pointers. Derive
   its Ref and signing input from the validated fields. Preserve invalid
   encoding before unsupported profile before invalid body before address
   mismatch on intake. Apply the encoder checks to constructed inputs too.
2. Sign as author or explicit co-signer and verify one proof. Keep claimed
   key, verified signer, exact proof identity and body Ref separate.
   Require all chapter 03 point, scalar and equation checks. Prefer
   maintained cryptographic primitives. Document how the chosen checks
   implement each condition. Avoid implementing curve arithmetic in this
   package. A single focused pinned runtime library is acceptable if needed
   for exact verification. Record its version, license and justification.
   Stop for a contract decision if the required predicate cannot be met.
3. Separate file framing, member inspection and verification. Retain
   original member bytes. The claim reader handles assertions and
   signatures. Distinguish a recognized but unimplemented chapter 16
   member domain as outside this unit, with no completed inspection.
   Never label such an item malformed merely because the reader is partial.
   Never unpack embedded programs or treat a carrier as an author.
4. Export a body with the chosen verified proofs. Receive complete files
   in either order with repeats. The proof can arrive first. Keep distinct
   signatures by the same key. Verify the exact expected Ref in the local
   selection. Check the complete export digest separately where supplied.
   Retain conflicting candidates and refuse a nonunique body at lookup.

## Implementation boundaries for a later authorized build

One PR against the agreed alg2 head. Limit edits to `typescript/src/`,
`typescript/test/`, and, if needed,
`typescript/package.json` and `typescript/package-lock.json`. Keep the private Node 24 ESM package, strict
types, existing checks and provisional corrections tests. Use the
current CI entry point. No archive imports or deletions. Report any
test or spec disagreement to Astra before changing expected data.

Keep fixture handling in tests. Run this command from `typescript/`.

    node test/claim-runner.ts <suite-path>

Use standard output for the portable result and standard error for
diagnostics. Test the command as run by another reader. No fixture
name, test seed, expected output or substitute digest function belongs
in production. No evaluator, arbitrary value language, source coverage,
store, AT adapter, key management, CLI product or release work.

Charge intake and hashing to input bytes, integer work and retained
members. Bound lengths against remaining bytes before allocating.
Handle malformed nesting without recursion through unbounded input.
Keep host exhaustion distinct from semantic refusal. Pay for actual
member comparisons and retained proofs. No repeated whole-file scan
per proof. Index bodies by Ref, retain competing bytes and deduplicate
exact proofs. No evidence outside the supplied selection is available.

## Exit checks

- Clean install and `npm run check` pass. Exercise all 101 cases with
  the inventory and file hash checked independently of the command.
  Compare exact signer sets, decoded fields, messages, signatures and
  canonical exports. The signed A and P export must match the existing
  [278-octet file](../../vectors/alg2/files/claim.cbor).
- Demonstrate failure on absent, empty, truncated, wrongly shaped and
  duplicate-ID suites, unknown operations and unknown outcomes. Change
  a valid expected Ref in a temporary copy. Require the affected ID and
  actual output, with nonzero exit. Removing a case must fail the
  distributed inventory check. No skipped cases.
- Include the [review cases](../../vectors/alg2/claim.md#checks-beyond-the-json-suite)
  in local tests. These isolate eight faults that survived the frozen
  JSON suite in review. Keep the distributed inventory unchanged.
- Exercise the three equation-valid point failures through normal
  verification. Check the [point and scalar cases](../../vectors/alg2/proofs.md#point-and-scalar-checks)
  at their respective predicates. Include the positive second signature P2.
  Run a bounded mutation omitting the additional point checks where
  separable. If the library enforces them internally, demonstrate the
  rejection through it and mutate acceptance of one failed proof instead.
- Check constructed body refusals, target tags and time bounds from
  [the body cases](../../vectors/alg2/values.md#authored-bodies).
  Check an unimplemented recognized member, a malformed embedded program
  carried as an ordinary Bytes target, and a symbolic conflicting Ref in
  both orders using a test seam. Check exact set union under reordering,
  repetition and regrouping. Removing a local copy cannot change a
  retained delivery.
- Follow the branch machine and probe limits. Use disposable copies,
  a timeout and a bounded Node heap. Report commands, outcomes, revision,
  limitations and any contract gaps. Independent review and green CI
  precede merge. Passing this unit demonstrates only signed claim exchange.
