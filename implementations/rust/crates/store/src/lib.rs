//! Rhizomatic (Rust), the store tier: the SPEC-18 store interface, the memory
//! reference store and its conformance runner.
//! SPEC-19 stage D: the facade crate `rhizomatic` re-exports each public module of this crate.
//! A lower crate's modules come into this root by private `use` lines, so a file names them as
//! `crate::<module>` (D-4).

// Nothing in the crate may call a deprecated item (tests/reactor_deprecations.rs).
#![forbid(deprecated)]

pub mod materialization_store;
pub mod memory_store;
pub mod pack;
pub mod store;
pub mod store_admission;
pub mod store_conformance;
pub mod store_digest;
pub mod store_follow;
pub mod store_fresh;
pub mod store_held;
#[doc(hidden)]
pub mod store_internal;
pub mod store_open;
pub mod store_with_snapshot;

use rhizomatic_algebra::{cbor, delta, hash, json_profile, set, types};
