# 18 · Citing a native AT record

**Accepted · Generation 2, profile preview.1.** A lab reports elapsed time in
an ordinary AT record. A reader publishes a conversion to seconds. The lab
then changes the measurement. Can another reader recover the old conversion
and identify which uses need review, without asking the lab to change tools?

This chapter fixes the citation, the checks on supplied content and the
meaning of a path observation. See the [worked cases](../../vectors/alg2/at-references.md).
[Chapter 17](17-at-records.md) carries Rhizomatic objects. The record cited
here can belong to any collection. The evidence needed to establish a
repository path at a commit is a separate contract.

## 1. Exact reference

Use the [chapter 02 External](02-assertion-bytes.md#2-one-assertion) target

    [8, "at", locator, version]

All three values after 8 are Text. Pointer context must be None. Apply the
following test only when interpreting a target as a native AT reference.
Require the exact variant, scheme and spellings below. Otherwise report
`invalid-at-reference` for this interpretation. Preserve the ordinary
chapter 02 result and bytes. No network request, repair or normalization
is part of this test.

**Locator.** Use exactly `at://D/C/R` with D, C and R replaced as follows.
This is an ASCII subset of the [AT URI syntax](https://atproto.com/specs/at-uri-scheme).
No percent escapes, port, extra slash, query or fragment is admitted.
Letters and digits below are ASCII.

- D is a [DID](https://atproto.com/specs/did). Accept
  [did:plc:](https://web.plc.directory/spec/v0.1/did-plc) followed by
  exactly 24 characters from a–z and 2–7, or did:web: followed by a
  lowercase hostname as defined below. A handle can help find the DID
  before signing. It cannot fill D.
- A hostname has two or more dot-separated labels, at most 253 characters
  including dots. Each label has 1–63 lowercase letters, digits or hyphens
  and starts and ends with a letter or digit. The final label begins with
  a letter. Check [syntax](https://atproto.com/specs/handle) only. Passing
  it establishes neither control nor eligibility for resolution.
- C is an [NSID](https://atproto.com/specs/nsid). Use a hostname with
  its **label order reversed**, a dot and a case-sensitive name of 1–63
  letters or digits starting with a letter. Thus the first authority label
  in C begins with a letter. Require this spelling as supplied.
- R is a case-sensitive [record key](https://atproto.com/specs/record-key)
  of 1–512 letters, digits or characters from `.-_:~`. Exclude exactly
  `.` and `..`. A collection may impose further constraints on publication.

**Version.** Require the exact 59-character record CID spelling of
[chapter 17 §2](17-at-records.md#2-the-at-bytes-and-identities), including
the prefix, codec, digest length and zero unused bits. A raw blob link fails.
A commit can use the same codec as a record. Syntax cannot establish what
a CID identifies.

Equal references have equal scheme, locator and version. Identical bytes
under another DID or path have a different reference. Republishing the same
bytes at the same path gives the same reference. If an occasion matters,
record a commit or a distinct act explicitly. A handle change by itself
changes none of these fields.

## 2. What the evidence establishes

**Content.** For one reference and at most one candidate block, take the
first applicable result below. Judge each delivery independently.

1. If §1 fails, report `invalid-at-reference`.
2. Without the block, report `unavailable`.
3. Compute the chapter 17 record CID from the exact supplied octets.
   If it differs from the version, report `record-mismatch`.
4. Require one complete map in the binary form below with a top-level
   $type field equal to C as Text. Otherwise report `invalid-record`.
5. Report `matched`. This establishes the cited content and collection tag.

Use the [AT binary data model](https://atproto.com/specs/data-model).
For this check allow null, booleans, signed 64-bit integers, UTF-8 scalar
strings, byte strings, arrays, maps and CID links. Use definite lengths and
shortest arguments throughout. Require distinct Text map keys in strictly
increasing unsigned lexicographic order of their complete encoded keys
(length first). A link is tag 42 on a byte string of 00 followed by the
36 binary octets of a record or raw CID as in chapter 17. No other tags,
floats or trailing bytes. These constraints and the top-level $type test
are the whole of step 4. Nested fields beginning with $, including $type,
$link and $bytes, are ordinary map entries here.

Preserve every field. Never hash JSON or re-encode
a supplied block to make it pass. No link is followed. Collection-specific
[Lexicon](https://atproto.com/specs/lexicon) rules, nested blob semantics
and the meaning of a measurement require their own evidence.

**Path.** For a valid reference, fix the expected DID from D, the collection
and key from C and R, and one independently chosen repository commit CID.
Use only established [repository](https://atproto.com/specs/repository)
facts for precisely that commit, DID and path. Collapse identical facts.
Report the following separately from the content check.

| Established path facts | State relative to this citation |
|---|---|
| Exactly one CID and no established absence, equal to the version | present |
| Exactly one CID and no established absence, different from the version | different, with that CID |
| Established absence alone | absent |
| No established fact | unknown |
| Incompatible facts | conflict, retain all and use none as settled |

A failed fetch, an unverified listing and a service's missing-record response
supply no established fact. None cancels an independently established one.
The path can be present while the block is unavailable. Retained content
can match while the path is absent. A match alone says nothing about D.

Label each state with its commit. A claim about the current state additionally
requires a basis for choosing that head. A change from present to different
or absent at an established later revision shows a replacement or disappearance
between those snapshots. It establishes no intervening history, intent,
permanent erasure or signed correction. Two unordered snapshots establish
no direction. Never choose a head by sorting CIDs or by delivery order.

## 3. Attribution, lookup and replay

A reader may publish an ordinary assertion citing the target and describing
what they extracted. Verify its author under [chapter 03](03-proofs.md).
The observer takes responsibility for the projection. Neither the repository
DID, the repository signature nor a matching block supplies a proof of the
observer's assertion. No role spelling makes a projection true or gives it
the authority of the cited lab.

Use [chapter 04](04-coverage.md) incoming with the exact target for a version.
Use location with scheme and locator for all cited versions. Both return
occurrences within the requested assertion view, including repeated positions.
Neither applies §1 as an implicit filter. Even an unusable version can appear
at that location. An empty response establishes no fact about the native path.
Programs can join on exact references, or explicitly project to a location,
using [chapter 07](07-relations.md). Keep versions through the join when
the question asks which measurements changed.

A computation about what the observer **said** needs no native block.
A recipient checking that the projection **agrees** with a record needs
the matched block and the exact interpretation rule. If publication matters,
also require the appropriate path evidence. Bind any such additional
verification premises and the exact evidence used under
[chapter 15 §1](15-replay.md#1-the-evaluation). Use Bytes for the block.
A missing premise leaves that Replay unverified. Today's version cannot
substitute for the cited one.

Verification context cannot feed an expression. To let a policy branch on
an observation, supply it explicitly as a typed argument or through covered
assertions. Pin any portable rule that consumes it. A fresh extraction or
a reported path state is an attributed input. No program implicitly fetches,
decodes or runs code from a citation. These external checks introduce no new
program refusal or chapter 04 coverage disposition.

Charge reference and block lengths, decoding, hashing and all supplied
evidence. Bound work before allocation. A resource interruption supplies
no check result. Point checks require no collection scan.
