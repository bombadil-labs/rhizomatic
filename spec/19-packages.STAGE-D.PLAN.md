# SPEC-19 stage D: the plan for the Rust workspace

**Status: PLAN.** This file is not normative. It settles how stage D of
[SPEC-19](19-packages.PROPOSAL.md) (§7, §8) is built. The last PR of stage D deletes it and moves
its decisions to the proposal's record, as stage C did (§10.1).

## 1. What is true today

The numbers come from a read-only inventory of `57834ca` (2026-11-30). The inventory changed no
file. Its visibility numbers come from a compiler experiment on a copy of the crate: every module
was put under a tier module, every `pub(crate)` was narrowed to its tier, and `cargo check`
reported each use that crossed a tier. The experiment ran for the library, for the library under
test with `wrong-holders`, and for `wasm32`. All three gave the same result.

- `implementations/rust` is one crate, `rhizomatic`: 76 files, 35,712 lines, flat modules.
- By the owner function of `examples/command_inventory.rs` and the `package` field of
  `contracts/command/BOUNDARIES.json`, the modules divide as follows.

| Crate | Files | Lines |
|---|---|---|
| `algebra` | 28 | 8,594 |
| `store` | 12 | 10,393 |
| `peer` | 24 | 10,528 |
| `command` | 11 | 5,975 |
| facade (`lib.rs`) | 1 | 222 |

- Rust has no SQLite code. There is no `store-sqlite` crate.
- One edge goes upward: `pack.rs` (`store`) calls `reactor::manifest_member_ids` (`peer`).
- No edge goes sideways. `command` uses no `store` module directly.
- 16 items that are not `pub` are used across a tier, at 27 places (§3).
- No private field, no `#[cfg(test)]` item and no `wrong-holders` item crosses a tier.
- No trait impl breaks the orphan rule after the split. No inherent impl is on a type of another
  tier.
- Outside `src/`, 516 distinct `rhizomatic::` paths are in use: 476 through 62 modules and 40
  through root items. `lib.rs` has 70 `pub mod` lines and 42 `pub use` lines.
- 29 unit tests are inside `src/`: `algebra` 2, `store` 26, `peer` 1.

## 2. Decisions

**D-1. The facade is the workspace root package.** `implementations/rust/Cargo.toml` keeps the
package `rhizomatic` and gains `[workspace]`. The members are
`implementations/rust/crates/{algebra,store,peer,command}`. The lockfile, the target directory,
the two test programs, the examples and every `--manifest-path` in the tools keep their paths.
The TypeScript side made the same choice (C-1).

**D-2. Names.** The packages are `rhizomatic-algebra`, `rhizomatic-store`, `rhizomatic-peer` and
`rhizomatic-command`. Each has `publish = false`, the workspace version, and
`#![forbid(deprecated)]`. Shared third-party versions and the `float_roundtrip` feature of
`serde_json` are stated once, in `[workspace.dependencies]`. The profiles stay in the root
manifest, because Cargo ignores a profile in a member. The workspace sets `resolver = "2"`.

- Each package declares what its own targets import. A dependency of `peer` does not serve an
  import in the facade.
- The facade keeps `serde_json` for `wasm.rs`. Its tests, examples and tools import `hex`,
  `curve25519-dalek`, `sha2`, `tiny_http` and `tempfile` directly, so the facade declares them
  as dev-dependencies, the last two for host targets only.

**D-3. `default-members` names every package.** The root manifest sets `default-members` to the
four members and `"."`. A plain `cargo test`, `cargo clippy` or `cargo fmt` then covers the whole
workspace, and no gate command changes its text for selection. A check reads `cargo metadata` and refuses a set of default member ids that differs from the
set of workspace member ids, the root included. It also refuses a directory under `crates/` that
is not a member. `cargo fmt` selects by its own rule from the root directory; the check confirms
that it formats a file of each member.

**D-4. A moved file keeps its text.** Each member's `lib.rs` declares its own modules and brings
the modules of lower crates into its root with private `use` lines:

```rust
use rhizomatic_algebra::{delta, hash, set, types};
```

