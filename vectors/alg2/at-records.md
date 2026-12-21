# AT record exchange · preview.1

Astra derived the keys and CIDs under [chapter 17](../../spec/alg2/17-at-records.md)
using literal AT headers, existing member bytes, SHA-256 and base32. Each .cbor
fixture contains the whole **outer** AT record. Each JSON file represents the
same value. Keys and CIDs below use their entire case-sensitive spellings.
The collection is `pub.rhizomatic.object2p1` throughout.

## 1. Publish the signed claim

Take A and P from [claim.cbor](files/claim.cbor). For A use
[assertion.json](at/assertion.json) and [assertion.cbor](at/assertion.cbor).
For detached proof P use [proof.json](at/proof.json) and
[proof.cbor](at/proof.cbor). The record keys differ, although both members
concern the same assertion.

| Member | Record octets | Record key | Record CID |
|---|---|---|---|
| A | 118 | `e37208280cc02adb1b4aa5bb87ed817ea8e0b5ca18a2f5e8f42c897c36502655` | `bafyreibkvuqtzrbzg2ekuq55vh6c2qj2tbw76vm2x37bwybwqcxec6icuy` |
| P | 207 | `a7a26f6c2598ada039677ab7a46f0a36f0f844d47a18fefc08f229c4d27592ff` | `bafyreidojqf3wujja6lzgylce6jewavrlbk5vwxphqeb5mvyopsfdv7zku` |

The data records have the following literal hex layout. Insert A after 58 4e
or P after 58 a7. The two Text keys in encoding order are data and $type.

    a2 64 64617461
       58 4e A
       65 2474797065 78 18 7075622e7268697a6f6d617469632e6f626a656374327031

Read P first. Its shape passes and verification is pending. With A and P
in a single authorized snapshot the chapter 03 check gives author K.
Deliver A again from a second DID. The AT location changes. Neither the CID
nor the signer set changes. If only the second account holds A and only the
first holds P, a union of their separate proof-index reads finds no signer.

For each [chapter 16 fixture](files.md) send one record per member, then
recover the explicitly selected bytes in reverse order of file membership.
Re-encode the set in file order. Expect byte equality with the original file.
The totals count only the canonical AT record values, excluding paths,
repository structures and all network overhead.

| File | Records | Total record octets | Recovered file octets |
|---|---|---|---|
| [claim](files/claim.cbor) | 2 | 325 | 278 |
| [filter](files/filter.cbor) | 5 | 700 | 539 |
| [read](files/read.cbor) | 8 | 2,335 | 2,060 |

For read omit A during recovery. The remaining seven records pass individually.
They cannot verify the original Replay. Recover the exact A from another
authorized delivery. The original Replay can now be checked under its own pins
and authority. The second carrier has supplied no new membership or coverage.

## 2. Inline and blob boundaries

