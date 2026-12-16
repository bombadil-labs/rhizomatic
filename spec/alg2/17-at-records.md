# 17 · AT Protocol records

**Accepted · Generation 2, profile preview.1.** Research publishes a claim.
Engineering republishes both body and proof and adds its own signature. A reader can recover
one body, its original author evidence and a separate co-signature even if
the first publisher goes offline.

This chapter specifies the [preview Lexicon](pub.rhizomatic.object2p1.json),
record and blob bytes, single-record checks, retries and equivalence to
[files](16-files.md). See the [record cases](../../vectors/alg2/at-records.md).
Repository verification, discovery, synchronization and observing ordinary
AT records are separate contracts. No live namespace or account is provisioned
by this specification. Preview records may not carry forward.

## 1. One member per record

Use the collection `pub.rhizomatic.object2p1` under the existing project
namespace. Check control of rhizomatic.pub before any live use. The
[NSID](https://atproto.com/specs/nsid) identifies this carrier and profile.
It differs from the [older bridge's collection](https://github.com/bombadil-labs/rhizomatic-atp/blob/4b74d3155fc6728afb4f85f85c5364d33e33a7c5/src/claim.lexicon.json).
Never translate another collection into assertions as part of carrier intake.

Let M be one exact standalone member passing [chapter 16 §2](16-files.md#2-members).
Keep the original generation, profile and domain inside M. Even for a publication,
receipt or proof, use the complete member bytes. The carrier never parses an
inner Number into an AT integer, rewrites a time or supplies a missing field.
There is no record for a chapter 16 envelope.

The [record key](https://atproto.com/specs/record-key) is the 64 lowercase ASCII
hexadecimal digits of SHA-256(M), two per octet with leading zeros. The Lexicon
uses key type any. This rule fixes the only allowed key in this collection.
It is the hex Ref for a body. For a proof it hashes the entire detached proof,
so several signatures over one Ref can coexist. Proof identity remains the
complete bytes. Every other member uses the same key rule.

The record has exactly two fields. Its $type is the literal collection NSID.
The other field depends only on the length of M in octets.

| Length | Field | AT value |
|---|---|---|
| 1 through 32,768 | data | Bytes M |
| 32,769 through 8,388,608 | blob | The descriptor below for M |
| Anything else | Neither | No record in this carrier |

These are preview choices. AT's [validation guidance](https://atproto.com/guides/data-validation)
and [blob contract](https://atproto.com/specs/blob) inform the split. A provider may
impose tighter limits. A large file can still travel if every required member fits.
An oversized member makes that selection unavailable over this carrier. Never split
it, substitute a digest, omit it or imply that the chapter 16 file is invalid.

A blob descriptor has exactly the fields $type equal to "blob", ref equal to the
raw CID link of M, mimeType equal to "application/octet-stream" and size equal to
the integer octet count. Require the current blob form. The returned metadata must
match exactly. A host can assign a different media type based on the content of
a particular member. Such a member makes the selection unavailable at that host.

## 2. The AT bytes and identities

Use the [AT data model](https://atproto.com/specs/data-model), including
[DRISL](https://dasl.ing/drisl.html) for the outer record. The AT map and link
encoding here is outside chapter 02's restricted vocabulary. The following
recipes are exact. Use definite lengths, shortest arguments and UTF-8 Text.
The AT record has no clock, actor or repository path inside its bytes.

- Encode the two-entry map in order data then $type, or blob then $type.
  Use a native CBOR byte string for data.
- In the descriptor use the four-entry map in order ref, size, $type, mimeType.
  Encode ref as tag 42 on a 37-octet byte string consisting of 00 then the
  36-octet raw CID. Encode size as an unsigned integer.
- For a record CID concatenate hex 01 71 12 20 with SHA-256 of the entire AT
  record encoding. For a raw CID concatenate hex 01 55 12 20 with SHA-256(M).
  In Text use lowercase b followed by lowercase RFC 4648 base32 of the 36 octets
  with zero unused bits and no padding. Require exact spelling.

For an AT JSON record value use the same field names. Carry data as an object
with just $bytes containing standard RFC 4648 section 4 base64 of M. Emit with
padding. Accept that spelling or exactly that spelling without the final padding.
Require zero unused bits. The descriptor's ref is an object with just $link
containing the raw CID Text. Use a JSON integer token in ordinary decimal for
size. Require one valid UTF-8 JSON object, distinct decoded names in each object,
and Unicode scalar strings. Only JSON whitespace (09, 0a, 0d or 20 hex)
may surround the object. A leading byte order mark fails this check.
Compare names and string values after decoding JSON escapes. Whitespace
outside strings and member order in JSON do not enter the CID.
Construct the AT encoding above before comparing a CID. Never hash the JSON.
For a binary record require the exact canonical encoding, consuming all bytes.

Keep the following facts separate.

| Fact | Determined by |
|---|---|
| Member, member digest and any assertion Ref | The standalone bytes and their domain |
| Signer | Verification of a detached proof on the exact body |
| AT record CID | The record bytes, including its collection tag |
| AT location | Repository DID, collection and record key |
| Publication at a revision | Evidence for the path and record CID under a repository commit |
| Rhizomatic source and coverage | The independently established bindings and chapter 04 checks |

An identical repost preserves the record CID and member digest. A different DID
gives another location. A repository signature alone cannot verify authorship
of the member. A valid member alone cannot establish repository inclusion.
Retain the DID, path, record CID and any observed revision separately, with
their evidence status. A handle or service address is no substitute for a DID.

## 3. Checking a candidate

The input is one record value (AT JSON or binary), the collection and record
key at the supplied repository location, an advertised record CID, and any
blob bytes supplied for the record. Location and CID are required. Apply the
following checks in order. They test content at a stated location. The caller
establishes the repository identity and any expected path and version separately.
An absent location, advertised CID or record value leaves a transport gap
outside this procedure. An invalid supplied value is judged below.

1. Require the exact collection and record key syntax of §1. Otherwise report
   `invalid-location`.
2. Require a record in the supplied representation with exactly the shape,
   literal values, encodings and size range of §§1–2. Otherwise report
   `invalid-record`. This includes missing or extra fields, both payloads,
   a malformed raw CID link and an out-of-range descriptor size. Apply these
   profile checks even after [Lexicon](https://atproto.com/specs/lexicon)
   validation. Lexicon validation alone cannot enforce the choice of field.
3. Require the advertised CID to equal the computed record CID, else
   `record-mismatch`. A malformed advertised CID also fails here.
4. For a blob require the raw CID's digest to equal the record key's digest,
   else `member-mismatch`. With no blob bytes available report
   `blob-unavailable`. With supplied bytes require the declared size and
   exact raw CID, else `blob-mismatch`. For inline data use the data directly,
   ignoring any separately supplied blob.
5. Require SHA-256(M) to yield the exact record key, else `member-mismatch`.
   Apply chapter 16 member inspection to M, preserving its refusal, including
   `unsupported` for a foreign generation or profile. On success return M
   with its separate carrier facts.

A failed check cannot yield an admitted member, a correction or a covered
miss. Preserve failed observations separately within the authorized boundary.
Only after steps 1–4 and the member digest check in step 5 pass may these
bytes participate in chapter 16 pin resolution. Preserve them for that rule
even if member inspection itself fails. Independent deliveries stand on
their own. Never
supply a different member by following an embedded pointer. A missing blob
does not invalidate a verified fact about the descriptor's inclusion.

## 4. Delivery, retries and recovery

Authorize publication of the exact selection separately. Public records
and referenced blobs can be copied. Deletion cannot recall those copies.
Check the selection and carrier limits before writing any of it.

For each member use the account's DID and a create-only write at the exact
key, such as [createRecord](https://github.com/bluesky-social/atproto/blob/main/lexicons/com/atproto/repo/createRecord.json)
with explicit rkey. For a blob upload M first and check the returned descriptor
before referencing it. Require the returned path and record CID to match.
A server acknowledgment is a report of a write. Independently check inclusion
when the consumer requires it.

After an uncertain write or occupied key, reconcile at the same DID and path.
An exact record and identical recovered M satisfy the retry. An established
vacancy permits a create-only retry. A different occupant or unequal bytes
at a shared digest is a conflict. Never overwrite it. Missing evidence,
a failed read or an unavailable blob leaves delivery unresolved. Recheck after
a race. A report of record not found alone cannot establish vacancy. Never
infer success from a duplicate-key error alone.

If the exact record remains but the blob is unavailable, a publisher with
continuing authorization for that delivery may upload the identical M again.
Check the descriptor and recover the record and blob again before declaring
success. Never rewrite the record to repair a blob. A deliberate
removal ends the old publication intent. Require fresh authorization before
republishing a known removal.

No atomic delivery of a set is assumed. Record each member's outcome separately.
Publishers can deliver a proof before a body. On intake preserve pending proofs.
Recover the file of an authorized, explicitly selected set of admitted members
by applying chapter 16 to those bytes, independent of arrival order and reposts.
For a signed claim or Replay check the expected selection as in chapter 16.
Do not call a partial delivery complete. A file digest alone cannot enumerate
the desired keys. A reader needs the selection or a way to discover it.

A key permits point lookup given a member digest. It cannot enumerate unknown
proofs, incoming corrections or other dependencies. Use an explicitly ingested,
indexed source for those questions and establish its coverage independently.
Listing a collection per query is outside this contract. Repository replacement
or deletion changes current availability. It has no standing as a signed
correction. No repository read authorizes a global negative answer.

## 5. Limits

Charge the supplied bytes, base conversions, hashing, record and blob checks,
member inspection, writes, retries and retained evidence. Bound lengths before
allocation. No local ceiling, interruption or transport error proves absence.
A point lookup needs one record and at most one blob per attempt. Discovery
and replay have their own costs. Each admitted member returns to a file byte for byte. This profile fixes
one binary record spelling per member even where an AT service permits others.
