//! Term evaluation: select/union/mask over DSet (SPEC-2 §4.1-4.3), group into HView (§4.4),
//! expand (§4.5), prune (§4.6), fix (§4.8). Mirrors ../ts/src/eval.ts.
//! Sorts are checked at evaluation time (E9); the schema registry is an explicit input (E10).

use crate::evaluation_budget::{EvalScope, LogicalTree, MaterializationEvaluationLimits, Summary};
use std::collections::{BTreeMap, BTreeSet, HashMap};

use crate::cbor::{encode, CborValue};
use crate::hview::{hview_canonical_hex, HVEntry, HView};
use crate::pred::{
    eval_pred, pred_contains_in_view, str_match, substitute_holes, Bindings, Cmp, InViewExtract,
    MatchConst, Pred, StrMatch,
};
pub use crate::resolution::first_by_order;
use crate::resolution::{
    refuse_aliased_reading, resolve_view, view_canonical_hex, Order, Schema, View,
};
use crate::schema::SchemaRegistry;
use crate::schema_deltas::VOCAB_PREFIX;
use crate::set::{fork, merge, DeltaSet};
use crate::types::{Delta, Primitive, Target};

#[derive(Debug, Clone, PartialEq)]
pub enum MaskPolicy {
    Drop,
    Annotate,
    Trust(Pred),
}

#[derive(Debug, Clone, PartialEq)]
pub enum SchemaRef {
    Name(String),
    Pinned(String),
}

#[derive(Debug, Clone, PartialEq)]
pub enum GroupKey {
    ByTargetContext,
    ByRole,
}

#[derive(Debug, Clone, PartialEq)]
pub enum PruneKeep {
    All,
    Match(StrMatch),
}

#[derive(Debug, Clone, PartialEq)]
pub enum Term {
    Input,
    Select {
        pred: Pred,
        of: Box<Term>,
    },
    Union {
        left: Box<Term>,
        right: Box<Term>,
    },
    Intersect {
        left: Box<Term>,
        right: Box<Term>,
    },
    Mask {
        policy: MaskPolicy,
        of: Box<Term>,
    },
    Group {
        key: GroupKey,
        of: Box<Term>,
    },
    Prune {
        keep: PruneKeep,
        of: Box<Term>,
    },
    Expand {
        role: StrMatch,
        schema: SchemaRef,
        /// The child's resolution Schema — the other half of the child's lens (issue #23).
        /// Required in the current vocabulary; absent only in legacy bodies, whose expansions
        /// then refuse to RESOLVE (gather is unchanged). There is deliberately no parent-Schema
        /// fallback.
        reading: Option<SchemaRef>,
        of: Box<Term>,
    },
    Fix {
        schema: SchemaRef,
        entity: String,
        bindings: Option<Bindings>,
    },
    Resolve {
        schema: Schema,
        of: Box<Term>,
    },
}

#[derive(Debug, Clone, PartialEq)]
pub enum EvalResult {
    DSet {
        set: DeltaSet,
        /// Negation tags from mask(annotate); consumed by group (E7) or surfaced top-level (E2).
        negated: BTreeSet<String>,
        annotated: bool,
    },
    HView(HView),
    /// The terminal sort: no operator consumes a View (SPEC-2 §4.7, ERRATA-5 R7).
    View(View),
}

fn dset_result(set: DeltaSet) -> EvalResult {
    EvalResult::DSet {
        set,
        negated: BTreeSet::new(),
        annotated: false,
    }
}

/// The walk keeps its own stack, so a chain of any length does not grow the call stack (issue
/// #211). Each frame is one call of the recursive form `negators(id).any(|n| !negated(n))`: it
/// visits the negators in order and stops at the first one that stands.
fn is_negated(
    start: &str,
    negators: &HashMap<String, Vec<String>>,
    memo: &mut HashMap<String, bool>,
) -> bool {
    if let Some(&v) = memo.get(start) {
        return v;
    }
    let none: &[String] = &[];
    let list = |id: &str| negators.get(id).map_or(none, Vec::as_slice);
    // Guard: cycles are impossible with verified ids, but degrade safely (E5). An id in
    // progress answers "not negated" from the memo.
    memo.insert(start.to_string(), false);
    let mut stack: Vec<(&str, &[String], usize)> = vec![(start, list(start), 0)];
    // The answer of the frame that just ended, or of a memo hit, for the frame now on top.
    let mut answer: Option<bool> = None;
    while let Some(frame) = stack.last_mut() {
        if answer == Some(false) {
            // A standing negator: this delta is negated, and its frame ends.
            memo.insert(frame.0.to_string(), true);
            stack.pop();
            answer = Some(true);
            continue;
        }
        answer = None;
        let Some(nid) = frame.1.get(frame.2) else {
            memo.insert(frame.0.to_string(), false);
            stack.pop();
            answer = Some(false);
            continue;
        };
        frame.2 += 1;
        if let Some(&known) = memo.get(nid.as_str()) {
            answer = Some(known);
            continue;
        }
        memo.insert(nid.clone(), false);
        stack.push((nid.as_str(), list(nid), 0));
    }
    memo[start]
}

/// negated(d, D) per SPEC-2 §4.3, over candidate negations restricted by `trusted` (E4).
fn compute_negated(
    d: &DeltaSet,
    trusted: Option<&Pred>,
    root: Option<&str>,
) -> Result<BTreeSet<String>, String> {
    let mut negators: HashMap<String, Vec<String>> = HashMap::new();
    for n in d.iter() {
        if let Some(p) = trusted {
            if !eval_pred(p, n, root)? {
                continue;
            }
        }
        for ptr in &n.claims.pointers {
            if ptr.role == "negates" {
                if let Target::Delta(dr) = &ptr.target {
                    negators
                        .entry(dr.delta.clone())
                        .or_default()
                        .push(n.id.clone());
                }
            }
        }
    }
    let mut memo: HashMap<String, bool> = HashMap::new();
    Ok(d.iter()
        .filter(|delta| is_negated(&delta.id, &negators, &mut memo))
        .map(|delta| delta.id.clone())
        .collect())
}

