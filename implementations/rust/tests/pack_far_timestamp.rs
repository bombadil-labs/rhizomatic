//! Issue #249, ERRATA-8 P6: the reader rebuilds a member's timestamp as `manifest.t + dt` in f64.
//! Where that sum is not the member's timestamp, SPEC-8 §3.1 has the packer store the member
//! loose, so every pack that the packer writes unpacks, and a peer reopens its own image.
//! Mirrors ../ts/test/pack-far-timestamp.test.ts.

use std::collections::BTreeMap;

use rhizomatic::cbor::{decode, CborValue};
use rhizomatic::json_profile::parse_claims;
use rhizomatic::pack::{pack_id, pack_set, unpack_set};
use rhizomatic::preflight::{CandidateGuard, GuardDecision};
use rhizomatic::set::{make_delta, DeltaSet};
use rhizomatic::sign::{author_for_seed, sign_claims};
use rhizomatic::single_peer::{
    admit_single_peer_transfer, open_single_peer, ArrivalOrigin, DurablePeerStore,
    OpenSinglePeerResult, PeerImageRead, PeerImageWrite, SinglePeerTransferInput,
    SinglePeerTransferResult, TransferMode,
};
use rhizomatic::types::{Claims, Delta, DeltaRef, Pointer, Primitive, Target};
use serde_json::Value;

const MEMBER: &str = "rhizomatic.txn.member";
const AUTHOR: &str = "did:key:zFar";

fn read(rel: &str) -> Value {
    let path = format!("{}/../../vectors/{rel}", env!("CARGO_MANIFEST_DIR"));
    serde_json::from_str(&std::fs::read_to_string(path).expect("read vector file")).unwrap()
}

fn note(timestamp: f64, author: &str) -> Claims {
    Claims {
        timestamp,
        valid_from: timestamp,
        valid_until: None,
        author: author.to_string(),
        pointers: vec![Pointer {
            role: "note".to_string(),
            target: Target::Primitive(Primitive::Str("hello".to_string())),
        }],
    }
}

fn manifest(timestamp: f64, author: &str, member_ids: &[&str]) -> Claims {
    Claims {
        timestamp,
        valid_from: timestamp,
        valid_until: None,
        author: author.to_string(),
        pointers: member_ids
            .iter()
            .map(|id| Pointer {
                role: MEMBER.to_string(),
                target: Target::Delta(DeltaRef {
                    delta: id.to_string(),
                    context: None,
                }),
            })
            .collect(),
    }
}

/// The ids that one pack section holds, read back through the string table.
fn section_ids(bytes: &[u8], key: &str) -> Vec<String> {
    let CborValue::Map(top) = decode(bytes).unwrap() else {
        panic!("the pack is not a map");
    };
    let field = |name: &str| {
        top.iter()
            .find(|(k, _)| k == name)
            .map(|(_, v)| v.clone())
            .unwrap()
    };
    let CborValue::Array(strings) = field("strings") else {
        panic!("strings is not an array");
    };
    let CborValue::Array(records) = field(key) else {
        panic!("{key} is not an array");
    };
    records
        .iter()
        .map(|record| {
            let CborValue::Map(entries) = record else {
                panic!("a record is not a map");
            };
            let Some((_, CborValue::Float(i))) = entries.iter().find(|(k, _)| k == "i") else {
                panic!("a record has no i");
            };
            let CborValue::Tstr(id) = &strings[*i as usize] else {
                panic!("a string entry is not text");
            };
            id.clone()
        })
        .collect()
}

/// Pack, unpack, and pack again: the same set and the same bytes.
fn round_trips(set: &DeltaSet) -> Vec<u8> {
    let bytes = pack_set(set);
    let back = unpack_set(&bytes).unwrap();
    assert_eq!(back.digest(), set.digest());
    for d in set.iter() {
        assert_eq!(back.get(&d.id).unwrap().sig, d.sig);
    }
    assert_eq!(pack_set(&back), bytes);
    bytes
}

fn pair(member_at: f64, manifest_at: f64) -> (Delta, Delta, DeltaSet) {
    let member = make_delta(note(member_at, AUTHOR), None).unwrap();
    let claimer = make_delta(manifest(manifest_at, AUTHOR, &[member.id.as_str()]), None).unwrap();
    let set = DeltaSet::from_deltas([member.clone(), claimer.clone()]).unwrap();
    (member, claimer, set)
}

#[test]
fn a_far_manifest_stores_the_member_loose() {
    let (member, claimer, set) = pair(1765000000000.0, 1e30);
    let bytes = round_trips(&set);
    assert_eq!(section_ids(&bytes, "envelopes"), vec![claimer.id]);
    assert!(section_ids(&bytes, "members").is_empty());
    assert_eq!(section_ids(&bytes, "loose"), vec![member.id]);
}

#[test]
fn the_journal_case_member_1_manifest_1e20_unpacks() {
    let (member, _, set) = pair(1.0, 1e20);
    let bytes = round_trips(&set);
    assert_eq!(section_ids(&bytes, "loose"), vec![member.id]);
}

#[test]
fn an_overflowing_dt_stores_the_member_loose() {
    let (member, _, set) = pair(f64::MAX, -f64::MAX);
    let bytes = round_trips(&set);
    assert_eq!(section_ids(&bytes, "loose"), vec![member.id]);
}

