//! The derivation layer (SPEC-7, ERRATA-7). Mirrors ../ts/src/derivation.ts.
//! Everything that computes is an author.

use std::collections::BTreeMap;

use crate::cbor::{encode, CborValue};
use crate::delta::compute_id;
use crate::hash::content_address;
use crate::hview::{hview_to_cbor, HView};
use crate::materialize::MaterializationChange;
use crate::reactor::{IngestResult, Reactor};
use crate::schema_deltas::VOCAB_PREFIX;
use crate::set::make_negation_claims;
use crate::sign::{author_for_seed, sign_claims, verify_delta, Verification};
use crate::types::{Claims, Delta, EntityRef, Pointer, Primitive, Target};

/// A v0 derived function: substantive pointer lists, one per claim to emit (G1).
pub type DerivedFn = Box<dyn Fn(&HView, &str) -> Vec<Vec<Pointer>>>;

/// EmissionPolicy (SPEC-7 §5, ERRATA-7 G4).
#[derive(Debug, Clone, PartialEq)]
pub enum Emit {
    Append,
    Supersede,
    /// Supersede per-subject: the key is the (entity id, context) pairs of the substantive entity
    /// pointers whose context is in the set, a repeated pair counted; empty key appends (G4).
    Keyed(Vec<String>),
}

#[derive(Debug, Clone)]
pub struct BindingSpec {
    pub name: String,
    pub fn_id: String,
    pub materialization: String,
    pub pure: bool,
    pub budget: u32,
    pub emit: Emit,
}

// The subject key of an emission under Keyed(contexts); "" when nothing matches (G4). Two
// emissions share a key exactly when they hold the same (entity id, context) pairs, each the
// same number of times. The pairs sort by code point, id first, as in TypeScript. Each part
// carries its length in code points, so two different lists of pairs never give one key (#189).
fn emission_key(substantive: &[Pointer], contexts: &[String]) -> String {
    let mut pairs: Vec<(&str, &str)> = substantive
        .iter()
        .filter_map(|p| match &p.target {
            Target::Entity(er) => er
                .context
                .as_deref()
                .filter(|ctx| contexts.iter().any(|c| c == ctx))
                .map(|ctx| (er.id.as_str(), ctx)),
            _ => None,
        })
        .collect();
    pairs.sort();
    pairs
        .iter()
        .map(|(id, ctx)| format!("{}{}", key_part(id), key_part(ctx)))
        .collect()
}

// One part of an emission key: its length in code points, a colon, then the part.
fn key_part(s: &str) -> String {
    format!("{}:{}", s.chars().count(), s)
}

// The key of an emission from its signed claims: the pointers before the three provenance
// pointers. The running host and a reinstall both use it, so they key the same bytes.
fn key_of(claims: &Claims, emit: &Emit) -> String {
    match emit {
        Emit::Keyed(contexts) => {
            let pointers = &claims.pointers;
            emission_key(&pointers[..pointers.len().saturating_sub(3)], contexts)
        }
        _ => String::new(),
    }
}

struct Installed {
    spec: BindingSpec,
    fn_: DerivedFn,
    seed_hex: String,
    author: String,
    live_emissions: std::collections::BTreeMap<String, Vec<String>>,
    trigger_count: u32,
    suspended: bool,
}

/// The largest magnitude of a date in ms: 100,000,000 days (SPEC-7 §6).
const MAX_TIME: f64 = 8.64e15;

/// The `rhizomatic.*` role families that a function output may use (SPEC-7 §9). A family joins
/// only by a recorded decision; `rhizomatic.derived.*` never joins.
const FUNCTION_ROLE_FAMILIES: &[&str] = &["alias"];

/// The first role in a function output that the host refuses (SPEC-7 §9), if any.
fn refused_role(output: &[Vec<Pointer>]) -> Option<String> {
    let reserved = format!("{VOCAB_PREFIX}.");
    output.iter().flatten().find_map(|p| {
        let family = p.role.strip_prefix(&reserved)?.split('.').next()?;
        (!FUNCTION_ROLE_FAMILIES.contains(&family)).then(|| p.role.clone())
    })
}

