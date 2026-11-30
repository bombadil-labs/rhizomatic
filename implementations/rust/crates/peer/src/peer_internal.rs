//! The peer items that a higher tier calls and the facade does not publish (SPEC-19 PK-13,
//! `spec/19-packages.PROPOSAL.md` §10.3, D-6). Each function forwards to the item it names.
//! `contracts/command/rust-internal.json` names the owners that may import each one.

/// `materialization_source::decode_materialization_snapshot_evidence`: the only way to make a
/// [`crate::materialization_source::CaptureBasisChecker`].
pub fn decode_materialization_snapshot_evidence(
    input: &[u8],
    limits: crate::materialization_source::MaterializationSourceLimits,
) -> Result<
    (
        crate::materialization_source::MaterializationSourceSnapshot,
        crate::materialization_source::CaptureBasisChecker,
    ),
    crate::materialization_source::MaterializationSourceError,
> {
    crate::materialization_source::decode_materialization_snapshot_evidence(input, limits)
}
