# Guess log of the Go witness

This witness was built under the clean-room rule of 2026-12-10. The builder read `spec/`,
`vectors/`, `AGENTS.md`, `docs/process/agent-rules.md`, `docs/vnext-language.md`,
`.github/workflows/ci.yml` and `tools/check-all.mjs`. It read no other witness.

Each entry is a place where the spec and the vectors did not decide the next line of code.
Each entry was written when the question came up, before a reading was tested against a vector.
The line "What settled it" was completed after the test.

**A note on the two sessions.** A first session wrote G1 to G29, `jsonstrict/`, `cbor/` and
`blake3/`, then stopped at a usage limit. Its entries G6 to G28 name files (`delta/`, `pack/`,
`ed25519strict/`) that did not exist when the second session began. Some of its "What settled it"
lines claimed a vector result that no code had produced yet. The second session wrote that code,
ran every vector, and checked each such claim. Each corrected entry says so.

Public sources used: RFC 8949 (CBOR), RFC 8032 (Ed25519), RFC 4648 (base64url), RFC 8259 (JSON),
the BLAKE3 specification and its official `test_vectors.json`, and the Go 1.27 documentation.

---

## Level 0: JSON input

### G1: Does the JSON debug profile refuse an object that has the same key twice?
- Where: SPEC-1 §4.2; `jsonstrict/json.go`, `parseObject`.
- The question: `{"timestamp":0,"timestamp":1,...}` is legal JSON text for most parsers. Go's
  `encoding/json` keeps the last value and says nothing. My parser had to accept or refuse.
- What the spec says: "The profile is closed ... A parser MUST reject any other key". It says
  nothing about a repeated key.
- Readings: (a) refuse; (b) last value wins; (c) first value wins.
- My choice: (a). SPEC-1 §4.2 says "laxity is repair". Readings (b) and (c) give two different
  deltas from one text in two witnesses.
- What settled it: nothing. No file in `vectors/l0-delta/` has a repeated key.
- Proposed spec text: "A JSON object with a repeated key is malformed. A parser MUST reject it."

### G2: What does the profile parser do with a `\uD800` escape that has no partner?
- Where: SPEC-1 §2.1 and §4.1; `jsonstrict/json.go`, `parseString`.
- The question: JSON text can spell a lone surrogate. UTF-8 cannot hold it. Go's
  `encoding/json` replaces it with U+FFFD and says nothing. It does the same for invalid UTF-8
  bytes in the JSON text.
- What the spec says: strings are "valid UTF-8", and ERRATA D18 says a decoder "never
  substitutes U+FFFD". D18 speaks about the CBOR decoder, not about the JSON profile.
- Readings: (a) refuse the text; (b) substitute U+FFFD, as the host library does.
- My choice: (a). A substitution is a repair. I wrote a strict JSON parser, because the standard
  one cannot refuse these inputs.
- What settled it: nothing. No vector holds a lone surrogate or invalid UTF-8 in JSON.
- Proposed spec text: "The JSON profile parser MUST reject a lone surrogate escape and invalid
  UTF-8. It never substitutes U+FFFD."

### G3: Is a JSON integer token above 2^53 rounded, or refused?
- Where: SPEC-1 §4.1 ("host-boundary numeric policy") and §4.2; `jsonstrict/json.go`, `parseNumber`.
- The question: the token `9007199254740993` (2^53 + 1) has no exact f64. Two sentences apply.
- What the spec says: §4.2: "JSON number parsing MUST be correctly rounded (nearest f64,
  ties-to-even)". §4.1: "Values not exactly representable as an f64 are rejected everywhere,
  always — never rounded."
- Readings: (a) round every token, as §4.2 says, so `9007199254740993` becomes
  `9007199254740992`; (b) refuse an integer token that is not exact, as §4.1 says; (c) refuse
  every token that is not exact, which would refuse `0.1`, so the vectors exclude it.
- My choice: (a). The vector `float-point-one` shows that rounding is the rule for fractions.
  I read the §4.1 sentence as a rule for native integer terms, not for JSON tokens.
- What settled it: nothing. No vector has an integer token above 2^53.
- Proposed spec text: "In the JSON profile every number token is rounded to the nearest f64. The
  rule 'never rounded' applies only to a native integer term of the host."

### G4: Is a JSON number token that overflows f64 refused by the parser?
- Where: SPEC-1 §2.1; `jsonstrict/json.go`, `parseNumber`.
- The question: `1e400` is a legal JSON token. Correct rounding gives +Infinity.
- What the spec says: "implementations MUST reject NaN and ±Infinity at ingestion".
- Readings: (a) refuse `1e400` at the parser; (b) parse to the largest finite f64.
- My choice: (a). Reading (b) is a repair. A token that underflows, such as `1e-400`, rounds to
  zero and is accepted, because zero is its nearest f64.
- What settled it: nothing. No vector has an overflowing token.
- Proposed spec text: "A number token whose nearest f64 is infinite MUST be rejected."

### G5: How deep can JSON input nest before the parser refuses it?
- Where: nothing in the spec; `jsonstrict/json.go`, `maxDepth`.
- The question: a recursive parser needs a depth limit. ERRATA D17 gives 256 for the CBOR
  reader. No text gives a limit for JSON.
- What the spec says: nothing.
- Readings: no limit; 256, to match D17; a larger host limit.
- My choice: 512 levels. A claims object needs 4 levels. A term of SPEC-2 can nest more.
- What settled it: nothing.
- Proposed spec text: "A JSON profile parser MUST accept at least N levels of nesting and MAY
  reject deeper input", with a stated N.

## Level 0: claims

### G6: Can Go keep the rule "reject native integer terms" (ERRATA D14)?
- Where: SPEC-1 §4.1; `delta/claims.go`, `Num`.
- The question: Go is statically typed. `Num(f float64)` cannot receive an `int` variable; the
  compiler refuses it. But Go converts an untyped constant without a word: `Num(42)` compiles,
  and `Num(9007199254740993)` compiles and rounds.
- What the spec says: "in hosts whose native numeric terms distinguish integers from floats ...
  claim-construction APIs MUST reject native integer terms rather than coerce them".
- Readings: (a) a typed `float64` parameter satisfies the rule, because an integer-typed value
  cannot enter; (b) the rule also covers untyped constants, which Go cannot detect at run time.
- My choice: (a). The target type is a closed struct. One API does take `any`: the JSON profile
  reader, `delta.ClaimsFromJSON` and `delta.TargetFromJSON`. It accepts only the types that the
  JSON parser makes, so a Go `int`, `int64` or `float32` is refused. `delta/boundary_test.go`,
  `TestNativeIntegerRefused`, holds that test.
- Correction (second session): the first session wrote "no API takes `any`" and named a boundary
  test that did not exist. The reader takes `any`, and its first draft fell through to a type
  assertion that would panic on a Go `int`. The default case now refuses it.
- What settled it: nothing. The spec says that this half "lives as per-witness boundary tests".
- Proposed spec text: "In a statically typed host, a claim API that takes only the host's f64
  type satisfies this rule. An untyped numeric literal of the host is outside the rule."

### G7: Must a DeltaRef's `delta` be a well-formed content address?
- Where: SPEC-1 §2 and §4.1; `delta/claims.go`, `Validate`.
- The question: the structure says `delta: Hash`. The validator had to accept or refuse
  `{"delta": "not-a-hash"}`.
- What the spec says: "`DeltaRef` vs `EntityRef` are structurally distinct ... never inferred
  from the shape of an id". No sentence gives the form that the string must have.
- Readings: (a) any string; (b) exactly `1e20` and 64 lowercase hex characters; (c) any
  lowercase hex multihash.
- My choice: (a), any string, empty too. The vectors `delta-target-unknown-key` and
  `target-ambiguous-id-and-delta` use `"1e2000"`, which is not 34 bytes. They are refused for
  another reason, so they prove nothing, but they suggest that the authors did not think of the
  form. A dangling reference is legal, so a malformed one costs nothing at L1.
