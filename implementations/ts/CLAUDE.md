# TypeScript Implementation — Working Notes

One of two parallel witnesses to the Rhizomatic spec (the other is [`../rust`](../rust)).
Read the root [../../CLAUDE.md](../../CLAUDE.md) first — the workflow loop and parity contract
govern here. This file is only the TS-specific usage patterns.

## Stack

- **Node 22**, TypeScript, **ESM** (`"type": "module"`).
- **vitest** as the test runner (handles TS via esbuild — no separate build step for tests).
- **@noble/hashes** for BLAKE3 and **@noble/curves** for Ed25519. Crypto primitives we
  *consume*; the format, evaluator and peer rules are implemented here.
- The canonical CBOR encoder is **hand-rolled** (`packages/algebra/src/delta/cbor.ts`), not a library — total control over
  determinism is the whole point, and it must match Rust byte-for-byte.

## Commands

```
npm ci                              # once; installs the workspace and links the five tier packages
npm run check                       # package graph + format:check + lint + typecheck + test (before every commit)
npm test                            # vitest run — conformance + property + unit tests
npm run test:package -- <bucket>    # one bucket of contracts/test-packages.json
npm run typecheck                   # tsc --noEmit, strict
npm run lint                        # eslint (correctness); lint:fix to autofix
npm run format                      # prettier --write; format:check to verify
npm run build                       # deletes every dist, then builds the six packages in tier order
```

`npm run check` is the green-gate: it must pass before a slice is committed. It needs no `dist`.
The gates read each tier package's source through the `@bombadil/source` export condition. A
new script that runs TypeScript source with Node, tsx or the esbuild command line must pass
`--conditions=@bombadil/source`. A call of the esbuild JavaScript API passes
`conditions: ["@bombadil/source"]`.

## Conventions

- **Bytes are `Uint8Array` internally; hex strings only at boundaries** (vectors, ids, signatures).
- **Pure functions, no I/O in the core.** The L0–L2 modules never touch the filesystem, clock, or
  network. Tests may read `../../vectors`.
- Strict TypeScript. No `any` in committed code. Named exports only.
- Boring over clever at L0–L2 (SPEC layers). This code should be re-readable by a Rust author.
- Reject illegal input at construction (NaN/±Infinity numbers, empty pointer lists, empty role/context
  strings) — fail loud, never repair (SPEC-4 §2: "Invalid deltas MUST be rejected, never repaired.").

## Layout

```
package.json          @bombadil/rhizomatic: the aggregate and the workspace root
src/
  index.ts            the aggregate's `.`; node.ts is `./node`, store-sqlite.ts is `./store/sqlite`
packages/
  algebra/src/        @bombadil/rhizomatic-algebra
    delta/            claims, canonical CBOR, content addresses, signatures, sets, manifest vocabulary, the delta source and negation readers
    syntax/           term and policy types, JSON and CBOR syntax, predicates
    schema/           in-memory registry
    algebra/          HyperView representation
    resolve-kernel/   pure View policy evaluation
    resolve/          terminal term evaluation, including resolve composition
    schema-load/      self-hosted schema delta adapter
  store/src/          @bombadil/rhizomatic-store
    storage/          pack encoding and rehydration; the store interface, memory store and conformance runner
  store-sqlite/src/   @bombadil/rhizomatic-store-sqlite
    storage/          the SQLite store (sqlite-store.ts, sqlite-statements.ts)
  peer/src/           @bombadil/rhizomatic-peer
    reactor/          indexed log and materializations; the store-backed read in rounds
    principal/        principal reads and terms
    federation/       peer admission, durable journals and HTTP bindings
  command/src/        @bombadil/rhizomatic-command
    command-data/     command descriptions and codecs
    command/          the command endpoint and materialization commands
    derivation/       derived author host
test/                 one shared test tree; vectors.test.ts asserts byte-exact parity
tools/                vector generators and measurement tools
demo/                 the demo, the tour, the playground and the site
```

Each package's `src` root holds its entry modules: `index.ts`, and `internal.ts`, `driver.ts`,
`node.ts` or `node-http.ts` for a subpath. Inside a package, import by relative path. Across
packages, import by package name, such as `@bombadil/rhizomatic-store/internal`. Tests and tools
import source by relative path.

`node ../../tools/check-package-graph.mjs` enforces the tier order and the owner rules for
runtime and declaration imports. See `../../docs/package-graph.md` before you change an edge, add
an export or add a test file. Publishing is closed until SPEC-19 stage E.
