//! Incremental equivalence (SPEC-4 §1) — the reactor's defining contract.
//! Mirrors ../ts/test/materialize.test.ts.

use proptest::prelude::*;
use rhizomatic::eval::{eval_term, result_canonical_hex, Term};
use rhizomatic::json_profile::parse_claims;
use rhizomatic::reactor::{IngestResult, Reactor};
use rhizomatic::schema::{HyperSchema, SchemaRegistry};
use rhizomatic::set::{make_delta, make_negation_claims, DeltaSet};
use rhizomatic::term_json::{parse_schema, parse_term};
use rhizomatic::types::{Claims, Delta, DeltaRef, Pointer, Target};
use serde_json::{json, Value};

fn world() -> (Vec<Delta>, SchemaRegistry, Term) {
    let path = format!(
        "{}/../../vectors/l1-eval/eval-expand.json",
        env!("CARGO_MANIFEST_DIR")
    );
    let doc: Value =
        serde_json::from_str(&std::fs::read_to_string(path).expect("read eval-expand.json"))
            .unwrap();
    let mut deltas: Vec<Delta> = doc["fixture"]["deltas"]
        .as_array()
        .unwrap()
        .iter()
        .map(|d| make_delta(parse_claims(&d["claims"]).unwrap(), None).unwrap())
        .collect();
    let reg = SchemaRegistry::build(
        doc["schemas"]
            .as_array()
            .unwrap()
            .iter()
            .map(|s| HyperSchema {
                name: s["name"].as_str().unwrap().to_string(),
                alg: s["alg"].as_u64().unwrap() as u32,
                body: parse_term(&s["body"]).unwrap(),
            })
            .collect(),
        doc["readings"]
            .as_array()
            .map(|rs| rs.iter().map(|r| parse_schema(r).unwrap()).collect())
            .unwrap_or_default(),
    )
    .unwrap();
    let body = reg.get("MovieDeep").unwrap().body.clone();
    // Extend with a negation chain over the cast edge (index 3 = c1-cast).
    let c1_id = deltas[3].id.clone();
    let n1 = make_delta(
        make_negation_claims("did:key:zNeg", 900.0, &c1_id, None),
        None,
    )
    .unwrap();
    let n2 = make_delta(
        make_negation_claims("did:key:zNeg", 950.0, &n1.id, None),
        None,
    )
    .unwrap();
    deltas.push(n1);
    deltas.push(n2);
    (deltas, reg, body)
}

fn batch_hex(term: &Term, set: &DeltaSet, root: &str, reg: &SchemaRegistry) -> String {
    result_canonical_hex(&eval_term(term, set, Some(root), Some(reg), None).unwrap())
}

proptest! {
    #[test]
    fn incremental_equals_batch_after_every_ingest_and_an_off_root_grant_refreshes_a_non_anchored_view(seed in any::<u64>()) {
        let (mut deltas, reg, body) = world();
        // A claim counts only when its author is named by some grantee pointer, wherever the
        // grant points. The grant points at "grants" and enables Alice's existing matrix claims.
        let bag = parse_term(&json!({
            "op": "group",
            "key": "byTargetContext",
            "in": {
                "op": "select",
                "pred": { "inView": {
                    "term": { "op": "select", "pred": { "hasPointer": { "role": { "exact": "grantee" } } }, "in": "input" },
                    "field": "author",
                    "extract": { "role": "grantee" }
                } },
                "in": "input"
            }
        }))
        .unwrap();
        deltas.push(make_delta(parse_claims(&json!({
            "timestamp": 960,
            "validFrom": 960,
            "author": "did:key:zGrantor",
            "pointers": [
                { "role": "subject", "target": { "id": "grants", "context": "grant" } },
                { "role": "grantee", "target": "did:key:zAlice" }
            ]
        })).unwrap(), None).unwrap());

        let mut perm = deltas.clone();
        let mut s = seed;
        for i in (1..perm.len()).rev() {
            s = s.wrapping_mul(6364136223846793005).wrapping_add(1442695040888963407);
            let j = (s >> 33) as usize % (i + 1);
            perm.swap(i, j);
        }

        let roots = ["movie:matrix".to_string(), "movie:brzrkr".to_string()];
        let mut r = Reactor::new();
        r.register("deep", body.clone(), &roots, Some(reg.clone())).unwrap();
        r.register("bag", bag.clone(), &roots[..1], Some(reg.clone())).unwrap();
        let mut grow = DeltaSet::new();
        for d in perm {
            prop_assert_eq!(r.ingest(d.clone()), IngestResult::Accepted);
            grow.add(d).unwrap();
            for root in &roots {
                prop_assert_eq!(
                    r.materialized_hex("deep", root).unwrap(),
                    batch_hex(&body, &grow, root, &reg)
                );
            }
            prop_assert_eq!(
                r.materialized_hex("bag", "movie:matrix").unwrap(),
                batch_hex(&bag, &grow, "movie:matrix", &reg)
            );
        }
    }
}