/// closure(A, D) per SPEC-9 §4.1: name → slots → fragments, one hop, computed against the
/// AMBIENT evaluation input. The trust predicate restricts every participant — mappings, slot
/// declarations, and the negations of both — and negation chains are walked within the trusted
/// set only (mask(trust) semantics). The returned closure is sorted by the canonical string
/// order; the name is always a member, so an aliased with no surviving mappings degrades to
/// exact(name). A trust predicate that cannot be evaluated (an aliased, actsFor or inView node that
/// a caller built into it) is an error, as TS `aliasClosure` throws, never a panic (#258).
pub fn alias_closure(
    input: &DeltaSet,
    name: &str,
    via: Option<&str>,
    trust: Option<&Pred>,
    root: Option<&str>,
) -> Result<Vec<String>, String> {
    let negated = compute_negated(input, trust, root)?;
    let fragment_role = format!("{VOCAB_PREFIX}.alias.fragment");
    let slot_role = format!("{VOCAB_PREFIX}.alias.slot");
    let concept_role = format!("{VOCAB_PREFIX}.alias.concept");
    let mut mappings: Vec<(String, String)> = Vec::new();
    let mut slot_concepts: HashMap<String, BTreeSet<String>> = HashMap::new();
    for d in input.iter() {
        if let Some(p) = trust {
            if !eval_pred(p, d, root)? {
                continue;
            }
        }
        if negated.contains(&d.id) {
            continue;
        }
        let mut fragments: Vec<&str> = Vec::new();
        let mut slots: Vec<&str> = Vec::new();
        let mut concepts: Vec<&str> = Vec::new();
        for ptr in &d.claims.pointers {
            if ptr.role == fragment_role {
                if let Target::Primitive(Primitive::Str(s)) = &ptr.target {
                    fragments.push(s);
                }
            } else if ptr.role == slot_role {
                if let Target::Entity(er) = &ptr.target {
                    slots.push(&er.id);
                }
            } else if ptr.role == concept_role {
                if let Target::Entity(er) = &ptr.target {
                    concepts.push(&er.id);
                }
            }
        }
        // Mapping claim: ≥1 fragment × ≥1 slot, cross product (SPEC-9 §3). Anything else with
        // the alias roles is not a mapping and is ignored here (graceful degradation).
        for f in &fragments {
            for s in &slots {
                mappings.push((f.to_string(), s.to_string()));
            }
        }
        // Slot declaration: ≥1 slot × ≥1 concept (SPEC-9 §2).
        for s in &slots {
            for c in &concepts {
                slot_concepts
                    .entry(s.to_string())
                    .or_default()
                    .insert(c.to_string());
            }
        }
    }
    let eligible: Vec<&(String, String)> = mappings
        .iter()
        .filter(|(_, slot)| match via {
            None => true,
            Some(concept) => slot_concepts
                .get(slot)
                .is_some_and(|set| set.contains(concept)),
        })
        .collect();
    let slots_of_name: BTreeSet<&String> = eligible
        .iter()
        .filter(|(fragment, _)| fragment == name)
        .map(|(_, slot)| slot)
        .collect();
    let mut closure: BTreeSet<String> = BTreeSet::new();
    closure.insert(name.to_string());
    for (fragment, slot) in &eligible {
        if slots_of_name.contains(slot) {
            closure.insert(fragment.clone());
        }
    }
    // BTreeSet iteration is bytewise UTF-8 order — the canonical string order (E3).
    Ok(closure.into_iter().collect())
}

/// Expand an aliased StrMatch to its InSet form against the ambient input; other forms pass.
fn expand_str_match(
    m: &StrMatch,
    input: &DeltaSet,
    root: Option<&str>,
) -> Result<StrMatch, String> {
    Ok(match m {
        StrMatch::Aliased(a) => StrMatch::InSet(alias_closure(
            input,
            &a.name,
            a.via.as_deref(),
            a.trust.as_ref(),
            root,
        )?),
        _ => m.clone(),
    })
}

/// Expand every aliased StrMatch in a predicate (ppred role/context) against the ambient input.
/// Applied where predicates meet data (select / mask-trust), after hole substitution (SPEC-9
/// §4.1).
pub fn expand_aliased(pred: &Pred, input: &DeltaSet, root: Option<&str>) -> Result<Pred, String> {
    Ok(match pred {
        Pred::True | Pred::False | Pred::Match { .. } | Pred::ActsFor { .. } => pred.clone(),
        Pred::HasPointer(pp) => {
            let mut out = pp.clone();
            if let Some(m) = &pp.role {
                out.role = Some(expand_str_match(m, input, root)?);
            }
            if let Some(m) = &pp.context {
                out.context = Some(expand_str_match(m, input, root)?);
            }
            Pred::HasPointer(out)
        }
        Pred::And(l, r) => Pred::And(
            Box::new(expand_aliased(l, input, root)?),
            Box::new(expand_aliased(r, input, root)?),
        ),
        Pred::Or(l, r) => Pred::Or(
            Box::new(expand_aliased(l, input, root)?),
            Box::new(expand_aliased(r, input, root)?),
        ),
        Pred::Not(p) => Pred::Not(Box::new(expand_aliased(p, input, root)?)),
        // Aliased matches inside the sub-term expand during its own evaluation.
        Pred::InView { .. } => pred.clone(),
    })
}

// --- reflective predicates (SPEC-2 §3.1) ----------------------------------------------------------

/// The reflected string set: extract a facet from every delta of the sub-view.
fn extract_reflected(extract: &InViewExtract, set: &DeltaSet) -> Vec<Primitive> {
    let mut out: BTreeSet<String> = BTreeSet::new();
    for d in set.iter() {
        match extract {
            InViewExtract::Author => {
                out.insert(d.claims.author.clone());
            }
            InViewExtract::Id => {
                out.insert(d.id.clone());
            }
            InViewExtract::Role(role) => {
                for ptr in &d.claims.pointers {
                    if &ptr.role != role {
                        continue;
                    }
                    match &ptr.target {
                        Target::Entity(er) => {
                            out.insert(er.id.clone());
                        }
                        Target::Delta(dr) => {
                            out.insert(dr.delta.clone());
                        }
                        Target::Primitive(Primitive::Str(s)) => {
                            out.insert(s.clone());
                        }
                        Target::Primitive(_) => {}
                        // a bytes payload is not a trust-set string (id/author/role) — contributes
                        // nothing to an inView roster; bytes are invisible to predicates (SPEC-2 §3).
                        Target::Bytes { .. } => {}
                    }
                }
            }
        }
    }
    // BTreeSet<String> iterates in bytewise UTF-8 order — the canonical string order (E3).
    out.into_iter().map(Primitive::Str).collect()
}

/// Lower every inView to its InSet form: evaluate the sub-term against the AMBIENT input (not the
/// enclosing operator's operand — a grant landing anywhere may flip a negation's standing), once
/// per operator application. Applied where predicates meet data (select / mask-trust), beside hole
/// substitution and alias expansion. The lowered predicate is inside the SPEC-2 §3 fragment.
fn resolve_reflective(
    pred: &Pred,
    input: &DeltaSet,
    root: Option<&str>,
    registry: Option<&SchemaRegistry>,
    bindings: Option<&Bindings>,
    scope: &EvalScope,
    memo: &mut Memo<'_>,
) -> Result<Pred, String> {
    Ok(match pred {
        Pred::InView {
            term,
            field,
            extract,
        } => {
            let set =
                match eval_term_inner(term, input, root, registry, bindings, scope, memo)?.value {
                    EvalResult::DSet { set, .. } => set,
                    _ => return Err("inView.term must evaluate to a DSet (E9)".to_string()),
                };
            Pred::Match {
                field: *field,
                cmp: Cmp::InSet,
                constant: MatchConst::Many(extract_reflected(extract, &set)),
            }
        }
        Pred::And(l, r) => Pred::And(
            Box::new(resolve_reflective(
                l, input, root, registry, bindings, scope, memo,
            )?),
            Box::new(resolve_reflective(
                r, input, root, registry, bindings, scope, memo,
            )?),
        ),
        Pred::Or(l, r) => Pred::Or(
            Box::new(resolve_reflective(
                l, input, root, registry, bindings, scope, memo,
            )?),
            Box::new(resolve_reflective(
                r, input, root, registry, bindings, scope, memo,
            )?),
        ),
        Pred::Not(p) => Pred::Not(Box::new(resolve_reflective(
            p, input, root, registry, bindings, scope, memo,
        )?)),
        Pred::ActsFor { .. } => {
            return Err("actsFor requires an explicit principal resolver (SPEC-14)".to_string())
        }
        _ => pred.clone(),
    })
}

