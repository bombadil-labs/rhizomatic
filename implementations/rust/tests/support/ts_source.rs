//! The TypeScript source files that Rust tests read by path. This is the one place that names
//! them. `tools/package-boundary-scan.mjs` checks that each path is the file that its key names in
//! the package map (SPEC-19 C-3).

/// The key `storage/store.ts`: the store interface, with its fault unions.
pub const STORE_TS: &str = concat!(
    env!("CARGO_MANIFEST_DIR"),
    "/../ts/packages/store/src/storage/store.ts"
);
