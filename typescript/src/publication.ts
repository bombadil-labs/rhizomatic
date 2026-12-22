// Program publication admission and import selection: spec/alg2/11-program-bytes.md §§5–6 and 13-invocations.md §§1, 4.

import {
  admitPublicationWith, PUBLICATION_LIMITS, selectPublicationsWith,
  type AdmitResult, type SelectResult,
} from "./internal/publication.ts";

export {
  isPublication, isSelection, Publication, publicationAuthor, publicationBytes, publicationContents, publicationLength,
  publicationPin, publicationPointer, publicationRef, Selection, selectionArrivals, selectionBody,
  selectionGraph, selectionLink, selectionLinks, selectionPath, selectionPublication, PUBLICATION_LIMITS,
  type AdmissionRefusal, type AdmitResult, type PublicationLimits, type SelectionRefusal, type SelectResult,
} from "./internal/publication.ts";

/** One selected publication: [importPath, expectedRef, expectedPin, assertionBytes]. */
export type PublicationChoice = readonly [importPath: readonly bigint[], expectedRef: Uint8Array, expectedPin: Uint8Array, assertion: Uint8Array];

export function admitPublication(bytes: Uint8Array, expectedRef: Uint8Array, expectedPin: Uint8Array): AdmitResult {
  return admitPublicationWith(bytes, expectedRef, expectedPin, PUBLICATION_LIMITS);
}

export function selectPublications(
  rootPin: Uint8Array,
  lookup: (pin: Uint8Array) => readonly Uint8Array[],
  choices: readonly PublicationChoice[],
): SelectResult {
  return selectPublicationsWith(rootPin, lookup, choices, PUBLICATION_LIMITS);
}
