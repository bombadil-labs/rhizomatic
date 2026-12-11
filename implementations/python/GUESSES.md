# Guess log: the Python clean-room witness

This witness was built from `spec/` and `vectors/` alone (the clean-room rule of the task brief).
Each entry is a place where those two sources did not decide the next line of code.
Each entry was written when the question came up, before the reading met a vector.

The values of "What settled it": `spec`, `vector`, `nothing`, `contradiction`, `blocked`.

Two sessions wrote this log. Session 1 wrote G1 to G15 and stopped at a usage limit. Session 2
had none of its memory. It read and re-ran session 1's code, kept its entries, and marks each
correction in place.

## Level 0

### G1: Which vector files make Level 0?
- Where: `vectors/README.md`, "Layout" and "Attack order at L0"; `tests/`.
- The question: which files the green gate must load before `witness.json` may say level 0.
- What the spec says: the README lists nine attack steps and says "Done at L0 means every case
  above passes". Three files exist that the layout and the attack order do not name:
  `l0-delta/cbor-invalid-length.json`, `l0-delta/cbor-nesting.json`, `l0-pack/invalid-index.json`.
- Readings: (a) L0 is the nine steps only. (b) L0 is every file under `l0-delta/` and `l0-pack/`.
- My choice: (b). ERRATA D17 says "Shared malformed-length and nesting vectors pin all four
  witnesses", and two of the four are L0 witnesses.
- What settled it: spec, for the two CBOR files (01-delta.ERRATA.md D17; I found it only because
  I read the whole errata file). Nothing, for `l0-pack/invalid-index.json`.
- Proposed spec text: "Level 0 is every file under `vectors/l0-delta/`, `vectors/l0-pack/` and
  `vectors/keys/`." Add the three files to the layout and to the attack order.

### G2: The shape of `cbor-primitives.json`
- Where: `vectors/README.md`, "Vector shapes"; `tests/test_l0_cbor.py`.
- The question: how to read `kind` and `value`, and how a `bstr` value is spelled.
- What the spec says: nothing on this file's shape. The README says in general that binary
  values are lowercase hex. SPEC-1 section 4.2 says bytes in the JSON profile are base64url.
- Readings: the `bstr` value is (a) hex or (b) base64url. For `"01020304"` both decode.
- My choice: (a) hex. The expected `hex` is `4401020304`: four payload bytes.
- What settled it: vector (`bstr-4byte`: base64url would give six bytes).
- Proposed spec text: "`cbor-primitives.json`: each case has `kind` (`float`, `tstr`, `bool`,
  `bstr`), `value` and `hex`. A `bstr` value is lowercase hex, not base64url."

### G3: Are the error strings of the CBOR and pack vectors normative?
- Where: `cbor-invalid-length.json` (`error`), `cbor-nesting.json` (`expected`),
  `l0-pack/invalid-index.json` (`error`); `rhizomatic/cbor.py`, `rhizomatic/pack.py`.
- The question: must my error message equal `cbor: unexpected end of input`,
  `cbor: nesting depth exceeded` and `pack: s index out of range`, byte for byte?
- What the spec says: nothing for these files. For `deltas-invalid.json` the README says "error
  messages are not pinned".
- Readings: (a) the strings are a stable contract. (b) they are informative, and only the
  refusal is pinned.
- My choice: (a). I emit the same strings and the tests compare them exactly. It is the stricter
  reading and it costs nothing.
- What settled it: nothing.
- Proposed spec text: say in the README, per file, whether `error` is compared exactly.

### G4: What does the v0 CBOR reader accept?
- Where: 01-delta.ERRATA.md D17 names "the v0 CBOR profile reader"; no section defines it;
  `rhizomatic/cbor.py`, `decode`.
- The question: which well-formed CBOR does the reader refuse?
- What the spec says: SPEC-1 section 4.1 defines the encoder only. SPEC-4 section 2 says
  "Validate — L1 checks: canonical form".
- Readings: (a) the reader accepts exactly what the encoder can emit. (b) the reader accepts
  any well-formed CBOR inside the six kinds and leaves canonical form to a re-encode check.
- My choice: (a). The reader refuses: integer major types, tags, null and undefined, other
  simple values, indefinite lengths, a length head that is not the shortest, a float that a
  shorter width holds, NaN and Infinity, `-0.0`, a map key that is not a text string, map keys
  out of order, a repeated key, invalid UTF-8, and bytes after the item.
- What settled it: nothing. No vector holds a non-canonical but well-formed item.
  Inputs that no vector holds: `f98000` (`-0.0`), `fa3f800000` (1.0 as float32), `1801`,
  `a2616201616101` (keys out of order), `f6` (null), `5f...ff` (indefinite).
- Proposed spec text: add a section "The profile reader" to SPEC-1 section 4.1: "A reader MUST
  refuse every byte sequence that the canonical encoder cannot emit", with the list above, and
  add one vector per item of the list.

### G5: Which error wins when an input is both too deep and truncated?
- Where: ERRATA D17; `rhizomatic/cbor.py`, `_read`.
- The question: for `81` repeated 257 times with nothing after it, the reader can report the
  depth limit or the end of input.
- What the spec says: nothing on precedence.
- Readings: (a) depth first: the child at depth 257 is refused before a byte of it is read.
  (b) end of input first.
- My choice: (a). I test the depth before I read the head byte of an item.
- What settled it: nothing. The input: `81` * 257 with no suffix.
- Proposed spec text: "The depth check comes before the read of an item's head."

### G6: Does a JSON integer token beyond 2^53 round, or is it refused?
- Where: SPEC-1 section 4.1 (host-boundary numeric policy) and section 4.2;
  `rhizomatic/delta.py`, `_json_number`.
- The question: `"timestamp": 9007199254740993` is an integer token that no f64 holds exactly.
- What the spec says: section 4.2: "JSON number parsing MUST be correctly rounded (nearest f64,
  ties-to-even)". Section 4.1: "Values not exactly representable as an f64 are rejected
  everywhere, always — never rounded."
- Readings: (a) round it, like `0.1`, which no f64 holds exactly either. (b) refuse it, because
  an integer token that loses precision is a value "not exactly representable".
- My choice: (a). The JSON parser is "the single blessed coercion point", and a host with one
  number type cannot tell the two cases apart. Python can tell them apart: its JSON parser gives
  an `int` of any size, so this witness had to choose.
