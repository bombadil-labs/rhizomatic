//! The Rust source files that Rust tests read by path. This is the one place that names them.
//! `tools/package-boundary-scan.mjs` checks that each value is what the Rust source map gives
//! (SPEC-19 D-13).

/// The source directory of every crate.
pub const SOURCE_DIRS: &[&str] = &[
    concat!(env!("CARGO_MANIFEST_DIR"), "/crates/algebra/src"),
    concat!(env!("CARGO_MANIFEST_DIR"), "/crates/command/src"),
    concat!(env!("CARGO_MANIFEST_DIR"), "/crates/peer/src"),
    concat!(env!("CARGO_MANIFEST_DIR"), "/crates/store/src"),
    concat!(env!("CARGO_MANIFEST_DIR"), "/src"),
];

/// The root file of every package.
pub const CRATE_ROOTS: &[&str] = &[
    concat!(env!("CARGO_MANIFEST_DIR"), "/crates/algebra/src/lib.rs"),
    concat!(env!("CARGO_MANIFEST_DIR"), "/crates/command/src/lib.rs"),
    concat!(env!("CARGO_MANIFEST_DIR"), "/crates/peer/src/lib.rs"),
    concat!(env!("CARGO_MANIFEST_DIR"), "/crates/store/src/lib.rs"),
    concat!(env!("CARGO_MANIFEST_DIR"), "/src/lib.rs"),
];

/// The module `reactor`.
pub const REACTOR_RS: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/crates/peer/src/reactor.rs");
