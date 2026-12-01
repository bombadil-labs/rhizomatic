//! Derivation tests. Mirrors ../ts/test/derivation.test.ts.

use rhizomatic::derivation::{
    verify_pure_derivation, BindingSpec, DerivationHost, DerivedFn, Emit,
};
use rhizomatic::hview::HView;
use rhizomatic::reactor::Reactor;
use rhizomatic::set::make_delta;
use rhizomatic::term_json::parse_term;
use rhizomatic::types::{Claims, EntityRef, Pointer, Primitive, Target};
use serde_json::json;

const DERIVED_SEED: &str = "0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d";
const MOVIE: &str = "movie:matrix";

fn movie_body() -> rhizomatic::eval::Term {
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

fn avg_rating() -> DerivedFn {
    Box::new(|view: &HView, root: &str| {
        let empty = Vec::new();
        let ratings: Vec<f64> = view
            .props
            .get("rating")
            .unwrap_or(&empty)
            .iter()
            .flat_map(|e| e.delta.claims.pointers.iter())
            .filter(|p| p.role == "value")
            .filter_map(|p| match &p.target {
                Target::Primitive(Primitive::Num(n)) => Some(*n),
                _ => None,
            })
            .collect();
        if ratings.is_empty() {
            return Vec::new();
        }
        let avg = ratings.iter().sum::<f64>() / ratings.len() as f64;
        vec![vec![
            Pointer {
                role: "subject".to_string(),
                target: Target::Entity(EntityRef {
                    id: root.to_string(),
                    context: Some("derived:avgRating".to_string()),
                }),
            },
            Pointer {
                role: "value".to_string(),
                target: Target::Primitive(Primitive::Num(avg)),
            },
        ]]
    })
}

fn spec(name: &str, budget: u32) -> BindingSpec {
    BindingSpec {
        name: name.to_string(),
        fn_id: "fn:avgRating".to_string(),
        materialization: "movie".to_string(),
        pure: true,
        budget,
        emit: Emit::Supersede,
    }
}

fn rating_claim(ts: f64, author: &str, value: f64) -> Claims {
    Claims {
        timestamp: ts,
        valid_from: ts,
        valid_until: None,
        author: author.to_string(),
        pointers: vec![
            Pointer {
                role: "subject".to_string(),
                target: Target::Entity(EntityRef {
                    id: MOVIE.to_string(),
                    context: Some("rating".to_string()),
                }),
            },
            Pointer {
                role: "value".to_string(),
                target: Target::Primitive(Primitive::Num(value)),
            },
        ],
    }
}

fn world(budget: u32) -> (DerivationHost, String) {
    let mut reactor = Reactor::new();
    reactor
        .register("movie", movie_body(), &[MOVIE.to_string()], None)
        .unwrap();
    let mut host = DerivationHost::new(reactor);
    let author = host.install(
        spec("binding:avgRating", budget),
        avg_rating(),
        DERIVED_SEED,
    );
    (host, author)
}

#[test]
fn pure_derived_author_writes_back_with_provenance() {
    let (mut host, author) = world(10);
    host.ingest(make_delta(rating_claim(1.0, "did:key:zA", 8.0), None).unwrap());
    host.ingest(make_delta(rating_claim(2.0, "did:key:zB", 9.0), None).unwrap());
    let view = host.reactor.materialized_view("movie", MOVIE).unwrap();
    let entries = &view.props["derived:avgRating"];
    assert_eq!(entries.len(), 1);
    let emitted = &entries[0].delta;
    assert_eq!(emitted.claims.author, author);
    let value = emitted
        .claims
        .pointers
        .iter()
        .find(|p| p.role == "value")
        .unwrap();
    assert!(matches!(&value.target, Target::Primitive(Primitive::Num(n)) if *n == 8.5));
    for suffix in ["by", "from", "under"] {
        let r = format!(
            "{}.derived.{suffix}",
            rhizomatic::schema_deltas::VOCAB_PREFIX
        );
        assert!(emitted.claims.pointers.iter().any(|p| p.role == r), "{r}");
    }
}

#[test]
fn supersede_negates_prior_verdict() {
    let (mut host, _) = world(10);
    host.ingest(make_delta(rating_claim(1.0, "did:key:zA", 8.0), None).unwrap());
    let first_id = host
        .reactor
        .materialized_view("movie", MOVIE)
        .unwrap()
        .props["derived:avgRating"][0]
        .delta
        .id
        .clone();
    host.ingest(make_delta(rating_claim(2.0, "did:key:zB", 9.0), None).unwrap());
    let view = host.reactor.materialized_view("movie", MOVIE).unwrap();
    let entries = &view.props["derived:avgRating"];
    assert_eq!(entries.len(), 1); // superseded claim suppressed by mask(drop)
    assert_ne!(entries[0].delta.id, first_id);
    assert_eq!(host.reactor.negations_of(&first_id).len(), 1);
}

#[test]
fn pure_replay_reproduces_the_emitted_id() {
    let (mut host, _) = world(10);
    host.ingest(make_delta(rating_claim(1.0, "did:key:zA", 8.0), None).unwrap());
    let emitted = host
        .reactor
        .materialized_view("movie", MOVIE)
        .unwrap()
        .props["derived:avgRating"][0]
        .delta
        .clone();
    let from_hash = emitted
        .claims
        .pointers
        .iter()
        .find_map(|p| {
            if p.role != format!("{}.derived.from", rhizomatic::schema_deltas::VOCAB_PREFIX) {
                return None;
            }
            match &p.target {
                Target::Primitive(Primitive::Str(s)) => Some(s.clone()),
                _ => None,
            }
        })
        .unwrap();
    // Rebuild the pre-emission view: a fresh reactor with only the base claim.
    let mut probe = Reactor::new();
    probe
        .register("movie", movie_body(), &[MOVIE.to_string()], None)
        .unwrap();
    probe.ingest(make_delta(rating_claim(1.0, "did:key:zA", 8.0), None).unwrap());
    let view_hex = probe.materialized_hex("movie", MOVIE).unwrap();
    let view = probe.materialized_view("movie", MOVIE).unwrap().clone();
    assert_eq!(hash_of(&view), from_hash);
    let s = spec("binding:avgRating", 10);
    let good = avg_rating();
    assert!(verify_pure_derivation(
        &emitted, &s, &good, &view, MOVIE, view_hex
    ));
    // a tampered function (off-by-one average) fails replay
    let wrong: DerivedFn = Box::new(move |v, r| {
        avg_rating()(v, r)
            .into_iter()
            .map(|ptrs| {
                ptrs.into_iter()
                    .map(|mut p| {
                        if p.role == "value" {
                            if let Target::Primitive(Primitive::Num(n)) = p.target {
                                p.target = Target::Primitive(Primitive::Num(n + 1.0));
                            }
                        }
                        p
                    })
                    .collect()
            })
            .collect()
    });
    assert!(!verify_pure_derivation(
        &emitted, &s, &wrong, &view, MOVIE, view_hex
    ));
}

#[test]
#[allow(deprecated)] // the deprecated whole-set reactor methods are this test's oracle or subject
fn budget_suspends_observably_and_guard_prevents_self_trigger() {
    let mut reactor = Reactor::new();
    reactor
        .register("movie", movie_body(), &[MOVIE.to_string()], None)
        .unwrap();
    let mut host = DerivationHost::new(reactor);
    host.install(spec("binding:tight", 2), avg_rating(), DERIVED_SEED);
    host.ingest(make_delta(rating_claim(1.0, "did:key:zA", 8.0), None).unwrap());
    host.ingest(make_delta(rating_claim(2.0, "did:key:zB", 9.0), None).unwrap());
    assert!(!host.is_suspended("binding:tight"));
    host.ingest(make_delta(rating_claim(3.0, "did:key:zC", 7.0), None).unwrap());
    assert!(host.is_suspended("binding:tight"));
    // the suspension is an observable, signed annotation in the rhizome
    let suspended = host.reactor.snapshot().iter().any(|d| {
        d.claims.pointers.iter().any(|p| {
            p.role
                == format!(
                    "{}.derived.suspended",
                    rhizomatic::schema_deltas::VOCAB_PREFIX
                )
        })
    });
    assert!(suspended);
    // and after suspension, no further emissions occur
    let before = host.reactor.len();
    host.ingest(make_delta(rating_claim(4.0, "did:key:zD", 6.0), None).unwrap());
    assert_eq!(host.reactor.len(), before + 1);
}

// --- derived.from carries the content hash of the input view (SPEC-7 §4, #168) ------------------

const ONE_RATING_FROM: &str =
    "1e203c9cea892f3cb4a24753a9bd105c989b4e896503221ef124cf6e71bc1448e3a8";

fn from_of(d: &rhizomatic::types::Delta) -> String {
    let r = format!("{}.derived.from", rhizomatic::schema_deltas::VOCAB_PREFIX);
    d.claims
        .pointers
        .iter()
        .find_map(|p| match &p.target {
            Target::Primitive(Primitive::Str(s)) if p.role == r => Some(s.clone()),
            _ => None,
        })
        .unwrap()
}

fn hash_of(view: &HView) -> String {
    rhizomatic::hash::content_address(&rhizomatic::cbor::encode(
        &rhizomatic::hview::hview_to_cbor(view),
    ))
}

fn hand_signed(author: &str, substantive: Vec<Pointer>, from: &str) -> rhizomatic::types::Delta {
    let role = |s: &str| format!("{}.derived.{s}", rhizomatic::schema_deltas::VOCAB_PREFIX);
    let entity = |id: &str| {
        Target::Entity(EntityRef {
            id: id.to_string(),
            context: None,
        })
    };
    let mut pointers = substantive;
    pointers.push(Pointer {
        role: role("by"),
        target: entity("fn:avgRating"),
    });
    pointers.push(Pointer {
        role: role("from"),
        target: Target::Primitive(Primitive::Str(from.to_string())),
    });
    pointers.push(Pointer {
        role: role("under"),
        target: entity("binding:avgRating"),
    });
    let claims = Claims {
        timestamp: 0.0,
        valid_from: 0.0,
        valid_until: None,
        author: author.to_string(),
        pointers,
    };
    rhizomatic::sign::sign_claims(&claims, DERIVED_SEED).unwrap()
}

fn emit_one(context: &'static str, value: fn(&HView) -> f64) -> DerivedFn {
    Box::new(move |v: &HView, root: &str| {
        vec![vec![
            Pointer {
                role: "subject".to_string(),
                target: Target::Entity(EntityRef {
                    id: root.to_string(),
                    context: Some(context.to_string()),
                }),
            },
            Pointer {
                role: "value".to_string(),
                target: Target::Primitive(Primitive::Num(value(v))),
            },
        ]]
    })
}

// The live emission after one rating per value, and the view its function last saw.
fn emitted_after(values: &[f64], author: &str) -> (rhizomatic::types::Delta, HView) {
    let mut reactor = Reactor::new();
    reactor
        .register("movie", movie_body(), &[MOVIE.to_string()], None)
        .unwrap();
    let mut host = DerivationHost::new(reactor);
    let seen = std::rc::Rc::new(std::cell::RefCell::new(None::<HView>));
    let seen_in = seen.clone();
    let inner = avg_rating();
    host.install(
        spec("binding:avgRating", 10),
        Box::new(move |v: &HView, r: &str| {
            *seen_in.borrow_mut() = Some(v.clone());
            inner(v, r)
        }),
        DERIVED_SEED,
    );
    for (i, v) in values.iter().enumerate() {
        let claim = rating_claim((i + 1) as f64, &format!("{author}{i}"), *v);
        host.ingest(make_delta(claim, None).unwrap());
    }
    let emitted = host
        .reactor
        .materialized_view("movie", MOVIE)
        .unwrap()
        .props["derived:avgRating"][0]
        .delta
        .clone();
    let view = seen.borrow().clone().unwrap();
    (emitted, view)
}

#[test]
fn derived_from_is_the_content_address_of_the_view_68_hex_chars_at_any_view_size() {
    for values in [vec![8.0], vec![8.0, 9.0, 7.0, 6.0, 5.0, 4.0, 3.0, 2.0]] {
        let (emitted, view) = emitted_after(&values, "did:key:z");
        assert_eq!(from_of(&emitted), hash_of(&view));
        assert_eq!(from_of(&emitted).len(), 68);
    }
}

#[test]
fn derived_from_for_the_one_rating_fixture_view_is_the_same_literal_in_ts_and_rust() {
    let (emitted, _) = emitted_after(&[8.0], "did:key:z");
    assert_eq!(from_of(&emitted), ONE_RATING_FROM);
}

#[test]
fn derived_claims_hold_neither_the_view_hex_nor_the_input_author_did_key_z_input0() {
    let (emitted, view) = emitted_after(&[8.0], "did:key:zInput");
    let view_hex = rhizomatic::hview::hview_canonical_hex(&view);
    let author_hex = hex::encode("did:key:zInput0");
    let claim_text = format!("{:?}", emitted.claims);
    assert_eq!(from_of(&emitted), hash_of(&view));
    assert!(view_hex.contains(&author_hex));
    assert!(!claim_text.contains(&view_hex));
    assert!(!claim_text.contains(&author_hex));
    assert!(!claim_text.contains("did:key:zInput0"));
}

#[test]
fn verify_accepts_the_honest_delta_and_refuses_another_views_hash_or_the_full_hex() {
    let (emitted, view) = emitted_after(&[8.0], "did:key:z");
    let view_hex = rhizomatic::hview::hview_canonical_hex(&view);
    let s = spec("binding:avgRating", 10);
    let f = avg_rating();
    assert!(verify_pure_derivation(
        &emitted, &s, &f, &view, MOVIE, &view_hex
    ));
    let other = hash_of(&emitted_after(&[8.0, 9.0], "did:key:z").1);
    for pointer in [other, view_hex.clone()] {
        let forged = hand_signed(&emitted.claims.author, f(&view, MOVIE).remove(0), &pointer);
        assert!(!verify_pure_derivation(
            &forged, &s, &f, &view, MOVIE, &view_hex
        ));
    }
}

#[test]
fn with_two_bindings_on_one_view_the_second_receipt_verifies_against_the_view_it_read() {
    let mut reactor = Reactor::new();
    reactor
        .register("movie", movie_body(), &[MOVIE.to_string()], None)
        .unwrap();
    let mut host = DerivationHost::new(reactor);
    host.install(spec("binding:avgRating", 10), avg_rating(), DERIVED_SEED);
    let spec_b = BindingSpec {
        name: "binding:count".to_string(),
        fn_id: "fn:count".to_string(),
        materialization: "movie".to_string(),
        pure: true,
        budget: 1,
        emit: Emit::Supersede,
    };
    let seen = std::rc::Rc::new(std::cell::RefCell::new(None::<HView>));
    let seen_in = seen.clone();
    let count = emit_one("derived:count", |v| v.props.len() as f64);
    host.install(
        spec_b.clone(),
        Box::new(move |v: &HView, r: &str| {
            *seen_in.borrow_mut() = Some(v.clone());
            count(v, r)
        }),
        &"0e".repeat(32),
    );
    host.ingest(make_delta(rating_claim(1.0, "did:key:zA", 8.0), None).unwrap());
    let seen_by_b = seen.borrow().clone().unwrap();
    assert!(seen_by_b.props.contains_key("derived:avgRating"));
    let receipt = host
        .reactor
        .materialized_view("movie", MOVIE)
        .unwrap()
        .props["derived:count"][0]
        .delta
        .clone();
    assert_eq!(from_of(&receipt), hash_of(&seen_by_b));
    let count = emit_one("derived:count", |v| v.props.len() as f64);
    let hex = rhizomatic::hview::hview_canonical_hex(&seen_by_b);
    assert!(verify_pure_derivation(
        &receipt, &spec_b, &count, &seen_by_b, MOVIE, &hex
    ));
}

#[test]
fn verify_refuses_a_hex_that_is_not_the_canonical_hex_of_the_given_view() {
    let (emitted, view) = emitted_after(&[8.0], "did:key:z");
    let s = spec("binding:avgRating", 10);
    let constant = emit_one("derived:k", |_| 1.0);
    let empty = HView {
        id: MOVIE.to_string(),
        props: Default::default(),
    };
    let hex = rhizomatic::hview::hview_canonical_hex(&view);
    let receipt = hand_signed(
        &emitted.claims.author,
        constant(&view, MOVIE).remove(0),
        &hash_of(&view),
    );
    assert!(verify_pure_derivation(
        &receipt, &s, &constant, &view, MOVIE, &hex
    ));
    assert!(!verify_pure_derivation(
        &receipt, &s, &constant, &empty, MOVIE, &hex
    ));
    let empty_hex = rhizomatic::hview::hview_canonical_hex(&empty);
    assert!(!verify_pure_derivation(
        &receipt, &s, &constant, &view, MOVIE, &empty_hex
    ));
    let zero_bytes = hand_signed(
        &emitted.claims.author,
        constant(&empty, MOVIE).remove(0),
        &rhizomatic::hash::content_address(&[]),
    );
    assert!(!verify_pure_derivation(
        &zero_bytes,
        &s,
        &constant,
        &empty,
        MOVIE,
        ""
    ));
}

#[test]
fn verify_returns_false_without_a_panic_for_a_view_with_an_infinite_timestamp() {
    let (emitted, view) = emitted_after(&[8.0], "did:key:z");
    let hex = rhizomatic::hview::hview_canonical_hex(&view);
    let mut bad = view.clone();
    let entries = bad.props.values_mut().next().unwrap();
    entries[0].delta.claims.timestamp = f64::INFINITY;
    let s = spec("binding:avgRating", 10);
    assert!(!verify_pure_derivation(
        &emitted,
        &s,
        &avg_rating(),
        &bad,
        MOVIE,
        &hex
    ));
}

fn malformed(hex: &str) -> Vec<String> {
    let aligned = (0..hex.len())
        .step_by(2)
        .find(|&i| hex.get(i..i + 2) == Some("00"))
        .unwrap();
    let zz = format!("{}zz{}", &hex[..aligned], &hex[aligned + 2..]);
    vec![
        format!("{hex}f"),
        format!("{hex}\n"),
        zz,
        format!("0x{hex}"),
    ]
}

#[test]
fn verify_refuses_malformed_view_hex_a_trailing_f_a_newline_zz_a_0x_prefix() {
    let (emitted, view) = emitted_after(&[8.0], "did:key:z");
    let s = spec("binding:avgRating", 10);
    let f = avg_rating();
    for bad in malformed(&rhizomatic::hview::hview_canonical_hex(&view)) {
        assert!(!verify_pure_derivation(
            &emitted, &s, &f, &view, MOVIE, &bad
        ));
    }
}

#[test]
fn derived_claims_hashes_the_view_hex_accepts_both_cases_and_panics_on_malformed_hex() {
    let (emitted, view) = emitted_after(&[8.0], "did:key:z");
    let s = spec("binding:avgRating", 10);
    let substantive = avg_rating()(&view, MOVIE).remove(0);
    let hex = rhizomatic::hview::hview_canonical_hex(&view);
    let from_in = |c: &Claims| {
        c.pointers
            .iter()
            .find(|p| p.role.ends_with(".derived.from"))
            .map(|p| p.target.clone())
            .unwrap()
    };
    let expected = Target::Primitive(Primitive::Str(hash_of(&view)));
    let author = emitted.claims.author.clone();
    for given in [hex.clone(), hex.to_uppercase()] {
        let claims =
            rhizomatic::derivation::derived_claims(&s, &author, substantive.clone(), &given);
        assert_eq!(from_in(&claims), expected);
    }
    for bad in [
        format!("{hex}f"),
        format!("{hex}\n"),
        format!("zz{hex}"),
        format!("0x{hex}"),
    ] {
        let attempt = std::panic::catch_unwind(|| {
            rhizomatic::derivation::derived_claims(&s, &author, substantive.clone(), &bad)
        });
        assert!(attempt.is_err(), "{bad:?}");
    }
}

#[test]
fn a_view_with_one_more_input_delta_gives_a_different_pointer_of_the_same_length() {
    let one = from_of(&emitted_after(&[8.0], "did:key:z").0);
    let two = from_of(&emitted_after(&[8.0, 9.0], "did:key:z").0);
    assert_ne!(one, two);
    assert_eq!(one.len(), two.len());
}

// --- a function output may not use a reserved rhizomatic. role (SPEC-7 §9, #177) ------------------

const REFUSAL_NOTICE_ID: &str =
    "1e20d9ea203ab384438a060380f2f17b83b06f02687c3a6eccb48851aa3df744fdfe";
const INVOICE: &str = "invoice:x";

fn vocab(suffix: &str) -> String {
    format!("{}.{suffix}", rhizomatic::schema_deltas::VOCAB_PREFIX)
}

fn marked(role: String) -> DerivedFn {
    Box::new(move |_: &HView, _: &str| {
        vec![vec![
            Pointer {
                role: "subject".to_string(),
                target: Target::Entity(EntityRef {
                    id: INVOICE.to_string(),
                    context: Some("derived:bad".to_string()),
                }),
            },
            Pointer {
                role: role.clone(),
                target: Target::Primitive(Primitive::Str("invoice:source".to_string())),
            },
        ]]
    })
}

// A bystander binding on the movie, and a binding whose output carries `role` about INVOICE.
fn run_marked(role: &str) -> (DerivationHost, String) {
    let mut reactor = Reactor::new();
    reactor
        .register(
            "movie",
            movie_body(),
            &[MOVIE.to_string(), INVOICE.to_string()],
            None,
        )
        .unwrap();
    let mut host = DerivationHost::new(reactor);
    host.install(spec("binding:avgRating", 10), avg_rating(), DERIVED_SEED);
    let bad_spec = BindingSpec {
        name: "binding:bad".to_string(),
        fn_id: "fn:bad".to_string(),
        ..spec("binding:bad", 10)
    };
    let bad = host.install(bad_spec, marked(role.to_string()), &"0e".repeat(32));
    host.ingest(make_delta(rating_claim(1.0, "did:key:zA", 8.0), None).unwrap());
    (host, bad)
}

fn has_invoice_source(d: &rhizomatic::types::Delta, role: &str) -> bool {
    d.claims.pointers.iter().any(|p| {
        p.role == role
            && matches!(&p.target, Target::Primitive(Primitive::Str(s)) if s == "invoice:source")
    })
}

#[test]
#[allow(deprecated)] // the deprecated whole-set reactor methods are this test's oracle or subject
fn the_host_refuses_a_reserved_role_suspends_names_the_role_and_a_bystander_survives() {
    for role in [
        vocab("derived.from"),
        vocab("derived.by"),
        vocab("txn.x"),
        vocab("aliases"),
    ] {
        let (host, bad) = run_marked(&role);
        let invoice = host.reactor.materialized_view("movie", INVOICE);
        assert!(
            !invoice.is_some_and(|v| v.props.contains_key("derived:bad")),
            "{role}"
        );
        assert!(host.is_suspended("binding:bad"), "{role}");
        let store = host.reactor.snapshot();
        assert!(
            !store.iter().any(|d| has_invoice_source(d, &role)),
            "{role}"
        );
        let from = vocab("derived.from");
        assert!(!store
            .iter()
            .any(|d| d.claims.pointers.iter().filter(|p| p.role == from).count() > 1));
        let notices: Vec<_> = store
            .iter()
            .filter(|d| {
                d.claims.author == bad
                    && d.claims
                        .pointers
                        .iter()
                        .any(|p| p.role == vocab("derived.suspended"))
            })
            .collect();
        assert_eq!(notices.len(), 1, "{role}");
        assert_eq!(
            notices[0].claims.pointers,
            vec![
                Pointer {
                    role: vocab("derived.suspended"),
                    target: Target::Entity(EntityRef {
                        id: "binding:bad".to_string(),
                        context: Some("suspensions".to_string()),
                    }),
                },
                Pointer {
                    role: vocab("derived.refused"),
                    target: Target::Primitive(Primitive::Str(role.clone())),
                },
            ]
        );
        assert!(!host.is_suspended("binding:avgRating"));
        let view = host.reactor.materialized_view("movie", MOVIE).unwrap();
        let bystander = &view.props["derived:avgRating"];
        assert_eq!(bystander.len(), 1);
        assert!(bystander[0]
            .delta
            .claims
            .pointers
            .iter()
            .any(|p| p.role == "value"
                && matches!(p.target, Target::Primitive(Primitive::Num(n)) if n == 8.0)));
    }
}

#[test]
#[allow(deprecated)] // the deprecated whole-set reactor methods are this test's oracle or subject
fn the_refusal_notice_for_rhizomatic_derived_from_has_the_same_id_in_ts_and_rust() {
    let (host, bad) = run_marked(&vocab("derived.from"));
    let refused = vocab("derived.refused");
    let notice = host
        .reactor
        .snapshot()
        .iter()
        .find(|d| d.claims.author == bad && d.claims.pointers.iter().any(|p| p.role == refused))
        .map(|d| d.id.clone());
    assert_eq!(notice.as_deref(), Some(REFUSAL_NOTICE_ID));
}

#[test]
#[allow(deprecated)] // the deprecated whole-set reactor methods are this test's oracle or subject
fn the_host_accepts_an_alias_family_role_and_an_ordinary_role_and_the_delta_is_in_the_store() {
    for role in [vocab("alias.fragment"), "value".to_string()] {
        let (host, bad) = run_marked(&role);
        assert!(!host.is_suspended("binding:bad"), "{role}");
        assert!(host
            .reactor
            .snapshot()
            .iter()
            .any(|d| d.claims.author == bad && has_invoice_source(d, &role)));
        let invoice = host.reactor.materialized_view("movie", INVOICE).unwrap();
        let entries = &invoice.props["derived:bad"];
        assert_eq!(entries.len(), 1, "{role}");
        assert!(has_invoice_source(&entries[0].delta, &role), "{role}");
        let from = vocab("derived.from");
        let froms = entries[0]
            .delta
            .claims
            .pointers
            .iter()
            .filter(|p| p.role == from);
        assert_eq!(froms.count(), 1, "{role}");
    }
}

#[test]
fn verify_refuses_two_derived_from_pointers_whether_the_first_is_foreign_or_genuine() {
    let (host, _) = run_marked("value");
    let view = host
        .reactor
        .materialized_view("movie", MOVIE)
        .unwrap()
        .clone();
    let view_hex = rhizomatic::hview::hview_canonical_hex(&view);
    let author = rhizomatic::sign::author_for_seed(DERIVED_SEED).unwrap();
    let s = spec("binding:avgRating", 10);
    for first in ["invoice:source".to_string(), hash_of(&view)] {
        let fn_ = move |_: &HView, root: &str| {
            vec![vec![
                Pointer {
                    role: "subject".to_string(),
                    target: Target::Entity(EntityRef {
                        id: root.to_string(),
                        context: Some("derived:k".to_string()),
                    }),
                },
                Pointer {
                    role: vocab("derived.from"),
                    target: Target::Primitive(Primitive::Str(first.clone())),
                },
            ]]
        };
        let substantive = fn_(&view, MOVIE).remove(0);
        let claims = rhizomatic::derivation::derived_claims(&s, &author, substantive, &view_hex);
        let receipt = rhizomatic::sign::sign_claims(&claims, DERIVED_SEED).unwrap();
        let from = vocab("derived.from");
        let froms = receipt.claims.pointers.iter().filter(|p| p.role == from);
        assert_eq!(froms.count(), 2);
        assert!(!verify_pure_derivation(
            &receipt, &s, &fn_, &view, MOVIE, &view_hex
        ));
    }
}

// --- a policy negation carries the three provenance pointers (SPEC-7 §5, #180) ---------------------

const SUPERSEDE_NEGATION_ID: &str =
    "1e201bbb252eca7b6322e36c384863f25b67deea9cdd1aba2595309f0d3d3fa420bf";

fn negations_by(host: &DerivationHost, author: &str) -> Vec<rhizomatic::types::Delta> {
    #[allow(deprecated)] // the deprecated whole-set reactor method is this test's oracle
    let store = host.reactor.snapshot();
    store
        .iter()
        .filter(|d| {
            d.claims.author == author && d.claims.pointers.iter().any(|p| p.role == "negates")
        })
        .cloned()
        .collect()
}

fn negation_pointers(prior: &str, fn_id: &str, from: &str, binding: &str) -> Vec<Pointer> {
    let entity = |id: &str| {
        Target::Entity(EntityRef {
            id: id.to_string(),
            context: None,
        })
    };
    vec![
        Pointer {
            role: vocab("derived.by"),
            target: entity(fn_id),
        },
        Pointer {
            role: vocab("derived.from"),
            target: Target::Primitive(Primitive::Str(from.to_string())),
        },
        Pointer {
            role: vocab("derived.under"),
            target: entity(binding),
        },
        Pointer {
            role: "negates".to_string(),
            target: Target::Delta(rhizomatic::types::DeltaRef {
                delta: prior.to_string(),
                context: None,
            }),
        },
    ]
}

struct SupersedeWorld {
    host: DerivationHost,
    author: String,
    seen: std::rc::Rc<std::cell::RefCell<Vec<HView>>>,
    emitted: Vec<String>,
}

fn supersede_world(values: &[f64]) -> SupersedeWorld {
    let mut reactor = Reactor::new();
    reactor
        .register("movie", movie_body(), &[MOVIE.to_string()], None)
        .unwrap();
    let mut host = DerivationHost::new(reactor);
    let seen = std::rc::Rc::new(std::cell::RefCell::new(Vec::<HView>::new()));
    let seen_in = seen.clone();
    let inner = avg_rating();
    let author = host.install(
        spec("binding:avgRating", 10),
        Box::new(move |v: &HView, r: &str| {
            seen_in.borrow_mut().push(v.clone());
            inner(v, r)
        }),
        DERIVED_SEED,
    );
    let mut emitted = Vec::new();
    for (i, v) in values.iter().enumerate() {
        let claim = rating_claim((i + 1) as f64, &format!("did:key:z{i}"), *v);
        host.ingest(make_delta(claim, None).unwrap());
        let view = host.reactor.materialized_view("movie", MOVIE).unwrap();
        emitted.push(view.props["derived:avgRating"][0].delta.id.clone());
    }
    SupersedeWorld {
        host,
        author,
        seen,
        emitted,
    }
}

#[test]
fn supersede_negation_carries_by_from_and_under_and_from_names_the_view_read_in_that_trigger() {
    let w = supersede_world(&[8.0, 9.0]);
    let negations = negations_by(&w.host, &w.author);
    assert_eq!(negations.len(), 1);
    let read = hash_of(&w.seen.borrow()[1]);
    assert_eq!(
        negations[0].claims.pointers,
        negation_pointers(&w.emitted[0], "fn:avgRating", &read, "binding:avgRating")
    );
    assert!(!w.host.is_suspended("binding:avgRating"));
    let view = w.host.reactor.materialized_view("movie", MOVIE).unwrap();
    let live = &view.props["derived:avgRating"];
    assert_eq!(live.len(), 1);
    assert_eq!(live[0].delta.id, w.emitted[1]);
    assert!(live[0]
        .delta
        .claims
        .pointers
        .iter()
        .any(|p| p.role == "value"
            && matches!(p.target, Target::Primitive(Primitive::Num(n)) if n == 8.5)));
}

#[test]
fn supersede_negation_id_is_the_same_literal_in_ts_and_rust() {
    let w = supersede_world(&[8.0, 9.0]);
    let ids: Vec<String> = negations_by(&w.host, &w.author)
        .into_iter()
        .map(|d| d.id)
        .collect();
    assert_eq!(ids, vec![SUPERSEDE_NEGATION_ID.to_string()]);
}

#[test]
fn supersede_replay_of_the_same_triggers_gives_the_same_negation_id_and_the_copy_dedupes() {
    let a = supersede_world(&[8.0, 9.0]);
    let mut b = supersede_world(&[8.0, 9.0]);
    let na = negations_by(&a.host, &a.author).remove(0);
    let nb: Vec<String> = negations_by(&b.host, &b.author)
        .into_iter()
        .map(|d| d.id)
        .collect();
    assert_eq!(nb, vec![na.id.clone()]);
    assert_eq!(
        b.host.reactor.ingest(na),
        rhizomatic::reactor::IngestResult::Duplicate
    );
}

#[test]
fn supersede_negates_each_prior_once_and_writes_no_second_negation_for_a_negated_prior() {
    let w = supersede_world(&[8.0, 9.0, 7.0]);
    assert_eq!(negations_by(&w.host, &w.author).len(), 2);
    assert_eq!(w.host.reactor.negations_of(&w.emitted[0]).len(), 1);
    assert_eq!(w.host.reactor.negations_of(&w.emitted[1]).len(), 1);
    assert!(w.host.reactor.negations_of(&w.emitted[2]).is_empty());
}

#[test]
fn supersede_function_output_that_negates_the_prior_stays_distinct_and_the_next_trigger_negates_it_once(
) {
    let mut reactor = Reactor::new();
    reactor
        .register("movie", movie_body(), &[MOVIE.to_string()], None)
        .unwrap();
    let mut host = DerivationHost::new(reactor);
    let seen = std::rc::Rc::new(std::cell::RefCell::new(Vec::<HView>::new()));
    let output = std::rc::Rc::new(std::cell::RefCell::new(None::<Vec<Vec<Pointer>>>));
    let (seen_in, output_in) = (seen.clone(), output.clone());
    let inner = avg_rating();
    let author = host.install(
        spec("binding:avgRating", 10),
        Box::new(move |v: &HView, r: &str| {
            seen_in.borrow_mut().push(v.clone());
            output_in.borrow().clone().unwrap_or_else(|| inner(v, r))
        }),
        DERIVED_SEED,
    );
    host.ingest(make_delta(rating_claim(1.0, "did:key:z0", 8.0), None).unwrap());
    let view = host.reactor.materialized_view("movie", MOVIE).unwrap();
    let p = view.props["derived:avgRating"][0].delta.id.clone();
    let negates_p = negation_pointers(&p, "", "", "").split_off(3);
    *output.borrow_mut() = Some(vec![negates_p]);
    host.ingest(make_delta(rating_claim(2.0, "did:key:z1", 9.0), None).unwrap());
    let own: Vec<_> = negations_by(&host, &author)
        .into_iter()
        .filter(|d| d.claims.pointers[0].role == "negates")
        .collect();
    assert_eq!(own.len(), 1);
    let mut expected = negation_pointers(
        &p,
        "fn:avgRating",
        &hash_of(&seen.borrow()[1]),
        "binding:avgRating",
    );
    expected.rotate_right(1);
    assert_eq!(own[0].claims.pointers, expected);
    *output.borrow_mut() = Some(Vec::new());
    host.ingest(make_delta(rating_claim(3.0, "did:key:z2", 7.0), None).unwrap());
    assert_eq!(host.reactor.negations_of(&own[0].id).len(), 1);
    assert_eq!(host.reactor.negations_of(&p).len(), 2);
    let view = host.reactor.materialized_view("movie", MOVIE).unwrap();
    assert!(!view.props.contains_key("derived:avgRating"));
}

// --- keyed emission (G4): supersede per-subject ---------------------------------------------------

#[test]
#[allow(deprecated)] // the deprecated whole-set reactor methods are this test's oracle or subject
fn keyed_negates_only_same_key_priors() {
    const A: &str = "movie:matrix";
    const B: &str = "movie:speed";

    let verdict_fn: DerivedFn = Box::new(|view: &HView, root: &str| {
        let n = view.props.get("rating").map(|e| e.len()).unwrap_or(0);
        if n == 0 {
            return Vec::new();
        }
        vec![vec![
            Pointer {
                role: "movie".to_string(),
                target: Target::Entity(EntityRef {
                    id: root.to_string(),
                    context: Some("derived:verdict".to_string()),
                }),
            },
            Pointer {
                role: "derived:verdict".to_string(),
                target: Target::Primitive(Primitive::Str(format!("rated:{n}"))),
            },
        ]]
    });
    let kspec = BindingSpec {
        name: "binding:verdict".to_string(),
        fn_id: "fn:verdict".to_string(),
        materialization: "movie".to_string(),
        pure: true,
        budget: 10,
        emit: Emit::Keyed(vec!["derived:verdict".to_string()]),
    };

    let mut reactor = Reactor::new();
    reactor
        .register("movie", movie_body(), &[A.to_string(), B.to_string()], None)
        .unwrap();
    let mut host = DerivationHost::new(reactor);
    let bot = host.install(kspec, verdict_fn, DERIVED_SEED);

    let rate = |host: &mut DerivationHost, movie: &str, ts: f64, value: f64| {
        let claims = Claims {
            timestamp: ts,
            valid_from: ts,
            valid_until: None,
            author: "did:key:zA".to_string(),
            pointers: vec![
                Pointer {
                    role: "subject".to_string(),
                    target: Target::Entity(EntityRef {
                        id: movie.to_string(),
                        context: Some("rating".to_string()),
                    }),
                },
                Pointer {
                    role: "value".to_string(),
                    target: Target::Primitive(Primitive::Num(value)),
                },
            ],
        };
        host.ingest(make_delta(claims, None).unwrap());
    };
    let verdicts_about = |host: &DerivationHost, movie: &str, bot: &str| -> Vec<String> {
        host.reactor
            .arrival_log()
            .iter()
            .filter(|d| {
                d.claims.author == bot
                    && !d.claims.pointers.iter().any(|p| p.role == "negates")
                    && d.claims.pointers.iter().any(|p| match &p.target {
                        Target::Entity(er) => er.id == movie,
                        _ => false,
                    })
            })
            .map(|d| d.id.clone())
            .collect()
    };

    rate(&mut host, A, 1.0, 8.0);
    let va1 = verdicts_about(&host, A, &bot)[0].clone();

    rate(&mut host, B, 2.0, 9.0);
    let vb1 = verdicts_about(&host, B, &bot)[0].clone();
    // B's arrival did not supersede A's verdict — different key.
    assert!(host.reactor.negations_of(&va1).is_empty());

    rate(&mut host, A, 3.0, 6.0);
    // A's first verdict superseded; B's untouched; A's second verdict live.
    assert_eq!(host.reactor.negations_of(&va1).len(), 1);
    assert!(host.reactor.negations_of(&vb1).is_empty());
    let va_live = verdicts_about(&host, A, &bot)
        .into_iter()
        .find(|id| host.reactor.negations_of(id).is_empty());
    assert!(va_live.is_some());
}

#[test]
#[allow(deprecated)] // the deprecated whole-set reactor methods are this test's oracle or subject
fn keyed_negation_carries_by_from_and_under_and_another_subjects_verdict_stays_live() {
    const A: &str = "movie:matrix";
    const B: &str = "movie:speed";
    let mut reactor = Reactor::new();
    reactor
        .register("movie", movie_body(), &[A.to_string(), B.to_string()], None)
        .unwrap();
    let mut host = DerivationHost::new(reactor);
    let seen = std::rc::Rc::new(std::cell::RefCell::new(None::<HView>));
    let seen_in = seen.clone();
    let kspec = BindingSpec {
        name: "binding:verdict".to_string(),
        fn_id: "fn:verdict".to_string(),
        materialization: "movie".to_string(),
        pure: true,
        budget: 10,
        emit: Emit::Keyed(vec!["derived:verdict".to_string()]),
    };
    let bot = host.install(
        kspec,
        Box::new(move |view: &HView, root: &str| {
            *seen_in.borrow_mut() = Some(view.clone());
            let n = view.props.get("rating").map(|e| e.len()).unwrap_or(0);
            if n == 0 {
                return Vec::new();
            }
            vec![vec![
                Pointer {
                    role: "movie".to_string(),
                    target: Target::Entity(EntityRef {
                        id: root.to_string(),
                        context: Some("derived:verdict".to_string()),
                    }),
                },
                Pointer {
                    role: "derived:verdict".to_string(),
                    target: Target::Primitive(Primitive::Str(format!("rated:{n}"))),
                },
            ]]
        }),
        DERIVED_SEED,
    );
    let rate = |host: &mut DerivationHost, movie: &str, ts: f64| {
        let claims = Claims {
            timestamp: ts,
            valid_from: ts,
            valid_until: None,
            author: "did:key:zA".to_string(),
            pointers: vec![
                Pointer {
                    role: "subject".to_string(),
                    target: Target::Entity(EntityRef {
                        id: movie.to_string(),
                        context: Some("rating".to_string()),
                    }),
                },
                Pointer {
                    role: "value".to_string(),
                    target: Target::Primitive(Primitive::Num(ts)),
                },
            ],
        };
        host.ingest(make_delta(claims, None).unwrap());
    };
    let verdict_of = |host: &DerivationHost, movie: &str| -> Vec<String> {
        host.reactor
            .materialized_view("movie", movie)
            .unwrap()
            .props["derived:verdict"]
            .iter()
            .map(|e| e.delta.id.clone())
            .collect()
    };
    rate(&mut host, A, 1.0);
    let va1 = verdict_of(&host, A)[0].clone();
    rate(&mut host, B, 2.0);
    let vb1 = verdict_of(&host, B)[0].clone();
    rate(&mut host, A, 3.0);
    let read = hash_of(seen.borrow().as_ref().unwrap());
    let negations = negations_by(&host, &bot);
    assert_eq!(negations.len(), 1);
    assert_eq!(
        negations[0].claims.pointers,
        negation_pointers(&va1, "fn:verdict", &read, "binding:verdict")
    );
    assert!(!host.is_suspended("binding:verdict"));
    let live_a = verdict_of(&host, A);
    assert_eq!(live_a.len(), 1);
    assert_ne!(live_a[0], va1);
    assert_eq!(verdict_of(&host, B), vec![vb1.clone()]);
    assert!(host.reactor.negations_of(&vb1).is_empty());
}

// --- a restarted host rebuilds its record of live emissions from the store (SPEC-7 §5, G8) -------

mod restart {
    use super::*;
    use rhizomatic::reactor::IngestResult;
    use rhizomatic::sign::{author_for_seed, sign_claims, verify_delta, Verification};
    use rhizomatic::types::{Delta, DeltaRef};

    const SHOW: &str = "show:x";
    const SHOW_SEED: &str = "0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e";
    const OTHER_SEED: &str = "0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f";
    const A: &str = "movie:matrix";
    const B: &str = "movie:speed";

    fn new_reactor(roots: &[&str]) -> Reactor {
        let mut reactor = Reactor::new();
        let roots: Vec<String> = roots.iter().map(|r| r.to_string()).collect();
        reactor
            .register("movie", movie_body(), &roots, None)
            .unwrap();
        reactor
            .register("show", movie_body(), &[SHOW.to_string()], None)
            .unwrap();
        reactor
    }

    fn show_spec() -> BindingSpec {
        BindingSpec {
            name: "binding:show".to_string(),
            fn_id: "fn:show".to_string(),
            materialization: "show".to_string(),
            ..spec("binding:avgRating", 10)
        }
    }

    fn kspec() -> BindingSpec {
        BindingSpec {
            name: "binding:verdict".to_string(),
            fn_id: "fn:verdict".to_string(),
            emit: Emit::Keyed(vec!["derived:verdict".to_string()]),
            ..spec("binding:avgRating", 10)
        }
    }

    fn entity(id: &str, context: Option<&str>) -> Target {
        Target::Entity(EntityRef {
            id: id.to_string(),
            context: context.map(str::to_string),
        })
    }

    fn negates(id: &str) -> Pointer {
        Pointer {
            role: "negates".to_string(),
            target: Target::Delta(DeltaRef {
                delta: id.to_string(),
                context: None,
            }),
        }
    }

    fn verdict_fn(strike: std::rc::Rc<std::cell::RefCell<Option<String>>>) -> DerivedFn {
        Box::new(move |view: &HView, root: &str| {
            let n = view.props.get("rating").map(|e| e.len()).unwrap_or(0);
            if n == 0 {
                return Vec::new();
            }
            let mut out = vec![
                Pointer {
                    role: "movie".to_string(),
                    target: entity(root, Some("derived:verdict")),
                },
                Pointer {
                    role: "derived:verdict".to_string(),
                    target: Target::Primitive(Primitive::Str(format!("rated:{n}"))),
                },
            ];
            if root == B {
                if let Some(id) = strike.borrow().as_ref() {
                    out.push(negates(id));
                }
            }
            vec![out]
        })
    }

    fn rate(host: &mut DerivationHost, movie: &str, ts: f64, value: f64) {
        let mut claims = rating_claim(ts, &format!("did:key:z{ts}"), value);
        claims.pointers[0].target = entity(movie, Some("rating"));
        host.ingest(make_delta(claims, None).unwrap());
    }

    fn live(reactor: &Reactor, prop: &str, root: &str, mat: &str) -> Vec<String> {
        reactor
            .materialized_view(mat, root)
            .unwrap()
            .props
            .get(prop)
            .map(|es| es.iter().map(|e| e.delta.id.clone()).collect())
            .unwrap_or_default()
    }

    fn author_of(reactor: &Reactor, id: &str) -> String {
        reactor.get(id).unwrap().claims.author.clone()
    }

    fn roles(d: &Delta) -> Vec<String> {
        d.claims.pointers.iter().map(|p| p.role.clone()).collect()
    }

    fn policy_roles() -> Vec<String> {
        vec![
            vocab("derived.by"),
            vocab("derived.from"),
            vocab("derived.under"),
            "negates".to_string(),
        ]
    }

    fn both_bindings(reactor: Reactor) -> (DerivationHost, String, String) {
        let mut host = DerivationHost::new(reactor);
        let a = host.install(spec("binding:avgRating", 10), avg_rating(), DERIVED_SEED);
        let b = host.install(show_spec(), avg_rating(), SHOW_SEED);
        (host, a, b)
    }

    fn third_party(pointers: Vec<Pointer>, ts: f64) -> Delta {
        let claims = Claims {
            timestamp: ts,
            valid_from: ts,
            valid_until: None,
            author: author_for_seed(OTHER_SEED).unwrap(),
            pointers,
        };
        sign_claims(&claims, OTHER_SEED).unwrap()
    }

    #[test]
    fn supersede_after_a_restart_negates_the_prior_verdict_once_and_a_bystander_supersedes_only_its_own_claim(
    ) {
        let (mut first, _, _) = both_bindings(new_reactor(&[MOVIE]));
        rate(&mut first, MOVIE, 1.0, 8.0);
        rate(&mut first, SHOW, 2.0, 4.0);
        let e1 = live(&first.reactor, "derived:avgRating", MOVIE, "movie")[0].clone();
        let f1 = live(&first.reactor, "derived:avgRating", SHOW, "show")[0].clone();
        let forged = third_party(
            vec![Pointer {
                role: vocab("derived.under"),
                target: entity("binding:avgRating", None),
            }],
            0.0,
        );
        let forged_id = forged.id.clone();
        assert_eq!(first.reactor.ingest(forged), IngestResult::Accepted);
        let (mut host, a, b) = both_bindings(first.reactor);
        rate(&mut host, MOVIE, 3.0, 9.0);
        rate(&mut host, SHOW, 4.0, 6.0);
        let r = &host.reactor;
        let negations = r.negations_of(&e1);
        assert_eq!(negations.len(), 1);
        let n = r.get(&negations[0]).unwrap();
        assert_eq!(n.claims.author, a);
        assert_eq!(roles(n), policy_roles());
        let verdicts = live(r, "derived:avgRating", MOVIE, "movie");
        assert_eq!(verdicts.len(), 1);
        assert_ne!(verdicts[0], e1);
        assert!(r
            .get(&verdicts[0])
            .unwrap()
            .claims
            .pointers
            .iter()
            .any(|p| p.role == "value"
                && matches!(p.target, Target::Primitive(Primitive::Num(v)) if v == 8.5)));
        let by: Vec<String> = r
            .negations_of(&f1)
            .iter()
            .map(|id| author_of(r, id))
            .collect();
        assert_eq!(by, vec![b]);
        let shows = live(r, "derived:avgRating", SHOW, "show");
        assert_eq!(shows.len(), 1);
        assert_ne!(shows[0], f1);
        assert!(r.negations_of(&forged_id).is_empty());
        for id in r.by_target("binding:show") {
            assert!(r.negations_of(&id).iter().all(|n| author_of(r, n) != a));
        }
    }

    #[test]
    fn supersede_the_policy_negation_after_a_restart_has_the_same_id_as_without_a_restart_in_ts_and_rust(
    ) {
        let mut host1 = DerivationHost::new(new_reactor(&[MOVIE]));
        host1.install(spec("binding:avgRating", 10), avg_rating(), DERIVED_SEED);
        host1.ingest(make_delta(rating_claim(1.0, "did:key:z0", 8.0), None).unwrap());
        let e1 = live(&host1.reactor, "derived:avgRating", MOVIE, "movie")[0].clone();
        let mut host2 = DerivationHost::new(host1.reactor);
        host2.install(spec("binding:avgRating", 10), avg_rating(), DERIVED_SEED);
        host2.ingest(make_delta(rating_claim(2.0, "did:key:z1", 9.0), None).unwrap());
        assert_eq!(
            host2.reactor.negations_of(&e1),
            vec![SUPERSEDE_NEGATION_ID.to_string()]
        );
    }

    #[test]
    fn keyed_after_a_restart_a_new_verdict_for_a_negates_only_a_prior_and_b_prior_stays_live() {
        let none = std::rc::Rc::new(std::cell::RefCell::new(None));
        let mut host1 = DerivationHost::new(new_reactor(&[A, B]));
        host1.install(kspec(), verdict_fn(none.clone()), DERIVED_SEED);
        rate(&mut host1, A, 1.0, 8.0);
        rate(&mut host1, B, 2.0, 9.0);
        let va1 = live(&host1.reactor, "derived:verdict", A, "movie")[0].clone();
        let vb1 = live(&host1.reactor, "derived:verdict", B, "movie")[0].clone();
        let mut host2 = DerivationHost::new(host1.reactor);
        let bot = host2.install(kspec(), verdict_fn(none), DERIVED_SEED);
        rate(&mut host2, A, 3.0, 6.0);
        let r = &host2.reactor;
        let negations = r.negations_of(&va1);
        assert_eq!(negations.len(), 1);
        let n = r.get(&negations[0]).unwrap();
        assert_eq!(n.claims.author, bot);
        assert_eq!(roles(n), policy_roles());
        let live_a = live(r, "derived:verdict", A, "movie");
        assert_eq!(live_a.len(), 1);
        assert_ne!(live_a[0], va1);
        assert_eq!(live(r, "derived:verdict", B, "movie"), vec![vb1.clone()]);
        assert!(r.negations_of(&vb1).is_empty());
    }

    #[test]
    fn install_on_a_second_host_writes_nothing_and_the_store_holds_the_same_6_test_deltas() {
        let reactor = new_reactor(&[MOVIE]);
        let base = reactor.len();
        let (mut first, _, _) = both_bindings(reactor);
        rate(&mut first, MOVIE, 1.0, 8.0);
        rate(&mut first, SHOW, 2.0, 4.0);
        assert_eq!(first.reactor.len(), base + 6);
        let (second, _, _) = both_bindings(first.reactor);
        assert_eq!(second.reactor.len(), base + 6);
    }

    #[test]
    fn supersede_after_a_restart_the_host_does_not_negate_again_a_negated_emission_nor_its_policy_negation(
    ) {
        let mut host1 = DerivationHost::new(new_reactor(&[MOVIE]));
        host1.install(spec("binding:avgRating", 10), avg_rating(), DERIVED_SEED);
        rate(&mut host1, MOVIE, 1.0, 8.0);
        let e1 = live(&host1.reactor, "derived:avgRating", MOVIE, "movie")[0].clone();
        rate(&mut host1, MOVIE, 2.0, 9.0);
        let e2 = live(&host1.reactor, "derived:avgRating", MOVIE, "movie")[0].clone();
        let n1 = host1.reactor.negations_of(&e1);
        assert_eq!(n1.len(), 1);
        let mut host2 = DerivationHost::new(host1.reactor);
        host2.install(spec("binding:avgRating", 10), avg_rating(), DERIVED_SEED);
        rate(&mut host2, MOVIE, 3.0, 7.0);
        rate(&mut host2, MOVIE, 4.0, 6.0);
        let r = &host2.reactor;
        assert_eq!(r.negations_of(&e1), n1);
        assert!(r.negations_of(&n1[0]).is_empty());
        assert_eq!(r.negations_of(&e2).len(), 1);
        assert_eq!(live(r, "derived:avgRating", MOVIE, "movie").len(), 1);
    }

    #[test]
    fn supersede_an_emission_that_a_third_party_negated_stays_in_the_record_with_and_without_a_restart(
    ) {
        for restart in [false, true] {
            let mut host = DerivationHost::new(new_reactor(&[MOVIE]));
            host.install(spec("binding:avgRating", 10), avg_rating(), DERIVED_SEED);
            rate(&mut host, MOVIE, 1.0, 8.0);
            let e1 = live(&host.reactor, "derived:avgRating", MOVIE, "movie")[0].clone();
            let third = third_party(vec![negates(&e1)], 2.0);
            let third_author = third.claims.author.clone();
            assert_eq!(host.reactor.ingest(third), IngestResult::Accepted);
            if restart {
                host = DerivationHost::new(host.reactor);
                host.install(spec("binding:avgRating", 10), avg_rating(), DERIVED_SEED);
            }
            rate(&mut host, MOVIE, 3.0, 9.0);
            let r = &host.reactor;
            let mut by: Vec<String> = r
                .negations_of(&e1)
                .iter()
                .map(|n| author_of(r, n))
                .collect();
            by.sort();
            let mut expected = vec![
                third_author,
                host.author_of("binding:avgRating").unwrap().to_string(),
            ];
            expected.sort();
            assert_eq!(by, expected, "restart: {restart}");
        }
    }

    #[test]
    fn keyed_a_function_emission_that_negates_another_subject_verdict_leaves_it_in_the_record_with_and_without_a_restart(
    ) {
        for restart in [false, true] {
            let strike = std::rc::Rc::new(std::cell::RefCell::new(None));
            let mut host = DerivationHost::new(new_reactor(&[A, B]));
            host.install(kspec(), verdict_fn(strike.clone()), DERIVED_SEED);
            rate(&mut host, A, 1.0, 8.0);
            let va1 = live(&host.reactor, "derived:verdict", A, "movie")[0].clone();
            *strike.borrow_mut() = Some(va1.clone());
            rate(&mut host, B, 2.0, 9.0);
            let vb1 = live(&host.reactor, "derived:verdict", B, "movie")[0].clone();
            assert_eq!(host.reactor.negations_of(&va1), vec![vb1.clone()]);
            if restart {
                host = DerivationHost::new(host.reactor);
                host.install(kspec(), verdict_fn(strike.clone()), DERIVED_SEED);
            }
            rate(&mut host, A, 3.0, 6.0);
            let r = &host.reactor;
            let negations = r.negations_of(&va1);
            assert_eq!(negations.len(), 2, "restart: {restart}");
            let policy: Vec<&String> = negations.iter().filter(|id| **id != vb1).collect();
            let last = r.get(policy[0]).unwrap().claims.pointers.last().unwrap();
            assert_eq!(last.role, "negates");
            assert_eq!(live(r, "derived:verdict", B, "movie"), vec![vb1]);
        }
    }

    fn unsigned(author: &str, pointers: Vec<Pointer>, ts: f64) -> Delta {
        let claims = Claims {
            timestamp: ts,
            valid_from: ts,
            valid_until: None,
            author: author.to_string(),
            pointers,
        };
        make_delta(claims, None).unwrap()
    }

    #[test]
    fn supersede_an_unsigned_delta_of_the_derived_author_ending_with_under_is_not_in_the_rebuilt_record(
    ) {
        let mut host1 = DerivationHost::new(new_reactor(&[MOVIE]));
        let a = host1.install(spec("binding:avgRating", 10), avg_rating(), DERIVED_SEED);
        rate(&mut host1, MOVIE, 1.0, 8.0);
        let e1 = live(&host1.reactor, "derived:avgRating", MOVIE, "movie")[0].clone();
        let forged = unsigned(
            &a,
            vec![Pointer {
                role: vocab("derived.under"),
                target: entity("binding:avgRating", None),
            }],
            0.0,
        );
        let forged_id = forged.id.clone();
        assert_eq!(host1.reactor.ingest(forged), IngestResult::Accepted);
        let mut host2 = DerivationHost::new(host1.reactor);
        host2.install(spec("binding:avgRating", 10), avg_rating(), DERIVED_SEED);
        rate(&mut host2, MOVIE, 2.0, 9.0);
        let r = &host2.reactor;
        assert!(r.negations_of(&forged_id).is_empty());
        let negations = r.negations_of(&e1);
        assert_eq!(negations.len(), 1);
        let n = r.get(&negations[0]).unwrap();
        assert_eq!(n.claims.author, a);
        assert_eq!(verify_delta(n), Verification::Verified);
        assert_eq!(roles(n), policy_roles());
    }

    #[test]
    fn supersede_an_unsigned_negation_of_the_derived_author_does_not_remove_the_prior_from_the_rebuilt_record(
    ) {
        let mut host1 = DerivationHost::new(new_reactor(&[MOVIE]));
        let a = host1.install(spec("binding:avgRating", 10), avg_rating(), DERIVED_SEED);
        rate(&mut host1, MOVIE, 1.0, 8.0);
        let e1 = live(&host1.reactor, "derived:avgRating", MOVIE, "movie")[0].clone();
        let forged = unsigned(&a, vec![negates(&e1)], 2.0);
        let forged_id = forged.id.clone();
        assert_eq!(host1.reactor.ingest(forged), IngestResult::Accepted);
        let mut host2 = DerivationHost::new(host1.reactor);
        host2.install(spec("binding:avgRating", 10), avg_rating(), DERIVED_SEED);
        rate(&mut host2, MOVIE, 3.0, 9.0);
        let r = &host2.reactor;
        let signed: Vec<String> = r
            .negations_of(&e1)
            .into_iter()
            .filter(|id| *id != forged_id)
            .collect();
        assert_eq!(signed.len(), 1);
        let n = r.get(&signed[0]).unwrap();
        assert_eq!(n.claims.author, a);
        assert_eq!(verify_delta(n), Verification::Verified);
        assert_eq!(n.claims.pointers.last().unwrap().role, "negates");
        let verdicts = live(r, "derived:avgRating", MOVIE, "movie");
        assert_eq!(verdicts.len(), 1);
        assert_ne!(verdicts[0], e1);
        assert!(r
            .get(&verdicts[0])
            .unwrap()
            .claims
            .pointers
            .iter()
            .any(|p| p.role == "value"
                && matches!(p.target, Target::Primitive(Primitive::Num(v)) if v == 8.5)));
    }
}

// --- several sources reach one binding through one composed HyperView (SPEC-7 §5) ---------------

mod composition {
    use super::*;
    use rhizomatic::hview::hview_canonical_hex;
    use rhizomatic::schema::{HyperSchema, SchemaRegistry};
    use rhizomatic::types::Delta;
    use std::cell::RefCell;
    use std::rc::Rc;

    const PAIR: &str = "pair:ab";
    const COMPOSED_FROM: &str =
        "1e204dea7a7e916a556455d702a65117c4adcc06345528a8410eaadec765bda93c1d";

    fn role(suffix: &str) -> String {
        format!(
            "{}.derived.{suffix}",
            rhizomatic::schema_deltas::VOCAB_PREFIX
        )
    }

    fn group_at_root() -> serde_json::Value {
        json!({
            "op": "group",
            "key": "byTargetContext",
            "in": {
                "op": "select",
                "pred": { "hasPointer": { "targetEntity": { "var": "root" } } },
                "in": { "op": "mask", "policy": "drop", "in": "input" }
            }
        })
    }

    fn registry() -> SchemaRegistry {
        SchemaRegistry::build(
            vec![HyperSchema {
                name: "Sensor".to_string(),
                alg: 1,
                body: parse_term(&group_at_root()).unwrap(),
            }],
            vec![],
        )
        .unwrap()
    }

    fn pair_body() -> rhizomatic::eval::Term {
        parse_term(&json!({
            "op": "expand",
            "role": { "exact": "member" },
            "schema": "Sensor",
            "in": group_at_root()
        }))
        .unwrap()
    }

    fn sum_spec() -> BindingSpec {
        BindingSpec {
            name: "binding:sum".to_string(),
            fn_id: "fn:sum".to_string(),
            materialization: "pair".to_string(),
            pure: true,
            budget: 10,
            emit: Emit::Supersede,
        }
    }

    fn readings_of(view: &HView) -> Vec<f64> {
        let mut out = Vec::new();
        for entry in view.props.get("members").into_iter().flatten() {
            let Some(at) = entry
                .delta
                .claims
                .pointers
                .iter()
                .position(|p| p.role == "member")
            else {
                continue;
            };
            let Some(child) = entry.expanded.get(&at) else {
                continue;
            };
            for r in child.props.get("reading").into_iter().flatten() {
                for p in &r.delta.claims.pointers {
                    if let (true, Target::Primitive(Primitive::Num(n))) =
                        (p.role == "value", &p.target)
                    {
                        out.push(*n);
                    }
                }
            }
        }
        out.sort_by(|a, b| a.partial_cmp(b).unwrap());
        out
    }

    fn sum_at(subject: fn(&str) -> String) -> DerivedFn {
        Box::new(move |view: &HView, root: &str| {
            let values = readings_of(view);
            if values.is_empty() {
                return Vec::new();
            }
            vec![vec![
                Pointer {
                    role: "subject".to_string(),
                    target: Target::Entity(EntityRef {
                        id: subject(root),
                        context: Some("derived:sum".to_string()),
                    }),
                },
                Pointer {
                    role: "value".to_string(),
                    target: Target::Primitive(Primitive::Num(values.iter().sum())),
                },
            ]]
        })
    }

    fn sum() -> DerivedFn {
        sum_at(|root| root.to_string())
    }

    fn elsewhere() -> DerivedFn {
        sum_at(|_| "total:ab".to_string())
    }

    fn plus_one(f: DerivedFn) -> DerivedFn {
        Box::new(move |view: &HView, root: &str| {
            f(view, root)
                .into_iter()
                .map(|pointers| {
                    pointers
                        .into_iter()
                        .map(|mut p| {
                            if let (true, Target::Primitive(Primitive::Num(n))) =
                                (p.role == "value", &p.target)
                            {
                                p.target = Target::Primitive(Primitive::Num(n + 1.0));
                            }
                            p
                        })
                        .collect()
                })
                .collect()
        })
    }

    /// Each member entry: (member id, expanded child id, the child's sorted readings).
    fn children(view: &HView) -> Vec<(String, Option<String>, Vec<f64>)> {
        let mut out: Vec<(String, Option<String>, Vec<f64>)> = view
            .props
            .get("members")
            .into_iter()
            .flatten()
            .map(|entry| {
                let at = entry
                    .delta
                    .claims
                    .pointers
                    .iter()
                    .position(|p| p.role == "member")
                    .unwrap();
                let member = match &entry.delta.claims.pointers[at].target {
                    Target::Entity(e) => e.id.clone(),
                    _ => String::new(),
                };
                let child = entry.expanded.get(&at);
                let mut readings: Vec<f64> = child
                    .and_then(|c| c.props.get("reading"))
                    .into_iter()
                    .flatten()
                    .flat_map(|r| r.delta.claims.pointers.iter())
                    .filter_map(|p| match &p.target {
                        Target::Primitive(Primitive::Num(n)) if p.role == "value" => Some(*n),
                        _ => None,
                    })
                    .collect();
                readings.sort_by(|a, b| a.partial_cmp(b).unwrap());
                (member, child.map(|c| c.id.clone()), readings)
            })
            .collect();
        out.sort_by(|a, b| a.0.cmp(&b.0));
        out
    }

    fn child(member: &str, readings: &[f64]) -> (String, Option<String>, Vec<f64>) {
        (
            member.to_string(),
            Some(member.to_string()),
            readings.to_vec(),
        )
    }

    fn entity(role: &str, id: &str, context: &str) -> Pointer {
        Pointer {
            role: role.to_string(),
            target: Target::Entity(EntityRef {
                id: id.to_string(),
                context: Some(context.to_string()),
            }),
        }
    }

    fn reading(ts: f64, sensor: &str, value: f64) -> Delta {
        let claims = Claims {
            timestamp: ts,
            valid_from: ts,
            valid_until: None,
            author: "did:key:zSensor".to_string(),
            pointers: vec![
                entity("subject", sensor, "reading"),
                Pointer {
                    role: "value".to_string(),
                    target: Target::Primitive(Primitive::Num(value)),
                },
            ],
        };
        make_delta(claims, None).unwrap()
    }

    fn member(ts: f64, sensor: &str) -> Delta {
        let claims = Claims {
            timestamp: ts,
            valid_from: ts,
            valid_until: None,
            author: "did:key:zOwner".to_string(),
            pointers: vec![
                entity("pair", PAIR, "members"),
                entity("member", sensor, "pairs"),
            ],
        };
        make_delta(claims, None).unwrap()
    }

    fn value_of(d: &Delta) -> f64 {
        d.claims
            .pointers
            .iter()
            .find_map(|p| match &p.target {
                Target::Primitive(Primitive::Num(n)) if p.role == "value" => Some(*n),
                _ => None,
            })
            .unwrap()
    }

    struct Composed {
        host: DerivationHost,
        author: String,
        seen: Rc<RefCell<Vec<HView>>>,
    }

    impl Composed {
        fn new(f: DerivedFn) -> Self {
            let mut reactor = Reactor::new();
            reactor
                .register("pair", pair_body(), &[PAIR.to_string()], Some(registry()))
                .unwrap();
            let mut host = DerivationHost::new(reactor);
            let seen = Rc::new(RefCell::new(Vec::<HView>::new()));
            let seen_in = seen.clone();
            let author = host.install(
                sum_spec(),
                Box::new(move |v: &HView, r: &str| {
                    seen_in.borrow_mut().push(v.clone());
                    f(v, r)
                }),
                DERIVED_SEED,
            );
            for d in [
                reading(1.0, "sensor:a", 2.0),
                reading(2.0, "sensor:b", 3.0),
                member(3.0, "sensor:a"),
                member(4.0, "sensor:b"),
            ] {
                host.ingest(d);
            }
            Composed { host, author, seen }
        }

        fn last_seen(&self) -> HView {
            self.seen.borrow().last().unwrap().clone()
        }

        fn calls(&self) -> usize {
            self.seen.borrow().len()
        }

        fn written(&self, last: &str) -> Vec<Delta> {
            let r = &self.host.reactor;
            r.by_target("binding:sum")
                .iter()
                .map(|id| r.get(id).unwrap().clone())
                .filter(|d| {
                    d.claims.author == self.author && d.claims.pointers.last().unwrap().role == last
                })
                .collect()
        }

        fn live(&self) -> Vec<Delta> {
            let view = self.host.reactor.materialized_view("pair", PAIR).unwrap();
            view.props
                .get("derived:sum")
                .into_iter()
                .flatten()
                .map(|e| e.delta.clone())
                .collect()
        }
    }

    fn sorted_values(ds: &[Delta]) -> Vec<f64> {
        let mut v: Vec<f64> = ds.iter().map(value_of).collect();
        v.sort_by(|a, b| a.partial_cmp(b).unwrap());
        v
    }

    #[test]
    fn the_function_reads_both_nested_child_views_of_the_composed_root_and_files_their_sum_at_the_root(
    ) {
        let c = Composed::new(sum());
        assert_eq!(c.last_seen().id, PAIR);
        assert_eq!(
            children(&c.last_seen()),
            vec![child("sensor:a", &[2.0]), child("sensor:b", &[3.0])]
        );
        assert_eq!(sorted_values(&c.written(&role("under"))), vec![2.0, 5.0]);
        assert_eq!(c.written("negates").len(), 1);
        let live = c.live();
        assert_eq!(live.len(), 1);
        assert_eq!(value_of(&live[0]), 5.0);
    }

    #[test]
    fn a_reading_that_points_only_at_a_composed_child_changes_the_composed_view_and_the_binding_negates_its_prior_once(
    ) {
        let mut c = Composed::new(sum());
        let prior = c.live().remove(0);
        let calls = c.calls();
        c.host.ingest(reading(5.0, "sensor:a", 10.0));
        assert_eq!(c.calls(), calls + 1);
        assert_eq!(
            children(&c.last_seen()),
            vec![child("sensor:a", &[2.0, 10.0]), child("sensor:b", &[3.0])]
        );
        let live = c.live();
        assert_eq!(live.len(), 1);
        assert_eq!(value_of(&live[0]), 15.0);
        let negations = c.host.reactor.negations_of(&prior.id);
        assert_eq!(negations.len(), 1);
        let negation = c.host.reactor.get(&negations[0]).unwrap();
        assert_eq!(negation.claims.author, c.author);
        assert_eq!(negation.claims.pointers.last().unwrap().role, "negates");
        assert_eq!(
            sorted_values(&c.written(&role("under"))),
            vec![2.0, 5.0, 15.0]
        );
    }

    #[test]
    fn the_receipt_replays_against_the_composed_view_a_wrong_sum_does_not_replay_and_a_new_reading_in_one_child_changes_derived_from(
    ) {
        let mut c = Composed::new(elsewhere());
        let s = sum_spec();
        let f = elsewhere();
        let emitted = |c: &Composed, value: f64| {
            c.written(&role("under"))
                .into_iter()
                .find(|d| value_of(d) == value)
                .unwrap()
        };
        let first = emitted(&c, 5.0);
        let view = c.last_seen();
        let hex = hview_canonical_hex(&view);
        assert_eq!(from_of(&first), hash_of(&view));
        assert!(verify_pure_derivation(&first, &s, &f, &view, PAIR, &hex));
        let wrong = plus_one(elsewhere());
        assert!(!verify_pure_derivation(
            &first, &s, &wrong, &view, PAIR, &hex
        ));
        c.host.ingest(reading(5.0, "sensor:b", 10.0));
        let after = c.last_seen();
        assert_eq!(
            children(&after),
            vec![child("sensor:a", &[2.0]), child("sensor:b", &[3.0, 10.0])]
        );
        let second = emitted(&c, 15.0);
        assert_ne!(from_of(&second), from_of(&first));
        assert_eq!(from_of(&second), hash_of(&after));
        let after_hex = hview_canonical_hex(&after);
        assert!(verify_pure_derivation(
            &second, &s, &f, &after, PAIR, &after_hex
        ));
        assert!(!verify_pure_derivation(
            &first, &s, &f, &after, PAIR, &after_hex
        ));
    }

    #[test]
    fn a_reading_for_a_sensor_that_the_pair_does_not_compose_refreshes_nothing_and_writes_no_delta_from_the_binding(
    ) {
        let mut c = Composed::new(sum());
        let calls = c.calls();
        let size = c.host.reactor.len();
        let evals = c.host.reactor.eval_count_of("pair");
        let before = c.written(&role("under")).len() + c.written("negates").len();
        c.host.ingest(reading(5.0, "sensor:z", 100.0));
        assert!(c.host.reactor.changes_from_last_ingest().is_empty());
        assert_eq!(c.host.reactor.eval_count_of("pair"), evals);
        assert_eq!(c.calls(), calls);
        assert_eq!(c.host.reactor.len(), size + 1);
        assert_eq!(
            c.written(&role("under")).len() + c.written("negates").len(),
            before
        );
        assert_eq!(value_of(&c.live()[0]), 5.0);
    }

    /// [gap: verify_pure_derivation does not compare its root argument with the view id]
    #[test]
    fn provenance_holds_no_dedicated_root_pointer_on_an_emission_and_on_a_policy_negation_from_the_same_trigger_gap_verify_ignores_root_vs_view_id(
    ) {
        let c = Composed::new(elsewhere());
        let view = c.last_seen();
        let provenance = vec![
            Target::Entity(EntityRef {
                id: "fn:sum".to_string(),
                context: None,
            }),
            Target::Primitive(Primitive::Str(hash_of(&view))),
            Target::Entity(EntityRef {
                id: "binding:sum".to_string(),
                context: None,
            }),
        ];
        let names_pair = |d: &Delta| {
            d.claims
                .pointers
                .iter()
                .any(|p| matches!(&p.target, Target::Entity(e) if e.id == PAIR))
        };
        let targets = |ps: &[Pointer]| ps.iter().map(|p| p.target.clone()).collect::<Vec<_>>();
        let emitted = c
            .written(&role("under"))
            .into_iter()
            .find(|d| value_of(d) == 5.0)
            .unwrap();
        let n = emitted.claims.pointers.len();
        assert!(!names_pair(&emitted));
        assert_eq!(targets(&emitted.claims.pointers[n - 3..]), provenance);
        let negations = c.written("negates");
        assert_eq!(negations.len(), 1);
        let negation = &negations[0];
        assert!(!names_pair(negation));
        assert_eq!(negation.claims.pointers.len(), 4);
        assert_eq!(targets(&negation.claims.pointers[..3]), provenance);
        let hex = hview_canonical_hex(&view);
        assert_eq!(view.id, PAIR);
        assert!(hex.contains(&hex::encode(PAIR)));
        let s = sum_spec();
        let f = elsewhere();
        assert!(verify_pure_derivation(&emitted, &s, &f, &view, PAIR, &hex));
        assert!(verify_pure_derivation(
            &emitted, &s, &f, &view, "sensor:z", &hex
        ));
    }

    #[test]
    fn derived_from_for_the_composed_fixture_view_is_the_same_literal_in_ts_and_rust() {
        let c = Composed::new(sum());
        let live = c.live().remove(0);
        assert_eq!(from_of(&live), hash_of(&c.last_seen()));
        assert_eq!(from_of(&live), COMPOSED_FROM);
    }
}
