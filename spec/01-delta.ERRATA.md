# ERRATA & Decisions — SPEC-1 (Delta Layer)

Per the README "Rules of engagement" and [CLAUDE.md](../CLAUDE.md): where implementation meets a gap
or contradiction in the spec, we record it here, resolve it explicitly, and let the conformance
vectors pin it. Nothing here is silently encoded into one implementation.

SPEC-1 specifies the *abstract* delta structure and mandates "deterministic CBOR (RFC 8949 §4.2.1)"
but does not give the *concrete* CBOR layout of pointers/targets or the number-encoding rule. The
decisions below fill that gap for **v0**. They are pinned by `vectors/l0-delta/` and are revisitable
(a change is a vector regen, cheap while pre-conformance).

## D1 — Number encoding (numbers are floats only)

Folded into SPEC-1 §4.1 (2026-06-11); history in git.


## D2 — String encoding

Folded into SPEC-1 §4.1 (2026-06-11); history in git.


## D3 — Boolean encoding

Folded into SPEC-1 §4.1 (2026-06-11); history in git.


## D4 — Map key ordering

Folded into SPEC-1 §4.1 (2026-06-11); history in git.


## D5 — Pointer & target layout

Folded into SPEC-1 §4.1 (2026-06-11); history in git.


## D6 — `claims` layout

Folded into SPEC-1 §4.1 (2026-06-11); history in git.


## D7 — Content address (`id`)

Folded into SPEC-1 §4.1 (2026-06-11); history in git.


## D8 — Author encoding for signed deltas

Folded into SPEC-1 §5 (2026-06-11); history in git.


## D9 — Signature definition

Folded into SPEC-1 §5 (2026-06-11); history in git.


## D10 — Set digest (PROVISIONAL helper — confirmed 2026-06-11: stays provisional until sublinear reconciliation exists)

`digest(S)` = `contentAddress( canonical CBOR array of S's id strings, sorted lexicographically )`.
A cheap canonical fingerprint of set membership, used by the implementations to compare delta sets
(CRDT property tests, parity checks). It is **NOT** the SPEC-6 §4 reconciliation digest — that
Merkle/IBLT construction is still an open question there. Pinned by
`vectors/l0-delta/set-digest.json` only so both implementations agree while it remains a helper;
promotion to normative status is a SPEC-6 decision.

## D11 — NFC is validated at the boundary, not repaired at encode time

Folded into SPEC-1 §4.1 (2026-06-11); history in git.


## D12 — The `bytes` target kind (2026-07, issue #7, 0.4)

Resolves SPEC-1 §10's binary-primitives open question. A **fourth `Target` kind** for raw byte
payloads with a required, in-kind `mime` — **not** a fourth `Primitive`. Normative text folded
into SPEC-1 §2 / §2.1 / §4.1 / §4.2; recorded here for the decisions and their rationale, pinned
by `vectors/l0-delta/deltas-bytes.json` (+ appended `cbor-primitives.json` / `deltas-invalid.json`,
and downstream `l0-pack/pack-bytes.json`, `l1-eval/eval-bytes.json`). Strictly additive: no
existing vector entry changes, no content address moves.

- **Bytes, not a primitive.** `Primitive = string | number | boolean` is untouched on purpose:
  bytes enter no order, predicate, merge-fold, term constant, or hole binding (SPEC-2 §3,
  SPEC-5 §3), so keeping them out of `Primitive` means L2 grammar grows by zero. A bytes target
  is a literal — no `context`.
- **`mime` REQUIRED, no default.** A default (`application/octet-stream`) would invite silently
  untyped blobs; an author who doesn't know the type says so out loud and signs it. Non-empty,
  NFC (D11), case-sensitive and otherwise opaque — never lowercased, because lowercasing is repair
  and `image/PNG` ≠ `image/png` is the same honesty as two MIME types being two claims. Informative
  SHOULD: the lowercase IANA form.
