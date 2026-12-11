# Go witness — notes

This witness was built clean-room from `spec/` and `vectors/` only (issue #237). It read no
other witness. `GUESSES.md` records every place where the spec did not decide the code. Keep it
current: write an entry when a question comes up, before you test a reading.

## Level

`witness.json` declares Level 1. Every file of `vectors/l0-delta/`, `vectors/l0-pack/`,
`vectors/keys/` and `vectors/l1-eval/` passes. The witness does not implement L2 (the reactor),
`vectors/l2-reactor/`, `vectors/l3-schema/`, `vectors/principal/`, `vectors/store/` or the
SPEC-16 materialization vectors.

## Toolchain and commands

- Go 1.27.5, standard library only. No module dependency, so no `go.sum`.
- From this directory: `test -z "$(gofmt -l .)"`, `go vet ./...`, `go test -count=1 ./...`.
  `-count=1` turns off the test cache, so the gate never reports a cached pass.
- CI runs the same three steps in the job "Go witness (L1)" of `.github/workflows/ci.yml`.
- `node tools/check-all.mjs go` from the repo root runs the checks of `witness.json`.
- `RHIZOMATIC_VECTORS_DIR=<dir> go test -count=1 ./...` runs the tests over another copy of `vectors/`.
  Use it to damage a pinned output in a scratch copy and see the gate turn red.

## Layout

| Package | Holds |
|---|---|
| `jsonstrict` | A JSON parser that refuses what `encoding/json` repairs: repeated keys, lone surrogates, invalid UTF-8, overflowing numbers. |
| `cbor` | The canonical CBOR profile of SPEC-1 §4.1, encoder and strict reader (depth 256). |
| `blake3` | BLAKE3 from its paper; `testdata/` holds the official vectors. |
| `ed25519strict` | The five checks of SPEC-1 §5.1 with `math/big`. Signing uses `crypto/ed25519`. |
| `delta` | Claims, the closed JSON profile, base64url, content addresses, signing, the delta set and the D10 digest. |
| `pack` | The SPEC-8 pack: pack, unpack, the index checks. |
| `eval` | The L1 evaluator: SPEC-2 terms and predicates, SPEC-3 registry and definition loaders, SPEC-5 resolve, SPEC-9 `aliased`, `actsFor` syntax (SPEC-14 §5), SPEC-17 anchored reads. |
| `internal/vt` | The vector loader for tests. It reads every vector file with `jsonstrict`. |

## Language traps found

- `encoding/json` keeps the last of two equal keys and turns a lone surrogate into U+FFFD.
- `encoding/base64` skips CR and LF inside the input (GUESSES.md, G30).
- Go map order is random. Every output from a map is sorted first (G34).
- `Num(42)` compiles from an untyped constant. A Go `int` cannot reach a claim (G6).
- `crypto/ed25519.Verify` is not the SPEC-1 §5.1 criterion. Do not call it.
