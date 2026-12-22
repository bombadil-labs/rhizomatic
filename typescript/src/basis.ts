// Standalone Basis decoding and projection to results: spec/alg2/14-basis.md §§1–2 and 4.

import { BASIS_LIMITS, decodeBasisWith, projectBasisWith, sameBasisWith, type BasisItem, type DecodeBasis } from "./internal/basis.ts";
import type { PortableResult } from "./result.ts";

export {
  basisArgument, basisArguments, basisAt, basisBytes, basisComponent, basisComponents, basisDigest, basisField, basisFields, BasisItem,
  basisLength, basisPin, basisPublication, basisPublications, basisRequest, basisRequests, basisRestriction, basisRestrictions,
  basisSlots, isBasis,
  type BasisRefusal, type BasisResponse, type DecodeBasis, type Qualification,
} from "./internal/basis.ts";

export function decodeBasis(bytes: Uint8Array, expected?: Uint8Array): DecodeBasis {
  return decodeBasisWith(bytes, expected, BASIS_LIMITS);
}

export function projectBasis(basis: BasisItem, level: "candidates" | "answer"): PortableResult {
  return projectBasisWith(basis, level);
}

/** Whether two items are byte-equal: lengths, then octets through the first difference. No digest shortcut. */
export function sameBasis(a: BasisItem, b: BasisItem): boolean {
  return sameBasisWith(a, b);
}