#[test]
fn negation_chain_suppresses_then_reinstates() {
    let (deltas, reg, body) = world();
    let (base, chain) = deltas.split_at(deltas.len() - 2);
    let mut r = Reactor::new();
    let roots = ["movie:matrix".to_string()];
    r.register("deep", body, &roots, Some(reg)).unwrap();
    for d in base {
        r.ingest(d.clone());
    }
    let with_cast = r
        .materialized_hex("deep", "movie:matrix")
        .unwrap()
        .to_string();

    r.ingest(chain[0].clone()); // n1 suppresses c1
    let suppressed = r
        .materialized_hex("deep", "movie:matrix")
        .unwrap()
        .to_string();
    assert_ne!(suppressed, with_cast);

    r.ingest(chain[1].clone()); // n2 reinstates c1
    assert_eq!(
        r.materialized_hex("deep", "movie:matrix").unwrap(),
        with_cast
    );
}

#[test]
fn dispatch_skips_irrelevant_deltas_for_anchored_terms() {
    let (deltas, reg, body) = world();
    let mut r = Reactor::new();
    let roots = ["movie:matrix".to_string()];
    r.register("deep", body, &roots, Some(reg)).unwrap();
    for d in &deltas[..deltas.len() - 2] {
        r.ingest(d.clone());
    }
    let before = r.eval_count_of("deep");
    let stranger = make_delta(
        parse_claims(&json!({
            "timestamp": 9999,
            "validFrom": 9999,
            "author": "did:key:zStranger",
            "pointers": [
                { "role": "subject", "target": { "id": "movie:unrelated", "context": "title" } },
                { "role": "value", "target": "Speed" }
            ]
        }))
        .unwrap(),
        None,
    )
    .unwrap();
    r.ingest(stranger);
    assert_eq!(r.eval_count_of("deep"), before); // not even re-evaluated
    assert!(r.changes_from_last_ingest().is_empty());
}

#[test]
fn expanded_entity_deltas_rematerialize_the_parent() {
    let (deltas, reg, body) = world();
    let base = &deltas[..deltas.len() - 2];
    let mut r = Reactor::new();
    let roots = ["movie:matrix".to_string()];
    r.register("deep", body.clone(), &roots, Some(reg.clone()))
        .unwrap();
    for d in base {
        r.ingest(d.clone());
    }
    let before = r
        .materialized_hex("deep", "movie:matrix")
        .unwrap()
        .to_string();
    let award = make_delta(
        parse_claims(&json!({
            "timestamp": 1500,
            "validFrom": 1500,
            "author": "did:key:zCritic",
            "pointers": [
                { "role": "subject", "target": { "id": "actor:keanu", "context": "award" } },
                { "role": "value", "target": "Best Stoic" }
            ]
        }))
        .unwrap(),
        None,
    )
    .unwrap();
    r.ingest(award.clone());
    let after = r
        .materialized_hex("deep", "movie:matrix")
        .unwrap()
        .to_string();
    assert_ne!(after, before);
    let mut grow = DeltaSet::from_deltas(base.to_vec()).unwrap();
    grow.add(award).unwrap();
    assert_eq!(after, batch_hex(&body, &grow, "movie:matrix", &reg));
}

// The dispatch walk (SPEC-4 §4.3, issue #229). When a negation arrives, the reactor walks its
// negates chain down to learn whether the chain reaches a view's support. The walk over-matches
// past a depth of 64. These tests hold its cost and its answer. Mirrors the TypeScript tests.
mod dispatch_walk {
    use super::*;
    use std::collections::BTreeSet;
    use std::time::Instant;

    const ROOT: &str = "e:root";
    const OFF: &str = "e:off";

    fn leaf_term() -> Term {
        parse_term(&json!({
            "op": "group",
            "key": "byTargetContext",
            "in": {
                "op": "select",
                "pred": { "hasPointer": { "targetEntity": { "var": "root" } } },
                "in": { "op": "mask", "policy": "drop", "in": "input" }
            }
        }))
        .unwrap()
    }

