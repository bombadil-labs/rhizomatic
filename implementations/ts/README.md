# @bombadil/rhizomatic

The TypeScript reference implementation of **Rhizomatic** — a portable format for arbitrarily
relational data: composable, forkable, mergeable, and federatable by default.

- Every fact is a **signed, content-addressed delta** (an author's claim at a time).
- **Merge is union** — a grow-only set CRDT; any interleaving of the same deltas converges.
- **Truth is not stored; it is resolved per-reader** under a trust policy. Disagreement lives in
  superposition until a policy picks. Provenance and time-travel are intrinsic.

This is **one of two parallel witnesses** to the [specification](https://github.com/bombadil-labs/rhizomatic/tree/main/spec)
(the other is a [Rust witness](https://github.com/bombadil-labs/rhizomatic/tree/main/implementations/rust)
in the same repo). Both pass the same
[conformance vectors](https://github.com/bombadil-labs/rhizomatic/tree/main/vectors), byte-for-byte —
determinism is the contract. See it run in the [interactive tour](https://bombadil-labs.github.io/rhizomatic/).

## Install

```sh
npm install @bombadil/rhizomatic
```

## Quick taste

```ts
import { authorForSeed, signClaims, verifyDelta, DeltaSet } from "@bombadil/rhizomatic";

const seed = "00".repeat(32); // 32-byte hex seed — use real randomness in practice
const author = authorForSeed(seed);

// A delta is a signed set of pointers: an author's claim, content-addressed by its canonical bytes.
const delta = signClaims(
  {
    timestamp: 0,
    validFrom: 0,
    author,
    pointers: [{ role: "name", target: { kind: "primitive", value: "Ada" } }],
  },
  seed,
);

verifyDelta(delta); // "verified" (content address holds + signature checks out)

const world = new DeltaSet();
world.add(delta); // deduped by id; merge two DeltaSets and you get their union
```

The public surface also covers the operator algebra (`evalTerm`), schemas, resolution policies
(`resolveView`), packs (`packSet`/`unpackSet`), the reactor, federation (`Peer`), and derivation.
See the [spec](https://github.com/bombadil-labs/rhizomatic/tree/main/spec) for what each layer means.
The source is in five tier packages: `@bombadil/rhizomatic-algebra`, `-store`, `-store-sqlite`,
`-peer` and `-command` ([the package graph](https://github.com/bombadil-labs/rhizomatic/blob/main/docs/package-graph.md)).
`@bombadil/rhizomatic` re-exports them and remains the public API. The tier packages are not on
npm yet.

## The SQLite store

`@bombadil/rhizomatic/store/sqlite` is a store in one file. It needs `better-sqlite3`, an
optional peer dependency. The package root never loads it.

```ts
import { openSqliteStore } from "@bombadil/rhizomatic/store/sqlite";

const store = await openSqliteStore("/var/lib/app/store.db");
```

- Importing the subpath registers the `sqlite` scheme of `openStore`. Then
  `openStore("sqlite:///var/lib/app/store.db")` opens the same store.
- A host can register its own `sqlite` factory before the import. The host's factory then keeps
  the scheme, and the import does not replace it and does not fail. `openStore("sqlite:…")` then
  calls the host's factory.
- `openSqliteStore` always opens this store, whoever holds the scheme.
- On Linux a peer created with `{erasure: "proven"}` gets purge reports that can say `proven`.
  Such a purge rebuilds the file (`VACUUM`, then a truncate of the log), and needs free disk of
  about three times the store. A report says `absent` only when the file is clean: no row was
  deleted after the last rebuild began. On other platforms the class is `unprovable`.

## License

Dual-licensed under either of [MIT](https://github.com/bombadil-labs/rhizomatic/blob/main/LICENSE-MIT)
or [Apache-2.0](https://github.com/bombadil-labs/rhizomatic/blob/main/LICENSE-APACHE), at your option.

## Releasing (maintainers)

Publishing is cutting a tag. `npm run release -- --version 0.12.0-next.0` sets one version on
`@bombadil/rhizomatic` and its five tier packages, their pins on each other and the lockfile. It
commits, tags `rhizomatic-v<version>` and pushes. Add `--dry-run` to see the plan first. The
[release workflow](../../.github/workflows/release.yml) then runs the full green-gate. It
publishes the six packages to npm in dependency order, the aggregate last, via **trusted
publishing** (OIDC: the workflow identity is the credential; no tokens anywhere). A prerelease
goes to the dist-tag `next`. A re-run skips a package that npm already holds with the same tarball. The registry-side half is each package's
npmjs.com *Trusted Publisher* setting: GitHub Actions, `bombadil-labs/rhizomatic`, workflow
`release.yml`.
