//! Fixture gate for frozen SPEC-14 vectors. Semantic authority assertions join this file
//! with the principal reader; this already pins signed bytes and every case reference.

use std::collections::{BTreeMap, BTreeSet};

use rhizomatic::delta::compute_id;
use rhizomatic::eval::{eval_term_at, result_canonical_hex, EvalResult, GroupKey, SchemaRef, Term};
use rhizomatic::json_profile::parse_claims;
use rhizomatic::pred::{PrincipalPolicy, PrincipalPolicyKind};
use rhizomatic::principal::{
    associated_keys, authors_for_principal, eval_principal_term, principal_resolver,
    principal_resolver_for_reactor, register_principal_materialization, resolve_principal,
    PrincipalReadOptions, PrincipalSuppression, ScopePolicy,
};
use rhizomatic::reactor::{IngestResult, Reactor};
use rhizomatic::schema::{HyperSchema, SchemaRegistry};
use rhizomatic::set::{DeltaSet, DeltaSource};
use rhizomatic::sign::{
    author_for_seed, sign_claims, verify_canonical_delta, verify_delta, Verification,
};
use rhizomatic::term_io::{term_hash, term_to_json};
use rhizomatic::term_json::parse_term;
use rhizomatic::types::{Claims, Delta, EntityRef, Pointer, Primitive, Target};
use serde_json::Value;

fn vector() -> Value {
    let path = format!(
        "{}/../../vectors/principal/evidence.json",
        env!("CARGO_MANIFEST_DIR")
    );
    serde_json::from_str(&std::fs::read_to_string(path).expect("read vector")).unwrap()
}

fn fixtures(v: &Value) -> BTreeMap<String, Delta> {
    v["deltas"]
        .as_array()
        .unwrap()
        .iter()
        .map(|entry| {
            let name = entry["name"].as_str().unwrap().to_string();
            let delta = Delta {
                id: entry["id"].as_str().unwrap().to_string(),
                claims: parse_claims(&entry["claims"]).unwrap(),
                sig: entry["sig"].as_str().map(str::to_string),
            };
            (name, delta)
        })
        .collect()
}

/// A reactor refuses a signature or an author key that is not lowercase hex (SPEC-4 §2).
fn refused_at_ingest(delta: &Delta) -> bool {
    delta.sig.is_some() && verify_canonical_delta(delta) != Verification::Verified
}

/// A delta source over rows that are already held. It checks no signature, as the rows of an old
/// journal are not checked again (SPEC-1 ERRATA D19). A reactor refuses such a row at ingest, so
/// only a source like this one shows what a principal read does with it (SPEC-14 ERRATA P2).
struct HeldRows(BTreeMap<String, Delta>);

impl HeldRows {
    /// The members of a case, or `None` when two members have one id.
    fn of(case: &Value, named: &BTreeMap<String, Delta>) -> Option<Self> {
        let members = case["members"].as_array().unwrap();
        let rows: BTreeMap<String, Delta> = members
            .iter()
            .map(|name| named[name.as_str().unwrap()].clone())
            .map(|row| (row.id.clone(), row))
            .collect();
        (rows.len() == members.len()).then_some(Self(rows))
    }

    fn pointing(&self, matches: impl Fn(&Pointer) -> bool) -> Vec<String> {
        self.0
            .values()
            .filter(|row| row.claims.pointers.iter().any(&matches))
            .map(|row| row.id.clone())
            .collect()
    }
}

impl DeltaSource for HeldRows {
    fn get(&self, id: &str) -> Option<&Delta> {
        self.0.get(id)
    }
    fn targets(&self, entity: &str) -> Vec<String> {
        self.pointing(|p| matches!(&p.target, Target::Entity(e) if e.id == entity))
    }
    fn negators(&self, id: &str) -> Vec<String> {
        self.pointing(|p| {
            p.role == "negates" && matches!(&p.target, Target::Delta(d) if d.delta == id)
        })
    }
}

