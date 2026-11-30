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

The facade crate holds `lib` and `wasm` only. The check pins that list itself; it does not read
it from the map. A map that gives another module to the facade is refused.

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
  and `tools/check-rust-source-map.test.mjs` are exempt;
- a shell word `src`, `./src` or `src/...` in a command: a line of a `run:` step of a workflow,
  inline or in its block. A block header is `|` or `>`, with a chomping indicator (`-`, `+`), an
  indentation digit, or both in either order, and an optional comment; an empty `run:` value is
  read like a block. Any other header that starts with `|`, `>` or `#` is refused. A line deeper
  than the key of an inline `run:` continues that command, and is refused: write it as a block; a line of a shell script; or a quoted string of a tool or a Rust test
  that also names `cargo` or `implementations/rust`. `find src -type f` is such a word. A word
  that ends with a TypeScript or JavaScript extension is not read. No line is pinned today.

The scan does not read a path built from smaller parts, such as `'sr' + 'c'`, a command string
that names neither `cargo` nor `implementations/rust`, or a path held in a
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
(the package at the workspace root), the workspace packages that its manifest declares as
ordinary dependencies, and those of every kind (ordinary, build and dev). The gate keys each root
by package and path, not by the base name `lib`. Only the facade root has the region
`compatibility-aggregate`. A member root has the region `crate-root`. The import rows of a root
may cross owners. The owner rules do not apply to a root, because a root has no owner of its own.
Every other rule applies to the rows of a root: the tier rule, the crate rules of its routes and
the declared manifest edge. A file that uses a name of the root is checked by the owner rules.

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
- a manifest dependency that goes upward or sideways, or that PK-2 forbids, of any kind (ordinary,
  build or dev), also when no file uses it. The facade may depend on every tier crate;
- a route into another package that the file's or the root's manifest does not declare, a facade
  re-export included;
- a member root with any item other than `mod` declarations (with their attributes) and private
  `use` lines; inner attributes are allowed. A member root has no `pub use`; only the facade root
  re-exports (D-4, D-5, D-6). The generator refuses the root;
- a lower module in a member root's `use` line that no file of the crate names by its module
  path, and a lower item in that line that no file names by its crate-root name (`crate::Delta`).
  A file that uses another item of the same module does not count.

The D1 rules for the internal modules stay. In a workspace, the root of the provider package may
declare its internal module as `#[doc(hidden)] pub mod <x>_internal`. The check reads the
attribute from the lines directly above `pub mod <x>_internal;`, each starting with `#[`; a
comment line ends the run, so a commented-out attribute does not count. A member root may bring
it in with a private `use` line. Each file still imports each function by name. A facade module or
re-export of an internal module is refused, and so is a provider declaration without
`#[doc(hidden)]`. The compile-fail probes take the place of each internal module from the map.
In one crate a facade import of it is private (E0603). In a workspace the facade has no such name
(rustc 1.100.0): an import through it gives E0432 "could not find `<module>` in `rhizomatic`",
an import of it gives E0432 "no `<module>` in the root", and a call through it gives E0433. A
consumer of the tier package reaches it. A workspace fixture that cargo builds proves each of
these diagnostics.

The workspace layout is tested in fixtures only: four member crates under `crates/` and the
facade at the root.

## The frozen facade record

`contracts/command/rust-facade.json` lists every path of the facade whose every segment is
public: each public module of the facade root; each public item of that module; each variant of a
public enum; each item of a public trait; each public method, associated constant and associated
type of an inherent impl of a public type of the same file; each root re-export; and each public
item declared in the root. For each path it records the item that defines it, its kind, its cfg
and whether it is `doc(hidden)`. It does not list a trait impl, which adds no path, or the methods
and variants of a type that another path re-exports; the type is listed. A macro definition in a
production file is refused, because the record does not read macro paths; there is none today.
An inherent impl with a public item for a type that its file does not define is refused, because
the record reads public methods only beside their type. The pinned list of exceptions is empty:
no such impl exists today.
The gate compares the live facade with the file and refuses any difference. D3 must leave the file
unchanged. `node tools/check-rust-command-boundaries.mjs --adopt-facade` rewrites it, only for a
reviewed change of the facade.

## The count rule (SPEC-19 D-12)

A tool that runs `cargo test` with a filter names the package with `-p` and calls
`requireNamedPasses` of `tools/cargo-test-count.mjs` on the output. The package comes from the
map: the facade holds the test programs, and a unit test is in the package of its module. A
filter for one test is its full path, run with `--exact`, and exactly one started test must have
that name. A filter that names a module must match at least one started test. In both, the passes
that cargo reports must equal the started tests, and every started test must match a filter.

`requireNamedPasses` refuses an empty name list. A shell step pipes the output into `node tools/cargo-test-count.mjs --exact <path>...` or
`--some <filter>... --passes <n>`. The CI cost rails do so with their two exact names, and the
agent rules do so for the cost rails and for `store_cost::`, with the number of its tests.

