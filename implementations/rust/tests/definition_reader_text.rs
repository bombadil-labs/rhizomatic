//! Issue #215: the exact-definition reader decodes each definition blob through the CBOR reader.
//! A text string with a leading U+FEFF must survive that decode, so a valid definition reads.
//! Mirrors ../ts/test/definition-reader-text.test.ts.

use rhizomatic::schema::HyperSchema;
use rhizomatic::schema_deltas::{
    publish_hyper_schema_claims, publish_schema_claims, read_exact_definition, ExactDefinition,
};
use rhizomatic::sign::{author_for_seed, sign_claims};
use rhizomatic::term_json::{parse_schema, parse_term};
use serde_json::json;

const SEED: &str = "0101010101010101010101010101010101010101010101010101010101010101";
const TAG: &str = "\u{FEFF}tag";

#[test]
fn reads_a_hyperschema_whose_body_matches_a_leading_bom() {
    let body = parse_term(&json!({
        "op": "select",
        "pred": { "hasPointer": { "role": { "exact": TAG }, "context": { "exact": TAG } } },
        "in": "input"
    }))
    .unwrap();
    let schema = HyperSchema {
        name: TAG.to_string(),
        alg: 1,
        body,
    };
    let author = author_for_seed(SEED).unwrap();
    let claims = publish_hyper_schema_claims(&schema, "bom-gather", &author, 1.0).unwrap();
    let delta = sign_claims(&claims, SEED).unwrap();
    assert_eq!(
        read_exact_definition(&delta, 1.0),
        Ok(ExactDefinition::Gather(schema))
    );
}

#[test]
fn reads_a_schema_with_a_property_named_with_a_leading_bom() {
    let mut schema = parse_schema(&json!({
        "props": { TAG: { "all": { "order": { "byTimestamp": "asc" } } } },
        "default": { "pick": { "order": { "byTimestamp": "desc" } } }
    }))
    .unwrap();
    schema.name = Some(TAG.to_string());
    schema.alg = Some(1.0);
    let author = author_for_seed(SEED).unwrap();
    let claims = publish_schema_claims(&schema, "bom-reading", &author, 1.0).unwrap();
    let delta = sign_claims(&claims, SEED).unwrap();
    let read = read_exact_definition(&delta, 1.0).unwrap();
    let ExactDefinition::Reading(reading) = read else {
        panic!("expected a reading, got {read:?}");
    };
    assert_eq!(reading.props.keys().collect::<Vec<_>>(), vec![TAG]);
    assert_eq!(reading, schema);
}