Use a [standalone Text value](../../spec/alg2/05-typed-bytes.md#1-one-value).
Start with these 30 octets, then append the indicated Text header in hex
and exactly the stated number of lowercase ASCII x octets (78 hex).

    85 70 7268697a6f6d617469632e76616c7565 02 69 707265766965772e31 02

| Member | Text header | Count | Member octets | Delivery |
|---|---|---|---|---|
| I | 79 7fdf | 32,735 | 32,768 | data with Bstr header 59 8000 |
| B | 79 7fe0 | 32,736 | 32,769 | blob |
| M | 7a 007fffdd | 8,388,573 | 8,388,608 | blob |
| X | 7a 007fffde | 8,388,574 | 8,388,609 | Valid member, selection unavailable over this carrier |

| Member | Record octets | Record key | Record CID |
|---|---|---|---|
| I | 32809 | `eebbadcee75b558d18928809d15e87966b5baf3167acef7d0c853ff01abaa492` | `bafyreicexwdbjeugua37lj3zn6mb6zjleyad2zyowimrpjbdq5gfjyyhoq` |
| B | 138 | `ee03bcf70ffa760d7f2d211a56de05e880bfd085b36d206b089266c2e779e434` | `bafyreidl5pboha3eusq5xfg3zxhw5umairor7ifthn2uqsjyjnjsoqimju` |
| M | 140 | `7f596035c8278ee3d4ded8e28ad7f66a36c14b2b59f88911c7fc5f5a40e40fa7` | `bafyreidaboitumy2lfy73iqgup24fjdrtslnyfvhwqbuyaxqpynrm2gspi` |

For B use [blob.json](at/blob.json) and [blob.cbor](at/blob.cbor) with raw CID
`bafkreihoao6pod72oygx6ljbdjln4bpiqc75bbntnuqgwcesm3boo6pegq`.
The descriptor's link begins d8 2a 58 25 00 01 55 12 20 followed by B's 32
digest octets. Size is 19 8001. For M use raw CID
`bafkreid7lfqdlsbhr3r5jxwy4kfnp5tkg3auwk2z7cerdr74l5nebzapu4`
and size 1a 00800000. Only the link digest and size change between these
two descriptors. The descriptor bytes without the blob cannot supply a member.

## 3. Candidate decisions

Start each case afresh. Unless testing a mismatched CID or key, give the
recomputed identifiers for structural changes. All locations otherwise use
the expected collection and the original account. All blob cases supply the
correct bytes unless varied.

| Change | First result |
|---|---|
| Use pub.rhizomatic.claim as collection and omit data in A | invalid-location |
| Uppercase the first digit e of A's key | invalid-location |
| Supply P's key at A's record and CID | member-mismatch |
| Supply P's advertised CID for A | record-mismatch |
| Omit $type, append #main to it, or add createdAt | invalid-record |
| Include both data and blob or neither | invalid-record |
| Use data of zero length, B inline or I via blob | invalid-record |
| Reverse JSON fields and change whitespace | Same record and CID |
| Remove P's final base64 padding character | Same record and CID |
| Replace the final wgY= in P's base64 by wgZ=, setting a pad bit | invalid-record |
| Use a bare string in place of the $bytes object or duplicate the data key | invalid-record |
| Reverse binary map order, encode a length nonminimally or append f6 | invalid-record |
| Use a record CID codec inside B's raw link, or size 32768 | invalid-record |
| Supply I's key for B and omit the blob | member-mismatch |
| Give B a wrong advertised CID and omit the blob | record-mismatch |
| Withhold B's blob | blob-unavailable |
| Truncate B's blob or flip one octet without changing length | blob-mismatch |
| Change A's inner generation to 3, updating both identifiers | unsupported |
| Carry the file envelope itself inline at its own digest | invalid-encoding from member inspection |
| Flip the last bit of P's signature, recomputing key and record CID | Member shape accepted, proof fails verification against A |

## 4. Retry and observation cases

- The create response is lost. The original DID now resolves to a different
  service. Reconcile at the same DID and path. Identical verified A satisfies
  the retry. A service lookup failure leaves the operation unresolved.
- The path is occupied by a different record. Report conflict. A failed write
  followed by an unreadable path gives no success and no established vacancy.
- A blob upload returns different metadata. Send no record referencing it.
  A later successful upload and create still need content and location checks.
- B's exact record remains but the blob cannot be read. With continuing
  authorization, upload B again. Matching metadata alone leaves the retry
  unresolved. Recovering the same record and B satisfies it. A known
  deliberate removal blocks the retry under the old authorization.
- Put the uppercase program of [chapter 16](files.md) at a wrong key.
  Even if its inner bytes match a demanded pin, this delivery supplies no
  candidate. At its correct key with the correct record CID, keep the
  candidate for pin resolution despite the program inspection failure.
- The reader has pinned the original read Replay. A publisher deletes A.
  Retained evidence can reproduce the historical read. A reader lacking A
  cannot obtain it from the current listing alone. Neither reader acquires
  a signed withdrawal. An intentionally removed record requires fresh
  publication authority even if a retry job still holds its bytes.

These cases assume the indicated observations. They exercise no service,
account, repository inclusion proof or synchronization process.

### An uncertain create at A’s key

Use A and P from §1. Hold an admitted P. Select it together with
A from the named repository. After a lost create response, or a
failed create in a race, read A’s path anew. The read need not
come from the service that received the write. Keep the original
DID, collection and key. The observations below are independent.

| Observation | Result for this selection |
|---|---|
| A with its own CID, including a different permitted JSON spelling | Satisfied. P verifies K. Export the exact 278 octets. |
| P’s record and P’s CID returned at A’s URI | The record passes the CID check but gives `member-mismatch`. Conflicting occupant reported. |
| A’s URI and key, descriptor below with its own record CID, no blob | `blob-unavailable` after the CID check. Conflicting occupant reported. No download. |
| P’s record advertised with A’s CID, or A advertised with P’s CID | `record-mismatch`. Unresolved. |
| A and its CID at a repost’s URI | Wrong location for this attempt. Unresolved. |
| RecordNotFound, no response, or a duplicate-key error alone | Unresolved. No established vacancy. |

In every row except the first, this attempt supplies no A. P stays
pending and gives no signer or export for the selection. Earlier
read bytes may support a separate historical selection. Never
substitute them here.

For the descriptor case, take B’s 138-octet record in §2. Keep size
32,769 and replace only the digest of B in the raw link with the
32 octets of A’s key. Astra also built this record directly from
chapter 17 §2 and checked byte equality. The raw CID is
`bafkreihdoiecqdgaflnrwsvfxod63al6vdqllsqyul26r5bmrf6dmubgku`.
The record CID is
`bafyreienwjtrng4ullf5deubzehxpsv7qprsy6vo54ej24ha7qoua4joee`.
The checked record already differs from the selected inline record.

For an unresolved attempt, require continuing permission and a
vacancy independently established after its last dispatch before
retrying the identical create. An older vacancy, a satisfied read
or a conflicting read permits no retry. If another writer wins the
race, apply the same cases to the next observation. A known
deliberate removal ends the old permission.

### An unavailable blob at Large’s key

Use Large and Proof from [§5](#5-signed-assertions-at-the-size-boundaries).
Hold Proof and retain a separate earlier successful selection. Ask
what the new delivery supplies. Unless testing a conflict at the
first read, start with Large’s exact record and an unavailable
download. No case writes a record.

| Observation or premise | Expected result |
|---|---|
| Continuing permission missing, or a deliberate removal known before dispatch | No re-upload under the old intent |
| Authorized identical upload returns different metadata | Unresolved. No body |
| Matching upload, no fresh record yet | Unresolved. No body |
| Matching upload, fresh record cannot be checked | Unresolved. No body |
| Matching upload, fresh record at the same key changes size to 32770 with the CID below | Conflicting occupant. No body |
| Matching upload, Marked’s record at Large’s key with Marked’s own CID `bafyreif34hekg6o3dfaukti3mplshmnrww52zcjhfxl4fhrmsmsgtkcruq` | Conflicting occupant. Keep `member-mismatch`. No body |
| Matching upload, same verified record, download still unavailable | Unresolved. No body |
| Matching upload, same verified record, Marked returned instead | `blob-mismatch`. No body |
| Matching upload, same verified record, exact Large downloaded | Satisfied. Verify K and recover the §5 file |
| Matching upload, download still unavailable, then access restored by another party and a later fresh read returns exact Large | The later read supplies Large and verifies K. The earlier attempt stays unresolved. |

Satisfied says that this read recovered the delivery. It does not
show that the upload restored it. Either conflicting record at the
initial read also gives conflict, without a download or re-upload.
Without the new body, Proof stays pending in this selection.
The earlier verified file remains available as history.

For the size change replace the size octets `19 8001` by `19 8002`
in Large’s 138-octet record. SHA-256 and base32 under chapter 17 §2
give `bafyreicgnudr2fsdwxnwowhhopyp5xs5gqjdy3vzk743rqkzq3y5m4hgee`.
The link still agrees with the key. Checking without the blob gives
`blob-unavailable` even though the verified record CID has changed.

## 5. Signed assertions at the size boundaries

These cases exercise [chapter 17](../../spec/alg2/17-at-records.md)
using only assertion and signature members. For each assertion start
with [A](assertion-bytes.md#a--one-fact). Replace just its Bool target
`82 00 f5` by `82 02`, the Text header below and the indicated number
of ASCII x octets. Keep the final null context.

| Assertion | Text header | Count | Member octets | Carrier |
|---|---|---|---|---|
| Zero | `78 27` | 39 | 118 | Inline, key begins with 00 |
| Inline | `79 7fb0` | 32,688 | 32,768 | Inline |
| Large | `79 7fb1` | 32,689 | 32,769 | Blob |
| Maximum | `7a 007fffae` | 8,388,526 | 8,388,608 | Blob |
| Over | `7a 007fffaf` | 8,388,527 | 8,388,609 | Valid assertion, no record |

For Marked, replace octets 128 through 131 of Large, zero based,
with ASCII DICM. This still gives a valid Text and a different Ref.
Proof is K's detached author proof over Large using the [published
test key](claim.md#bodies-and-proofs). It occupies 167 octets. The
binary fixtures are the complete [Large record](at/large-record.cbor)
and [Proof record](at/large-proof-record.cbor).

| Member | Record octets | Record key | Record CID |
|---|---|---|---|
| Zero | 158 | `007093ea43952db7afdeea72c2a8aede9a2409284e2fcf4a2a043ad37636e913` | `bafyreidcqbn5gotq62fi2jvngu7m4ojvrkbqzx3kybigizqywj7mo5x3jq` |
| Inline | 32809 | `df11f6a4f5d9f5b0400148517fafd630e019cb53f8b248e41090110223813504` | `bafyreih2oyli73p324kwcerqteezflabqyjwrvk5avyyuee6qvznkfhgmy` |
| Large | 138 | `a1e6c5f6f0f8e83957e911af38f5e7bee4e6e677c3d76e1d9be09d375ccd31c6` | `bafyreihp3lnhu23eald5cvoxdngjr3qyl5ayxp4hlfxqcwquhwgwlg4ali` |
| Proof | 207 | `a2b57497d4d3daff9bb1e125decc6d9ce17ba0ee9e308ab1028b6f1f0c2eb688` | `bafyreihhpcz65fmfjlzuld6yriazyza4zevvlrxi6h45wdd5eip5flaufi` |
| Marked | 138 | `a67a0a8866bca5789e2f93888539dd3ce03bcbb5ed3cd4d079cc07496aa49003` | `bafyreif34hekg6o3dfaukti3mplshmnrww52zcjhfxl4fhrmsmsgtkcruq` |
| Maximum | 140 | `91cd7ed046c9450c1051bb63a087d64f36bdde2bab51c796721a953eb1ce7b6d` | `bafyreiemklo3bpndz6bn52fqgaouzx6h5wxnqq55vtr6kr2qygz2prgen4` |

| Member | Raw blob CID |
|---|---|
| Large | `bafkreifb43c7n4hy5a4vp2irv44plz564ttom56d25xb3g7atu3vztjryy` |
| Marked | `bafkreifgpifiqzv4uv4j4l4trccttxj44a54xnpnhtkna6oma5ewvjeqam` |
| Maximum | `bafkreierzv7narwjiugbaun3moqipvspg2654k5lkhdzm4q2su7ldtt3nu` |

Over has Ref `e0a2f275f8b2e0ec3e3c9652657297f2596850b3bd22b6cc2e5a6a1572f9dbac`.
Check the boundary against member length, excluding the record wrapper.

1. Deliver Proof first. The signature is pending. Withhold the blob for
   Large. Its descriptor alone gives `blob-unavailable`. Supplying Marked
   under the unchanged descriptor gives `blob-mismatch`. Neither delivers
   a body or settles the signature.
2. Supply the exact blob and recheck. In one authorized local selection,
   Proof verifies under K. In the [file](../../spec/alg2/16-files.md)
   the two Bstr headers are `58 a7` for Proof and `59 8001` for Large,
   in that order. Expect 32,970 octets and SHA-256
   `efefd01f95eea03ad881faac4d77c0425f3ab9228ff65e4f1beb4c867ff2d583`. Reversing delivery or
   receiving either member again preserves the file.
3. Marked under its own key and descriptor passes independently.
   Its Ref differs. Proof cannot verify against it. Dropping the first
   two hex digits of Zero's key gives `invalid-location`.

Astra assembled the headers from chapters 02, 03, 16 and 17. Python
cryptography signed the message. SHA-256 and base32 gave the identifiers.
The same derivation reproduced A, P and B's records in §§1–2. A separate
Node crypto check verified Proof and reproduced the file digest.

## 6. JSON and binary representations

Use §3's setup. Supply the **raw bytes** of one record value. Each row
starts afresh. For equivalent forms keep the original key and advertised
CID. For JSON faults at step 2 advertise the original CID. A change to
a descriptor changes the record even if its blob is withheld.

| Change | First result |
|---|---|
| In A write `"d\u0061ta"` and `"\u0024bytes"`, escape a slash as `\/`, and surround the object with tab, LF, CR and space | Same A and CID |
| Keep data and also add `"d\u0061ta"` with an identical value | invalid-record |
| Duplicate `$bytes` in P, `size` in B or `$link` in B, spelling the second name with a Unicode escape | invalid-record |
| Reverse B's fields at every level, spelling size as `"s\u0069ze"` | Same B and CID |
| In B's JSON change the descriptor's `mimeType` to `image/png` or its `$type` to `blub`, or omit either field. Keep B's original CID and supply its blob | invalid-record |
| Replace B's size token by `32769.0`, `32769e0`, `32769.000000000001`, `032769` or `"32769"` | invalid-record |
| Use size 32770, B's original record CID and no blob | record-mismatch |
| Change the final q of B's raw CID to r, or append = | invalid-record |
| In P use `wgY\u003d` or `wgY\u003D` for the last four base64 characters | Same P and CID |
| In P end with wgZ, wgY== or wgY followed by a space | invalid-record |
| Prefix A with hex `ef bb bf`, `0b` or `c2 a0`, or append a second object, a NUL or a comment | invalid-record |
| In A replace one x in the base64 string by octets c0 af or by the JSON escape `\ud800` | invalid-record |
| In A or B change only the last 1 of the collection literal to 2, in either representation | invalid-record |
| In B change only the descriptor key size to sizf, in either representation | invalid-record |

For two padding characters use one octet ff as the entire candidate.
The AT JSON value is

    {"$type":"pub.rhizomatic.object2p1","data":{"$bytes":"/w=="}}

The binary record is `a2 64 64617461 41 ff` followed by the unchanged
32-octet $type entry of §1. From these literal bytes Astra derived the
key `a8100ae6aa1940d0b663bb31cd466142ebbdbd5187131b92d93818987832eb89`
and record CID `bafyreidnqmtky77rmtpabx4j75bxrdo2damanbbgxylsmdb26sylri6dvy`
using SHA-256 and base32. Both /w== and /w yield this candidate.
Standalone inspection keeps it with `invalid-encoding`. No valid
member is asserted here. Each of /w=, /x==, /x and _w== gives
`invalid-record`. In binary replace `41 ff` with `58 01 ff` and
recompute the CID. Expect `invalid-record`.

## 7. Media type at a fixed length

Make B-marked from B in §2 as Marked was made from Large in §5.
Replace the four x octets at offsets 128 through 131, zero based,
with ASCII DICM. This is still a standalone Text value. All four
members have 32,769 octets. Keep the carrier’s media type unchanged.

| B-marked | Expected |
|---|---|
| Record key | `d5eb71e67b9621d9490ef59475ca687c437fc69e239d3c76f33c3f15469c0033` |
| Raw CID | `bafkreigv5ny6m64wehmusdxvsr24u2d4in74nhrdtu6hn4z4h4kunhaagm` |
| Record CID | `bafyreif2sf5scjot6tbcwcnyiikz36mnbnf52fhtmlkjizpvyhxn7orxw4` |

Astra constructed the two Text values from the literal header in
§2. SHA-256 and base32 gave the keys and raw CIDs. Replacing just
the 32 digest octets in B’s 138-octet record gave the new record CID.

For either marked member, a descriptor returned by a host with
`application/dicom` instead of `application/octet-stream` makes that
delivery unavailable. Do not create a record from it. If supplied
as part of a candidate record, this change gives `invalid-record`
at chapter 17 §3 step 2. The original member remains valid. Another
host returning the exact descriptor permits the normal create step.
A matching upload reply alone establishes no record or signer.

## 8. Can a repost restore the evidence behind the alert?

Use [One at Withdraw](files.md#5-what-arrives-at-withdraw).
The reader expects its exact file and chooses the 54 keys
in [withdraw-keys.bin](at/withdraw-keys.bin) independently
of arrivals. This aid is the 1,728 octets of [files §6](files.md#6-which-members-did-the-run-select),
in file order, one digest per 32 octets. Use lowercase hex
for each key. Its order has no force. A file digest alone
cannot enumerate these keys. Use [T’s separate choices](handoff.md#6-check-one-with-the-readers-own-pins)
for the check and [§7](handoff.md#7-change-the-threshold-at-withdraw)
for the fork. These keys grant no permission.

For each member encode one record by §1. The largest member
is evaluation 51 at 11,856 octets. All 54 use data. The map,
data key and $type entry add 38 octets per member. The byte
string headers add two each for 19 members and three each for
35. For this example only, spell JSON as follows, replacing
M with padded base64. Use no spaces or final LF.

    {"$type":"pub.rhizomatic.object2p1","data":{"$bytes":"M"}}

Each such value adds 57 octets to the base64 length. The
following strings concatenate values in file order without
separators. CIDs here are the 36 binary octets from chapter
17 §2, without link tags or padding. Hash binary records
to derive them, even on JSON delivery.

| String | Octets | SHA-256 |
|---|---:|---|
| Binary records | 43,869 | `4320136c4f3b240b4c40739aa86b9d77bd5472232da341c122b6af7758026b9e` |
| Record CIDs | 1,944 | `7c7423999805609f33db7d504e8503679d5e0b03fde381a1d5497b9421cd6fff` |
| JSON records as above | 58,698 | `441073796016d55a8e415d0587e3cc32cc5a169a04fb2d5654bf60a2238b8a3a` |

Two observations of complete empty responses matter here.
Each body takes 302 octets, its binary record 343 and JSON
461. The observer is J in both. The archive and mapping
store have different questions at n.

| File position | Basis entry | Record CID |
|---|---:|---|
| 21 | 4 | `bafyreidvyvxiup3ry5ux74iz23dfb7wulvezedwc4wwexq22sm5spvlypu` |
| 24 | 12 | `bafyreighwr4tb6ac5zf63ir6cb7x3ycmkb6bqcb6tidvdlwg4m53jydgpm` |

### Two locations

Let X and Y be two distinct stipulated repository DIDs. Allow
both locations for this recovery. Grant each publication
separately. Count from zero. Deliver from X in reverse file
order, omitting 21. Next Y delivers 24, then 21. Finally X
delivers 21. Use binary records at even arrival positions,
JSON at odd ones. Each line below is a prefix of one stream.
Lengths exclude paths and other transport metadata.

| Arrivals | Record octets | Member octets with copies | Distinct | Missing |
|---:|---:|---:|---:|---|
| 53 | 50,233 | 41,372 | 53 | 21 |
| 54 | 50,694 | 41,674 | 53 | 21 |
| 55 | 51,037 | 41,976 | 54 | None |
| 56 | 51,498 | 42,278 | 54 | None |

At 54 even the member octet count agrees with the exact
export. Recovery still lacks the observation of the archive
miss. The available subset is the 41,542 octets of handoff
§6. One cannot be verified. Only a separately granted new run
gives `incomplete` at instructions[24]. Also give the reader
permission to run Two on that same subset. Two gives the
refusal of [handoff §7](handoff.md#7-change-the-threshold-at-withdraw)
row 5. One is unverified here, so there is no comparison.

After 55 and 56 arrivals recover the exact 41,847 octets.
Arrival 54 from Y is enough to restore One. It establishes
neither publication by X nor authorship by Y. The fork removes the verdict at Withdraw
with the same 21 responses. Requiring X alone for recovery
delays completion to 56. The observed Y deliveries still have
their own outcomes.

Member 21 is J's observation. Its proof is evaluation proof
14, and receipt 44 is K's under proof 40 ([Replay §11](replay.md#11-which-receipt-backs-the-archive-miss)).
Neither delivery of 21 adds a proof. The verified signer set
for One is the same at 55, at 56 and under X-only recovery.

Three checks on the full stream follow. These are test
strings. None travels with the records.

| String | Octets | SHA-256 |
|---|---:|---|
| Record bytes as delivered in arrival order | 51,498 | `59a0197402846ee26e4941c4ed51bf14f4a706c84a514ce4436a6e1d6b239354` |
| Original file position per arrival, one octet each | 56 | `5a7fc02814e84a37d15cc2c84226a7fa8ee2d5a15fe2657907911437d02fec3b` |
| Per recovered member in file order, one count then its arrival positions in ascending order, one octet each | 110 | `1279fc339de11d75f81e09b858f210ae6cf3b3d0c338caacdfaa4b7451a96bb8` |

The last string includes `02 36 37` at 21 and `02 1d 35`
at 24, in hex. Member 50 (O1) arrives once at 3. Its four
row appearances still lead to this one member.

### Change one delivery

Start again just before Y supplies 21. Use 21’s key unless
specified. Rows 4 and 5 deliver JSON at arrival 54 instead
of binary. The other rows stay binary. Keep earlier
successful deliveries in every case.

| Arrival 54 | Outcome |
|---|---|
| 24 with 21’s advertised CID | record-mismatch |
| 24 with 24’s CID | member-mismatch |
| 24 with its own key and CID | Another accepted copy of 24 |
| 21 with reversed JSON field order and the original CID | Recover 21 |
| 21 with a second data field in JSON | invalid-record |
| 21 with generation 3, key and record CID recomputed | Member refusal unsupported at the new key. Keep the candidate. |

Only the equivalent JSON recovers 21 here. The subsequent
valid arrival 55 recovers it in every case. Giving T the
pin for 24 at entry 4 still defeats verification of the
intact report even when all records pass.

In row 6, add the generation 3 key to the original selection
of 54. That key holds only a candidate refused as `unsupported`.
Report it as unresolved with its refusal. It is present.
The 55-key selection stays incomplete and no file is encoded.
The original 54-key selection still recovers One at arrival
55 (the 56th delivery).

### One more selected key

Add §2’s B to the original selection with fresh permission.
For each case deliver B’s binary record from account X after
arrival 55. The original 54 records still recover One.
Without the blob, B’s descriptor gives blob-unavailable.
A truncated blob gives blob-mismatch. Neither completes the larger selection.
A delivery with the exact blob supplies B at file position
zero, ahead of Replay. Increase the array count to 55 and
prepend `59 8001` then B to the members. Expect 74,619 octets
at `20a58247229b4590be1e82aafcc46e6164d5aebabf9e3182a7ea571b7499136c`.
This is an enlarged set. The exact export of One still has
54 members.
