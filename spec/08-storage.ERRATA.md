# ERRATA & Decisions — SPEC-8 (Storage Profile / Packs)

## P1 — v0 pack format

Folded into SPEC-8 §3 (2026-06-11); history in git.

## P2 — The two invariants, operationalized

Folded into SPEC-8 §2 (2026-06-11); history in git.

## P3 — Deferred physical conveniences

The random-access index (`deltaId -> (section, offset)`), shared dictionaries (`dictRef`), and
ranged/partial reads are deferred: v0 packs decode wholesale in memory, so the index buys nothing
yet. They return when packs become reactor checkpoints over real I/O. Repacking is trivially
semantics-free in v0 because pack bytes are a pure function of the delta set (same set ⇒ same
bytes; the spec's repacking latitude becomes interesting only with physical layout choices).

## P4 — Grammar/vector reconciliation from the Elixir witness bring-up (2026-07-16, issue #19)

The first witness built from spec + vectors alone could not reproduce `packHex` from SPEC-8 §3's
grammar — the pinned vector's bytes were the real spec (issue #19, FINDINGS F2–F4, F7). Folded
into §3: the `"i"` stored-id field in both record shapes (the §4 fsck presupposed it; the grammar
omitted it), the `strings` table's raw-bytewise sort order (two plausible orders exist in-repo
and they diverge whenever lengths differ), the normative enumeration of interned string sources,
and a note that `"version": 1` encodes as a float (the profile has no integer encoding). The
missing `l0-pack/pack-bytes.json` promised by D12 and the vectors README since 0.4 (F1) is now
generated, and all three witnesses consume it. Verdict on the experiment: the pack layout was
the thinnest part of the suite; everything else at L0 was implementable from spec text.

## P5 — Envelopes win; what counts as a manifest (2026-07-16, issue #19 F6)

Folded into §3.1. A manifest claimed as a member of another manifest stays hydrated in
`envelopes` (both prior witnesses already behaved this way; now normative). Manifest-ness for
the partition = at least one `rhizomatic.txn.member` pointer with a DeltaRef target. A vector
exercising manifest-claiming-a-manifest is still owed — currently pinned only by per-witness
behavior.

## P6 — MemberRecord `dt` is lossy (issue #19 F5); settled 2026-12-11 (issue #249)

`dt = member.t − manifest.t` and `manifest.t + dt` are f64 operations. For distant timestamps the
round trip is inexact. Example: a manifest at `1e30` and a member at `1765000000000`, or a
manifest at `1e20` and a member at `1`. The order matters: a manifest at `1` and a member at
`1e300` round-trips. For timestamps of opposite sign near the largest double, `dt` overflows to an
infinity, and the packer cannot encode it. The two cases failed differently. With an inexact
finite `dt`, the packer wrote a pack that its own §4 check refused. With an infinite `dt`, the
packer failed while it encoded the pack.

This entry once called the case "unreachable for realistic milliseconds-since-epoch values". That
premise failed. Packs now carry admitted remote deltas, and SPEC-1 permits any finite timestamp.
Issue #249 showed the harm. One admitted manifest with a far timestamp, over a delta that the
peer held, made the peer's single-peer image or ordinary journal unopenable after a restart.

**Decision.** The second candidate, as a MUST, in SPEC-8 §3.1: the packer keeps the MemberRecord
only when `manifest.t + (member.t − manifest.t)` equals `member.t` as a number. Otherwise it stores
the member in `loose`, hydrated. The comparison is numeric: −0 equals +0, as the canonical
encoding normalizes −0, and an infinite sum is never equal. Only the first claiming manifest is
checked; the packer does not try another one.

Why not the first candidate, an optional absolute `"t"` in MemberRecord: it adds a key to the
wire grammar. The Haskell, Python and Go readers refuse an unknown key, so it is a format change.
The chosen rule uses only the grammar that exists. Every existing vector keeps its pack bytes,
because each of their members round-trips. No reader checked that a loose delta is unclaimed,
except the Python reader, which packs the set again and compares the bytes. It follows its packer.
The Go witness had already chosen this reading (its GUESSES G25). The Python witness had refused
to pack (its GUESSES G21).

Vector: `l0-pack/pack-far-timestamp.json`. It holds two far members, one overflowing member, a
member whose first claiming manifest is far and whose second is near, and one near member that
keeps the `dt` form.