- What settled it: contradiction between the two quoted sentences. No vector holds the input.
- Proposed spec text: "In the JSON profile every number token, integer spelling or not, parses
  to the nearest f64. The exact-representation rule applies to native terms only." Add a vector
  with `9007199254740993`.

### G7: JSON forms that Python accepts and the standard does not
- Where: SPEC-1 section 4.2; `rhizomatic/delta.py`, `loads_profile`.
- The question: Python's `json` accepts the tokens `NaN`, `Infinity` and `-Infinity`, and turns
  `1e400` into infinity. What does the profile parser do?
- What the spec says: "implementations MUST reject NaN and ±Infinity at ingestion".
- Readings: one only: refuse. The spec does not say that a number token which overflows to
  infinity is refused, but a non-finite number cannot pass.
- My choice: refuse all four at the parser.
- What settled it: spec (section 2.1), for the value. Nothing, for the token `1e400`: a host
  whose parser fails on overflow and a host whose parser returns infinity both refuse it, at
  different places.
- Proposed spec text: "A number token whose nearest f64 is not finite MUST be refused."

### G8: A repeated key in a JSON object of the debug profile
- Where: SPEC-1 section 4.2, "The profile is closed"; `rhizomatic/delta.py`, `loads_profile`.
- The question: `{"role": "a", "role": "b", "target": "x"}`.
- What the spec says: "Each node carries exactly its own keys ... A parser MUST reject any other
  key". Nothing on a key that repeats.
- Readings: (a) the last value wins (the default of JavaScript and of Python). (b) the first
  wins. (c) refuse.
- My choice: (c). To pick one of two values is a repair.
- What settled it: nothing. The input is above.
- Proposed spec text: "A parser MUST reject an object in which a key repeats." Add a vector. The
  vector must be a raw JSON text, because most generators cannot write the repeated key.

### G9: A lone surrogate in a JSON string
- Where: SPEC-1 section 2.1 ("valid UTF-8 strings"); `rhizomatic/delta.py`, `_text`.
- The question: the JSON text `"\ud800"` parses in Python and in JavaScript to a string that
  has no UTF-8 encoding.
- What the spec says: "`role` and `context` MUST be non-empty, valid UTF-8 strings".
- Readings: (a) refuse. (b) encode U+FFFD in its place, which is the default of some hosts.
- My choice: (a). The string is not valid UTF-8, and a replacement is a repair.
- What settled it: spec, by inference. No vector holds the input: `{"role": "\ud800", ...}`.
- Proposed spec text: "A string that holds an unpaired surrogate MUST be refused; it is never
  replaced by U+FFFD." Add a vector to `deltas-invalid.json`.

### G10: May an entity id or a DeltaRef hash be empty or malformed?
- Where: SPEC-1 section 2 and 2.1; `rhizomatic/delta.py`, `EntityRef`, `DeltaRef`.
- The question: is `{"id": ""}` a legal target? Is `{"delta": "not-a-hash"}`?
- What the spec says: non-empty is required for `role`, `context`, `mime` and `author`. For
  `id` and `delta` the spec says only "opaque identifier" and "content address of another
  delta". The invalid vector `delta-target-unknown-key` uses `"delta": "1e2000"`, which is not a
  well-formed multihash, and gives the unknown key as its only reason.
- Readings: (a) any string, the empty string too. (b) non-empty. (c) `delta` must be `1e20` and
  64 lowercase hex characters.
- My choice: (a). I refuse only what the spec names. A rule that the text does not state would
  make this witness refuse a delta that another witness admits.
- What settled it: nothing. Inputs: `{"id": ""}`, `{"delta": ""}`, `{"delta": "xyz"}`.
- Proposed spec text: state the rule for both fields in section 2.1, and add one vector for each
  side of it.

### G11: Python equates `True` with `1.0`
- Where: SPEC-1 section 2 (`Primitive = string | number | boolean`); `rhizomatic/delta.py`.
- The question: in Python `True == 1.0` and `hash(True) == hash(1.0)`. A plain `==`, a `dict`
  key or a `set` member would merge the boolean claim with the number claim.
- What the spec says: nothing; the three primitive kinds are distinct.
- Readings: none for the format. It is a host choice.
- My choice: every comparison of primitives goes through the canonical bytes or tests the type
  first. `isinstance(x, bool)` is tested before `isinstance(x, (int, float))` everywhere.
- What settled it: spec (the kinds are distinct; `f5` is not `f93c00`).
- Proposed spec text: add to the host-boundary policy: "A host that equates a boolean with a
  number (Python: `True == 1`) MUST keep the two kinds distinct."

### G12: A native integer at claim construction
- Where: SPEC-1 section 4.1, ERRATA D14; `rhizomatic/delta.py`.
- The question: `Pointer("n", 42)` in Python.
- What the spec says: "claim-construction APIs MUST reject native integer terms".
- Readings: one.
- My choice: the constructors refuse an `int`. `claims_from_json` is the one place that turns a
  JSON integer token into a float. `tests/test_l0_boundary.py` holds the boundary tests.
- What settled it: spec.
- Proposed spec text: none. The rule is clear.

### G13: What does a verifier say for an author or a signature that is not well-formed?
- Where: SPEC-1 section 5; `rhizomatic/delta.py`, `verify_delta`.
- The question: the author is `ed25519:` and uppercase hex, or 62 hex characters, or the
  signature is 126 hex characters, or uppercase.
- What the spec says: the author "MUST be the string `"ed25519:" + lowercase hex`", and `sig`
  "is the lowercase hex of the 64-byte" signature.
- Readings: (a) the verdict is "invalid". (b) uppercase hex decodes to the same key, so verify.
- My choice: (a). A spelling that is not the lowercase form does not name a key.
- What settled it: spec. SPEC-1 section 5 says the author of a signed delta "MUST be the string
  `"ed25519:" + lowercase hex`" and that `sig` "is the lowercase hex". Another spelling breaks a
  MUST, so the verdict is "invalid". The reviewer of PR #238 (GPT-6.2 Sol) pointed this out; I
  first wrote "nothing". Since issue #250, seven cases of `deltas-sig-edge.json` pin it (ERRATA D19).
- Proposed spec text: "A verifier MUST refuse an author or a `sig` that is not lowercase hex of
  the exact length." Add a vector.

