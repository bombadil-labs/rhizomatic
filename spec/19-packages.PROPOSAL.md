# SPEC-19 proposal: tier packages

Status: PROPOSAL. Decided in outline by Myk on 2026-11-29 (§10). No behavior changes. No vector
changes. Stages A, B and C are done (§8). §10.1 records the stage C decisions, and §10.2 lists
what stage C owes to stage E.

## 1. Purpose

Rhizomatic ships today as one npm package and one Rust crate. That one unit holds four different
things: a pure data format, a durable store, a peer, and a command surface. A consumer that needs
the format must take all four. A consumer that supplies its own database or its own network
binding cannot see which part it must implement.

This proposal divides the implementations into **tier packages** in this one repository. Each
package has a stated set of source owners, a stated set of spec sections and vectors that it must
pass, and at most a few stated **connection points** where code from outside this repository
plugs in.

The spec, the vectors and the conformance levels do not change. A witness that passes today
passes after the split.

## 2. Words

Each word has one meaning in this document and in the packages.

| Word | Meaning |
|---|---|
| peer | The SPEC-6 term: a bounded delta set with a key pair, an admission rule, an offered lens and arrival records. |
| host | A process that serves one or more peers. |
| owner | One of the 14 source owners in `contracts/command/BOUNDARIES.json` (`delta`, `syntax`, ..., `command`). The older text calls these "internal packages". |
| tier | A level in the order of §3. A tier may import only from lower tiers. |
| package | One installable unit: an npm package, and later a Rust crate. A tier has one main package. A tier may have driver or transport packages beside it. |
| connection point | An interface of a tier that code outside the tier implements. |
| driver | An implementation of the store interface over one database. |
| transport | Code that lets a peer exchange deltas with a remote peer over one network protocol. |
| aggregate | The existing package, now `rhizomatic` (§10.4). After the split it re-exports the tier packages. |

"Container" and "home" are Loam words for peers that Loam hosts. They do not appear in this
repository. The `peer` package holds the code for a peer. The package is not a peer.

## 3. The tiers

| Tier | npm package | Owners | May import |
|---|---|---|---|
| 1 | `rhizomatic-algebra` | `delta`, `syntax`, `schema`, `algebra`, `resolve-kernel`, `resolve`, `schema-load` | nothing in this repository |
| 2 | `rhizomatic-store` | `storage`, without the SQLite files | tier 1 |
| 2, driver | `rhizomatic-store-sqlite` | `storage/sqlite-store.ts`, `storage/sqlite-statements.ts` | tiers 1 and 2 |
| 3 | `rhizomatic-peer` | `reactor`, `principal`, `federation` | tiers 1 and 2 |
| 4 | `rhizomatic-command` | `command-data`, `command`, `derivation` | tiers 1, 2 and 3 |
| above | `rhizomatic` (aggregate) | the source-root files | all |

The owner graph in `BOUNDARIES.json` already obeys this order. Every `allowed_dependencies` entry
of an owner names an owner in the same tier or a lower tier.

**PK-1.** Each production source file belongs to exactly one package. The assignment is data:
each card in `contracts/command/BOUNDARIES.json` declares its default `package`, and may declare
exact file overrides. The `storage` card assigns `sqlite-store.ts` and `sqlite-statements.ts` to
`store-sqlite`. Both files keep the `storage` owner and its dependency rules. The check refuses a
file with no package, a file with two, and an override that matches no file. The table above is
the first value of that data.

**PK-2.** A source file may import from its own package and from packages in lower tiers. It may
not import from another package in the same tier or from a higher tier. One exception: a driver
or a transport may import its own tier's main package. `tools/check-package-graph.mjs` enforces
this rule beside the owner rules that it enforces today.

**PK-3.** The owner rules stay, inside a package and across packages. The split adds a rule. It
removes none. The check tests two things for each import: the package edge (PK-2) and the owner
route (`allowed_dependencies`, named facades included). `command` may reach `federation` in
`peer`. A direct import of `reactor` by `command` through the `peer` entry point is refused, as
SPEC-16 MR-22 requires today. The check scans every workspace source root and resolves package
names and subpaths for runtime, type-only and re-export edges (C-13).

**PK-4.** The four main tier entry points load without evaluating a declared host module
(`hostModules` in `tools/package-boundary-scan.mjs`). An entry point may accept a callback from
the host and call it through a declared interface. The `peer` package exposes its Node bindings
under `./node`. It also exposes `./node/http`, which forwards only `offerFor`, `pullFromUrl` and
`servePeer` from `federation/http.ts`, so that a browser build of the aggregate never reaches a
file adapter. The SQLite driver's entry point is a host entry: it loads the native module and
registers `sqlite:` on import. The check follows imports from each entry point in source, and it
loads the aggregate without `better-sqlite3` installed. Stage E repeats both on the packed
artifacts.

**PK-5.** The six npm packages (five and the aggregate) carry one version number and release
together. Each dependency between them, the driver's on `store` included, names that exact
version. The Cargo crates use the same names without the npm scope and stay `publish = false`.

### 3.1 Placements that need a statement

- **Packs** (SPEC-8 §3, `storage/pack.ts`, `vectors/l0-pack`) belong to `store`. A pack is a
  stored form of a delta set. `l0-pack` keeps its name. Conformance level 0 still requires it, so
  a level-0 witness covers the `algebra` package and the pack codec of `store`.
- **The reactor** belongs to `peer`. SPEC-6 defines a peer as a reactor plus a key pair, an
  offered lens and an admission rule. The store-backed reader, the capture function and the view holder
  (`reactor/store-read.ts`, `reactor/store-views.ts`) are in the `reactor` owner and go with it.
- **Anchored evaluation** (SPEC-17 §R1, `resolve/anchored.ts`) belongs to `algebra`.
- **The ordinary journal** (`federation/ordinary-journal*.ts`, `permanent-journal.ts`,
  `durable-state.ts`) belongs to `peer`. §5.2 says why it is not in `store`.
- **`derivation`** belongs to `command`. It imports `reactor` and `algebra`, and nothing below
  tier 4 imports it.
- **The source-root files.** `implementations/ts/src/` holds three files: `index.ts`, `node.ts`
  and `store-sqlite.ts`. They belong to the aggregate. Stage C deleted the 29 one-line
  forwarding files that were beside them (C-8).

## 4. What each package must pass

