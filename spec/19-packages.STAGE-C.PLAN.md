# SPEC-19 stage C: build plan

Status: PLAN. It says how stage C of [SPEC-19](19-packages.PROPOSAL.md) is built. It decides the
points that the proposal left open. It is deleted when stage C has landed, and its decisions move
into the proposal's decision record.

Stage C moves the TypeScript source into one directory per package, in an npm workspace. No
behavior changes. No vector changes. The aggregate's three package-name entries keep their export
map and their frozen names (`contracts/aggregate-surface.json`).

## 1. Facts that shape the plan (main `0ebf536`)

- The 55 owner files contain 316 cross-package module references: 311 import declarations, three
  re-exports and two inline import types. The aggregate adds 36 re-exports.
- Direct imports of production source occur in 101 test files, 11 test-support files, 38 tool
  files and four demo files.
- Across those trees, 238 import declarations and one inline import type target the 29
  compatibility forwarding files in the source root (`src/set.ts` and the like).
- Tests use 68 names that no package entry carries. Some of them also have tool consumers.
- Runtime tests and bundles start from source. The entry check inspects an in-memory build.
- Five CI jobs install with scripts disabled.
- `contracts/command/ts-exports.json` holds 17,382 path strings. A tool regenerates all of them.
  480 rows have their source in the 29 forwarding files.
- 60 names cross a package boundary and are not public (`needed` in
  `contracts/package-entries.json`): 44 general names and 16 that only the SQLite driver uses.
- CI runs on Ubuntu only.

## 2. Decisions

**C-1. The aggregate is the workspace root.** `implementations/ts/package.json` stays
`@bombadil/rhizomatic` and gains `"workspaces": ["packages/*"]`. The install root, the lockfile
path, the CI commands and `release.yml` keep their paths.

**C-2. Layout.** Each package is `implementations/ts/packages/<name>/` with `package.json`,
`tsconfig.build.json` and `src/`. An owner keeps its directory name:
`packages/algebra/src/delta/…`, `packages/peer/src/reactor/…`. The two SQLite files move to
`packages/store-sqlite/src/storage/`. A package's entry modules are in its `src/` root:
`index.ts`, and one file per subpath (`internal.ts`, `driver.ts`, `node.ts`, `node-http.ts`).
The aggregate keeps `src/index.ts`, `src/node.ts` and `src/store-sqlite.ts` only.

**C-3. Logical keys do not change, and each maps to one file.** A record that names a file
relative to the old `src` keeps the same key: `storage/sqlite-store.ts` in `hostModules` and
`package_files`, and the ids in `ts-exports.json`. One map in `tools/package-boundary-scan.mjs`
gives each logical key exactly one package and one physical path. A check proves the reverse:
each physical source file has one key.

- The present entry keys stay: `packages/algebra.ts` and the other seven, and the three aggregate
  keys. A new internal entry has the key `packages/<name>-internal.ts`.
- The check compares each file's physical package with its PK-1 card and file override.
- The physical `source` and `definition` paths in the inventory, and the paths in both ownership
  manifests (`contracts/command/BOUNDARIES.json`, `contracts/materialization/BOUNDARIES.json`),
  are updated.
- Both Rust tests that read `storage/store.ts` use one shared path, and a check proves that it is
  the file that the map names.

**C-4. Gates resolve package names to source.** Each tier package's export map gives every
subpath three conditions, in this order: `source` (the `.ts` file), `types` and `default` (the
`dist` files). The aggregate's export map is frozen and gains no condition. Source gates enter
the aggregate through its source files. Every resolver sets the condition:

- every TypeScript program that analyses source uses `customConditions: ["source"]`;
- vitest sets the client conditions and the SSR conditions, and keeps the workspace packages in
  its transform pipeline;
- every Node or tsx child process gets `--conditions=source`;
- every esbuild call, by API or by command line, gets the `source` condition.

One test runs each resolver with every workspace `dist` absent, and fails if a tier package
resolves to `dist`.

The five jobs that install with scripts disabled run their assigned gates with no workspace
`dist`. The tests that open a SQLite database run after a normal install, because the native
driver has an install script.

**C-5. Build.** `npm run build` builds algebra, store, store-sqlite, peer, command and then the
aggregate. Each uses its own `tsconfig.build.json` (`rootDir: src`, `outDir: dist`) with
`customConditions: []`, so that each build reads the emitted declarations of the lower packages.
Project references are not used.

The entry check emits those six build configurations in memory, in that order. Its compiler host
serves the declarations that an earlier build emitted to the later builds. A separate source
program supplies the provenance of each binding across all six roots. The check refuses compiler
diagnostics and a missing frozen target.

**C-6. Cross-package imports use package names.** After the move, a production module reaches
another package only as `@bombadil/rhizomatic-<name>` or one of its subpaths. The graph check
refuses a relative path that leaves its own package directory. Inside a package, relative paths
stay.