- What settled it: nothing. No positive vector has a malformed hash, and no invalid vector has
  one as its only fault.
- Proposed spec text: "A DeltaRef's `delta` MUST be `1e20` followed by 64 lowercase hex
  characters; any other string MUST be rejected", or the opposite sentence.

### G8: Can an entity id or a DeltaRef hash be the empty string?
- Where: SPEC-1 §2.1; `delta/claims.go`, `Validate`.
- The question: `{"id": ""}` reaches the validator.
- What the spec says: "`role` and `context` MUST be non-empty". The author is non-empty by §5
  and the vector `author-empty`. Nothing is said for `id` and `delta`.
- Readings: (a) accept the empty id; (b) refuse it, by analogy with role and context.
- My choice: (a). The spec lists the fields that must be non-empty, and `id` is not in the list.
  An empty string primitive is legal (`tstr-empty` in `cbor-primitives.json`).
- What settled it: nothing.
- Proposed spec text: "An EntityRef `id` MUST be non-empty", or "MAY be empty".

### G9: Can `timestamp` and `validFrom` be negative or fractional?
- Where: SPEC-1 §2 and §2.1; `delta/claims.go`, `Validate`.
- The question: `timestamp` is "milliseconds since Unix epoch". The validator had to decide on
  `-1` and `0.5`.
- What the spec says: "`timestamp`, `validFrom`, and `validUntil` are finite numbers".
- Readings: (a) every finite f64; (b) non-negative; (c) integral.
- My choice: (a).
- What settled it: nothing. Every vector uses a non-negative integer.
- Proposed spec text: "Any finite f64 is a legal time value, negative and fractional values too."

### G10: Are `-0` and `0` the same claim in memory, or only in bytes?
- Where: SPEC-1 §4.1; `delta/claims.go`, `Validate` and `cbor/encode.go`.
- The question: "`-0.0` normalizes to `+0.0` before encoding". Go keeps `-0.0` as a distinct
  f64. The claims value could keep it, or the constructor could normalize it.
- What the spec says: only the encoding rule.
- Readings: (a) normalize at construction, so the held value equals the decoded value; (b)
  normalize only inside the encoder.
- My choice: (a), and the encoder normalizes too. A later layer that prints or compares the
  number then never sees `-0`.
- What settled it: nothing. No vector has `-0`.
- Proposed spec text: "A claim constructor replaces `-0.0` with `+0.0`. No layer above L1 can
  observe `-0.0`."

### G11: Does Go's string type force a UTF-8 check that the spec never states as a step?
- Where: SPEC-1 §2.1; `delta/claims.go`, `Validate`; `cbor/encode.go`, text.
- The question: a Go `string` is a byte sequence. It can hold invalid UTF-8. A JS string cannot
  (it holds UTF-16, and has the lone-surrogate problem in place of this one).
- What the spec says: role, context and mime "MUST be ... valid UTF-8 strings". Nothing is said
  for the author, an entity id or a string primitive, but they "encode as definite-length CBOR
  text strings".
- Readings: (a) check every text field; (b) check only the three named fields.
- My choice: (a). A CBOR text string with invalid UTF-8 is not well-formed, and D18 makes the
  decoder refuse it. An encoder that emitted it would write bytes that no witness reads.
- What settled it: nothing in the vectors. The CBOR rule of RFC 8949 §3.1 supports (a).
- Proposed spec text: "Every text field of a delta MUST be valid UTF-8. A host whose string type
  can hold other bytes checks this at claim construction."

## Level 0: CBOR

### G12: Does the CBOR reader refuse input that the canonical encoder never writes?
- Where: SPEC-1 §4.1, ERRATA D17 and D18; `cbor/decode.go`.
- The question: the reader meets a float that is not in its shortest form, a length head that is
  not the shortest, map keys out of order, a repeated key, `-0.0`, a NaN, an integer major type,
  a tag, `null`, an indefinite length, or bytes after the item.
- What the spec says: SPEC-4 §2: "L1 checks: canonical form". D12 says the codecs had a "major
  type 2 is outside the profile" rejection. D17 gives the depth limit. D18 gives the text rule.
  SPEC-1 §4.1 says "indefinite lengths are forbidden". No text lists what the reader refuses.
- Readings: (a) strict: refuse everything that `encode(decode(x)) == x` would not hold for; (b)
  lenient: accept any well-formed CBOR in the profile's types and let the id check find the
  difference; (c) a mix, for example accept unsorted keys but refuse integers.
- My choice: (a). The reader returns an error for each form above. With (b), a pack with a
  non-canonical float would decode to the same deltas but carry another `packId`.
- What settled it: nothing for most forms. `cbor-invalid-length.json` and `cbor-nesting.json` pin
  only the length and depth cases.
- Proposed spec text: a list in SPEC-1 §4.1: "A reader MUST reject: a head or float that is not
  in shortest form, NaN, an infinity, negative zero, map keys that are not in strictly ascending
  encoded order, a key that is not a text string, major types 0, 1 and 6, every simple value but
  true and false, an indefinite length, and bytes after the item." Add one vector for each.

### G13: Are the error strings of `cbor-invalid-length.json` and `cbor-nesting.json` normative?
- Where: `vectors/README.md` (no entry for these two files); `cbor/decode.go`.
- The question: the files hold `"error": "cbor: unexpected end of input"` and `"expected":
  "cbor: nesting depth exceeded"`. For `deltas-invalid.json` the README says "error messages are
  not pinned". For these files it says nothing, and it does not list them in the layout.
- What the spec says: ERRATA D17: "Shared malformed-length and nesting vectors pin all four
  witnesses." It does not say that they pin the message.
- Readings: (a) a witness must return these exact strings; (b) a witness must only refuse.
- My choice: my errors carry these exact strings, and the test compares them. It costs nothing
  and satisfies both readings.
- What settled it: nothing.
- Proposed spec text: add both files to the layout of `vectors/README.md`, with their shape
  (`prefixHex` repeated `repeat` times, then `suffixHex`) and a sentence on the strings.

### G14: Which error does the reader give for a huge advertised length: "end of input" or a size error?
- Where: ERRATA D17; `cbor/decode.go`, `readArray` and `readMap`.
- The question: `9affffffff` announces 4294967295 items and holds none. D17 says a reader must
  reject "before ... an advertised container length can reserve memory". The reader must decide
  when to fail and with which error.
- What the spec says: the quote above. The vector says "cbor: unexpected end of input".
- Readings: (a) compare the count with the bytes that remain, and fail at once; (b) read items
  one by one without a reservation, and fail at the first missing item.
- My choice: (a). Each item takes at least one byte, so a count above the remaining bytes can
  never be satisfied. Both readings give the same error here.
- What settled it: vector, `cbor-invalid-length.json`, all three cases (for the error name).
- Proposed spec text: none needed beyond G13.

### G15: The `bstr` rows of `cbor-primitives.json` spell bytes as hex, not as base64url.
- Where: `vectors/README.md`; `cbor/cbor_test.go`.
- The question: a `bstr` row has `"value": "01020304"`. The JSON debug profile spells bytes as
  base64url. The test had to choose a decoder for `value`.
- What the spec says: the README: "Binary values ... are encoded as lowercase hex strings". It
  does not describe the row shape `{name, kind, value, hex}` of this file.
- Readings: (a) hex, by the general README rule; (b) base64url, by SPEC-1 §4.2.
- My choice: (a).
- What settled it: vector. `bstr-4byte` has value `01020304` and hex `4401020304`; base64url
  would give 6 bytes.
- Proposed spec text: describe the row shape in the README, and say "a `bstr` value is hex".

## Level 0: identity and signatures

### G16: What is the verdict for a signed delta whose author is not a lowercase `ed25519:` key?
- Where: SPEC-1 §5; `delta/sign.go`, `VerifySignature`.
- The question: a delta carries a `sig`, and its author is `did:key:zAuthorA`, or
  `ed25519:8A88…` in upper case, or `ed25519:` with 62 hex characters.
