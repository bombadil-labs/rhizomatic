//! Materializations + incremental maintenance (SPEC-4 §4, ERRATA-4 V5).
//! Mirrors the materialization half of ../ts/src/reactor.ts: root-localized recomputation with
//! sound (over-matching, never under-matching) dispatch.

use std::collections::{BTreeMap, BTreeSet};
use std::sync::Arc;

use crate::algebra_internal::anchored_read;
use crate::anchored::{anchor_analysis, AnchorAnalysis, IndexedSource};
use crate::cbor::{encode, CborValue};
use crate::eval::{eval_term, eval_term_at, term_contains_in_view, EvalResult, SchemaRef, Term};
use crate::hview::{hv_entry_to_cbor, hview_canonical_hex, HView};
use crate::pred::Pred;
use crate::schema::{collect_refs, SchemaRegistry};
use crate::set::DeltaSet;
use crate::types::{Delta, Target};

/// A change event carries: root, affected property paths, responsible delta ids, new content
/// hash (SPEC-4 §5). Rust exposes events pull-based (the reactor's change log); TS exposes the
/// same content push-based — transport is out of scope (SPEC-4 §5).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct MaterializationChange {
    pub materialization: String,
    pub root: String,
    pub changed_props: Vec<String>,
    pub responsible_delta_ids: Vec<String>,
    pub new_hex: String,
}

pub(crate) struct Materialization {
    pub name: String,
    pub term: Term,
    pub roots: Vec<String>,
    pub root_anchored: bool,
    pub now: Option<f64>,
    pub views: BTreeMap<String, HView>,
    pub hexes: BTreeMap<String, String>,
    pub prop_hexes: BTreeMap<String, BTreeMap<String, String>>,
    /// Per root: the anchored scope of its last refresh, or None when that program was
    /// unanchored and dispatches broadly.
    pub support_entities: BTreeMap<String, Option<BTreeSet<String>>>,
    pub eval_count: u64,
    pub registry: Option<SchemaRegistry>,
    pub lower_term: Option<Arc<TermLowerer>>,
}

/// A host lowering: the lowered term, its registry, and the entities whose deltas can change the
/// lowering (SPEC-17 §6). With deps, an anchored program dispatches by scope plus those entities;
/// without them, the reactor cannot see what the lowering read, and the program dispatches broadly.
pub type LoweredProgram = (Term, Option<SchemaRegistry>, Option<Vec<String>>);

pub(crate) type TermLowerer = dyn Fn(&Term, &DeltaSet, f64, Option<&SchemaRegistry>) -> Result<LoweredProgram, String>
    + Send
    + Sync;

impl std::fmt::Debug for Materialization {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("Materialization")
            .field("name", &self.name)
            .field("roots", &self.roots)
            .field("now", &self.now)
            .finish()
    }
}

impl Materialization {
    pub fn new(
        name: &str,
        term: Term,
        roots: &[String],
        now: Option<f64>,
        registry: Option<SchemaRegistry>,
        lower_term: Option<Arc<TermLowerer>>,
    ) -> Self {
        Self {
            name: name.to_string(),
            // A lowered program's support also needs the lowering's own dependencies; each
            // refresh learns them from the hook, or falls back to broad dispatch.
            root_anchored: matches!(
                anchor_analysis(&term, registry.as_ref(), None),
                AnchorAnalysis::Anchored { .. }
            ),
            term,
            roots: roots.to_vec(),
            now,
            views: BTreeMap::new(),
            hexes: BTreeMap::new(),
            prop_hexes: BTreeMap::new(),
            support_entities: BTreeMap::new(),
            eval_count: 0,
            registry,
            lower_term,
        }
    }