/// The sources that each case runs over: a reactor in each ingest order, and the held rows. The
/// held rows show the read's own rule: it ignores a row that an old journal holds.
fn case_sources(case: &Value, named: &BTreeMap<String, Delta>) -> Vec<Box<dyn DeltaSource>> {
    let mut sources: Vec<Box<dyn DeltaSource>> = Vec::new();
    for reverse in [false, true] {
        sources.push(Box::new(case_reactor(case, named, reverse)));
    }
    if let Some(rows) = HeldRows::of(case, named) {
        sources.push(Box::new(rows));
    }
    sources
}

fn case_reactor(case: &Value, named: &BTreeMap<String, Delta>, reverse: bool) -> Reactor {
    let members = case["members"].as_array().unwrap();
    let mut reactor = Reactor::new();
    let mut names: Vec<&str> = members
        .iter()
        .map(|member| member.as_str().unwrap())
        .collect();
    if reverse {
        names.reverse();
    }
    for name in names {
        let delta = named.get(name).expect("known fixture");
        let answer = reactor.ingest(delta.clone());
        assert_eq!(
            answer == IngestResult::Accepted,
            !refused_at_ingest(delta),
            "case {}: {name}: {answer:?}",
            case["name"]
        );
    }
    reactor
}

#[test]
fn principal_authority_decisions_are_order_independent() {
    let v = vector();
    let named = fixtures(&v);
    let keys = v["keys"].as_object().unwrap();
    for case in v["cases"].as_array().unwrap() {
        let name = case["name"].as_str().unwrap();
        let root_alias = case["root"]
            .as_str()
            .unwrap_or(v["defaults"]["root"].as_str().unwrap());
        let root = keys[root_alias].as_str().unwrap();
        let key = keys[case["key"].as_str().unwrap()].as_str().unwrap();
        let policy_name = case["scopePolicy"]
            .as_str()
            .unwrap_or(v["defaults"]["scopePolicy"].as_str().unwrap());
        let suppression_name = case["suppression"]
            .as_str()
            .unwrap_or(v["defaults"]["suppression"].as_str().unwrap());
        let options = PrincipalReadOptions {
            at: case["at"].as_f64().unwrap(),
            now: case["now"]
                .as_f64()
                .unwrap_or(v["defaults"]["now"].as_f64().unwrap()),
            scope: case["scope"].as_str().unwrap().to_string(),
            scope_policy: match policy_name {
                "exact" => ScopePolicy::Exact,
                "prefix" => ScopePolicy::Prefix,
                _ => panic!("unknown scope policy in {name}"),
            },
            suppression: match suppression_name {
                "sameAuthor" => PrincipalSuppression::SameAuthor,
                "rootOrSameAuthor" => PrincipalSuppression::RootOrSameAuthor,
                _ => panic!("unknown suppression in {name}"),
            },
        };
        let expected = &case["expected"];
        let mut expected_authors: Vec<String> = expected["authors"]
            .as_array()
            .unwrap()
            .iter()
            .map(|alias| keys[alias.as_str().unwrap()].as_str().unwrap().to_string())
            .collect();
        expected_authors.sort();
        let expected_paths: Option<Vec<Vec<String>>> =
            expected["authorityPaths"].as_array().map(|paths| {
                paths
                    .iter()
                    .map(|path| {
                        path.as_array()
                            .unwrap()
                            .iter()
                            .map(|member| named[member.as_str().unwrap()].id.clone())
                            .collect()
                    })
                    .collect()
            });
        for source in case_sources(case, &named) {
            let source = source.as_ref();
            let result = resolve_principal(source, root, key, &options).unwrap();
            if let Some(paths) = &expected_paths {
                assert_eq!(&result.authority_paths, paths, "{name}");
            }
            assert_eq!(
                result.grade.as_str(),
                expected["grade"].as_str().unwrap(),
                "{name}"
            );
            assert_eq!(
                result.authorized,
                expected["authorized"].as_bool().unwrap(),
                "{name}"
            );
            assert_eq!(
                result.delegable,
                expected["delegable"].as_bool().unwrap(),
                "{name}"
            );
            assert_eq!(result.authors, expected_authors, "{name}");
            assert_eq!(
                authors_for_principal(source, root, &options).unwrap(),
                expected_authors,
                "{name}"
            );
        }
    }
}

