//! The store items that a higher tier calls and the facade does not publish (SPEC-19 PK-13,
//! `spec/19-packages.PROPOSAL.md` §10.3, D-6). Each function forwards to the item it names.
//! `contracts/command/rust-internal.json` names the owners that may import each one.
//! `advance_capture` stays off the package surface (SPEC-18 §4.6, "Captures move without a
//! write"): it can move a capture across a change that no one read.

/// `store_fresh::checked_through`.
pub fn checked_through(
    from: crate::store::Revision,
    to: crate::store::Revision,
    through: crate::store::Revision,
) -> Result<(), crate::store_fresh::StoreFault> {
    crate::store_fresh::checked_through(from, to, through)
}

/// `store_fresh::answered_only`.
pub fn answered_only(
    call: &'static str,
    asked: &[String],
    answered: Vec<String>,
) -> Result<(), crate::store_fresh::StoreFault> {
    crate::store_fresh::answered_only(call, asked, answered)
}

/// `store_fresh::advance_capture`. The caller read the feed over the moved range and found no
/// record that touched the capture.
pub fn advance_capture(
    capture: &crate::store_fresh::Capture,
    history: &str,
    revision: crate::store::Revision,
) -> Result<crate::store_fresh::Capture, crate::store::StoreError> {
    crate::store_fresh::advance_capture(capture, history, revision)
}

/// `store_fresh::on_snapshots`.
pub fn on_snapshots<T>(
    peer: &dyn crate::store::PeerStore,
    snapshots: usize,
    body: impl FnMut(&dyn crate::store::Snapshot) -> Result<T, crate::store_fresh::FeedError>,
) -> Result<T, crate::store_fresh::FeedError> {
    crate::store_fresh::on_snapshots(peer, snapshots, body)
}

/// `store_fresh::json_revision`.
pub fn json_revision(value: &serde_json::Value) -> Option<u64> {
    crate::store_fresh::json_revision(value)
}
