# Rhizomatic — Elixir witness (Level 1)

The third witness. Built **from `spec/` + `vectors/` only** (issue #19's experiment: is the
conformance suite sufficient to conform to?) — no file under `implementations/ts`,
`implementations/rust`, or `docs/` was consulted. What that surfaced lives in
[FINDINGS.md](FINDINGS.md) (the Level 0 log). Level 1 was built the same way, clean-room (issue
#237): its guess log is [GUESSES.md](GUESSES.md). Keep it current if you extend this witness.

Conformance level: **1** (SPEC-0 §5.1, Evaluator), declared in [witness.json](witness.json).
Every file of `vectors/l1-eval/` passes: the operator algebra, HyperSchemas, resolution,
`aliased` (SPEC-9) and anchored reads (SPEC-17), on top of Level 0 (parse, canonically
serialize, content-address, sign/verify, pack). The materialization contract keeps a copy of
this level (`contracts/materialization/`); a change of level changes both in one commit
(GUESSES, "Harness"). L2+ only when a consumer needs it.

## Commands

```
mix test          # the whole conformance suite; loads ../../vectors/ directly
mix format        # standard formatter, config in .formatter.exs
```

Requires Elixir ≥ 1.18 (built-in `JSON`) on OTP ≥ 27. No deps — `mix test` needs no
`deps.get`, no network, no NIF toolchain.

## Layout

```
lib/rhizomatic/
  cbor.ex        canonical deterministic CBOR (RFC 8949 §4.2.1 profile): tagged AST
                 {:tstr,_}|{:bstr,_}|{:float,_}|{:bool,_}|{:arr,_}|{:map,_}, hand-rolled
                 f16/f32 shortest-float ladder (incl. subnormals), validating decoder
  blake3.ex      pure-Elixir BLAKE3-256 (external standard; boring transcription)
  hash.ex        multihash content address (0x1e 0x20 + digest; lowercase hex at boundaries)
  base64url.ex   canonical unpadded base64url decode/encode (reject, never repair)
  delta.ex       claims boundary validation + canonical bytes + id (SPEC-1 §2/§4.1)
  profile.ex     JSON debug profile parser (SPEC-1 §4.2) — the ONE blessed int→float point
  ed25519.ex     signing via :crypto; §5.1 five-check STRICT verification hand-rolled
                 (pure-Elixir Edwards arithmetic — never a library's default verifier)
  signer.ex      author↔key match on sign; verify = id recomputes, then strict Ed25519
  set_digest.ex  provisional D10 membership digest
  pack.ex        SPEC-8 L0 pack: build (byte-deterministic) + unpack (fsck on every record)
  term.ex        L1: fail-closed parser of the term, Pred and Schema JSON profiles (SPEC-2 §8-9,
                 SPEC-5 §7), structured {kind, path} errors, term and schema hashes
  pred.ex        L1: predicate lowering (holes, root, inView, aliased) and per-delta evaluation
  eval.ex        L1: the operators, negation walk, HView and DSet canonical bytes; raw / evalAt
  registry.ex    L1: HyperSchemas and readings by name and hash; refs and cycle checks
  resolve.ex     L1: SPEC-5 policies, orders, candidate extraction, View canonical bytes
  alias.ex       L1: the aliased closure and relation signatures (SPEC-9 §4-5)
  schema_deltas.ex  L1: bootstrap gather, loadHyperSchema / loadSchema from definition deltas
  anchored.ex    L1: SPEC-17 scope S(E), static anchor analysis, anchored read with discovery
test/            one file per vector family + boundary_test.exs (D14 native-int, D16 byte-honest strings)
test/support/vectors.ex   loads ../../vectors/*.json via built-in JSON
test/support/eval_vectors.ex  l1-eval fixtures (ids recomputed), registries, case runs, rejects
```

## Conventions (this witness)

- **Reject, never repair** at every boundary; errors are tagged tuples, never coerced values.
- **Tagged CBOR AST**, not raw Elixir terms: on the BEAM a binary can't say whether it is text
  or bytes, and `42`/`42.0` are distinct terms — the AST makes both distinctions explicit.
  D14 is enforced twice: `Delta.validate` rejects native integer terms; `Cbor.encode` only
  accepts `{:float, f}` with an actual float.
- **Byte-honest strings** (D16): no NFC validation; `String.valid?` still gates that text fields are valid UTF-8 (a BEAM binary can be arbitrary bytes).
- Pure functions, no I/O in `lib/`; only tests touch the filesystem.
- Crypto split: OTP `:crypto` for Ed25519 *signing* + SHA-512 (deterministic, criterion-free);
  verification and BLAKE3 are hand-rolled from their specs. Correctness over speed everywhere.

## Gotchas learned during bring-up

- The pack record layout is pinned by `vectors/l0-pack/pack.json`'s bytes, which carry more
  than SPEC-8 §3's grammar says (the `"i"` id field; strings-table sort order; `version` as a
  float). Trust the vector; see FINDINGS F2–F4 before touching `pack.ex`.
- The strings table sorts by **raw** UTF-8 byte order; CBOR **map keys** sort by *encoded*
  bytes (length head first). Two different orders — don't unify them.
- ExUnit fixture strings that must be non-NFC are written as explicit UTF-8 byte literals
  (`<<?e, 0xCC, 0x81>>`) so no editor or tool can silently normalize them.
- L1 values are tagged too: a primitive is `{:string, s} | {:number, f} | {:boolean, b}`, so
  the canonical order (SPEC-2 §3) and View bytes never confuse `"1"`, `1.0` and `true`.
- An HView carries `ran`, the entities where its evaluation ran a schema (SPEC-17 dynamic
  anchors). It is not part of the canonical bytes.
- A reading's content address covers `props` and `default` only. The vectors pin that against
  ERRATA-3 S6 (GUESSES G20). Do not "fix" it to S6 without a vector change.
- A reject test names its stage (`:parse` or `:eval`), so it cannot pass for another reason
  (GUESSES G30).
- The evaluator rehashes every input delta and refuses a stale id (SPEC-2 §4.3). A record made
  with `Eval.signed_delta/2` carries `sig`, is verified by the strict criterion, and keeps its
  `sig` in the canonical HView (GUESSES G52, G54).
- `fix` refuses a body that does not give an HView (GUESSES G33). A timed read takes a finite
  number as `now`; an integer is the equal float (GUESSES G53).
- A test that pins a JSON `expectedView` compares it strictly after `Resolve.view_json/1`.