#[test]
fn principal_history_keeps_negated_associations() {
    let v = vector();
    let named = fixtures(&v);
    let keys = v["keys"].as_object().unwrap();
    let root = keys[v["defaults"]["root"].as_str().unwrap()]
        .as_str()
        .unwrap();
    for case in v["history"].as_array().unwrap() {
        let name = case["name"].as_str().unwrap();
        let expected: Vec<(String, Vec<String>, bool)> = case["expected"]
            .as_array()
            .unwrap()
            .iter()
            .map(|row| {
                (
                    keys[row["key"].as_str().unwrap()]
                        .as_str()
                        .unwrap()
                        .to_string(),
                    row["via"]
                        .as_array()
                        .unwrap()
                        .iter()
                        .map(|alias| named[alias.as_str().unwrap()].id.clone())
                        .collect(),
                    row["negated"].as_bool().unwrap(),
                )
            })
            .collect();
        for source in case_sources(case, &named) {
            let source = source.as_ref();
            let rows = associated_keys(
                source,
                root,
                case["now"].as_f64().unwrap(),
                PrincipalSuppression::SameAuthor,
            )
            .unwrap();
            let actual: Vec<(String, Vec<String>, bool)> = rows
                .iter()
                .map(|row| (row.key.clone(), row.via.clone(), row.negated))
                .collect();
            assert_eq!(actual, expected, "{name}");
            for row in rows {
                assert_eq!(row.intervals.len(), row.via.len(), "{name}");
                for (interval, id) in row.intervals.iter().zip(&row.via) {
                    let claims = &source.get(id).unwrap().claims;
                    assert_eq!(interval.valid_from, claims.valid_from, "{name}");
                    assert_eq!(interval.valid_until, claims.valid_until, "{name}");
                }
            }
        }
    }
}

#[test]
#[allow(deprecated)] // the deprecated whole-set reactor methods are this test's oracle or subject
fn principal_predicates_lower_through_an_explicit_resolver() {
    let v = vector();
    let named = fixtures(&v);
    for case in v["predicates"].as_array().unwrap() {
        let name = case["name"].as_str().unwrap();
        let term = parse_term(&case["term"]).unwrap();
        assert_eq!(term_to_json(&term), case["term"], "{name}");
        for reverse in [false, true] {
            let reactor = case_reactor(case, &named, reverse);
            let input = reactor.snapshot();
            let now = case["now"].as_f64().unwrap();
            if case["missingResolverMustThrow"].as_bool().unwrap() {
                let error = eval_term_at(&term, &input, now, None, None, None).unwrap_err();
                assert!(error.contains("principal resolver"), "{name}: {error}");
            }
            let result = eval_principal_term(
                &term,
                &input,
                now,
                &principal_resolver(PrincipalSuppression::SameAuthor),
                None,
                None,
                None,
            )
            .unwrap();
            let EvalResult::DSet { set, .. } = result else {
                panic!("{name}: principal predicate must select a delta set");
            };
            let mut expected: Vec<&str> = case["expected"]
                .as_array()
                .unwrap()
                .iter()
                .map(|alias| named[alias.as_str().unwrap()].id.as_str())
                .collect();
            expected.sort();
            assert_eq!(set.ids(), expected, "{name}");
        }
    }
}

/// Such a set comes from a journal that took the row before a gate refused it. The row does not
/// count, and it does not make the read fail (SPEC-14 ERRATA P2).
#[test]
fn the_resolver_answers_over_a_set_that_holds_a_row_in_another_spelling() {
    let v = vector();
    let named = fixtures(&v);
    let root = v["keys"][v["defaults"]["root"].as_str().unwrap()]
        .as_str()
        .unwrap();
    let authors = |names: &[&str], scope: &str, at: f64| {
        let set = DeltaSet::from_deltas(names.iter().map(|name| named[*name].clone())).unwrap();
        let policy = PrincipalPolicy {
            kind: PrincipalPolicyKind::Prefix,
            scope: scope.to_string(),
        };
        let resolver = principal_resolver(PrincipalSuppression::RootOrSameAuthor);
        resolver(&set, root, &policy, at).unwrap()
    };
    assert_eq!(
        authors(&["userDelegationUppercaseSig", "dataRoot"], "ada", 1.0),
        [root]
    );
    let mut expected = [
        root,
        v["keys"]["userKey"].as_str().unwrap(),
        v["keys"]["connection"].as_str().unwrap(),
    ];
    expected.sort();
    assert_eq!(
        authors(
            &[
                "userDelegation",
                "connectionDelegation",
                "negateConnectionByRootUppercaseSig",
            ],
            "ada:journal",
            12.0,
        ),
        expected
    );
}