### G14: The shape of `deltas-sig-edge.json`
- Where: `vectors/README.md`, attack step 7; `tests/test_l0_signatures.py`.
- The question: how to read `verdict`, and what to do with a case that has no
  `canonicalCborHex`.
- What the spec says: the README names only the informative flag `zip215Accepts`.
- Readings: `verdict` is `verified` or `invalid`. The test recomputes `id` from `claims`, then
  verifies `sig` over the id bytes with the key in `author`.
- My choice: that reading. I assert that the id recomputes in every case, the invalid ones too.
- What settled it: vector (the file itself).
- Proposed spec text: document the fields `reason`, `verdict` and `zip215Accepts`, and the two
  values of `verdict`.

### G15: The set digest: text strings or byte strings?
- Where: 01-delta.ERRATA.md D10; `rhizomatic/deltaset.py`, `set_digest`.
- The question: is the array an array of text strings (the 68-character hex ids) or of byte
  strings (the 34 raw bytes)?
- What the spec says: "canonical CBOR array of S's id strings, sorted lexicographically".
- Readings: (a) text strings of the hex. (b) byte strings.
- My choice: (a): the text says "id strings". The two sort orders are the same.
- What settled it: vector. `set-digest.json` passes with text strings. Byte strings would encode
  each id with a `58 22` head, not `78 44`, and give another digest. (Session 2 confirmed this.)
- Proposed spec text: "a CBOR array of text strings; each is the lowercase hex id".

### G16: Python refuses to parse an integer token longer than 4300 digits
- Where: SPEC-1 section 4.2; `rhizomatic/delta.py`, `loads_profile`.
- The question: Python's `int()` has a default limit of 4300 digits. `json.loads` raises a plain
  `ValueError` past it, not a JSON error. What does the profile parser do with such a token?
- What the spec says: nothing on token length.
- Readings: (a) refuse, as the overflow of G7. (b) raise the host limit and parse to infinity,
  then refuse.
- My choice: (a), with the same error kind as every other profile refusal. The f64 of any such
  token is infinite, so every reading refuses it; only the place differs.
- What settled it: nothing. Input: `{"timestamp": 1` followed by 5000 zeros `}`.
- Proposed spec text: none needed for the verdict. A host limit on token length is a choice that
  each witness makes; G7's text covers the result.

### G17: The pack `version`: 2 or 1?
- Where: SPEC-8 section 3 and 08-storage.ERRATA.md P4; `rhizomatic/pack.py`.
- The question: which number does the `version` key hold?
- What the spec says: section 3: `"version": 2, // ... encodes as float (f9 4000)`. ERRATA P4: "a
  note that `"version": 1` encodes as a float".
- Readings: (a) 2. (b) 1.
- My choice: (a). The section 3 text is the folded, later text. The pinned pack bytes hold
  `6776657273696f6e f94000`, which is `"version": 2.0`.
- What settled it: contradiction between section 3 and ERRATA P4, settled by the vector
  (`l0-pack/pack.json`, `packHex`).
- Proposed spec text: in ERRATA P4, write "`"version"` encodes as a float" and drop the number,
  or say that P4 describes version 1 and section 3 replaced it with version 2.

### G18: Is a MemberRecord's `"m"` a position in `envelopes` or in `strings`?
- Where: SPEC-8 section 3; `rhizomatic/pack.py`, `pack`.
- The question: the grammar says `"m": envelopeIdx`. The text says "All indices are positions in
  `strings`". The two readings give different numbers.
- What the spec says: "All indices are positions in `strings`"; and in section 3.1, "Member
  records point *at* envelope indices".
- Readings: (a) the position of the manifest in `envelopes`. (b) the position of the manifest's
  id hex in `strings`.
- My choice: (a), first. "envelopeIdx" and "point at envelope indices" name the envelope list.
- What settled it: vector. In `l0-pack/pack.json` every member holds `"m": 0`, the first of two
  envelopes. Reading (b) would give 4, the position of that manifest's id in `strings`.
- Proposed spec text: "`m` is the position of the manifest in `envelopes`. Every other index is a
  position in `strings`."

### G19: Does the pack reader refuse a pack that is not the canonical pack of its set?
- Where: SPEC-8 sections 3 and 4; `rhizomatic/pack.py`, `unpack`.
- The question: a pack can be well-formed and rehydrate to valid deltas, yet differ from the bytes
  that the packer makes for the same set: an unsorted or padded string table, a member stored
  loose, records out of order, a `dt` of 0 written out, a `version` other than 2.
- What the spec says: section 4 makes the reader check each id. Section 3 says "Determinism is
  total: same delta set => same pack bytes". Nothing says what the reader does with other bytes.
- Readings: (a) accept any pack whose records rehydrate to their ids. (b) refuse unless the
  re-pack of the result gives the same bytes.
- My choice: (b). It is the boundary rule of SPEC-4 section 2 (reject, never repair). It also
  makes `packId` a function of the set on both sides of the reader.
- What settled it: nothing. No vector holds a non-canonical pack that rehydrates. Inputs: the
  `pack.json` pack with its `strings` table reversed and every index remapped; or with one member
  moved to `loose` as a hydrated record.
- Proposed spec text: "A reader MUST refuse a pack whose bytes differ from the pack of the delta
  set that it holds." Add one vector per item of the list above.

### G20: An index that is not a whole number, and the order of the index checks
- Where: SPEC-8 section 3, `l0-pack/invalid-index.json`; `rhizomatic/pack.py`, `_index`.
- The question: indices are floats on the wire. What does the reader do with `1.5`, `-1.0` or an
  index past the end? Which field's error comes first when two are bad?
- What the spec says: nothing. The vector pins only `999` on the field `s`, with the error text
  `pack: s index out of range`.
- Readings: for `1.5`: (a) refuse, (b) truncate. For the order: the order of the CBOR map keys,
  or a fixed order of fields.
- My choice: refuse every index that is not a whole number in range, with the error text
  `pack: <key> index out of range`. Check the fields in the order of the record's map keys.
- What settled it: vector, for `999` on `s` in `loose` and in `members`. Nothing, for the rest.
  Inputs: `"s": 1.5`; a record whose `a` and `s` are both out of range.
- Proposed spec text: "Each index MUST be a whole number in the range of its table; the reader
  refuses any other value."

