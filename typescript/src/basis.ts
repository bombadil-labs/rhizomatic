// Standalone Basis items: the check of spec/alg2/14-basis.md §4 for items of §§1–2, and their
// projection to chapter 12 results, under the local policy of docs/alg2/4-9-basis-reader.md.
//
// decodeBasis takes one byte view and optionally the expected SHA-256 and a meter. It returns a
// sealed BasisItem or exactly one refusal. This is the only way to obtain an item: there is no
// constructor from host records, no verified flag, no issuer lookup, no run and no producer. An
// item is a claim about a successful run. A well-formed item establishes no run: resolution of
// names against bindings, correspondence to the program and its demands, row contents beyond
// typed validity, agreement across requests, the calculation and all evidence stay outside.
//
// Inspection gives fresh copies of the exact bytes and the 32 digest octets, the length, and every
// field in received order: the root pin; publications (import paths of exact bigint ordinals with
// their Refs); at (null or an exact bigint); argument entries (an exact parameter ordinal and a
// checked Value); root slots of four-field components [name, source, boundary, cutoffs]; the
// restrictions (call paths of instruction ordinals, the child slot and each retained entry); the
// request entries; and the labels and checked relations of the outputs and candidates records. A
// request entry gives its name, index, checked key Value, every issuer [key, spoke] including each
// silent false, its qualification 0, 1 or 2, and its response: unavailable (null), a commitment
// only (a 32-octet digest) or the strict rows as a checked Value with the commitment derived from
// them. Checked Values are shared; everything else is a fresh array, record or byte copy.
// Inspection by position scans no other entry and decodes, hashes, looks up and calls nothing. A
// wrong handle or record name throws TypeError; a bad position throws RangeError.
//
// Checks (14 §4, in order). Host arguments first, TypeError for misuse: a forged or proxied meter,
// a non-Uint8Array or detached input or digest, a digest of any length but 32. The input's true
// extent is bounded by the octet ceiling (ExecutionLimit) before the input and digest are copied
// once; the item owns that snapshot even when the caller's views share or overlap storage, and
// frames, reads, hashes and retains the same snapshot. Then: one complete restricted array with
// the literal "rhizomatic.basis" first (invalid-encoding), the integer 2 and "preview.1"
// (unsupported), the exact twelve fields and every check below (invalid-basis), and finally the
// supplied digest (address-mismatch). A refusal returns only its reason, with no field, digest or
// site. Nothing received is repaired, sorted or normalized. The whole item is hashed once, after
// every shape check, a mismatch included; nothing is hashed before that. Only after the digest is
// accepted is each strict commitment derived, once: SHA-256 of the 29-octet standalone value
// prefix followed by the pair's unchanged type and payload, without the pair's head. A probe's
// field is never hashed as rows.
//
// Shape. A 32-octet root pin. Publications, slots and restrictions under the landed 4.5 rules
// (docs/alg2/4-5-invocation-items.md): import paths strictly increasing, a proper prefix first,
// the empty path allowed; nonempty slots of exactly four-field components (trust, revision or any
// other extra coordinate is refused), names exact Text, no repeated name in one slot and a name
// repeated across slots only on a byte-identical projected component, nonempty source and
// boundary, cutoffs strictly ordered; restrictions in strict call path then slot order, both
// retained forms, parent positions strictly increasing and the explicit narrowing names of one
// list distinct; every other name comparison involving a narrowing deferred. at is null or an
// integer. Arguments are [ordinal, pair] entries in strictly increasing parameter order, any
// nonnegative integer, each pair checked whole under chapter 05; no range check against a
// program. Each request entry is exactly [name, index, key, issuers, qualification, response]:
// name any Text (empty, U+FEFF and normalization preserved); index one of the seven names of 04
// §2; key a canonical embedded pair with one of that index's key schemas, even on a probe; the
// entries strictly ordered by name, then index, both by unsigned UTF-8, then the complete encoded
// key pair by unsigned octets (proper prefix first), which may cross schemas and never orders a
// typed Set; issuers [Key, Boolean] with 32-octet keys strictly increasing by unsigned octets and
// at least one true; qualification the integer 0, 1 or 2; response null, a 32-octet byte string,
// or an embedded pair of exactly Set({key: R, value: V}) for the index and key schema, checked to
// its last element, Bytes contents uninterpreted. The outputs and candidates records follow the
// result reader's rules (docs/alg2/4-2-result-bytes.md): relations only, nonempty labels in strict
// Text order, at least one output, an empty candidate record allowed, no label in both.
//
// Work and limits. Private ceilings per item, inclusive, in BASIS_LIMITS: the 4.5 ceilings (the
// whole item 16,777,216 octets; 1,024 publications; 64 arguments and 262,144 nodes across them;
// 64 slots; 1,024 component appearances; 1,024 restrictions; 16,384 path ordinals across
// publications and restrictions; 16,384 retained entries; 65,536 cutoffs across components and
// narrowings), 64 fields across both records, 1,024 request entries, 1,024 issuers per entry,
// 65,536 issuer appearances in all, and 262,144 nodes across request keys and strict responses.
// Each embedded pair, each result record included, has 128 type levels and 65,536 expanded type
// plus payload nodes. Crossing one throws ExecutionLimit with no item. Framing finishes before
// the generation and profile; the structural ceilings apply only inside the shape check, which
// visits fields in wire order and checks each sequence's count against its remaining allowances
// before reading an entry. The first fault or crossing met decides. A pair is read whole and its
// required schema checked before its nodes join an aggregate, so a fault inside the crossing pair
// is invalid-basis; a key is also ordered against the previous triple first, so a repeated or
// misordered triple on the crossing key is invalid-basis. One fraction budget of 1,048,576 units
// covers every embedded pair of one item, Numbers inside a Target included; the Number comparison
// guard is the landed one. A reused meter accumulates counts without carrying any allowance.
// Strict orders use adjacent comparisons; record disjointness uses one ordered pass; names use the
// bounded 4.5 index. No all-pairs scan, sorting, content-keyed string index, digest shortcut or
// copy of the input per pair.
//
// Counters (BasisWork). Items begun; input octets; octets copied (the snapshot, the expected digest
// and byte strings inside checked Values); framing octets and items, the whole item and each
// embedded pair again (pairScans and pairScanOctets inside framedOctets); hashes and hashed
// octets, with the commitments among them; the typed work of ValueWork including fraction units;
// variable-length sequence heads outside pairs (including empty and over-limit lists),
// publications, import and call path ordinals, argument entries, parameter ordinals and argument
// nodes; slots, components, restrictions, retained entries, narrowings and cutoffs; integer
// octets and integer order comparisons; root name index work and component comparisons as in 4.5;
// request entries, keys, request nodes, adjacent triple comparisons and the octets they examined,
// issuer appearances, adjacent issuer comparisons and their octets, responses by form; result
// fields and label comparisons. sameBasis adds equalities and the octets examined. projectBasis adds
// projections, the octets of the assembled Candidates item and the full work of its own fresh
// result reader and projection (copies, framing, hashes, typed nodes, fraction units, fields).
// Temporary storage outside the counters: the snapshot and frozen field lists (byte fields are
// views into it), one name tree for the root slots and one per retained list (at most two nodes per
// distinct name), the decoded Text of each name and index, a temporary copy of each bignum
// magnitude read as an integer, the expected types built for schema checks, and inspection copies.
// Inspection itself is outside the counters and costs a copy of what it returns.
//
// Projection. projectBasis gives, on request, the 4.2 PortableResult at Candidates made of the
// item's two exact record pairs behind the result envelope, read by the default result reader with
// a fresh meter and budget, or its ordinary Answer projection. The result owns its own bytes and
// refers to nothing of the Basis. A refusal or local stop of that reader would be a defect of this
// witness and throws Error. The records alone suffice: no program, label lookup or request is used.

