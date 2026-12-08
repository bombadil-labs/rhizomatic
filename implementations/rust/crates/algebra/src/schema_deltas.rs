//! HyperSchemas as deltas + the bootstrap (SPEC-3 §5, ERRATA-3 S1-S3). Mirrors ../ts/src/schema-deltas.ts.

use serde_json::json;

use crate::cbor::decode;
use crate::eval::selected_definition;
use crate::resolution::{Order, Schema};
use crate::schema::HyperSchema;
use crate::set::DeltaSet;
use crate::term_io::{cbor_to_json, schema_canonical_hex, term_canonical_hex};
use crate::term_json::{parse_schema, parse_term};
use crate::types::{Claims, Pointer, Primitive, Target};

/// The vocabulary prefix is one constant pending the naming decision tracked in CLAUDE.md (S4).
pub use crate::types::VOCAB_PREFIX;

fn role(suffix: &str) -> String {
    format!("{VOCAB_PREFIX}.hyperschema.{suffix}")
}

/// The bootstrap (S2): the (amended, S5) canonical idiom — mask BEFORE select — hand-specified.
pub fn hyper_schema_schema() -> HyperSchema {
    HyperSchema {
        name: format!("{VOCAB_PREFIX}.HyperSchemaSchema"),
        alg: 1,
        body: parse_term(&json!({
            "op": "group",
            "key": "byTargetContext",
            "in": {
                "op": "select",
                "pred": { "hasPointer": { "targetEntity": { "var": "root" } } },
                "in": { "op": "mask", "policy": "drop", "in": "input" }
            }
        }))
        .expect("the bootstrap term is well-formed"),
    }
}

/// Publish a schema definition as claims (S1).
pub fn publish_hyper_schema_claims(
    schema: &HyperSchema,
    schema_entity: &str,
    author: &str,
    timestamp: f64,
) -> Result<Claims, String> {
    Ok(Claims {
        timestamp,
        valid_from: timestamp,
        valid_until: None,
        author: author.to_string(),
        pointers: vec![
            Pointer {
                role: role("defines"),
                target: Target::Entity(crate::types::EntityRef {
                    id: schema_entity.to_string(),
                    context: Some("definition".to_string()),
                }),
            },
            Pointer {
                role: role("name"),
                target: Target::Primitive(Primitive::Str(schema.name.clone())),
            },
            Pointer {
                role: role("alg"),
                target: Target::Primitive(Primitive::Num(f64::from(schema.alg))),
            },
            Pointer {
                role: role("term"),
                target: Target::Primitive(Primitive::Str(term_canonical_hex(&schema.body)?)),
            },
        ],
    })
}

fn primitive_of(claims: &Claims, want_role: &str) -> Option<Primitive> {
    claims.pointers.iter().find_map(|p| {
        if p.role != want_role {
            return None;
        }
        match &p.target {
            Target::Primitive(v) => Some(v.clone()),
            _ => None,
        }
    })
}

/// Load a schema definition from the rhizome (S3): evaluate the bootstrap at the schema entity,
/// take the latest surviving definition, decode the term, verify canonicality by re-encoding.
/// Load under a caller-selected governing author predicate and Pick order.
pub fn load_governed_hyper_schema(
    dset: &DeltaSet,
    schema_entity: &str,
    now: f64,
    admits_author: impl Fn(&str) -> bool,
    order: &Order,
) -> Result<HyperSchema, String> {
    let latest = selected_definition(
        &hyper_schema_schema().body,
        dset,
        schema_entity,
        now,
        admits_author,
        order,
    )?;
    let Some(Primitive::Str(name)) = primitive_of(&latest.delta.claims, &role("name")) else {
        return Err(format!(
            "malformed schema definition delta {}",
            latest.delta.id
        ));
    };
    let Some(Primitive::Num(alg)) = primitive_of(&latest.delta.claims, &role("alg")) else {
        return Err(format!(
            "malformed schema definition delta {}",
            latest.delta.id
        ));
    };
    let Some(Primitive::Str(term_hex)) = primitive_of(&latest.delta.claims, &role("term")) else {
        return Err(format!(
            "malformed schema definition delta {}",
            latest.delta.id
        ));
    };
    let bytes = hex::decode(&term_hex).map_err(|e| format!("bad term hex: {e}"))?;
    let term = parse_term(&cbor_to_json(&decode(&bytes)?))?;
    // Reject non-canonical blobs: the term must re-encode to exactly the published bytes (S3).
    if term_canonical_hex(&term)? != term_hex {
        return Err(format!(
            "schema definition {} carries a non-canonical term blob",
            latest.delta.id
        ));
    }
    Ok(HyperSchema {
        name,
        alg: alg as u32,
        body: term,
    })
}