A path such as `crate::types::Delta` in a moved file then resolves without a change to the file.
The `use` lines are private, so no member re-exports a module of another crate. A probe on Rust
1.100.0 confirmed the form, and that a public re-export of one item through such a private module
keeps the identity of the type (`arrival.rs:14`). A public re-export of the private module itself
is an error (`E0365`), which is the wanted result.

- `durable_state.rs:12` imports two root items, `crate::{Delta, DeltaSet}`. `peer`'s root thus
  also has `use rhizomatic_algebra::{types::Delta, set::DeltaSet};`. D3 lists every such root
  item that a moved file uses.
- No production file has a glob import of the crate root, a `super::` path that leaves its file,
  a `$crate` path, or a module of its own with the name of a lower module.
- The files that cannot stay identical are named: the three `include_str!` literals whose depth
  changes (`eval.rs:1269`, `eval.rs:1478`, `materialization_source.rs:878`). No other moved file
  differs from its file at the D2 head.
- A file that needs a name from a lower crate adds that module to the `use` line of its crate.
  It does not write `rhizomatic_algebra::` in the file. One form keeps the graph check simple.
- D3 builds the rustdoc of each member for the host and for `wasm32`, and refuses a broken link.

**D-5. The facade re-exports whole modules.** `rhizomatic`'s `lib.rs` has 69 module
re-exports, for example `pub use rhizomatic_algebra::sign;`, its own conditional `pub mod wasm`, and the 42 root
`pub use` lines with their present names. The `#[doc(hidden)]` and `cfg` attributes stay on the
same names. All 516 paths in use keep their meaning. A module re-export also carries the items
that the three measurement tools add to `sign.rs`, `b64u.rs` and `delta.rs`. An item list would
not.

- `http` keeps its `cfg(not(target_arch = "wasm32"))` on the declaration in `peer` and on the
  re-export in the facade. `wasm` stays the facade's own conditional `pub mod`.
- The facade does not re-export the `internal` modules of D-6.
- `lib.rs:26-29` stacks four `#[doc(hidden)]` attributes on `ordinary_journal`. D3 keeps one and
  states the correction in its PR.

**D-6. Each provider crate has an `internal` module, and the facade omits it.** A workspace
gives a crate no visibility between `pub(crate)` and `pub`. A `pub` item in a module that the
facade re-exports would be callable as `rhizomatic::store_fresh::advance_capture`. SPEC-18 keeps
that function off the package surface, because it can advance a capture across a change that no
one read. `publish = false` does not prevent a path dependency. The facade thus keeps
`advance_capture` and the other cross-tier functions private.

- Three new modules hold the cross-tier operations as public free functions:
  `algebra_internal`, `store_internal` and `peer_internal`. Each function calls the present
  `pub(crate)` item. The present items keep their visibility.
- The users import from these modules. For example `store_views.rs` imports
  `crate::store_internal::advance_capture`, and `durable_state.rs` calls a free function in
  `algebra_internal` that calls `DeltaSet::without_verified_ids`.
- In D1 the three modules are `pub(crate)` in the one crate. In D3 each moves to its crate as a
  `#[doc(hidden)] pub mod`, and the facade has no `pub use` for it. This is the Rust form of the
  `./internal` subpath (PK-13).
- `CaptureBasisChecker` is a type, and a wrapper cannot carry a type. The type and its `validate`
  method become `pub` in `materialization_source.rs`. Its fields stay private and it gains no
  constructor. Only validated decoding makes one: `decode_materialization_snapshot_evidence`,
  which is reached through `peer_internal`.
- A pinned record lists each internal function, its provider, and the owners that may import
  it. D1 pins by owner, not by tier: the check refuses an owner that the record does not name,
  also when that owner is in a permitted tier. The record is reviewed by hand, and `--adopt` of
  the inventory keeps it.
- `ViewSizes` and `StoreViews::sizes` are `#[doc(hidden)] pub` today (`store_views.rs:178`,
  `:472`). They are existing hidden exports, recorded apart, and unchanged.
