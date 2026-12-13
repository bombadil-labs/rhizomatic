//! Evaluator vectors + law-level property tests. Mirrors ../ts/test/eval.test.ts.

use std::collections::BTreeSet;

use proptest::prelude::*;
use rhizomatic::eval::{eval_term, result_canonical_hex, EvalResult, MaskPolicy, Term};
use rhizomatic::json_profile::parse_claims;
use rhizomatic::pred::{eval_pred, Pred};
use rhizomatic::set::{fork, make_delta, merge, DeltaSet};
use rhizomatic::term_json::{parse_pred, parse_term};
use rhizomatic::types::{Claims, Delta, EntityRef, Pointer, Primitive, Target};
use serde_json::{json, Value};

fn load_eval_basic() -> Value {
    let path = format!(
        "{}/../../vectors/l1-eval/eval-basic.json",
        env!("CARGO_MANIFEST_DIR")
    );
    serde_json::from_str(&std::fs::read_to_string(path).expect("read eval-basic.json")).unwrap()
}

fn fixture_set(doc: &Value) -> DeltaSet {
    DeltaSet::from_deltas(
        doc["fixture"]["deltas"]
            .as_array()
            .unwrap()
            .iter()
            .map(|d| make_delta(parse_claims(&d["claims"]).unwrap(), None).unwrap()),
    )
    .unwrap()
}

fn as_dset(r: EvalResult) -> (DeltaSet, BTreeSet<String>) {
    match r {
        EvalResult::DSet { set, negated, .. } => (set, negated),
        _ => panic!("expected a DSet result"),
    }
}

#[test]
fn fixture_ids_match() {
    let doc = load_eval_basic();
    for d in doc["fixture"]["deltas"].as_array().unwrap() {
        let delta = make_delta(parse_claims(&d["claims"]).unwrap(), None).unwrap();
        assert_eq!(delta.id, d["id"].as_str().unwrap(), "{}", d["name"]);
    }
}

#[test]
fn eval_vectors() {
    let doc = load_eval_basic();
    let input = fixture_set(&doc);
    for c in doc["cases"].as_array().unwrap() {
        let name = c["name"].as_str().unwrap();
        let term = parse_term(&c["term"]).unwrap_or_else(|e| panic!("parse {name}: {e}"));
        let result = eval_term(&term, &input, None, None, None).unwrap();
        let hex = result_canonical_hex(&result);
        let (set, negated) = as_dset(result);
        let expected_ids: Vec<&str> = c["expected"]["ids"]
            .as_array()
            .unwrap()
            .iter()
            .map(|x| x.as_str().unwrap())
            .collect();
        assert_eq!(set.ids(), expected_ids, "ids mismatch for {name}");
        if let Some(neg) = c["expected"].get("negated") {
            let expected_neg: Vec<&str> = neg
                .as_array()
                .unwrap()
                .iter()
                .map(|x| x.as_str().unwrap())
                .collect();
            let actual_neg: Vec<&str> = negated.iter().map(String::as_str).collect();
            assert_eq!(actual_neg, expected_neg, "negated mismatch for {name}");
        }
        assert_eq!(
            hex,
            c["expectedCanonicalHex"].as_str().unwrap(),
            "canonical result mismatch for {name}"
        );
    }
}

// --- set algebra vectors: intersect (SPEC-2 §4.9, ERRATA-2 E17) ----------------------------------

fn load_eval_set_algebra() -> Value {
    let path = format!(
        "{}/../../vectors/l1-eval/eval-setalgebra.json",
        env!("CARGO_MANIFEST_DIR")
    );
    serde_json::from_str(&std::fs::read_to_string(path).expect("read eval-setalgebra.json"))
        .unwrap()
}

#[test]
fn set_algebra_fixture_ids_match() {
    let doc = load_eval_set_algebra();
    for d in doc["fixture"]["deltas"].as_array().unwrap() {
        let delta = make_delta(parse_claims(&d["claims"]).unwrap(), None).unwrap();
        assert_eq!(delta.id, d["id"].as_str().unwrap(), "{}", d["name"]);
    }
}

#[test]
fn set_algebra_vectors() {
    let doc = load_eval_set_algebra();
    let input = fixture_set(&doc);
    for c in doc["cases"].as_array().unwrap() {
        let name = c["name"].as_str().unwrap();
        let term = parse_term(&c["term"]).unwrap_or_else(|e| panic!("parse {name}: {e}"));
        let result = eval_term(&term, &input, None, None, None).unwrap();
        let hex = result_canonical_hex(&result);
        let (set, _) = as_dset(result);
        let expected_ids: Vec<&str> = c["expected"]["ids"]
            .as_array()
            .unwrap()
            .iter()
            .map(|x| x.as_str().unwrap())
            .collect();
        assert_eq!(set.ids(), expected_ids, "ids mismatch for {name}");
        assert_eq!(
            hex,
            c["expectedCanonicalHex"].as_str().unwrap(),
            "canonical result mismatch for {name}"
        );
    }
}

