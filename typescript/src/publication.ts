// Program publication admission and import selection: spec/alg2/11-program-bytes.md §§5–6 and 13-invocations.md §§1, 4.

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

export function admitPublication(bytes: Uint8Array, expectedRef: Uint8Array, expectedPin: Uint8Array, meter: PublicationWork = new PublicationWork()): AdmitResult {
  return admitPublicationWith(bytes, expectedRef, expectedPin, meter, PUBLICATION_LIMITS);
}

export function selectPublications(
  rootPin: Uint8Array,
  lookup: (pin: Uint8Array) => readonly Uint8Array[],
  choices: readonly PublicationChoice[],
  meter: PublicationWork = new PublicationWork(),
): SelectResult {
  return selectPublicationsWith(rootPin, lookup, choices, meter, PUBLICATION_LIMITS);
}