- What the spec says: "For a delta that carries ... a `sig`, `author` MUST be the string
  `"ed25519:"` + lowercase hex of the 32-byte Ed25519 public key".
- Readings: (a) the signature does not verify (verdict `invalid`); (b) the delta is malformed
  and is refused before verification; (c) upper-case hex is accepted and folded.
- My choice: (a). No key can be read from the author, so the signature cannot verify. Folding
  the case would be a repair.
- What settled it: since issue #250, SPEC-1 ERRATA D19 and the author cases of `deltas-sig-edge.json`.
- Proposed spec text: "A delta with a `sig` and an author that is not `ed25519:` plus 64
  lowercase hex characters fails verification."

### G17: Must `sig` be exactly 128 lowercase hex characters at the boundary?
- Where: SPEC-1 §5; `delta/sign.go`, `VerifySignature`.
- The question: the same signature in upper-case hex, or with 126 characters.
- What the spec says: "`sig`, when present, is the lowercase hex of the 64-byte Ed25519 ...
  signature".
- Readings: (a) refuse every other spelling; (b) accept upper case.
- My choice: (a): the verdict is `invalid`.
- What settled it: since issue #250, SPEC-1 ERRATA D19 and the case `sig-edge-uppercase-sig`.
- Proposed spec text: "A `sig` that is not 128 lowercase hex characters fails verification."

### G18: The shape of `deltas-sig-edge.json` is not in the README.
- Where: `vectors/README.md`; `delta/vectors_test.go`.
- The question: each case has `claims`, `id`, `sig`, `verdict` and `zip215Accepts`, and no
  `canonicalCborHex` and no `keyId`. The verdict is `verified` or `invalid`. The test had to
  decide what to compare, and what an `invalid` verdict covers.
- What the spec says: the README names the file and the flag `zip215Accepts`, and no shape.
- Readings: (a) recompute the id from the claims and compare it, then compare the verdict of the
  five checks; (b) compare only the verdict.
- My choice: (a). I map `verified` to "all five checks pass" and `invalid` to "one fails".
- What settled it: vector. All ten ids recompute, and all ten verdicts match, so (a) is
  consistent. (Checked by the second session: `delta/sign_test.go`, `TestDeltasSigEdge`.)
- Proposed spec text: add the shape and the two verdict words to the README.

### G19: Which integer does `k = SHA-512(R ‖ A ‖ M) mod L` read from the 64 hash bytes?
- Where: SPEC-1 §5.1 check 5; `ed25519strict/verify.go`.
- The question: the byte order of the 64-byte hash, and the byte order of `S`.
- What the spec says: `S` is "read little-endian". For `k` it gives only the formula.
- Readings: little-endian, as RFC 8032 §5.1.7 says; big-endian.
- My choice: little-endian, from RFC 8032.
- What settled it: spec, by reference: SPEC-1 §5 names RFC 8032. The vector
  `sig-edge-control-valid` confirms it.
- Proposed spec text: "`k` is the 64 hash bytes read little-endian, reduced mod L."

### G20: Is the set digest of ERRATA D10 over hex strings, and what is the digest of the empty set?
- Where: ERRATA D10 (SPEC-1); `delta/set.go`, `Digest`.
- The question: "canonical CBOR array of S's id strings, sorted lexicographically". The ids
  could be text strings of 68 hex characters or byte strings of 34 bytes.
- What the spec says: the quote. The rule is in the ERRATA only, not in SPEC-1.
- Readings: (a) an array of text strings (the hex spelling); (b) an array of byte strings.
- My choice: (a), because it says "id strings" and the profile spells an id as hex text. The
  empty set gives `contentAddress(0x80)`.
- What settled it: vector, `set-digest.json`, for the non-empty case. Nothing for the empty set.
- Proposed spec text: move D10 into SPEC-1 §8 with the words "an array of text strings, each
  the 68-character hex id". Add the digest of the empty set to `set-digest.json`.

## Level 0: packs

### G21: ERRATA-8 P4 says `"version": 1`; SPEC-8 §3 says `"version": 2`.
- Where: SPEC-8 §3 and ERRATA-8 P4; `pack/pack.go`.
- The question: the value of the `version` field.
- What the spec says: §3: `"version": 2, // ... encodes as float (f9 4000)`. P4: "a note that
  `"version": 1` encodes as a float".
- Readings: 1 or 2.
- My choice: 2. The spec body is newer than the erratum, and `f94000` is 2.0.
- What settled it: contradiction between the two texts; the vector `pack.json` holds
  `6776657273696f6ef94000`, which is `"version": 2.0`.
- Proposed spec text: correct P4 to say version 2, or mark it as history.

### G22: Does a reader refuse a pack whose version is not 2?
- Where: SPEC-8 §3; `pack/pack.go`, `Unpack`.
- The question: `"version": 1` or `3` in a pack that is otherwise well-formed.
- What the spec says: nothing about a reader and other versions.
- Readings: (a) refuse; (b) try to read.
- My choice: (a).
- What settled it: nothing.
- Proposed spec text: "A reader MUST reject a pack whose `version` is not 2."

### G23: Which checks does `Unpack` make beyond the content address of each record?
- Where: SPEC-8 §2 and §4; `pack/pack.go`, `Unpack`.
- The question: a pack can decode, and every record can rehydrate to its stored id, while the
  pack is not the bytes that the packer writes for that set. Examples: a `strings` table that is
  not sorted or holds an unused string; records out of id order; a member that could have been
  dehydrated but sits in `loose`; an explicit `"a"` equal to the manifest's author; `"dt": 0`.
- What the spec says: "a record that does not rehydrate to its canonical bytes fails the
  content-address check and the unpack MUST error". "everything else in this document is
  implementation latitude".
- Readings: (a) verify the ids only, plus what is needed to read safely (index ranges, key
  sets); (b) also demand `pack(unpack(x)) == x`.
- My choice: (a). The spec requires only the id check. A pack from a future packer with another
  layout choice stays readable. I refuse an unknown key and an index that is out of range, not
  an integer, or negative.
- What settled it: nothing. `invalid-index.json` pins only an out-of-range `s` index.
- Proposed spec text: say which of (a) and (b) is the rule, in SPEC-8 §4.

### G24: `invalid-index.json` is not in the README, and one case names a source that I cannot find.
- Where: `vectors/README.md`; `pack/pack_test.go`.
- The question: each case has `source`, `section`, `field`, `index`, `error` and `hex`. One
  `source` is `pack.json`; the other is `signed-singleton`, which names no file in `vectors/`.
  The test had to decide what to assert.
- What the spec says: the file's own `spec` field says "SPEC-8 §4". The README says nothing.
- Readings: (a) `Unpack(hex)` must fail, with the string in `error`; (b) it must only fail.
- My choice: assert the failure and the exact string `pack: s index out of range`. I do not use
  `source`, `section`, `field` and `index`; I read them as a description of how the generator
  damaged the pack.
- What settled it: nothing for the string. The cases themselves are the vector for the failure.
- Proposed spec text: describe the file in the README, and say where `signed-singleton` is.

### G25: What does the packer do when `manifest.t + dt` does not give back the member's timestamp?
- Where: SPEC-8 §3.1 and ERRATA-8 P6 (open); `pack/pack.go`, `Pack`.
- The question: member timestamp 1, manifest timestamp 1e300. Then `dt = -1e300`, and
  `1e300 + dt = 0`, not 1. The pack would fail its own check.
- What the spec says: P6: "Candidate fixes: an optional absolute `"t"` in MemberRecord ..., or a
  normative packer rule 'verify `manifest.t + dt == member.t` bit-exactly, else store loose.' No
  witness implements either yet".
- Readings: (a) write the lossy `dt` and let the reader fail; (b) store that member in `loose`;
  (c) add a `"t"` field.
- My choice: (b). A packer must not write a pack that its own reader refuses, and (b) uses only
  the grammar that exists. Two witnesses differ here: a witness with reading (a) writes other
  bytes for this input. The input: a manifest at `timestamp: 1e300` with one member at
  `timestamp: 1`.