/// Any inView anywhere in the term? Parse-time stratification and the reactor's conservative
/// dispatch (SPEC-4 §4.1) both hang off this walk. Schema bodies referenced by expand/fix are
/// the caller's concern (the reactor walks its registry; the parser rejects per-body).
pub fn term_contains_in_view(t: &Term) -> bool {
    match t {
        Term::Input | Term::Fix { .. } => false,
        Term::Select { pred, of } => pred_contains_in_view(pred) || term_contains_in_view(of),
        Term::Union { left, right } | Term::Intersect { left, right } => {
            term_contains_in_view(left) || term_contains_in_view(right)
        }
        Term::Mask { policy, of } => {
            let trust_reflective = match policy {
                MaskPolicy::Trust(p) => pred_contains_in_view(p),
                _ => false,
            };
            trust_reflective || term_contains_in_view(of)
        }
        Term::Group { of, .. }
        | Term::Prune { of, .. }
        | Term::Expand { of, .. }
        | Term::Resolve { of, .. } => term_contains_in_view(of),
    }
}

/// group(key, D) @ root — filing rules per ERRATA-2 E6; annotate tags thread into entries (E7).
fn eval_group(
    key: &GroupKey,
    set: &DeltaSet,
    negated: &BTreeSet<String>,
    root: &str,
    scope: &EvalScope,
) -> Result<(HView, LogicalTree), String> {
    let mut buckets: BTreeMap<String, BTreeMap<String, HVEntry>> = BTreeMap::new();
    let mut entries = 0;
    scope.check(Summary {
        nodes: 1,
        depth: 1,
        ..Default::default()
    })?;
    scope.visit("group-node");
    let mut file = |prop: &str, d: &Delta| -> Result<(), String> {
        if !buckets.contains_key(prop) {
            scope.check(Summary {
                nodes: 1,
                entries,
                max_buckets: buckets.len() + 1,
                depth: 1,
            })?;
            scope.visit("bucket");
            buckets.insert(prop.into(), BTreeMap::new());
        }
        if !buckets[prop].contains_key(&d.id) {
            scope.check(Summary {
                nodes: 1,
                entries: entries + 1,
                max_buckets: buckets.len(),
                depth: 1,
            })?;
            scope.visit("entry");
            entries += 1;
            buckets.get_mut(prop).unwrap().insert(
                d.id.clone(),
                HVEntry {
                    delta: d.clone(),
                    negated: negated.contains(&d.id),
                    expanded: BTreeMap::new(),
                    readings: BTreeMap::new(),
                },
            );
        }
        Ok(())
    };
    for d in set.iter() {
        for ptr in &d.claims.pointers {
            let Target::Entity(er) = &ptr.target else {
                continue;
            };
            if er.id != root {
                continue;
            }
            match key {
                GroupKey::ByTargetContext => {
                    if let Some(ctx) = &er.context {
                        file(ctx, d)?;
                    }
                }
                GroupKey::ByRole => file(&ptr.role, d)?,
            }
        }
    }
    let tree = LogicalTree {
        own_entries: entries,
        own_buckets: buckets.len(),
        children: BTreeMap::new(),
    };
    Ok((
        HView {
            id: root.into(),
            props: buckets
                .into_iter()
                .map(|(p, b)| (p, b.into_values().collect()))
                .collect(),
        },
        tree,
    ))
}

/// Evaluate a named schema at a root over the SAME delta set the enclosing evaluation received
/// (SPEC-2 §4.5). Termination is the schema DAG's, enforced at registry build (SPEC-3 §3).
struct EvalStep {
    value: EvalResult,
    tree: Option<LogicalTree>,
}
impl EvalStep {
    fn plain(value: EvalResult) -> Self {
        Self { value, tree: None }
    }
    fn hview(h: HView, tree: LogicalTree) -> Self {
        Self {
            value: EvalResult::HView(h),
            tree: Some(tree),
        }
    }
}
fn eval_schema(
    schema_ref: &SchemaRef,
    input: &DeltaSet,
    root: &str,
    registry: Option<&SchemaRegistry>,
    bindings: Option<&Bindings>,
    scope: &EvalScope,
    memo: &mut Memo<'_>,
) -> Result<(HView, LogicalTree), String> {
    let label = match schema_ref {
        SchemaRef::Name(n) => n.clone(),
        SchemaRef::Pinned(h) => format!("pinned:{}", &h[..h.len().min(16)]),
    };
    let registry = registry.ok_or(format!(
        "schema {label} referenced but no registry supplied (E10)"
    ))?;
    let schema = registry
        .resolve(schema_ref)
        .ok_or(format!("unknown schema: {label} (E10/E13)"))?;
    let key = ChildKey {
        schema: schema_ref,
        bindings,
        root,
    };
    if let Some(found) = memo.active(scope).and_then(|m| m.get(&key)) {
        return Ok((found.view, found.tree));
    }
    let step = eval_term_inner(
        &schema.body,
        input,
        Some(root),
        Some(registry),
        bindings,
        scope,
        memo,
    )?;
    match step.value {
        EvalResult::HView(view) => {
            let value = ChildValue {
                view,
                tree: step.tree.unwrap(),
            };
            if let Some(m) = memo.active(scope) {
                m.put(&key, &value);
            }
            Ok((value.view, value.tree))
        }
        _ => Err(format!(
            "schema {label} body must be an HView-sort term (E10)"
        )),
    }
}

/// One child evaluation as a memo sees it (SPEC-18 §4.12 reading 21): one schema body at one root,
/// under the bindings in effect. The term, the registry, `now` and the input are not in the key;
/// a memo is right only where its owner keeps them fixed.
#[derive(Debug, Clone, Copy)]
pub struct ChildKey<'a> {
    /// The schema reference as the term writes it: the name, or the pinned hash.
    pub schema: &'a SchemaRef,
    /// The request's bindings, or those of the nearest enclosing `fix` that has them.
    pub bindings: Option<&'a Bindings>,
    /// The root entity.
    pub root: &'a str,
}

/// What a child evaluation gave: its HView, and the logical shape an enclosing evaluation records
/// for it. Only the evaluator makes one, so a memo can store and return it but not forge it.
#[derive(Debug, Clone)]
pub struct ChildValue {
    view: HView,
    tree: LogicalTree,
}