#[test]
fn principal_fixture_ids_signatures_and_references() {
    let v = vector();
    let mut named = BTreeMap::<String, Delta>::new();
    let mut invalid_spellings = 0;
    for entry in v["deltas"].as_array().unwrap() {
        let name = entry["name"].as_str().unwrap();
        let claims = parse_claims(&entry["claims"]).unwrap();
        let id = entry["id"].as_str().unwrap();
        assert_eq!(compute_id(&claims).unwrap(), id, "fixture {name}");
        let sig = entry["sig"].as_str().map(str::to_string);
        let delta = Delta {
            id: id.to_string(),
            claims,
            sig: sig.clone(),
        };
        let invalid = match entry["verdict"].as_str() {
            None => false,
            Some("invalid") => true,
            Some(other) => panic!("fixture {name}: unknown verdict {other}"),
        };
        assert_eq!(
            verify_canonical_delta(&delta),
            if invalid {
                Verification::Invalid
            } else if sig.is_some() {
                Verification::Verified
            } else {
                Verification::Unsigned
            },
            "fixture {name}"
        );
        // Only the spelling of a delta with verdict "invalid" is wrong (SPEC-1 ERRATA D19): the
        // legacy verifier, which decodes either case, accepts its bytes.
        if invalid {
            assert_eq!(
                verify_delta(&delta),
                Verification::Verified,
                "fixture {name}"
            );
            invalid_spellings += 1;
        }
        assert!(named.insert(name.to_string(), delta).is_none());
    }
    assert_eq!(invalid_spellings, 6);

    let keys = v["keys"].as_object().unwrap();
    let mut case_names = BTreeSet::new();
    for group in ["cases", "history", "predicates"] {
        for case in v[group].as_array().unwrap() {
            let name = case["name"].as_str().unwrap();
            assert!(case_names.insert(name), "duplicate case {name}");
            let members = case["members"].as_array().unwrap();
            let mut member_names = BTreeSet::new();
            let mut ordered = Vec::new();
            for member in members {
                let member_name = member.as_str().unwrap();
                assert!(
                    member_names.insert(member_name),
                    "duplicate member in {name}"
                );
                ordered.push(named.get(member_name).expect("known member").clone());
            }
            for reverse in [false, true] {
                let mut reactor = Reactor::new();
                let source: Vec<Delta> = if reverse {
                    ordered.iter().rev().cloned().collect()
                } else {
                    ordered.clone()
                };
                let mut refused = 0;
                for delta in source {
                    let wanted = !refused_at_ingest(&delta);
                    refused += usize::from(!wanted);
                    let accepted = reactor.ingest(delta) == IngestResult::Accepted;
                    assert_eq!(accepted, wanted, "case {name}");
                }
                assert_eq!(reactor.len(), members.len() - refused, "case {name}");
            }
            if group == "cases" {
                assert!(case["at"].as_f64().unwrap().is_finite());
                if let Some(now) = case["now"].as_f64() {
                    assert!(now.is_finite());
                }
                assert!(keys.contains_key(case["key"].as_str().unwrap()));
                if let Some(root) = case["root"].as_str() {
                    assert!(keys.contains_key(root));
                }
                for alias in case["expected"]["authors"].as_array().unwrap() {
                    assert!(keys.contains_key(alias.as_str().unwrap()));
                }
            }
            if group == "history" {
                for row in case["expected"].as_array().unwrap() {
                    assert!(keys.contains_key(row["key"].as_str().unwrap()));
                    for edge in row["via"].as_array().unwrap() {
                        assert!(named.contains_key(edge.as_str().unwrap()));
                    }
                }
            }
            if group == "predicates" {
                assert!(case["term"].is_object());
                for expected in case["expected"].as_array().unwrap() {
                    assert!(named.contains_key(expected.as_str().unwrap()));
                }
            }
        }
    }
}