import { BASIS_LIMITS, BasisWork, decodeBasisWith, projectBasisWith, sameBasisWith, type BasisItem, type DecodeBasis } from "./internal/basis.ts";
import type { PortableResult } from "./result.ts";

export {
  basisArgument, basisArguments, basisAt, basisBytes, basisComponent, basisComponents, basisDigest, basisField, basisFields, BasisItem,
  basisLength, basisPin, basisPublication, basisPublications, basisRequest, basisRequests, basisRestriction, basisRestrictions,
  basisSlots, BasisWork, isBasis,
  type BasisRefusal, type BasisResponse, type DecodeBasis, type Qualification,
} from "./internal/basis.ts";

/** Checks one supplied Basis item, with an optional expected 32-octet SHA-256 (see the module comment). */
export function decodeBasis(bytes: Uint8Array, expected?: Uint8Array, meter: BasisWork = new BasisWork()): DecodeBasis {
  return decodeBasisWith(bytes, expected, meter, BASIS_LIMITS);
}

/** The Candidates result of the item's two record pairs, or its Answer (see the module comment). */
export function projectBasis(basis: BasisItem, level: "candidates" | "answer", meter: BasisWork = new BasisWork()): PortableResult {
  return projectBasisWith(basis, level, meter);
}

/** Whether two items are byte-equal: lengths, then octets through the first difference. No digest shortcut. */
export function sameBasis(a: BasisItem, b: BasisItem, meter: BasisWork = new BasisWork()): boolean {
  return sameBasisWith(a, b, meter);
}