impl ChildValue {
    pub fn view(&self) -> &HView {
        &self.view
    }
}

/// A hook around each child evaluation: `get` before it (a hit skips the evaluation and everything
/// under it), `put` after it. The evaluator decides nothing about which answers stay right; the
/// memo's owner does. Under an evaluation budget the evaluator never calls either.
pub trait ChildMemo {
    fn get(&mut self, key: &ChildKey<'_>) -> Option<ChildValue>;
    fn put(&mut self, key: &ChildKey<'_>, value: &ChildValue);
}

/// The memo an evaluation carries, if any.
pub(crate) struct Memo<'m>(pub(crate) Option<&'m mut dyn ChildMemo>);

impl Memo<'_> {
    /// The memo, or none under a budget: a hit returns a child without the work a budget counts.
    fn active(&mut self, scope: &EvalScope) -> Option<&mut dyn ChildMemo> {
        if scope.limits.is_some() {
            return None;
        }
        match &mut self.0 {
            Some(m) => Some(&mut **m),
            None => None,
        }
    }
}

/// Look up an expand's reading — the child's resolution Schema (issue #23). Mirrors eval_schema's
/// error discipline: unknown references fail loudly, never fall back.
// ERRATA-5 R11: check every reading that a resolve applies before it evaluates anything: its own,
// and the reading of each expand it reaches, through the registry. So the refusal of an aliased
// reading order depends on the term alone, never on the entries. Mirrors TS
// `refuseAliasedReadings`.
fn refuse_aliased_readings(
    term: &Term,
    registry: Option<&SchemaRegistry>,
    seen: &mut BTreeSet<String>,
) -> Result<(), String> {
    match term {
        Term::Input => Ok(()),
        Term::Select { of, .. }
        | Term::Mask { of, .. }
        | Term::Group { of, .. }
        | Term::Prune { of, .. } => refuse_aliased_readings(of, registry, seen),
        Term::Union { left, right } | Term::Intersect { left, right } => {
            refuse_aliased_readings(left, registry, seen)?;
            refuse_aliased_readings(right, registry, seen)
        }
        Term::Expand {
            schema,
            reading,
            of,
            ..
        } => {
            let child = reading
                .as_ref()
                .and_then(|r| registry.and_then(|reg| reg.resolve_reading(r)));
            if let Some(child) = child {
                refuse_aliased_reading(child)?;
            }
            refuse_aliased_readings(of, registry, seen)?;
            refuse_aliased_in_body(schema, registry, seen)
        }
        Term::Fix { schema, .. } => refuse_aliased_in_body(schema, registry, seen),
        Term::Resolve { schema, of } => {
            refuse_aliased_reading(schema)?;
            refuse_aliased_readings(of, registry, seen)
        }
    }
}

fn refuse_aliased_in_body(
    schema_ref: &SchemaRef,
    registry: Option<&SchemaRegistry>,
    seen: &mut BTreeSet<String>,
) -> Result<(), String> {
    let key = match schema_ref {
        SchemaRef::Name(n) => format!("name:{n}"),
        SchemaRef::Pinned(h) => format!("hash:{h}"),
    };
    if !seen.insert(key) {
        return Ok(());
    }
    match registry.and_then(|reg| reg.resolve(schema_ref)) {
        Some(schema) => refuse_aliased_readings(&schema.body, registry, seen),
        None => Ok(()),
    }
}

fn lookup_reading(
    reading_ref: &SchemaRef,
    registry: Option<&SchemaRegistry>,
) -> Result<Schema, String> {
    let label = match reading_ref {
        SchemaRef::Name(n) => n.clone(),
        SchemaRef::Pinned(h) => format!("pinned:{}", &h[..h.len().min(16)]),
    };
    let registry = registry.ok_or(format!(
        "reading {label} referenced but no registry supplied (issue #23)"
    ))?;
    registry
        .resolve_reading(reading_ref)
        .cloned()
        .ok_or(format!("unknown reading: {label} (issue #23)"))
}

/// Retain the caller-authorized claims whose signed validity interval contains `now`.
/// This is a slice, not a negation mask or a policy choosing a winning claim.
pub fn governed_deltas(
    input: &DeltaSet,
    now: f64,
    admits_author: impl Fn(&str) -> bool,
) -> Result<DeltaSet, String> {
    if !now.is_finite() {
        return Err("now must be a finite number".to_string());
    }
    Ok(fork(input, |delta| {
        admits_author(&delta.claims.author)
            && delta.claims.valid_from <= now
            && delta.claims.valid_until.is_none_or(|end| now < end)
    }))
}

/// Latest signed creation claim per projected key after author and validity filtering.
/// Equal timestamps resolve by ascending content id; input iteration order has no effect.
/// Does not mask negations: pass already-masked candidates when negations matter.
pub fn latest_by_key(
    input: &DeltaSet,
    now: f64,
    admits_author: impl Fn(&str) -> bool,
    key_of: impl Fn(&Delta) -> Option<String>,
) -> Result<BTreeMap<String, Delta>, String> {
    let mut winners = BTreeMap::<String, Delta>::new();
    for delta in governed_deltas(input, now, admits_author)?.iter() {
        let Some(key) = key_of(delta) else {
            continue;
        };
        let replace = match winners.get(&key) {
            None => true,
            Some(current) => {
                delta.claims.timestamp > current.claims.timestamp
                    || (delta.claims.timestamp == current.claims.timestamp && delta.id < current.id)
            }
        };
        if replace {
            winners.insert(key, delta.clone());
        }
    }
    Ok(winners)
}

pub fn eval_term(
    term: &Term,
    input: &DeltaSet,
    root: Option<&str>,
    registry: Option<&SchemaRegistry>,
    bindings: Option<&Bindings>,
) -> Result<EvalResult, String> {
    eval_term_inner(
        term,
        input,
        root,
        registry,
        bindings,
        &EvalScope::native(false),
        &mut Memo(None),
    )
    .map(|s| s.value)
}