    fn fact(entity: &str, t: u32) -> Delta {
        make_delta(
            parse_claims(&json!({
                "timestamp": t,
                "validFrom": t,
                "author": "did:key:zFact",
                "pointers": [
                    { "role": "subject", "target": { "id": entity, "context": "name" } },
                    { "role": "value", "target": format!("v{t}") }
                ]
            }))
            .unwrap(),
            None,
        )
        .unwrap()
    }

    fn negation_of(targets: &[String], t: u32) -> Delta {
        let claims = Claims {
            timestamp: f64::from(t),
            valid_from: f64::from(t),
            valid_until: None,
            author: "did:key:zNeg".to_string(),
            pointers: targets
                .iter()
                .map(|id| Pointer {
                    role: "negates".to_string(),
                    target: Target::Delta(DeltaRef {
                        delta: id.clone(),
                        context: None,
                    }),
                })
                .collect(),
        };
        make_delta(claims, None).unwrap()
    }

    fn fresh_hex(term: &Term, set: &DeltaSet) -> String {
        result_canonical_hex(&eval_term(term, set, Some(ROOT), None, None).unwrap())
    }

    fn register(term: &Term) -> Reactor {
        let mut r = Reactor::new();
        r.register("leaf", term.clone(), &[ROOT.to_string()], None)
            .unwrap();
        r
    }

    #[test]
    fn one_ingest_stays_cheap_on_a_ladder_of_shared_negators_that_never_reaches_the_support() {
        // Level 0 is a fact off the root. Each next level holds two negations, and each one
        // negates both deltas of the level below. A walk with no memo visits 3 * 2^26 - 2 deltas.
        const DEPTH: usize = 26;
        let term = leaf_term();
        let mut r = Reactor::new();
        let mut grow = DeltaSet::new();
        let mut add = |r: &mut Reactor, d: Delta| {
            assert_eq!(r.ingest(d.clone()), IngestResult::Accepted);
            grow.add(d).unwrap();
        };
        add(&mut r, fact(ROOT, 1));
        let base = fact(OFF, 2);
        let mut level = vec![base.id.clone()];
        add(&mut r, base);
        let mut t = 100;
        for _ in 0..DEPTH {
            t += 1;
            let a = negation_of(&level, t);
            t += 1;
            let b = negation_of(&level, t);
            level = vec![a.id.clone(), b.id.clone()];
            add(&mut r, a);
            add(&mut r, b);
        }
        r.register("leaf", term.clone(), &[ROOT.to_string()], None)
            .unwrap();
        let evals = r.eval_count_of("leaf");
        let top = negation_of(&level, t + 1);
        let started = Instant::now();
        add(&mut r, top);
        let elapsed = started.elapsed();
        assert_eq!(r.eval_count_of("leaf"), evals); // the ladder never reaches the root
        assert_eq!(
            r.materialized_hex("leaf", ROOT).unwrap(),
            fresh_hex(&term, &grow)
        );
        assert!(elapsed.as_millis() < 1000, "one ingest took {elapsed:?}");
    }

    #[test]
    fn a_plain_chain_longer_than_the_depth_cap_keeps_each_view_equal_to_a_fresh_evaluation() {
        let term = leaf_term();
        for length in [60u32, 64, 65, 66, 70, 200] {
            for entity in [ROOT, OFF] {
                let base = fact(entity, 1);
                let mut chain = Vec::new();
                let mut prev = base.id.clone();
                for i in 0..length {
                    let n = negation_of(std::slice::from_ref(&prev), 100 + i);
                    prev = n.id.clone();
                    chain.push(n);
                }
                let mid = chain.len() / 2;
                let forward: Vec<Delta> = std::iter::once(base.clone())
                    .chain(chain.iter().cloned())
                    .collect();
                let reverse: Vec<Delta> = chain
                    .iter()
                    .rev()
                    .cloned()
                    .chain(std::iter::once(base.clone()))
                    .collect();
                let mut middle_last = vec![base.clone()];
                middle_last.extend(chain[..mid].iter().cloned());
                middle_last.extend(chain[mid + 1..].iter().cloned());
                middle_last.push(chain[mid].clone());
                for (order, seq) in [
                    ("forward", forward),
                    ("reverse", reverse),
                    ("middleLast", middle_last),
                ] {
                    let mut r = register(&term);
                    let mut grow = DeltaSet::new();
                    for d in seq {
                        assert_eq!(r.ingest(d.clone()), IngestResult::Accepted);
                        grow.add(d).unwrap();
                        assert_eq!(
                            r.materialized_hex("leaf", ROOT).unwrap(),
                            fresh_hex(&term, &grow),
                            "{length} {entity} {order}"
                        );
                    }
                }
            }
        }
    }

