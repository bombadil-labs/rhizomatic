//! Resolution (SPEC-5, ERRATA-5): a Schema — per-property Policies + a default — resolves a
//! HyperView into a View. Mirrors ../ts/src/resolution.ts.

use std::cmp::Ordering;
use std::collections::{BTreeMap, BTreeSet};

use crate::cbor::{decode, encode, CborValue};
use crate::hview::{HVEntry, HView};
use crate::pred::{compare_primitives, eval_pred, pred_holds_aliased, Pred};
use crate::types::{Primitive, Target};

#[derive(Debug, Clone, PartialEq)]
pub enum View {
    Prim(Primitive),
    /// a bytes leaf, shaped identically to the target (SPEC-5 §5, SPEC-1 §2). Non-primitive:
    /// transparent to merge folds, a full participant in pick/all/conflicts.
    Bytes {
        mime: String,
        value: Vec<u8>,
    },
    Arr(Vec<View>),
    Obj(BTreeMap<String, View>),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum MergeFn {
    Max,
    Min,
    Sum,
    Count,
    And,
    Or,
    ConcatSorted,
}

#[derive(Debug, Clone, PartialEq)]
pub enum Order {
    ByTimestamp { desc: bool },
    ByValidFrom { desc: bool },
    ByAuthorRank(Vec<String>),
    ByPred { pred: Pred, then: Box<Order> },
    Chain(Vec<Order>),
    LexById,
}

#[derive(Debug, Clone, PartialEq)]
pub enum Policy {
    Pick(Order),
    /// distinct (R9): order first, then keep the first occurrence of each distinct value — value
    /// equality is the View's canonical CBOR bytes, the same equality Conflicts dedups by. Only
    /// the literal `true` parses; `distinct: false` is rejected (one spelling per meaning).
    All(Order, bool),
    Merge(MergeFn),
    Conflicts(Order),
    AbsentAs {
        constant: Primitive,
        then: Box<Policy>,
    },
}

#[derive(Debug, Clone, PartialEq)]
pub struct Schema {
    pub props: BTreeMap<String, Policy>,
    pub default: Policy,
    /// Optional identity for a published/self-hosting Schema (SPEC-3 ERRATA S6). An inline Schema
    /// in a `resolve` term stays anonymous (both None); a named Schema carries name + alg version.
    pub name: Option<String>,
    pub alg: Option<f64>,
}

// --- reading orders (ERRATA-5 R11) -----------------------------------------------------------------

// The byPred predicates of one order: each byPred, then its `then`; a chain left to right.
fn order_preds_into<'a>(order: &'a Order, out: &mut Vec<&'a Pred>) {
    match order {
        Order::ByPred { pred, then } => {
            out.push(pred);
            order_preds_into(then, out);
        }
        Order::Chain(orders) => {
            for each in orders {
                order_preds_into(each, out);
            }
        }
        _ => {}
    }
}

fn policy_preds_into<'a>(policy: &'a Policy, out: &mut Vec<&'a Pred>) {
    match policy {
        Policy::AbsentAs { then, .. } => policy_preds_into(then, out),
        Policy::Merge(_) => {}
        Policy::Pick(o) | Policy::All(o, _) | Policy::Conflicts(o) => order_preds_into(o, out),
    }
}

/// The byPred predicates of a reading's orders, in one fixed order: the properties in ascending
/// name order (the canonical string order of a `BTreeMap`), then the default (SPEC-17 §5).
pub(crate) fn reading_order_preds(schema: &Schema) -> Vec<&Pred> {
    let mut out = Vec::new();
    for policy in schema.props.values() {
        policy_preds_into(policy, &mut out);
    }
    policy_preds_into(&schema.default, &mut out);
    out
}

// A reading order has no alias closure (SPEC-5 §3, ERRATA-5 R11). The refusal depends on the
// reading alone: never on the entries, a short-circuit or the sort.
fn refuse_aliased_preds(preds: &[&Pred]) -> Result<(), String> {
    if preds.iter().any(|p| pred_holds_aliased(p)) {
        return Err("aliased is not allowed in a reading order (ERRATA-5 R11)".to_string());
    }
    Ok(())
}

/// Refuses a reading when an order of it holds `aliased` (SPEC-5 §3, ERRATA-5 R11).
pub(crate) fn refuse_aliased_reading(schema: &Schema) -> Result<(), String> {
    refuse_aliased_preds(&reading_order_preds(schema))
}

// --- ordering (R3: every chain ends in an implicit lexById tiebreak) ------------------------------