### G21: What does the packer do when `dt` does not round-trip?
- Where: SPEC-8 section 3.1 and 08-storage.ERRATA.md P6 (OPEN); `rhizomatic/pack.py`, `pack`.
- The question: `manifest.t + (member.t - manifest.t)` can differ from `member.t` in f64, for
  example `1e300` and `1`.
- What the spec says: P6 lists two candidate fixes and adopts neither.
- Readings: (a) emit the record anyway (the pack then fails its own fsck). (b) store the member
  loose. (c) refuse to pack.
- My choice: (c). (a) writes a pack that no reader accepts. (b) breaks the partition rule of
  section 3.1, so two packers would disagree on the bytes.
- What settled it: blocked by an open erratum. No vector holds the input: a manifest at
  timestamp `1e300` and a member at timestamp `1`. My first test put the manifest at `1` and the
  member at `1e300`. That pair round-trips, so the test failed. ERRATA-8 P6 says "`1e300` vs
  `1`" and does not say which of the two is the manifest. Only one direction fails.
- Proposed spec text: one of the two fixes of P6. In P6, name the direction: "a manifest at
  `1e300` and a member at `1`".
- Settled (2026-12-11, issue #249): SPEC-8 section 3.1 now makes reading (b) a MUST. The packer
  stores the member loose. The vector `l0-pack/pack-far-timestamp.json` pins it, and ERRATA-8 P6
  names the direction. The packer no longer refuses.

### G22: Does the pack reader verify signatures?
- Where: SPEC-8 section 4; `rhizomatic/pack.py`, `unpack`.
- The question: section 4 makes the id check a MUST. A record can carry a `sig` that does not
  verify.
- What the spec says: "reactors SHOULD verify on extraction and MUST verify on federation
  receipt". That sentence follows the id check and does not name signatures.
- Readings: (a) the reader checks ids only; signatures are the caller's step. (b) the reader also
  verifies each signature.
- My choice: (a). The reader is L0. SPEC-1 section 5 makes signatures optional at L1, and
  verification is a separate admission step. The reader keeps each `sig` byte for byte.
- What settled it: nothing. Input: `pack.json` with one byte of the signed member's sig hex
  changed (the string table must stay sorted).
- Proposed spec text: "The pack reader checks each id. It does not verify signatures; it returns
  them unchanged."

### G23: Two copies of one delta with different signatures
- Where: SPEC-1 section 8 ("deduplicated by `id`"), SPEC-8 section 3; `rhizomatic/pack.py`,
  `_deduplicate`; `rhizomatic/deltaset.py`, `DeltaSet.add`.
- The question: the id excludes `sig`. A set can receive the same claims once unsigned and once
  signed, or with two signatures that both verify (a signer can choose another nonce). Which copy
  does the set keep, and which `s` does the pack store?
- What the spec says: "a mathematical set of deltas (deduplicated by `id`)". Nothing on `sig`.
- Readings: (a) the first copy wins (order-dependent, so two peers can hold different bytes).
  (b) the signed copy wins, then the smallest sig hex. (c) refuse the second copy.
- My choice: the packer refuses (c). `DeltaSet` keeps the first copy (a), as session 1 wrote it;
  no vector reaches it. This is a real gap: the set digest of D10 ignores `sig`, so two peers
  agree on the digest and disagree on the pack bytes.
- What settled it: nothing. Input: `deltas-signed.json` case 1 once with its `sig` and once
  without.
- Proposed spec text: "A delta set holds at most one copy per id. A signed copy replaces an
  unsigned one. Of two signed copies, the set keeps the one whose sig hex is smallest." Or make
  the signature part of a separate attestation set.

### G24: The pack vectors never omit `a` or `dt`
- Where: SPEC-8 section 3.1; `l0-pack/pack.json`; `rhizomatic/pack.py`, `pack`.
- The question: is my rule "omit `a` when it equals the manifest's author, omit `dt` when 0"
  tested?
- What the spec says: "`author` — omitted when equal to the manifest's author"; "`dt` ... omitted
  when 0".
- Readings: one. The vector surprised me: all five members of `pack.json` carry `a` and `dt`. The
  file's note says it holds "a divergent-author member", but in fact every member diverges from
  its manifest. No vector holds a manifest that claims a manifest either (ERRATA-8 P5 says so).
- My choice: the spec text. My own tests cover both omissions and a manifest that claims a
  manifest.
- What settled it: spec, and no vector. The common case of dehydration is not pinned.
- Proposed spec text: none. Add a pack vector with a member that shares its manifest's author and
  timestamp, and one with a manifest that claims a manifest.

## Level 1

### G25: The README's evaluation shape does not match the L1 files
- Where: `vectors/README.md`, "Evaluation (`l1-eval/`)"; `tests/test_l1_*.py`.
- The question: how to read an L1 vector file.
- What the spec says: the README gives `deltas`, `schemaProgram`, `policy`, `rootEntity` and
  `expectedCanonicalHex`.
- Readings: none to choose. The files hold other keys: `fixture.deltas` (each with `name`, `id`
  and `claims`), `cases[].term`, `cases[].expected` (a JSON summary), `cases[].root`,
  `schemas`, `readings`, `rejects`, `termHash`, `expectedView`, `leafProp`, `now`, `input`,
  `expectedIds`, and in some files `scopeCases`, `analysisCases`, `readCases`.
- My choice: `expectedCanonicalHex` is the oracle. `expected` and `expectedView` are summaries;
  I check them where they are cheap. A case with `root` evaluates with that ambient root.
- What settled it: vector (the files themselves). The README did not explain them.
- Proposed spec text: rewrite the README section from the files: one paragraph per key.

### G26: A case without `now`: which validity read?
- Where: SPEC-2 section 5 ("`now` is a required, finite, caller-supplied number");
  `eval-basic.json` and most L1 files; `rhizomatic/eval.py`, `evaluate`.
- The question: most L1 cases carry no `now`. SPEC-2 section 5 makes `now` required and forbids
  a default.
- What the spec says: "A raw evaluation over all held deltas is permitted for storage and
  federation machinery, but it does not assert current validity and MUST be exposed as a distinct
  operation."
- Readings: (a) the case is a raw evaluation over every fixture delta. (b) pick a `now` after
  every `validFrom` and before every `validUntil`.
- My choice: (a). The evaluator takes `now=None` as the distinct raw operation. It never picks a
  time.
- What settled it: nothing. The fixtures of `eval-basic.json` hold no `validUntil`, so (a)
  and (b) agree there. `eval-time.json` and `eval-anchored.json`, which hold `validUntil`, give
  `now` in every case. No vector holds a case without `now` over a delta that has expired.
- Proposed spec text: "A case without `now` is a raw evaluation over all fixture deltas."

### G27: Which fault is reported for a group key `{"a": 0, "const": "p"}`?
- Where: SPEC-2 section 8 ("When several faults coexist, which one is reported is not
  normative"); `eval-parse-errors.json`, `removed-group-const-key-wins-over-another-field`.
- The question: the key object holds two unknown keys. Which path does the error name?
- What the spec says: section 8 says the choice is not normative. The vector pins `/key/const`.
- Readings: (a) the first unknown key in authored order (`/key/a`). (b) `const` first, as a
  removed key with its own message.
- My choice: (b): the parser looks for `const` before it looks for any other unknown key.
- What settled it: spec. ERRATA-2 E25 says "A current parser refuses `{"const": …}` in a group
  key with the `unknown-key` kind at the `const` path", with no exception for a second key. I
  first called this a contradiction with section 8. The reviewer of PR #238 (GPT-6.2 Sol)
  showed that E25 decides it; the vector agrees.
- Proposed spec text: "In a group key, the removed key `const` is reported before any other
  unknown key."

### G28: The L1 parse files reach grammar outside SPEC-2, SPEC-3 and SPEC-5
- Where: SPEC-0 section 5.1 (Level 1 is "SPEC-2, SPEC-3, SPEC-5"); `eval-parse-errors.json`,
  `eval-strict-keys.json`, `eval-aliased.json`.
- The question: must an L1 parser know `actsFor` (SPEC-14) and `aliased` (SPEC-9)?
- What the spec says: the cases `removed-op-under-a-valid-actsfor-select` and
  `removed-group-const-key-under-a-valid-actsfor-reading` hold a valid `actsFor` beside the
  fault. `unknown-expand-role-trust-key` and `aliased-unknown-key` need the `aliased` grammar.
- Readings: (a) parse `actsFor` and `aliased` fully. (b) treat them as unknown predicates; the
  first of those cases would then report `invalid-shape` at `/pred`, not `unknown-op` at `/in/op`.
- My choice: (a) for the grammar. SPEC-9 is a PROPOSAL and SPEC-14 is outside the L1 list, so
  Level 1 as SPEC-0 defines it does not name them.
- What settled it: vector. The parse files pin the keys of both forms.
- Proposed spec text: SPEC-0 section 5.1: list SPEC-9 and SPEC-14 (predicate grammar only) under
  Level 1, or move the cases that need them to their own files.

### G29: `vcmp` with `cmp: "inSet"`
- Where: SPEC-2 section 9 (`ValMatch`, `Cmp`); `rhizomatic/term.py`, `_parse_valmatch`.
- The question: `vcmp` takes one `value: Primitive | Hole`. `Cmp` includes `inSet`, which needs a
  set. What does `{"vcmp": {"cmp": "inSet", "value": "a"}}` mean?
- What the spec says: "`match` with `cmp: inSet` requires an array const". Nothing for `vcmp`.
- Readings: (a) refuse at parse. (b) accept and treat as `eq`. (c) accept an array `value`.
- My choice: (a), `invalid-shape`. `ValMatch` has its own `inSet` arm, so (b) and (c) give two
  spellings of one meaning.
- What settled it: nothing. Input: the term above inside `hasPointer.targetValue`.
- Proposed spec text: "`vcmp` takes every `Cmp` except `inSet`."

### G30: The in-progress guard of the negation walk: does the revisited delta stand?
- Where: SPEC-2 section 4.3, ERRATA-2 E26; `rhizomatic/eval.py`, `negated_ids`.
- The question: "On revisiting an in-progress delta, both evaluators return 'not negated'." In
  `negated(d) = ∃ n : negates(n, d) ∧ ¬negated(n)`, an answer of "not negated" for `n` makes `n`
  a standing negator, so `d` is negated. A reader can also take the guard to mean "skip `n`".
- What the spec says: the sentence above, and "Evaluation assumes constructing such a cycle is
  infeasible."
- Readings: (a) the revisited delta stands and suppresses its target. (b) the revisited delta is
  skipped. The two give different answers on a cycle `a negates b`, `b negates a`.
- My choice: (a), the literal reading. The memo is shared across starting deltas, so on a cycle
  my answer can depend on which delta the walk starts from.
- What settled it: nothing. A cycle needs two deltas whose ids name each other; no vector can hold
  it, because every id must recompute.
- Proposed spec text: "The guard answers 'not negated' for the revisited delta, so it counts as a
  standing negator of the delta that reached it." Or say that the guard is unreachable on a
  verified set and its answer is not normative.

### G31: Does a reading's content address include its `name` and `alg`?
- Where: SPEC-5 section 7 (the Schema profile is `{props, default}`), ERRATA-3 S6 (optional
  `name` and `alg`), ERRATA-2 E18 (`schemaHash`); `rhizomatic/registry.py`, `parse_reading`.
- The question: the `readings` of `eval-expand.json` carry `name`, `alg`, `props` and `default`.
  The hash of a reading rides on each expanded target. Which keys enter the hash?
- What the spec says: S6: "The schema JSON profile (SPEC-5 §7) emits `name`/`alg` only when
  present." SPEC-5 section 7 itself lists only `props` and `default`, so its closed record would
  refuse `name`.
- Readings: (a) hash every key that is present, `name` and `alg` too. (b) hash `{props, default}`
  only. Also: may an inline `resolve` Schema carry `name`?
- My choice: first (a). It was wrong. Now (b): the hash covers `{props, default}` only. A
  registry reading may carry `name` and `alg`; an inline `resolve` Schema stays `{props,
  default}`, and my parser refuses `name` there, by SPEC-5 section 7.
- What settled it: contradiction, settled by the vector. `fix-expand-with-reading` holds the
  reading hash `1e201226…d005`. That is the hash of `{props, default}`. With `name` and `alg` the
  hash is `1e203a7d…7c26`. S6's "emits `name`/`alg` only when present" led me to (a).
- Proposed spec text: "`schemaHash` is the content address of the canonical CBOR of
  `{props, default}`. `name` and `alg` never enter it." Add `"name"?` and `"alg"?` to the SPEC-5
  section 7 grammar for a published Schema, and say whether an inline Schema may carry them.

### G32: Does a `fix` with `bindings` replace or extend the hole environment?
- Where: SPEC-2 section 4.8 ("`fix`'s optional `bindings` introduce the ambient hole environment
  (§6), flowing through `expand` beneath it"); `rhizomatic/eval.py`, `fix`.
- The question: a body with holes holds a nested `fix` term with its own `bindings`. Does the
  inner environment hold the outer names too? And what is an unbound hole?
- What the spec says: the sentence above. It points at "§6" for holes, but section 6 is
  relational completeness. ERRATA-2 E15 says it was "folded into SPEC-2 §4.8 + §9" and keeps no
  text. The rules of holes exist only in git history.
- Readings: (a) replace: the `fix` sets the environment, as it sets the root. (b) extend.
  For an unbound hole: (c) an evaluation error. (d) the hole matches nothing.
- My choice: (a) and (c). `fix` "sets the ambient root ... explicitly (ignoring any enclosing
  root)"; I read the environment the same way. An unbound hole is a loud error, not a silent
  empty result.
- What settled it: nothing. No vector holds a nested `fix` with bindings or an unbound hole.
  Input: `{"op": "fix", "schema": "ViewAsOf", "entity": "movie:matrix"}` with no bindings.
- Proposed spec text: restore the hole rules of E15 into SPEC-2 (a section of its own), with
  both answers.

### G33: Is a Schema's `props` optional?
- Where: SPEC-5 section 7 (`Schema ::= { "props": {...}, "default": Policy }`); `eval-resolve.json`;
  `rhizomatic/term.py`, `parse_schema`.
- The question: the grammar shows `props` without `?`. Several resolve cases write
  `{"default": {...}}` alone.
- What the spec says: the grammar above, and section 8 makes every record closed.
- Readings: (a) `props` is required, so those cases are malformed. (b) optional, kept in the
  hash only when authored.
- My choice: (b).
- What settled it: contradiction between the SPEC-5 section 7 grammar and the vector
  (`pick-latest-superposed` and others). The vector wins.
- Proposed spec text: write `"props"?:` in the SPEC-5 section 7 grammar, and say that an absent
  `props` is not the same bytes as `"props": {}`.

### G34: What does `all` give for an empty property?
- Where: SPEC-5 sections 3 and 4; `rhizomatic/resolve.py`, `apply_policy`.
- The question: section 4 says `pick` over zero entries is absent. It says nothing for `all`.
- Readings: (a) absent. (b) the empty array.
- My choice: (a), like `pick`; a View never shows a property that holds nothing.
- What settled it: vector, in part. `distinct-composes-with-absentAs` (`eval-distinct.json`)
  fails under (b) combined with G35 (b). No vector holds `all` on an empty property without
  `absentAs`. Input: `{"props": {"director": {"all": {"order": "lexById"}}}, "default": ...}` on
  the eval-resolve fixture.
- Proposed spec text: "`all` and `conflicts` over zero surviving values yield absent."

### G35: Does `absentAs` fire on an empty property, or on an absent result?
- Where: SPEC-5 section 3 (`absentAs(Const, Policy) // default for empty properties`);
  `rhizomatic/resolve.py`, `apply_policy`.
- The question: `absentAs(c, conflicts(...))` over a property with one claim: `conflicts` gives
  absent, but the property is not empty. Is the result `c` or absent? The same for `merge(sum)`
  over string claims only.
- What the spec says: "default for empty properties"; and "`absentAs` can fire for properties
  with no deltas at all".
- Readings: (a) only when the property has no entries. (b) whenever the inner policy is absent.
- My choice: (a), the words "empty properties".
- What settled it: nothing. Input: `{"props": {"releaseYear": {"absentAs": {"const": "none",
  "then": {"conflicts": {"order": "lexById"}}}}}, ...}` on the eval-resolve fixture: (a) gives no
  `releaseYear`, (b) gives `"none"`.
- Proposed spec text: say which of the two, and add that input as a vector.

### G36: Is an expanded filing pointer still excluded from the candidate?
- Where: SPEC-5 section 2.1; SPEC-2 section 4.5; `rhizomatic/resolve.py`, `candidate`.
- The question: an `expand` whose role matches the filing pointer's role replaces the root
  target with a nested HView. Candidate extraction excludes "EntityRef pointers targeting the
  HView's root". Is the replaced pointer still one of them?
- Readings: (a) yes: filing is a fact of the delta, and the expansion is view structure. (b) no:
  after expansion the target is an HView, not an EntityRef, so it renders.
- My choice: (a).
- What settled it: nothing. No vector expands a filing pointer. Input: `fix` of
  `{"op": "expand", "role": {"exact": "subject"}, "schema": "MovieBasic", ...}` at `movie:matrix`,
  then `resolve`.
- Proposed spec text: "A filing pointer is excluded from the candidate, expanded or not."

### G37: `eval-time.json` groups with no root
- Where: `eval-time.json`, cases `creation-order`, `validity-order` and the two id-tie cases;
  ERRATA-2 E9 ("`group` without an ambient root ... is an evaluation error").
- The question: these cases run `group` at the top level with no `root` key. E9 says that is an
  error. The expected View holds the property `value`, filed at `entity:time`.
- Readings: (a) the root is the one entity that the fixture names. (b) the case is an error. (c)
  the root is some fixed name.
- My choice: (a). The test takes the root from the fixture when exactly one entity id appears
  in it, and fails otherwise.
- What settled it: contradiction between E9 and the vector; (a) is the only reading that
  passes. The root is not in the file.
- Proposed spec text: add `"root": "entity:time"` to those four cases.
- Closed by issue #260: the four cases now name `"root": "entity:time"`, and the test reads it.

### G38: `schema-deltas.json` `pinnedRef` names no fixture
- Where: `schema-deltas.json`, `pinnedRef`.
- The question: the case evaluates a `fix` through a pinned hash and pins the bytes. It holds no
  deltas and no schemas, and names no other file.
- Readings: (a) the fixture and schemas of `eval-expand.json` (its note says "equals fix through
  the name", and `fix-expand-one-level` holds the same root). (b) some other fixture.
- My choice: (a). The bytes match the `eval-expand.json` fixture and registry.
- What settled it: vector, by trial. The file does not say it.
- Proposed spec text: add `"fixture": "eval-expand.json"` to `pinnedRef`, or copy the deltas in.
  Also: the hash `1e20b8c3…7360` is the body of `MovieBasic`, `ActorName` and the bootstrap at
  once, so "by hash" cannot tell which named schema the case means. Say that a registry keys a
  shared body once.

### G39: A definition delta with a repeated or missing field
- Where: SPEC-3 section 5, ERRATA-3 S3 and S6; `rhizomatic/loader.py`, `_fields`.
- The question: a definition delta has two `rhizomatic.hyperschema.term` pointers, or no
  `alg`, or `alg` 2, or a blob in uppercase hex. Which definition does the loader choose, and
  what does it report?
- What the spec says: S3: "the decoder re-encodes and compares bytes, so non-canonical blobs are
  rejected". SPEC-3 section 5.2 says a malformed lens binding "MUST fail rather than
  reinterpret". Nothing for a malformed definition.
- Readings: (a) the loader fails on the chosen definition. (b) the loader skips a malformed
  definition and takes the next one.
- My choice: (a). The loader picks the latest definition first, then fails if it is malformed.
  Skipping would let a malformed newer claim be hidden by an older one.
- What settled it: nothing. Input: `published` of `schema-deltas.json` with a second
  `rhizomatic.hyperschema.term` pointer.
- Proposed spec text: copy the 5.2 rule to definitions: "A malformed chosen definition makes the
  load fail."

### G40: Which deltas count as mapping claims and slot declarations?
- Where: SPEC-9 sections 2, 3 and 4.1 (a PROPOSAL); `rhizomatic/alias.py`, `closure`.
- The question: a mapping's slot pointer is shown with context `rhizomatic.alias.mappings`, and
  a declaration's with `rhizomatic.alias.concept`. Does the closure check those contexts? A
  delta with a fragment, a slot and a concept pointer is both shapes at once.
- What the spec says: "a mapping delta has at least one `rhizomatic.alias.fragment` pointer whose
  target is a string primitive and at least one `rhizomatic.alias.slot` pointer whose target is
  an EntityRef". For a declaration, only the layout, with no well-formedness rule.
- Readings: (a) roles and target kinds only; contexts are ignored. (b) the contexts must match.
- My choice: (a) for both shapes, by the mapping rule's text. A delta of both shapes counts as
  both.
- What settled it: nothing. The fixture writes every context as the layout shows, so (a) and
  (b) agree on it. Input: a mapping whose slot pointer has no context.
- Proposed spec text: give the slot declaration a well-formedness rule, and say for both shapes
  whether contexts count.

### G41: SPEC-9 is a PROPOSAL, but an L1 vector file pins it
- Where: `spec/09-alias.PROPOSAL.md`; `eval-aliased.json`; SPEC-0 section 5.1.
- The question: must an L1 witness implement a PROPOSAL?
- What the spec says: AGENTS.md: "Files marked `PROPOSAL` are working contracts until promoted".
  SPEC-0 section 5.1 lists SPEC-2, SPEC-3 and SPEC-5 for Level 1.
- Readings: (a) yes, every file under `l1-eval/` is Level 1. (b) no, `eval-aliased.json` is an
  extension.
- My choice: (a). I implement the closure and the relation signature.
- What settled it: nothing. Same finding as G28.
- Proposed spec text: list each file of `l1-eval/` with the spec that it needs, in the README.

### G42: Is the scope S(E) of a read built before or after the validity filter?
- Where: SPEC-17 section 4 ("Let D be the deltas the selection admits") and SPEC-2 section 5;
  `eval-anchored.json` `readCases`; `rhizomatic/anchored.py`, `anchored_read`.
- The question: a read case gives `now`. Its `expectedMembers` lists S(E*). Is D the admitted set,
  or the admitted set at `now`?
- What the spec says: a selection is "a pointwise predicate `admits(d)` ... authorization, read
  closure, a historical cutoff on arrival". Validity is not in the list.
- Readings: (a) S(E) over the raw admitted set; evaluation then filters by `now`. (b) S(E) over
  `D_now`.
- My choice: (a). Validity is a filter of evaluation (SPEC-2 section 5), not of the selection.
- What settled it: nothing. Every fixture delta of the read cases is valid at `now` 38 (the
  "expired" note runs to 40), so (a) and (b) agree. Input: a read at `now` 41 of `plant:b`.
- Proposed spec text: "S(E) is built over the admitted set; validity at `now` applies inside the
  evaluation."

### G43: The reason words of the anchor analysis
- Where: SPEC-17 section 5; `eval-anchored.json` `analysisCases`; `rhizomatic/anchored.py`,
  `analyze`.
- The question: the vector pins `{"anchored": false, "reason": ...}` with the words `aliased`,
  `reflection`, `result-sort` and `unknown-schema`. Section 5 names no reason word, and no rule
  for a DSet result, an unknown schema, a `resolve` at the top, or `actsFor`.
- What the spec says: the table of section 5. "`actsFor`: already refused by core/1".
  "`resolve`, every reading order: no source access".
- Readings: for `resolve` at the top: (a) anchored when its operand is. (b) `result-sort`. For
  `actsFor`: a reason of its own, or a parse refusal.
- My choice: the four words of the vector. A DSet-sort term at the top is `result-sort`; a
  `resolve` is anchored when its operand is and no `byPred` order of its reading holds
  `aliased` (issue #258, ERRATA-5 R11); `actsFor` gives the reason `actsFor`. The checks run
  in term order, so the first fault in that walk is the reason.
- What settled it: spec and vector (issue #258, 2026-12-11). SPEC-17 section 5 now holds the closed
  list of the words and the order of the checks, and `eval-anchored.json` holds terms with two
  faults. This changed the code: `actsFor` gives `acts-for`; a `resolve` of a
  DSet-sort term is `result-sort`; an `expand` is checked role, input, reading, schema body. Input: `{"op": "resolve", "schema": ..., "in": <a plain gather>}`.
- Proposed spec text: add the reason words to section 5 as a closed list, with one rule each.

### G44: How does a `PPred` pin an `inView` sub-term, and how many discovery rounds?
- Where: SPEC-17 sections 5 and 6; `rhizomatic/anchored.py`, `_first_pin`, `anchored_read`.
- The question: (1) "a conjunct `hasPointer{targetEntity: G}`": may that `hasPointer` carry other
  fields too (a `role` beside `targetEntity`, as in `eval-reflective.json`)? (2) The discovery
  loop has no limit in the text.
- What the spec says: (1) the words above. (2) "the number of rounds is at most the expansion
  depth plus one".
- Readings: (1a) any `hasPointer` with `targetEntity` pins: the other fields only narrow it.
  (1b) only a `hasPointer` with `targetEntity` alone. (2) no limit, or a limit.
- My choice: (1a), because the extra fields cannot widen the match. (2) a limit of 64 rounds,
  after which the read fails. The registry refuses cycles, so the depth is finite.
- What settled it: nothing for (1): the `inView` sub-terms of `eval-anchored.json` hold
  `targetEntity` alone. Nothing for (2). Input for (1): the `reflective-roster-select` term of
  `eval-reflective.json`, analyzed.
- Proposed spec text: "A pin is any `hasPointer` conjunct whose `PPred` holds `targetEntity`."

## Harness

No CI job outside this witness went red during this work, so I read no tool file.

## Forbidden sources

I read no forbidden source, by accident or otherwise. I read `spec/`, `vectors/`, `AGENTS.md`,
`docs/process/agent-rules.md`, `.github/workflows/ci.yml` and `tools/check-all.mjs`, and the
brief. The RFC 8032 and BLAKE3 test vectors in the tests come from those public standards.

## Summary

The witness passes every vector file of Level 0 (14 files) and of Level 1 (16 files).
`witness.json` declares Level 1.

Count of entries by "What settled it" (an entry with two values counts under the first). After
the review of PR #238, G13 and G27 moved to `spec`, and G45 and G46 were added:

| Value | Count | Entries |
|---|---|---|
| spec | 8 | G1, G7, G9, G11, G12, G13, G24, G27 |
| vector | 11 | G2, G14, G15, G18, G20, G25, G28, G34, G38, G43, G45 |
| nothing | 21 | G3, G4, G5, G8, G10, G16, G19, G22, G23, G26, G29, G30, G32, G35, G36, G39, G40, G41, G42, G44, G46 |
| contradiction | 5 | G6, G17, G31, G33, G37 |
| blocked | 1 | G21 |
| total | 46 | |

The five guesses most likely to make two honest witnesses disagree:

1. **G23: two copies of one delta with different signatures.** The id excludes `sig`, so the
   set digest agrees while the pack bytes and the HView `sig` differ. A first-copy-wins set is
   also order-dependent.
2. **G6: a JSON integer token past 2^53.** SPEC-1 section 4.2 says round to nearest. Section 4.1
   says values that no f64 holds exactly are "rejected everywhere, always". A host with one
   number type rounds; Python can tell and must choose.
3. **G4 and G19: what a reader refuses.** No vector holds a well-formed but non-canonical CBOR
   item or pack. One witness refuses `fa3f800000` or a padded string table; another accepts it.
4. **G35: `absentAs` over a non-empty property whose policy gives absent.** "Default for empty
   properties" reads both ways. `conflicts` with one value shows it.
5. **G10: an empty entity id or a malformed DeltaRef hash.** The spec names no rule. A witness
   that refuses `{"id": ""}` splits from one that admits it, at admission.

Runners-up: G32 (the hole environment of a nested `fix`, and an unbound hole), G36 (an expanded
filing pointer in a candidate), and G42 (the scope of an anchored read before or after `now`).

Places where the vectors themselves need a fix: the README's evaluation shape (G25), the missing
`root` of four `eval-time.json` cases (G37), the missing fixture of `schema-deltas.json`
`pinnedRef` (G38), and ERRATA-8 P4's stale `"version": 1` (G17).

## After the review of PR #238

### G45: How is a View's JSON rendering compared?
- Where: SPEC-5 section 5; `vectors/README.md` (bytes values are base64url); every case with
  `expectedView`; `rhizomatic/resolve.py`, `view_to_json`; `tests/l1.py`, `assert_view`.
- The question: "Conformance vectors pin both a JSON rendering and the canonical hex". The
  vectors write `1999` where the View holds the f64 1999.0, and `17.799999999999997` where a
  printer can choose another spelling of the same f64. What exactly must equal what?
- What the spec says: a bytes leaf renders as `{ "mime": …, "value": "<base64url>" }`. Nothing on
  the text of numbers, or on key order.
- Readings: (a) compare JSON text. (b) parse the pinned JSON (correctly rounded, SPEC-1 section
  4.2) and compare values, with booleans, numbers and strings kept apart.
- My choice: (b). Text equality would pin a number printer that the spec never names. Python
  says `True == 1`, so the comparison tags each kind (G11).
- What settled it: vector, for the structure and the base64url leaves (32 cases in
  `eval-resolve`, `eval-bytes`, `eval-distinct` and `eval-time`). Nothing, for the text form.
- Proposed spec text: "`expectedView` is compared as parsed JSON values, not as text. A bytes
  leaf's `value` is unpadded canonical base64url."

### G46: Which pointer makes a delta the definition of an entity?
- Where: SPEC-3 section 5, ERRATA-3 S3 and S6; `rhizomatic/loader.py`, `_load`.
- The question: the bootstrap gathers every delta filed under `definition` at the entity. A delta
  can file there through another pointer, while its `.defines` pointer names another entity, or
  names this entity with another context.
- What the spec says: the layout `{ role: "rhizomatic.hyperschema.defines", target:
  EntityRef(schemaEntity, context: "definition") }`. Nothing on a delta that holds a second
  pointer, or two `.defines` pointers.
- Readings: (a) any delta that the bootstrap files under `definition` and that holds some
  `.defines` pointer. (b) only a delta whose `.defines` pointer itself targets the entity with
  context `definition`.
- My choice: (b). Reading (a) was my first code, and the reviewer of PR #238 showed that it loads
  the definition of another entity. A delta with two `.defines` pointers, one of them right, still
  counts; G39 decides what a malformed one does.
- What settled it: nothing. No vector holds the input. My tests hold three:
  `tests/test_review_238.py`, `LoaderChecksTheDefinesPointer`.
- Proposed spec text: "A delta defines the entity E only through a `.defines` pointer whose
  target is `EntityRef(E, context: "definition")`. A loader ignores every other delta that the
  bootstrap gathers."