    fn targets_root(d: &Delta) -> bool {
        d.claims
            .pointers
            .iter()
            .any(|p| matches!(&p.target, Target::Entity(e) if e.id == ROOT))
    }

    fn negated_ids(d: &Delta) -> impl Iterator<Item = &String> {
        d.claims
            .pointers
            .iter()
            .filter(|p| p.role == "negates")
            .filter_map(|p| match &p.target {
                Target::Delta(dr) => Some(&dr.delta),
                _ => None,
            })
    }

    // The walk as it stood before issue #229: no memo, an over-match past a depth of 64.
    fn reference(held: &DeltaSet, id: &str, depth: u32) -> bool {
        if depth > 64 {
            return true;
        }
        let Some(target) = held.get(id) else {
            return false;
        };
        targets_root(target) || negated_ids(target).any(|n| reference(held, n, depth + 1))
    }

    // Does the chain reach the root at any depth? This is the answer with no cap.
    fn reaches(held: &DeltaSet, id: &str, seen: &mut BTreeSet<String>) -> bool {
        if !seen.insert(id.to_string()) {
            return false;
        }
        let Some(d) = held.get(id) else {
            return false;
        };
        targets_root(d) || negated_ids(d).any(|n| reaches(held, n, seen))
    }

    struct XorShift(u32);

    impl XorShift {
        fn next(&mut self, bound: usize) -> usize {
            self.0 ^= self.0 << 13;
            self.0 ^= self.0 >> 17;
            self.0 ^= self.0 << 5;
            self.0 as usize % bound
        }
    }

    #[test]
    fn refreshes_exactly_when_the_walk_with_no_memo_would_on_2000_random_graphs() {
        let term = leaf_term();
        let mut rng = XorShift(0x2299);
        let (mut refreshes, mut capped) = (0u32, 0u32);
        for g in 0..2000 {
            let mut t = 1;
            let mut nodes: Vec<Delta> = Vec::new();
            for _ in 0..1 + rng.next(3) {
                let entity = if rng.next(2) == 0 { ROOT } else { OFF };
                nodes.push(fact(entity, t));
                t += 1;
            }
            let ghost = fact(ROOT, t); // a target that the reactor never holds
            t += 1;
            // Every tenth graph is a chain near the depth cap, with shortcuts that reach one
            // delta at two depths. The other graphs are small and wide.
            if g % 10 == 0 {
                let length = 58 + rng.next(12);
                for _ in 0..length {
                    let mut targets = vec![nodes[nodes.len() - 1].id.clone()];
                    if rng.next(5) == 0 {
                        let shortcut = nodes[nodes.len().saturating_sub(2 + rng.next(4))]
                            .id
                            .clone();
                        if !targets.contains(&shortcut) {
                            if rng.next(2) == 0 {
                                targets.insert(0, shortcut);
                            } else {
                                targets.push(shortcut);
                            }
                        }
                    }
                    nodes.push(negation_of(&targets, t));
                    t += 1;
                }
            } else {
                for _ in 0..1 + rng.next(12) {
                    let mut targets: Vec<String> = Vec::new();
                    for _ in 0..1 + rng.next(3) {
                        let id = if rng.next(10) == 0 {
                            ghost.id.clone()
                        } else {
                            nodes[rng.next(nodes.len())].id.clone()
                        };
                        if !targets.contains(&id) {
                            targets.push(id);
                        }
                    }
                    nodes.push(negation_of(&targets, t));
                    t += 1;
                }
                for i in (1..nodes.len()).rev() {
                    let j = rng.next(i + 1);
                    nodes.swap(i, j);
                }
            }
            let mut r = register(&term);
            let mut held = DeltaSet::new();
            for d in nodes {
                held.add(d.clone()).unwrap();
                let expected = targets_root(&d) || negated_ids(&d).any(|n| reference(&held, n, 0));
                if expected && !reaches(&held, &d.id, &mut BTreeSet::new()) {
                    capped += 1; // an over-match at the cap
                }
                let before = r.eval_count_of("leaf");
                assert_eq!(r.ingest(d), IngestResult::Accepted);
                assert_eq!(
                    r.eval_count_of("leaf") - before,
                    u64::from(expected),
                    "graph {g}"
                );
                refreshes += u32::from(expected);
            }
            assert_eq!(
                r.materialized_hex("leaf", ROOT).unwrap(),
                fresh_hex(&term, &held),
                "graph {g}"
            );
        }
        // The TypeScript test makes the same graphs and counts the same numbers.
        assert_eq!((refreshes, capped), (12289, 73));
    }
}
