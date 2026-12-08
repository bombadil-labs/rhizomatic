//! Shared l0-delta vectors: Rust must reproduce every canonicalCborHex and id that the TS pipeline
//! generated. This is the cross-implementation parity check. Mirrors ../ts/test/vectors.test.ts.

use rhizomatic::cbor::{decode, encode, CborValue};
use rhizomatic::delta::{canonical_hex, compute_id};
use rhizomatic::json_profile::parse_claims;
use rhizomatic::term_io::cbor_to_json;
use serde_json::Value;

fn read_vectors(file: &str) -> Vec<Value> {
    let path = format!(
        "{}/../../vectors/l0-delta/{file}",
        env!("CARGO_MANIFEST_DIR")
    );
    let raw = std::fs::read_to_string(path).unwrap_or_else(|e| panic!("read {file}: {e}"));
    let arr: Vec<Value> = serde_json::from_str(&raw).unwrap();
    assert!(!arr.is_empty(), "{file} must not be empty");
    arr
}

/// A peer that receives the canonical bytes must read the same claims and compute the same id.
fn assert_decode_round_trip(v: &Value) {
    let name = v["name"].as_str().unwrap();
    let hex_bytes = v["canonicalCborHex"].as_str().unwrap();
    let bytes = hex::decode(hex_bytes).unwrap();
    let item = decode(&bytes).unwrap_or_else(|e| panic!("decode {name}: {e}"));
    let claims =
        parse_claims(&cbor_to_json(&item)).unwrap_or_else(|e| panic!("parse decoded {name}: {e}"));
    let expected = parse_claims(&v["claims"]).unwrap_or_else(|e| panic!("parse {name}: {e}"));
    assert_eq!(claims, expected, "decoded claims differ for {name}");
    assert_eq!(
        canonical_hex(&claims).unwrap(),
        hex_bytes,
        "re-encoded bytes differ for {name}"
    );
    assert_eq!(
        compute_id(&claims).unwrap(),
        v["id"].as_str().unwrap(),
        "decoded id differs for {name}"
    );
}

#[test]
fn l0_delta_vectors() {
    let path = format!(
        "{}/../../vectors/l0-delta/deltas.json",
        env!("CARGO_MANIFEST_DIR")
    );
    let raw = std::fs::read_to_string(path).expect("read deltas.json");
    let arr: Vec<Value> = serde_json::from_str(&raw).unwrap();
    assert!(!arr.is_empty(), "deltas.json must not be empty");
    for v in arr {
        let name = v["name"].as_str().unwrap();
        let claims = parse_claims(&v["claims"]).unwrap_or_else(|e| panic!("parse {name}: {e}"));
        assert_eq!(
            canonical_hex(&claims).unwrap(),
            v["canonicalCborHex"].as_str().unwrap(),
            "canonical bytes mismatch for {name}"
        );
        assert_eq!(
            compute_id(&claims).unwrap(),
            v["id"].as_str().unwrap(),
            "id mismatch for {name}"
        );
    }
}

#[test]
fn l0_delta_bytes_vectors() {
    // The bytes target kind (issue #7, ERRATA D12): Rust must reproduce every TS-generated
    // canonicalCborHex and id byte-for-byte, base64url payloads decoded losslessly.
    let path = format!(
        "{}/../../vectors/l0-delta/deltas-bytes.json",
        env!("CARGO_MANIFEST_DIR")
    );
    let raw = std::fs::read_to_string(path).expect("read deltas-bytes.json");
    let arr: Vec<Value> = serde_json::from_str(&raw).unwrap();
    assert!(!arr.is_empty(), "deltas-bytes.json must not be empty");
    for v in arr {
        let name = v["name"].as_str().unwrap();
        let claims = parse_claims(&v["claims"]).unwrap_or_else(|e| panic!("parse {name}: {e}"));
        assert_eq!(
            canonical_hex(&claims).unwrap(),
            v["canonicalCborHex"].as_str().unwrap(),
            "canonical bytes mismatch for {name}"
        );
        assert_eq!(
            compute_id(&claims).unwrap(),
            v["id"].as_str().unwrap(),
            "id mismatch for {name}"
        );
    }
}

#[test]
fn l0_delta_vectors_decode_round_trip() {
    for file in ["deltas.json", "deltas-bytes.json", "deltas-text.json"] {
        for v in read_vectors(file) {
            assert_decode_round_trip(&v);
        }
    }
}

#[test]
fn l0_delta_text_vectors() {
    // Text strings keep every code point (issue #215, ERRATA D18): a leading U+FEFF too.
    let arr = read_vectors("deltas-text.json");
    assert!(
        arr.iter()
            .any(|v| v["canonicalCborHex"].as_str().unwrap().contains("efbbbf")),
        "deltas-text.json must hold a leading U+FEFF"
    );
    for v in arr {
        let name = v["name"].as_str().unwrap();
        let claims = parse_claims(&v["claims"]).unwrap_or_else(|e| panic!("parse {name}: {e}"));
        assert_eq!(
            canonical_hex(&claims).unwrap(),
            v["canonicalCborHex"].as_str().unwrap(),
            "canonical bytes mismatch for {name}"
        );
        assert_eq!(
            compute_id(&claims).unwrap(),
            v["id"].as_str().unwrap(),
            "id mismatch for {name}"
        );
    }
}

#[test]
fn cbor_decoder_keeps_a_leading_bom() {
    // 0x66, then EF BB BF 74 61 67: the text string "\u{FEFF}tag".
    let bytes = hex::decode("66efbbbf746167").unwrap();
    let item = decode(&bytes).unwrap();
    assert_eq!(item, CborValue::Tstr("\u{FEFF}tag".to_string()));
    assert_eq!(encode(&item), bytes);
}

#[test]
fn l0_delta_invalid_vectors_reject() {
    // Boundary rejection (SPEC-4 §2): every invalid vector MUST fail before canonical
    // bytes exist. Whether the parser or the validator rejects is implementation detail.
    let path = format!(
        "{}/../../vectors/l0-delta/deltas-invalid.json",
        env!("CARGO_MANIFEST_DIR")
    );
    let raw = std::fs::read_to_string(path).expect("read deltas-invalid.json");
    let arr: Vec<Value> = serde_json::from_str(&raw).unwrap();
    assert!(!arr.is_empty(), "deltas-invalid.json must not be empty");
    for v in arr {
        let name = v["name"].as_str().unwrap();
        let result = parse_claims(&v["claims"]).and_then(|c| canonical_hex(&c));
        assert!(
            result.is_err(),
            "invalid vector {name} must be rejected, but produced {result:?}"
        );
    }
}

#[test]
fn pointer_order_is_significant() {
    let a = parse_claims(&serde_json::json!({
        "timestamp": 0, "validFrom": 0, "author": "did:key:zA",
        "pointers": [
            { "role": "x", "target": "1" },
            { "role": "y", "target": "2" }
        ]
    }))
    .unwrap();
    let b = parse_claims(&serde_json::json!({
        "timestamp": 0, "validFrom": 0, "author": "did:key:zA",
        "pointers": [
            { "role": "y", "target": "2" },
            { "role": "x", "target": "1" }
        ]
    }))
    .unwrap();
    assert_ne!(compute_id(&a).unwrap(), compute_id(&b).unwrap());
}