/// The §8 fail-closed guards: rejection is parse-time (unknown op, wrong operand keys), eval-time
/// (HView operand, E9, at the reject's `root`) or insert-time (a `forgedDelta` whose id does not
/// match its claims, SPEC-2 §4.3) — so drive insert ∘ parse ∘ eval and assert the term is rejected
/// somewhere, never partially evaluated.
#[test]
fn set_algebra_rejects() {
    let doc = load_eval_set_algebra();
    let fixture: Vec<Delta> = doc["fixture"]["deltas"]
        .as_array()
        .unwrap()
        .iter()
        .map(|d| make_delta(parse_claims(&d["claims"]).unwrap(), None).unwrap())
        .collect();
    let input = DeltaSet::from_deltas(fixture.clone()).unwrap();
    let rejects = doc["rejects"].as_array().unwrap();
    assert_eq!(rejects.len(), 7, "eval-setalgebra.json rejects");
    for r in rejects {
        let name = r["name"].as_str().unwrap();
        if let Some(forged) = r.get("forgedDelta") {
            // The set itself must refuse the forged delta on insert, not a later step (SPEC-2
            // §4.3). The forged delta keeps its given id: the set, not this runner, checks it.
            let given = Delta {
                id: forged["id"].as_str().unwrap().to_string(),
                claims: parse_claims(&forged["claims"]).unwrap(),
                sig: None,
            };
            let refuse = |set: &mut DeltaSet| match set.add(given.clone()) {
                Ok(added) => panic!("{name}: the set answered Ok({added}) for the forged delta"),
                Err(err) => assert!(err.contains("does not match its claims"), "{name}: {err}"),
            };
            // After the fixture deltas: the set refuses it, and the held deltas stay.
            let mut after = input.clone();
            refuse(&mut after);
            assert_eq!(after, input, "{name}: the held deltas changed");
            // Before them: the set refuses it, and each true delta then enters.
            let mut before = DeltaSet::new();
            refuse(&mut before);
            for d in &fixture {
                assert_eq!(before.add(d.clone()), Ok(true), "{name}");
            }
            assert_eq!(before, input, "{name}");
            // Only a second valid copy of a held delta is a duplicate (issue #276).
            for d in &fixture {
                assert_eq!(before.add(d.clone()), Ok(false), "{name}");
            }
            continue;
        }
        let root = r.get("root").map(|v| v.as_str().unwrap());
        let rejected = match parse_term(&r["term"]) {
            Err(_) => true,
            Ok(t) => eval_term(&t, &input, root, None, None).is_err(),
        };
        assert!(rejected, "expected rejection for {name}");
    }
}

// --- relational-completeness vectors (SPEC-2 §6, NOTE-13, ERRATA-2 E21) ----------------------------

fn load_eval_relational() -> Value {
    let path = format!(
        "{}/../../vectors/l1-eval/eval-relational.json",
        env!("CARGO_MANIFEST_DIR")
    );
    serde_json::from_str(&std::fs::read_to_string(path).expect("read eval-relational.json"))
        .unwrap()
}

#[test]
fn relational_fixture_ids_match() {
    let doc = load_eval_relational();
    for d in doc["fixture"]["deltas"].as_array().unwrap() {
        let delta = make_delta(parse_claims(&d["claims"]).unwrap(), None).unwrap();
        assert_eq!(delta.id, d["id"].as_str().unwrap(), "{}", d["name"]);
    }
}

#[test]
fn relational_vectors() {
    let doc = load_eval_relational();
    let input = fixture_set(&doc);
    for c in doc["cases"].as_array().unwrap() {
        let name = c["name"].as_str().unwrap();
        let term = parse_term(&c["term"]).unwrap_or_else(|e| panic!("parse {name}: {e}"));
        let result = eval_term(&term, &input, None, None, None).unwrap();
        let hex = result_canonical_hex(&result);
        let (set, _) = as_dset(result);
        let expected_ids: Vec<&str> = c["expected"]["ids"]
            .as_array()
            .unwrap()
            .iter()
            .map(|x| x.as_str().unwrap())
            .collect();
        assert_eq!(set.ids(), expected_ids, "ids mismatch for {name}");
        assert_eq!(
            hex,
            c["expectedCanonicalHex"].as_str().unwrap(),
            "canonical result mismatch for {name}"
        );
    }
}