**C-7. The needed names ship under `./internal` and `./driver`.** Of the 60 needed names, algebra
exposes 30, store 12 and peer 2 through `./internal`. Store exposes the other 16 through
`./driver`, for store-sqlite alone (SPEC-19 PK-8). A facade binding that C-13 adds is recorded
apart from these. `contracts/package-entries.json` renames `needed` to `internal`.

- `./internal` makes one promise: it can change in any release. npm lets anyone import an
  exported subpath, so this is a statement about stability and not a control on access.
- A name is in exactly one entry of its package. A public name is never in `./internal`.
- The check compares each internal binding with its actual cross-package uses, as it does today.
- A module reaches another package through a named import, a named re-export, or a qualified
  import type, whose routes the scanner verifies. The check refuses every other cross-package
  form until the scanner can enforce PK-3 for it.

The leaked helpers that the survey found are the input of the first PK-12 review: the
`delta/own.ts` normalizers, `compareUtf8`, `bytesToHex`, the vector-format types that
`reactor/views-conformance.ts` takes from the store, and two names that pass through a second
owner. Stage C moves them as they are. It promotes none and relocates none.

**C-8. The compatibility forwarding files are deleted.** Tests, tools and the demo import the
defining module by its new relative path (`../packages/algebra/src/delta/set.js`). The
inventory changes in two steps, and the evidence script refuses any other lost id:

- In commit 1 of C2, only the 480 rows whose source is one of the 29 forwarding files disappear.
- In commit 2, the 101 ids of the 44 names that move to `./internal`, members included, change
  their entry key to the `-internal` key: 34 in algebra, 65 in store and two in peer. The script
  pairs each old id with its new id and proves that each pair names the same binding or member.
- The facade rows that C-13 adds are listed apart.

The three package-name entries keep their export map and their frozen names. One thing changes
for a consumer: the installed source and build paths. A consumer that loads an installed file by
its filesystem path, around the export map, loses the 29 files. The changelog records that
change and its migration before any release. Each tier tarball includes the sources that its
declaration maps and JavaScript maps name.

**C-9. Tests stay in one tree and may import source by path.** `implementations/ts/test/`,
`tools/` and `demo/` are not packages. They may import any package's source by relative path, and
they may import the 68 test-only names that way. The graph check does not scan them, as today.

**C-10. Test selection is data.** `contracts/test-packages.json` gives each `*.test.ts` file one
executable bucket: `algebra`, `store`, `store-sqlite`, `peer`, `command`, `aggregate` or
`integration`.

- A subprocess entry, a bundle input or a computed load is a recorded runtime input, with a
  reason, even when the test also has static imports.
- For each test, support, tool or demo file, and for each recorded runtime input, the rule counts
  the first production module or entry that it reaches. During C1 it follows a compatibility
  forwarding file to its target, and then it stops.
- Each of the three aggregate entries counts as `aggregate`. The rule does not follow an
  aggregate entry into the packages that it forwards.
- If the counted packages include both `peer` and `store-sqlite`, the bucket is `integration`.
  Otherwise the bucket is the counted package that covers all the others.
- Two fixed points: `package-entries.test.ts` is `aggregate`, and `sqlite-store.test.ts` is
  `integration`.

A check derives the buckets from the imports and refuses a record that differs.
`npm run test:package -- <bucket>` runs one bucket. CI runs each bucket as a step, and the whole
tree as today.

**C-11. The vector record states the bucket of each TypeScript run.** Each TypeScript run in
`contracts/vector-packages.json` records the bucket of its test file from C-10. Its accountable
package and its backend do not change. A run with `witness: "each"` is divided when the two
witnesses use different programs. Rust's memory digest run stays in `store`.

**C-12. Manifests.** Each tier manifest declares `type: module`. Each package declares every
direct runtime and declaration dependency that it uses; algebra declares both Noble packages.
Sibling dependencies name the exact common version (PK-5). `better-sqlite3` is an optional peer
dependency of `@bombadil/rhizomatic-store-sqlite` and stays an optional peer dependency of the
aggregate. It is a development dependency of the workspace root.

**C-13. The checks after the move.**

- **The graph check** scans every package source root and the aggregate's three files. The owner
  of a file is the directory under its package's `src`.
- **Routes.** The entry record holds, for each binding, the module that defines it and the module
  through which the entry exposes it. The graph check tests PK-2 against the target package. It
  tests PK-3 against the actual forwarding route, and it verifies every hop.
  - `command` keeps its present routes: the control bindings through
    `federation/materialization-control.ts`, and the evidence bindings through
    `resolve/evidence.ts`.
  - The storage-owned compare-and-set type gets a federation-owned type alias for `command`,
    under `peer`'s `./internal`. Its original public name stays in `store`.
  - `HView` has two callers with two routes: `command` reaches it through `resolve`, and
    `derivation` reaches it through `algebra`. The public `HView` stays exported through
    `algebra/hview.ts`. `resolve/evidence.ts` defines `EvidenceHView` as a type alias of `HView`,
    and algebra's `./internal` exports that alias for `command`. It is recorded as an additional
    facade binding. A test proves both legal imports and both refused routes.
  - For each route, one test proves that the facade import passes and that the direct import is
    refused.
