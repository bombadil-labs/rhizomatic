//! Rhizomatic reference implementation (Rust) — one of two parallel witnesses to the spec.
//! Module names mirror `../ts/src` to aid cross-reading. See the root CLAUDE.md.
//!
//! SPEC-19 stage D: this crate is the facade. The modules live in the four tier crates
//! (`rhizomatic-algebra`, `-store`, `-peer` and `-command`). The facade re-exports each public
//! module whole, so every path `rhizomatic::<module>::<item>` keeps its meaning (D-5). It
//! re-exports no `internal` module (D-6). Only `wasm` is its own.

// Nothing in the crate may call a deprecated item: the whole-set `Reactor` methods stay for
// consumers until slice 5, and the crate reads through the store or `pub(crate)` accessors.
// `tests/reactor_deprecations.rs` measures that this holds for every way a call can be written.
#![forbid(deprecated)]

// The algebra tier.
pub use rhizomatic_algebra::alias;
pub use rhizomatic_algebra::anchored;
pub use rhizomatic_algebra::b64u;
pub use rhizomatic_algebra::cbor;
#[doc(hidden)]
pub use rhizomatic_algebra::delta;
pub use rhizomatic_algebra::eval;
pub use rhizomatic_algebra::evaluation_budget;
pub use rhizomatic_algebra::evidence_codec;
pub use rhizomatic_algebra::hash;
pub use rhizomatic_algebra::hview;
pub use rhizomatic_algebra::hview_envelope;
pub use rhizomatic_algebra::json_profile;
pub use rhizomatic_algebra::lens_binding;
pub use rhizomatic_algebra::parse_error;
pub use rhizomatic_algebra::pred;
pub use rhizomatic_algebra::reading_appearance;
#[doc(hidden)]
pub use rhizomatic_algebra::resolution;
pub use rhizomatic_algebra::resolve_evidence;
pub use rhizomatic_algebra::schema;
pub use rhizomatic_algebra::schema_deltas;
pub use rhizomatic_algebra::set;
pub use rhizomatic_algebra::sign;
pub use rhizomatic_algebra::strict;
pub use rhizomatic_algebra::term_io;
pub use rhizomatic_algebra::term_json;
pub use rhizomatic_algebra::types;

// The store tier.
pub use rhizomatic_store::materialization_store;
pub use rhizomatic_store::memory_store;
pub use rhizomatic_store::pack;
pub use rhizomatic_store::store;
pub use rhizomatic_store::store_admission;
pub use rhizomatic_store::store_conformance;
pub use rhizomatic_store::store_digest;
pub use rhizomatic_store::store_follow;
pub use rhizomatic_store::store_fresh;
pub use rhizomatic_store::store_held;
pub use rhizomatic_store::store_open;
pub use rhizomatic_store::store_with_snapshot;

// The peer tier.
pub use rhizomatic_peer::arrival;
#[doc(hidden)]
pub use rhizomatic_peer::durable_state;
pub use rhizomatic_peer::entry;
#[doc(hidden)]
pub use rhizomatic_peer::erasure_filter;
// The HTTP binding is host-only (tiny_http/ureq do not build on wasm32).
#[cfg(not(target_arch = "wasm32"))]
pub use rhizomatic_peer::http;

pub use rhizomatic_peer::materialization_control;
pub use rhizomatic_peer::materialization_peer;
pub use rhizomatic_peer::materialization_source;
pub use rhizomatic_peer::materialize;
#[doc(hidden)]
pub use rhizomatic_peer::ordinary_journal;
pub use rhizomatic_peer::ordinary_journal_peer;
#[doc(hidden)]
pub use rhizomatic_peer::ordinary_quota;
pub use rhizomatic_peer::peer;
#[doc(hidden)]
pub use rhizomatic_peer::peer_identity;
#[doc(hidden)]
pub use rhizomatic_peer::peer_state;
pub use rhizomatic_peer::permanent_journal;
pub use rhizomatic_peer::preflight;
#[doc(hidden)]
pub use rhizomatic_peer::principal;
pub use rhizomatic_peer::reactor;
#[doc(hidden)]
pub use rhizomatic_peer::signed_loose_admission;
pub use rhizomatic_peer::single_peer;
pub use rhizomatic_peer::store_read;
pub use rhizomatic_peer::store_views;

// The command tier.
pub use rhizomatic_command::command;
pub use rhizomatic_command::command_data;
pub use rhizomatic_command::derivation;
pub use rhizomatic_command::materialization_command;
pub use rhizomatic_command::materialization_data;
pub use rhizomatic_command::materialization_input;
pub use rhizomatic_command::materialization_lifecycle;
pub use rhizomatic_command::materialization_result;

// The WASM transport adapter is the facade's own module.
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

pub use evidence_codec::{
    EvidenceCodecError, ReadingAppearanceLimits, DEFAULT_READING_APPEARANCE_LIMITS,
};
pub use hview_envelope::{
    decode_hview_envelope, encode_hview_envelope, HViewEnvelopeLimits,
    DEFAULT_HVIEW_ENVELOPE_LIMITS,
};
pub use reading_appearance::{decode_reading_appearance, encode_reading_appearance};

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
