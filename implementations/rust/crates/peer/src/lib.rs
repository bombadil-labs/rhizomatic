//! Rhizomatic (Rust), the peer tier: the reactor, admission, journals,
//! materialization sources and the HTTP binding.
//! SPEC-19 stage D: the facade crate `rhizomatic` re-exports each public module of this crate.
//! A lower crate's modules come into this root by private `use` lines, so a file names them as
//! `crate::<module>` (D-4).

// Nothing in the crate may call a deprecated item (tests/reactor_deprecations.rs).
#![forbid(deprecated)]

pub mod arrival;
#[doc(hidden)]
pub mod durable_state;
pub mod entry;
#[doc(hidden)]
pub mod erasure_filter;
// The HTTP binding is host-only (tiny_http/ureq do not build on wasm32).
#[cfg(not(target_arch = "wasm32"))]
pub mod http;
pub mod materialization_control;
pub mod materialization_peer;
pub mod materialization_source;
pub mod materialize;
#[doc(hidden)]
pub mod ordinary_journal;
pub mod ordinary_journal_peer;
#[doc(hidden)]
pub mod ordinary_quota;
pub mod peer;
#[doc(hidden)]
pub mod peer_identity;
#[doc(hidden)]
pub mod peer_internal;
#[doc(hidden)]
pub mod peer_state;
pub mod permanent_journal;
pub mod preflight;
#[doc(hidden)]
pub mod principal;
pub mod reactor;
#[doc(hidden)]
pub mod signed_loose_admission;
pub mod single_peer;
pub mod store_read;
pub mod store_views;

use rhizomatic_algebra::{
    algebra_internal, anchored, cbor, delta, eval, evidence_codec, hash, hview, json_profile, pred,
    resolution, schema, set, set::DeltaSet, sign, term_io, term_json, types, types::Delta,
};
use rhizomatic_store::{
    materialization_store, pack, store, store_conformance, store_follow, store_fresh, store_held,
    store_internal, store_with_snapshot,
};
