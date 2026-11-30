# Rust command boundary gate

Run `node tools/check-rust-command-boundaries.mjs` and
`node --test tools/check-rust-command-boundaries.test.mjs` from the repository root.
The gate builds the `syn` inventory example for the executable host target and uses
Cargo's reported executable path, including when a custom target directory is set.

The scanner reads every production source cfg region, including host and WASM
branches. The gate compares live public symbol ownership and dependency records
with `contracts/command/rust-exports.json`. Reviewed contract classifications and
semantic descriptions remain separate from generated structural facts.
Dependency permission comes from `contracts/command/BOUNDARIES.json`.

The root module can reexport bindings. The WASM transport adapter can call its
existing delta, syntax, schema and resolution owners. Neither exception applies to
ordinary semantic modules. Host filesystem and HTTP facilities are permitted at
named adapter functions; importing or calling those functions from semantic code
is rejected. Crypto dependencies are limited to their implementing modules.
Standard library containers, string/number codecs and memory operations are
allowed. The memory store (`memory_store.rs`) may hold its shared in-process state
behind `std::sync::Mutex`; environment, clocks, process spawning and filesystem access are not
implicit semantic capabilities.

The cross-tier functions of SPEC-19 PK-13 are in three `pub(crate)` modules:
`algebra_internal`, `store_internal` and `peer_internal`. Each function forwards to one
`pub(crate)` item. `contracts/command/rust-internal.json` is reviewed by hand, and `--adopt`
never writes it. It lists each function, the item it forwards to, and the owners that may import
it. The gate refuses:

- an import or call of an internal function by an owner that the record does not name, also when
  that owner is in a permitted tier;
- a public module or a re-export that exposes an internal module or function;
- a use of a forwarded item from another tier than its own. For a method, the gate reads the
  source text, because the inventory has no row for a method call. An internal module belongs to
  its tier and gets no exemption: each internal function uses only its own item, and that item
  is in the same tier;
- a forwarded item that is public, or a public re-export of one. The item stays `pub(crate)` or
  narrower;
- an internal function that the record does not list, a record entry with no function, and a
  function that does not call its item.

The record also names the existing hidden exports `ViewSizes` and `StoreViews::sizes`, which
stay as they are. Compile-fail probes in the test file compile small consumer crates with
`rustc` against the facade library that the inventory build already made. A consumer cannot
import `advance_capture` by any facade path, cannot import an internal module, and cannot make a
`CaptureBasisChecker`. A control probe that names the checker and calls `validate` compiles.
The probes run on the host target. They skip `wasm`, which exists only on `wasm32`. Each probed
module must resolve, and an import may fail only because the name is private or absent from a
module that exists.

The gate and its probes run on Linux and macOS only. The process helper that builds the
inventory refuses Windows, and CI runs the gate on Ubuntu.

Tests use temporary Rust source trees, processed by the real scanner. They cover
upward dependencies, aliases, type paths, cfg branches, macro arguments, ambient
host access, unknown syntax/import forms, and stale or invalid inventories. These
small source trees exercise scanning and ownership; they are not compiled Rust
programs. The real witness is compiled and tested separately.

This is source AST enforcement. It does not prove compiler trait resolution,
method-dispatch purity, foreign dependency internals, or arbitrary transitive
purity. In particular, permitted containers may use internal randomized hashing;
canonical output and ingestion-order conformance remain separate obligations.
Unknown production modules, redirected module files, foreign interfaces and unsupported macro/import forms fail closed. Procedural attributes and derives are rejected; only the explicitly supported built-in forms are accepted, including recursively checked cfg_attr branches.
