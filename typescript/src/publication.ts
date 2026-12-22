// Selected publications: admission of one program publication (spec/alg2/11-program-bytes.md
// §§5–6) and the publication part of binding for a run (13-invocations.md §§1 and 4), under the
// local policy of docs/alg2/4-6-publications.md.
//
// admitPublication takes one assertion's bytes, the expected Ref and the expected program pin,
// all required, and an optional PublicationWork. It runs the landed assertion reader with the
// expected Ref and preserves its refusal unchanged: invalid-encoding, unsupported, invalid-body or
// address-mismatch. Only on success it inspects every pointer in authored order and counts each
// whose role is exactly the Text "rhizomatic.program", whatever its target. Exactly one is
// required. That pointer must have no context and a Bytes target with media exactly
// "application/cbor". Its complete contents are hashed once, even when empty, and the 32-octet
// digest must equal the expected pin. A shape or pin failure is invalid-publication. No admission
// refusal has a site. The contents are never decoded: a publication of a program that fails
// framing or validation can admit. Admission establishes no signer or authorization; a caller
// passes publicationBytes to ./proof.ts to check a proof.
//
// selectPublications takes a root pin, a synchronous program lookup (as resolveProgram in
// ./program.ts), the caller's choices and an optional meter. Each choice is a four-item array
// [importPath, expectedRef, expectedPin, assertionBytes]: a path of nonnegative bigint import
// ordinals ([] is the root), two 32-octet byte views and the assertion. The caller supplies already
// identified bodies. Resolving a Ref against conflicting holdings and deciding whose proof to rely
// on are outside this entry. No selection is inferred from a received invocation, a program table
// or another path, and an empty list is valid. In order:
//
// 1. Host preflight. The meter and the lookup function. Then the root pin is owned, then the
//    choices in host order: the list length against the choice ceiling, then each choice in field
//    order, each field owned before the next is accessed: the path's length against the remaining
//    ordinal allowance, each ordinal (a bigint, nonnegative, within the bit ceiling), the Ref, the
//    pin, then the assertion's true extent against the remaining octets before it is copied. The
//    choices are then sorted in lexicographic order of mathematical ordinals, a proper prefix
//    first. Two equal paths throw TypeError, even for identical choices.
// 2. Admission of each choice in path order, as admitPublication with a fresh assertion Work. The
//    first refusal decides, before any program lookup. A choice at an impossible path still
//    takes part.
// 3. The 3.41 resolver unchanged with the root pin and the lookup. It looks up each reached pin
//    once. No publication populates, filters or repairs the table; the caller may supply contents
//    explicitly through it. Its refusals pass through: invalid-encoding without a site, unsupported
//    or invalid-program with the full site. A local stop (Unimplemented) propagates.
// 4. Only after the whole graph checks, each selected path in the same order from body 0 over the
//    declared import edges, unused ones included. The ordinal is compared with the body's actual
//    import count before any conversion to Number. A missing edge counts one attempted step and
//    stops before any destination check. Then the pin of the destination body must equal the
//    choice's expected pin. The first missing edge or unequal pin gives invalid-binding at the
//    root (site []).
//
// Success gives a sealed Selection: the resolved graph and one link per choice in path order with
// its exact import path, its Publication and its destination body. The publication and the
// supplied program stay separately inspectable (graphProgram and programBytes of ./program.ts);
// neither substitutes for the other. A refusal gives only the reason and, where defined, the site:
// no partial graph, selections or program results. This is the publication part of binding only.
//
// A refusal with a site is deeply frozen, and this witness remembers that a selection returned it.
// Pass that same value to encodeSelectionRefusal of ./result.ts to obtain its portable bytes
// (docs/alg2/4-32-selection-refusals.md). Selecting encodes nothing. An admission or framing refusal
// has no site and no bytes.
//
// Host misuse throws TypeError: a forged meter, a non-function lookup, a non-Uint8Array or detached
// view, a Ref or pin not of 32 octets, a list or choice that is not a dense array of own entries
// (a hole or inherited entry), a choice not of four items, a non-bigint or negative ordinal and a
// duplicate path. Read each list entry from one own property descriptor, invoking an accessor
// once with the list as its receiver.
//
// Private ceilings (PUBLICATION_LIMITS, per call, inclusive): 1,024 choices, 16,384
// import ordinals in total, 256 bits per ordinal and 16,777,216 assertion octets in total, counting
// repeats; admitPublication applies the octet ceiling to its one assertion. A crossing throws
// ExecutionLimit. The ordinal width is checked during preflight, before sorting, so an ordinal the
// 4.5 reader accepts can stop here before admission. The assertion reader keeps its own ceilings
// (65,536 pointers, a fresh 1,048,576 fraction units per body) and the resolver its own
// allowances (PROGRAM_LIMITS, a fresh ProgramWork per resolution). Host exceptions from getters
// and the lookup propagate unchanged. Calls sharing one meter, nested or successive, get fresh
// allowances; the meter only accumulates.
//
// Inspection returns fresh copies of bytes and arrays and shares only sealed handles (Publication,
// ProgramGraph). It parses, hashes, sorts and looks up nothing. A bad position throws RangeError
// and a forged or proxied handle TypeError.
//
// Work. The meter counts entries, snapshots and copied octets, choices, ordinals, path comparisons
// and the ordinal pairs examined inside them, admissions attempted and admitted, the assertion
// reader's bodies, framed octets, hashes, hashed and copied octets and fraction units, pointers
// inspected for the role, contents hashes and their octets, the resolver's lookups, views,
// supplied octets, framed bodies, checked bodies, import edges, graph bodies, syntax items,
// declarations, program hashes and their octets, framing and copies, path steps attempted,
// destination pins checked and links. Counts are kept through refusals, limits and host
// exceptions. Sorting uses bottom-up merge rounds: each round takes every entry once and charges a
// comparison's common prefix to the entry taken, so for N choices and P ordinals the ordinal pairs
// are at most P × ceil(log2 N) and the comparisons at most N × ceil(log2 N). The walk takes
// at most P edges.
//
// Costs outside the counters: the decoded assertion body of each admission (its pointers and a
// copy of every Bytes contents, made by the assertion reader); one 32-octet copy of the destination
// pin per destination check (programPin); the frozen path arrays of the choices; two merge buffers
// of N entries; the arrival lists, one per graph body and one entry per link; the resolver's own
// temporary storage as documented in ./program.ts; for a refusal with a site, one visit per step to
// freeze it and one weak entry that lasts as long as the caller holds the refusal. Every structure is linear in the supplied
// choices, paths, bytes and resolved graph. No ordinal is stringified or used to allocate.