fn eval_term_inner(
    term: &Term,
    input: &DeltaSet,
    root: Option<&str>,
    registry: Option<&SchemaRegistry>,
    bindings: Option<&Bindings>,
    scope: &EvalScope,
    memo: &mut Memo<'_>,
) -> Result<EvalStep, String> {
    fn expect_dset(r: EvalStep, op: &str) -> Result<(DeltaSet, BTreeSet<String>), String> {
        match r.value {
            EvalResult::DSet { set, negated, .. } => Ok((set, negated)),
            _ => Err(format!("{op} requires a DSet operand (E9)")),
        }
    }
    fn expect_hview(r: EvalStep, op: &str) -> Result<(HView, LogicalTree), String> {
        match r.value {
            EvalResult::HView(h) => Ok((h, r.tree.unwrap())),
            _ => Err(format!("{op} requires an HView operand (E9)")),
        }
    }
    match term {
        Term::Input => Ok(EvalStep::plain(dset_result(input.clone()))),
        Term::Select { pred, of } => {
            let (set, _) = expect_dset(
                eval_term_inner(of, input, root, registry, bindings, scope, memo)?,
                "select",
            )?;
            let pred = resolve_reflective(
                &expand_aliased(&substitute_holes(pred, bindings)?, input, root)?,
                input,
                root,
                registry,
                bindings,
                scope,
                memo,
            )?;
            let mut kept = BTreeSet::new();
            for d in set.iter() {
                if eval_pred(&pred, d, root)? {
                    kept.insert(d.id.clone());
                }
            }
            Ok(EvalStep::plain(dset_result(fork(&set, |d: &Delta| {
                kept.contains(&d.id)
            }))))
        }
        Term::Union { left, right } => {
            let (l, _) = expect_dset(
                eval_term_inner(left, input, root, registry, bindings, scope, memo)?,
                "union",
            )?;
            let (r, _) = expect_dset(
                eval_term_inner(right, input, root, registry, bindings, scope, memo)?,
                "union",
            )?;
            Ok(EvalStep::plain(dset_result(merge(&l, &r))))
        }
        Term::Intersect { left, right } => {
            // left ∩ right, keyed by content-addressed id (SPEC-2 §4.9). Plain DSet result: any
            // mask(annotate) tag channel on an operand is dropped, like select/union (E14).
            let (l, _) = expect_dset(
                eval_term_inner(left, input, root, registry, bindings, scope, memo)?,
                "intersect",
            )?;
            let (r, _) = expect_dset(
                eval_term_inner(right, input, root, registry, bindings, scope, memo)?,
                "intersect",
            )?;
            Ok(EvalStep::plain(dset_result(fork(&l, |d: &Delta| {
                r.contains(&d.id)
            }))))
        }
        Term::Mask { policy, of } => {
            let (set, _) = expect_dset(
                eval_term_inner(of, input, root, registry, bindings, scope, memo)?,
                "mask",
            )?;
            Ok(EvalStep::plain(match policy {
                MaskPolicy::Drop => {
                    let negated = compute_negated(&set, None, root)?;
                    dset_result(fork(&set, |d: &Delta| !negated.contains(&d.id)))
                }
                MaskPolicy::Annotate => {
                    let negated = compute_negated(&set, None, root)?;
                    EvalResult::DSet {
                        set,
                        negated,
                        annotated: true,
                    }
                }
                MaskPolicy::Trust(pred) => {
                    let pred = resolve_reflective(
                        &expand_aliased(&substitute_holes(pred, bindings)?, input, root)?,
                        input,
                        root,
                        registry,
                        bindings,
                        scope,
                        memo,
                    )?;
                    let negated = compute_negated(&set, Some(&pred), root)?;
                    dset_result(fork(&set, |d: &Delta| !negated.contains(&d.id)))
                }
            }))
        }
        Term::Group { key, of } => {
            let root = root.ok_or("group requires an ambient root entity (E9)")?;
            let (set, negated) = expect_dset(
                eval_term_inner(of, input, Some(root), registry, bindings, scope, memo)?,
                "group",
            )?;
            let (h, tree) = eval_group(key, &set, &negated, root, scope)?;
            Ok(EvalStep::hview(h, tree))
        }
        Term::Prune { keep, of } => {
            let (h, mut tree) = expect_hview(
                eval_term_inner(of, input, root, registry, bindings, scope, memo)?,
                "prune",
            )?;
            let h = match keep {
                PruneKeep::All => h,
                PruneKeep::Match(m) => {
                    let m = expand_str_match(m, input, root)?;
                    let mut kept = BTreeSet::new();
                    for prop in h.props.keys() {
                        if str_match(&m, prop)? {
                            kept.insert(prop.clone());
                        }
                    }
                    tree.children.retain(|(prop, _, _), _| kept.contains(prop));
                    tree.own_entries = h
                        .props
                        .iter()
                        .filter(|(p, _)| kept.contains(*p))
                        .map(|(_, es)| es.len())
                        .sum();
                    tree.own_buckets = kept.len();
                    HView {
                        id: h.id,
                        props: h
                            .props
                            .into_iter()
                            .filter(|(prop, _)| kept.contains(prop))
                            .collect(),
                    }
                }
            };
            scope.check(tree.summary())?;
            Ok(EvalStep::hview(h, tree))
        }
        Term::Expand {
            role,
            schema,
            reading,
            of,
        } => {
            let (h, mut tree) = expect_hview(
                eval_term_inner(of, input, root, registry, bindings, scope, memo)?,
                "expand",
            )?;
            let role = expand_str_match(role, input, root)?;
            // Resolve the child's reading once, up front — an unknown reading fails the whole
            // evaluation loudly, exactly as an unknown gather schema does (issue #23).
            let reading = match reading {
                None => None,
                Some(r) => {
                    let reading = lookup_reading(r, registry)?;
                    Some(if scope.bind_readings {
                        bind_program_reading(&reading, bindings)?
                    } else {
                        reading
                    })
                }
            };
            let mut props: BTreeMap<String, Vec<HVEntry>> = BTreeMap::new();
            for (prop, entries) in h.props {
                let mut out = Vec::with_capacity(entries.len());
                for (entry_index, mut e) in entries.into_iter().enumerate() {
                    for (i, ptr) in e.delta.claims.pointers.iter().enumerate() {
                        // Only role-matching EntityRef pointers expand; everything else passes
                        // through as written (E11, SPEC-3 §7 graceful degradation).
                        let Target::Entity(er) = &ptr.target else {
                            continue;
                        };
                        if !str_match(&role, &ptr.role)? {
                            continue;
                        }
                        let child_scope = scope.descend()?;
                        let (nested, child_tree) = eval_schema(
                            schema,
                            input,
                            &er.id,
                            registry,
                            bindings,
                            &child_scope,
                            memo,
                        )?;
                        scope.visit("child-ready");
                        tree.children
                            .insert((prop.clone(), entry_index, i), child_tree.summary());
                        scope.check(tree.summary())?;
                        scope.visit("attachment");
                        e.expanded.insert(i, nested);
                        if let Some(r) = &reading {
                            e.readings.insert(i, r.clone());
                        }
                    }
                    out.push(e);
                }
                props.insert(prop, out);
            }
            Ok(EvalStep::hview(HView { id: h.id, props }, tree))
        }
        Term::Fix {
            schema,
            entity,
            bindings: fix_bindings,
        } => {
            // The invocation instruction: ambient root is set explicitly (E10); bindings, when
            // present, become the ambient hole environment for the invoked body (E15).
            let (h, tree) = eval_schema(
                schema,
                input,
                entity,
                registry,
                fix_bindings.as_ref().or(bindings),
                scope,
                memo,
            )?;
            Ok(EvalStep::hview(h, tree))
        }
        Term::Resolve { schema, of } => {
            refuse_aliased_readings(term, registry, &mut BTreeSet::new())?;
            let (h, _tree) = expect_hview(
                eval_term_inner(of, input, root, registry, bindings, scope, memo)?,
                "resolve",
            )?;
            let bound = if scope.bind_readings {
                bind_program_reading(schema, bindings)?
            } else {
                schema.clone()
            };
            Ok(EvalStep::plain(EvalResult::View(resolve_view(&bound, &h)?)))
        }
    }
}

