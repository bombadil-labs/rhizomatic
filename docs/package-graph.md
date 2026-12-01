# vNext TypeScript package graph

This document records the TypeScript import graph: the 14 source owners, the five tier packages
that hold them (SPEC-19), and the rules that the checks enforce. The section
[The workspace](#the-workspace-spec-19-stage-c) says how to work in the tree.
[The Rust workspace](#the-rust-workspace-spec-19-stage-d) gives the same for the Rust crates.
`@bombadil/rhizomatic`, the aggregate, is the public API. It re-exports the tier packages.

Run `node tools/check-package-graph.mjs --report` to print every local import with its runtime or
type classification. The checker parses TypeScript import and export declarations, resolves local
`.js` specifiers to source files, rejects unresolved local imports, and checks all package edges
including edges needed by emitted declarations. The check runs in the TypeScript green gate.

## Baseline at `50675e9`

This section is history. It records the graph before any source moved.

The 25 source modules have 121 local import/export edges. The runtime module graph has no cycle.
The combined runtime and declaration graph has cycles, including
`hview → resolution → hview` and `pred → eval → pred`. These are legal while files share one
package, but would become invalid package dependencies if each file's semantic label were used
as its build package. The following crossings are the reason for the boundary work:

| Current edge | Boundary decision |
| --- | --- |
| `pack → reactor.manifestMemberIds` | Put the manifest parser with delta vocabulary. |
| `eval → resolution` | Put the pure View policy kernel below terminal term execution. |
| `eval → schema.SchemaRegistry` | Put terminal term execution above the registry package. |
| `reactor → resolution` | `reactor` sits above the resolve composition it materializes. |
| `hview`, `schema → term-io` | Shared canonical syntax sits below both. |
| `term-json → eval.termContainsInView` | Structural validation sits with syntax. |
| `reactor`, `derivation → schema-deltas.VOCAB_PREFIX` | Import vocabulary directly from delta. |

## Build DAG for the boundary move

An arrow means “may depend on.” The graph is a build order, not a renumbering of the spec layers.
Storage remains semantically L0 and still depends on delta parsing to rehydrate a pack.

```text
delta
syntax       → delta
schema       → syntax, delta
algebra      → syntax, delta
resolve-kernel → algebra, syntax, delta
resolve      → resolve-kernel, algebra, schema, syntax, delta
schema-load  → resolve, schema, syntax, delta
reactor      → resolve, resolve-kernel, algebra, schema, syntax, storage, delta
principal    → reactor, syntax, delta
storage      → delta
federation   → reactor, resolve, syntax, storage, delta
derivation   → reactor, algebra, delta
```

`storage` also owns the store interface (SPEC-18 proposal), the memory reference store and the
store conformance runner. It defines `ArrivalRecord`, which the store keeps per peer;
`federation` re-exports it. `storage` still depends only on `delta`.

`reactor → storage` is the store-backed read (SPEC-18 slice 2): rounds over a `Snapshot`, with a
fetch cache. In TypeScript the read is `reactor/store-read.ts` and the cache
`storage/fetch-cache.ts`; in Rust the read is `store_read.rs` of `rhizomatic-peer` (owner
`reactor`) and the cache is the `ScopeSource` of `store.rs` of `rhizomatic-store` (owner
`storage`). The memory `Reactor` itself
imports nothing from `storage`. `storage` sits below `reactor` and never imports it, so the round
vector model, which needs the evaluator, lives in `implementations/ts/tools/`.

`delta` owns the read type every consumer shares: the SPEC-17 `DeltaSource` (`delta/source.ts`)
and the negation readers over it (`delta/negation.ts`). They name only `Delta` and `DeltaSet`, so
`storage`, `resolve` and `reactor` each reach them over an edge they already have.

`schema-load` is the registry adapter for self-hosted schema deltas. The `resolve` package owns
the terminal `resolve` term composition and public `evalTerm` entry point. `resolve-kernel` owns
pure View policy evaluation below that composition; `algebra` owns HView serialization. This
prevents upward imports. Step 5 adds `principal` above the reactor. Its adapter is passed into
lower evaluation as an explicit input; lower packages never import `principal`. The future
`erasure` package is absent until its semantic step. The approved name is **erasure**;
negation remains an algebraic delta operation.

The graph check treats type-only imports and inline `import()` types as package edges. It permits
internal source cycles within a package but rejects cycles and undeclared edges across packages.
The aggregate public barrel is excluded as an entry point and cannot be imported by an internal
package.

## Tier packages (SPEC-19 stage A)

The 14 directories above are owners. SPEC-19 groups them into tier packages. Each card in
[BOUNDARIES.json](../contracts/command/BOUNDARIES.json) names its default `package`. Its
`package_files` list gives exact file overrides: `storage/sqlite-store.ts` and
`storage/sqlite-statements.ts` belong to `store-sqlite` and keep the `storage` owner. The three
files of `implementations/ts/src/` belong to the aggregate.

```text
algebra (1) < store, store-sqlite (2) < peer (3) < command (4) < aggregate
```

The graph check refuses a card with no package, a file with two, and an override that matches no
file or is not an exact logical key (C-3). A fixture tree that holds only some files passes
`--partial-source` with `--source`; then an override for a file that it does not hold is not
refused. A file may import its own package and lower tiers. The driver `store-sqlite` may also
import `store`. The owner rules above still apply to every import.

The check reads only `.ts` files that are not `.d.ts`, and it refuses any other file under a
package's `src`.
It refuses a local import specifier with `#` or `?`, or one that a URL resolves to another path.
The only module loader is pinned in `hostModules` by exact source text: its import, its calls,
and the top-level statements that declare each name in a call. Any other use of `node:module`
or `createRequire` is refused, also forms that TypeScript accepts, such as a namespace import.
A change to loader code needs a change to the pin, and that is the review point.
`tools/package-boundary-scan.mjs` holds the tier order.

The check stops an import across a tier boundary that a developer writes by mistake. It is not a
proof against code that is written to deceive it. A declared host module still needs review by a
person, and the loader pin marks where.

`tools/check-package-graph.test.mjs` plants each refusal.

[vector-packages.json](../contracts/vector-packages.json) gives every vector file one accountable
package. It records the runs that SPEC-19 §4 states, and the memory, SQLite, store-backed read
and mixed-witness runs that exist today. An `existing` run names its test or tool files. A
`pending` run is one that §4 requires and no test runs yet. `node tools/check-vector-packages.mjs`
refuses a vector file with no entry, an entry that names a missing file, an existing run with no
test or tool file, and a pending run that names one.

## Package entries (SPEC-19 stage B)

Each package root and subpath has one entry module in the `src` root of its package.
`packageEntries` in `tools/package-boundary-scan.mjs` declares each one, with its key, package,
subpath and file. The records name an entry by its key (C-3).

| Entry key | File under `implementations/ts/packages/` | Subpath | Kind |
| --- | --- | --- | --- |
| `packages/algebra.ts` | `algebra/src/index.ts` | `.` | main |
| `packages/algebra-internal.ts` | `algebra/src/internal.ts` | `./internal` | internal |
| `packages/store.ts` | `store/src/index.ts` | `.` | main |
| `packages/store-internal.ts` | `store/src/internal.ts` | `./internal` | internal |
| `packages/store-driver.ts` | `store/src/driver.ts` | `./driver` | internal: the names that only the SQLite driver needs |
| `packages/store-sqlite.ts` | `store-sqlite/src/index.ts` | `.` | host: loads `better-sqlite3`, registers `sqlite:` |
| `packages/peer.ts` | `peer/src/index.ts` | `.` | main: `reactor`, `principal`, `federation` |
| `packages/peer-internal.ts` | `peer/src/internal.ts` | `./internal` | internal |
| `packages/peer-node.ts` | `peer/src/node.ts` | `./node` | host: the file adapter |
| `packages/peer-node-http.ts` | `peer/src/node-http.ts` | `./node/http` | host: `offerFor`, `pullFromUrl`, `servePeer` only |
| `packages/command.ts` | `command/src/index.ts` | `.` | main |

The graph check holds each entry to these rules:

- An entry, and each of the aggregate's three entry points, holds only
  `export { a, type B } from` declarations. It renames nothing, and it has no `export *`, no
  `export type` and no default.
- An entry forwards only modules of its own package. So the `command` entry cannot forward
  `reactor` (MR-22), and `reactor`, `principal` and `federation` names leave through `peer`.
- A module imports another package only through that package's entries, by package name
  (C-6). It never imports an entry of its own package, and never an entry by relative path.
- An entry that is not a host entry reaches no host module at runtime (PK-4).
- The aggregate's `.` (`implementations/ts/src/index.ts`) forwards the four main entries and
  `peer`'s `./node/http`, and it reaches no host module at runtime other than
  `federation/http.ts`. `./node` (`src/node.ts`) forwards `peer`'s `./node` entry, and
  `./store/sqlite` (`src/store-sqlite.ts`) forwards the `store-sqlite` entry (PK-10).

`node tools/check-package-entries.mjs` emits the build in memory and reads what it emits. The
values of a module are the names that its emitted `.js` exports. Its types are the names of its
emitted `.d.ts` that the TypeScript checker gives the type meaning. A class is in both. The
checker also follows each name to the module that defines it.

A module reaches another package only by `import { x, type Y } from`, by `export { x, type Y }
from`, or by the type `import("...").Name`, and only by the name of the declaration. The check
refuses every other form, also forms that TypeScript accepts, such as a namespace import or a
dynamic import. A type-only use needs the type meaning from the entry. Any other use needs every
meaning of the declaration.

[package-entries.json](../contracts/package-entries.json) lists the names of each entry, by the
owner of the defining module, in two parts. `public` holds the names that the aggregate
publishes. `internal` holds every name that a module of one package imports from a module of
another package and that the aggregate does not publish. `routes` gives the module that defines
each name, after the facade module when the entry exposes it through one. The check derives all
three and refuses a record that differs. It also refuses an entry export that is in neither
part, an entry export that another package defines, a
name in two entries, and an aggregate export that no entry carries.

[aggregate-surface.json](../contracts/aggregate-surface.json) pins the `package.json` export map
and freezes the names and meanings of the three entry points at `edca8e9`, the revision before
the split. The check refuses another map, a target that the build does not emit, and a surface
that differs. It compares the complete set of declared names of each target, and its values
and its types. It refuses a build that sets `stripInternal`, because it reads the forwarding
declarations and cannot see a stripped definition. `--surface` prints the surfaces of the emitted build.

The entry check does not compare value declarations. Two modules that each merge their own
`const` with one type-imported interface of the same name can pass as one binding. Stage C closes
this by construction, because a package imports only from another package's entry.


## The workspace (SPEC-19 stage C)

`implementations/ts` is an npm workspace. Its `package.json` is `@bombadil/rhizomatic`, the
aggregate, and also the workspace root. The tier packages are in `implementations/ts/packages/`.
[spec/19-packages.PROPOSAL.md](../spec/19-packages.PROPOSAL.md) §10.1 records the decisions
C-1 to C-20 that this section cites.

### Layout

| Package | Directory under `implementations/ts/` | Owners |
| --- | --- | --- |
| `@bombadil/rhizomatic-algebra` | `packages/algebra/` | `delta`, `syntax`, `schema`, `algebra`, `resolve-kernel`, `resolve`, `schema-load` |
| `@bombadil/rhizomatic-store` | `packages/store/` | `storage`, without the two SQLite files |
| `@bombadil/rhizomatic-store-sqlite` | `packages/store-sqlite/` | `storage/sqlite-store.ts`, `storage/sqlite-statements.ts` |
| `@bombadil/rhizomatic-peer` | `packages/peer/` | `reactor`, `principal`, `federation` |
| `@bombadil/rhizomatic-command` | `packages/command/` | `command-data`, `command`, `derivation` |
| `@bombadil/rhizomatic` | `.` (the workspace root) | the three files of `src/` |

- Each tier package has `package.json`, `tsconfig.build.json` and `src/`.
- An owner is a directory under its package's `src`: `packages/algebra/src/delta/`.
- The entry modules are in the `src` root of each package (see the table above).
- `test/`, `tools/` and `demo/` are not packages. They are one shared tree (C-9).
- [BOUNDARIES.json](../contracts/command/BOUNDARIES.json) is the record of which package owns
  which owner. The map in `tools/package-boundary-scan.mjs` turns it into physical paths.

### Imports

- Inside a package, a module imports by relative path: `./set.js`, `../delta/hash.js`.
- Across packages, a module imports by package name: `@bombadil/rhizomatic-algebra`, or a subpath
  such as `@bombadil/rhizomatic-store/internal` (C-6). A relative path that leaves the package
  is refused.
- A cross-package import is a named import, a named re-export or a qualified import type. Every
  other form is refused (C-7).
- A name that another package needs and that the aggregate does not publish goes in the providing
  package's `./internal` entry. `./internal` can change in any release (PK-13).
- Store's `./driver` entry holds the names that only `store-sqlite` needs (PK-8).
- The tier order and the owner rules of `BOUNDARIES.json` apply to every import (PK-2, PK-3).
- Each package declares, in its own `dependencies` or `peerDependencies`, the package of every
  bare specifier that its source names (C-19). The check reads imports, re-exports, inline
  `import("...")` types and literal dynamic imports. It skips Node built-ins. A subpath counts as
  its package: `@noble/hashes/blake3` needs `@noble/hashes`. The workspace root's
  `devDependencies` do not count.
- A package in `dependencies`, or a peer dependency that is not optional, may be imported in
  any form. A package that is only an optional peer dependency may appear only in a type-only
  form (`import type`, `export type`, an import of type-only names, or an inline import type),
  or as a load of the pinned loader of `hostModules` (C-18).
- Tests, tools and the demo may import any source file by relative path, such as
  `../packages/algebra/src/delta/set.js`.

### The `source` condition

Each subpath in a tier package's export map has three conditions, in this order: `source` (the
`.ts` file), `types` and `default` (the `dist` files). The gates read the `source` file, so they
run with no `dist` (C-4). CI deletes every `dist` before the TypeScript gates.

Every resolver must set the condition:

- `tsconfig.json` sets `customConditions: ["source"]`. A tool that makes its own TypeScript
  program sets the same option.
- `vitest.config.ts` sets it for the client and for SSR.
- Every Node or tsx process that loads TypeScript source gets `--conditions=source`, for example
  `tsx --conditions=source tools/gen-vectors.ts`.
- The esbuild command line gets `--conditions=source`. The esbuild JavaScript API gets
  `conditions: ["source"]`.

A launch without the condition reads `dist`, which can be stale or absent.
`tools/check-source-resolution.test.mjs` runs each resolver with no `dist` and fails if a tier
package resolves to `dist`.

`npm run build` deletes every `dist`, then builds algebra, store, store-sqlite, peer, command and
the aggregate, in that order (C-5, C-20). Each build reads the emitted declarations of the lower
packages.

### How to add

Each recipe ends green on `node tools/check-package-graph.mjs`,
`node tools/check-package-entries.mjs` and `node tools/command-inventory.mjs`, from the repository
root. When a record differs, `check-package-entries.mjs` prints the value that it expects.

**A source file.**

1. Put it in the owner directory of its package: `packages/<package>/src/<owner>/`. The map
   finds it. A file of an owner that belongs in another package needs a `package_files` override
   on the owner's card in `BOUNDARIES.json`.
2. `contracts/command/ts-exports.json` lists every export of every source file, not only the
   public ones. Run `node tools/command-inventory.mjs --adopt` to add the new rows.

**A public export.**

1. Export it from the package's `src/index.ts` (or the subpath file) with
   `export { name } from "./<owner>/<file>.js"`.
2. Forward it from the aggregate file that forwards that entry, by the entry's own package name
   and subpath:
   - a name of a main entry other than `store-sqlite`, or of `peer`'s `./node/http`, goes in `src/index.ts` (the
     aggregate's `.`), as `export { name } from "@bombadil/rhizomatic-<package>"` or
     `"@bombadil/rhizomatic-peer/node/http"`;
   - a name of `peer`'s `./node` goes in `src/node.ts` (`./node`), from
     `"@bombadil/rhizomatic-peer/node"`;
   - a name of `store-sqlite` goes in `src/store-sqlite.ts` (`./store/sqlite`), from
     `"@bombadil/rhizomatic-store-sqlite"`.
3. `contracts/aggregate-surface.json` holds PK-10's record of the aggregate's names. It started
   as the surface of `edca8e9`, and the check refuses any added or lost name. A new public name
   is a change to the public API, so it changes this record. Add the name to `values` or `types`
   (both for a class) of its subpath under `surfaces`.
   `node tools/check-package-entries.mjs --surface` prints the live surfaces. Add a sentence to
   the file's `rule` that names the added name, so that the record no longer claims to be only
   the surface of `edca8e9`.
4. In `contracts/package-entries.json`, under the entry's key, add the name to the `public` part
   (by the owner of the defining module, in `values` or `types`). Add a `routes` entry for the
   name. Its value names logical keys:
   - When the entry exports the name from the module that defines it, the value is that module:
     `"delta/vocab.ts"`.
   - When the entry exports the name from a facade module that re-exports it from the defining
     module, the value is the facade, then ` > `, then the defining module. The algebra entry
     exports `HVEntry` from `resolve/evidence.ts`, which re-exports it from `algebra/hview.ts`, so
     its route is `"resolve/evidence.ts > algebra/hview.ts"`.
5. Run `node tools/command-inventory.mjs --adopt`.
6. Record the change in `CHANGELOG.md`.

**An internal name.**

1. Export it from the providing package's `src/internal.ts`, or from `store/src/driver.ts` when
   only `store-sqlite` needs it.
2. Import it in the other package by `@bombadil/rhizomatic-<package>/internal` (or
   `@bombadil/rhizomatic-store/driver`). The check refuses an internal name that no other package
   imports.
3. In `contracts/package-entries.json`, under the internal entry's key, add the name to the
   `internal` part and add its `routes` entry, as for a public export.
4. Run `node tools/command-inventory.mjs --adopt`.

**A test file.**

1. Put it in `implementations/ts/test/`.
2. Add it to the `tests` map of `contracts/test-packages.json` with its bucket. When the bucket is
   wrong, `node tools/check-test-packages.mjs` names the bucket that the imports give.
3. A test that starts a process, bundles or loads a computed module also needs a `runtime`
   record, with a reason.

Run one bucket with `npm run test:package -- <bucket>` from `implementations/ts`. The buckets are
`algebra`, `store`, `store-sqlite`, `peer`, `command`, `aggregate` and `integration`.

### Publishing

Publishing is closed until stage E (C-14). `npm run release:*` and the publish step of
`release.yml` refuse to run. No tier package is on npm yet. Stage E publishes all six packages
together, at one version.

## The Rust workspace (SPEC-19 stage D)

`implementations/rust` is a Cargo workspace. Its `Cargo.toml` is the package `rhizomatic`, the
facade, and also the workspace root. [spec/19-packages.PROPOSAL.md](../spec/19-packages.PROPOSAL.md)
§10.3 records the decisions D-1 to D-15 that this section cites.
[tools/rust-command-boundaries.md](../tools/rust-command-boundaries.md) describes the checks.

### Crates

| Package | Manifest under `implementations/rust/` | Owners |
| --- | --- | --- |
| `rhizomatic-algebra` | `crates/algebra/Cargo.toml` | `delta`, `syntax`, `schema`, `algebra`, `resolve-kernel`, `resolve`, `schema-load` |
| `rhizomatic-store` | `crates/store/Cargo.toml` | `storage` |
| `rhizomatic-peer` | `crates/peer/Cargo.toml` | `reactor`, `principal`, `federation` |
| `rhizomatic-command` | `crates/command/Cargo.toml` | `command-data`, `command`, `derivation` |
| `rhizomatic` | `Cargo.toml` (the workspace root) | the facade: `src/lib.rs` and `src/wasm.rs` |

- A module of a tier crate is one file, `crates/<crate>/src/<module>.rs`. Its owner comes from
  the owner function of `examples/command_inventory.rs`. Its crate must be the `package` of that
  owner's card in [BOUNDARIES.json](../contracts/command/BOUNDARIES.json).
- `rustMap` in `tools/package-boundary-scan.mjs` gives each module its crate. The source-map
  check refuses a Rust source path in a tool, a workflow, `docs/process`, or a Rust test or
  example. The map, the shared read file and the check's own test are exempt (D-13).
- Each member manifest sets `publish = false` and `autotests = false`. It declares only lower
  crates as dependencies. `command` declares `algebra` and `peer`, not `store` (D-8).
- `[workspace.dependencies]` in the root manifest states each shared third-party version once.
  The profiles are in the root manifest only.
- `default-members` names every package, so a plain `cargo` command covers the workspace (D-3).
- The tests and examples belong to the facade. Outside line comments, a test, an example or a
  `tools/*.rs` file names no tier crate; it uses the facade paths (`rhizomatic::`).
- The feature `wrong-holders` belongs to `rhizomatic-peer`. The facade forwards it, and its tests
  turn it on (D-10).

### Imports

- A member file other than a crate root names a module of its own crate or of a lower crate as
  `crate::<module>`. It never names a tier crate (`rhizomatic_algebra`) (D-4).
- A member root (`crates/<crate>/src/lib.rs`) holds only `mod` declarations, private `use` lines
  and inner attributes. The `use` lines bring the modules of lower crates into the root, for
  example `use rhizomatic_algebra::{cbor, delta, hash, json_profile, set, types};` in `store`. The
  check refuses a lower module or item in that line that no file of the crate uses.
- The facade root re-exports each public module whole: `pub use rhizomatic_algebra::sign;`. It
  keeps the `#[doc(hidden)]` and `cfg` attributes of the member's `pub mod` line (D-5).
- A function that a higher crate needs and that the facade does not publish goes in the providing
  crate's `<tier>_internal` module. That module is a `#[doc(hidden)] pub mod`, and the facade does
  not re-export it (D-6).
- The tier order and the owner rules of `BOUNDARIES.json` apply to each use in a member file
  (PK-2, PK-3). The import rows of a crate root and the routes of `rustRoutes` have the
  exceptions that `tools/rust-command-boundaries.md` states.

### How to add a Rust module

The recipe ends green on `node tools/check-package-graph.mjs`,
`node --test tools/check-rust-source-map.test.mjs`, `node tools/check-rust-command-boundaries.mjs`
and `node tools/check-rust-workspace.mjs`, from the repository root.

1. Put the file in `crates/<crate>/src/<module>.rs`. The module name must be unique in the
   workspace.
2. Add the module to the list of its crate in `rustMap` (`tools/package-boundary-scan.mjs`).
   `tools/check-rust-source-map.test.mjs` pins the number of modules (79 today). Change that
   number by one.
3. Add `pub mod <module>;` (or `mod <module>;` for a private module) to the member root, with any
   `#[doc(hidden)]` or `cfg` attribute.
4. If the owner function of `examples/command_inventory.rs` does not know the module, add it
   there. A module with no owner is `unclassified`, and the generator refuses it.
5. If a file of a higher crate uses the module, add the module to the `use` line of that crate's
   root.
6. If the module is public, add `pub use rhizomatic_<crate>::<module>;` to the facade root
   (`src/lib.rs`) with the same attributes. A new facade path is a change to the facade.
7. Run `node tools/check-rust-command-boundaries.mjs --adopt`, with `--adopt-facade` too when the
   facade changed. One run must take both flags: the tool writes the inventory, then the facade
   record, and then checks both. `--adopt-facade` alone checks the old inventory and fails.
   `--adopt` adds the new rows to `contracts/command/rust-exports.json` with the generator's
   text. Write the classification and semantics of each new row by hand if that text is not
   true. A later `--adopt` keeps hand-written text. Review the diff of
   `contracts/command/rust-facade.json`.
8. A function for a higher crate goes in `<tier>_internal` and in
   `contracts/command/rust-internal.json`, with the owners that may import it. `--adopt` never
   writes that record.

**A Rust test.** Put it in `implementations/rust/tests/` and add a `mod <file>;` line to
`tests/witness.rs` (AGENTS.md, "Build size"). A unit test stays in its module file.

### Publishing

No Rust package is published. Every package sets `publish = false`. Stage E decides whether the
crates go to crates.io (§10.2).

## Command profile boundaries

Command descriptions belong to `command-data`, which depends only on `delta`; pure reading does not grant execution authority. `command` composes declared semantic owners and explicit host capabilities. Complete definition closure belongs to `schema`, exact signed definition parsing to `schema-load`, reading variable substitution to `syntax`, canonical View decoding to `resolve-kernel`, and coherent durable source capture to `federation`.

The checked owner cards are [BOUNDARIES.json](../contracts/command/BOUNDARIES.json). Compiler/syn inventories include public types and member interfaces, with semantic contracts from [API.json](../contracts/command/API.json). TS and Rust gates reject undeclared owner edges, unresolved source forms and direct hidden host observations; exact file/network/native host adapters are separately declared. This is a direct source-boundary check, not a proof of transitive purity.

Executable composition currently has four ports; execution remains an explicitly unsplit region. Full HView interchange, portable reactor lifecycle and derivation installation remain deferred. The [tower specification](../contracts/command/TOWERS.json) records these limits, while CI retains exercised stage edges and artifacts.
