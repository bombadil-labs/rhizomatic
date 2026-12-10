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
- What settled it: nothing. Input: the control case of `deltas-sig-edge.json` with the author
  hex in uppercase.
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
