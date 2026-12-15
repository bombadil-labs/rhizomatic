# Unit 1A · Execute the correction contract

**Historical packet.** This covers only the provisional corrections experiment
in PR 279. It gives no instructions for the next implementation.

Deliver one working TypeScript operation. Start with the [spec](../../spec/alg2/corrections.md)
and [vectors](../../vectors/alg2/corrections.json). A future Rust author needs only those two files.
The first contract is deliberately independent of the eventual signed format.

## Implementation brief

- Create a private, standalone package in `typescript/`. Use Node 24, ESM, strict TypeScript,
  the Node test runner and no runtime dependencies. Commit a lockfile. Provide `npm ci` and
  `npm run check` for type checking and tests. Keep it small and easy to read.
- Expose a named pure function for the finite operation over candidate IDs and an indexed incoming relation.
  The latter distinguishes omitted from complete empty and supplies source IDs and optional decisions.
  An absent decision differs from a dispute. Use explicit data with no hidden context.
  Keep the pointer-to-index conversion reusable. Ignore unrelated roles, text and sources outside S in this conversion.
  Avoid recursion, whole-source reads during indexed evaluation, copying paths and sorting inside the graph walk.
- Run every example. Compare the complete compact output, including empty cause sets.
  Fail on absent, empty or misread suites and mismatched expectations. Never regenerate expectations from the witness.
  Prove a wrong expectation fails in a temporary copy. Test reversed input order and repeated IDs.
  Exercise a long chain without call-stack growth, a shared ancestor, and a lookup counter that checks
  unrelated IDs stay untouched. No synthetic load or timing claims.
- Replace the archived CI on `alg2` with one check on pull requests and pushes to the branch.
  Run the same commands as above. Retire the archived release and tag workflows on this branch only.
  Include CI and package in one PR. Keep the historical sources untouched until their removal is reviewed.
  Only `typescript/` and `.github/workflows/` change in that PR.
- No alg 1 imports, parser for untrusted files, general language, store, account setup, crypto or release.
  The fixture shape is a test interface. Real generation checks belong at the first executable program or claim boundary.
  This operation cannot execute a program or interpret signed bytes.
- Done when a clean install passes, the negative probe fails for the right reason, the indexed bound holds,
  and Astra has reviewed the exact PR head with green CI. Record checks and any assumptions in the PR.