fn role(suffix: &str) -> String {
    format!("{VOCAB_PREFIX}.derived.{suffix}")
}

fn provenance_pointers(spec: &BindingSpec, from: &str) -> Vec<Pointer> {
    vec![
        Pointer {
            role: role("by"),
            target: Target::Entity(EntityRef {
                id: spec.fn_id.clone(),
                context: None,
            }),
        },
        Pointer {
            role: role("from"),
            target: Target::Primitive(Primitive::Str(from.to_string())),
        },
        Pointer {
            role: role("under"),
            target: Target::Entity(EntityRef {
                id: spec.name.clone(),
                context: None,
            }),
        },
    ]
}

/// Build the full claims for one emission — the exact recipe replay verification re-runs (G5).
/// `input_hex` is the canonical hex of the view the function read (`hview_canonical_hex`). The
/// derived.from pointer carries `content_address` of those bytes (SPEC-7 §4). The host and
/// `verify_pure_derivation` do not call this builder, so they never panic on hex.
///
/// # Panics
/// When `input_hex` is not valid hex. That is a precondition of the caller.
pub fn derived_claims(
    spec: &BindingSpec,
    author: &str,
    substantive: Vec<Pointer>,
    input_hex: &str,
) -> Claims {
    let bytes = hex::decode(input_hex).expect("derived_claims: input_hex is not valid hex");
    claims_from(spec, author, substantive, &content_address(&bytes))
}

/// The full claims for one emission, given the input hash. The host and the verifier use this
/// path; it cannot fail.
fn claims_from(spec: &BindingSpec, author: &str, substantive: Vec<Pointer>, from: &str) -> Claims {
    let mut pointers = substantive;
    pointers.extend(provenance_pointers(spec, from));
    // timestamp 0: pure output must be a function of (fn, input hash) only (G3).
    Claims {
        timestamp: 0.0,
        valid_from: 0.0,
        valid_until: None,
        author: author.to_string(),
        pointers,
    }
}

/// The record of live emissions, rebuilt from the store (SPEC-7 §5). A live emission of the
/// binding is signed by its author, ends with its derived.under pointer, and has no policy
/// negation by that author. Ids come in the index's sorted order.
fn live_in_store(
    reactor: &Reactor,
    spec: &BindingSpec,
    author: &str,
) -> BTreeMap<String, Vec<String>> {
    let under = role("under");
    let policy_negation = |id: &String| {
        reactor.get(id).is_some_and(|d| {
            d.claims.author == author
                && d.claims
                    .pointers
                    .last()
                    .is_some_and(|p| p.role == "negates")
                && verify_delta(d) == Verification::Verified
        })
    };
    let mut live: BTreeMap<String, Vec<String>> = BTreeMap::new();
    for id in reactor.by_target(&spec.name) {
        let Some(d) = reactor.get(&id) else { continue };
        let pointers = &d.claims.pointers;
        let ends_under = pointers.last().is_some_and(|p| {
            p.role == under && matches!(&p.target, Target::Entity(er) if er.id == spec.name)
        });
        if d.claims.author != author || !ends_under || verify_delta(d) != Verification::Verified {
            continue;
        }
        if reactor.negations_of(&id).iter().any(policy_negation) {
            continue;
        }
        live.entry(key_of(&d.claims, &spec.emit))
            .or_default()
            .push(id);
    }
    live
}

/// A delta counts for a binding when its signature verifies for the derived author (SPEC-7 §6).
fn counts(reactor: &Reactor, author: &str, id: &str) -> bool {
    reactor
        .get(id)
        .is_some_and(|d| d.claims.author == author && verify_delta(d) == Verification::Verified)
}