- What settled it: nothing. The spec lists the question as open.
- Proposed spec text: the second candidate of P6, as a MUST.
- Settled (2026-12-11, issue #249): SPEC-8 §3.1 makes reading (b) a MUST, with the numeric
  comparison that `pack.go` already uses. The vector `l0-pack/pack-far-timestamp.json` pins it.

### G26: Is a member record's `dt` relative to the first claiming manifest by id, and is `m` an index into `envelopes`?
- Where: SPEC-8 §3 and §3.1; `pack/pack.go`, `Pack`.
- The question: "dehydrated against the lexicographically first claiming manifest in the pack".
  The order could be over the manifest id hex, or over the position in the input.
- What the spec says: the quote, and "`envelopes` ... sorted by manifest id".
- Readings: (a) the smallest manifest id in hex order; (b) the first manifest in input order.
- My choice: (a). `m` is then the position of that manifest in `envelopes`.
- What settled it: vector. `pack.json` matches byte for byte with (a) and with `m` as a position
  in `envelopes`, not in `strings`. (Checked by the second session. The first session's line said
  only "the multiply-claimed member has `m` = 0".) Note that SPEC-8 §3 says "All indices are
  positions in `strings`", and `m` is the one index that is not. That is a contradiction in the
  text, and only the vector bytes settle it.
- Proposed spec text: "the claiming manifest with the smallest id (bytewise order of the hex)".

### G27: Does the packer or the reader verify a stored signature?
- Where: SPEC-8 §3.1 and §4; `pack/pack.go`.
- The question: a record carries `"s"`. The packer and the reader could verify it against the id.
- What the spec says: "`sig` — stored verbatim whenever present". SPEC-8 §4 demands the content
  address check, and says nothing about the signature.
- Readings: (a) the pack layer never verifies a signature; (b) the reader verifies each one.
- My choice: (a). Verification is admission (SPEC-4 §2), and a pack is storage.
- What settled it: nothing.
- Proposed spec text: "A pack reader checks content addresses. It does not verify signatures;
  admission does."

### G28: Which deltas does `Pack` take as input, and is a `sig` part of the pack's identity?
- Where: SPEC-8 §3; `pack/pack.go`, `Pack`; `vectors/l0-pack/pack.json`.
- The question: `pack.json` gives `deltas` as a list of `{claims, sig?}` with no `id`. The same
  delta can exist signed and unsigned. The delta set is "deduplicated by `id`" (SPEC-1 §8), so a
  set holds one of them, and the pack bytes depend on which.
- What the spec says: SPEC-1 §4: "The `id` field and `sig` field are excluded from the hashed
  bytes". Nothing says which copy a set keeps when one is signed and one is not.
- Readings: (a) refuse a set input with two entries of one id; (b) keep the first; (c) keep the
  signed one.
- My choice: my set type keeps the first copy, and takes a signature from a later copy when the
  held copy has none. `Pack` takes a set, so it never sees two.
- What settled it: nothing. No vector has the same id twice.
- Proposed spec text: in SPEC-1 §8: "When a set receives a signed copy of a delta that it holds
  unsigned, it keeps the signature", or the rule that the owner prefers.

### G29: BLAKE3 is written from its specification, with no module.
- Where: SPEC-1 §4.1; `blake3/blake3.go`.
- The question: Go's standard library has no BLAKE3. The brief allows one pinned module or an
  implementation from the specification.
- What the spec says: "BLAKE3-256". It names no parameter: no key, no context, 32 output bytes.
- Readings: the plain hash mode with a 32-byte output; a keyed or derived mode.
- My choice: the plain hash mode, written from the BLAKE3 paper (section 2 and the reference
  code in its appendix), 32 output bytes. The official `test_vectors.json` checks it for 35
  input lengths, which cover 1 to 31 chunks and the tree shapes.
- What settled it: vector, `deltas.json` (every id) and `pack.json` (`packId`, a two-chunk input).
- Proposed spec text: "BLAKE3 in its default hash mode (no key, no context string), with the
  first 32 output bytes."

## Level 0: entries of the second session

### G30: Go's base64url decoder skips CR and LF without a word.
- Where: SPEC-1 §4.2; `delta/json.go`, `DecodeB64U`.
- The question: `base64.RawURLEncoding.Strict()` refuses padding and nonzero tail bits, but it
  skips `\r` and `\n` anywhere in the input. `"Z\ng"` decodes to `f`.
- What the spec says: "the alphabet is strictly `A–Z a–z 0–9 - _`".
- Readings: (a) trust the library; (b) check the alphabet first.
- My choice: (b). The library skip is a repair.
- What settled it: spec. No vector holds a line break inside a payload. This is a language trap,
  not a gap in the spec. Test: `delta/boundary_test.go`, `TestBase64URL`.
- Proposed spec text: add a case with `"Zg\n"` to `deltas-invalid.json`. Several standard
  libraries skip white space in base64.

### G31: Does a `rhizomatic.txn.prior` pointer make a delta a member of the manifest?
- Where: SPEC-8 §3.1; `pack/pack.go`, `Pack` and `claims`.
- The question: a manifest points at a plain delta with `rhizomatic.txn.prior`. Is that delta
  "claimed" by the manifest, so that it is stored as a member?
- What the spec says: "Deltas whose claiming manifest is absent from the set are stored loose".
  It does not define "claiming". SPEC-1 §9 defines members by the `rhizomatic.txn.member` role.
- Readings: (a) only a `rhizomatic.txn.member` pointer with a DeltaRef target claims; (b) any
  DeltaRef of a manifest claims.
- My choice: (a), from SPEC-1 §9.
- What settled it: nothing. In `pack.json` the one `prior` pointer targets another manifest, and
  "envelopes win" stores that one hydrated under both readings.
- Proposed spec text: "A manifest claims exactly the deltas that its `rhizomatic.txn.member`
  pointers name."

### G32: What does a pack reader do with an index that is not a whole number?
- Where: SPEC-8 §3; `pack/pack.go`, `index`.
- The question: indices are profile floats. A pack can hold `1.5`, `-1` or `1e10` as an index.
- What the spec says: "All indices are positions in `strings` (numbers in the profile's float
  encoding)". `invalid-index.json` pins only an index past the end (`999`).
- Readings: (a) refuse every index that is not a whole number in range; (b) truncate.
- My choice: (a), with the error text `pack: <field> index out of range`. This is the same text
  that `invalid-index.json` pins for the `s` field.
- What settled it: vector for the `s` field past the end. Nothing for the other forms.
- Proposed spec text: "An index MUST be a whole number from 0 to the table length minus one. A
  reader MUST reject any other value, and MUST NOT read an absent field in its place."

### G33: "Decompress" in check 2 of SPEC-1 §5.1 has two readings for `y ≥ p`.
- Where: SPEC-1 §5.1, checks 2 and 3; `ed25519strict/verify.go`, `decompress`.
- The question: RFC 8032 §5.1.3 says decoding fails when `y ≥ p`. Check 2 says "decompress to a
  point, and re-compressing reproduces the bytes". A decoder can fail at once, or reduce `y` and
  let the re-compression refuse it.
- Readings: (a) fail in the decoder (RFC 8032); (b) reduce `y` mod p and the sign of a zero `x`,
  then compare the re-compressed bytes.
- My choice: (b), the literal text. Both readings refuse the same inputs, so no witness can
  differ here. I log it because the RFC and the spec describe the same check in two ways.
- What settled it: vector. `sig-edge-noncanonical-pubkey-y-geq-p`,
  `sig-edge-noncanonical-r-y-geq-p` and `sig-edge-noncanonical-pubkey-sign-bit` are refused.
- Proposed spec text: none needed. A note "equivalent to RFC 8032 §5.1.3 decoding, which fails
  on `y ≥ p` and on `x = 0` with the sign bit set" would help a reader.