    /// Re-evaluate one root with the batch evaluator; Some(changed property paths) on change.
    pub fn refresh(
        &mut self,
        source: &IndexedSource<'_>,
        root: &str,
    ) -> Result<Option<Vec<String>>, String> {
        let set = source.set;
        let lowered = match (&self.lower_term, self.now) {
            (Some(lower), Some(now)) => Some(lower(&self.term, set, now, self.registry.as_ref())?),
            (Some(_), None) => {
                return Err("lowered materialization needs an explicit now".to_string())
            }
            (None, _) => None,
        };
        let (term, registry) = match &lowered {
            Some((term, registry, _)) => (term, registry.as_ref()),
            None => (&self.term, self.registry.as_ref()),
        };
        // An anchored program refreshes over its own scope, and that scope is exactly what a later
        // delta must touch to change this root (SPEC-17 §6). Anything else reads the whole set and
        // dispatches broadly.
        let (result, support) = if matches!(
            anchor_analysis(term, registry, None),
            AnchorAnalysis::Anchored { .. }
        ) {
            let read = anchored_read(term, source, self.now, root, registry, None, None)?;
            let support = match &lowered {
                None => Some(read.scope.into_iter().collect()),
                Some((_, _, None)) => None,
                Some((_, _, Some(deps))) => {
                    Some(read.scope.into_iter().chain(deps.iter().cloned()).collect())
                }
            };
            (read.result, support)
        } else {
            let result = match self.now {
                Some(now) => eval_term_at(term, set, now, Some(root), registry, None)?,
                None => eval_term(term, set, Some(root), registry, None)?,
            };
            (result, None)
        };
        let EvalResult::HView(h) = result else {
            return Err("materialized terms must be HView-sort".to_string());
        };
        self.eval_count += 1;
        let hex = hview_canonical_hex(&h);
        let changed = self.hexes.get(root) != Some(&hex);
        let new_prop_hexes = prop_hexes_of(&h);
        let changed_props = if changed {
            let empty = BTreeMap::new();
            let before = self.prop_hexes.get(root).unwrap_or(&empty);
            Some(diff_props(before, &new_prop_hexes))
        } else {
            None
        };
        self.support_entities.insert(root.to_string(), support);
        self.views.insert(root.to_string(), h);
        self.hexes.insert(root.to_string(), hex);
        self.prop_hexes.insert(root.to_string(), new_prop_hexes);
        Ok(changed_props)
    }

    /// Sound dispatch (V5): over-match allowed, under-match forbidden.
    pub fn affects(&self, delta: &Delta, root: &str, set: &DeltaSet) -> bool {
        if !self.root_anchored {
            return true; // broad dispatch for non-anchored terms
        }
        let fallback = BTreeSet::from([root.to_string()]);
        let support = match self.support_entities.get(root) {
            Some(Some(support)) => support,
            Some(None) => return true,
            None => &fallback,
        };
        if targets_support(delta, support) {
            return true;
        }
        // One memo serves the one question of this walk, so a delta that many paths share costs
        // one visit per depth.
        let mut cleared = BTreeMap::new();
        for ptr in &delta.claims.pointers {
            if ptr.role != "negates" {
                continue;
            }
            if let Target::Delta(dr) = &ptr.target {
                if chain_touches_support(&dr.delta, support, set, 0, &mut cleared) {
                    return true;
                }
            }
        }
        false
    }
}

fn targets_support(delta: &Delta, support: &BTreeSet<String>) -> bool {
    delta
        .claims
        .pointers
        .iter()
        .any(|p| matches!(&p.target, Target::Entity(er) if support.contains(&er.id)))
}

// Walk a negation chain downward toward base data (V5): membership is checked against
// RELEVANCE (targets a support entity), not presence, so reinstatement chains dispatch.
// `cleared` maps a delta to the greatest depth at which its chain was found clear of the support.
// The answer can only turn from false to true as the depth grows (the guard below), so a clear
// delta stays clear at that depth or less. A deeper visit walks it again. So each delta is
// walked at most 65 times, and the answer is the one that a walk with no memo gives.
fn chain_touches_support(
    id: &str,
    support: &BTreeSet<String>,
    set: &DeltaSet,
    depth: u32,
    cleared: &mut BTreeMap<String, u32>,
) -> bool {
    if depth > 64 {
        return true; // adversarial-depth guard: over-match rather than recurse forever
    }
    if cleared.get(id).is_some_and(|&clear_at| clear_at >= depth) {
        return false;
    }
    let Some(target) = set.get(id) else {
        return false; // unknown target: nothing materialized depends on it
    };
    if targets_support(target, support) {
        return true;
    }
    for ptr in &target.claims.pointers {
        if ptr.role != "negates" {
            continue;
        }
        if let Target::Delta(dr) = &ptr.target {
            if chain_touches_support(&dr.delta, support, set, depth + 1, cleared) {
                return true;
            }
        }
    }
    cleared.insert(id.to_string(), depth);
    false
}

