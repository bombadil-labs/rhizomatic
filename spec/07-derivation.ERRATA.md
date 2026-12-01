# ERRATA & Decisions — SPEC-7 (Derivation)

> The portability layer this file defers is now drafted:
> [07-derivation-abi.PROPOSAL.md](07-derivation-abi.PROPOSAL.md) (status: proposal, not adopted).

## G1 — v0 derived authors are native functions

SPEC-7 §7 already concedes that host-language-native functions are "conformant locally but not
portable claims-of-identity". v0 implements exactly that tier: a derived function is a host
closure `(HView, root) -> [substantive pointer lists]`, identified by a declared `fnId` entity
(the content-addressed WASM artifact replaces the declared id when the ABI lands). Everything
else in the lifecycle is implemented for real: binding installation, provenance emission,
emission policies, budgets, the loop guard, and pure-replay verification.

## G2 — The derivation host wraps the reactor

Folded into SPEC-7 §6 (2026-06-11); history in git.

## G3 — Provenance pointers and deterministic timestamps

Folded into SPEC-7 §5 (2026-06-11); history in git.

## G4 — Emission policies

Folded into SPEC-7 §5 (2026-06-11); history in git.

## G5 — Pure-replay verification

Folded into SPEC-7 §4 (2026-06-11); history in git.


## G6 — `rhizomatic.derived.from` is a hash, not the view (issue #168)

- §4 said that replay compares `rhizomatic.derived.from` with the input view's canonical hex.
- §5, SPEC-2 §3 and the ABI proposal say that the pointer carries a content hash.
- Both implementations followed §4. The pointer held the canonical hex of the queued snapshot.
- When an earlier binding in the same drain had changed the watched view, that snapshot was not
  the view that the function read. In each other case, the two were the same view.
- Each derived delta held the content of each input delta as the HView renders it: its id,
  author, pointers, timestamp and signature.
- Decision: the pointer is the content address of the canonical HView bytes of the view that the
  function read.
- §4 now says "content hash". No migration ships.
- The id changes for each derived delta that carries `rhizomatic.derived.from`.
- The id also changes for each delta that the host builds to name such a delta, for example a
  policy negation.
- A suspension delta keeps its id.
- The Lean 4 kernel of GitHub user stevefan found this (finding 3).