### G34: Go forces two orders that the spec names: string order and map order.
- Where: SPEC-1 §4.1 and SPEC-8 §3; `cbor/cbor.go`, `pack/pack.go`, `delta/set.go`.
- The question: Go compares strings bytewise, and iterates a map in a random order.
- What the spec says: map keys sort by their encoded bytes; the `strings` table sorts by raw
  UTF-8 bytes; ids sort "lexicographically".
- Readings: none. Go's `<` on strings is the raw-byte order. A JavaScript `<` compares UTF-16
  code units, which differs above U+FFFF.
- My choice: every output that comes from a Go map is sorted first. The CBOR encoder sorts map
  entries by their encoded key bytes.
- What settled it: spec. No vector holds a string above U+FFFF in a position where the two
  orders differ.
- Proposed spec text: add one pack vector with a string table that holds `"￿"` and
  `"\U0001F600"`. Raw UTF-8 order and UTF-16 order sort these two strings differently.

## Level 1: evaluation

### G35: Does a `rejects[]` term fail at parse time, or may it fail at evaluation?
- Where: `vectors/README.md`; SPEC-2 §8 and ERRATA-2 E9; `eval/vectors_test.go`, `runRejects`.
- The question: `eval-setalgebra.json` has a `rejects` array. The README does not describe it.
  `intersect-hview-operand-rejected` parses under the §9 grammar; only evaluation finds the sort
  error.
- What the spec says: SPEC-2 §8 says a parser MUST reject unknown tags "before any evaluation".
  ERRATA-2 E9 says sorts are "checked at evaluation time (v0)".
- Readings: (a) every reject fails at parse; (b) a reject fails at parse or at evaluation.
- My choice: (b). The test parses, then evaluates over the file's fixture, and wants an error.
- What settled it: vector. The case's `reason` says "evaluation-time sort error, per E9 dynamic
  sorting". A second surprise: the case gives no `root`, so `group` fails first, for want of a
  root (E9), before any sort check can run. A witness with no sort check passes this case too. Surprise: ERRATA-2 E17 still says the file holds "8 positive oracles + 3 fail-closed
  rejects". It holds 4 cases and 4 rejects, after E24 removed `difference`.
- Proposed spec text: in the README: "`rejects[]`: each term MUST fail, at parse time or with an
  evaluation error over the file's fixture." Correct the count in E17.
