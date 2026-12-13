//! Reactor core tests. Mirrors ../ts/test/reactor.test.ts.

use proptest::prelude::*;
use rhizomatic::eval::governed_deltas;
use rhizomatic::eval::result_canonical_hex;
use rhizomatic::json_profile::parse_claims;
use rhizomatic::reactor::{make_manifest_claims, IngestResult, Reactor};
use rhizomatic::set::{make_delta, make_negation_claims, DeltaSet};
use rhizomatic::sign::{author_for_seed, sign_claims};
use rhizomatic::term_json::parse_term;
use rhizomatic::types::{Delta, Primitive, Target};
use serde_json::{json, Value};

fn read(rel: &str) -> Value {
    let path = format!("{}/../../vectors/{rel}", env!("CARGO_MANIFEST_DIR"));
    serde_json::from_str(&std::fs::read_to_string(path).expect("read vector file")).unwrap()
}

fn fixture(rel: &str) -> Vec<Delta> {
    read(rel)["fixture"]["deltas"]
        .as_array()
        .unwrap()
        .iter()
        .map(|d| make_delta(parse_claims(&d["claims"]).unwrap(), None).unwrap())
        .collect()
}

fn ingest_all(deltas: &[Delta]) -> Reactor {
    let mut r = Reactor::new();
    for d in deltas {
        assert_eq!(r.ingest(d.clone()), IngestResult::Accepted);
    }
    r
}

#[test]
fn negation_query_keeps_target_validity_separate_from_edge_validity() {
    let target = make_delta(
        parse_claims(&json!({
            "timestamp": 1,
            "validFrom": 0,
            "validUntil": 12,
            "author": "A",
            "pointers": [{ "role": "value", "target": "A" }]
        }))
        .unwrap(),
        None,
    )
    .unwrap();
    let mut negation_claims = make_negation_claims("B", 10.0, &target.id, None);
    negation_claims.valid_until = Some(20.0);
    let negation = make_delta(negation_claims, None).unwrap();
    let mut reactor = ingest_all(&[target.clone(), negation.clone()]);
    let mut at_13 = reactor.negation_reader(13.0, |_, _| true).unwrap();
    assert!(at_13.is_negated(&target.id));
    assert_eq!(at_13.witnesses(&target.id)[0].id, negation.id);
    drop(at_13);
    let mut at_20 = reactor.negation_reader(20.0, |_, _| true).unwrap();
    assert!(!at_20.is_negated(&target.id));
    drop(at_20);
    let mut counter_claims = make_negation_claims("C", 15.0, &negation.id, None);
    counter_claims.valid_until = Some(18.0);
    let counter = make_delta(counter_claims, None).unwrap();
    assert_eq!(reactor.ingest(counter), IngestResult::Accepted);
    assert!(!reactor
        .negation_reader(15.0, |_, _| true)
        .unwrap()
        .is_negated(&target.id));
    assert!(reactor
        .negation_reader(18.0, |_, _| true)
        .unwrap()
        .is_negated(&target.id));
}

#[test]
fn governed_slice_filters_authors_and_half_open_validity() {
    let first = make_delta(
        parse_claims(&json!({
            "timestamp": 1, "validFrom": 5, "validUntil": 20, "author": "A",
            "pointers": [{ "role": "value", "target": "first" }]
        }))
        .unwrap(),
        None,
    )
    .unwrap();
    let second = make_delta(
        parse_claims(&json!({
            "timestamp": 2, "validFrom": 10, "author": "A",
            "pointers": [{ "role": "value", "target": "second" }]
        }))
        .unwrap(),
        None,
    )
    .unwrap();
    let foreign = make_delta(
        parse_claims(&json!({
            "timestamp": 1, "validFrom": 5, "author": "B",
            "pointers": [{ "role": "value", "target": "foreign" }]
        }))
        .unwrap(),
        None,
    )
    .unwrap();
    let set = DeltaSet::from_deltas([first.clone(), foreign, second.clone()]).unwrap();
    let at_start = governed_deltas(&set, 10.0, |author| author == "A").unwrap();
    assert!(at_start.contains(&first.id));
    assert!(at_start.contains(&second.id));
    assert_eq!(at_start.len(), 2);
    let at_end = governed_deltas(&set, 20.0, |author| author == "A").unwrap();
    assert!(!at_end.contains(&first.id));
    assert!(at_end.contains(&second.id));
    assert!(governed_deltas(&set, f64::NAN, |_| true).is_err());
}