- **Identity = hash of the raw bytes.** The payload enters the preimage only as a definite-length
  CBOR byte string (major type 2, shortest head) inside `{ "mime": tstr, "value": bstr }` (keys
  sorted per D4). No payload-level content address at L1 — that is the next rung of the storage
  ladder (§10). Zero-length is legal (`0x40`). The codecs' prior "major type 2 is outside the
  profile" rejection now becomes an accepted case — the very branch that makes pre-0.4 peers fail
  closed on bytes (SPEC-6).
- **JSON transport = canonical base64url** (RFC 4648 §5, unpadded): no `=`, alphabet
  `A–Z a–z 0–9 - _`, length ≢ 1 (mod 4), trailing unused bits zero. Reject-never-repair on every
  violation (SPEC-4 §2), even though identity is over the raw bytes — laxity is how witnesses
  drift. Encoding is canonical by construction; decoding validates it.


## D13 — Ed25519 verification pinned to the strict criterion (2026-07-16, issue #20)

Normative text folded into SPEC-1 §5.1; recorded here for the decision and its rationale, pinned
by `vectors/l0-delta/deltas-sig-edge.json`.

The two witnesses verified under different acceptance criteria — TS on `@noble/curves`' default
(ZIP215: cofactored, permissive about non-canonical encodings), Rust on `ed25519-dalek`'s
`verify_strict` (cofactorless, rejecting non-canonical encodings and small-order components).
Honest signatures verify identically under both, so every prior vector passed in both witnesses;
the divergence was confined to adversarial edge cases (ed25519-speccheck territory) — and a
delta one conformant witness admits and the other refuses is a federation split.

