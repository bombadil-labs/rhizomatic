# Repository path cases · preview.1

Use [chapter 19](../../spec/alg2/19-at-paths.md) and the synthetic
[chapter 18 records](at-references.md#1-source-and-observer). These are
local test identities. No DID lookup or network assertion is intended.

## 1. One tree and two signatures

Start with three paths under did:web:lab.example.com. The repeated C1
is intentional. The paths differ in only the last octet.

| Full path | Value | SHA-256 of path begins | Layer |
|---|---|---|---|
| org.example.run/Run-1 | C1 | c5bed4 | 0 |
| org.example.run/Run-3 | C2 | f737f1 | 0 |
| org.example.run/Run-5 | C1 | 0eb0f5 | 2 |

The leaf holds Run-1 and Run-3. The first k has 21 octets. For the second
use p = 20 and k = hex 33. Every child there is null. The middle has
e = [] and l linking the leaf. The root has Run-5 in full, t null and l
linking the middle. Node maps encode e before l. Each link occupies
41 octets including the tag, byte string header and initial zero.

| Block | Octets | CID |
|---|---|---|
| [Leaf](at/leaf.cbor) | 135 | `bafyreifrwchiqfy3vhe63gslamln4dmj7pw6lcrzuuedflbzpfcmm76xz4` |
| [Middle](at/middle.cbor) | 47 | `bafyreiennbs6sshydz3d34scu3d23bvgndc2rqhe4dsbrciv6lt5tzn3hq` |
| [Root](at/root.cbor) | 121 | `bafyreieb7khllp34zm7d6yrnd24xl22g7fpwcxzpj34fde734p4zk7bwtm` |

The [unsigned commit](at/unsigned.cbor) has the above DID, revision
`3jzfcijpj2z2a`, data linking the root, null prev and version 3. The
108 octets have SHA-256
`293d5be5b4215db49e73fc9f8739f5b206e25af5df5cbc4bfb68558eb8d85f11`.
Insert the complete sig field after rev, at zero-based offset 47, and
change the map header from a5 to a6. Verify these fixed signatures.
Fresh signing need not reproduce the signature bytes.

**K** uses k256. The [signed commit](at/k256.cbor) is 178 octets.
HK = `bafyreictdusr6zmfp22jygarpvhef5dpo2uxcjrbw7cngzk3biqqsyceby`.

    point 03a4011a820039f5d7753f215141c147a7e91a70beced142079e041ce4599dd4e3
    r     01a06024e7dc85e95d3c28c5978cf2792879bd128b68922bd363853594482f8d
    s     5e5437f3607384763a8fb847be91b049c499466c1c80ebdd0dffa3cb2976a83d

**P** uses p256. The [signed commit](at/p256.cbor) is 178 octets.
HP = `bafyreicaoegvsuza5iteyceprn6b3qai7doayogohb6ekodurvkezwewmq`.

    point 031629c053ffdc0269ad9a7ffa65769aa8411608b8f2327bf62d4ab26d40a4560c
    r     d11673f1e030d401418c3ee0dafb399afb92e53ef78e93a6ff7645a64aaea7c0
    s     6973071262cc84647c4596069ff84053fd4388f7f7e07a9c846304a59610a89f

These are alternative fixtures for the same unsigned bytes. Each test
reader directly accepts only the indicated repository key at its own
commit at Time(0) for this test. The two commits imply no time order
or real rotation. Neither key is the observer's Ed25519 key.

## 2. Search from either signed commit

The blocks column is the exact ordered proof after the commit. Totals
include that commit. No query needs either record body.

| Key under org.example.run | Blocks | Total octets | Fact |
|---|---|---|---|
| Run-1 | Root, Middle, Leaf | 481 | C1 |
| Run-2 | Root, Middle, Leaf | 481 | absent between two entries |
| Run-3 | Root, Middle, Leaf | 481 | C2 |
| Run-4 | Root, Middle, Leaf | 481 | absent after the last leaf entry |
| Run-5 | Root | 299 | C1 |
| Run-6 | Root | 299 | absent after the root entry |

Withhold Leaf. Run-1 through Run-4 now give `missing-block`. Run-5 and
Run-6 still succeed. Withhold B1 as well. At Run-5 the path still gives
C1 and the content is unavailable. At Run-1 the path is unknown even
if another delivery supplies B1. With the original full proof, checking
a citation of C2 at Run-1 gives different, C1. Supply B2 and its content
matches that citation. A location and a block answer different questions.

## 3. Failure order

Start with K and the explicit proof for Run-1. Keep HK fixed unless
specified. When repinning a changed commit, assume the test reader
independently accepts the original public point at that new CID.
Every failure here leaves the path unknown in the absence of other proof.

| Change | First result |
|---|---|
| Invalid record key and missing binding | invalid-location |
| Only the publisher supplies the key and commit | untrusted-key |
| Only a current key document, with no accepted historical binding | untrusted-key |
| Omit the commit and Root | missing-block |
| Substitute P under HK, or truncate K | block-mismatch |
| Change prev from null to absent and repin | invalid-commit |
| Append a trailing null octet to K and repin | invalid-commit |
| Use a different well-formed expected DID, with a binding for it at HK | invalid-commit |
| Change the first revision digit to z and repin | invalid-commit |
| Change the final revision digit to b and repin without signing again | invalid-signature |
| Replace either signature's s by its curve order minus s and repin | invalid-signature |
| Directly pin the p256 point at HK instead of K's key | invalid-signature |
| Omit the leaf, or supply no nodes | missing-block |
| Supply Leaf immediately after Root | block-mismatch |
| Corrupt a byte of Leaf without changing the links | block-mismatch |
| Append a second Leaf to the selected list | extra-block |
| Supply a pool containing all nodes in reverse order, P, K and duplicate Leaf | C1 under HK |
| In that pool replace the sole Middle with a corrupt copy | missing-block |

For these **node checks** assume the indicated change was made by the
repository author, all ancestor links and the trusted commit were updated
and its signature passes. These are separate structural cases, independent
of the two fixed signatures above.

| Change | Result |
|---|---|
| Link Root directly to Leaf, query Run-1 | invalid-tree, layer 1 expected |
| Link Root directly to Leaf, query Run-6 | absent, left subtree unvisited |
| Give Root's Run-5 entry t linking Middle, withhold Middle, query Run-6 | missing-block, never absent |
| Same Root, supply Middle and Leaf, query Run-6 | invalid-tree, Leaf outside the inherited interval |
| Same Root, supply Middle and Leaf, query Run-4 | absent, right subtree unvisited |
| Give Middle a null l | invalid-tree, empty nonroot leaf |
| Use Middle as the root | invalid-tree, empty root with child |
| Use a root with e = [] and null l | absent |
| Give the first entry of Leaf p = 1 | invalid-tree |
| Use p = 19 and k = hex 2d33 for Run-3 | invalid-tree, prefix must be maximal |
| Repeat the first path as the second, query Run-1 | invalid-tree even on an early hit |
| Replace Run-3 with Run-6 at layer zero using maximal compression | invalid-tree, outside inherited interval |
| Add a child link after Run-3, query Run-1 | invalid-tree, child below layer zero |

The Root with both l and t linking Middle has 161 octets and CID
`bafyreicmifyvvnci4tj5kof2tijtgpthw6q2ogecxkt7fxb5p6ql7wus4a`.
For a valid right branch leave l as before and give t its own empty
intermediate node pointing left to a new leaf. Give that leaf Run-6
and Run-8 at layer zero with values C2 and C1 respectively. Run-6
now gives C2. Run-7 gives absence only with that leaf supplied.

A successful proof plus a failed delivery still establishes the successful
fact. Losing the accepted key premise prevents checking the corresponding
Replay. An authorized reader retaining the original binding, its evidence
and the proof can check the historical path offline after a host change.
No proof in this file establishes currentness, delivery of a record block,
laboratory endorsement or a covered Rhizomatic read.