- Review update (finding 9, issue #260): the shared reject cannot test the sort check. This
  witness adds its own test, `TestIntersectRefusesAnHViewOperand`, with a root.

### G36: The l1-eval cases carry no `now`, but SPEC-2 §5 requires one.
- Where: SPEC-2 §5; `eval/eval.go`, `Eval`; `eval/vectors_test.go`, `runCases`.
- The question: `evalAt(t, D, now)` first filters `D` to the deltas valid at `now`. "The library
  MUST NOT supply an ambient clock or a default `now`". `eval-basic.json` gives no `now`.
- What the spec says: "A raw evaluation over all held deltas is permitted for storage and
  federation machinery, but it does not assert current validity and MUST be exposed as a
  distinct operation."
- Readings: (a) a case without `now` is a raw evaluation; (b) `now` is +∞; (c) `now` is the
  largest `validFrom` of the fixture.
- My choice: (a). `eval.Eval` evaluates over whatever set it gets. `eval.ValidAt` makes `D_now`,
  and the harness applies it only when a case gives `now`.
- What settled it: nothing. No fixture of `eval-basic.json`, `eval-hview.json` or
  `eval-setalgebra.json` holds a `validUntil` or a future `validFrom`, so (a), (b) and (c) agree.
- Proposed spec text: in the README: "A case without `now` is a raw evaluation over the whole
  fixture (SPEC-2 §5)."

### G37: Is `vcmp` with `cmp: inSet` legal?
- Where: SPEC-2 §3 and §9; `eval/parse.go`, `parseValMatch`.
- The question: `vcmp` takes a `Cmp` and a `Primitive | Hole`. `Cmp` includes `inSet`, which
  needs a set. A term `{"vcmp": {"cmp": "inSet", "value": 1}}` reaches the parser.
- What the spec says: "`match` with `cmp: inSet` requires an array const". Nothing for `vcmp`.
- Readings: (a) refuse at parse; (b) treat `inSet` with one value as `eq`; (c) accept an array
  value.
- My choice: (a), `invalid-shape`. `ValMatch` already has its own `inSet` arm.
- What settled it: nothing.
- Proposed spec text: "In `vcmp`, `cmp` MUST NOT be `inSet`; use the `inSet` arm of ValMatch."

### G38: The README's shape for `l1-eval/` does not match the files.
- Where: `vectors/README.md`, "Evaluation (`l1-eval/`)"; `eval/vectors_test.go`.
- The question: the README shows `deltas`, `schemaProgram`, `policy`, `rootEntity` and
  `expectedCanonicalHex`. The files hold `fixture.deltas` (with `name` and `id`), `cases` with
  `term`, `expected`, `root` and `now`, plus `schemas`, `readings`, `rejects`, `signatures`,
  `scopeCases`, `analysisCases` and `readCases`.
- What the spec says: only the README shape.
- Readings: none; the test had to read the files themselves.
- My choice: compare `expectedCanonicalHex` (normative), and check that each fixture `id`
  recomputes from its claims.
- What settled it: vector, by reading each file.
- Proposed spec text: describe each top-level key of the l1-eval files in the README.

### G39: Is an unbound hole an error, or a predicate that matches nothing?
- Where: SPEC-2 §4.8 and §9 (E15); `eval/pred.go`, `bind`.
- The question: a term with `{"hole": "x"}` is evaluated with no binding for `x`.
- What the spec says: for the root variable: "A root-variable predicate evaluated with no ambient
  root matches nothing." For a hole: nothing that I found in SPEC-2.
- Readings: (a) evaluation error; (b) matches nothing, like the root variable.
- My choice: (a) for now. It is the louder failure.
- What settled it: nothing. `eval-holes.json` binds every hole that its terms use.
- Proposed spec text: one sentence for the unbound hole, next to the root-variable sentence.

### G40: Must a negation's pointer role be exactly `negates`, and does its context matter?
- Where: SPEC-1 §7, SPEC-2 §4.3; `eval/eval.go`, `Negated`.
- The question: a delta points at another with `{role: "negates", target: {delta, context}}`.
  Does a context change anything? Does a role like `Negates` count?
- What the spec says: "a pointer `{ role: "negates", target: DeltaRef{ delta: <hash> } }`".
- Readings: (a) exact role, any context; (b) exact role, no context.
- My choice: (a). Strings are byte-honest, so `Negates` does not count.
- What settled it: nothing. No fixture negation carries a context.
- Proposed spec text: "A pointer with role exactly `negates` and a DeltaRef target negates that
  target, whatever its context."

### G41: `eval-parse-errors.json` uses `paths` (a list) in two cases.
- Where: `vectors/README.md`; `eval/parse_errors_test.go`.
- The question: most cases give `error.path`. Two give `error.paths`, a list. The README does
  not list the file's shape.
- What the spec says: SPEC-2 §8: for `invalid-shape` the path "MAY name the malformed node or
  the root (`""`)". So `paths` lists the acceptable answers.
- My choice: accept any path in the list.
- What settled it: spec, SPEC-2 §8.
- Proposed spec text: describe `path` and `paths` in the README.

### G42: Two L1 vector files need grammar from outside SPEC-2, SPEC-3 and SPEC-5.
- Where: SPEC-0 §5.1; `vectors/l1-eval/eval-parse-errors.json`, `eval-strict-keys.json`.
- The question: SPEC-0 §5.1 says Level 1 is SPEC-2, SPEC-3 and SPEC-5. But the case
  `removed-op-under-a-valid-actsfor-select` needs the `actsFor` predicate of SPEC-14 to parse,
  and `unknown-expand-role-trust-key` and `aliased-unknown-key` need the `aliased` StrMatch arm
  of SPEC-9, which is a PROPOSAL. `eval-aliased.json` sits in `l1-eval/` too.
- What the spec says: SPEC-0 §5.1, quoted above.
- Readings: (a) Level 1 includes SPEC-9 and SPEC-14; (b) these cases belong to a later level.
- My choice: (a), as far as the parser goes. The second session added the `aliased` StrMatch of
  SPEC-9 and the `actsFor` syntax of SPEC-14 §5. `eval-parse-errors.json` then passes all 22
  cases. Correction: the first state of this entry said the file stayed out of the gate.
- What settled it: contradiction between SPEC-0 §5.1 and the contents of `l1-eval/`.
- Proposed spec text: list SPEC-9 and SPEC-14 under Level 1 in SPEC-0 §5.1, or move those cases
  to their own directory.

### G43: Does a `fix` without `bindings` keep the enclosing hole environment?
- Where: SPEC-2 §4.8; `eval/eval.go`, `Eval`, case `fix`.
- The question: a nested `fix` names no `bindings`. Its body has a hole.
- What the spec says: "`fix`'s optional `bindings` introduce the ambient hole environment (§6),
  flowing through `expand` beneath it." It says `fix` sets the root "explicitly (ignoring any
  enclosing root)". It says nothing about enclosing bindings.
- Readings: (a) keep the enclosing bindings; (b) start with no bindings, as the root is reset.
- My choice: (a). A `fix` with `bindings` replaces the whole environment; it does not merge.
- What settled it: nothing. Every `fix` in `eval-holes.json` is top-level and has bindings.
- Proposed spec text: "A `fix` without `bindings` keeps the enclosing hole environment. A `fix`
  with `bindings` replaces it." (Or the rule that the owner prefers.)

### G44: Which bytes does a pinned SchemaRef hash: the body, or the `{name, alg, body}` wrapper?
- Where: SPEC-2 §7 and §9, SPEC-3 §6; `eval/registry.go`, `NewRegistry` and `Lookup`.
- The question: `{"pinned": "<term hash>"}` must find a schema in the registry.
- What the spec says: "A term's content address is the hash of its canonical CBOR; `SchemaRef`
  MAY pin a specific term hash". The body is the term; the wrapper is not a term.
- Readings: (a) the hash of the body; (b) the hash of the wrapper.
- My choice: (a). The term hash of a `fix` term in `eval-holes.json` (`termHash`) matches my
  serializer, so the term hash itself is settled. Which term a pin names is not.
- What settled it: nothing. This witness has not run `schema-deltas.json` or a pinned vector.
- Proposed spec text: "A pinned SchemaRef names the content address of the HyperSchema body."

### G45: Is `props` required in a Schema?
- Where: SPEC-5 §7; `eval/schema.go`, `parseSchema`.
- The question: the term `{"op": "resolve", "schema": {"default": {...}}, ...}` has no `props`.
- What the spec says: SPEC-5 §7 writes `Schema ::= { "props": { propName: Policy, ... }, "default":
  Policy }`, with no `?` on `props`. Other optional keys in the same appendix carry a `?`.
- Readings: (a) `props` is optional and means `{}`; (b) `props` is required.
- My choice: (a). `default` stays required.
- What settled it: contradiction. `eval-resolve.json`, case `pick-latest-superposed`, omits
  `props`, and the grammar does not mark it optional.
- Proposed spec text: `Schema ::= { "props"?: {...}, "default": Policy }`, and say whether an
  absent `props` hashes like `{}`.

### G46: What is a `readings` entry, and which bytes does a reading's content address hash?
- Where: SPEC-2 §4.5, SPEC-3 §4; `eval/expand.go`, `NewReadings`; `eval/schema.go`.
- The question: `eval-resolve.json` and `eval-expand.json` carry `readings`: objects
  `{name, alg, props, default}`. The README does not describe them. An expanded entry carries
  `"reading": <content address of the reading Schema>`. The hash could cover the whole object or
  only the Schema `{props, default}`.
- What the spec says: "The value of `reading` is the content address of the reading Schema".
- Readings: (a) hash `{props, default}`; (b) hash `{name, alg, props, default}`.
- My choice: (a). The Schema is `{props, default}`; `name` and `alg` are the wrapper.
- What settled it: vector. `eval-expand.json` pins one `reading` hash, and (a) reproduces it.
- Proposed spec text: describe `readings` in the README, and say: "A reading's content address
  is the hash of the canonical CBOR of `{props, default}`, without `name` and `alg`."

### G47: Does `absentAs` fill an absent result when entries exist?
- Where: SPEC-5 §3 and §7; `eval/resolve.go`, `apply`.
- The question: `absentAs(const, merge(sum))` over two string candidates. `sum` has no
  candidates in its domain, so it is absent. The property has entries, so it is not "empty".
- What the spec says: "`absentAs(Const, Policy)` // default for empty properties".
- Readings: (a) the constant fills any absent result of `then`; (b) only a property with no
  entries gets the constant; otherwise the property stays absent.
- My choice: (a).
- What settled it: nothing. `absent-as-default` in `eval-resolve.json` uses a property with no
  entries, where the readings agree.
- Proposed spec text: "`absentAs(c, p)` yields `c` whenever `p` yields absent."

### G48: Is `all` over zero candidates absent, or the empty array?
- Where: SPEC-5 §3 and §4; `eval/resolve.go`, `apply`.
- The question: a property named in `props` with `all` has no entries.
- What the spec says: "`pick` over zero entries yields *absent*". Nothing for `all`.
- Readings: (a) absent; (b) `[]`.
- My choice: (a), like `pick` and `conflicts`.
- What settled it: nothing. No vector names an empty property under `all`.
- Proposed spec text: "Every Policy over zero candidates yields absent, except under `absentAs`."

### G49: Does `expand` expand a role-matching filing pointer?
- Where: SPEC-2 §4.5, SPEC-5 §2.1; `eval/expand.go`, `expand`; `eval/resolve.go`, `render`.
- The question: a delta files under the root with role `actor`, and `expand(role: exact actor)`
  runs. The filing pointer's target is the root itself. `render` skips filing pointers.
- What the spec says: "for each pointer whose role matches: replace the pointer's `EntityRef`
  target". Filing pointers are "excluded" from candidates.
- Readings: (a) expand it, and render it as a nested view; (b) expand it, but skip it in
  rendering; (c) never expand a filing pointer.
- My choice: (a). The expansion table wins over the filing rule.
- What settled it: nothing. No vector expands a filing pointer.
- Proposed spec text: "`expand` never expands a filing pointer", or the owner's choice.

### G50: `eval-time.json` holds its fixture as a map from a name to a delta.
- Where: `vectors/README.md`; `eval/vectors_test.go`, `fixtureNamed`.
- The question: other l1-eval files hold `fixture.deltas`, a list. `eval-time.json` holds
  `fixture` as `{name: {id, claims}}`, and each case names its subset in `input`.
- What the spec says: nothing; the README does not describe either shape.
- My choice: read both shapes. A case with `input` evaluates over the named deltas only.
- What settled it: vector, by reading the file.
- Proposed spec text: one fixture shape for every l1-eval file, described in the README.

### G51: Four `eval-time.json` cases `group` with no root and no `fix`.
- Where: SPEC-2 §4.8 and ERRATA-2 E9; `eval/vectors_test.go`, `runCases` and `onlyEntity`.
- The question: `creation-order` evaluates `resolve(group(byTargetContext, input))` and expects
  `{"value": "statement-later"}`. The case gives no `root`. `group` files only the deltas that
  point at the root.
- What the spec says: ERRATA-2 E9: "`group` without an ambient root (supplied by the evaluation
  call, later by `fix`) is an evaluation error".
- Readings: (a) the case is an error, so the vector is wrong; (b) the harness supplies a root;
  (c) a rootless `group` files every delta under each filing pointer's context.
- My choice: (b), in the test harness only. When a case gives no root and its deltas point at
  exactly one entity (`entity:time` here), the harness uses that entity. The witness itself
  still refuses a rootless `group`.
- What settled it: contradiction. E9 says error; the vector expects a View.
- Proposed spec text: add `"root": "entity:time"` to the four cases, or say in the README how a
  harness finds the root of a case.