/// A validity read at a caller-supplied instant. The raw evaluator above remains available for
/// storage and federation machinery; it makes no assertion about which claims currently bind.
pub fn eval_term_at(
    term: &Term,
    input: &DeltaSet,
    now: f64,
    root: Option<&str>,
    registry: Option<&SchemaRegistry>,
    bindings: Option<&Bindings>,
) -> Result<EvalResult, String> {
    eval_term_at_with_memo(term, input, now, root, registry, bindings, None)
}

/// `eval_term_at` with a hook around each child evaluation (`ChildMemo`). The evaluation has no
/// budget, so the hook is always called.
pub fn eval_term_at_with_memo(
    term: &Term,
    input: &DeltaSet,
    now: f64,
    root: Option<&str>,
    registry: Option<&SchemaRegistry>,
    bindings: Option<&Bindings>,
    memo: Option<&mut dyn ChildMemo>,
) -> Result<EvalResult, String> {
    if !now.is_finite() {
        return Err("now must be a finite number".to_string());
    }
    let valid = fork(input, |d: &Delta| {
        d.claims.valid_from <= now && d.claims.valid_until.is_none_or(|end| now < end)
    });
    eval_term_inner(
        term,
        &valid,
        root,
        registry,
        bindings,
        &EvalScope::native(false),
        &mut Memo(memo),
    )
    .map(|s| s.value)
}

/// Explicit program invocation additionally binds variables in every executed reading. The
/// legacy evaluator remains available with its established native optional-binding behavior.
pub fn eval_bound_program_at(
    term: &Term,
    input: &DeltaSet,
    at: f64,
    root: Option<&str>,
    registry: Option<&SchemaRegistry>,
    bindings: &Bindings,
) -> Result<EvalResult, String> {
    if !at.is_finite() {
        return Err("evaluation time must be finite".into());
    }
    let valid = fork(input, |d: &Delta| {
        d.claims.valid_from <= at && d.claims.valid_until.is_none_or(|end| at < end)
    });
    eval_term_inner(
        term,
        &valid,
        root,
        registry,
        Some(bindings),
        &EvalScope::native(true),
        &mut Memo(None),
    )
    .map(|s| s.value)
}

fn bind_string_match(m: &StrMatch, b: &Bindings) -> Result<StrMatch, String> {
    Ok(match m {
        StrMatch::Aliased(a) => {
            let mut a = (**a).clone();
            a.trust = a
                .trust
                .as_ref()
                .map(|p| bind_program_predicate(p, b))
                .transpose()?;
            StrMatch::Aliased(Box::new(a))
        }
        _ => m.clone(),
    })
}
fn bind_program_predicate(p: &Pred, b: &Bindings) -> Result<Pred, String> {
    let p = substitute_holes(p, Some(b))?;
    Ok(match p {
        Pred::And(l, r) => Pred::And(
            Box::new(bind_program_predicate(&l, b)?),
            Box::new(bind_program_predicate(&r, b)?),
        ),
        Pred::Or(l, r) => Pred::Or(
            Box::new(bind_program_predicate(&l, b)?),
            Box::new(bind_program_predicate(&r, b)?),
        ),
        Pred::Not(p) => Pred::Not(Box::new(bind_program_predicate(&p, b)?)),
        Pred::InView {
            term,
            field,
            extract,
        } => Pred::InView {
            term: Box::new(bind_program_term(&term, b)?),
            field,
            extract,
        },
        Pred::HasPointer(mut p) => {
            p.role = p
                .role
                .as_ref()
                .map(|m| bind_string_match(m, b))
                .transpose()?;
            p.context = p
                .context
                .as_ref()
                .map(|m| bind_string_match(m, b))
                .transpose()?;
            Pred::HasPointer(p)
        }
        _ => p,
    })
}
fn bind_program_term(t: &Term, b: &Bindings) -> Result<Term, String> {
    Ok(match t {
        Term::Input | Term::Fix { .. } => t.clone(),
        Term::Select { pred, of } => Term::Select {
            pred: bind_program_predicate(pred, b)?,
            of: Box::new(bind_program_term(of, b)?),
        },
        Term::Union { left, right } => Term::Union {
            left: Box::new(bind_program_term(left, b)?),
            right: Box::new(bind_program_term(right, b)?),
        },
        Term::Intersect { left, right } => Term::Intersect {
            left: Box::new(bind_program_term(left, b)?),
            right: Box::new(bind_program_term(right, b)?),
        },
        Term::Mask { policy, of } => Term::Mask {
            policy: match policy {
                MaskPolicy::Trust(p) => MaskPolicy::Trust(bind_program_predicate(p, b)?),
                _ => policy.clone(),
            },
            of: Box::new(bind_program_term(of, b)?),
        },
        Term::Group { key, of } => Term::Group {
            key: key.clone(),
            of: Box::new(bind_program_term(of, b)?),
        },
        Term::Prune { keep, of } => Term::Prune {
            keep: match keep {
                PruneKeep::All => keep.clone(),
                PruneKeep::Match(m) => PruneKeep::Match(bind_string_match(m, b)?),
            },
            of: Box::new(bind_program_term(of, b)?),
        },
        Term::Expand {
            role,
            schema,
            reading,
            of,
        } => Term::Expand {
            role: bind_string_match(role, b)?,
            schema: schema.clone(),
            reading: reading.clone(),
            of: Box::new(bind_program_term(of, b)?),
        },
        Term::Resolve { schema, of } => Term::Resolve {
            schema: bind_program_reading(schema, Some(b))?,
            of: Box::new(bind_program_term(of, b)?),
        },
    })
}
/// Substitute a reading's explicit environment without changing its registered signed pin.
/// No source or host observation is needed to bind a variable to its supplied primitive.
pub fn bind_program_reading(s: &Schema, bindings: Option<&Bindings>) -> Result<Schema, String> {
    use crate::resolution::Policy;
    let Some(b) = bindings else {
        return Ok(s.clone());
    };
    fn order(
        o: &crate::resolution::Order,
        b: &Bindings,
    ) -> Result<crate::resolution::Order, String> {
        use crate::resolution::Order;
        Ok(match o {
            Order::ByPred { pred, then } => Order::ByPred {
                pred: bind_program_predicate(pred, b)?,
                then: Box::new(order(then, b)?),
            },
            Order::Chain(xs) => {
                Order::Chain(xs.iter().map(|o| order(o, b)).collect::<Result<_, _>>()?)
            }
            _ => o.clone(),
        })
    }
    fn policy(p: &Policy, b: &Bindings) -> Result<Policy, String> {
        Ok(match p {
            Policy::Pick(o) => Policy::Pick(order(o, b)?),
            Policy::All(o, distinct) => Policy::All(order(o, b)?, *distinct),
            Policy::Conflicts(o) => Policy::Conflicts(order(o, b)?),
            Policy::AbsentAs { constant, then } => Policy::AbsentAs {
                constant: constant.clone(),
                then: Box::new(policy(then, b)?),
            },
            _ => p.clone(),
        })
    }
    let mut s = s.clone();
    s.props = s
        .props
        .iter()
        .map(|(name, p)| Ok((name.clone(), policy(p, b)?)))
        .collect::<Result<_, String>>()?;
    s.default = policy(&s.default, b)?;
    Ok(s)
}

