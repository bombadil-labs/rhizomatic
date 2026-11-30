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

## The Rust source map (SPEC-19 D-13)

`rustMap` in `tools/package-boundary-scan.mjs` is the one place that says where a Rust module
lives. It gives each module (a file stem) one crate: `algebra`, `store`, `peer`, `command` or the
facade (`lib`, the facade root, and `wasm`). It gives each crate a package name and a directory.
A crate's source root is the directory `src` under `<directory>/<crateDirectory(crate)>`. In stage
D2 every crate is in the package `rhizomatic`, with one source root. D3 changes the four package
names and `crateDirectory`, and nothing else in the map.

The map is the source of truth for the assignment. The boundary gate checks it against the other
source: each row of the live inventory has an owner from the owner function of
`examples/command_inventory.rs`, and that owner's card in `contracts/command/BOUNDARIES.json`
has a `package`. For every row of a module outside the facade, that package must be the module's
crate in the map. Re-export rows are not compared, because their owner is the owner of the
target. The gate also refuses a row whose file is not the map's file of its module, and a row
whose package is not the map's package of that module.

`node tools/check-package-graph.mjs` runs `checkRustSourceMap`. It refuses:

- a file or a directory in a source root that the map does not name, and a module of the map
  with no file;
- a constant of `implementations/rust/tests/support/rust_source.rs` whose value differs from the
  map. That file is the one place where a Rust test reads Rust source by path. Its constants are
  `SOURCE_DIRS`, `CRATE_ROOTS` and `REACTOR_RS`, each written as
  `concat!(env!("CARGO_MANIFEST_DIR"), "<path>")` or a slice of them;
- a `#[path = "..."]` of a Rust test or example that leaves `tests` and `examples` and does not
  name the map's file of the module with that file name. This covers the five literals of
  `tests/private_source.rs`. A path attribute in another form, such as inside `cfg_attr`, is
  refused;
- a Rust source path in a file of the tools, CI, `docs/process`, or the Rust tests and examples.
  The scan reads each line as text, comments included, in three forms: the Rust directory
  followed by `/src`;
  `src/<module>.rs` for a module of the map; and a quoted string that is `src`, starts with
  `src/`, `/src` or `../src`, or ends with `/src`, unless it ends with a TypeScript or JavaScript
  extension. Two exact lines that join a TypeScript root are pinned. The map, the shared read file
  and `tools/check-rust-source-map.test.mjs` are exempt.

The scan does not read a path built from smaller parts, such as `'sr' + 'c'`, or a path held in a
file outside its scope: the Rust production source, the manifests, the documents of
`implementations/rust`, `docs/package-graph.md` and the history. It stops an honest mistake. It
does not stop deception.

The tools read the map: the generator reads `cargo metadata`, and the boundary check, the
wrong-holders check, the test-program check, the `#[ignore]` scan of
`tools/check-command-acceptance.test.mjs` and the three measurement tools read the map. Each
measurement tool copies every manifest and every source root of the map, and finds through the
map the files that it patches.

## Crates, routes and tiers (SPEC-19 D-14)

The generator reads every workspace member from `cargo metadata`. Each row records its `crate`
(the package name). Each `crate::` dependency row also records its `route`, the module that the
file names after the root aliases are resolved, and `definedAt` and `definitionOwner`, the item
that defines the name after the public re-exports of modules are followed. A path through another
workspace crate (`rhizomatic_algebra::types`) is the same edge as `crate::types`, because a module
name is unique in the workspace. The generator refuses a module that two crates declare.

The generator also reports a crate table: each package, its root file, whether it is the facade
(the package at the workspace root), and the workspace packages that its manifest declares as
ordinary dependencies. The gate keys each root by package and path, not by the base name `lib`.
Only the facade root has the region `compatibility-aggregate`. A member root has the region
`crate-root`; its import rows may cross owners, but each lower module in them must be the route of
a row of another file of the same crate.

The gate refuses:

- a module that uses a module of a higher tier (`algebra` < `store` < `peer` < `command`), by its
  route or by the crate that defines the item. The facade is above every tier. The route
  exception below never lifts this rule;
- a route into a crate that the file's crate may not depend on (`rustCrateDependencies`;
  `command` does not depend on `store`, D-8);
- an item that another crate defines, reached through a route, when the file's crate may not
  depend on that crate or the file's owner may not depend on the defining owner. The exception
  is `rustRoutes`: through `materialization_peer`, `command` may reach items that `reactor` and
  `storage` define, and through `resolve_evidence`, items that `algebra` defines (SPEC-16 MR-22,
  the C-16 aliases of TypeScript). Inside one crate the owner rules apply hop by hop, as before;
- a manifest dependency that goes upward or sideways, or that PK-2 forbids, also when no file uses
  it;
- a route into another package that the file's manifest does not declare;
- a lower module in a member root's `use` line that no file of the crate uses.

The D1 rules for the internal modules stay as they are. The workspace layout is tested in
fixtures only: four member crates under `crates/` and the facade at the root.

## The frozen facade record

`contracts/command/rust-facade.json` lists every path of the facade: each public module of the
facade root, each public item of that module with its methods and trait items, and each root
item. For each path it records the item that defines it, its kind, its cfg and whether it is
`doc(hidden)`. The methods of a type that another path re-exports are not listed; the type is.
The gate compares the live facade with the file and refuses any difference. D3 must leave the file
unchanged. `node tools/check-rust-command-boundaries.mjs --adopt-facade` rewrites it, only for a
reviewed change of the facade.

## The count rule (SPEC-19 D-12)

A tool that runs `cargo test` with a filter names the package with `-p` and calls
`requireNamedPasses` of `tools/cargo-test-count.mjs` on the output. The package comes from the
map: the facade holds the test programs, and a unit test is in the package of its module. A
filter that names one test must match exactly one started test. A filter that names a module
must match at least one. In both, the passes that cargo reports must equal the started tests, and
every started test must match a filter. `tools/cargo-test-count.test.mjs` proves that a filter on
the wrong package of a two-package workspace passes cargo with zero tests and fails the count. It
also sweeps the tools for a `cargo test` call with `--lib` or `--test` and no `-p`, and checks the
`-p` of the CI and agent-rules lines. The sweep reads `['test', ...]` arrays in `tools/*.mjs`; a
call built another way is not read.