// A byPred predicate that cannot be evaluated here (an actsFor or an inView that a caller built
// into an order) records its first fault and counts as no match, so the comparison stays a total
// order. The sort then fails. An aliased match never gets here: it is refused before the sort.
fn cmp_by_order(order: &Order, a: &HVEntry, b: &HVEntry, fault: &mut Option<String>) -> Ordering {
    match order {
        Order::ByTimestamp { desc } => {
            let o = a
                .delta
                .claims
                .timestamp
                .partial_cmp(&b.delta.claims.timestamp)
                .expect("timestamps are finite");
            if *desc {
                o.reverse()
            } else {
                o
            }
        }
        Order::ByValidFrom { desc } => {
            let o = a
                .delta
                .claims
                .valid_from
                .partial_cmp(&b.delta.claims.valid_from)
                .expect("valid_from values are finite");
            if *desc {
                o.reverse()
            } else {
                o
            }
        }
        Order::ByAuthorRank(authors) => {
            let rank = |author: &str| {
                authors
                    .iter()
                    .position(|a| a == author)
                    .unwrap_or(authors.len())
            };
            rank(&a.delta.claims.author).cmp(&rank(&b.delta.claims.author))
        }
        Order::ByPred { pred, then } => {
            let mut matches = |e: &HVEntry| {
                eval_pred(pred, &e.delta, None).unwrap_or_else(|error| {
                    if fault.is_none() {
                        *fault = Some(error);
                    }
                    false
                })
            };
            let am = !matches(a);
            let bm = !matches(b);
            match am.cmp(&bm) {
                Ordering::Equal => cmp_by_order(then, a, b, fault),
                o => o, // matches (false < true after negation) first
            }
        }
        Order::Chain(orders) => orders
            .iter()
            .map(|o| cmp_by_order(o, a, b, fault))
            .find(|c| *c != Ordering::Equal)
            .unwrap_or(Ordering::Equal),
        Order::LexById => a.delta.id.cmp(&b.delta.id),
    }
}

fn sort_entries<'a>(order: &Order, entries: &'a [HVEntry]) -> Result<Vec<&'a HVEntry>, String> {
    let mut out: Vec<&HVEntry> = entries.iter().collect();
    let mut fault = None;
    out.sort_by(|a, b| {
        cmp_by_order(order, a, b, &mut fault).then_with(|| a.delta.id.cmp(&b.delta.id))
    });
    match fault {
        Some(fault) => Err(fault),
        None => Ok(out),
    }
}

/// Choose a candidate by the same Policy ordering used by resolution. An order that holds
/// `aliased` is refused before any entry is compared (ERRATA-5 R11); an order that cannot be
/// evaluated is an error.
pub fn first_by_order<'a>(
    order: &Order,
    entries: &'a [HVEntry],
) -> Result<Option<&'a HVEntry>, String> {
    let mut preds = Vec::new();
    order_preds_into(order, &mut preds);
    refuse_aliased_preds(&preds)?;
    Ok(sort_entries(order, entries)?.into_iter().next())
}

// --- candidate value extraction (R1) ---------------------------------------------------------------

fn render_target(t: &Target, e: &HVEntry, i: usize) -> Result<View, String> {
    if let Some(expansion) = e.expanded.get(&i) {
        // An expansion resolves through ITS OWN reading — the child's resolution Schema named in
        // the expand term (issue #23). There is no parent-Schema fallback: a legacy body (no
        // reading) gathers fine but refuses to resolve, loudly.
        let Some(reading) = e.readings.get(&i) else {
            return Err(format!(
                "expansion at pointer {i} of delta {} carries no reading — \
                 legacy expand bodies must name the child's resolution Schema (SPEC-5 §6, issue #23)",
                e.delta.id
            ));
        };
        return resolve_view(reading, expansion);
    }
    Ok(match t {
        Target::Primitive(p) => View::Prim(p.clone()),
        Target::Entity(e) => View::Prim(Primitive::Str(e.id.clone())),
        Target::Delta(d) => View::Prim(Primitive::Str(d.delta.clone())),
        Target::Bytes { mime, value } => View::Bytes {
            mime: mime.clone(),
            value: value.clone(),
        },
    })
}

fn candidate_value(e: &HVEntry, root: &str) -> Result<View, String> {
    let mut non_filing: Vec<(String, View)> = Vec::new();
    for (i, p) in e.delta.claims.pointers.iter().enumerate() {
        let filing = matches!(&p.target, Target::Entity(er) if er.id == root);
        if filing {
            continue;
        }
        non_filing.push((p.role.clone(), render_target(&p.target, e, i)?));
    }
    if non_filing.is_empty() {
        return Ok(View::Prim(Primitive::Bool(true))); // the bare fact of the edge
    }
    if non_filing.len() == 1 {
        return Ok(non_filing.into_iter().next().unwrap().1);
    }
    let mut obj: BTreeMap<String, View> = BTreeMap::new();
    for (role, v) in non_filing {
        match obj.remove(&role) {
            None => {
                obj.insert(role, v);
            }
            Some(View::Arr(mut xs)) => {
                xs.push(v);
                obj.insert(role, View::Arr(xs));
            }
            Some(existing) => {
                obj.insert(role, View::Arr(vec![existing, v]));
            }
        }
    }
    Ok(View::Obj(obj))
}

