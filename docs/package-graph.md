# vNext TypeScript package graph

This is the first artifact of the vNext restructure. It records the actual import graph before
source moves and the acyclic package graph that the moves must satisfy. Package names describe
source boundaries inside the existing `@bombadil/rhizomatic` npm distribution; the aggregate
`src/index.ts` remains the public entry point. Root module files remain as compatibility
re-exports for existing source imports; internal packages import one another directly.

Run `node tools/check-package-graph.mjs --report` to print every local import with its runtime or
type classification. The checker parses TypeScript import and export declarations, resolves local
`.js` specifiers to source files, rejects unresolved local imports, and checks all package edges
including edges needed by emitted declarations. The check runs in the TypeScript green gate.

## Baseline at `50675e9`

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
`storage/fetch-cache.ts`; in Rust the read is `src/store_read.rs` (owner `reactor`) and the cache
is the `ScopeSource` of `src/store.rs` (owner `storage`). The memory `Reactor` itself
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
`storage/sqlite-statements.ts` belong to `store-sqlite` and keep the `storage` owner. The
source-root files belong to the aggregate.

```text
algebra (1) < store, store-sqlite (2) < peer (3) < command (4) < aggregate
```

The graph check refuses a card with no package, a file with two, and an override that matches no
file or is not an exact path under `src`. A fixture tree that holds only some files passes
`--partial-source` with `--source`; then an override for a file that it does not hold is not
refused. A file may import its own package and lower tiers. The driver `store-sqlite` may also
import `store`. The owner rules above still apply to every import.

The check reads only `.ts` files that are not `.d.ts`, and it refuses any other file under `src`.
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

Each package root and subpath has one entry module under `src/packages/`. `packageEntries` in
`tools/package-boundary-scan.mjs` declares each one, with its package and subpath:

| Entry module | Package | Subpath | Kind |
| --- | --- | --- | --- |
| `packages/algebra.ts` | `algebra` | `.` | main |
| `packages/store.ts` | `store` | `.` | main |
| `packages/store-driver.ts` | `store` | `./driver` | the helpers that only the SQLite driver needs |
| `packages/store-sqlite.ts` | `store-sqlite` | `.` | host: loads `better-sqlite3`, registers `sqlite:` |
| `packages/peer.ts` | `peer` | `.` | main: `reactor`, `principal`, `federation` |
| `packages/peer-node.ts` | `peer` | `./node` | host: the file adapter |
| `packages/peer-node-http.ts` | `peer` | `./node/http` | host: `offerFor`, `pullFromUrl`, `servePeer` only |
| `packages/command.ts` | `command` | `.` | main |

The graph check holds each entry to these rules:

- An entry, and each of the aggregate's three entry points, holds only
  `export { a, type B } from` declarations. It renames nothing, and it has no `export *`, no
  `export type` and no default.
- An entry forwards only modules of its own package. So the `command` entry cannot forward
  `reactor` (MR-22), and `reactor`, `principal` and `federation` names leave through `peer`.
- No source module imports an entry, at the source root or in an owner. Only the aggregate's
  three entry points do.
- An entry that is not a host entry reaches no host module at runtime (PK-4).
- The aggregate's `.` (`src/index.ts`) forwards the four main entries and `peer`'s `./node/http`,
  and it reaches no host module at runtime other than `federation/http.ts`. `./node`
  (`src/node.ts`) forwards `peer`'s `./node` entry, and `./store/sqlite` (`src/store-sqlite.ts`)
  forwards the `store-sqlite` entry (PK-10).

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
publishes. `needed` holds every name that a module of one package imports from a module of
another package and that the aggregate does not publish. The check derives both parts and
refuses a record that differs. It also refuses an entry export that another package defines, a
name in two entries, and an aggregate export that no entry carries.

[aggregate-surface.json](../contracts/aggregate-surface.json) pins the `package.json` export map
and freezes the names and meanings of the three entry points at `edca8e9`, the revision before
the split. The check refuses another map, a target that the build does not emit, and a surface
that differs. It compares the complete set of declared names of each target, and its values
and its types. It refuses a build that sets `stripInternal`, because it reads the forwarding
declarations and cannot see a stripped definition. `--surface` prints the surfaces of the emitted build.

The entry check does not compare value declarations. Two modules that each merge their own
`const` with one type-imported interface of the same name can pass as one binding. Stage C closes
this by construction, because a package then imports only from another package's entry.


## Command profile boundaries

Command descriptions belong to `command-data`, which depends only on `delta`; pure reading does not grant execution authority. `command` composes declared semantic owners and explicit host capabilities. Complete definition closure belongs to `schema`, exact signed definition parsing to `schema-load`, reading variable substitution to `syntax`, canonical View decoding to `resolve-kernel`, and coherent durable source capture to `federation`.

The checked owner cards are [BOUNDARIES.json](../contracts/command/BOUNDARIES.json). Compiler/syn inventories include public types and member interfaces, with semantic contracts from [API.json](../contracts/command/API.json). TS and Rust gates reject undeclared owner edges, unresolved source forms and direct hidden host observations; exact file/network/native host adapters are separately declared. This is a direct source-boundary check, not a proof of transitive purity.

Executable composition currently has four ports; execution remains an explicitly unsplit region. Full HView interchange, portable reactor lifecycle and derivation installation remain deferred. The [tower specification](../contracts/command/TOWERS.json) records these limits, while CI retains exercised stage edges and artifacts.