/// Each offer of `vectors/l2-reactor/ingest.json` goes through `ingest`, a batch of one and a
/// bundle of one.
#[test]
#[allow(deprecated)] // the deprecated whole-set reactor methods are this test's oracle or subject
fn shared_ingest_vectors() {
    let doc = read("l2-reactor/ingest.json");
    let named: std::collections::BTreeMap<String, Delta> = [
        read("principal/evidence.json")["deltas"].clone(),
        read("l0-delta/deltas-sig-edge.json"),
    ]
    .iter()
    .flat_map(|rows| rows.as_array().unwrap().clone())
    .map(|row| {
        (
            row["name"].as_str().unwrap().to_string(),
            Delta {
                id: row["id"].as_str().unwrap().to_string(),
                claims: parse_claims(&row["claims"]).unwrap(),
                sig: row["sig"].as_str().map(str::to_string),
            },
        )
    })
    .collect();
    let seed = "01".repeat(32);
    let call = |by: &str, reactor: &mut Reactor, delta: &Delta| match by {
        "ingest" => reactor.ingest(delta.clone()),
        "batch" => reactor.ingest_batch(std::slice::from_ref(delta)),
        "bundle" => {
            let author = author_for_seed(&seed).unwrap();
            let claims =
                make_manifest_claims(&author, 2.0, std::slice::from_ref(&delta.id), None, None);
            reactor.ingest_bundle(
                sign_claims(&claims, &seed).unwrap(),
                std::slice::from_ref(delta),
            )
        }
        other => panic!("unknown call {other}"),
    };
    let status = |result: &IngestResult| match result {
        IngestResult::Accepted => "accepted",
        IngestResult::Duplicate => "duplicate",
        IngestResult::Rejected(_) => "rejected",
    };
    // Every wrong answer, so that one run shows them all.
    let mut wrong = Vec::new();
    for case in doc["cases"].as_array().unwrap() {
        let name = case["name"].as_str().unwrap();
        let offer_name = case["offer"].as_str().unwrap();
        let real = &named[offer_name];
        let held: Vec<&str> = case["held"]
            .as_array()
            .unwrap()
            .iter()
            .map(|held| held.as_str().unwrap())
            .collect();
        let mut offer = real.clone();
        match case["mutation"].as_str() {
            None => {}
            Some("upperCaseSignature") => offer.sig = offer.sig.map(|sig| sig.to_uppercase()),
            Some("changeSignature") => offer.sig = Some("00".repeat(64)),
            Some("otherClaims") => {
                offer.claims = named[case["claimsOf"].as_str().unwrap()].claims.clone();
                offer.sig = None;
            }
            Some(other) => panic!("unknown mutation {other}"),
        }
        for by in ["ingest", "batch", "bundle"] {
            let expected = case["expected"][by].as_str().unwrap();
            let mut reactor = Reactor::new();
            for name in &held {
                assert_eq!(reactor.ingest(named[*name].clone()), IngestResult::Accepted);
            }
            let before = reactor.arrival_log().to_vec();
            let answer = call(by, &mut reactor, &offer);
            if status(&answer) != expected {
                wrong.push(format!("{name} ({by}): {answer:?}, want {expected}"));
                continue;
            }
            if expected != "rejected" {
                continue;
            }
            assert_eq!(reactor.arrival_log(), before, "{name} ({by})");
            if case["mutation"].is_null() {
                continue;
            }
            // The refused copy took no id: the true delta still enters.
            let after = if held.contains(&offer_name) && by != "bundle" {
                "duplicate"
            } else {
                "accepted"
            };
            assert_eq!(
                status(&call(by, &mut reactor, real)),
                after,
                "{name} ({by})"
            );
            assert_eq!(reactor.get(&real.id), Some(real), "{name} ({by})");
        }
    }
    assert!(wrong.is_empty(), "{}", wrong.join("\n"));
}

#[test]
#[allow(deprecated)] // the deprecated whole-set reactor methods are this test's oracle or subject
fn ingest_accept_duplicate_reject() {
    let deltas = fixture("l1-eval/eval-basic.json");
    let mut r = Reactor::new();
    assert_eq!(r.ingest(deltas[0].clone()), IngestResult::Accepted);
    assert_eq!(r.ingest(deltas[0].clone()), IngestResult::Duplicate);
    assert_eq!(r.len(), 1);
    assert_eq!(r.arrival_log().len(), 1);

    // forged content address: rejected, no trace
    let mut forged = deltas[1].clone();
    forged.id = format!("1e20{}", "00".repeat(32));
    assert!(matches!(r.ingest(forged), IngestResult::Rejected(_)));
    assert_eq!(r.len(), 1);
}

#[test]
fn signed_accept_and_tamper_reject() {
    let keys = read("keys/keys.json");
    let seed = keys[0]["seedHex"].as_str().unwrap();
    let claims = parse_claims(&json!({
        "timestamp": 5,
        "validFrom": 5,
        "author": author_for_seed(seed).unwrap(),
        "pointers": [{ "role": "x", "target": "y" }]
    }))
    .unwrap();
    let signed = sign_claims(&claims, seed).unwrap();
    let mut r = Reactor::new();
    assert_eq!(r.ingest(signed.clone()), IngestResult::Accepted);

    let mut flipped = signed;
    let sig = flipped.sig.take().unwrap();
    let first = if &sig[0..1] == "0" { "1" } else { "0" };
    flipped.sig = Some(format!("{first}{}", &sig[1..]));
    let mut r2 = Reactor::new();
    assert_eq!(
        r2.ingest(flipped),
        IngestResult::Rejected("signature does not verify".to_string())
    );
}

