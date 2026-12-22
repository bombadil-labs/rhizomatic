// The fixed types of rows and responses that several subjects share: spec/alg2/04-coverage.md §2.

import { LIST, OPTION, type P, RECORD, SCALARS, SET, TARGET, type Ty } from "./rep.ts";

export const BOOL: Ty = SCALARS[0]!;
export const NUMBER: Ty = SCALARS[1]!;
export const TEXT: Ty = SCALARS[2]!;
export const TIME: Ty = SCALARS[4]!;
export const BYTES: Ty = SCALARS[3]!;
export const REF: Ty = SCALARS[6]!;
export const OCCURRENCE: Ty = SCALARS[9]!;
/** List(Number), the type of the octets component of Bytes: two expanded type nodes. */
export const OCTETS_TY: Ty = Object.freeze({ k: LIST, of: NUMBER });

export function optionOf(of: Ty): Ty {
  return Object.freeze({ k: OPTION, of });
}

/** The payload of an empty Set: one node. */
export const EMPTY_SET: readonly P[] = Object.freeze([]);
/** The payload of an empty List: one node. */
export const EMPTY_LIST: readonly P[] = Object.freeze([]);

/** REF under the name that basis-rule.ts imports. */
export const D_REF = REF;
export const recordTy = (names: readonly string[], types: readonly Ty[]): Ty =>
  Object.freeze({ k: RECORD, names: Object.freeze(names), types: Object.freeze(types) });
/** Pointer of chapter 04 §2, its fields in name order: context, position, ref, role, target. */
export const POINTER_TY = recordTy(["context", "position", "ref", "role", "target"], [optionOf(TEXT), NUMBER, REF, TEXT, SCALARS[TARGET]!]);
export const SEED_TY = recordTy(["ref"], [REF]);
export const ROLE_TY = recordTy(["role"], [TEXT]);
export const INCOMING_REF_KEY_TY = recordTy(["role", "target"], [TEXT, SCALARS[TARGET]!]);
export const KEYS_TY: Ty = Object.freeze({ k: SET, of: INCOMING_REF_KEY_TY });
export const REF_VARIANT = 6;
export const OCCURRENCE_VARIANT = 9;

/** The pair record of an endpoint-free rule: {source Ref, target Ref}. */
export const PAIR_TY = recordTy(["source", "target"], [REF, REF]);
/** The Header record of 04 §2, fields in Text order. */
export const HEADER_TY = recordTy(
  ["author", "authored", "generation", "lower", "profile", "ref", "upper"],
  [SCALARS[7]!, optionOf(TIME), NUMBER, optionOf(TIME), TEXT, REF, optionOf(TIME)],
);
/** Payload position of ref in a Header. */
export const HEADER_REF = 5;