/// Theorem 2's negative half: product-shaped terms fail closed (§8 unknown-op rule) — the
/// no-minting lemma leaves them no instruction to reach.
#[test]
fn relational_rejects() {
    let doc = load_eval_relational();
    let input = fixture_set(&doc);
    let rejects = doc["rejects"].as_array().unwrap();
    assert_eq!(rejects.len(), 3, "eval-relational.json rejects");
    for r in rejects {
        let name = r["name"].as_str().unwrap();
        let rejected = match parse_term(&r["term"]) {
            Err(_) => true,
            Ok(t) => eval_term(&t, &input, None, None, None).is_err(),
        };
        assert!(rejected, "expected rejection for {name}");
    }
}

// --- property tests --------------------------------------------------------------------------------

fn pointer() -> impl Strategy<Value = Pointer> {
    (
        prop_oneof![Just("r1"), Just("r2"), Just("negates")],
        prop_oneof![
            prop_oneof![Just("x"), Just("y")]
                .prop_map(|v| Target::Primitive(Primitive::Str(v.to_string()))),
            prop_oneof![Just("e1"), Just("e2")].prop_map(|id| Target::Entity(EntityRef {
                id: id.to_string(),
                context: Some("c1".to_string()),
            })),
        ],
    )
        .prop_map(|(role, target)| Pointer {
            role: role.to_string(),
            target,
        })
}

fn claims() -> impl Strategy<Value = Claims> {
    (
        0..1000i64,
        prop_oneof![Just("did:key:zA"), Just("did:key:zB")],
        proptest::collection::vec(pointer(), 1..=2),
    )
        .prop_map(|(ts, author, pointers)| Claims {
            timestamp: ts as f64,
            valid_from: ts as f64,
            valid_until: None,
            author: author.to_string(),
            pointers,
        })
}

fn delta_set() -> impl Strategy<Value = DeltaSet> {
    proptest::collection::vec(claims().prop_map(|c| make_delta(c, None).unwrap()), 0..=15)
        .prop_map(|ds| DeltaSet::from_deltas(ds).unwrap())
}

fn pred_pool() -> Vec<Pred> {
    [
        json!({ "match": { "field": "author", "cmp": "eq", "const": "did:key:zA" } }),
        json!({ "match": { "field": "timestamp", "cmp": "lte", "const": 500 } }),
        json!({ "hasPointer": { "role": { "exact": "r1" } } }),
        json!({ "hasPointer": { "targetEntity": "e1" } }),
        json!("true"),
        json!({ "not": { "match": { "field": "author", "cmp": "eq", "const": "did:key:zA" } } }),
    ]
    .iter()
    .map(|v| parse_pred(v).unwrap())
    .collect()
}

fn pred() -> impl Strategy<Value = Pred> {
    (0..6usize).prop_map(|i| pred_pool()[i].clone())
}

fn select(p: Pred, of: Term) -> Term {
    Term::Select {
        pred: p,
        of: Box::new(of),
    }
}

fn eval_dset(term: &Term, input: &DeltaSet) -> DeltaSet {
    as_dset(eval_term(term, input, None, None, None).unwrap()).0
}

proptest! {
    #[test]
    fn select_composes_by_conjunction(d in delta_set(), p in pred(), q in pred()) {
        let nested = eval_dset(&select(p.clone(), select(q.clone(), Term::Input)), &d);
        let conj = eval_dset(&select(Pred::And(Box::new(p), Box::new(q)), Term::Input), &d);
        prop_assert_eq!(nested.digest(), conj.digest());
    }

    #[test]
    fn select_is_monotone(a in delta_set(), b in delta_set(), p in pred()) {
        let small = eval_dset(&select(p.clone(), Term::Input), &a);
        let big = eval_dset(&select(p, Term::Input), &merge(&a, &b));
        for d in small.iter() {
            prop_assert!(big.contains(&d.id));
        }
    }

    #[test]
    fn mask_drop_is_subset(d in delta_set()) {
        let masked = eval_dset(&Term::Mask { policy: MaskPolicy::Drop, of: Box::new(Term::Input) }, &d);
        for x in masked.iter() {
            prop_assert!(d.contains(&x.id));
        }
    }

    #[test]
    fn union_of_selects_is_select_of_or(d in delta_set(), p in pred(), q in pred()) {
        let via_union = eval_dset(&Term::Union {
            left: Box::new(select(p.clone(), Term::Input)),
            right: Box::new(select(q.clone(), Term::Input)),
        }, &d);
        let via_or = eval_dset(&select(Pred::Or(Box::new(p), Box::new(q)), Term::Input), &d);
        prop_assert_eq!(via_union.digest(), via_or.digest());
    }

    #[test]
    fn select_agrees_with_fork(d in delta_set(), p in pred()) {
        let via_term = eval_dset(&select(p.clone(), Term::Input), &d);
        let via_fork = fork(&d, |x: &Delta| eval_pred(&p, x, None).unwrap());
        prop_assert_eq!(via_term.digest(), via_fork.digest());
    }
}