/// Legacy all-author loader with its compatibility ordering made explicit.
pub fn load_hyper_schema(
    dset: &DeltaSet,
    schema_entity: &str,
    now: f64,
) -> Result<HyperSchema, String> {
    load_governed_hyper_schema(
        dset,
        schema_entity,
        now,
        |_| true,
        &Order::ByTimestamp { desc: true },
    )
}

// --- resolution Schema self-hosting (SPEC-3 ERRATA S6, issue #11) ----------------------------------

fn schema_role(suffix: &str) -> String {
    format!("{VOCAB_PREFIX}.schema.{suffix}")
}

/// SCHEMA_SCHEMA (`rhizomatic.SchemaSchema`): the bootstrap through which resolution Schemas are read
/// (S6). Mechanical parity — reuses the generic gather idiom of `hyper_schema_schema`.
pub fn schema_schema() -> HyperSchema {
    HyperSchema {
        name: format!("{VOCAB_PREFIX}.SchemaSchema"),
        alg: 1,
        body: hyper_schema_schema().body,
    }
}

/// Publish a resolution Schema as claims (parallel to `publish_hyper_schema_claims`). A published
/// Schema MUST be named; the term blob is its content hash over props+default.
pub fn publish_schema_claims(
    schema: &Schema,
    schema_entity: &str,
    author: &str,
    timestamp: f64,
) -> Result<Claims, String> {
    let (Some(name), Some(alg)) = (&schema.name, schema.alg) else {
        return Err("a published Schema must carry a name and alg (SPEC-3 ERRATA S6)".to_string());
    };
    Ok(Claims {
        timestamp,
        valid_from: timestamp,
        valid_until: None,
        author: author.to_string(),
        pointers: vec![
            Pointer {
                role: schema_role("defines"),
                target: Target::Entity(crate::types::EntityRef {
                    id: schema_entity.to_string(),
                    context: Some("definition".to_string()),
                }),
            },
            Pointer {
                role: schema_role("name"),
                target: Target::Primitive(Primitive::Str(name.clone())),
            },
            Pointer {
                role: schema_role("alg"),
                target: Target::Primitive(Primitive::Num(alg)),
            },
            Pointer {
                role: schema_role("term"),
                target: Target::Primitive(Primitive::Str(schema_canonical_hex(schema)?)),
            },
        ],
    })
}

/// Load a resolution Schema from the rhizome (parallel to `load_hyper_schema`): gather via
/// SCHEMA_SCHEMA, take the latest surviving definition, decode props+default, reject non-canonical
/// blobs, and reattach name/alg from the roles.
pub fn load_governed_schema(
    dset: &DeltaSet,
    schema_entity: &str,
    now: f64,
    admits_author: impl Fn(&str) -> bool,
    order: &Order,
) -> Result<Schema, String> {
    let latest = selected_definition(
        &schema_schema().body,
        dset,
        schema_entity,
        now,
        admits_author,
        order,
    )?;
    let Some(Primitive::Str(name)) = primitive_of(&latest.delta.claims, &schema_role("name"))
    else {
        return Err(format!(
            "malformed schema definition delta {}",
            latest.delta.id
        ));
    };
    let Some(Primitive::Num(alg)) = primitive_of(&latest.delta.claims, &schema_role("alg")) else {
        return Err(format!(
            "malformed schema definition delta {}",
            latest.delta.id
        ));
    };
    let Some(Primitive::Str(term_hex)) = primitive_of(&latest.delta.claims, &schema_role("term"))
    else {
        return Err(format!(
            "malformed schema definition delta {}",
            latest.delta.id
        ));
    };
    let bytes = hex::decode(&term_hex).map_err(|e| format!("bad schema hex: {e}"))?;
    let mut schema = parse_schema(&cbor_to_json(&decode(&bytes)?))?;
    // Reject non-canonical blobs: props+default must re-encode to exactly the published bytes (S3).
    if schema_canonical_hex(&schema)? != term_hex {
        return Err(format!(
            "schema definition {} carries a non-canonical schema blob",
            latest.delta.id
        ));
    }
    schema.name = Some(name);
    schema.alg = Some(alg);
    Ok(schema)
}

/// Legacy all-author loader with its compatibility ordering made explicit.
pub fn load_schema(dset: &DeltaSet, schema_entity: &str, now: f64) -> Result<Schema, String> {
    load_governed_schema(
        dset,
        schema_entity,
        now,
        |_| true,
        &Order::ByTimestamp { desc: true },
    )
}

/// An exact signed definition act. This reader never chooses a newer ambient publication.
#[derive(Debug, Clone, PartialEq)]
pub enum ExactDefinition {
    Gather(HyperSchema),
    Reading(Schema),
}
/// SPEC-15 R-22: every refusal is the stable code `invalid-definition`. It carries no native
/// parser, decoder or field text, so a host can branch on it (issue #206).
pub fn read_exact_definition(
    delta: &crate::types::Delta,
    at: f64,
) -> Result<ExactDefinition, String> {
    exact_definition(delta, at).ok_or_else(|| "invalid-definition".to_string())
}

