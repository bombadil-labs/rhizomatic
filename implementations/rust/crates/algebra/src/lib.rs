//! Rhizomatic (Rust), the algebra tier: deltas, canonical bytes, hashes,
//! signatures, terms, schemas and their evaluation.
//! SPEC-19 stage D: the facade crate `rhizomatic` re-exports each public module of this crate.

// Nothing in the crate may call a deprecated item (tests/reactor_deprecations.rs).
#![forbid(deprecated)]

#[doc(hidden)]
pub mod algebra_internal;
pub mod alias;
pub mod anchored;
pub mod b64u;
pub mod cbor;
#[doc(hidden)]
pub mod delta;
pub mod eval;
pub mod evaluation_budget;
pub mod evidence_codec;
pub mod hash;
pub mod hview;
pub mod hview_envelope;
pub mod json_profile;
pub mod lens_binding;
pub mod parse_error;
pub mod pred;
pub mod reading_appearance;
mod reading_budget;
mod reading_wire_budget;
#[doc(hidden)]
pub mod resolution;
pub mod resolve_evidence;
pub mod schema;
pub mod schema_deltas;
pub mod set;
pub mod sign;
pub mod strict;
pub mod term_io;
pub mod term_json;
pub mod types;