- Closed by issue #260: the four cases now name `"root": "entity:time"`. The harness reads it
  and no longer guesses a root.

### G52: The vocabulary for a published resolution Schema is not in SPEC-3 §5.
- Where: SPEC-3 §5 and §5.1; `eval/loader.go`, `LoadDefinition`.
- The question: SPEC-3 §5 spells the `rhizomatic.hyperschema.*` definition delta. It names
  `loadSchema` and `loadGovernedSchema` but gives no vocabulary for a resolution Schema. Both
  kinds file under the context `definition`, so the bootstrap gathers both at one entity.
- What the spec says: the hyperschema form only.
- Readings: (a) `rhizomatic.schema.defines`, `.name`, `.alg`, `.term`, by analogy; (b) the
  hyperschema roles for both kinds.
- My choice: (a). The loader keeps only the definition entries whose `<vocab>.defines` pointer
  names the entity. The stored Schema bytes are the canonical CBOR of `{props, default}`.
- What settled it: vector. `schema-deltas.json` (`publishedSchema`) and the `expiringDefinitions`
  of `eval-time.json` use (a).
- Proposed spec text: add the `rhizomatic.schema.*` form beside the hyperschema form in §5.

### G53: `schema-deltas.json` `pinnedRef` names no fixture and no registry.
- Where: `vectors/l1-eval/schema-deltas.json`; `eval/schema_deltas_test.go`.
- The question: the case evaluates `fix({pinned: <hash>}, movie:matrix)` and pins a hyperview
  with a cast and a character, but the file holds no delta set.
- What the spec says: nothing.
- Readings: the fixture of some other file, and the `termHashes` terms as the registry.
- My choice: the `termHashes` terms as the registry, over the fixture of `eval-expand.json`.
  Since the review, the registry checks every reading reference at build (finding 1). The term
  `MovieWithCastRead` names the reading `ActorNameReading`, which only `eval-expand.json` holds,
  so the test takes the readings from that file too.
- What settled it: vector, by trial: that pair reproduces `expectedCanonicalHex`. A surprise
  too: the `MovieWithCast` term in `termHashes` is a legacy body. Its `expand` has no `reading`.
- Proposed spec text: give the case a `fixture` key, or name the file whose fixture it uses.

### G54: Which `aliased` node does `expectedClosure` pin?
- Where: SPEC-9 §4.1 and §7; `eval/alias.go`, `FirstAliased`; `eval/vectors_test.go`.
- The question: a case of `eval-aliased.json` carries `expectedClosure`, one sorted array. A term
  could hold several `aliased` nodes. The README does not describe the file.
- What the spec says: "Implementations MUST expose the computed closure for any `aliased` node
  against a given set". Nothing says which node a vector names.
- My choice: the first `aliased` node of a fixed walk. Every case has exactly one.
- What settled it: vector. Each case holds one `aliased` node, so any walk finds it.
- Proposed spec text: describe `expectedClosure` and `signatures` in the README.

### G55: Does a slot declaration need its two contexts?
- Where: SPEC-9 §2 and §4.1 step 4; `eval/alias.go`, `Closure`.
- The question: §2 shows the declaration with `context: "rhizomatic.alias.concept"` on the slot
  pointer and `context: "rhizomatic.alias.slots"` on the concept pointer. A delta with the two
  roles and no contexts, or other contexts, reaches step 4.
- What the spec says: "a delta whose pointers include" the two pointers, with those contexts.
  §3 defines well-formedness for mappings, and nothing like it for declarations.
- Readings: (a) roles and EntityRef targets suffice; (b) the contexts must match too.
- My choice: (a), by analogy with the mapping rule of §3, which checks roles and target kinds.
- What settled it: nothing. Every declaration in the fixture carries the shown contexts.
- Proposed spec text: a well-formedness sentence for slot declarations, like the one in §3.

### G56: What does an L1 witness do with `actsFor`?
- Where: SPEC-14 §5; `eval/parse.go`, `parseActsFor`; `eval/pred.go`, `lower`.
- The question: `eval-parse-errors.json` needs `actsFor` to parse. Evaluation needs "an explicit
  principal resolver", which SPEC-14 defines and Level 1 does not list.
- What the spec says: "Without it, evaluation fails loudly instead of silently matching no
  authors." `root` is shown as `"ed25519:…"`; no rule says that other forms are refused.
- My choice: parse the closed form `{root, policy: {kind: exact|prefix, scope}}` with any
  string as `root`, and fail at evaluation with a named error.
- What settled it: vector for the parse (`removed-op-under-a-valid-actsfor-select`); spec for
  the loud failure; nothing for the form of `root`.
- Proposed spec text: "`root` MUST be `ed25519:` and 64 lowercase hex characters", or say that
  any author string is legal.

### G57: The reasons of an unanchored term are not in SPEC-17.
- Where: SPEC-17 §5 (PROPOSAL); `eval/anchored.go`, `Analyze`.
- The question: `analysisCases` expect `{"anchored": false, "reason": r}` with `r` one of
  `aliased`, `reflection`, `result-sort` and `unknown-schema`. SPEC-17 names no reason codes.
  It also does not say which reason wins when a term has two faults, or whether a `resolve` at
  the top counts as a gather.
- What the spec says: the table of §5, and "A term that fails the check is unanchored."
- Readings: for precedence, the first fault of a fixed walk, or a fixed rank of reasons.
- My choice: a term whose top operator is not `group`, `prune`, `expand`, `fix` or `resolve`
  fails `result-sort` first. Then the first fault of a walk from the top wins. `actsFor` fails
  with `actsFor`, a reason that no vector shows.
- What settled it: vector for the four reason words, one fault per case. Issue #258 (ERRATA-5
  R11, SPEC-17 §5) settled the reading part: the analysis reads the reading of a `resolve` and of
  each `expand`, its properties in ascending name order, then the default; a vector holds two
  faults in one reading. Nothing for the rest of the precedence, or for `actsFor`.
- Proposed spec text: list the reason codes in SPEC-17 §5, with their order of precedence.

### G58: Is the scope S(E*) of a read taken before or after the validity filter?
- Where: SPEC-17 §4 and §6, SPEC-2 §5; `eval/anchored.go`, `AnchoredRead`.
- The question: a read case gives `now`. SPEC-2 §5 forms `D_now` first. SPEC-17 says a host
  selection is "pointwise", and validity is pointwise too.
- Readings: (a) `S(E)` over the selection, then `D_now` inside the scope; (b) `S(E)` over
  `D_now`.
- My choice: (a). The members of a read are `S(E*)` over the whole selection; evaluation filters
  validity inside it.
- What settled it: vector. `expectedMembers` of `a reinstated name and an expired note` holds
  the expired note `b-note-expired`, so (a).
- Proposed spec text: "`S(E)` ranges over the host selection; the validity filter at `now`
  applies to the scoped set."

### G59: What does the loader do with repeated pointers in a definition?
- Where: SPEC-3 §5 and §5.2; `eval/loader.go`, `LoadDefinition`.
- The question: the selected definition carries extra pointers in its namespace (two `.tag`
  pointers), or two `.name` pointers, equal or different.
- What the spec says: §5 lists the four pointers of a definition and leaves repeats open. §5.2
  says, for a lens binding only: "Extra or duplicate pointers ... make a selected binding
  malformed; the reader MUST fail".
- Readings: (a) fail on any repeat in the namespace, as §5.2 does for bindings; (b) load when
  the four required pointers are present and unambiguous; (c) take the first or the last value.
- My choice: (b). Other pointers, and a repeat of an equal value, load. Two different values for
  `.name`, `.alg` or `.term` fail as ambiguous.
- Correction (re-check finding 4): the first fix chose (a). The spec does not hold that rule for
  definitions, so the loader no longer applies it.