#[test]
#[allow(deprecated)] // the deprecated whole-set reactor methods are this test's oracle or subject
fn principal_materialization_refreshes_on_ingest_and_validity_boundary() {
    let v = vector();
    let named = fixtures(&v);
    let root = v["keys"][v["defaults"]["root"].as_str().unwrap()]
        .as_str()
        .unwrap()
        .to_string();
    let selected = parse_term(&v["predicates"][0]["term"]).unwrap();
    let term = Term::Group {
        key: GroupKey::ByRole,
        of: Box::new(selected),
    };
    let expected_hex = |reactor: &Reactor, now: f64| {
        result_canonical_hex(
            &eval_principal_term(
                &term,
                &reactor.snapshot(),
                now,
                &principal_resolver(PrincipalSuppression::SameAuthor),
                Some(&root),
                None,
                None,
            )
            .unwrap(),
        )
    };

    let mut timed = Reactor::new();
    for name in ["userDelegation", "connectionDelegation", "dataConnection"] {
        assert_eq!(timed.ingest(named[name].clone()), IngestResult::Accepted);
    }
    register_principal_materialization(
        &mut timed,
        "member",
        term.clone(),
        std::slice::from_ref(&root),
        4.0,
        principal_resolver(PrincipalSuppression::SameAuthor),
        None,
    )
    .unwrap();
    let before = timed.materialized_hex("member", &root).unwrap().to_string();
    assert_eq!(before, expected_hex(&timed, 4.0));
    timed.advance_time(5.0).unwrap();
    assert_eq!(
        timed.materialized_hex("member", &root).unwrap(),
        expected_hex(&timed, 5.0)
    );
    assert_ne!(timed.materialized_hex("member", &root).unwrap(), before);

    let mut arriving = Reactor::new();
    for name in ["userDelegation", "dataConnection"] {
        assert_eq!(arriving.ingest(named[name].clone()), IngestResult::Accepted);
    }
    register_principal_materialization(
        &mut arriving,
        "member",
        term.clone(),
        std::slice::from_ref(&root),
        6.0,
        principal_resolver(PrincipalSuppression::SameAuthor),
        None,
    )
    .unwrap();
    let before_arrival = arriving
        .materialized_hex("member", &root)
        .unwrap()
        .to_string();
    assert_eq!(before_arrival, expected_hex(&arriving, 6.0));
    assert_eq!(
        arriving.ingest(named["connectionDelegation"].clone()),
        IngestResult::Accepted
    );
    assert_eq!(
        arriving.materialized_hex("member", &root).unwrap(),
        expected_hex(&arriving, 6.0)
    );
    assert_ne!(
        arriving.materialized_hex("member", &root).unwrap(),
        before_arrival
    );
}