Each vector file has one accountable package. A file's required runs are a separate record: which
witness, which reader and which backend must run it. A package-local run uses only that tier and
its permitted dependencies. A shared integration program runs the combinations that need two
tiers. The runs that exist today stay: memory, SQLite, the store-backed read, and the
mixed-witness runs. CI refuses a vector file with no accountable package and a required run that
is missing.

| Package | Spec sections (main home) | Vector sets |
|---|---|---|
| `algebra` | 1, 2, 3, 5, 9; 17 R1a | `l0-delta`, `l1-eval`, `l3-schema`, `keys`; from `materialization`: `evidence-envelope`, `independent-empty-oracles` |
| `store` | 8, 18 | `l0-pack`; from `store`: `scripts`, `scope`, `freshness`, `follow`, `digest`, `capture-*` |
| `store-sqlite` | 18 (driver duties, §5.1) | No files of its own. The TypeScript SQLite backend runs `scripts`, `scope`, `freshness`, `follow`, `digest` and `views`. Rust SQLite takes its runs from SPEC-18 step 4e. |
| `peer` | 4, 6 and its admission proposal, 14; 17 R1b and the R2 source | `l2-reactor`, `peer`, `principal`; from `store`: `rounds`, `views`; from `materialization`: `source-snapshot`, `scoped-source`, `control-image` |
| `command` | 7, 15, 16; 17 R2 endpoint checks | `command`; from `materialization`: `command-descriptions`, `commands`, `scoped-commands`, `lifecycle` |

Runs that cross tiers, as they are today:

- `algebra` runs the anchored cases of `l1-eval` with a tier-1 delta source. The reactor runs of
  the same cases stay, in `peer`.
- `store` owns the freshness runner and the capture codec. `peer` supplies the real capture
  function for `freshness` and for `capture-interchange`, and the holder for `views`.
- `capture-defects` parsing, and `capture-interchange` parsing and round trips, are recorded with
  no backend. Byte-exact `capture-interchange` production is recorded against memory, for each
  witness.
- The SQLite driver runs `freshness` and `views` against the `peer` reader and holder. That run
  is in the shared integration program.

**PK-6.** SPEC-15, SPEC-16 and SPEC-17 put duties on owners in several tiers. SPEC-16 MR-22 and
the two `BOUNDARIES.json` files name them owner by owner. Those files stay the record. A package
owes every duty of every owner that it contains. This table gives the main home only.

**PK-7.** A vector file is owned by the package whose subject it tests, not by its directory.
`vectors/store/rounds.json` tests a reader and `views.json` tests a view holder, so `peer` runs
them. Vector directories do not move.

## 5. Connection points

### 5.1 Driver (tier 2): exists

A driver implements the store interface of SPEC-18. Its contract has three parts, and all three
exist today:

1. The interface and its declared capabilities (`storage/store.ts`).
2. The shared conformance runner, which takes a factory for an empty store.
3. The open contract: a URL scheme, the checked `requires` option, and refusal of a missing
   capability. In TypeScript the scheme is registered with `openStore` on import, a `restored`
   option exists, and the refusal comes before any file changes. In Rust the host owns the
   `StoreSchemes` registry. The Rust SQLite driver and its refusal rule are SPEC-18 step 4e. This
   proposal packages what that step delivers and does not advance it.

A durable driver also owes its own evidence for crash atomicity, for visibility across processes
and for physical erasure (SPEC-18 §10). The shared runner cannot show those.

**PK-8.** The `store` package exports the interface, the runner and the registry. A driver
package registers its scheme in that one registry. The aggregate uses the same registry, so
`rhizomatic/store/sqlite` and `rhizomatic-store-sqlite` forward to one
driver module and register the same scheme once. A test imports them in both orders and opens a
store through both `openStore` paths. The `store` package gives the driver a named subpath for
the shared helpers that it needs (validators, digest helpers, `refuseMissing`). The native module
stays an optional peer dependency.

### 5.2 Journal (tier 3): exists, temporary

`OrdinaryJournalPeer` and the command endpoint accept a host's implementation of
`DurableOrdinaryJournalStore`, from `peer`. Its required operations read the journal, the admitted
rows and the head, and compare and append atomically. Its optional operations keep their declared
recovery and erasure meaning. This is a second persistence interface. `FileDurablePeerStore`
implements a third, the `DurablePeerStore` image interface. The disk journal in
`tools/command-store.ts` is conformance tooling. The SQLite driver declares `journal: false`.

For SPEC-16, `peer` exposes `MaterializationSourceCapability`. `store` owns
`MaterializationControlStore`, and `command` receives it through the federation facade.

So a server cannot yet choose one driver for everything. SPEC-18 decision 2 and its remaining
slices join the journal to the store. Until they land, the journal interface stays in `peer` as a
connection point of its own, and this proposal does not change it.

### 5.3 Transport (tier 3): not defined here

SPEC-6 and its erratum F5 govern the v0 HTTP binding: the messages, the method, the path and the
signature handling. `federation/http.ts` implements it and stays in `peer`, under the `./node/http` entry. What
does not exist is an interface on the host side that lets one transport replace another. That
interface must say how a peer asks a remote peer for its offer, how it hands over loose deltas or
an atomic bundle, and how the sender is identified or marked unattributed. The signed envelope
and the publish-side audit stay in step 7.

**PK-9.** The transport contract gets its own proposal (SPEC-20). This proposal only reserves the
place: a transport is a package beside `peer`, it imports tiers 1 to 3, and nothing in tiers 1 to
4 imports it. `federation/http.ts` moves under that contract when it exists.

## 6. The aggregate

**PK-10.** `rhizomatic` keeps its three entry points with the same exported names:
`.`, `./node` and `./store/sqlite`. Each re-exports from the tier packages. The aggregate `.`
keeps its three HTTP exports (`offerFor`, `pullFromUrl`, `servePeer`) through `peer`'s
`./node/http` entry, and the browser build test of the aggregate stays green. A consumer that imports the aggregate needs no change other than the package name of §10.4, Loam's
slice-5 use of `./store/sqlite` included. `contracts/aggregate-surface.json` freezes the three surfaces, runtime
and type names, at `edca8e9`, the revision before the split.

**PK-11.** New code in this repository, and new consumers, import the tier packages. The
aggregate is for existing consumers. Its removal is a separate decision at a stable release.

## 7. Rust

The Rust witness becomes one Cargo workspace with one crate per package, with the same names and
the same tier rule. It follows TypeScript by one stage (§8).