- **PK-4.** The reach rule follows the runtime entry and all its runtime re-exports, in source.
  The aggregate loads without `better-sqlite3`, in source. Stage E repeats both on packed
  tarballs.
- **The entry check** keeps the form rule for entry modules, the record of each entry's names,
  the rule that a name is in one entry, the check of internal bindings against their uses (C-7),
  and the aggregate freeze.

**C-14. No release between C and E.** Both the local release command and the publish step of
`release.yml` refuse to run. Stage E removes the two refusals.

**C-15. Towers and copied fixtures.**

- A disposable fixture copies the manifests, the configurations, the source roots and the
  scanner. It links each workspace name to the fixture's own package directory. It shares only
  third-party dependencies. One test proves that a mutation in the fixture is visible through a
  package-name import.
- The command tower accepts a workspace link only when its real target is the declared package of
  this checkout. It keeps refusing every unknown link.
- The towers fingerprint package-qualified source paths, the manifests and the resolver
  configuration. The M1 to M3 towers and the M4 replay use the same ordered inputs.

## 3. Amendments to the proposal, in the same pull request as this plan

- PK-4, last sentence: the check follows imports from each entry point in source and loads the
  aggregate without `better-sqlite3`; stage E repeats both on the packed artifacts.
- §3.1, source-root files: the three aggregate entry files stay; stage C deletes the forwarding
  files.
- §5.1, PK-8: "optional dependency" becomes "optional peer dependency".
- New **PK-13**: the `./internal` subpath and its one promise.
- §8, row C: the aggregate is the workspace root; gates resolve to source; no release runs
  between stage C and stage E.

## 4. The stack

Three pull requests. Each is green alone: a normal `npm ci`, `npm run check`,
`node tools/precheck.mjs`, CI.

| PR | Content | Review |
|---|---|---|
| C1 | Preparation with no move. The map of C-3 with every package still at `src`; every tool, the two Rust tests and the fingerprint tools read through it. `contracts/test-packages.json`, its check and `test:package` (C-10). The vector record (C-11). The fixture and tower rules of C-15, as far as they hold before the move. The lint and ignore rules for nested `dist`. | Full review. |
| C2 | The move and the workspace, as two commits that are reviewed apart and merged together. **Commit 1, the move:** `git mv` each owner to its package directory; delete the forwarding files (C-8); rewrite imports; update the source reads, the computed import paths, the subprocess entry points, the browser metafile paths and both ownership manifests. **Commit 2, the workspace:** manifests, the `workspaces` field, the lockfile, the `source` condition (C-4), the ordered build (C-5), package-name imports (C-6), `./internal` (C-7), the checks of C-13, the release refusals (C-14). The inventory and all three docs bundles are regenerated at the merge head. | Commit 1 by the evidence below. Commit 2 by a full review. The gates run at the merge head only. |
| C3 | Documents: `docs/package-graph.md`, `implementations/ts/CLAUDE.md`, `docs/process/agent-rules.md`, AGENTS.md "Repo layout" and "Commands", the changelog entry of C-8. This plan is deleted and its decisions go to the proposal's record. | Read. |

Commit 1 alone does not build: its relative imports leave `rootDir`. That is why the move and the
workspace merge as one pull request.

**The evidence for commit 1.** A script, kept in the pull request, checks:

- a one-to-one move map: each old file to one new file;
- every moved production file is equal to its old version outside the parsed spans of its module
  specifiers;
- each old edge and its new edge resolve to the same mapped target, the same binding, the same
  type or value meaning and the same facade route; an import of a deleted forwarding file is
  expanded to that file's original target;
- the inventory rows are equal by stable id after the physical paths are translated; the script
  lists the deleted forwarding ids, and a person reviews every other difference.

Edits to a checker, a fixture or a configuration are reviewed apart from the move.

**The tarball trial, in the review of C2.** Build and pack all six packages, the workspace root
included. Check the dependency closure from each package. In an empty consumer directory, compile
against the installed declarations and run the package-name imports with the default conditions.
Run both SQLite import orders, and the aggregate root with the native module absent.

## 5. What stage C does not do

- It does not publish. Stage E does.
- It does not touch Rust beyond the shared path. Stage D does.
- It does not move a file to another owner, promote a needed name, or remove one.
- It does not add the algebra-only run of the anchored cases. That run stays `pending` in the
  vector record and gets its own small pull request.

## 6. Risks

- C2 conflicts with every open branch that touches TypeScript source. No such branch is open.
- The `source` condition is a second way to resolve a package. A gate that does not set it reads
  `dist`, which may be stale or absent. C-4's test covers each resolver.
- The docs bundles change in their bodies, not only in their path comments, because imports
  become package entries. CI compares their bytes, so they are regenerated at the merge head.