// --- View canonical form (R4) ----------------------------------------------------------------------

pub fn view_to_cbor(v: &View) -> CborValue {
    match v {
        View::Prim(Primitive::Str(s)) => CborValue::Tstr(s.clone()),
        View::Prim(Primitive::Num(n)) => CborValue::Float(*n),
        View::Prim(Primitive::Bool(b)) => CborValue::Bool(*b),
        // the bytes leaf's canonical CBOR IS the target's — defined once, reused (SPEC-5 §5).
        View::Bytes { mime, value } => CborValue::Map(vec![
            ("mime".to_string(), CborValue::Tstr(mime.clone())),
            ("value".to_string(), CborValue::Bstr(value.clone())),
        ]),
        View::Arr(xs) => CborValue::Array(xs.iter().map(view_to_cbor).collect()),
        View::Obj(m) => CborValue::Map(
            m.iter()
                .map(|(k, x)| (k.clone(), view_to_cbor(x)))
                .collect(),
        ),
    }
}

pub fn view_canonical_hex(v: &View) -> String {
    hex::encode(encode(&view_to_cbor(v)))
}

/// Read the existing canonical View representation without going through JSON.
/// Bare byte strings are legal only as the value of an exact bytes leaf.
pub fn decode_view(bytes: &[u8]) -> Result<View, String> {
    fn read(value: CborValue) -> Result<View, String> {
        Ok(match value {
            CborValue::Tstr(s) => View::Prim(Primitive::Str(s)),
            CborValue::Float(n) => View::Prim(Primitive::Num(n)),
            CborValue::Bool(b) => View::Prim(Primitive::Bool(b)),
            CborValue::Array(values) => {
                View::Arr(values.into_iter().map(read).collect::<Result<_, _>>()?)
            }
            CborValue::Map(entries) => {
                let mut fields = BTreeMap::new();
                for (key, value) in entries {
                    if fields.insert(key, value).is_some() {
                        return Err("view: duplicate map key".into());
                    }
                }
                if matches!(fields.get("value"), Some(CborValue::Bstr(_))) {
                    if fields.len() != 2 {
                        return Err("view: malformed bytes leaf".into());
                    }
                    let Some(CborValue::Tstr(mime)) = fields.remove("mime") else {
                        return Err("view: bytes leaf requires text mime".into());
                    };
                    if mime.is_empty() {
                        return Err("view: bytes leaf requires nonempty mime".into());
                    }
                    let Some(CborValue::Bstr(value)) = fields.remove("value") else {
                        unreachable!("bytes discriminator checked");
                    };
                    View::Bytes { mime, value }
                } else {
                    View::Obj(
                        fields
                            .into_iter()
                            .map(|(k, v)| Ok((k, read(v)?)))
                            .collect::<Result<_, String>>()?,
                    )
                }
            }
            CborValue::Bstr(_) => return Err("view: bare byte string".into()),
        })
    }
    let view = read(decode(bytes)?)?;
    if encode(&view_to_cbor(&view)) != bytes {
        return Err("view: noncanonical representation".into());
    }
    Ok(view)
}

// --- resolution ------------------------------------------------------------------------------------

fn is_primitive(v: &View) -> Option<&Primitive> {
    match v {
        View::Prim(p) => Some(p),
        _ => None,
    }
}