#[test]
#[allow(deprecated)] // the deprecated whole-set reactor methods are this test's oracle or subject
fn principal_predicate_lowers_in_named_and_pinned_hyperschemas() {
    let v = vector();
    let named = fixtures(&v);
    let root = v["keys"][v["defaults"]["root"].as_str().unwrap()]
        .as_str()
        .unwrap()
        .to_string();
    let body = Term::Group {
        key: GroupKey::ByRole,
        of: Box::new(parse_term(&v["predicates"][0]["term"]).unwrap()),
    };
    let registry = SchemaRegistry::build(
        vec![HyperSchema {
            name: "principal-members".to_string(),
            alg: 2,
            body: body.clone(),
        }],
        vec![],
    )
    .unwrap();
    let mut reactor = Reactor::new();
    for name in ["userDelegation", "connectionDelegation", "dataConnection"] {
        assert_eq!(reactor.ingest(named[name].clone()), IngestResult::Accepted);
    }
    let input = reactor.snapshot();
    let resolver = principal_resolver(PrincipalSuppression::SameAuthor);
    let expected = result_canonical_hex(
        &eval_principal_term(&body, &input, 6.0, &resolver, Some(&root), None, None).unwrap(),
    );
    for reference in [
        SchemaRef::Name("principal-members".to_string()),
        SchemaRef::Pinned(term_hash(&body).unwrap()),
    ] {
        let fix = Term::Fix {
            schema: reference,
            entity: root.clone(),
            bindings: None,
        };
        let actual =
            eval_principal_term(&fix, &input, 6.0, &resolver, None, Some(&registry), None).unwrap();
        assert_eq!(result_canonical_hex(&actual), expected);
    }

    let fix = Term::Fix {
        schema: SchemaRef::Name("principal-members".to_string()),
        entity: root.clone(),
        bindings: None,
    };
    register_principal_materialization(
        &mut reactor,
        "principal-members",
        fix,
        std::slice::from_ref(&root),
        4.0,
        principal_resolver(PrincipalSuppression::SameAuthor),
        Some(registry),
    )
    .unwrap();
    let before = reactor
        .materialized_hex("principal-members", &root)
        .unwrap()
        .to_string();
    assert_ne!(before, expected);
    reactor.advance_time(5.0).unwrap();
    assert_eq!(
        reactor.materialized_hex("principal-members", &root),
        Some(expected.as_str())
    );
}

#[test]
#[allow(deprecated)] // the deprecated whole-set reactor methods are this test's oracle or subject
fn indexed_principal_resolver_requires_the_reactors_exact_current_input() {
    let v = vector();
    let named = fixtures(&v);
    let mut reactor = Reactor::new();
    for name in ["userDelegation", "connectionDelegation", "dataConnection"] {
        assert_eq!(reactor.ingest(named[name].clone()), IngestResult::Accepted);
    }
    let term = parse_term(&v["predicates"][0]["term"]).unwrap();
    let old_input = reactor.snapshot();
    let fast = principal_resolver_for_reactor(&reactor, PrincipalSuppression::RootOrSameAuthor);
    let expected = eval_principal_term(
        &term,
        &old_input,
        6.0,
        &principal_resolver(PrincipalSuppression::RootOrSameAuthor),
        None,
        None,
        None,
    )
    .unwrap();
    let actual = eval_principal_term(&term, &old_input, 6.0, &fast, None, None, None).unwrap();
    assert_eq!(
        result_canonical_hex(&actual),
        result_canonical_hex(&expected)
    );
    drop(fast);

    assert_eq!(
        reactor.ingest(named["dataUser"].clone()),
        IngestResult::Accepted
    );
    let fast = principal_resolver_for_reactor(&reactor, PrincipalSuppression::RootOrSameAuthor);
    let error = eval_principal_term(&term, &old_input, 6.0, &fast, None, None, None).unwrap_err();
    assert!(error.contains("input differs"), "{error}");
    let current = reactor.snapshot();
    assert!(eval_principal_term(&term, &current, 6.0, &fast, None, None, None).is_ok());
}

// Issue #242: the read listed every delegation path, so its cost grew as a factorial of the
// delegation count. It now lists one path for each final edge (SPEC-14 §4).
fn seed_of(n: u8) -> String {
    format!("{n:02x}").repeat(32)
}

fn app_delegation(root: &str, signer_seed: &str, key: &str, timestamp: f64) -> Delta {
    let primitive = |role: &str, value: Primitive| Pointer {
        role: role.to_string(),
        target: Target::Primitive(value),
    };
    sign_claims(
        &Claims {
            timestamp,
            valid_from: 0.0,
            valid_until: None,
            author: author_for_seed(signer_seed).unwrap(),
            pointers: vec![
                Pointer {
                    role: "principal".to_string(),
                    target: Target::Entity(EntityRef {
                        id: root.to_string(),
                        context: Some("rhizomatic.principal".to_string()),
                    }),
                },
                primitive("kind", Primitive::Str("delegation".to_string())),
                primitive("key", Primitive::Str(key.to_string())),
                primitive("scope", Primitive::Str("app".to_string())),
                primitive("delegable", Primitive::Bool(true)),
            ],
        },
        signer_seed,
    )
    .unwrap()
}