#[test]
fn indexes_agree_with_full_scans() {
    let deltas = fixture("l1-eval/eval-basic.json");
    let r = ingest_all(&deltas);
    let brute = |pred: &dyn Fn(&Delta) -> bool| -> Vec<String> {
        let mut v: Vec<String> = deltas
            .iter()
            .filter(|d| pred(d))
            .map(|d| d.id.clone())
            .collect();
        v.sort();
        v
    };
    for entity in ["movie:matrix", "movie:johnwick", "nope"] {
        assert_eq!(
            r.by_target(entity),
            brute(&|d: &Delta| d
                .claims
                .pointers
                .iter()
                .any(|p| matches!(&p.target, Target::Entity(er) if er.id == entity)))
        );
    }
    for d in &deltas {
        assert_eq!(
            r.negations_of(&d.id),
            brute(&|n: &Delta| n.claims.pointers.iter().any(|p| {
                p.role == "negates" && matches!(&p.target, Target::Delta(dr) if dr.delta == d.id)
            }))
        );
    }
}

#[test]
#[allow(deprecated)] // the deprecated whole-set reactor methods are this test's oracle or subject
fn value_index_agrees_with_evaluation() {
    let deltas = fixture("l1-eval/eval-resolve.json");
    let r = ingest_all(&deltas);
    let via_index = r.by_value_between("value", &Primitive::Num(5.0), &Primitive::Num(2000.0));
    let term = parse_term(&json!({
        "op": "select",
        "pred": { "hasPointer": { "role": { "exact": "value" }, "targetValue": { "between": [5, 2000] } } },
        "in": "input"
    }))
    .unwrap();
    let result = r.eval(&term, None, None).unwrap();
    let rhizomatic::eval::EvalResult::DSet { set, .. } = result else {
        panic!("expected dset");
    };
    let via_eval: Vec<String> = set.ids().iter().map(|s| s.to_string()).collect();
    assert_eq!(via_index, via_eval);
}

proptest! {
    #[test]
    #[allow(deprecated)] // the deprecated whole-set reactor methods are this test's oracle or subject
    fn any_ingestion_order_converges(seed in any::<u64>()) {
        let deltas = fixture("l1-eval/eval-basic.json");
        let reference = ingest_all(&deltas);
        let term = parse_term(&json!({ "op": "mask", "policy": "drop", "in": "input" })).unwrap();
        let ref_eval = result_canonical_hex(&reference.eval(&term, None, None).unwrap());

        // deterministic permutation from the seed
        let mut perm = deltas.clone();
        let mut s = seed;
        for i in (1..perm.len()).rev() {
            s = s.wrapping_mul(6364136223846793005).wrapping_add(1442695040888963407);
            let j = (s >> 33) as usize % (i + 1);
            perm.swap(i, j);
        }
        let r = ingest_all(&perm);
        prop_assert_eq!(r.digest(), reference.digest());
        for d in &deltas {
            prop_assert_eq!(r.negations_of(&d.id), reference.negations_of(&d.id));
        }
        prop_assert_eq!(r.by_target("movie:matrix"), reference.by_target("movie:matrix"));
        prop_assert_eq!(result_canonical_hex(&r.eval(&term, None, None).unwrap()), ref_eval.clone());
    }
}

#[test]
#[allow(deprecated)] // the deprecated whole-set reactor methods are this test's oracle or subject
fn negation_before_target_converges() {
    let doc = read("l1-eval/eval-basic.json");
    let names: Vec<&str> = doc["fixture"]["deltas"]
        .as_array()
        .unwrap()
        .iter()
        .map(|d| d["name"].as_str().unwrap())
        .collect();
    let deltas = fixture("l1-eval/eval-basic.json");
    let idx = |n: &str| names.iter().position(|x| *x == n).unwrap();
    let d2 = deltas[idx("d2-title-reloaded")].clone();
    let d4 = deltas[idx("d4-negates-d2")].clone();
    let mut order = vec![d4.clone(), d2.clone()];
    order.extend(
        deltas
            .iter()
            .filter(|d| d.id != d2.id && d.id != d4.id)
            .cloned(),
    );
    let r = ingest_all(&order);
    assert_eq!(
        r.digest(),
        DeltaSet::from_deltas(deltas.clone()).unwrap().digest()
    );
    assert_eq!(r.negations_of(&d2.id), vec![d4.id.clone()]);
    // read-your-writes
    assert!(r.contains(&d2.id));
}