/// The counting suspension annotations of a binding, from the target index (SPEC-7 §6).
fn annotations<'r>(reactor: &'r Reactor, spec: &BindingSpec, author: &str) -> Vec<&'r Delta> {
    let suspended = role("suspended");
    reactor
        .by_target(&spec.name)
        .iter()
        .filter(|id| counts(reactor, author, id))
        .filter_map(|id| reactor.get(id))
        .filter(|d| {
            d.claims.pointers.iter().any(|p| {
                p.role == suspended && matches!(&p.target, Target::Entity(er) if er.id == spec.name)
            })
        })
        .collect()
}

/// A binding is suspended while a counting annotation of it has no counting negation. The host
/// reads one level.
fn suspended_in_store(reactor: &Reactor, spec: &BindingSpec, author: &str) -> bool {
    annotations(reactor, spec, author).iter().any(|a| {
        !reactor
            .negations_of(&a.id)
            .iter()
            .any(|n| counts(reactor, author, n))
    })
}

pub struct DerivationHost {
    pub reactor: Reactor,
    bindings: BTreeMap<String, Installed>,
    clock: Box<dyn Fn() -> f64>,
}

impl DerivationHost {
    /// The clock gives the time of a suspension, in ms since the Unix epoch (SPEC-7 §6).
    pub fn new(reactor: Reactor, clock: impl Fn() -> f64 + 'static) -> Self {
        Self {
            reactor,
            bindings: BTreeMap::new(),
            clock: Box::new(clock),
        }
    }

    /// Installation is an assertion: a signed rdb.derived.binds delta (SPEC-7 §3).
    pub fn install(&mut self, spec: BindingSpec, fn_: DerivedFn, seed_hex: &str) -> String {
        assert!(
            !self.bindings.contains_key(&spec.name),
            "duplicate binding: {}",
            spec.name
        );
        let author = author_for_seed(seed_hex).expect("valid seed");
        let binds = sign_claims(
            &Claims {
                timestamp: 0.0,
                valid_from: 0.0,
                valid_until: None,
                author: author.clone(),
                pointers: vec![
                    Pointer {
                        role: role("binds"),
                        target: Target::Entity(EntityRef {
                            id: spec.fn_id.clone(),
                            context: Some("bindings".to_string()),
                        }),
                    },
                    Pointer {
                        role: role("author"),
                        target: Target::Primitive(Primitive::Str(author.clone())),
                    },
                ],
            },
            seed_hex,
        )
        .expect("binds delta signs");
        self.reactor.ingest(binds);
        let live_emissions = live_in_store(&self.reactor, &spec, &author);
        let suspended = suspended_in_store(&self.reactor, &spec, &author);
        self.bindings.insert(
            spec.name.clone(),
            Installed {
                spec,
                fn_,
                seed_hex: seed_hex.to_string(),
                author: author.clone(),
                live_emissions,
                trigger_count: 0,
                suspended,
            },
        );
        author
    }

    pub fn is_suspended(&self, name: &str) -> bool {
        self.bindings
            .get(name)
            .map(|b| b.suspended)
            .unwrap_or(false)
    }

    pub fn author_of(&self, name: &str) -> Option<&str> {
        self.bindings.get(name).map(|b| b.author.as_str())
    }

    /// The write-back loop (G2): ingest, then drain triggers until quiescent.
    pub fn ingest(&mut self, delta: Delta) -> IngestResult {
        let result = self.reactor.ingest(delta);
        if result != IngestResult::Accepted {
            return result;
        }
        let pending = self.reactor.changes_from_last_ingest().to_vec();
        self.drain(pending);
        result
    }

    fn drain(&mut self, mut pending: Vec<MaterializationChange>) {
        let mut depth = 0;
        while !pending.is_empty() && depth < 32 {
            depth += 1;
            let mut next = Vec::new();
            let names: Vec<String> = self.bindings.keys().cloned().collect();
            for change in &pending {
                for name in &names {
                    if self.bindings[name].spec.materialization != change.materialization {
                        continue;
                    }
                    next.extend(self.trigger(name, change));
                }
            }
            pending = next;
        }
    }

