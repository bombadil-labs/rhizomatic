# Program assertions · preview.1

Worked declarations for `census` under [chapter 22](../../spec/alg2/22-program-assertions.md).
The machine-readable vector is [program-assertions.json](program-assertions.json).

- **Program Entity:** `63656e737573` (UTF-8 `"census"`)
- **Author key (`K`, RFC 8032 test 1):** `d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a`
- **Gathering program pin:** `ee064b67dd46977fc9b14485130318ac8445324e9d4902e9f964ada299f81b10`
- **Expected assembled program pin:** `665138f7647d731e9b2fe80fea1e44ca59379012f13f5449b54df3b341eb4023` (405 octets, matching [census.cbor](census.cbor))

## Eight declarations

| Section | Order | Name | Ref | Body octets |
|---|---|---|---|---|
| `param` | `0/1` | `ask` | `51f869c23c5f6680a427ff209038d4bc7fd8702f7e5df8376b7439f540633e44` | 199 |
| `slot` | `0/1` | `u` | `1a6b0b7a8a9f14b093645049e894397af3828a78f3f6b432d043c9b7d67b044c` | 161 |
| `instruction` | `0/1` | `check` | `b5788efc7e4e2b219b2d6c5600760c9effb466b65c6a776337554e1a7a8e1b54` | 208 |
| `instruction` | `1/1` | `fetch` | `9aaa2cf43dfc77dd52ae16add3d4e6dadc5d85b3318e025ec8b343f76e4c0820` | 207 |
| `instruction` | `2/1` | `refs` | `38ea434b552d773e291aa45af9b5245db62bfdf8521218695181104a3c846d96` | 278 |
| `output` | `0/1` | `catalog` | `8217537ccb59263aab00513912ad78b6e263f6a76052b30e2e26d0a0e99d6d10` | 233 |
| `output` | `1/1` | `reports` | `d2e580f97ca6911dbd1d4916c5cbde2e492f512591170b50f229da9e8c5f8044` | 279 |
| `output` | `2/1` | `headers` | `007f1cfc63e3b00104033dfd602170167c44c3b73c1f28d0cfa3261cf199ca0c` | 318 |

Each entry in [program-assertions.json](program-assertions.json) supplies the exact chapter 02
assertion bytes (`bodyHex`), chapter 03 author proof bytes (`proofHex`), and readable JSON
draft (`draft`). Decoding the eight bodies, feeding their pointers to assembly under chapter 22 §3
(or importing the eight body/proof pairs and running `gather.cbor` for Entity `63656e737573` and
author set `{K}`) yields `expectedProgramHex` and `expectedPin`.

## Four single-fault refusal cases

Each case under `refusals` in [program-assertions.json](program-assertions.json) introduces
exactly one fault into the eight `census` declarations and states its expected refusal code
and Ref set:

| Case | Fault | Expected code |
|---|---|---|
| `trailing-octet-in-expr` | Append `0x00` to `expr` of declaration 4 (`refs`) | `invalid-declaration` |
| `conflicting-slot-order` | Add slot `v` at order `0/1` alongside slot `u` | `conflicting-order` |
| `duplicate-local-name` | Add slot `ask` at order `1/1` colliding with param `ask` | `duplicate-name` |
| `mixed-program-entity` | Point declaration 1 (`u`) at Entity `"other"` (`6f74686572`) | `mixed-program` |

## Publication assertion

`publication` in [program-assertions.json](program-assertions.json) carries the signed
canonical chapter 11 §5 publication of `census` by `K` (`Ref`
`b7e0618f5ebe997fafe4fffed1845116dce10b56f7a200a843f78fcb7269db3e`): `rhizomatic.program`
(`application/cbor`), `rhizomatic.program.pin` (`application/octet-stream`, 32-octet pin,
indexed via `incoming`), and `rhizomatic.program.entity` (`Entity("census")`), with null times.
The lookup program pin (`publishedPin`) is
`6d27e9a167ad2154b26ed4717a80dbe309858114cc42c4ad27aa1572f49143f7`.

`publicationRefusals` covers five single-fault lookup refusals: `outsider-author`
(`no-publication`), `cosign-only` (`no-publication`), `lying-pin-pointer`
(`invalid-publication`), `two-standing-publications` (`ambiguous-publication`), and
`withdrawn-publication` (`no-publication`).