/// Does this predicate conjunctively REQUIRE a pointer at $root? (V5 anchoring analyzer)
fn pred_requires_root(pred: &Pred) -> bool {
    match pred {
        Pred::HasPointer(pp) => matches!(pp.target_entity, Some(crate::pred::EntityMatch::Root)),
        Pred::And(l, r) => pred_requires_root(l) || pred_requires_root(r),
        Pred::Or(l, r) => pred_requires_root(l) && pred_requires_root(r),
        _ => false,
    }
}

/// Does every group in this pipeline sit above a root-requiring select?
fn pipeline_anchored(t: &Term) -> bool {
    match t {
        Term::Input => false,
        Term::Select { pred, of } => pred_requires_root(pred) || pipeline_anchored(of),
        Term::Mask { of, .. } => pipeline_anchored(of),
        Term::Union { left, right } => pipeline_anchored(left) && pipeline_anchored(right),
        _ => false,
    }
}

fn term_anchored(t: &Term) -> bool {
    match t {
        Term::Group { of, .. } => pipeline_anchored(of),
        Term::Prune { of, .. } | Term::Expand { of, .. } | Term::Resolve { of, .. } => {
            term_anchored(of)
        }
        // anchoring of the referenced schema is checked via the registry walk below
        Term::Fix { .. } => true,
        _ => false,
    }
}

/// Root anchoring across the term and every transitively referenced schema body (V5). Dispatch now
/// uses `anchor_analysis` (SPEC-17), which is sound and more precise; this analyzer stays exported.
/// A reflective term (SPEC-2 §3.1) is never root-anchored: its reflected set may change with any
/// ingest, so it takes the broad-dispatch path (SPEC-4 §4.1, correctness first).
pub fn is_root_anchored(term: &Term, registry: Option<&SchemaRegistry>) -> bool {
    if !term_anchored(term) || term_contains_in_view(term) {
        return false;
    }
    let mut seen: BTreeSet<String> = BTreeSet::new();
    let mut queue: Vec<SchemaRef> = collect_refs(term);
    while let Some(r) = queue.pop() {
        let key = match &r {
            SchemaRef::Name(n) => format!("n:{n}"),
            SchemaRef::Pinned(h) => format!("h:{h}"),
        };
        if !seen.insert(key) {
            continue;
        }
        let Some(schema) = registry.and_then(|reg| reg.resolve(&r)) else {
            return false; // unresolvable: be conservative, dispatch broadly
        };
        if !term_anchored(&schema.body) || term_contains_in_view(&schema.body) {
            return false;
        }
        queue.extend(collect_refs(&schema.body));
    }
    true
}

/// Per-property canonical hexes, for change-path diffing (SPEC-4 §5).
fn prop_hexes_of(h: &HView) -> BTreeMap<String, String> {
    h.props
        .iter()
        .map(|(prop, entries)| {
            let arr = CborValue::Array(entries.iter().map(hv_entry_to_cbor).collect());
            (prop.clone(), hex::encode(encode(&arr)))
        })
        .collect()
}

fn diff_props(before: &BTreeMap<String, String>, after: &BTreeMap<String, String>) -> Vec<String> {
    let mut changed: BTreeSet<String> = BTreeSet::new();
    for (prop, hex) in after {
        if before.get(prop) != Some(hex) {
            changed.insert(prop.clone());
        }
    }
    for prop in before.keys() {
        if !after.contains_key(prop) {
            changed.insert(prop.clone());
        }
    }
    changed.into_iter().collect()
}