`tools/cargo-test-count.test.mjs` proves that a filter on the wrong package of a two-package
workspace passes cargo with zero tests and fails the count. It sweeps the tools: the line of each
`['test', ...]` array with `--lib` or `--test` must name `-p` from the map and hold one count call.
The sweep parses each array as tokens: it splits at top-level commas and trims whitespace, tabs
and newlines included, and it refuses an element that is not a quoted string, a name, a spread
`...name` or a call `name('text')`. It splits the count call's arguments the same way: the first is the run (or the name given to it on the
line), and the second, its own name list, must equal the filters of the array: the same spread
list, or an array literal of the same strings in order. A call with `--exact` counts
one pass per filter; a call without it counts module filters. It checks that the CI and
agent-rules lines name the facade package and pipe into the count, and that the `store_cost::`
count equals the tests of `tests/store_cost.rs`. The sweep reads `['test', ...]` arrays in
`tools/*.mjs`; a call built another way is not read.

## The wrong-holders manifests

In every manifest of the layout (the root and every member), the text `wrong-holders` may appear
only in pinned lines, each once in its section. A manifest with no pinned line, such as
`command`'s, may not contain the text at all. In one crate: the facade's `wrong-holders = []` in `[features]`. In the workspace form
of D-10: `rhizomatic-peer`'s `wrong-holders = []` and the facade's
`wrong-holders = ["rhizomatic-peer/wrong-holders"]`, each in `[features]`. In both: the facade's
`rhizomatic = { path = ".", features = ["wrong-holders"] }` in `[dev-dependencies]`. Any other
line with the text is refused, a `default` entry included. The layout selects the form. These
rules read text. D3 adds the check of the build that D-10 requires: which features Cargo actually
enables for `rhizomatic-peer` in the feature-off clippy and in the `witness` build.

## The D3 handoff, measured

A dry run set `rustMap` to its D3 values (the four tier packages renamed, `crateDirectory` giving
`crates/<crate>`), with the files not moved, and ran every Rust-side tool test and gate. For the
wrong-holders tests, a scratch copy of the `store_views` file stood at its D3 place during the run
and was removed after. Every fixture test passed, including both wrong-holders forms and the
workspace probe diagnostics. Each failure that remained was caused by a file that is not moved
yet:

- `check-package-graph.mjs` and `check-rust-source-map.test.mjs` (live tree): the source root
  of `algebra` under `crates/` does not exist;
- `check-rust-command-boundaries.mjs` and the two live tests of `rust-inventory-adopt.test.mjs`:
  the workspace has one package, and the file that the map gives `algebra_internal` does not
  exist;
- `check-rust-command-boundaries.test.mjs`, two live probes: the facade still holds the internal
  modules privately. `use rhizomatic::<x>_internal;` gives E0603 where the moved facade gives
  E0432, and the call of "a consumer of rhizomatic cannot construct a CaptureBasisChecker through
  peer_internal" gives E0603 where the moved facade gives E0433. The expected codes already
  follow the map, so after the move they pass with no edit;
- `check-rust-test-programs.test.mjs` and `check-rust-wrong-holders.test.mjs`, the live tests
  only: the member manifests do not exist;
- `check-command-acceptance.test.mjs`, the `#[ignore]` scan: the member source roots do not exist.

No tool failed for another reason, and no tool test needs an edit in D3. D3 must still make these
edits, which a dry run cannot show:

1. In `rustMap`: the four package names and `crateDirectory`, as in the dry run.
2. `tests/support/rust_source.rs`: five `SOURCE_DIRS`, five `CRATE_ROOTS`, and `REACTOR_RS` at the
   file that the map gives `reactor`.
3. The five `#[path]` literals of `tests/private_source.rs`.
4. The manifests: each member sets `autotests = false` under `[package]` and has no `tests`
   directory. `rhizomatic-peer` declares `wrong-holders = []`, and the facade's `[features]` line
   becomes `wrong-holders = ["rhizomatic-peer/wrong-holders"]`. No member declares a dependency,
   of any kind, that PK-2 or D-8 forbids.
5. The member roots: only `mod` declarations and private `use` lines. Each provider root declares
   `#[doc(hidden)] pub mod <x>_internal`. Each root's `use` lines name exactly the lower modules
   and items that its files use.
6. The facade root re-exports whole modules and keeps `rust-facade.json` unchanged.
7. `rust-exports.json` regenerated in its own commit.
8. The three `include_str!` depths (`eval.rs:1269`, `eval.rs:1478`,
   `materialization_source.rs:878`).
9. The build observation of D-10: the features of `rhizomatic-peer` in the feature-off clippy and
   in the `witness` build, and a planted dependency in `command` that enables `wrong-holders`,
   which must turn the feature-off gate red. The text rules above do not replace it.
10. Each member manifest passes the member-manifest checks: `autotests = false` under
    `[package]`, no `tests` directory, no forbidden dependency of any kind, and no line with
    `wrong-holders` outside the pinned lines.
