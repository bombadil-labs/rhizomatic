//! Rhizomatic (Rust), the command tier: command descriptions and the
//! materialization commands.
//! SPEC-19 stage D: the facade crate `rhizomatic` re-exports each public module of this crate.
//! A lower crate's modules come into this root by private `use` lines, so a file names them as
//! `crate::<module>` (D-4).

// Nothing in the crate may call a deprecated item (tests/reactor_deprecations.rs).
#![forbid(deprecated)]

pub mod command;
pub mod command_data;
pub mod derivation;
mod materialization_basis;
pub mod materialization_command;
pub mod materialization_data;
mod materialization_evidence;
pub mod materialization_input;
pub mod materialization_lifecycle;
pub mod materialization_result;
mod materialization_values;

use rhizomatic_algebra::{
    algebra_internal, anchored, cbor, delta, eval, evaluation_budget, evidence_codec, hash, hview,
    json_profile, pred, resolution, resolve_evidence, schema, schema_deltas, set, sign, types,
};
use rhizomatic_peer::{
    materialization_peer, materialization_source, materialize, ordinary_journal_peer,
    peer_internal, principal, reactor, signed_loose_admission, single_peer,
};