#[test]
fn a_near_member_keeps_the_dt_form() {
    let (member, _, set) = pair(1765000000001.0, 1765000000500.0);
    let bytes = round_trips(&set);
    assert_eq!(section_ids(&bytes, "members"), vec![member.id]);
    assert!(section_ids(&bytes, "loose").is_empty());
}

#[test]
fn the_rule_compares_numbers_so_negative_zero_keeps_the_member_form() {
    // SPEC-1 §4.1 normalizes -0 to +0, so -0 + 0 = +0 gives back the same canonical bytes.
    let (member, _, set) = pair(-0.0, -0.0);
    let bytes = round_trips(&set);
    assert_eq!(section_ids(&bytes, "members"), vec![member.id]);
}

#[test]
fn the_shared_far_timestamp_vector_packs_and_unpacks() {
    let vector = read("l0-pack/pack-far-timestamp.json");
    let set = DeltaSet::from_deltas(vector["deltas"].as_array().unwrap().iter().map(|d| {
        let sig = d.get("sig").and_then(Value::as_str).map(str::to_string);
        make_delta(parse_claims(&d["claims"]).unwrap(), sig).unwrap()
    }))
    .unwrap();
    let bytes = pack_set(&set);
    assert_eq!(hex::encode(&bytes), vector["packHex"].as_str().unwrap());
    assert_eq!(pack_id(&bytes), vector["packId"].as_str().unwrap());
    let pinned = hex::decode(vector["packHex"].as_str().unwrap()).unwrap();
    assert_eq!(unpack_set(&pinned).unwrap().digest(), set.digest());
    assert_eq!(section_ids(&pinned, "envelopes").len(), 6);
    assert_eq!(section_ids(&pinned, "members").len(), 1);
    assert_eq!(section_ids(&pinned, "loose").len(), 4);
}

#[derive(Default)]
struct ImageStore {
    image: Option<Vec<u8>>,
    rows: BTreeMap<String, Delta>,
}

impl DurablePeerStore for ImageStore {
    fn read_image(&self, _peer_id: &str) -> Result<PeerImageRead, String> {
        Ok(match &self.image {
            Some(image) => PeerImageRead::Image(image.clone()),
            None if self.rows.is_empty() => PeerImageRead::Empty,
            None => PeerImageRead::RowsWithoutImage,
        })
    }

    fn compare_and_set(
        &mut self,
        _peer_id: &str,
        expected_prior: Option<&[u8]>,
        next_image: &[u8],
        newly_admitted: &[Delta],
    ) -> Result<PeerImageWrite, String> {
        if self.image.as_deref() != expected_prior {
            return Ok(PeerImageWrite::Conflict);
        }
        self.image = Some(next_image.to_vec());
        for delta in newly_admitted {
            self.rows.insert(delta.id.clone(), delta.clone());
        }
        Ok(PeerImageWrite::Durable)
    }
}

#[test]
fn a_single_peer_reopens_after_a_far_manifest_over_another_authors_delta() {
    let seed_a = "11".repeat(32);
    let seed_b = "22".repeat(32);
    let key_a = author_for_seed(&seed_a).unwrap();
    let key_b = author_for_seed(&seed_b).unwrap();
    let receiver = author_for_seed(&"33".repeat(32)).unwrap();
    let sender_p = author_for_seed(&"44".repeat(32)).unwrap();
    let sender_q = author_for_seed(&"55".repeat(32)).unwrap();
    let honest = sign_claims(&note(1765000000000.0, &key_a), &seed_a).unwrap();
    let far = sign_claims(&manifest(1e30, &key_b, &[honest.id.as_str()]), &seed_b).unwrap();

    let mut store = ImageStore::default();
    assert!(matches!(
        open_single_peer(&mut store, &receiver).unwrap(),
        OpenSinglePeerResult::Open { .. }
    ));
    let allow = |_: &Delta, _: &str, _: &str, _: &rhizomatic::DeltaSet, _: f64, _: &()| {
        GuardDecision::Allow
    };
    let guards: [&CandidateGuard<()>; 1] = [&allow];
    let classifier = |_: &Delta| false;
    for (offered, sender, at) in [(&honest, &sender_p, 10.0), (&far, &sender_q, 11.0)] {
        let origin = ArrivalOrigin::AuthenticatedPeer(sender.clone());
        let offered = [offered.clone()];
        let result = admit_single_peer_transfer(
            &mut store,
            &receiver,
            &SinglePeerTransferInput {
                offered: &offered,
                origin: &origin,
                arrived_at: at,
                policy_state: &(),
                guards: &guards,
                is_erasure_candidate: &classifier,
                mode: TransferMode::Atomic,
                capacity: None,
            },
        )
        .unwrap();
        assert!(matches!(result, SinglePeerTransferResult::Committed { .. }));
    }

    // A restart: a fresh store object that holds the same durable bytes.
    let mut restarted = ImageStore {
        image: store.image.clone(),
        rows: store.rows.clone(),
    };
    let OpenSinglePeerResult::Open { state, .. } =
        open_single_peer(&mut restarted, &receiver).unwrap()
    else {
        panic!("the peer must reopen its own image");
    };
    assert!(state.base.admitted.contains(&honest.id));
    assert!(state.base.admitted.contains(&far.id));
}
