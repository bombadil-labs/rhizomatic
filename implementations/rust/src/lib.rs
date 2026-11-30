//! Rhizomatic reference implementation (Rust) — one of two parallel witnesses to the spec.
//! Module names mirror `../ts/src` to aid cross-reading. See the root CLAUDE.md.

// Nothing in the crate may call a deprecated item: the whole-set `Reactor` methods stay for
// consumers until slice 5, and the crate reads through the store or `pub(crate)` accessors.
// `tests/reactor_deprecations.rs` measures that this holds for every way a call can be written.
#![forbid(deprecated)]

pub mod alias;
pub mod anchored;
pub mod arrival;
pub mod b64u;
pub mod cbor;
pub mod command;
pub mod command_data;
#[doc(hidden)]
pub mod delta;
pub mod derivation;
#[doc(hidden)]
pub mod durable_state;
pub mod entry;
#[doc(hidden)]
pub mod erasure_filter;
pub mod eval;
pub mod hash;
#[doc(hidden)]
#[doc(hidden)]
#[doc(hidden)]
#[doc(hidden)]
pub mod ordinary_journal;
pub mod ordinary_journal_peer;
#[doc(hidden)]
pub mod signed_loose_admission;
// The HTTP binding is host-only (tiny_http/ureq do not build on wasm32).
#[cfg(not(target_arch = "wasm32"))]
pub mod http;
pub mod hview;
pub mod json_profile;
pub mod lens_binding;
pub mod materialize;
pub mod memory_store;
#[doc(hidden)]
pub mod ordinary_quota;
pub mod pack;
pub mod parse_error;
pub mod peer;
#[doc(hidden)]
pub mod peer_identity;
#[doc(hidden)]
pub mod peer_state;
pub mod permanent_journal;
pub mod pred;
pub mod preflight;
#[doc(hidden)]
pub mod principal;
pub mod reactor;
#[doc(hidden)]
pub mod resolution;
pub mod schema;
pub mod schema_deltas;
pub mod set;
pub mod sign;
pub mod single_peer;
pub mod store;
pub mod store_admission;
pub mod store_conformance;
pub mod store_digest;
pub mod store_follow;
pub mod store_fresh;
pub mod store_held;
pub mod store_open;
pub mod store_read;
pub mod store_views;
pub mod store_with_snapshot;
pub mod strict;
pub mod term_io;
pub mod term_json;
pub mod types;
#[cfg(target_arch = "wasm32")]
pub mod wasm;

pub use alias::{relation_signature, relation_signature_canonical_hex};
pub use arrival::{plan_arrivals, ArrivalCursor, ArrivalPlan, ArrivalRecord};
pub use delta::{canonical_bytes, canonical_hex, compute_id};
pub use derivation::{verify_pure_derivation, BindingSpec, DerivationHost};
pub use entry::{bundle_entry_status, loose_entry_status, LooseEntryStatus};
pub use eval::{
    alias_closure, eval_term, expand_aliased, governed_deltas, latest_by_key, result_canonical_hex,
    ChildKey, ChildMemo, ChildValue, EvalResult, GroupKey, MaskPolicy, PruneKeep, Term,
};
#[cfg(not(target_arch = "wasm32"))]
pub use http::{offer_for, pull_from_url, serve_peer};
pub use hview::{hview_canonical_hex, HVEntry, HView};
pub use lens_binding::{load_lens_binding, publish_lens_binding_claims, LensBinding};
pub use materialize::{is_root_anchored, LoweredProgram, MaterializationChange};
pub use memory_store::{
    memory_store_profile, MemoryStore, MemoryStoreOptions, StoreMeter, MEMORY_STORE_FORMAT,
};
pub use pack::{pack_id, pack_set, unpack_set};
pub use parse_error::{ParseError, ParseErrorKind};
pub use peer::{sync_both, Peer, SyncReport};
pub use pred::{compare_primitives, eval_pred, Pred};
pub use preflight::{
    preflight_transfer, CandidateGuard, GuardDecision, GuardedUnit, GuardedUnitStatus,
    PreflightContext, TransferUnit,
};
pub use principal::{
    associated_keys, authors_for_principal, eval_principal_term, lower_principal_registry,
    lower_principal_term, principal_resolver, principal_resolver_for_reactor,
    register_principal_materialization, resolve_principal, AssociatedKey, AssociationGrade,
    PrincipalReadOptions, PrincipalResolver, PrincipalResult, PrincipalSuppression, ScopePolicy,
    ValidityInterval,
};
pub use reactor::{make_manifest_claims, manifest_member_ids, IngestResult, Reactor};
pub use resolution::{
    apply_policy, decode_view, first_by_order, resolve_view, view_canonical_hex, MergeFn, Order,
    Policy, Schema, View,
};
pub use schema::{collect_reading_refs, collect_refs, HyperSchema, SchemaRegistry};
pub use schema_deltas::{
    hyper_schema_schema, load_governed_hyper_schema, load_governed_schema, load_hyper_schema,
    load_schema, publish_hyper_schema_claims, publish_schema_claims, schema_schema, VOCAB_PREFIX,
};
pub use set::{federate, fork, make_delta, make_negation_claims, merge, DeltaSet};
pub use set::{
    negation_predicate, negation_reader, negation_witnesses, DeltaSource, NegationReader,
};
pub use sign::{sign_claims, verify_delta, Verification};
pub use store::{
    collect_delta_set, missing_requirements, scope_source, signature_form, Admission, Anchor,
    AppendResult, AtRest, ChangePage, ChangeRecord, ChangeRetention, CreatePeerOptions,
    ErasureClaim, ErasureClass, ErasurePosture, Exporter, FsckChecked, FsckReport, IntegrityFault,
    IntegrityFaultKind, Listing, PeerErasure, PeerExporter, PeerStore, PurgeOutcome, PurgeReport,
    PurgeSurface, PurgeTarget, Pushdown, PushdownFields, Revision, ScopeRequest, ScopeResult,
    ScopeSource, Snapshot, Store, StoreCapabilities, StoreError, StoreErrorCode, StoreFailure,
    StoreProfile, StoreRequirement, StoreWriters, SurfaceState, VerifiedDelta,
    APP_FORMAT_MAX_BYTES, MAX_ARRIVAL_COUNTER, MAX_REVISION, PURGE_BOUNDARY,
};
pub use store_admission::{admission_of, AdmissionOptions};
pub use store_conformance::{
    run_store_conformance, SkippedScript, StoreConformanceError, StoreConformanceFailure,
    StoreConformanceReport, StoreFactoryFn, StoreVectors,
};
pub use store_open::{
    open_store, OpenOptions, StoreFactory, StoreSchemes, MEMORY_SCHEME, UNKNOWN_SCHEME_MESSAGE,
};
pub use store_read::{
    fetch_scope, read_anchored, read_anchored_with_memo, read_full_surface, EvalMemo, FetchCache,
    FetchedScope, FinalChildMemo, FullSurfaceRead, FullSurfaceRequest, FullSurfaceRoute,
    ReadRequest, RoundMemo, RoundReport, Selection, StoreReactor, StoreRead, StoreReadError,
};
pub use store_with_snapshot::{
    with_snapshot, OnSnapshot, SnapshotRetry, StoreRefusal, SNAPSHOT_RETRIES,
};
pub use term_io::{
    cbor_to_json, json_to_cbor, schema_canonical_hex, schema_hash, term_canonical_hex, term_hash,
    term_to_json,
};
pub use term_json::{parse_pred, parse_pred_diagnostic, parse_term, parse_term_diagnostic};
pub use types::{Claims, Delta, DeltaRef, EntityRef, Pointer, Primitive, Target};