- The check resolves imports and re-exports. The committed inventory has no record of the method
  call of `without_verified_ids` at `durable_state.rs:590`. D1 thus requires the wrapper:
  `durable_state.rs` calls the free function in `algebra_internal`, which the check sees as an
  import. D1 proves that the original direct method call, put back, fails the gate.
- These changes add exactly four paths to the facade: `materialization_source::CaptureBasisChecker`,
  its `validate` method, `delta::make_manifest_claims` and `delta::manifest_member_ids` (D-7).
  The evidence decoder and the three internal modules stay off the facade.
- Tests that must fail when the rule is removed:
  - an owner that the record does not allow imports an internal function;
  - the facade re-exports an internal module or one of its functions;
  - a consumer of `rhizomatic` imports `advance_capture` by any facade path (a compile-fail
    probe);
  - a consumer of `rhizomatic` or of `rhizomatic-peer` constructs a `CaptureBasisChecker`
    (a compile-fail probe).

**D-7. The two manifest functions move to `algebra`.** `make_manifest_claims` and
`manifest_member_ids` move from `reactor.rs` to `delta.rs`, as §7 says. `reactor.rs` re-exports
both with `pub use`, so `rhizomatic::reactor::make_manifest_claims` and the root name still
resolve. `pack.rs:7` imports from `delta`. The owner function of the inventory generator
(`examples/command_inventory.rs:92`) classifies both under `delta`, and D1 regenerates the
inventory. This removes the one upward edge.

**D-8. `command` does not depend on `store`.** `command`'s manifest names `algebra` and `peer`
only. It reaches store types through `peer`, as SPEC-16 MR-22 requires and as the TypeScript
`command` package does.

**D-9. `wasm.rs` and the `cdylib` stay in the facade.** The artifact keeps its name and path.
The `wasm32` build still compiles all four crates, so CI keeps that compile check. The
target-gated host dependencies (`tiny_http`, `ureq`, `tempfile`) move to `peer`'s manifest.

**D-10. `wrong-holders` belongs to `peer`, and the facade forwards it.**
`rhizomatic-peer` declares `wrong-holders = []`. The facade declares
`wrong-holders = ["rhizomatic-peer/wrong-holders"]` and keeps its dev-dependency on itself with
the feature on. The feature-off gate runs for the whole workspace. Reading two manifests is not sufficient: an
ordinary dependency in `command` could turn the feature on. The gate observes the build:

- on the real `clippy --lib` call, the compiler invocation of `rhizomatic-peer` has no
  `wrong-holders` feature (read from Cargo's JSON messages or its build plan);
- on the build of the `witness` test, it has the feature;
- a planted dependency in `command` that enables the feature makes the off gate fail.

**D-11. Tests and examples stay in the facade. Unit tests stay in their files.** `witness` and
`private_source` stay the only two `[[test]]` programs. Each member sets `autotests = false` and
has no `tests/` directory. The 29 unit tests stay where they are, because 23 of them use private
items of `memory_store.rs`. `algebra`, `store` and `peer` each gain one unit-test binary, and the facade loses its own:
a net of two more for a plain `cargo test`. `command` and the facade set `test = false` on their
libraries. The test-program check counts
`[[test]]` in every manifest and refuses a `tests/` directory in a member.

**D-12. A gate that selects tests by a filter states its package and requires a count.**
`tools/check-materialization-acceptance.mjs` runs two `--lib` filters. In a workspace a filter on
the wrong package matches no test and exits 0. Each such call names `-p <package>` and fails
unless the output reports exactly one named pass. D2 adds the count rule with
`-p rhizomatic`, the only package at that time, and tests the workspace form in a fixture. D3
changes the two selectors to `-p rhizomatic-algebra` and `-p rhizomatic-peer`. D2 sweeps every
`cargo test` call that has a filter.

**D-13. One Rust source map.** `tools/package-boundary-scan.mjs` has the map for TypeScript
(C-3). It gains the Rust map: module to crate to path. No tool names `implementations/rust/src`.
These read the map or `cargo metadata`:

- the inventory generator (`examples/command_inventory.rs`) and the boundary check, with their
  fixtures (`tools/check-rust-command-boundaries.test.mjs`, `tools/rust-inventory-adopt.test.mjs`);
- the wrong-holders check, the test-program check and `tests/reactor_deprecations.rs`;
- `rustIgnoredTests` in `tools/check-command-acceptance.mjs` and its test;
- `tests/private_source.rs`, which compiles five `algebra` files through `#[path]` literals
  (`:12-21`). D3 changes the five literals, and a check compares them with the map;
- the three measurement tools. Each copies every workspace manifest and every member source into
  its checkout. Each resolves through the map the three `algebra` files it patches (`sign.rs`,
  `b64u.rs`, `delta.rs`), the `command` file that the allocation probe changes
  (`materialization_input.rs`), and the hash of the original verifier;
- the cross-witness trigger text in `docs/process/agent-rules.md`.

D3 runs all three measurement tools, with the mutant that must fail.

**D-14. The inventory gains the crate of each export and a tier rule.**
`contracts/command/rust-exports.json` records the crate of each export (§7). The generator scans
every member. A path to another workspace crate is a workspace edge, not an external crate.

- Each crate root is keyed by its Cargo package id and its source path. Today the check gives the
  aggregate exception to any file with the base name `lib`
  (`tools/check-rust-command-boundaries.mjs:62`). After the split five files have that name. Only
  the facade root gets the exception.
- Each edge records two things: the route (the module that the file imports from) and the owner
  that defines the item. `command` may use an item that `store` defines when the route is
  `materialization_peer` (PK-3, MR-22). A check of the defining crate alone would refuse that.
- The check reads the manifest graph itself. It refuses a dependency that goes upward, a
  dependency that PK-2 forbids also when no file uses it, an edge that the member's manifest does
  not declare, and a lower module in a member's `use` line that no file of the crate uses.
- Tests that must fail when the rule is removed: a direct `command` to `store` dependency; an
  import in `command` of a `reactor` item through `peer`. The existing `materialization_peer`
  route must pass.

The regenerated record goes in its own commit.

**D-15. No behaviour or vector changes, and the facade grows by four named paths.** Stage D
changes no vector and no witness result. Every facade path of `57834ca` keeps its meaning, its
`cfg` and its doc visibility. The only additions are the four paths that D-6 names. The two
`reactor` names of D-7 keep their paths and now resolve to the definitions in `delta`. `docs/rust-witness.wasm` is not rebuilt.

## 3. The 16 items

| Item | Owner | Users | §7 case |
|---|---|---|---|
| `anchored_read` (the untimed form) | `algebra`, `anchored.rs` | `peer`: `materialize.rs` | 2 |
| `checked_through`, `answered_only`, `advance_capture`, `on_snapshots` | `store`, `store_fresh.rs` | `peer`: `store_views.rs` | 3 |
| `json_revision` | `store`, `store_fresh.rs` | `peer`: `store_views.rs` | new |
| `decode_materialization_snapshot_evidence` | `peer`, `materialization_source.rs` | `command`: three files | 4 |
| `CaptureBasisChecker`, `CaptureBasisChecker::validate` | `peer`, `materialization_source.rs` | `command`: three files | 4 |
| `canonical`, `canonical_guard`, `fields`, `get`, `text`, `bytes` | `algebra`, `evidence_codec.rs` | `peer`, `command` | new |
| `DeltaSet::without_verified_ids` | `algebra`, `set.rs` | `peer`: `durable_state.rs` | new |

Case 1 of §7 is D-7. It is a move, not a visibility change.

## 4. The stack

| PR | What | Reviewed by |
|---|---|---|
| D1 | D-7: the two manifest functions move to `delta.rs`, `pack.rs` imports from `delta`, the owner classification changes, and the inventory is regenerated. D-6: the three `internal` modules, the pinned record and its check, with permissions by owner. Still one crate. | Full review. |
| D2 | The Rust source map (D-13) and the tools that read it, the count rule (D-12) on `-p rhizomatic`, the keyed roots and routes of D-14 with the workspace layout tested in fixtures, and a tier check inside the one crate: no module uses a module of a higher tier. Still one crate. | Full review. |
| D3 | The workspace. Commit 1 moves the files with `git mv` and adds the manifests, the member `lib.rs` files and the facade, and changes paths, package selectors, gates and the five `#[path]` literals together. Commit 2 regenerates `rust-exports.json`. The gates run at the PR head. | Commit 1 by evidence (§5) and a full review of what is not a move. Commit 2 by its generator. |
| D4 | Documents: `implementations/rust/CLAUDE.md`, `AGENTS.md`, `docs/package-graph.md`. This plan is deleted and its decisions go to the proposal's record. | Read. |

D1 and D2 leave one crate, and each regenerates what it changes, so each is green alone. After D2 the split is a move plus the switch of selectors and paths.

## 5. Evidence for the move (D3, commit 1)

- **Files.** The D2 source set has 77 files to move: the 76 of today, plus the three internal
  modules of D1, less `lib.rs` and `wasm.rs`. Each is byte-identical to its file at the D2 head.
  The only permitted differences are the three `include_str!` literals of D-4. A script
  compares them. It fails on a planted changed byte and on a planted missing file.
- **The facade surface.** A record frozen at `57834ca` holds each facade path, the item that
  defines it, its `cfg` and its doc visibility. The head must give the same record, with
  exactly the four additions of D-6 and with the two `reactor` names mapped to their definitions
  in `delta`. This comparison is apart from the physical inventory rows, because a `pub mod` and a `pub use` are
  different rows with different ids.
- **The inventory.** Each existing row carries its source path, so the move changes existing
  rows. The expected D3 rows are derived from the D2 rows through the source map: the new crate
  and root identity, the new source path, and the resolved route of each row. The forwarding rows
  of the facade and the rows of the `internal` modules are listed apart. Every other difference
  is refused.
- **Types and traits.** A probe crate depends on the facade and on the tier crates. It proves
  that a type by a facade path and by a tier path is one type, and that a trait bound holds
  across both.
- **Paths.** `cargo check --all-targets` passes for the host with no change to a file under
  `tests/`, `examples/` or `tools/*.rs`, apart from the five `#[path]` literals and the constants
  that D2 moved to the map. The `wasm32` clippy and build pass.
- **The WASM artifact.** A test instantiates the freshly built module, finds `rhz_alloc`,
  `rhz_call` and `rhz_dealloc`, and runs one canonical vector.
- **The tests that ran.** `witness.json` lists commands, not tests, so it cannot show lost work.
  The evidence compares the names of the executed tests and the receipts of the vector cases
  with the D2 head, with canonical bytes where a vector gives them. It requires 2 unit tests in
  `algebra`, 26 in `store` and 1 in `peer`, and one named pass for each acceptance filter.
- **Pending.** The algebra-only anchored `l1-eval` run stays `pending` in
  `contracts/vector-packages.json` until a PR exercises it.

## 6. Gates and limits

- Every gate of `tools/precheck.mjs` and of the Rust CI jobs passes at each PR head: `fmt`,
  `clippy --all-targets`, the feature-off `clippy --lib`, `test`, the ignored views tests, the
  `wasm32` clippy and build, the boundary check and the acceptance tools.
- The machine that builds has little memory. A builder runs one cargo build at a time, with
  `CARGO_BUILD_JOBS=2` for a build that links tests, and deletes its target directory after.
- The estimate for a workspace is two more linked test binaries for a plain `cargo test`, and
  about 0.4 GB more per build directory. D3 measures a plain `cargo test` and `--all-targets`
  apart and records the numbers in its PR.
- The checks stop a mistake by an honest contributor. They do not stop deliberate deception.

## 7. Not in stage D

- No Rust SQLite store (deferred, 2026-11-20).
- No change to the Elixir and Haskell witnesses. They declare level 0.
- No crate is published.
- The `derived.from` defect (#168) and the SPEC-2 erratum (#169) are separate PRs.