    fn emit_signed(&mut self, name: &str, claims: Claims) -> Vec<MaterializationChange> {
        let seed = self.bindings[name].seed_hex.clone();
        let signed = sign_claims(&claims, &seed).expect("derived emission signs");
        match self.reactor.ingest(signed) {
            IngestResult::Accepted => self.reactor.changes_from_last_ingest().to_vec(),
            IngestResult::Duplicate => Vec::new(),
            IngestResult::Rejected(e) => panic!("derived emission rejected: {e}"),
        }
    }

    /// Suspend the binding with a signed `rhizomatic.derived.suspended` annotation; a refusal
    /// also names the refused role (SPEC-7 §6, §9).
    fn suspend(&mut self, name: &str, refused: Option<String>) -> Vec<MaterializationChange> {
        let b = self.bindings.get_mut(name).unwrap();
        b.suspended = true;
        let mut pointers = vec![Pointer {
            role: role("suspended"),
            target: Target::Entity(EntityRef {
                id: b.spec.name.clone(),
                context: Some("suspensions".to_string()),
            }),
        }];
        if let Some(refused) = refused {
            pointers.push(Pointer {
                role: role("refused"),
                target: Target::Primitive(Primitive::Str(refused)),
            });
        }
        // A suspension is testimony, so it carries a time: the clock value, but later than every
        // earlier annotation of the binding, so its id is new. A clock value counts only when it
        // is a date in ms; any other value counts as 0. The guard gives a later time while
        // times stay below 2^53. Adding 0.0 turns a negative zero into a positive zero.
        let now = (self.clock)();
        let at = annotations(&self.reactor, &b.spec, &b.author)
            .iter()
            .map(|a| a.claims.timestamp + 1.0)
            .fold(if now.abs() <= MAX_TIME { now } else { 0.0 }, f64::max)
            + 0.0;
        let claims = Claims {
            timestamp: at,
            valid_from: at,
            valid_until: None,
            author: b.author.clone(),
            pointers,
        };
        self.emit_signed(name, claims)
    }