fn exact_definition(delta: &crate::types::Delta, at: f64) -> Option<ExactDefinition> {
    use crate::sign::{verify_canonical_delta, Verification};
    if !at.is_finite()
        || verify_canonical_delta(delta) != Verification::Verified
        || delta.claims.valid_from > at
        || delta.claims.valid_until.is_some_and(|end| at >= end)
        || delta.claims.pointers.len() != 4
    {
        return None;
    }
    let fields: std::collections::BTreeMap<&str, &Target> = delta
        .claims
        .pointers
        .iter()
        .map(|p| (p.role.as_str(), &p.target))
        .collect();
    if fields.len() != 4 {
        return None;
    }
    let prefix = if fields.contains_key(&*role("defines")) {
        format!("{VOCAB_PREFIX}.hyperschema")
    } else {
        format!("{VOCAB_PREFIX}.schema")
    };
    let keys = ["defines", "name", "alg", "term"].map(|s| format!("{prefix}.{s}"));
    if keys.iter().any(|k| !fields.contains_key(k.as_str())) {
        return None;
    }
    match fields[keys[0].as_str()] {
        Target::Entity(r) if r.context.as_deref() == Some("definition") => {}
        _ => return None,
    }
    let name = match fields[keys[1].as_str()] {
        Target::Primitive(Primitive::Str(s)) => s.clone(),
        _ => return None,
    };
    if fields[keys[2].as_str()] != &Target::Primitive(Primitive::Num(1.0)) {
        return None;
    }
    let blob = match fields[keys[3].as_str()] {
        Target::Primitive(Primitive::Str(s)) => s,
        _ => return None,
    };
    let bytes = hex::decode(blob).ok()?;
    let value = cbor_to_json(&decode(&bytes).ok()?);
    if prefix.ends_with("hyperschema") {
        let body = parse_term(&value).ok()?;
        if term_canonical_hex(&body).ok()? != *blob {
            return None;
        }
        Some(ExactDefinition::Gather(HyperSchema { name, alg: 1, body }))
    } else {
        let mut reading = parse_schema(&value).ok()?;
        if schema_canonical_hex(&reading).ok()? != *blob {
            return None;
        }
        reading.name = Some(name);
        reading.alg = Some(1.0);
        Some(ExactDefinition::Reading(reading))
    }
}

/// Bounded stage-7 closure decode; signed exact acts retain the existing semantic reader.
pub fn read_materialization_definitions(
    deltas: &[crate::types::Delta],
    at: f64,
    definitions: usize,
    pointers: usize,
    limits: crate::evidence_codec::ReadingAppearanceLimits,
) -> Result<Vec<(String, ExactDefinition)>, String> {
    let budget = |n: usize, max: usize| {
        if n > max {
            Err("resource-limit".to_string())
        } else {
            Ok(())
        }
    };
    budget(deltas.len(), definitions)?;
    let mut bodies = Vec::new();
    for d in deltas {
        budget(d.claims.pointers.len(), pointers)?;
        budget(
            crate::delta::canonical_bytes(&d.claims)
                .map_err(|_| "invalid-definition")?
                .len(),
            limits.artifact_bytes,
        )?;
        let hyper = d
            .claims
            .pointers
            .iter()
            .any(|p| p.role == format!("{VOCAB_PREFIX}.hyperschema.defines"));
        let role = format!(
            "{VOCAB_PREFIX}.{}.term",
            if hyper { "hyperschema" } else { "schema" }
        );
        let blob = match d
            .claims
            .pointers
            .iter()
            .find(|p| p.role == role)
            .map(|p| &p.target)
        {
            Some(Target::Primitive(Primitive::Str(s))) => s,
            _ => return Err("invalid-definition".into()),
        };
        if blob.is_empty()
            || blob.len() % 2 != 0
            || !blob
                .bytes()
                .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
        {
            return Err("invalid-definition".into());
        }
        budget(blob.len() / 2, limits.artifact_bytes)?;
        let bytes = hex::decode(blob).map_err(|_| "invalid-definition")?;
        let body =
            crate::evidence_codec::canonical(&bytes, limits.artifact_bytes).map_err(|e| {
                if e == crate::evidence_codec::EvidenceCodecError::ResourceLimit {
                    "resource-limit"
                } else {
                    "invalid-definition"
                }
            })?;
        bodies.push((body, !hyper));
    }
    crate::reading_wire_budget::check_program(
        &bodies.iter().map(|(b, r)| (b, *r)).collect::<Vec<_>>(),
        limits,
    )
    .map_err(|e| {
        if e == crate::evidence_codec::EvidenceCodecError::ResourceLimit {
            "resource-limit"
        } else {
            "invalid-definition"
        }
    })?;
    deltas
        .iter()
        .map(|d| {
            Ok((
                d.id.clone(),
                read_exact_definition(d, at).map_err(|_| "invalid-definition")?,
            ))
        })
        .collect()
}
