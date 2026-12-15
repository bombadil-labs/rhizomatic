# One signed claim · portable cases

**Draft for unit 1B.** [claim.json](claim.json) transcribes the
[assertion](assertion-bytes.md), [proof](proofs.md) and [file](files.md)
examples for the signed claim subset of chapters 01–03 and 16. This is
a test interface. Only the enclosed CBOR bytes travel between readers.

## Run the suite

Read one complete UTF-8 JSON array `["claim-1", cases]`. Each case is
`[id, operation, inputs, expected]`. IDs are distinct ASCII strings
matching `[a-z][a-z0-9-]*` in full. Use exactly the forms below. Reject a
malformed suite, missing or empty cases, unknown operation or result,
duplicate ID, wrong type, invalid hex, extra or missing element, or trailing
non-whitespace. Malformed CBOR **inside** a hex input is ordinary test data.
Check the suite independently of the system under test.

Run every case once in file order in isolation. Give the operation only
its inputs. Emit one JSON array of `[id, actual]` rows in that order.
Compare the complete ordered values, including exact strings, types and
empty lists. JSON spacing and escape choices are immaterial. Fail on a
mismatch, skipped or extra row, host error or interrupted check. Exit zero
only on complete agreement. Emit diagnostics separately from actual rows.
An absent file cannot select a different suite.

All octets use lowercase hex, two digits per octet, including leading zeros.
The empty string represents zero octets. Digests, Refs and keys are 32
octets. A pin argument is the expected digest or null to omit it.
Use booleans for flags. A success starts with the literal string "ok".
A refusal is a single exact string from the applicable row.

| Operation | Inputs | Success | Other outcomes |
|---|---|---|---|
| body | [bodyBytes, pin] | ["ok", body, ref] | invalid-encoding, unsupported, invalid-body, address-mismatch |
| sign | [bodyBytes, mode, fixture] | ["ok", messageBytes, proofBytes] | author-mismatch |
| verify | [bodyBytes, proofBytes] | ["ok", ref, signer, supportsAuthor] | body refusals, invalid-proof |
| file | [fileBytes, pin] | ["ok", memberResults] | invalid-encoding, unsupported, invalid-file, address-mismatch |
| export | [bodyBytes, list of selected proofBytes] | ["ok", fileBytes] | unavailable |
| receive | [list of fileBytes, ref] | ["ok", verifiedProofs, signers, author] | None in this suite |

## Bodies and proofs

On body success require byte-exact re-encoding **from the decoded fields**.
Report body as [claimedKey, authored, lower, upper, pointers]. The profile
is fixed by acceptance. Each time is null or an integer string. Each
pointer is [role, target, context] in authored order, context null or Text.
Use exact Unicode scalar sequences. An integer string is "0" or an optional
minus sign followed by a nonzero decimal digit and zero or more decimal
digits. These target arrays give the complete list.

    ["bool", flag]                     ["number", numerator, denominator]
    ["text", text]                     ["bytes", media, octets]
    ["time", microseconds]             ["entity", octets]
    ["ref", ref]                       ["key", key]
    ["external", scheme, locator, version]
    ["occurrence", ref, position]

Numerator, denominator, microseconds and position use integer strings.
Use the typed constraints of [chapter 01](../../spec/alg2/01-values.md).
Require a positive denominator and reduced fraction. Preserve both spelling
cases, the initial U+FEFF, repeated positions and the two orders of B.

Sign uses a valid body and mode "author" or "co-sign". Fixture "K" or "J"
selects only the public test material from RFC 8032 §7.1 tests 1 and 2,
respectively. For offline reproduction the published test seeds in hex are

    K 9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60
    J 4ccd089b28ff96da9db6c346ec114e0f5b8a319f35aba624da8cf6ed4fb8a6fb

Never use these identities outside tests. Compare both the exact signing
input and the detached proof. Verify uses no fixture identity. Apply
[chapter 03 §3](../../spec/alg2/03-proofs.md#3-checking-one-proof-against-a-body)
in order. An accepted proof retains the exact input proof bytes. Check
that identity too. The flag reports signer equality to the claimed key.

## Files

Check [chapter 16](../../spec/alg2/16-files.md) envelope and digest before
inspection. Require byte-for-byte re-encoding of every accepted envelope
from the members, including refused members. Return one member result in
physical order. Use "body" for an accepted assertion and "proof" for an
accepted signature shape. Member refusals in this suite are invalid-encoding,
unsupported, invalid-body and invalid-proof. No case requires inspection
of a recognized domain other than assertion or signature. A signing input
and a nested file are unrecognized members.

Export starts with a valid body. Select exactly the supplied proofs.
Require every selected proof to verify and at least one to support
authorship. A selection failing either check gives "unavailable" with no
file. Otherwise compare the complete canonical file, including set order.

Receive uses accepted deliveries of only bodies and shaped proofs. Take
their exact member union as one local selection. For the requested Ref
return the distinct verified proof bytes and distinct signer keys, each
in increasing unsigned byte order. With no body both lists are empty and
author is null (pending). Otherwise author is the claimed key's membership
in signers for this selection. A false flag makes no claim about other
holdings. No input here has a digest collision or grants source coverage.

## Corpus inventory

| body | sign | verify | file | export | receive | Total |
|---|---|---|---|---|---|---|
| 47 | 4 | 19 | 19 | 6 | 6 | 101 |

SHA-256 of the supplied JSON bytes including final LF is
`a4de0f9a17002963621f5f67d4ed2aae66331588e12c053a2ac8a1605c528ce7`.
Use this inventory to check the distributed suite. The runner must also
accept structurally valid variations and detect wrong answers by comparison.