    fn trigger(
        &mut self,
        name: &str,
        change: &MaterializationChange,
    ) -> Vec<MaterializationChange> {
        let (author, budget, mut trigger_count, suspended, emit, spec) = {
            let b = &self.bindings[name];
            (
                b.author.clone(),
                b.spec.budget,
                b.trigger_count,
                b.suspended,
                b.spec.emit.clone(),
                b.spec.clone(),
            )
        };
        if suspended {
            if suspended_in_store(&self.reactor, &spec, &author) {
                return Vec::new();
            }
            let b = self.bindings.get_mut(name).unwrap();
            b.suspended = false;
            b.trigger_count = 0;
            trigger_count = 0;
        }
        // The default non-reentrancy guard (SPEC-7 §6): skip when the trigger is entirely our own.
        let own = change
            .responsible_delta_ids
            .iter()
            .all(|id| self.reactor.get(id).map(|d| d.claims.author == author) == Some(true));
        if own {
            return Vec::new();
        }
        // Divergence becomes an observable event, not a melted reactor (G2).
        if trigger_count >= budget {
            return self.suspend(name, None);
        }
        self.bindings.get_mut(name).unwrap().trigger_count += 1;
        let Some(view) = self
            .reactor
            .materialized_view(&change.materialization, &change.root)
            .cloned()
        else {
            return Vec::new();
        };
        let emissions = (self.bindings[name].fn_)(&view, &change.root);
        if let Some(refused) = refused_role(&emissions) {
            return self.suspend(name, Some(refused));
        }
        let mut out = Vec::new();
        // derived.from names the view the function reads, not the queued change's snapshot.
        let from = content_address(&encode(&hview_to_cbor(&view)));
        // A policy negation puts the provenance pointers before `negates`, so it never equals a
        // function emission (SPEC-7 §5).
        let negation = |prior: &str| {
            let mut claims = claims_from(&spec, &author, Vec::new(), &from);
            claims
                .pointers
                .extend(make_negation_claims(&author, 0.0, prior, None).pointers);
            claims
        };
        if emit == Emit::Supersede {
            // Wholesale supersession: negate every live emission before emitting anew (G4).
            let priors = std::mem::take(&mut self.bindings.get_mut(name).unwrap().live_emissions);
            for prior in priors.into_values().flatten() {
                out.extend(self.emit_signed(name, negation(&prior)));
            }
        }
        for substantive in emissions {
            let claims = claims_from(&spec, &author, substantive, &from);
            let seed = self.bindings[name].seed_hex.clone();
            let signed = sign_claims(&claims, &seed).expect("emission signs");
            let key = key_of(&signed.claims, &emit);
            // Per-subject supersession: negate only same-key priors; an empty key appends (G4).
            if matches!(emit, Emit::Keyed(_)) && !key.is_empty() {
                let priors = self
                    .bindings
                    .get_mut(name)
                    .unwrap()
                    .live_emissions
                    .insert(key.clone(), Vec::new())
                    .unwrap_or_default();
                for prior in priors {
                    out.extend(self.emit_signed(name, negation(&prior)));
                }
            }
            let id = signed.id.clone();
            if self.reactor.ingest(signed) == IngestResult::Accepted {
                self.bindings
                    .get_mut(name)
                    .unwrap()
                    .live_emissions
                    .entry(key)
                    .or_default()
                    .push(id);
                out.extend(self.reactor.changes_from_last_ingest().to_vec());
            }
        }
        out
    }
}

/// True when every number in the value is finite, so `encode` does not panic on it.
fn all_finite(value: &CborValue) -> bool {
    match value {
        CborValue::Float(n) => n.is_finite(),
        CborValue::Array(items) => items.iter().all(all_finite),
        CborValue::Map(entries) => entries.iter().all(|(_, v)| all_finite(v)),
        _ => true,
    }
}

/// Pure-replay verification (SPEC-7 §4, G5): `view_hex` must be the canonical hex of `view`, and
/// derived.from must be the content hash of those bytes; then replay the function and compare
/// content addresses.
///
/// # Panics
/// The `view` must come from the reactor, or from decoded canonical bytes with readings of a
/// built registry. A hand-built typed view with a reading that cannot be hashed can panic
/// (issue #181).
pub fn verify_pure_derivation(
    emitted: &Delta,
    spec: &BindingSpec,
    fn_: &dyn Fn(&HView, &str) -> Vec<Vec<Pointer>>,
    view: &HView,
    root: &str,
    view_hex: &str,
) -> bool {
    if verify_delta(emitted) != Verification::Verified {
        return false;
    }
    let rendered = hview_to_cbor(view);
    if !all_finite(&rendered) {
        return false;
    }
    let bytes = encode(&rendered);
    if hex::encode(&bytes) != view_hex {
        return false;
    }
    let from = content_address(&bytes);
    // Exactly one rhizomatic.derived.from pointer (SPEC-7 §4).
    let from_role = role("from");
    let mut from_ptrs = emitted
        .claims
        .pointers
        .iter()
        .filter(|p| p.role == from_role);
    let (Some(from_ptr), None) = (from_ptrs.next(), from_ptrs.next()) else {
        return false;
    };
    if !matches!(&from_ptr.target, Target::Primitive(Primitive::Str(s)) if *s == from) {
        return false;
    }
    fn_(view, root).into_iter().any(|substantive| {
        let replayed = claims_from(spec, &emitted.claims.author, substantive, &from);
        compute_id(&replayed).map(|id| id == emitted.id) == Ok(true)
    })
}
