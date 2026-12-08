# Rust Implementation — Working Notes

One of two parallel witnesses to the Rhizomatic spec (the other is [`../ts`](../ts)).
Read the root [../../CLAUDE.md](../../CLAUDE.md) first — the workflow loop and parity contract
govern here. This file is only the Rust-specific usage patterns.

## Stack

- **Rust, edition 2021, toolchain 1.100.0.** CI pins it, and `AGENTS.md` ("Commands") says how to
  install it. CI checks the Linux host build and the browser WASM target. The Windows GNU setup
  below is for Windows workstations only.
- **blake3** for hashing and **ed25519-dalek** for signatures. Crypto primitives we *consume*.
- **serde_json** and **hex**: every tier crate depends on both, and the facade uses `serde_json`
  in `wasm.rs`.
- The canonical CBOR encoder is **hand-rolled** (`crates/algebra/src/cbor.rs`), not
  `ciborium`/`serde_cbor`. It must reproduce the TypeScript encoder byte for byte, and the only
  way to guarantee that is to own both.

## Commands

On the owner's machine, run only the test modules of your change and `cargo fmt --check`
(`docs/process/agent-rules.md`, "The bar"). CI runs the whole workspace green-gate on each pull
request: `cargo fmt --check`, `cargo clippy --all-targets -- -D warnings`, and `cargo test`, in
`implementations/rust`. Every package is a default member, so each command covers the whole
workspace. CI also runs these, in the same directory:

- `cargo clippy --lib -- -D warnings`: the feature-off gate (no `wrong-holders`).
- `node ../../tools/check-rust-workspace.mjs`, after `cargo test`
  (`../../tools/rust-command-boundaries.md`).
- `RUSTDOCFLAGS="-D warnings" cargo doc --no-deps`, for the host and for
  `--target wasm32-unknown-unknown`. A broken intra-doc link fails it.

On Linux, install through rustup if needed and put `~/.cargo/bin` on `PATH`.
On the Windows workstation where rustup lives under scoop, use this setup (PowerShell):

```powershell
$env:RUSTUP_HOME = "$env:USERPROFILE\scoop\persist\rustup\.rustup"
$env:CARGO_HOME  = "$env:USERPROFILE\scoop\persist\rustup\.cargo"
$env:PATH = "$env:CARGO_HOME\bin;$env:USERPROFILE\scoop\apps\gcc\current\bin;$env:PATH"
cargo fmt --check
cargo clippy --all-targets -- -D warnings
cargo test
```

The Windows GNU target also needs gcc on `PATH`; scoop registered it as a PATH entry rather than
a shim.

### The WASM witness

The facade package `rhizomatic` also builds for `wasm32-unknown-unknown` (cdylib), so the
interactive tour (`docs/`) can run the Rust witness in the browser next to the TypeScript one.
The build compiles the four tier crates into the facade's one module. Run it at the workspace
root:

```powershell
rustup target add wasm32-unknown-unknown   # once
cargo build --release --target wasm32-unknown-unknown
Copy-Item target\wasm32-unknown-unknown\release\rhizomatic.wasm ..\..\docs\rust-witness.wasm
```

The ABI lives in the facade's `src/wasm.rs` (JSON request/response over a hand-rolled (ptr, len)
interface — no wasm-bindgen). `crates/peer/src/http.rs` is host-only (`#[cfg]`-gated), and so are
the peer crate's `tiny_http`, `ureq` and `tempfile` dependencies. CI clippy-checks and builds the
wasm target in the Rust job. The job `Decide what runs` in `ci.yml` decides when that job runs.
After the build, this command checks the fresh module:

```
node ../../tools/check-rust-wasm-artifact.mjs target/wasm32-unknown-unknown/release/rhizomatic.wasm
```

## Conventions

- **Bytes are `Vec<u8>`/`&[u8]` internally; hex `String` only at boundaries** (vectors, ids, sigs).
- **No `unsafe`. Pure functions, no I/O in the core** (L0–L2). Tests may read `../../vectors`.
  The single exception: the facade's `src/wasm.rs` may use `unsafe` for raw-pointer marshaling at
  the WASM boundary — and nowhere else.