- What settled it: nothing. SPEC-3 §5 leaves repeats open (issue #261). Every definition in the
  vectors has one pointer of each role.
- Proposed spec text: "A definition loads when `.defines`, `.name`, `.alg` and `.term` are each
  present with one value. Other pointers are ignored. Two values for one of them is an error."

### G60: Does a merge fold count an unexpanded reference as a string?
- Where: SPEC-5 §2.1 and §3; `eval/resolve.go`, `render`.
- The question: a candidate is a delta whose one non-filing pointer targets `EntityRef(zeta)`.
  It renders as the string `"zeta"`. `merge(max)` takes "all primitive candidates".
- What the spec says: §2.1: "an unexpanded EntityRef renders as its entity-id string; a DeltaRef
  renders as its delta-id string". §3: "Non-primitive candidates (§2.1 objects/arrays, and bytes
  leaves) are skipped".
- Readings: (a) the rendered string is a string candidate; (b) only a primitive target counts.
- My choice: (a), since the review (finding 7). The first build chose (b) without a log entry.
  The §3 list of skipped kinds names objects, arrays and bytes, not references.
- What settled it: spec, read closely. No vector merges a reference.
- Proposed spec text: "A rendered reference is a string candidate for every MergeFn."

### G61: The `expected` HView of a case is a summary, in two shapes.
- Where: `vectors/README.md`; `eval/vectors_test.go`, `hviewSummary`.
- The question: the review asked the gate to compare every pinned output. For an HView result,
  `expected` is not the full HView. `eval-hview.json` gives each entry as `{"id": ...}`;
  `eval-aliased.json` gives each entry as a bare id string. Neither shows `negated`, claims or
  expansions.
- What the spec says: nothing. The README shows only `expectedCanonicalHex`.
- My choice: compare the summary in the shape the file uses. The full bytes stay pinned by
  `expectedCanonicalHex`.
- What settled it: vector, by reading both files.
- Proposed spec text: one summary shape, described in the README, or drop `expected` for HViews.

### G62: `merge(sum)` can overflow to an infinity (issue #257).
- Where: SPEC-5 §3, SPEC-1 §2.1; `eval/resolve.go`, `merge`.
- The question: two finite candidates near `MaxFloat64` sum to `+Inf`. A View number must be
  finite, and the profile cannot encode an infinity.
- What the spec says: before #257, nothing for an overflowing fold. After #257, SPEC-5 §3: a
  `sum` whose fold result is not finite resolves to absent (ERRATA-5 R10).
- Readings: (a) an error; (b) absent; (c) clamp. Before the fix, `ApplyPolicy` reported `+Inf` as
  a present value, and the canonical encoding of the View then failed with "a number must be
  finite".
- My choice: (b), the spec's answer. `merge` checks the folded total and gives absent.
- What settled it: spec and vector. `eval-resolve.json`, `merge-sum-overflow-is-absent`.
- Proposed spec text: none; #257 added it.

### G63: Four rules that the first build missed, and why.
- Where: SPEC-2 §4.3, §4.8 and §5; SPEC-3 §5; SPEC-17 §5. Review findings 1 to 4 and 6.
- The question: none; the rules were in the text. This entry records where they sit, because
  issue #261 reports that every clean-room witness missed some of them.
- What the spec says, and why I missed it:
  - "Sets verify every id on insert" (finding 2) sits inside the `mask` section, SPEC-2 §4.3,
    in a paragraph about negation cycles. It is a rule of SPEC-1 §8 sets.
  - "`now` is a required, finite, caller-supplied number" (finding 4) is in SPEC-2 §5. I took
    "finite" as a description, not as a check.
  - "Registry construction rejects duplicate names, unresolved refs, and reference cycles"
    (finding 1) is in SPEC-2 §4.8. I read it and deferred it. That was my error, not a gap.
  - The `.defines` pointer carries `context: "definition"` (finding 3) only in the SPEC-3 §5
    shape. No sentence says that a loader checks it on that same pointer.
  - "The first usable pin in conjunct order is the anchor" (finding 6) is in the SPEC-17 §5
    table. I cut the row at 400 characters when I read it. That was my reading fault.
    "Conjunct order" for a nested `and` is my left-to-right reading.
- What settled it: spec.
- Proposed spec text: move the set rule to SPEC-1 §8; add "A validity read MUST refuse a
  non-finite `now`" to SPEC-2 §5; add "The `.defines` pointer itself MUST target the schema
  entity with context `definition`" to SPEC-3 §5; define conjunct order for nested `and`.

### G64: Does evaluation take the reading index from the registry, or as its own argument?
- Where: SPEC-2 §4.5, SPEC-3 §3; `eval/registry.go`, `eval/eval.go` (`Env`).
- The question: the first build validated reading references at registry build, then took the
  readings again from a separate `Env.Readings` field at evaluation. The two could differ.
- What the spec says: "`reading` refs resolve against the registry's resolution-Schema index and
  are validated at registry build exactly as gather refs are."
- Readings: (a) the registry holds the reading index; (b) a separate argument, which must agree.
- My choice: (a). `Env.Readings` is removed, so no second index can replace a validated reading.
- What settled it: spec, SPEC-2 §4.5 (re-check finding 2).
- Proposed spec text: none needed.

### G65: Is `{"hole": ""}`, a hole with an empty name, legal?
- Where: SPEC-2 §9 (`Hole ::= { "hole": "<name>" }`) and §4.8; `eval/parse.go`, `parseHole`.
- The question: the name of a hole is the empty string. `fix.bindings` is an open node, so
  `{"": "e"}` can bind it.
- What the spec says: nothing on the form of a hole name.
- Readings: (a) accept it, like any other name; (b) refuse it at parse.
- My choice: (a), the parser's earlier behavior. Since the confirmation review, a hole carries
  an explicit flag. Before, the code read an empty name as "no hole": the serializer dropped the
  field, `Lookup` failed, and evaluation read `{"hole": ""}` as no `targetEntity` at all, or as
  the string `""` in a `match`. Now an unbound empty-named hole fails as unbound.
- What settled it: nothing. No vector holds an empty hole name.
- Proposed spec text: "A hole name is a non-empty string", or "any string, the empty one too".

## Harness

Nothing to report. The new CI job "Go witness (L0)" passed on head `6bffcef9`. No other job
needed a log read at that point.

## Summary

Counts of "What settled it", over G1 to G65:

| Value | Count | Entries |
|---|---|---|
| nothing | 34 | G1–G13, G16, G17, G22–G25, G27, G28, G31, G36, G37, G39, G40, G43, G44, G47–G49, G55, G59, G65 |
| vector | 20 | G14, G15, G18, G20, G26, G29, G32, G33, G35, G38, G46, G50, G52–G54, G56–G58, G61, G62 |
| spec | 7 | G19, G30, G34, G41, G60, G63, G64 |
| contradiction | 4 | G21, G42, G45, G51 |
| blocked | 0 | — |

G56 and G57 are settled by a vector in part and by nothing in part; each counts once, as vector.
G62 is settled by the spec and a vector; it counts once, as vector.
No forbidden source was read, by accident or otherwise.

The five guesses most likely to make two honest witnesses disagree:

1. **G25, the lossy `dt` of a pack member** (issue #249). One witness writes `dt` and fails its
   own unpack. Another stores the member loose. The pack bytes differ for one input. Settled on
   2026-12-11: SPEC-8 §3.1 makes "store it loose" a MUST.
2. **G12, what the CBOR reader refuses.** A lenient reader accepts a non-canonical float or
   unsorted keys. A strict reader refuses them. They admit different packs and images.
3. **G7 and G8, the form of a DeltaRef hash and an empty entity id.** One witness admits
   `{"delta": "x"}`; another refuses it. That is an admission split at L1.
4. **G3, a JSON integer token above 2^53.** SPEC-1 §4.2 says round it; §4.1 says never round.
   Two witnesses can give two different deltas, or one delta and one refusal.
5. **G47, `absentAs` over present entries.** `absentAs(c, merge(sum))` over string values gives
   `c` in one reading and an absent property in the other. The View bytes differ.

Next in line: G60 (a rendered reference in a merge fold), G28 (one id held signed and
unsigned), and G51 (the rootless `group` of four `eval-time.json` cases).