fn apply_merge(fn_: MergeFn, entries: &[HVEntry], root: &str) -> Result<Option<View>, String> {
    // Fold in ascending delta-id order — float addition is order-dependent (R2).
    let sorted = sort_entries(&Order::LexById, entries)?;
    if fn_ == MergeFn::Count {
        return Ok(if sorted.is_empty() {
            None
        } else {
            Some(View::Prim(Primitive::Num(sorted.len() as f64)))
        });
    }
    let mut prims: Vec<Primitive> = Vec::new();
    for e in &sorted {
        let v = candidate_value(e, root)?;
        if let Some(p) = is_primitive(&v) {
            prims.push(p.clone());
        }
    }
    Ok(match fn_ {
        MergeFn::Max | MergeFn::Min => prims
            .into_iter()
            .reduce(|acc, v| {
                let c = compare_primitives(&v, &acc);
                let take = if fn_ == MergeFn::Max {
                    c == Ordering::Greater
                } else {
                    c == Ordering::Less
                };
                if take {
                    v
                } else {
                    acc
                }
            })
            .map(View::Prim),
        MergeFn::Sum => {
            let nums: Vec<f64> = prims
                .iter()
                .filter_map(|p| match p {
                    Primitive::Num(n) => Some(*n),
                    _ => None,
                })
                .collect();
            if nums.is_empty() {
                None
            } else {
                // Finite claims can overflow. A View holds only finite numbers (SPEC-1 §2.1), so
                // a sum whose fold is not finite resolves to absent (SPEC-5 §3, ERRATA-5 R10,
                // issue #257). `write_float` panics on a number that is not finite.
                let total = nums.iter().fold(0.0, |a, b| a + b);
                total
                    .is_finite()
                    .then_some(View::Prim(Primitive::Num(total)))
            }
        }
        MergeFn::And | MergeFn::Or => {
            let bools: Vec<bool> = prims
                .iter()
                .filter_map(|p| match p {
                    Primitive::Bool(b) => Some(*b),
                    _ => None,
                })
                .collect();
            if bools.is_empty() {
                None
            } else if fn_ == MergeFn::And {
                Some(View::Prim(Primitive::Bool(bools.iter().all(|b| *b))))
            } else {
                Some(View::Prim(Primitive::Bool(bools.iter().any(|b| *b))))
            }
        }
        MergeFn::ConcatSorted => {
            if prims.is_empty() {
                None
            } else {
                let mut sorted_prims = prims;
                sorted_prims.sort_by(compare_primitives);
                Some(View::Arr(
                    sorted_prims.into_iter().map(View::Prim).collect(),
                ))
            }
        }
        MergeFn::Count => unreachable!("handled above"),
    })
}

/// Resolve one property's candidates, preserving absence as `None`.
pub fn apply_policy(
    policy: &Policy,
    entries: &[HVEntry],
    root: &str,
) -> Result<Option<View>, String> {
    let mut preds = Vec::new();
    policy_preds_into(policy, &mut preds);
    refuse_aliased_preds(&preds)?;
    Ok(match policy {
        Policy::Pick(order) => {
            if entries.is_empty() {
                return Ok(None);
            }
            let sorted = sort_entries(order, entries)?;
            Some(candidate_value(sorted[0], root)?)
        }
        Policy::All(order, distinct) => {
            if entries.is_empty() {
                return Ok(None);
            }
            let mut out: Vec<View> = Vec::with_capacity(entries.len());
            let mut seen: BTreeSet<String> = BTreeSet::new();
            for e in sort_entries(order, entries)? {
                let v = candidate_value(e, root)?;
                if *distinct && !seen.insert(view_canonical_hex(&v)) {
                    continue;
                }
                out.push(v);
            }
            Some(View::Arr(out))
        }
        Policy::Merge(fn_) => apply_merge(*fn_, entries, root)?,
        Policy::Conflicts(order) => {
            let sorted = sort_entries(order, entries)?;
            let mut seen: BTreeSet<String> = BTreeSet::new();
            let mut distinct: Vec<View> = Vec::new();
            for e in sorted {
                let v = candidate_value(e, root)?;
                if seen.insert(view_canonical_hex(&v)) {
                    distinct.push(v);
                }
            }
            if distinct.len() >= 2 {
                Some(View::Arr(distinct))
            } else {
                None
            }
        }
        Policy::AbsentAs { constant, then } => {
            Some(apply_policy(then, entries, root)?.unwrap_or_else(|| View::Prim(constant.clone())))
        }
    })
}

/// resolve(schema, HView) -> View. Deterministic; provenance-optional (SPEC-5 §2). The View
/// covers every property named in the schema plus every HView property (R3). Errs only on an
/// expansion that carries no reading (a legacy expand body, issue #23).
pub fn resolve_view(schema: &Schema, hview: &HView) -> Result<View, String> {
    refuse_aliased_reading(schema)?;
    let mut keys: BTreeSet<&String> = schema.props.keys().collect();
    keys.extend(hview.props.keys());
    let empty: Vec<HVEntry> = Vec::new();
    let mut obj: BTreeMap<String, View> = BTreeMap::new();
    for key in keys {
        let entries = hview.props.get(key).unwrap_or(&empty);
        let policy = schema.props.get(key).unwrap_or(&schema.default);
        if let Some(v) = apply_policy(policy, entries, &hview.id)? {
            obj.insert(key.clone(), v);
        }
    }
    Ok(View::Obj(obj))
}