**Decision (Myk, issue #20): strict.** Rationale: matches the house aesthetic — the boundary
refuses weirdness rather than normalizing it (NFC validated never repaired, ids must recompute,
b64u canonical or rejected). ZIP215's distinguishing virtue is that it names an unambiguous
criterion all verifiers can share; *any* pin achieves that, and this repo's criterion is the
SPEC-1 §5.1 text itself, not a library default. Both witnesses now implement the five checks
explicitly (canonical `S`, canonical `A`/`R` encodings, no small-order `A`/`R`, cofactorless
equation) rather than calling a library's opinion of "strict", because strictness varies subtly
between libraries. Small-order components are rejected; a large-order point carrying torsion is
decided by the cofactorless equation alone — `deltas-sig-edge.json` pins both sides of that
boundary, including the case a cofactored (ZIP215-style) verifier would accept and a strict
verifier refuses.

## D14 — Host-boundary numeric policy: reject native integer terms (2026-07-16, issue #19)

Normative text folded into SPEC-1 §4.1; recorded here for the decision. SPEC-1 pinned the
*bytes* (floats only, no integer major types) but not what a witness does when handed a **native
integer term** at claim construction — a question only askable in hosts that have one (the BEAM,
Python, Ruby; JS cannot ask it, which is why the spec was silent until a BEAM witness was
proposed). Three candidate policies existed: reject, always-coerce, coerce-iff-exact.

**Decision: reject, with one blessed coercion point.** Always-coerce silently destroys integers
above 2^53 and — worse — makes `42` and `42.0` (distinct terms and distinct map keys on the
BEAM) name the same claim, breaking the "in-memory equality is byte equality" invariant the NFC
rule exists to protect. The JSON debug profile parser is the one blessed coercion point, because
a JSON integer token is unambiguously a float spelling (JSON has one number type; the vectors'
own `"timestamp": 0` already requires it). Values not exactly representable as f64 reject
everywhere, always. Pinned by the `number-integer-spelling` vector (profile half) and
per-witness boundary tests (native-term half). If a consumer someday needs true arithmetic
integers or decimals, the path is an additive, shape-distinguishable target kind (the D12
`bytes` precedent) — never a repin of the number model.

## D15 — OPEN: the Unicode version behind NFC validation (raised 2026-07-16, issue #19)

"Is this string NFC?" is answered by a Unicode data table, and the witnesses consult different
ones: host ICU (TS — Node 22 ships Unicode 15.1), the `unicode-normalization` crate's pinned
tables (Rust), OTP's own (Elixir). Unicode's stability policy guarantees normalization is stable
for **assigned** code points, so the divergence surface is exactly the *unassigned* ones: a code
point unassigned in version X passes NFC validation under X's tables, but may gain a canonical
decomposition when a later version assigns it — admitted by one witness, refused by another.

The candidate fixes trade differently: **(a)** pin an exact Unicode version normatively — fully
convergent, but no host library exposes "validate per version N", so every witness hand-rolls an
unassigned-ranges table; **(b)** reject strings containing code points unassigned per the
witness's own tables — fail-closed and matches the house aesthetic, but acceptance still varies
with table freshness; **(c)** document the seam and accept it — cheapest, but it is a standing
exception to P5 determinism. The issue's "one sentence in SPEC-1 closes it" underestimated:
whose tables answer the question is a real tradeoff. **Unresolved — needs Myk's pick.** Until
then the normative text stands as-is (NFC per the witness's tables), and the divergence window
is code points newer than the oldest witness's tables.

## JSON debug profile (for vectors)

Folded into SPEC-1 §4.2 (2026-06-11); history in git.

## D16 — Strings are byte-honest: NFC demoted to authoring hygiene; D15 resolved by dissolution (2026-07-30, issue #36)

**Decision (Myk): leave it open.** The D11/D15 regime — NFC as a validated MUST, answered by
whatever Unicode tables a witness happens to carry — is replaced by **byte-honesty**: L1 admits
any valid UTF-8; the bytes the author wrote are the bytes that hash; no witness consults Unicode
tables anywhere in the kernel. Normative text folded into SPEC-1 §2.1/§4.1, SPEC-2 §3/§9
(E22), SPEC-4 §6, SPEC-5 §6.

Why the MUST had to go, from the user's chair: a string their software legitimately produced
(macOS file APIs emit NFD) hits a rejection they cannot understand — and under D15's table seam,
a rejection that *varies by machine*: a newer-tabled witness refuses a delta an older one
admitted, an admission split of exactly the kind D13 was pinned to prevent for signatures.
Rejection-on-normalization bought no convergence (the seam) and no security (homoglyphs were
never canonical-equivalents), at real UX cost.

What byte-honesty buys and costs:

- **P5 is fully restored, not weakened.** Same bytes ⇒ same hash ⇒ same evaluation, on every
  machine, forever. Determinism never depended on NFC; it depended on everyone judging the same
  bytes the same way. The kernel is now **Unicode-version-independent** — D15 is not answered
  but dissolved (the Haskell witness deleted its generated UCD tables; the Rust witness dropped
  `unicode-normalization`; no witness ships tables at all).
- **The worst case is data quality, not divergence:** canonically-equivalent spellings are two
  claims — the same honesty as `image/PNG` ≠ `image/png` (D12), with the same standing remedies
  (aliases, lint, `conflicts` visibility). The consumer playbook is tiered in SPEC-5 §6:
  normalize-on-write → query-time expansion → alias sentinel → renderer-level display
  normalization. The loud-vs-quiet trade is real (a write-time rejection was explicable; a
  read-time miss is silent) and is why the authoring SHOULD lives in mutation helpers, where the
  common case converges without coercing anyone.
- **Term-side symmetry (E22):** parse-time NFC normalization of term strings is likewise removed
  — a normalized term silently changes which data it matches. Byte-honest on both sides of every
  comparison.
- **Transition:** a loosening — previously-rejected inputs become valid; no existing canonical
  bytes move. Witnesses predating this erratum fail closed on newly-legal deltas (the standard
  version-skew story). Vectors: `author-not-nfc` left `deltas-invalid.json`; the
  `unicode-non-nfc-spelling` positive vector pins a decomposed spelling with its own id,
  distinct from its composed sibling.

## D15 status note

D15 above remains as the record of the question; its resolution is D16 — the question was not
answered but removed. No pinned Unicode version exists because nothing consults one.

## D17 — v0 CBOR reader depth limit (2026-09, step-6 recovery)

The v0 CBOR profile reader MUST reject an item nested more than 256 levels below the outermost
item (depth 0). Arrays and maps each add one level for their contained items, including map keys.
This is a decode resource boundary, not a change to the canonical encoding of accepted values.
The same bound applies when CBOR appears inside a pack or peer-state image. Readers MUST reject
before recursion can exhaust the host stack or an advertised container length can reserve memory
far beyond the bytes present. Shared malformed-length and nesting vectors pin all four witnesses.

## D18 — A decoder keeps every code point of a text string (2026-12-07, issue #215)

SPEC-1 §4.1 said that no witness normalizes a string at validation or at encode. It did not say
the same for decode. The TypeScript decoder removed one leading U+FEFF from each text string: its
`TextDecoder` lacked `ignoreBOM: true`. The Rust decoder kept the character. So the two witnesses
read different claims from the same canonical bytes, and the TypeScript id check failed.

**Decision.** A decoder keeps every code point of a text string, a leading U+FEFF too. It
removes, replaces and normalizes nothing. It refuses invalid UTF-8 (fatal decode); it never
substitutes U+FFFD. Byte-honesty (D16) holds on both sides of the bytes.

No canonical bytes change. `vectors/l0-delta/deltas-text.json` pins the rule for all four
witnesses: each case must encode to its bytes, and its bytes must decode and encode back unchanged.
GPT-6.2 Astra found the fault in the review of PR #214.

## D19 — A verifier refuses an author key or `sig` that is not lowercase hex (2026-12-11, issue #250)

SPEC-1 §5 says that the author of a signed delta is `ed25519:` plus the lowercase hex of the key,
and that `sig` is lowercase hex. It did not say what a verifier answers for another form. The
witnesses split. TypeScript `verifyDelta` and Rust `verify_delta` decode hex in either case and
answer `verified`. Elixir, Python and Go answer `invalid`. Haskell returned an error for upper-case
hex and for an author without the exact `ed25519:` prefix.

**Decision.** The author of a signed delta must be `ed25519:` followed by 64 lowercase hex
characters. Its `sig` must be 128 lowercase hex characters. Any other form names no key or no
signature. Verification answers `invalid`. That is a verdict, not an error, and it never folds the
case. §5.1 holds the same rule for points and scalars: the boundary refuses and does not normalize.

Seven cases of `vectors/l0-delta/deltas-sig-edge.json` pin the rule for all six witnesses. Two
hold bytes that verify, spelled in upper case: `sig-edge-uppercase-sig` and
`sig-edge-uppercase-author`. Five write test-key-1 as the author in another form: an upper-case
prefix, no prefix, another prefix, a key of 31 bytes, and a key after `0x`.

**The legacy verifiers.** TypeScript `verifyDelta` and Rust `verify_delta` keep their answer for
now. Journal and state readers call them on stored rows, so a change could refuse a store that
opens today. The whole rule is `verifyCanonicalDelta` and `verify_canonical_delta`. Each of the two
witnesses reads the L0 cases through it.

**What the rule covers at admission (amended 2026-12-13, issues #272 and #275).** Each path that
takes an offered delta uses the whole rule:

- the loose and the bundle entry gate (SPEC-6 vNext §2 step 1);
- `ingest`, `ingestBatch` and `ingestBundle` of a reactor (SPEC-4 §2), and so the v0 sync wire.

Before this amendment, the bundle gate and the reactor used the legacy verifier. A copy in
upper-case hex that arrived first took the id, and the true delta was a duplicate.

One path is not covered. A journal that already holds such a row still opens, and its source
capture answers `source-unavailable`. Whether the legacy verifiers change is open (issue #272).

**Principal reads (2026-12-13, issue #275).** A principal read uses the whole rule, for evidence
and for each negation that a portable suppression policy honors (SPEC-14 ERRATA P2).
