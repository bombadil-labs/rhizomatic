# SPEC-19 stage C: build plan

Status: PLAN. It says how stage C of [SPEC-19](19-packages.PROPOSAL.md) is built. It decides the
points that the proposal left open. It is deleted when stage C has landed, and its decisions move
into the proposal's decision record.

Stage C moves the TypeScript source into one directory per package, in an npm workspace. No
behavior changes. No vector changes. The aggregate's frozen surface
(`contracts/aggregate-surface.json`) does not change.

## 1. Facts that shape the plan (main `0ebf536`)

- 316 import statements in 55 source files cross a package boundary today, all by relative path.
- 106 test files, 38 generator and tool files and 4 demo files import production code by deep
  relative source paths. 44 test files use 68 names that no entry module carries.
- 29 one-line forwarding files in the source root (`src/set.ts` and the like) serve 230 of those
  imports. The package's export map does not expose them to a consumer.
- Every gate runs on source today: tests, tools, the docs bundles and the entry check. Five CI
  jobs install with `--ignore-scripts`, so no `dist` exists in them.
- `contracts/command/ts-exports.json` holds 17,382 path strings. A tool regenerates all of them.
- 60 names cross a package boundary and are not public (`needed` in
  `contracts/package-entries.json`).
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

**C-3. Owner-relative keys do not change.** A record that names a file relative to the old `src`
(`hostModules`, `package_files`, the ids in `ts-exports.json`) keeps the same key:
`storage/sqlite-store.ts`. One map in `tools/package-boundary-scan.mjs` gives each package its
source root. Every tool finds a file through that map.

**C-4. Gates resolve package names to source.** Each tier package's export map gives every
subpath three conditions, in this order: `source` (the `.ts` file), `types` and `default` (the
`dist` files). The type-check, vitest, tsx and esbuild runs set the `source` condition. So no
gate needs a build, and the `--ignore-scripts` jobs keep working. Only `npm run build` and a
release read `dist`. The aggregate's export map is frozen and gains no condition; its three
entry files import the tier packages by name, and those names resolve by `source` in the gates.

**C-5. Build.** `npm run build` builds the five packages in tier order and then the aggregate,
each with its own `tsconfig.build.json` (`rootDir: src`, `outDir: dist`), without the `source`
condition, so that each build reads the lower packages' emitted declarations. Project references
are not used. One root `tsconfig.json` type-checks the whole workspace with `source`.

**C-6. Cross-package imports use package names.** After the move, a production module reaches
another package only as `@bombadil/rhizomatic-<name>` or one of its subpaths. A relative path
that leaves its own package directory is refused by the graph check. Inside a package, relative
paths stay.

**C-7. The 60 needed names ship under `./internal`.** Each package that has needed names gets one
more subpath, `./internal`, with this promise and no other: it exists for the packages of this
repository, and it can change in any release. The store keeps `./driver` for the names that only
the SQLite driver uses (SPEC-19 PK-8). A name is in exactly one entry of its package. A public
name is never in `./internal`. `contracts/package-entries.json` renames `needed` to `internal`.

The leaked helpers that the survey found (the `delta/own.ts` normalizers, `compareUtf8`,
`bytesToHex`, the vector-format types that `reactor/views-conformance.ts` takes from the store,
and two re-exports that pass a name through a second owner) are the input of the first PK-12
review. Stage C moves them as they are. It promotes none and relocates none.

**C-8. The root forwarding files are deleted.** Tests, tools and the demo import the defining
module by its new relative path (`../packages/algebra/src/delta/set.js`). Their rows leave
`ts-exports.json`. No consumer can reach them, so no published name changes.

**C-9. Tests stay in one tree and may import source by path.** `implementations/ts/test/`,
`tools/` and `demo/` are not packages. They may import any package's source by relative path, and
they may import the 68 test-only names that way. The graph check does not scan them, as today.

**C-10. Test selection is data.** `contracts/test-packages.json` gives each test file one
bucket: `algebra`, `store`, `store-sqlite`, `peer`, `command`, `aggregate` or `integration`. The
rule: the lowest package P such that P and its permitted lower tiers contain every package that
the test reaches, through its support files too. A test that imports an aggregate entry is
`aggregate`. A test with no single P is `integration`. A test with no static import of source is
listed by hand with a reason. A check derives the buckets from the imports and refuses a record
that differs. `npm run test:package -- <bucket>` runs one bucket. CI runs each bucket as a step
and the whole tree as today.

**C-11. The vector record follows the truth.** Where a run in `contracts/vector-packages.json`
names program `store` and its test file reaches `peer` or the SQLite driver, the run's program
becomes `integration`, and its `uses` says what it takes from the higher package. The survey
found two: `store-follow` and `store-digest`. The builder checks every existing run the same way.

