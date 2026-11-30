# SPEC-19 proposal: tier packages

Status: PROPOSAL. Decided in outline by Myk on 2026-11-29 (§10). No behavior changes. No vector
changes.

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
| aggregate | The existing package `@bombadil/rhizomatic`. After the split it re-exports the tier packages. |

"Container" and "home" are Loam words for peers that Loam hosts. They do not appear in this
repository. The `peer` package holds the code for a peer. The package is not a peer.

## 3. The tiers

| Tier | npm package | Owners | May import |
|---|---|---|---|
| 1 | `@bombadil/rhizomatic-algebra` | `delta`, `syntax`, `schema`, `algebra`, `resolve-kernel`, `resolve`, `schema-load` | nothing in this repository |
| 2 | `@bombadil/rhizomatic-store` | `storage`, without the SQLite files | tier 1 |
| 2, driver | `@bombadil/rhizomatic-store-sqlite` | `storage/sqlite-store.ts`, `storage/sqlite-statements.ts` | tiers 1 and 2 |
| 3 | `@bombadil/rhizomatic-peer` | `reactor`, `principal`, `federation` | tiers 1 and 2 |
| 4 | `@bombadil/rhizomatic-command` | `command-data`, `command`, `derivation` | tiers 1, 2 and 3 |
| above | `@bombadil/rhizomatic` (aggregate) | the source-root files | all |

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
SPEC-16 MR-22 requires today. From stage C the check scans every workspace source root and
resolves package names and subpaths for runtime, type-only and re-export edges.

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
- **The source-root files.** `src/index.ts`, `src/node.ts` and `src/store-sqlite.ts` belong to the
  aggregate. Stage C deletes the one-line forwarding files. No export map entry reaches them.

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
`@bombadil/rhizomatic/store/sqlite` and `@bombadil/rhizomatic-store-sqlite` forward to one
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

**PK-10.** `@bombadil/rhizomatic` keeps its three entry points with the same exported names:
`.`, `./node` and `./store/sqlite`. Each re-exports from the tier packages. The aggregate `.`
keeps its three HTTP exports (`offerFor`, `pullFromUrl`, `servePeer`) through `peer`'s
`./node/http` entry, and the browser build test of the aggregate stays green. A consumer that imports the aggregate today needs no change, Loam's slice-5 use of
`./store/sqlite` included. Stage B freezes the three surfaces, runtime and type names, against
the revision before the split.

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

| Stage | Change | Moves files |
|---|---|---|
| A | PK-1 data on every card; PK-2 and PK-3 in the graph check, with tests that a planted upward import and a planted missing assignment fail; the vector accountability record of §4. | no |
| B | Create each package root and its specified subpath entries inside the present source tree. The check treats each as a forwarding module of its declared package. The stage records the runtime and type exports of each entry: first the present public exports that belong to that tier, then, listed apart, the exports that another package needs. The aggregate's entry points re-export from them, and PK-10's freeze test lands. | no |
| C | npm workspace: one directory per package under `implementations/ts/packages/`, each with its own `package.json` and build. One shared test tree stays, with a selection that runs for each package alone. Tools, generators and the two Rust tests that read a TypeScript file by path change in the same stack. The aggregate is the workspace root. Gates resolve package names to source through a `source` export condition. No release runs between stage C and stage E. [The build plan](19-packages.STAGE-C.PLAN.md) has the decisions. | yes |
| D | Rust: the interfaces of §7, then the workspace. | yes |
| E | Release `0.12.0-next.0`. Before it, the release command learns to take an exact prerelease version and to update all six manifests, their pins on each other and the lockfile together. `release.yml` checks all six against the tag and publishes under `next` in dependency order, the aggregate last. On a retry it verifies each package already published at that version, then continues. E is complete when all six resolve at the tagged version. The heavy gate, the changelog entry and a Trusted Publisher entry for each new name come first. | no |

Stages A and B give the boundaries and the entry points with no path churn. Stage C is mechanical
and large.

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
| 3 | Names | The `@bombadil` scope: `rhizomatic-algebra`, `rhizomatic-store`, `rhizomatic-store-sqlite`, `rhizomatic-peer`, `rhizomatic-command` (Myk, 2026-11-29). |
| 4 | The middle tier's name | `peer`, with the word list of §2. "Access" names one of its three jobs: admission, identity and exchange. |

## 11. Settled in review (Astra, 2026-11-29)

1. Stage C keeps one shared TypeScript test tree. The SQLite freshness and views tests need the
   driver and the `peer` reader in one process.
2. `l0-pack` stays a level-0 duty and its codec stays in `store`. The level-0 witness contract
   already requires exact pack bytes and `packId`.
3. The journal interface stays in `peer` until the store arc joins it to the store. Its
   compare-and-append commits admission frames and rows together, which the SQLite profile cannot
   do today.