/// Canonical serialization of an evaluation result (ERRATA-2 E2, E7).
pub fn result_canonical_hex(result: &EvalResult) -> String {
    match result {
        EvalResult::View(v) => view_canonical_hex(v),
        EvalResult::HView(h) => hview_canonical_hex(h),
        EvalResult::DSet {
            set,
            negated,
            annotated,
        } => {
            let ids: Vec<CborValue> = set
                .ids()
                .into_iter()
                .map(|id| CborValue::Tstr(id.to_string()))
                .collect();
            let bytes = if !annotated {
                encode(&CborValue::Array(ids))
            } else {
                let negated: Vec<CborValue> = negated
                    .iter()
                    .map(|id| CborValue::Tstr(id.clone()))
                    .collect();
                encode(&CborValue::Map(vec![
                    ("ids".to_string(), CborValue::Array(ids)),
                    ("negated".to_string(), CborValue::Array(negated)),
                ]))
            };
            hex::encode(bytes)
        }
    }
}

/// Select one supplied definition through explicit gather, author selection and ordering.
pub(crate) fn selected_definition(
    body: &Term,
    dset: &DeltaSet,
    schema_entity: &str,
    now: f64,
    admits_author: impl Fn(&str) -> bool,
    order: &Order,
) -> Result<HVEntry, String> {
    // Filter authors before mask: a foreign negation cannot suppress governing law.
    let governed = governed_deltas(dset, now, admits_author)?;
    let result = eval_term_at(body, &governed, now, Some(schema_entity), None, None)?;
    let EvalResult::HView(h) = result else {
        return Err("bootstrap body must yield an HView".to_string());
    };
    let empty = Vec::new();
    let defs = h.props.get("definition").unwrap_or(&empty);
    if defs.is_empty() {
        return Err(format!(
            "no surviving schema definition for {schema_entity}"
        ));
    }
    Ok(first_by_order(order, defs)?.unwrap().clone())
}

/// Materialization-only operational bounds; native/default/profile1 entry points remain unchanged.
pub fn eval_materialization_term_at(
    term: &Term,
    input: &DeltaSet,
    at: f64,
    limits: MaterializationEvaluationLimits,
    root: Option<&str>,
    registry: Option<&SchemaRegistry>,
    bindings: &Bindings,
) -> Result<EvalResult, String> {
    if !at.is_finite() {
        return Err("evaluation time must be finite".into());
    }
    let valid = fork(input, |d| {
        d.claims.valid_from <= at && d.claims.valid_until.is_none_or(|end| at < end)
    });
    eval_term_inner(
        term,
        &valid,
        root,
        registry,
        Some(bindings),
        &EvalScope::bounded(limits)?,
        &mut Memo(None),
    )
    .map(|s| s.value)
}

#[cfg(test)]
#[test]
fn deterministic_logical_visitation() {
    let v: serde_json::Value = serde_json::from_str(include_str!(
        "../../../../../vectors/materialization/commands.json"
    ))
    .unwrap();
    for (id, groups, descents) in [
        ("bounded_dag_exact", 15, 14),
        ("bounded_dag_node_over", 15, 14),
        ("bounded_dag_depth_over", 3, 3),
        ("bounded_dag_exponential_early_stop", 43, 42),
        ("bounded_wrappers_non_cumulative", 15, 14),
        ("bounded_pending_child_prunes_to_one", 200, 199),
    ] {
        let f = v["positives"]
            .as_array()
            .unwrap()
            .iter()
            .chain(v["negatives"].as_array().unwrap())
            .find(|f| f["id"] == id)
            .unwrap();
        let b = if f["boot"].is_object() {
            &f["boot"]
        } else {
            &v["boot"]
        };
        let configuration = crate::json_profile::parse_delta(&b["configuration"]).unwrap();
        let limits_bytes = configuration
            .claims
            .pointers
            .iter()
            .find_map(|p| {
                if p.role.ends_with(".limits") {
                    if let Target::Bytes { value, .. } = &p.target {
                        return Some(value);
                    }
                }
                None
            })
            .unwrap();
        let limits = crate::term_io::cbor_to_json(&crate::cbor::decode(limits_bytes).unwrap());
        let top = f["request"]["claims"]["pointers"]
            .as_array()
            .unwrap()
            .iter()
            .find(|p| p["role"].as_str().unwrap().ends_with(".hyperschema"))
            .unwrap()["target"]["delta"]
            .as_str();
        // Native syntax/data loaders only: the resolve-owned probe has no upward command dependency.
        let mut hypers = Vec::new();
        let mut readings = Vec::new();
        let mut selected = None;
        for raw in f["delivery"].as_array().unwrap() {
            let d = crate::json_profile::parse_delta(raw).unwrap();
            let text = |suffix: &str| {
                d.claims.pointers.iter().find_map(|p| {
                    if p.role.ends_with(suffix) {
                        if let Target::Primitive(Primitive::Str(v)) = &p.target {
                            return Some(v.clone());
                        }
                    }
                    None
                })
            };
            let Some(body) = text(".term") else {
                continue;
            };
            let value = crate::term_io::cbor_to_json(
                &crate::cbor::decode(&hex::decode(body).unwrap()).unwrap(),
            );
            let name = text(".name").unwrap();
            if d.claims
                .pointers
                .iter()
                .any(|p| p.role == "rhizomatic.hyperschema.term")
            {
                let h = crate::schema::HyperSchema {
                    name,
                    alg: 1,
                    body: crate::term_json::parse_term(&value).unwrap(),
                };
                if Some(d.id.as_str()) == top {
                    selected = Some(h.body.clone());
                }
                hypers.push(h);
            } else {
                let mut r = crate::term_json::parse_schema(&value).unwrap();
                r.name = Some(name);
                readings.push(r);
            }
        }
        let registry = SchemaRegistry::build(hypers, readings).unwrap();
        let term = selected.unwrap();
        let base = if f["rows"].is_array() {
            f
        } else {
            v["positives"]
                .as_array()
                .unwrap()
                .iter()
                .find(|p| p["id"] == f["fixtureSourceId"])
                .unwrap()
        };
        let rows = DeltaSet::from_deltas(
            base["rows"]
                .as_array()
                .unwrap()
                .iter()
                .map(|d| crate::json_profile::parse_delta(d).unwrap()),
        )
        .unwrap();
        let bindings = Bindings::new();
        let scope = EvalScope::bounded(MaterializationEvaluationLimits {
            nodes: limits["nodes"].as_f64().unwrap() as usize,
            entries: limits["entries"].as_f64().unwrap() as usize,
            buckets: limits["buckets"].as_f64().unwrap() as usize,
            depth: limits["depth"].as_f64().unwrap() as usize,
        })
        .unwrap();
        let result = eval_term_inner(
            &term,
            &rows,
            Some("item:fern"),
            Some(&registry),
            Some(&bindings),
            &scope,
            &mut Memo(None),
        );
        if v["positives"]
            .as_array()
            .unwrap()
            .iter()
            .any(|f| f["id"] == id)
        {
            assert!(matches!(result.unwrap().value, EvalResult::HView(_)));
        } else {
            assert_eq!(result.err().unwrap(), "resource-limit");
        }
        let visits = scope.visits.borrow();
        assert_eq!(
            visits.iter().filter(|s| s.1 == "group-node").count(),
            groups,
            "{id}"
        );
        assert_eq!(
            visits.iter().filter(|s| s.1 == "descent").count(),
            descents,
            "{id}"
        );
        if id == "bounded_dag_exponential_early_stop" {
            assert_eq!(visits.iter().filter(|s| s.1 == "attachment").count(), 30);
        }
        if id == "bounded_dag_node_over" {
            assert!(matches!(
                eval_bound_program_at(
                    &term,
                    &rows,
                    1000.,
                    Some("item:fern"),
                    Some(&registry),
                    &bindings
                )
                .unwrap(),
                EvalResult::HView(_)
            ));
        }
        // Ready child temporaries are bounded per active expansion-path frame, not globally.
        let mut pending = BTreeMap::<usize, usize>::new();
        for (depth, event) in visits.iter() {
            if *event == "child-ready" {
                let n = pending.entry(*depth).or_default();
                *n += 1;
                assert!(*n <= 1, "{id}: two pending children at depth{depth}");
            }
            if *event == "attachment" {
                let n = pending.get_mut(depth).unwrap();
                assert_eq!(*n, 1);
                *n -= 1;
            }
        }
        println!("materialization-visitation:{id}:{groups}:{descents}:max-pending-per-frame=1");
    }
}

