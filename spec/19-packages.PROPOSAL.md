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

**PK-1.** Each owner belongs to exactly one package. The assignment is data: each card in
`contracts/command/BOUNDARIES.json` gains a `package` field. The table above is the first value of
that data.

**PK-2.** A source file may import from its own package and from packages in lower tiers. It may
not import from a package in the same tier (a driver may import its tier's main package) or in a
higher tier. `tools/check-package-graph.mjs` enforces this rule beside the owner rules that it
enforces today.

**PK-3.** The owner rules stay. An owner's `allowed_dependencies` still binds inside a package.
The split adds a rule. It removes none.

**PK-4.** Code that uses a host capability (a file, a socket, a native module, a clock, a random
source) stays out of a package's main entry point. It ships under a named entry point of that
package, as `federation/file-*.ts` does today under `/node`. `hostModules` in
`tools/package-boundary-scan.mjs` stays the list.

**PK-5.** All packages, the aggregate included, carry one version number and release together.
A package declares an exact-version dependency on each lower package that it imports.

### 3.1 Placements that need a statement

- **Packs** (SPEC-8 §3, `storage/pack.ts`, `vectors/l0-pack`) belong to `store`. A pack is a
  stored form of a delta set. `l0-pack` keeps its name. Conformance level 0 still requires it, so
  a level-0 witness covers the `algebra` package and the pack codec of `store`.
- **The reactor** belongs to `peer`. SPEC-6 defines a peer as a reactor plus a key pair, an
  offered lens and an admission rule. The store-backed reader and the view holder
  (`reactor/store-read.ts`, `reactor/store-views.ts`) are in the `reactor` owner and go with it.
- **Anchored evaluation** (SPEC-17 §R1, `resolve/anchored.ts`) belongs to `algebra`.
- **The ordinary journal** (`federation/ordinary-journal*.ts`, `permanent-journal.ts`,
  `durable-state.ts`) belongs to `peer`. §5.2 says why it is not in `store`.
- **`derivation`** belongs to `command`. It imports `reactor` and `algebra`, and nothing below
  tier 4 imports it.
- **The source-root files** (`src/index.ts` and the one-line forwarding files) belong to the
  aggregate.

## 4. What each package must pass

A package passes a vector set when its own test program runs that set without code from a higher
tier.

| Package | Spec sections (main home) | Vector sets |
|---|---|---|
| `algebra` | 1, 2, 3, 5, 9; 17 §R1 | `l0-delta`, `l1-eval`, `l3-schema`, `keys` |
| `store` | 8, 18 | `l0-pack`; from `store`: `scripts`, `scope`, `freshness`, `follow`, `digest`, `capture-*` |
| `store-sqlite` | 18 (driver duties, §5.1) | the `store` package's driver suite |
| `peer` | 4, 6 and its admission proposal, 14 | `l2-reactor`, `peer`, `principal`; from `store`: `rounds`, `views` |
| `command` | 7, 15, 16 | `command`, `materialization` |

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
3. The open contract: a URL scheme registered with `openStore`, the checked `requires` and
   `restored` options, and refusal of a missing capability before any file changes.

A durable driver also owes its own evidence for crash atomicity, for visibility across processes
and for physical erasure (SPEC-18 §10). The shared runner cannot show those.

**PK-8.** The `store` package exports the interface, the runner and the registry. A driver
package registers its scheme in that one registry. The aggregate uses the same registry, so
`@bombadil/rhizomatic/store/sqlite` and `@bombadil/rhizomatic-store-sqlite` register the same
scheme once.

### 5.2 Journal (tier 3): exists, temporary

The durable peer and the command endpoint persist through `DurableOrdinaryJournalStore`: journal
reads and one atomic compare-and-append. This is a second persistence interface. The file adapter
implements it. The SQLite driver reports `journal: false` and does not.

So a server cannot yet choose one driver for everything. SPEC-18 decision 2 and its remaining
slices join the journal to the store. Until they land, the journal interface stays in `peer` as a
connection point of its own, and this proposal does not change it.

### 5.3 Transport (tier 3): not defined here

No transport contract exists. `federation/http.ts` is one helper that calls the reactor directly.
A contract must say how a peer asks a remote peer for its offer, how it hands over loose deltas
or an atomic bundle, and how the sender is identified or marked unattributed. SPEC-6's admission
proposal leaves the signed envelope and the publish-side audit to step 7.

**PK-9.** The transport contract gets its own proposal (SPEC-20). This proposal only reserves the
place: a transport is a package beside `peer`, it imports tiers 1 to 3, and nothing in tiers 1 to
4 imports it. `federation/http.ts` moves under that contract when it exists.

## 6. The aggregate

**PK-10.** `@bombadil/rhizomatic` keeps its three entry points with the same exported names:
`.`, `./node` and `./store/sqlite`. Each re-exports from the tier packages. A consumer that
imports the aggregate today needs no change. `test/package-root.test.ts` and
`contracts/command/ts-exports.json` hold this.

**PK-11.** New code in this repository, and new consumers, import the tier packages. The
aggregate is for existing consumers. Its removal is a separate decision at a stable release.

## 7. Rust

The Rust witness becomes one Cargo workspace with one crate per package, with the same names and
the same tier rule. It follows TypeScript by one stage (§8).

Two code changes come first:

- `manifest_member_ids` moves from `reactor.rs` to the delta layer. `pack.rs` and `http.rs` call
  it, and `pack` is in a lower tier than `reactor`.
- `decode_materialization_snapshot_evidence` in `materialization_source.rs` is `pub(crate)` and
  `materialization_result.rs` calls it. It becomes public in `peer`, or it moves to the caller's
  crate.

`contracts/command/rust-exports.json` and `tools/check-rust-command-boundaries.mjs` gain the crate
of each export. The Elixir and Haskell witnesses declare level 0 and do not change.

## 8. Stages

Each stage is one pull request or a short stack, and each leaves every gate green.

| Stage | Change | Moves files |
|---|---|---|
| A | `package` field on every card; PK-2 in the graph check, with a test that a planted upward import fails; this proposal's tables checked against the data. | no |
| B | One entry module per package inside the present source tree (`src/packages/<name>.ts` and the host entry points). The aggregate's entry points re-export from them. A test holds that the aggregate's exported names are unchanged. | no |
| C | npm workspace: one directory per package under `implementations/ts/packages/`, each with its own `package.json`, build and test program. Tools, generators and the two Rust tests that read a TypeScript file by path change in the same stack. | yes |
| D | Rust: the two changes of §7, then the workspace. | yes |
| E | Release `0.12.0-next.0` of all packages. `release.yml` publishes each one. Each new npm name needs its Trusted Publisher entry first. | no |

Stages A and B give the boundaries and the entry points with no path churn. Stage C is mechanical
and large. A consumer trial runs between B and C: the ATProto bridge imports through the stage-B
entry modules by subpath, and the result can still change the table of §3.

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
| 1 | One package or several | Several tier packages in this one repository (Myk, 2026-11-29). This replaces SPEC-18 §12 decision 6 on "subpath exports in one npm package" and "cargo features in Rust". The rest of that decision stands: all implementations live in this repository, `openStore(url)` has ready-made schemes, and the interface and runner are published. |
| 2 | How many tiers | Four from the start: `algebra`, `store`, `peer`, `command`. More extractions are considered at intervals (Myk, 2026-11-29; PK-12). |
| 3 | Names | The `@bombadil` scope: `rhizomatic-algebra`, `rhizomatic-store`, `rhizomatic-store-sqlite`, `rhizomatic-peer`, `rhizomatic-command` (Myk, 2026-11-29). |
| 4 | The middle tier's name | `peer`, with the word list of §2. "Access" names one of its three jobs: admission, identity and exchange. |

## 11. Open questions

1. Stage C: does each package keep its tests beside it, or does one shared test tree import the
   packages? The first is cleaner. The second moves 107 test files less far.
2. Does `l0-pack` stay a level-0 duty when packs are in `store`, or does the pack codec move to
   `algebra` so that level 0 equals one package? §3.1 chooses the first.
3. Does the journal interface move to `store` before the store arc joins them, so that all
   persistence interfaces are in tier 2?