fn app_options() -> PrincipalReadOptions {
    PrincipalReadOptions {
        at: 10.0,
        now: 10.0,
        scope: "app".to_string(),
        scope_policy: ScopePolicy::Exact,
        suppression: PrincipalSuppression::SameAuthor,
    }
}

fn reactor_with(deltas: &[Delta]) -> Reactor {
    let mut reactor = Reactor::new();
    for delta in deltas {
        assert_eq!(reactor.ingest(delta.clone()), IngestResult::Accepted);
    }
    reactor
}

#[test]
fn a_self_delegation_cycle_lists_one_path_per_final_edge() {
    // The old read listed floor(e * m!) paths here: 326 at m = 5, about 10^62 at m = 48.
    let root_seed = seed_of(1);
    let root = author_for_seed(&root_seed).unwrap();
    let delegate_seed = seed_of(2);
    let delegate = author_for_seed(&delegate_seed).unwrap();
    let mut authors = vec![root.clone(), delegate.clone()];
    authors.sort();
    for m in [5_u32, 48] {
        let grant = app_delegation(&root, &root_seed, &delegate, 1.0);
        let own: Vec<Delta> = (0..m)
            .map(|i| app_delegation(&root, &delegate_seed, &delegate, 100.0 + f64::from(i)))
            .collect();
        let mut deltas = vec![grant.clone()];
        deltas.extend(own.iter().cloned());
        let reactor = reactor_with(&deltas);
        let result = resolve_principal(&reactor, &root, &delegate, &app_options()).unwrap();
        assert!(result.authorized, "m = {m}");
        assert!(result.delegable, "m = {m}");
        assert_eq!(result.authors, authors, "m = {m}");
        let mut expected = vec![vec![grant.id.clone()]];
        expected.extend(
            own.iter()
                .map(|edge| vec![grant.id.clone(), edge.id.clone()]),
        );
        expected.sort();
        assert_eq!(result.authority_paths, expected, "m = {m}");
        assert_eq!(
            authors_for_principal(&reactor, &root, &app_options()).unwrap(),
            authors,
            "m = {m}"
        );
    }
}

#[test]
fn a_ladder_of_doubled_edges_lists_one_path_per_final_edge() {
    // The old read listed 2^(n-1) paths to the last key: 16 at n = 5, 2^39 at n = 40.
    let root_seed = seed_of(1);
    let root = author_for_seed(&root_seed).unwrap();
    let seed = |i: u8| seed_of(10 + i);
    let key = |i: u8| author_for_seed(&seed(i)).unwrap();
    for n in [5_u8, 40] {
        let mut deltas = vec![app_delegation(&root, &root_seed, &key(1), 1.0)];
        for i in 1..n {
            for t in [2 * i, 2 * i + 1] {
                deltas.push(app_delegation(&root, &seed(i), &key(i + 1), f64::from(t)));
            }
        }
        let reactor = reactor_with(&deltas);
        let result = resolve_principal(&reactor, &root, &key(n), &app_options()).unwrap();
        assert!(result.authorized, "n = {n}");
        // Both paths share one witness prefix: at each rung, the edge with the lesser id.
        let mut prefix = vec![deltas[0].id.clone()];
        for rung in deltas[1..deltas.len() - 2].chunks(2) {
            prefix.push(rung[0].id.clone().min(rung[1].id.clone()));
        }
        let mut expected: Vec<Vec<String>> = deltas[deltas.len() - 2..]
            .iter()
            .map(|last| {
                let mut path = prefix.clone();
                path.push(last.id.clone());
                path
            })
            .collect();
        expected.sort();
        assert_eq!(result.authority_paths, expected, "n = {n}");
        let mut authors: Vec<String> = (1..=n).map(key).collect();
        authors.push(root.clone());
        authors.sort();
        assert_eq!(
            authors_for_principal(&reactor, &root, &app_options()).unwrap(),
            authors,
            "n = {n}"
        );
    }
}