**C-12. The native module.** `better-sqlite3` is an optional peer dependency of
`@bombadil/rhizomatic-store-sqlite` and stays an optional peer dependency of the aggregate. It is
a development dependency of the workspace root.

**C-13. The checks after the move.**

- The graph check scans every package source root and the aggregate's three files. The owner of
  a file is the directory under its package's `src`. For an import of a package name, the check
  reads `contracts/package-entries.json` to find the owner that defines each imported name, and
  it applies PK-2 and the owner routes (PK-3) to that owner. So `command` importing a `reactor`
  name from `@bombadil/rhizomatic-peer` is still refused, as SPEC-16 MR-22 requires.
- The entry check keeps: the form rule for entry modules, the record of each entry's names with
  their owner and meanings, the rule that a name is in one entry, the PK-4 reach rule, and the
  aggregate freeze. It drops the derivation of needed names and the list of allowed cross-package
  import forms. The compiler and the export maps now enforce both: a module can import only what
  an entry exports.
- PK-4's reach rule and the load of the aggregate without `better-sqlite3` run on source. A
  check of the built artifacts belongs to stage E, on packed tarballs.

**C-14. No release between C and E.** The release command refuses to run while the workspace has
packages that it cannot yet version and publish together. Stage E removes the refusal.

**C-15. The two Rust tests** that read `storage/store.ts` take its path from one constant, which
stage C points at `packages/store/src/storage/store.ts`.

## 3. Amendments to the proposal, in the same pull request as this plan

- PK-4, last sentence: "The check follows imports from each entry point in source and loads the
  aggregate without `better-sqlite3` installed. Stage E repeats both on the packed artifacts."
- §3.1, source-root files: "`src/index.ts`, `src/node.ts` and `src/store-sqlite.ts` belong to the
  aggregate. Stage C deletes the one-line forwarding files."
- §5.1, PK-8: "optional dependency" becomes "optional peer dependency".
- New **PK-13**: "A name that one package needs from another and that is not public ships under
  the providing package's `./internal` subpath. That subpath is for the packages of this
  repository. It carries no stability promise."
- §8, row C: add "The aggregate is the workspace root. Gates resolve package names to source
  through a `source` export condition. No release runs between stage C and stage E."

## 4. The stack

Four pull requests. Each is green alone: `npm run check`, `node tools/precheck.mjs`, CI.

| PR | Content | Review |
|---|---|---|
| C1 | Preparation with no move: the source-root map of C-3 with every package still at `src`; every tool, the two Rust tests and the fingerprint tools read through it; `contracts/test-packages.json`, its check and `test:package` (C-10); the vector record fixes (C-11); the lint and ignore rules for nested `dist`. | Full review. |
| C2 | The move, mechanical: `git mv` each owner to its package directory; rewrite import specifiers, still as relative paths; delete the forwarding files (C-8); point the map, the entry records and the Rust constant at the new roots; regenerate `ts-exports.json` and the three docs bundles. | Review by evidence: a script proves that every moved file differs from its old version only in import specifiers, and that the regenerated records differ only in paths and in the removed forwarding rows. |
| C3 | The workspace: package manifests, the `workspaces` field, the lockfile, the `source` condition (C-4), the build order (C-5); cross-package specifiers become package names (C-6); the `./internal` subpaths (C-7); the checks of C-13; the release refusal (C-14). | Full review. The reviewer also packs each package and installs the tarballs in an empty directory. |
| C4 | Documents: `docs/package-graph.md`, `implementations/ts/CLAUDE.md`, `docs/process/agent-rules.md`, AGENTS.md "Repo layout" and "Commands". This plan is deleted and its decisions go to the proposal's record. | Read. |

C2 cannot be divided: the move, the specifier rewrite and the regenerated records must land
together, or the gates fail.

## 5. What stage C does not do

- It does not publish. Stage E does.
- It does not touch Rust beyond the path constant. Stage D does.
- It does not move a file to another owner, promote a needed name, or remove one.
- It does not add the algebra-only run of the anchored cases. That run stays `pending` in the
  vector record and gets its own small pull request.
- It does not change the consumer trial: the trial runs after C3, on tarballs.

## 6. Risks

- C2 conflicts with every open branch that touches TypeScript source. No such branch is open.
- The `source` condition is a second way to resolve a package. A gate that forgets to set it
  reads `dist`, which may be stale or absent. C3 adds one test that fails when a gate run resolves
  a tier package to `dist`.
- npm links workspace packages into `node_modules`. A tool that copies the source tree and links
  `node_modules` (the inventory test) would then read the real packages, not its copy. C1 finds
  each such tool and gives it the source-root map instead.
- The docs bundles change bytes once, because their path comments change.