/// The memo and a budget (SPEC-18 §4.12 reading 21; README §5.8): an evaluation with a budget and
/// a memo never calls the memo, and the same evaluation without the budget does.
#[cfg(test)]
#[test]
fn a_budget_turns_the_child_memo_off() {
    #[derive(Default)]
    struct Calls {
        gets: usize,
        puts: usize,
        held: Vec<(String, ChildValue)>,
    }
    impl ChildMemo for Calls {
        fn get(&mut self, key: &ChildKey<'_>) -> Option<ChildValue> {
            self.gets += 1;
            let k = format!("{:?}|{:?}|{}", key.schema, key.bindings, key.root);
            self.held
                .iter()
                .find(|(h, _)| *h == k)
                .map(|(_, v)| v.clone())
        }
        fn put(&mut self, key: &ChildKey<'_>, value: &ChildValue) {
            self.puts += 1;
            let k = format!("{:?}|{:?}|{}", key.schema, key.bindings, key.root);
            self.held.push((k, value.clone()));
        }
    }
    let v: serde_json::Value =
        serde_json::from_str(include_str!("../../../../../vectors/store/rounds.json")).unwrap();
    let deltas = DeltaSet::from_deltas(v["deltas"].as_array().unwrap().iter().map(|d| {
        crate::set::make_delta(
            crate::json_profile::parse_claims(&d["claims"]).unwrap(),
            None,
        )
        .unwrap()
    }))
    .unwrap();
    let registry = SchemaRegistry::build(
        v["schemas"]
            .as_array()
            .unwrap()
            .iter()
            .map(|s| crate::schema::HyperSchema {
                name: s["name"].as_str().unwrap().to_string(),
                alg: 1,
                body: crate::term_json::parse_term(&s["body"]).unwrap(),
            })
            .collect(),
        vec![],
    )
    .unwrap();
    let term = Term::Fix {
        schema: SchemaRef::Name("Tree3".into()),
        entity: "garden:1".into(),
        bindings: None,
    };
    let run = |scope: &EvalScope| {
        let mut calls = Calls::default();
        let result = eval_term_inner(
            &term,
            &deltas,
            Some("garden:1"),
            Some(&registry),
            None,
            scope,
            &mut Memo(Some(&mut calls)),
        )
        .unwrap()
        .value;
        (result_canonical_hex(&result), calls.gets, calls.puts)
    };
    let budget = EvalScope::bounded(MaterializationEvaluationLimits {
        nodes: 4096,
        entries: 16384,
        buckets: 256,
        depth: 32,
    })
    .unwrap();
    let (bounded, gets, puts) = run(&budget);
    assert_eq!((gets, puts), (0, 0), "a budget calls no memo");
    let (free, gets, puts) = run(&EvalScope::native(false));
    assert!(gets > 0 && puts > 0, "without a budget the memo is called");
    assert_eq!(bounded, free);
}

/// The in-progress rule of `mask` on a negation cycle (SPEC-2 §4.3, ERRATA-2 E26). A verified set
/// cannot hold a cycle, so this test calls the walk with a negator map. `compute_negated` asks
/// about each member in id order; here the first id asked is the start. The answer depends on
/// the start. The TypeScript test "mask on a negation cycle: the answer depends on the start" pins
/// the same answers for the same graphs.
#[cfg(test)]
#[test]
fn mask_on_a_negation_cycle_depends_on_the_start() {
    let two = [("a", "b"), ("b", "a")];
    let three = [("b", "a"), ("c", "b"), ("a", "c")];
    // The walk meets b in progress below the start: c's answer comes from b's in-progress answer.
    let b_negates_two = [("b", "a"), ("b", "c"), ("c", "b")];
    // Each case: the graph as "x negates y" pairs, the start, and the members that stand.
    type Case<'a> = (&'a [(&'a str, &'a str)], &'a str, &'a [&'a str]);
    let cases: [Case; 6] = [
        (&two, "a", &["a"]),
        (&two, "b", &["b"]),
        (&three, "a", &["b"]),
        (&three, "b", &["c"]),
        (&three, "c", &["a"]),
        (&b_negates_two, "a", &["b"]),
    ];
    for (edges, start, standing) in cases {
        let mut negators: HashMap<String, Vec<String>> = HashMap::new();
        for (x, y) in edges {
            negators
                .entry(y.to_string())
                .or_default()
                .push(x.to_string());
        }
        let mut order: Vec<&str> = vec![start];
        for id in edges.iter().flat_map(|(x, y)| [*x, *y]) {
            if !order.contains(&id) {
                order.push(id);
            }
        }
        let mut memo = HashMap::new();
        let mut kept: Vec<&str> = order
            .into_iter()
            .filter(|id| !is_negated(id, &negators, &mut memo))
            .collect();
        kept.sort();
        assert_eq!(kept, standing, "start {start}");
    }
}
