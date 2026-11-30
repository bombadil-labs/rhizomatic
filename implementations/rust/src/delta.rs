//! Canonical bytes, id computation, validation (SPEC-1). Mirrors ../ts/src/delta.ts.

use crate::cbor::{encode, CborValue};
use crate::hash::content_address;
use crate::schema_deltas::VOCAB_PREFIX;
use crate::types::{Claims, Delta, DeltaRef, Pointer, Primitive, Target};

fn target_to_cbor(t: &Target) -> CborValue {
    match t {
        Target::Primitive(Primitive::Str(s)) => CborValue::Tstr(s.clone()),
        Target::Primitive(Primitive::Bool(b)) => CborValue::Bool(*b),
        Target::Primitive(Primitive::Num(n)) => CborValue::Float(*n),
        Target::Entity(e) => {
            let mut m = vec![("id".to_string(), CborValue::Tstr(e.id.clone()))];
            if let Some(c) = &e.context {
                m.push(("context".to_string(), CborValue::Tstr(c.clone())));
            }
            CborValue::Map(m)
        }
        Target::Delta(d) => {
            let mut m = vec![("delta".to_string(), CborValue::Tstr(d.delta.clone()))];
            if let Some(c) = &d.context {
                m.push(("context".to_string(), CborValue::Tstr(c.clone())));
            }
            CborValue::Map(m)
        }
        // Bytes target: map { "mime": tstr, "value": bstr } — the raw payload is the bstr, and
        // identity is its hash (SPEC-1 §4.1, ERRATA D12). Keys are sorted at encode time (D4).
        Target::Bytes { mime, value } => CborValue::Map(vec![
            ("mime".to_string(), CborValue::Tstr(mime.clone())),
            ("value".to_string(), CborValue::Bstr(value.clone())),
        ]),
    }
}

fn pointer_to_cbor(p: &Pointer) -> CborValue {
    CborValue::Map(vec![
        ("role".to_string(), CborValue::Tstr(p.role.clone())),
        ("target".to_string(), target_to_cbor(&p.target)),
    ])
}

pub fn claims_to_cbor(claims: &Claims) -> CborValue {
    let mut entries = vec![
        ("author".to_string(), CborValue::Tstr(claims.author.clone())),
        (
            "pointers".to_string(),
            CborValue::Array(claims.pointers.iter().map(pointer_to_cbor).collect()),
        ),
        ("timestamp".to_string(), CborValue::Float(claims.timestamp)),
        ("validFrom".to_string(), CborValue::Float(claims.valid_from)),
    ];
    if let Some(until) = claims.valid_until {
        entries.push(("validUntil".to_string(), CborValue::Float(until)));
    }
    CborValue::Map(entries)
}

/// Reject malformed claims at the boundary; never repair (SPEC-4 §2).
pub fn validate(claims: &Claims) -> Result<(), String> {
    if claims.author.is_empty() {
        return Err("author must be non-empty".into());
    }
    if !claims.timestamp.is_finite() {
        return Err("timestamp must be finite".into());
    }
    if !claims.valid_from.is_finite() {
        return Err("validFrom must be finite".into());
    }
    if let Some(until) = claims.valid_until {
        if !until.is_finite() {
            return Err("validUntil must be finite".into());
        }
        if until <= claims.valid_from {
            return Err("validUntil must be greater than validFrom".into());
        }
    }
    if claims.pointers.is_empty() {
        return Err("a delta MUST contain at least one pointer".into());
    }
    for p in &claims.pointers {
        if p.role.is_empty() {
            return Err("role must be non-empty".into());
        }
        match &p.target {
            Target::Primitive(Primitive::Num(n)) => {
                if !n.is_finite() {
                    return Err("numeric primitive must be finite".into());
                }
            }
            Target::Primitive(Primitive::Str(_)) => {}
            Target::Primitive(Primitive::Bool(_)) => {}
            Target::Entity(_) => {}
            Target::Delta(_) => {}
            // mime is REQUIRED, non-empty, case-sensitive-opaque (SPEC-1 §2.1, D12);
            // value is raw bytes — zero-length is legal.
            Target::Bytes { mime, .. } => {
                if mime.is_empty() {
                    return Err("bytes target mime must be non-empty (SPEC-1 §2.1)".into());
                }
            }
        }
        let ctx = match &p.target {
            Target::Entity(e) => e.context.as_ref(),
            Target::Delta(d) => d.context.as_ref(),
            // a bytes literal is not a vertex — no context slot (SPEC-1 §2.3)
            Target::Primitive(_) | Target::Bytes { .. } => None,
        };
        if let Some(c) = ctx {
            if c.is_empty() {
                return Err("context, when present, must be non-empty".into());
            }
        }
    }
    Ok(())
}

pub fn canonical_bytes(claims: &Claims) -> Result<Vec<u8>, String> {
    validate(claims)?;
    Ok(encode(&claims_to_cbor(claims)))
}

pub fn canonical_hex(claims: &Claims) -> Result<String, String> {
    Ok(hex::encode(canonical_bytes(claims)?))
}

pub fn compute_id(claims: &Claims) -> Result<String, String> {
    Ok(content_address(&canonical_bytes(claims)?))
}

// --- the rdb.txn vocabulary (SPEC-1 §9) ---

pub fn make_manifest_claims(
    author: &str,
    timestamp: f64,
    member_ids: &[String],
    prior: Option<&str>,
    intent: Option<&str>,
) -> Claims {
    let mut pointers: Vec<Pointer> = member_ids
        .iter()
        .map(|id| Pointer {
            role: format!("{VOCAB_PREFIX}.txn.member"),
            target: Target::Delta(DeltaRef {
                delta: id.clone(),
                context: None,
            }),
        })
        .collect();
    if let Some(p) = prior {
        pointers.push(Pointer {
            role: format!("{VOCAB_PREFIX}.txn.prior"),
            target: Target::Delta(DeltaRef {
                delta: p.to_string(),
                context: None,
            }),
        });
    }
    if let Some(i) = intent {
        pointers.push(Pointer {
            role: format!("{VOCAB_PREFIX}.txn.intent"),
            target: Target::Primitive(crate::types::Primitive::Str(i.to_string())),
        });
    }
    Claims {
        timestamp,
        valid_from: timestamp,
        valid_until: None,
        author: author.to_string(),
        pointers,
    }
}

pub fn manifest_member_ids(manifest: &Delta) -> Vec<String> {
    let member_role = format!("{VOCAB_PREFIX}.txn.member");
    manifest
        .claims
        .pointers
        .iter()
        .filter_map(|p| {
            if p.role != member_role {
                return None;
            }
            match &p.target {
                Target::Delta(dr) => Some(dr.delta.clone()),
                _ => None,
            }
        })
        .collect()
}
