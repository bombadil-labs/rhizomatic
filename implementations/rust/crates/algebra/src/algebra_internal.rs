//! The algebra items that a higher tier calls and the facade does not publish (SPEC-19 PK-13,
//! `spec/19-packages.PROPOSAL.md` §10.3, D-6). Each function forwards to the item it names.
//! `contracts/command/rust-internal.json` names the owners that may import each one.

/// `anchored::anchored_read`: the anchored read with an optional instant, for the reactor's
/// untimed materializations.
pub fn anchored_read(
    term: &crate::eval::Term,
    source: &impl crate::anchored::DeltaSource,
    now: Option<f64>,
    root: &str,
    registry: Option<&crate::schema::SchemaRegistry>,
    bindings: Option<&crate::pred::Bindings>,
    admits: Option<&dyn Fn(&crate::types::Delta) -> bool>,
) -> Result<crate::anchored::AnchoredRead, String> {
    crate::anchored::anchored_read(term, source, now, root, registry, bindings, admits)
}

/// `evidence_codec::canonical`.
pub fn canonical(
    bytes: &[u8],
    maximum: usize,
) -> crate::evidence_codec::Result<crate::cbor::CborValue> {
    crate::evidence_codec::canonical(bytes, maximum)
}

/// `evidence_codec::canonical_guard`.
pub fn canonical_guard(
    bytes: &[u8],
    maximum: usize,
    guard: &mut impl FnMut(
        &[crate::cbor::CborPathPart],
        bool,
        usize,
    ) -> crate::evidence_codec::Result<()>,
) -> crate::evidence_codec::Result<crate::cbor::CborValue> {
    crate::evidence_codec::canonical_guard(bytes, maximum, guard)
}

/// `evidence_codec::fields`.
pub fn fields<'a>(
    value: &'a crate::cbor::CborValue,
    allowed: &[&str],
) -> crate::evidence_codec::Result<std::collections::BTreeMap<&'a str, &'a crate::cbor::CborValue>>
{
    crate::evidence_codec::fields(value, allowed)
}

/// `evidence_codec::get`.
pub fn get<'a>(
    fields: &std::collections::BTreeMap<&str, &'a crate::cbor::CborValue>,
    key: &str,
) -> crate::evidence_codec::Result<&'a crate::cbor::CborValue> {
    crate::evidence_codec::get(fields, key)
}

/// `evidence_codec::text`.
pub fn text(value: &crate::cbor::CborValue) -> crate::evidence_codec::Result<&str> {
    crate::evidence_codec::text(value)
}

/// `evidence_codec::bytes`.
pub fn bytes(value: &crate::cbor::CborValue) -> crate::evidence_codec::Result<&[u8]> {
    crate::evidence_codec::bytes(value)
}

/// `DeltaSet::without_verified_ids` as a free function. It removes the members with these ids
/// from a copy of `set` and inserts none, so every member it keeps was verified when it entered
/// `set`. It is for the peer tier only, to copy its own admitted state.
pub fn without_verified_ids(
    set: &crate::set::DeltaSet,
    ids: &std::collections::BTreeSet<&str>,
) -> crate::set::DeltaSet {
    crate::set::DeltaSet::without_verified_ids(set, ids)
}