// --- byte-honest strings (ERRATA D16: NFC demoted to authoring hygiene) --------------------------

#[test]
fn admits_both_spellings_as_distinct_claims() {
    let mk = |role: &str| {
        make_delta(
            Claims {
                timestamp: 0.0,
                valid_from: 0.0,
                valid_until: None,
                author: "a".to_string(),
                pointers: vec![Pointer {
                    role: role.to_string(),
                    target: Target::Primitive(Primitive::Num(1.0)),
                }],
            },
            None,
        )
        .unwrap()
    };
    let composed = mk("caf\u{e9}");
    let decomposed = mk("cafe\u{0301}"); // NFD spelling: different bytes, different claim (D16)
    assert!(composed.id.starts_with("1e20"));
    assert!(decomposed.id.starts_with("1e20"));
    assert_ne!(composed.id, decomposed.id);
}

// --- a long negation chain (SPEC-2 §4.3, issue #211) ---------------------------------------------

// Any author can write a chain: d0, a negation of d0, a negation of that negation, and so on. The
// walk must not grow the call stack with the chain. The old recursive walk overflowed the stack
// of a 2 MiB thread at about 41,000 negations in a release build, and earlier in a debug build.
// The set enumerates by id, so arrival order cannot change the walk; the test checks two orders.
fn negation_chain(negations: usize) -> Vec<Delta> {
    let mut chain = vec![make_delta(
        Claims {
            timestamp: 1.0,
            valid_from: 1.0,
            valid_until: None,
            author: "alice".to_string(),
            pointers: vec![Pointer {
                role: "name".to_string(),
                target: Target::Entity(EntityRef {
                    id: "e".to_string(),
                    context: None,
                }),
            }],
        },
        None,
    )
    .unwrap()];
    for i in 1..=negations {
        let claims = rhizomatic::set::make_negation_claims("bob", 1.0, &chain[i - 1].id, None);
        chain.push(make_delta(claims, None).unwrap());
    }
    chain
}

fn masked(policy: MaskPolicy, set: &DeltaSet) -> (DeltaSet, BTreeSet<String>) {
    let term = Term::Mask {
        policy,
        of: Box::new(Term::Input),
    };
    match eval_term(&term, set, None, None, None).unwrap() {
        EvalResult::DSet { set, negated, .. } => (set, negated),
        _ => panic!("expected a DSet result"),
    }
}

// On an unbranched chain of n negations, d_i stands exactly when n - i is even.
fn standing(chain: &[Delta], n: usize) -> Vec<String> {
    let mut ids: Vec<String> = chain[..=n]
        .iter()
        .enumerate()
        .filter(|(i, _)| (n - i).is_multiple_of(2))
        .map(|(_, d)| d.id.clone())
        .collect();
    ids.sort();
    ids
}

#[test]
fn mask_gives_the_parity_answer_on_a_long_negation_chain() {
    const NEGATIONS: usize = 50_001; // odd: d0 is negated
    let chain = negation_chain(NEGATIONS);
    for n in [NEGATIONS, NEGATIONS - 1] {
        let in_order = DeltaSet::from_deltas(chain[..=n].iter().cloned()).unwrap();
        let reversed = DeltaSet::from_deltas(chain[..=n].iter().rev().cloned()).unwrap();
        for set in [&in_order, &reversed] {
            let (out, _) = masked(MaskPolicy::Drop, set);
            assert_eq!(out.contains(&chain[0].id), n.is_multiple_of(2));
            assert_eq!(out.ids(), standing(&chain, n));
        }
    }
    let set = DeltaSet::from_deltas(chain.iter().cloned()).unwrap();
    let kept = standing(&chain, NEGATIONS);
    assert_eq!(masked(MaskPolicy::Trust(Pred::True), &set).0.ids(), kept);
    let (annotated, negated) = masked(MaskPolicy::Annotate, &set);
    assert_eq!(annotated.len(), chain.len());
    let kept: BTreeSet<String> = kept.into_iter().collect();
    let expected: BTreeSet<String> = chain
        .iter()
        .map(|d| d.id.clone())
        .filter(|id| !kept.contains(id))
        .collect();
    assert_eq!(negated, expected);
}