import {
  admitPublicationWith, PUBLICATION_LIMITS, PublicationWork, selectPublicationsWith,
  type AdmitResult, type SelectResult,
} from "./internal/publication.ts";

export {
  isPublication, isSelection, Publication, publicationAuthor, publicationBytes, publicationContents, publicationLength,
  publicationPin, publicationPointer, publicationRef, PublicationWork, Selection, selectionArrivals, selectionBody,
  selectionGraph, selectionLink, selectionLinks, selectionPath, selectionPublication, PUBLICATION_LIMITS,
  type AdmissionRefusal, type AdmitResult, type PublicationLimits, type SelectionRefusal, type SelectResult,
} from "./internal/publication.ts";

/** One selected publication: [importPath, expectedRef, expectedPin, assertionBytes]. */
export type PublicationChoice = readonly [importPath: readonly bigint[], expectedRef: Uint8Array, expectedPin: Uint8Array, assertion: Uint8Array];

/** Admits one assertion as a program publication (see the module comment). */
export function admitPublication(bytes: Uint8Array, expectedRef: Uint8Array, expectedPin: Uint8Array, meter: PublicationWork = new PublicationWork()): AdmitResult {
  return admitPublicationWith(bytes, expectedRef, expectedPin, meter, PUBLICATION_LIMITS);
}

/** Admits the caller's choices, resolves the root pin and checks each selected path (see the module comment). */
export function selectPublications(
  rootPin: Uint8Array,
  lookup: (pin: Uint8Array) => readonly Uint8Array[],
  choices: readonly PublicationChoice[],
  meter: PublicationWork = new PublicationWork(),
): SelectResult {
  return selectPublicationsWith(rootPin, lookup, choices, meter, PUBLICATION_LIMITS);
}