Before the crate move, stage D lists every use that will cross a crate boundary: private items,
return types and methods included. Each needed operation gets a callable interface in its present
owner. Known cases:

- `make_manifest_claims` and `manifest_member_ids` move from `reactor.rs` to delta.
- `algebra` exposes timed and untimed anchored evaluation (`materialize.rs` calls it).
- `store` exposes the freshness operations that `store_views.rs` calls.
- Snapshot and basis validation stay in `peer`, behind an opaque checker that a caller cannot
  forge. `command` calls it and does not take over the duty.

The crate `rhizomatic` stays as the facade and keeps today's module paths. The same stage scans
every workspace member and updates the feature-off gate, the two-test-program gate and the WASM
gate. `contracts/command/rust-exports.json` and `tools/check-rust-command-boundaries.mjs` gain
the crate of each export. The Elixir and Haskell witnesses declare level 0 and do not change.

## 8. Stages

Each stage is one pull request or a short stack, and each leaves every gate green.

| Stage | Change | Moves files | Status |
|---|---|---|---|
| A | PK-1 data on every card; PK-2 and PK-3 in the graph check, with tests that a planted upward import and a planted missing assignment fail; the vector accountability record of §4. | no | done (#159) |
| B | Create each package root and its specified subpath entries inside the present source tree. The check treats each as a forwarding module of its declared package. The stage records the runtime and type exports of each entry: first the present public exports that belong to that tier, then, listed apart, the exports that another package needs. The aggregate's entry points re-export from them, and PK-10's freeze test lands. | no | done (#163) |
| C | npm workspace: one directory per package under `implementations/ts/packages/`, each with its own `package.json` and build. One shared test tree stays, with a selection that runs for each package alone. Tools, generators and the two Rust tests that read a TypeScript file by path change in the same stack. The aggregate is the workspace root. Gates resolve package names to source through a `source` export condition. No release runs between stage C and stage E. §10.1 has the decisions. | yes | done (#165, #166, #167, #170), except the items of §10.2 |
| D | Rust: the interfaces of §7, then the workspace. §10.3 has the decisions. | yes | done (#171, #172, #173, #174, #175), except the items of §10.2 |
| E | Release `0.12.0-next.0`. Before it, the release command learns to take an exact prerelease version and to update all six manifests, their pins on each other and the lockfile together. `release.yml` checks all six against the tag and publishes under `next` in dependency order, the aggregate last. On a retry it verifies each package already published at that version, then continues. E is complete when all six resolve at the tagged version. The heavy gate, the changelog entry and a Trusted Publisher entry for each new name come first. The items of §10.2 also come first. | no | E1 done (#196). E2 done: the release command and `release.yml` (§10.2). E3 prepared: the six manifests, their pins and the lockfile at `0.12.0-next.0`, the changelog entry, and the consumer trial on the release candidates (§10.2). The release itself still owes: the heavy gate on the merged head, a Trusted Publisher entry for each new name, the tag and its publish, the check that all six resolve under `next`, and the deprecation notice on `@bombadil/rhizomatic`. |

Stages A and B gave the boundaries and the entry points with no path churn. Stage C was
mechanical and large.

The consumer trial comes after stage C passes its gates and its independent review. The ATProto
bridge installs tarballs built from that exact commit and imports the §10 names, the paths that a
consumer will receive. A placement change that the trial calls for returns for agreement before
stage E.

**PK-13.** A name that one package needs from another and that is not public ships under the
providing package's `./internal` subpath. That subpath is for the packages of this repository.
It carries no stability promise. The store's `./driver` subpath (PK-8) is the same kind, for the
SQLite driver alone.

**PK-12.** After each arc closes, the steward checks every owner against one question: does it
have its own connection point, or consumers that need it without the rest of its package? If
yes, it is a candidate for its own package, and the steward records the decision either way.
Candidates today: `reactor` (out of `peer`), `principal`, and the pack codec.

**First PK-12 review input.** Stage C found helpers that leaked across tiers. They sit in a
`./internal` subpath. Stage C moved them as they were. It promoted none and relocated none. No
action is taken here.

- The normalizers of `delta/own.ts` (`ownClaims`, `ownDelta`, `ownField` and the others).
- `compareUtf8` (`delta/cbor.ts`).
- `bytesToHex` (`delta/hash.ts`).
- The vector-format types of `storage/store-vector-format.ts` that `reactor/views-conformance.ts`
  takes from `store`.
- Two names that passed through a second owner before the move. `isPlainObject`
  (`delta/own.ts`) reached `reactor` through `storage/copy.ts`. `termContainsInView`
  (`syntax/term-analysis.ts`) reached `reactor` through `resolve/eval.ts`.

## 9. What this proposal does not do

- It does not change the store arc. SPEC-18's remaining slices and Loam's move onto the store
  (slice 5) keep their order and their content.
- It does not define the transport contract (§5.3) or start step 7.
- It does not change a wire format, a vector, a conformance level or an exported name.
- It does not publish a stable release.

## 10. Decision record

| # | Question | Decision |
|---|---|---|
| 1 | One package or several | Several tier packages in this one repository (Myk, 2026-11-29). This replaces the distribution rules of SPEC-18 §9 and of §12 decision 6: "subpath exports in one npm package" and "cargo features in Rust". SPEC-18 §9 gains a reference to this proposal. The rest of that decision stands: all implementations live in this repository, `openStore(url)` has ready-made schemes, and the interface and runner are published. |
| 2 | How many tiers | Four from the start: `algebra`, `store`, `peer`, `command`. More extractions are considered at intervals (Myk, 2026-11-29; PK-12). |
| 3 | Names | The `@bombadil` scope: `rhizomatic-algebra`, `rhizomatic-store`, `rhizomatic-store-sqlite`, `rhizomatic-peer`, `rhizomatic-command` (Myk, 2026-11-29). Renamed on 2026-12-02: no scope (§10.4). |
| 4 | The middle tier's name | `peer`, with the word list of §2. "Access" names one of its three jobs: admission, identity and exchange. |

### 10.1 Stage C decisions (settled)

Renamed on 2026-12-02, see §10.4. The decisions below use the new package and condition names.

The stage C build plan (#165) decided these points. C2 (#167) added C-16 to C-20. Each states
what the tree does. Code comments cite them by number.

**C-1. The aggregate is the workspace root.** `implementations/ts/package.json` is
`rhizomatic`, with `"workspaces": ["packages/*"]`. The install root, the lockfile, the
CI commands and `release.yml` keep their paths.

**C-2. Layout.** Each tier package is `implementations/ts/packages/<name>/`, with
`package.json`, `tsconfig.build.json` and `src/`. An owner keeps its directory name under its
package's `src` (`packages/algebra/src/delta/`). The two SQLite files are in
`packages/store-sqlite/src/storage/`. The entry modules are in each package's `src` root:
`index.ts`, and one file per subpath (`internal.ts`, `driver.ts`, `node.ts`, `node-http.ts`).
The aggregate's `src` holds only `index.ts`, `node.ts` and `store-sqlite.ts`.

**C-3. Logical keys.** A record names a source file by its path under the old `src`, for example
`storage/sqlite-store.ts` in `hostModules` and in `package_files`, and in the ids of
`ts-exports.json`. The map in `tools/package-boundary-scan.mjs` gives each key one package and one
physical file. The check proves that each physical file has one key, and that its package agrees
with its PK-1 card and file override.

- Entry keys are `packages/<name>.ts` for a main entry and `packages/<name>-internal.ts` for an
  internal entry. `packages/store-driver.ts`, `packages/peer-node.ts` and
  `packages/peer-node-http.ts` name the other subpaths. The aggregate's keys are `index.ts`,
  `node.ts` and `store-sqlite.ts`.
- The `source` and `definition` fields of the inventory, and both ownership manifests
  (`contracts/command/BOUNDARIES.json`, `contracts/materialization/BOUNDARIES.json`), hold the
  physical paths.
- The Rust tests read `storage/store.ts` through one path in
  `implementations/rust/tests/support/ts_source.rs`. A check proves that it is the file of the map.

**C-4. The `rhizomatic-source` condition.** Each tier package's export map gives every subpath
three conditions, in this order: `rhizomatic-source` (the `.ts` file), `types` and `default` (the
`dist` files). Stage C named the condition `source`; stage E1 gave it the scope of the
repository. The aggregate's export map is frozen and has no source condition. The gates enter the
aggregate through its source files. Every resolver sets the condition:

- every TypeScript program that analyses source sets `customConditions: ["rhizomatic-source"]`,
  in `tsconfig.json` and in each tool that makes its own program;
- `vitest.config.ts` sets it for the client and for SSR, and keeps the workspace packages in the
  transform pipeline;
- every Node or tsx process that loads TypeScript source gets `--conditions=rhizomatic-source`;
- every esbuild command line gets `--conditions=rhizomatic-source`, and every esbuild API call
  gets `conditions: ["rhizomatic-source"]`.

`tools/check-source-resolution.test.mjs` runs each resolver with no `dist`, and fails if a tier
package resolves to `dist`. CI deletes every `dist` before the TypeScript gates. The jobs that
install with scripts disabled run their gates with no `dist`. The tests that open a SQLite
database run after a normal install, because the native driver has an install script.

**C-5. Build.** `npm run build` deletes every `dist` (C-20). Then it builds algebra, store,
store-sqlite, peer, command and the aggregate, in that order. Each build uses its own
`tsconfig.build.json` (`rootDir: src`, `outDir: dist`, `customConditions: []`), so it reads the
emitted declarations of the lower packages. No project references are used.
`tools/check-package-entries.mjs` emits the six builds in memory in the same order. Its compiler
host serves the declarations that an earlier build emitted to the later builds, so it reads no
file under a `dist`. A separate source program gives the provenance of each binding across all
six roots. The check refuses a compiler diagnostic and a missing frozen target.

**C-6. Imports.** Inside a package, a module imports by relative path. A module reaches another
package only as `rhizomatic-<name>` or one of its subpaths. The graph check refuses a
relative path that leaves its own package directory, and an import of a module's own package by
name.

**C-7. `./internal` and `./driver`.** A name that one package needs from another, and that the
aggregate does not publish, ships in the providing package's `./internal` subpath (PK-13).
Store's `./driver` holds the names that only store-sqlite needs (PK-8). The `internal` part of
`contracts/package-entries.json` lists them.

- At the move, 60 such names existed. Algebra exposed 30, store 12 and peer 2 through
  `./internal`. Store exposed the other 16 through `./driver`. The two facade aliases of C-16 are
  counted apart from these 60.
- `./internal` makes one promise: it can change in any release. npm lets anyone import an
  exported subpath, so this is a statement about stability, not a control on access.
- A name is in exactly one entry of its package. A public name is never in an internal entry.
- The check compares each internal name with its actual cross-package uses. It refuses an entry
  export that the aggregate does not publish and that no other package imports.
- A module reaches another package only by a named import, a named re-export or a qualified
  import type, because the scanner verifies the routes of those forms. The check refuses every
  other cross-package form until the scanner can enforce PK-3 for it.

**C-8. The forwarding files are deleted.** The 29 compatibility files of the old source root are
gone (`src/set.ts` and the others). Tests, tools and the demo import the defining module by its
relative path (`../packages/algebra/src/delta/set.js`). The export map and the frozen names of the
aggregate do not change. The installed source and build paths change, and the changelog records
that change and its migration. Each tier tarball carries `dist` and `src`, so the sources that its
declaration maps and JavaScript maps name are present.

`tools/check-move-evidence.mjs` is the evidence for the move. It compares the tree before the
move with the moved tree and refuses on the first failed check:

- The move map is one to one. Each logical key of the old tree names one file, and the same key
  names one file of the moved tree. An old key with no moved file must be a forwarding file (one
  `export * from` statement). The moved tree has no key that the old tree lacks.
- Each moved production file equals its old text outside the parsed spans of its module
  specifiers, with the same number of specifiers.
- Each module reference of a production, test, tool or demo file reaches the same target in both
  trees. A reference to a forwarding file counts as a reference to the module that it forwarded.
- Each imported or re-exported name resolves to the same declaration, with the same value and
  type meanings, by the same route: the modules on its alias chain.
- It lists the test, tool and demo files whose tokens differ outside their specifiers, for a
  person to review.

It accepted the inventory change only in two steps, and refused any other lost id or changed row.

- Commit 1 removed only the 480 rows whose source was one of the 29 forwarding files.
- Commit 2 moved the 101 ids of the 44 names that went to `./internal`, members included, to the
  `-internal` entry key: 34 in algebra, 65 in store and 2 in peer. The 44 names were 30 in
  algebra, 12 in store and 2 in peer. The script paired each old id with its new id and proved
  that each pair names the same binding or member.
- The rows of the C-16 facade aliases were listed apart.

**C-9. One test tree.** `implementations/ts/test/`, `tools/` and `demo/` are not packages. They
may import any package's source by relative path, also names that no entry carries. The graph
check does not scan them.

**C-10. Test buckets.** `contracts/test-packages.json` gives each `*.test.ts` file one bucket:
`algebra`, `store`, `store-sqlite`, `peer`, `command`, `aggregate` or `integration`.
`tools/check-test-packages.mjs` derives each bucket from the imports and refuses a record that
differs, a test file with no entry and an entry with no file. The rule:

- From a test file, the rule follows each import of a test, support, tool or demo file.
- It counts the first production module or entry that each import reaches, and stops there. A
  tier package name counts as the entry that it names.
- Each of the three aggregate entries counts as `aggregate`. The rule does not follow an
  aggregate entry into the packages that it forwards.
- A file that starts a process, bundles or loads a computed module has a `runtime` record: a
  reason, the source keys and the files that it runs. This holds also when the file has static
  imports. The rule follows a recorded runtime input as it follows an import.
- If the counted packages include both `peer` and `store-sqlite`, the bucket is `integration`.
  Otherwise the bucket is the counted package that may import every other counted package (PK-2).
- Two fixed points: `package-entries.test.ts` is `aggregate`, and `sqlite-store.test.ts` is
  `integration`.

`npm run test:package -- <bucket>` runs one bucket. CI runs each bucket as a step, and the whole
tree.

**C-11. Vector runs.** Each TypeScript run in `contracts/vector-packages.json` records the bucket
of its test file from C-10. Its accountable package and its backend do not change. A run with
`witness: "each"` whose program is not its TypeScript bucket is divided into a Rust run and a
TypeScript run; `tools/check-vector-packages.mjs` refuses it otherwise. For example, the memory
run of `vectors/store/digest.json` records Rust in `store` and TypeScript in bucket
`store-sqlite`. Rust's memory digest run stays in `store`. The algebra-only run of the anchored
`l1-eval` cases stays `pending` in the record. Its own pull request adds it.

**C-12. Manifests.** Each tier manifest declares `type: module`. Each package declares every
direct runtime and declaration dependency (C-19). Algebra declares both Noble packages. Sibling
dependencies name the exact common version (PK-5). `better-sqlite3` is an optional peer
dependency of `rhizomatic-store-sqlite` and of the aggregate, and a development
dependency of the workspace root.

**C-13. The checks.**

- The graph check scans every package source root and the aggregate's three files. The owner of
  a file is its directory under its package's `src`.
- The entry record holds, for each name, the module that defines it and the module through which
  the entry exposes it. The graph check tests PK-2 against the target package and PK-3 against
  that route, hop by hop.
- `command` keeps its SPEC-16 MR-22 routes: the control names through
  `federation/materialization-control.ts`, and the evidence names through `resolve/evidence.ts`
  (C-16). For each route, one test proves that the facade import passes and the direct import is
  refused.
- `HView` has two callers with two routes. `command` reaches `EvidenceHView` through `resolve`.
  `derivation` reaches the public `HView` through `algebra`. A test proves both legal imports and
  refuses both reversed routes.
- PK-4 follows each runtime entry and its runtime re-exports in source. The aggregate loads
  without `better-sqlite3`, in source. Stage E repeats both on the packed tarballs.
- The entry check keeps the form rule for entry modules, the record of each entry's names, the
  one-entry rule, the check of internal names (C-7) and the aggregate freeze.

**C-14. No release between C and E.** `implementations/ts/tools/release.ts` and the publish step
of `release.yml` refuse to run. `tools/check-release-closed.test.mjs` proves both refusals.
**Removed in stage E2.** Both refusals and the test are gone. §10.2 says what replaced them.

**C-15. Towers and copied fixtures.**

- A disposable fixture (`tools/source-fixture.mjs`) copies the manifests, the configurations,
  the source roots and the scanner. It links each workspace name to the fixture's own package
  directory. It shares only the third-party dependencies of this checkout's install. A test
  proves that a mutation in the fixture is visible through a package-name import.
- The command tower accepts a workspace link only when its real target is the declared package
  of this checkout. It refuses every other unknown link.
- The towers fingerprint package-qualified source paths, the manifests and the resolver
  configuration. The M1 to M3 towers and the M4 replay use the same ordered inputs.

**C-16. Two facade aliases keep the MR-22 routes.** `MaterializationControlCasStore` is a
federation-owned alias of the storage compare-and-set type, in peer's `./internal`. Its original
public name stays in `store`. `EvidenceHView` is a `resolve`-owned alias of `HView`, in algebra's
`./internal`. The public `HView` stays in algebra's main entry. In
`contracts/package-entries.json`, the route of each alias is the facade module that defines it.

**C-17. Tier manifests carry `main` and `types`, and `typesVersions` where needed.** All five
tier manifests have `main` (`./dist/index.js`) and `types` (`./dist/index.d.ts`). A manifest has
`typesVersions` only when the emitted declarations name a subpath of its package, and it maps
exactly those subpaths. So a consumer that compiles with `moduleResolution: node` finds their
declarations. Algebra and store map `internal`. Peer maps `internal`, `node` and `node/http`.
Store-sqlite and command have no `typesVersions`. Store's `./driver` has no mapping, because no
emitted declaration names it. The entry check refuses a
subpath that an emitted declaration names and `typesVersions` does not map, and a mapped subpath
that no emitted declaration names.

**C-18. A package that is only an optional peer dependency is used for types only.** For each
bare specifier, the graph check accepts the use when the package is in the source package's
`dependencies`, or in its `peerDependencies` and not marked optional. When the package is only an
optional peer dependency, it accepts a type-only form (`import type`, an import whose names are
all type-only, `export type`, or an inline `import("...")` type) and a load of the pinned loader
of `hostModules`. It refuses every other use. A package listed in `dependencies` is accepted in
any form, also when it is marked as an optional peer too.

**C-19. Each package declares what its source imports.** The graph check reads each bare
specifier of a package's source: imports, re-exports, inline import types and dynamic imports
with a literal specifier. It skips Node built-ins, with or without the `node:` prefix. It takes
the package name of a subpath specifier: `@noble/hashes/blake3` needs `@noble/hashes`. That name
must be in the package's own `dependencies` or `peerDependencies`, subject to C-18. The workspace
root's `devDependencies` do not count.

**C-20. The build deletes `dist` first.** `tools/clean-dist.mjs` deletes the `dist` directory of
the aggregate and of each tier package before the build. So each `dist` holds only what this
build emits. `tools/check-build-clean.test.mjs` proves it.

### 10.2 Owed by stages C and D to stage E

Renamed on 2026-12-02, see §10.4. The items below keep the names of their time.

Stage E1 closed six items, stage E2 one and the stage E3 preparation three. Each item keeps its first
text.

- No tier manifest declares `@types/node`. The source of `peer` and `store-sqlite` imports `node:`
  modules. **Done in stage E1.** `peer` declares it in `dependencies`, with the range `*`,
  because its emitted `federation/http.d.ts` imports `node:http`. `store-sqlite` declares it in
  `devDependencies`, because its declarations name no Node type. `http.ts` carries
  `/// <reference types="node" preserve="true" />`, so a consumer with `types: []` resolves
  `node:http`. The graph check and the entry check refuse a package that breaks these rules.
- The SQLite install message names `@bombadil/rhizomatic/store/sqlite`, also when the driver is
  loaded as `@bombadil/rhizomatic-store-sqlite`. Its wording must fit both names. **Done in stage
  E1.** The install message, the location message and the unknown-scheme message name both.
- The tier packages have no `LICENSE-MIT`, `LICENSE-APACHE` or `README.md`. **Done in stage E1.**
  Each tier manifest lists the three files, and a test packs the six packages and finds them.
- The `source` condition gets a namespaced name. **Done in stage E1.** The name is
  `@bombadil/source` (C-4).
- Stage E removes both release refusals (C-14) and `tools/check-release-closed.test.mjs`.
  **Done in stage E2.** Decisions (steward, 2026-12-01):
  - `tools/release-set.mjs` holds one check. Each of its rules says what is permitted and
    refuses everything else:
    - The six packages are the ones that `packageDirectories` in `tools/package-boundary-scan.mjs`
      lists. The aggregate is the workspace root. Its `workspaces` field must equal `tsWorkspaces`
      in the same file, `["packages/*"]`, and `packages/` must hold exactly the five tier
      directories.
    - Each manifest holds only the top-level keys of a pinned list: one list for the tiers and
      one for the aggregate. The lists are the keys that the six held at stage E2. So `private`,
      `tag`, `acceptDependencies`, `overrides` and bundled dependencies are refused.
      `publishConfig` must be exactly `{"access":"public"}`.
    - Only the aggregate has `scripts`. Of the script names that npm runs by itself (lifecycle
      events and every `pre` or `post` hook), only `prepare`, `preversion` and `version` are
      permitted. Named limit: the check does not judge what a script does.
    - All six manifests carry one version. A package names another member only in
      `dependencies`, under the member's name, with exactly that version (PK-5). Every other
      dependency is `*` or `^MAJOR.MINOR.PATCH`, the two forms that the six use. A strict matcher
      checks this; the tools do not depend on a semver package. Each key of
      `peerDependenciesMeta` must also be a key of `peerDependencies`.
    - Every key of a dependency map and of `peerDependenciesMeta` must match a pinned character
      pattern: lowercase letters, digits, `-`, `.`, `_` and `~`, with an optional `@scope/`. The
      pattern is stricter than what can fold to a member name, so a key that is not a member name
      cannot fold to one. It is not npm's full name rule. No two keys of one manifest may differ
      only in case. The manifest's own `name` must equal its pinned name exactly.
    - In `package-lock.json`, the root entry has the manifest's `workspaces`. Each workspace
      entry has the member's name, the version and the same member pins as its manifest. Each tier
      has one link at `node_modules/<name>`. No other entry names, resolves to or links to a
      member. Link paths are normalized before the comparison.
    - A given tag must be `rhizomatic-v<version>`.
    The release command, `release.yml` and the tests use the check.
  - `npm ci` refuses a manifest dependency that the lockfile does not hold. It accepts a lockfile
    whose own workspace data is stale: its workspaces, a workspace entry's name, version or pins,
    and an extra copy of a member. The check refuses each of these. In `release.yml` the check runs
    after `npm ci`, and the release command writes the lockfile only through npm.
  - `npm run release -- --version <v>` takes an exact version, greater than the current one. It
    sets the version on the six manifests and their pins, and updates the lockfile through
    `npm install --package-lock-only`. If a step fails before a successful commit, the command
    restores every file. It also unstages them when git can write its index. When it cannot, the
    command says so and prints the `git reset` command that unstages them, with each path in
    single quotes. When `GIT_DIR` or `GIT_WORK_TREE` is set, the command refuses to run, unless
    `--no-git` is given. `--dry-run` prints the plan. `--no-git` and `--skip-gates` let a test run
    it without git or the gates.
  - Every command line reads `--flag value` and `--flag=value`. It refuses an unknown, empty or
    repeated flag, also next to `-h` or `--help`.
  - The command refuses `patch`, `minor` and `major`. A bump of a prerelease gives a stable
    version, and a stable release needs the owner's word. A stable version also needs `--stable`.
  - `tools/publish-set.mjs` derives the publish order from the manifests: each package after the
    packages that it depends on, the aggregate last. Before each publish, it asks npm for the
    version. A published version must have the `dist.shasum` and `dist.integrity` of a local
    `npm pack`, or the run stops. An equal one is skipped. After each publish, the script waits
    until the registry has the release, and stops if it does not. So npm cannot skip a package
    silently before a package that depends on it. One comparison serves the retry, the check
    after each publish and the final check: the version npm returns must equal the set version
    as a string, because npm can answer with a nearby version. Where the local tarball is known,
    `dist.shasum` and `dist.integrity` must match it too. Each publish names its dist-tag: `next`
    for a prerelease, `latest` for a stable version. At the end, all six must resolve at the
    version under that dist-tag.
  - The publish script refuses a stable version without `--stable`. `release.yml` passes it only
    when a dispatch sets the boolean input `stable`. A tag push never publishes a stable version.
  - On a dispatch, both jobs of `release.yml` check out `refs/tags/<tag>`, so a branch with a
    tag-like name cannot be selected. Before `npm ci`, `publish` checks that HEAD is the commit
    that the tag names.
  - Version comparison follows semver precedence with numeric identifiers of any size.
  - The release tools run from the tag. A tag from before `rhizomatic-v0.12.0-next.0` holds no
    release tools, so `release.yml` cannot publish or re-run it.
  - `release.yml` pins Node 24.14.0, so a re-run packs the same bytes.
- The packed aggregate still says `0.11.0-next.12`, the version of the last published package.
  Stage E sets the new version before any pack leaves the tree.
  **Done in the stage E3 preparation.** The release command, run with `--no-git`, set
  `0.12.0-next.0` on the six manifests, their pins and the lockfile. Each packed manifest says
  `0.12.0-next.0` and pins the other members at exactly that version.
- No tier manifest exports `./package.json`. Stage E decides whether to export it. **Done in
  stage E1.** Decision (steward): every package, the aggregate and the five tiers, exports
  `./package.json`. The pin of the aggregate export map holds it. The three frozen surfaces do
  not change.
- The aggregate's main entry forwards `servePeer`, `offerFor` and `pullFromUrl` from
  `@bombadil/rhizomatic-peer/node/http`, as the frozen surface requires. The release notes tell a
  browser consumer to import `@bombadil/rhizomatic-peer`. **Done in the stage E3 preparation.** The
  changelog entry for `0.12.0-next.0` tells a browser consumer to import `rhizomatic-peer`.
- A consumer trial ran on the six tarballs of `57834ca`: the `rhizomatic-atp` gates pass with no
  change, 574 of 574 tests, and one copy of `@bombadil/rhizomatic-store`. Stage E repeats it on the
  release candidates. **Done in the stage E3 preparation.** The bridge installed the six tarballs
  of `0.12.0-next.0` from this change. It needed only the name change: each import of
  `@bombadil/rhizomatic` names `rhizomatic`. Its gate passed, 574 of 574 tests, with one copy of each
  of the six packages. The trial branch stays local, because its `file:` paths name a temp
  directory.
- Every Rust package sets `publish = false`. Stage E decides whether the crates go to crates.io.
  **Done in stage E1.** Decision (steward, 2026-12-01): not now; the Rust packages keep
  `publish = false` until a consumer asks.

### 10.3 Stage D decisions (settled)

The stage D plan (#171) decided these points. D1 (#172), D2 (#173) and D3 (#174) built them, and
D4 (#175) deleted the plan. Each states what the tree does. Code comments cite them by number.

**D-1. The facade is the workspace root package.** `implementations/rust/Cargo.toml` is the
package `rhizomatic` and holds `[workspace]`. The members are
`implementations/rust/crates/{algebra,store,peer,command}`. The lockfile, the target directory,
the two test programs, the examples and every `--manifest-path` kept their paths (as C-1).

**D-2. Names.** The packages are `rhizomatic-algebra`, `rhizomatic-store`, `rhizomatic-peer` and
`rhizomatic-command`. Each has `publish = false`, the workspace version and
`#![forbid(deprecated)]`. `[workspace.dependencies]` states each shared third-party version once,
with the `float_roundtrip` feature of `serde_json`. The profiles are in the root manifest only.
The workspace sets `resolver = "2"`. Each package declares what its own targets import. The
facade keeps `serde_json` for `wasm.rs`, and declares as dev-dependencies the crates that its
tests, examples and tools import.

**D-3. `default-members` names every package.** A plain `cargo test`, `cargo clippy` or
`cargo fmt` covers the whole workspace. `tools/check-rust-workspace.mjs` checks the member sets
from `cargo metadata` and the reach of `cargo fmt`.

**D-4. A moved file kept its text.** Each member root brings the modules of lower crates in with
private `use` lines, for example `use rhizomatic_algebra::{cbor, delta, hash, json_profile, set,
types};` in `store`. A path such as `crate::types::Delta` in a moved file thus resolves unchanged.
A member file outside its crate root names a lower module as `crate::<module>`, not
`rhizomatic_algebra::` (`tools/check-rust-workspace.mjs`). In the move, only three `include_str!` path literals changed,
because their depth changed: `eval.rs:1270`, `eval.rs:1478` and `materialization_source.rs:884`.
After the move, D4 changed doc comments only: the broken link in `alias.rs` and the plan
reference in the three `<tier>_internal` files. CI runs `cargo doc --no-deps` with
`-D warnings` for the host and for `wasm32`.

**D-5. The facade re-exports whole modules.** `rhizomatic`'s `lib.rs` has 69 module re-exports
(`pub use rhizomatic_algebra::sign;`), its own conditional `pub mod wasm`, and the 42 root
`pub use` lines with their names. The `#[doc(hidden)]` and `cfg` attributes stay on the same
names. The facade record (D-15) did not change. `ordinary_journal` had four stacked
`#[doc(hidden)]` attributes; it now has one.

**D-6. Each provider crate has an `internal` module, and the facade omits it.** A workspace gives
no visibility between `pub(crate)` and `pub`. The cross-tier functions are thus public free
functions in `algebra_internal`, `store_internal` and `peer_internal`. Each is a
`#[doc(hidden)] pub mod` of its crate, and each function forwards to a `pub(crate)` item. This is
the Rust form of the `./internal` subpath (PK-13). `CaptureBasisChecker` and its `validate` method
are `pub` in `materialization_source.rs`. Its fields are private and it has no constructor; only
validated decoding through `peer_internal` makes one. `contracts/command/rust-internal.json` is
reviewed by hand. It names the owners that may import each function.
`tools/check-rust-command-boundaries.mjs` enforces it, and its test file holds the compile-fail
probes. The inventory classes the internal modules and functions as `implementation_helper`.

**D-7. The two manifest functions are in `algebra`.** `make_manifest_claims` and
`manifest_member_ids` moved from `reactor.rs` to `delta.rs`. `reactor.rs` re-exports both, so
their old paths resolve. `pack.rs` imports `manifest_member_ids` from `delta`. This removed the
one upward edge.

**D-8. `command` does not depend on `store`.** Its manifest names `algebra` and `peer` only. It
reaches store types through `peer` (SPEC-16 MR-22), as the TypeScript `command` package does.

**D-9. `wasm.rs` and the `cdylib` stay in the facade.** The artifact kept its name and path.
`peer`'s manifest declares `tiny_http`, `ureq` and `tempfile` for targets other than `wasm32`.
`tools/check-rust-wasm-artifact.mjs` checks the fresh module. `docs/rust-witness.wasm` was not
rebuilt.

**D-10. `wrong-holders` belongs to `peer`, and the facade forwards it.** The facade's
dev-dependency on itself turns it on for the tests. `tools/check-rust-workspace.mjs` reads from
Cargo where the feature is on.

**D-11. Tests and examples stay in the facade.** `witness` and `private_source` are the only two
`[[test]]` programs. Each member sets `autotests = false` and has no `tests/` directory. The 29
unit tests stayed in their files, because 23 of them use private items of `memory_store.rs`.
`algebra` (2 tests), `store` (26) and `peer` (1) each have a unit-test binary. `command` and the
facade set `test = false`.

**D-12. A gate that selects tests by a filter states its package and requires a count.** A filter
on the wrong package passes cargo with zero tests. Such a call thus names `-p <package>` and
checks its output with `tools/cargo-test-count.mjs`.

**D-13. One Rust source map.** `rustMap` in `tools/package-boundary-scan.mjs` gives each module
its crate, package and path. The tools and the Rust tests that read source take their paths from
it. `checkRustSourceMap` in the same file refuses other Rust source paths.

**D-14. The inventory records the crate of each export, and the check enforces the tiers.**
`contracts/command/rust-exports.json` records the `crate` of each row. Every `syn-import` and
`syn-resolved-path` dependency row records a `route`; other rows do not.
`validateRustBoundaries` and `validateRustCrates` in `tools/check-rust-command-boundaries.mjs`
hold the rules and their exceptions for crate roots. The check refuses an upward dependency and
an edge that the member manifest does not declare. `command` may reach `store` and `reactor`
items through `materialization_peer` (MR-22).

**D-15. No behaviour or vector changed, and the facade grew by four named paths.** Stage D
changed no vector and no witness result. The four added paths are
`materialization_source::CaptureBasisChecker`, its `validate` method,
`delta::make_manifest_claims` and `delta::manifest_member_ids`. `contracts/command/rust-facade.json`
records the facade paths with the item, the `cfg` and the doc visibility of each. It does not
repeat the members of a type (methods, variants) under a re-export path. The `about` text of the
record defines what it lists. The move
left the record unchanged. `--adopt-facade` rewrites it, only for a reviewed change.

Measured in D3 (#174):

- `tools/check-rust-move-evidence.mjs` proved the move between two fixed commits: 77 files equal
  except the three literals, the facade record unchanged, every export and dependency row found
  through the map, and the same tests and vector receipts. D4 deleted the tool; #174 records its
  result.
- `cargo test` took 230 s at the base and 232 s at the head. Peak memory fell from 1.18 GB to
  0.92 GB. The target directory grew from 1.18 GB to 1.21 GB.
- Unit tests: `algebra` 2, `store` 26, `peer` 1. Five doc-test programs.
- The contracts CI job installs `rustfmt` and `clippy`, because `check-rust-workspace.test.mjs`
  runs them.
- The heavy CI tier (the command towers and materialization M0 to M4) passed on the D3 head
  `1eb7423`.

### 10.4 Package names without a scope (2026-12-02)

Decision (Myk, 2026-12-02): the six npm packages have no scope. The steward named the condition.

| Before | Now |
|---|---|
| `@bombadil/rhizomatic` (the aggregate) | `rhizomatic` |
| `@bombadil/rhizomatic-algebra` | `rhizomatic-algebra` |
| `@bombadil/rhizomatic-store` | `rhizomatic-store` |
| `@bombadil/rhizomatic-store-sqlite` | `rhizomatic-store-sqlite` |
| `@bombadil/rhizomatic-peer` | `rhizomatic-peer` |
| `@bombadil/rhizomatic-command` | `rhizomatic-command` |
| condition `@bombadil/source` (C-4) | condition `rhizomatic-source` |

Reasons:

- The aggregate name and four of the five tier names equal the names of Rust packages (D-2).
  `rhizomatic-store-sqlite` has no Rust package.
- The project reads as a standard, not as the library of one lab.
- The provenance from the trusted workflow (`release.yml`) marks the official packages.
- npm never published the five tier names, so no tier name is left behind.

Consequences:

- The scope `@rhizomatic` belongs to another npm account. If the owner gets it later, this
  decision is open again.
- `@bombadil/rhizomatic` stays on npm at `0.11.0-next.12` and the versions before it. Stage E3
  gives it a deprecation notice. That notice is not given before E3.
- The condition keeps its purpose: the gates resolve each of the five tier package names to its
  source. The aggregate's export map has no such condition, so its name resolves to `dist`.
- The directories under `implementations/ts/packages/` keep their names.
- Each new name needs its own Trusted Publisher entry before stage E3 (§8).
- The owner holds `rhizomatic` on npm: a placeholder `0.0.0` of 2026-12-02 says that the packages
  are published as `@bombadil/rhizomatic` today. The five tier names are not on npm yet.

Rules that the checks enforce:

- The release set check (`tools/release-set.mjs`) refuses a manifest dependency with a former
  name. In the lockfile, an entry under a former name counts as another copy of its member.
- An entry whose `resolved` value has a path segment equal to a member name, with or without a
  `-<version>`, `.tgz`, `.tar.gz`, `.tar` or `.git` suffix, also counts as a copy. A registry
  tarball of a member under any scope is refused. A name such as `rhizomatic-other` is not a
  member and passes.
- The lock entry of each of the six workspace packages holds exactly the dependency maps of its
  manifest: `dependencies`, `devDependencies`, `peerDependencies`, `optionalDependencies` and
  `peerDependenciesMeta`. An extra key or a missing key is refused, under any name.
- Each of those maps must be a JSON object. The check ignores the order of its keys.
- In a manifest, each value of `peerDependenciesMeta` is exactly `{"optional": true}` or
  `{"optional": false}`. A lock entry must hold the same value.
- Every other lock entry comes from `https://registry.npmjs.org/`, except the five tier links. The
  check refuses a `file:` entry, a git entry, another link, another registry and an entry with no
  `resolved` value.
- The package graph check and the test package check refuse an import of a former name, and
  name the import to write.
- `tools/check-move-evidence.mjs` is not changed, and CI does not run it. It replays fixed
  commits. The moved commit `57834ca` imports the former names. This checkout's install no longer
  links them, so a replay of that commit cannot resolve them.

## 11. Settled in review (Astra, 2026-11-29)

1. Stage C keeps one shared TypeScript test tree. The SQLite freshness and views tests need the
   driver and the `peer` reader in one process.
2. `l0-pack` stays a level-0 duty and its codec stays in `store`. The level-0 witness contract
   already requires exact pack bytes and `packId`.
3. The journal interface stays in `peer` until the store arc joins it to the store. Its
   compare-and-append commits admission frames and rows together, which the SQLite profile cannot
   do today.