pub mod evidence_codec;
pub mod hview_envelope;
pub mod reading_appearance;
mod reading_budget;
mod reading_wire_budget;
pub use evidence_codec::{
    EvidenceCodecError, ReadingAppearanceLimits, DEFAULT_READING_APPEARANCE_LIMITS,
};
pub use hview_envelope::{
    decode_hview_envelope, encode_hview_envelope, HViewEnvelopeLimits,
    DEFAULT_HVIEW_ENVELOPE_LIMITS,
};
pub use reading_appearance::{decode_reading_appearance, encode_reading_appearance};

pub mod materialization_data;

pub mod materialization_source;

mod materialization_basis;
mod materialization_values;
pub mod resolve_evidence;

pub mod materialization_input;

pub mod materialization_command;
mod materialization_evidence;

pub mod materialization_result;

pub mod materialization_control;
pub mod materialization_lifecycle;
pub mod materialization_peer;
pub mod materialization_store;
pub use materialization_command::{
    preflight_materialization_input, MaterializationDiagnostic, MaterializationEndpoint,
    MaterializationInputPreflight, MaterializationSigner,
};
pub use materialization_data::{
    encode_materialization_limits, materialization_description_claims, materialization_max_limits,
    read_materialization_description, read_materialization_limits, MaterializationLimits,
    MaterializationVerb,
};
pub use materialization_input::MaterializationInputBoot;
pub use materialization_lifecycle::{
    initialize_materialization_control, MaterializationLifecycleHooks,
};
pub use materialization_result::{
    read_materialization_result, MaterializationResult, MaterializationResultClassification,
    MaterializationResultContext, MaterializationSourceCommitments,
};
pub use materialization_source::{
    decode_materialization_appearance, decode_materialization_authority_spec,
    decode_materialization_binding_spec, decode_materialization_snapshot,
    encode_materialization_appearance, materialization_capture_basis,
    materialization_component_commitments, validate_materialization_capture_basis,
    MaterializationAuthoritySpec, MaterializationBindingSpec, MaterializationCapture,
    MaterializationSourceCapability, MaterializationSourceError, MaterializationSourceFailure,
    MaterializationSourceLimits, MaterializationSourceSnapshot,
};

pub mod evaluation_budget;

// The cross-tier items of SPEC-19 PK-13. They are not public and the facade re-exports none of
// them; `contracts/command/rust-internal.json` names the owners that may import each function.
pub(crate) mod algebra_internal;
pub(crate) mod peer_internal;
pub(crate) mod store_internal;