- Reject illegal input at construction (return `Result`, never panic on bad data): NaN/±Infinity,
  empty pointer lists, empty role/context (SPEC-4 §2: reject, never repair).
- Boring over clever at L0–L2. This code should be re-readable by a TypeScript author — mirror the
  module names and function names of `../ts` where it aids cross-reading.

## Layout

`implementations/rust` is one Cargo workspace (SPEC-19 stage D; the decisions D-1 to D-15 are in
`../../spec/19-packages.PROPOSAL.md` §10.3).

```
Cargo.toml      the facade package `rhizomatic` and the [workspace]: members, default-members,
                shared dependency versions and the profiles
src/
  lib.rs        the facade root: `pub use rhizomatic_<crate>::<module>;` for each public module,
                and the 42 root `pub use` lines. It re-exports no `<tier>_internal` module.
  wasm.rs       the WASM ABI, the facade's only module of its own
crates/
  algebra/      rhizomatic-algebra: deltas, canonical bytes (cbor.rs), hashes, signatures, terms,
                schemas and their evaluation
  store/        rhizomatic-store: the SPEC-18 store interface (store.rs), the memory reference
                store (memory_store.rs), packs and the store conformance runner
  peer/         rhizomatic-peer: the reactor, admission, journals, materialization sources, the
                store-backed read (store_read.rs) and the HTTP binding (http.rs)
  command/      rhizomatic-command: command descriptions and the materialization commands
tests/          the facade's two test programs (AGENTS.md, "Build size")
examples/       fixtures and the export inventory generator (command_inventory.rs)
```

- Each member is `crates/<crate>/` with `Cargo.toml` and `src/lib.rs`, its member root.
- A member root declares its modules. Its private `use` lines bring the modules of lower crates
  into the root, so a file names them as `crate::<module>` (D-4).
- The tier order is `algebra` < `store` < `peer` < `command`. `command` does not depend on
  `store`; it reaches store types through `peer` (D-8).
- `algebra`, `store` and `peer` each have a `#[doc(hidden)] pub mod <tier>_internal` for the
  functions that a higher tier calls (D-6).
- `rustMap` in `../../tools/package-boundary-scan.mjs` gives each module its crate.
  `../../docs/package-graph.md` says how to add a module.
- Unit tests stay in their files: `algebra` has 3, `store` 26 and `peer` 1.
- The facade's `tests/` holds the two test programs. `examples/command_fixture.rs` is also a test
  target (`test = true` in `Cargo.toml`) and holds 5 tests.

```
tests/          each file is a module of a test program, almost always witness.rs (AGENTS.md, "Build size");
                run one with `cargo test cbor::`
  witness.rs    the test program: one `mod` line per file
  private_source.rs  the second program, for tests that compile private member files as modules
  cbor.rs       encoder vs. external ground-truth (RFC 8949 Appendix A)
  vectors.rs    loads ../../vectors/l0-delta and asserts byte-exact parity
  store_vectors.rs  every script and scope case of ../../vectors/store on the memory store
  store_broken.rs   stores with one fault each; the conformance runner must fail each one
  store_runner.rs   the conformance runner's own rules, against a class-proven stand-in store
  store_runner_rules.rs  the runner-rules table: one wrong store per runner rule (README §8)
  store_feed_rules.rs    the change-feed rules table (README §3.9, §8), broken feeds, controls
  store_feed.rs     the memory store's feed where the vectors cannot reach: bounds, options, purged ids
  store_cost.rs     the cost rail: index work does not grow with unrelated deltas; nothing scans;
                    building a scope source, a feed window read and appends under bounded
                    retention scale linearly, timed at N and 8N
  store_open.rs     schemes, requirements, close, and an anchored read over a fetched scope
  store_rounds.rs   every case of ../../vectors/store/rounds.json read five ways, wrong readers,
                    wrong memos, what the memo saves, cost
                    the memo count a read reports, the full-surface read
  store_read_families.rs  the existing read families a second time through a memory store
  reactor_deprecations.rs  the whole-set Reactor methods are deprecated; the crate forbids their use
```
