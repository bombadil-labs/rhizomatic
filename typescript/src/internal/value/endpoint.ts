// Endpoint fields of correction rules from strict reads: spec/alg2/08-discovery.md §4.

import { Budget } from "../budget.ts";
import {
  construct, NONE, open, type P, SCALARS, SET, type Ty, type Value,
} from "./rep.ts";
import { element, typeEqual } from "./order.ts";
import { HEADER_TY, recordTy, REF, SEED_TY } from "./types.ts";
import { type CheckedRule, ENDPOINT_TYPES, openRule } from "./rule.ts";

/** Proof of 04 §2, fields in Text order: proof, ref, signer. */
const PROOF_TY = recordTy(["proof", "ref", "signer"], [SCALARS[3]!, REF, SCALARS[7]!]);
/** The body and proof response types for the key {ref Ref}: Set({key, value}). */
export const BODY_RESPONSE_TY: Ty = Object.freeze({ k: SET, of: recordTy(["key", "value"], [SEED_TY, HEADER_TY]) });
export const PROOF_RESPONSE_TY: Ty = Object.freeze({ k: SET, of: recordTy(["key", "value"], [SEED_TY, PROOF_TY]) });
/** Payload position of signer in a Proof row. */
export const PROOF_SIGNER = 2;

/** The projection of one strict body or proof union to one field Value per key. */
export interface EndpointProjection {
  /** One Option(Header) or Set(Key) per key, in key order. */
  readonly values: readonly Value[];
  /** Key i's elements are keyElements[i]..keyElements[i + 1]. */
  readonly keyElements: Uint32Array;
  /** The key position of each element. */
  readonly elementKeys: Uint32Array;
  /** Element g's union rows are elementRows[g]..elementRows[g + 1]; the last bound is the union size. */
  readonly elementRows: Uint32Array;
  /** The element of each union row. */
  readonly rowElements: Uint32Array;
}

/** One-pass projection of a body or proof union using bounds[i..i+1]. In preview.1 verified proof rows sort by
 * opaque Bytes whose fixed header precedes the 32-octet signer, so signers are consecutive and ascending; a decrease throws TypeError. */
export function projectEndpoints(index: unknown, union: Value, bounds: readonly number[], budget: Budget = new Budget()): EndpointProjection {
  if (index !== "body" && index !== "proof") throw new TypeError("only a body or proof read supplies endpoint fields");
  const u = open(union);
  if (!typeEqual(index === "body" ? BODY_RESPONSE_TY : PROOF_RESPONSE_TY, u.type)) {
    throw new TypeError(`expected the ${index} response type for the key {ref Ref}`);
  }
  const rows = u.payload as readonly (readonly P[])[];
  if (!Array.isArray(bounds)) throw new TypeError("the bounds must be an array");
  const count = bounds.length;
  if (count < 1) {
    throw new TypeError("the bounds need at least one entry");
  }
  const k = count - 1;
  budget.checkKeyColumns(k);
  if (bounds[0] !== 0) throw new TypeError("the bounds must begin at zero");
  let end = 0;
  const values: Value[] = new Array(k);
  const keyElements = new Uint32Array(k + 1);
  const rowElements = new Uint32Array(rows.length);
  // At most one element per row: temporary bounds sized by the union, trimmed below.
  const keysTmp = new Uint32Array(rows.length);
  const rowsTmp = new Uint32Array(rows.length + 1);
  let g = 0;
  for (let i = 0; i < k; i += 1) {
    keyElements[i] = g;
    const start = end;
    end = bounds[i + 1]!;
    if (!Number.isSafeInteger(end) || end < start || end > rows.length) {
      throw new TypeError("the bounds must be nondecreasing positions within the union");
    }
    let value: Value;
    if (index === "body") {
      if (end - start > 1) throw new TypeError("a body range holds at most one Header");
      if (end === start) {
        value = construct(ENDPOINT_TYPES[0]!, NONE);
      } else {
        keysTmp[g] = i;
        rowsTmp[g] = start;
        rowElements[start] = g;
        g += 1;
        value = construct(ENDPOINT_TYPES[0]!, Object.freeze({ some: rows[start]![1]! }));
      }
    } else {
      const signers: P[] = [];
      for (let r = start; r < end; r += 1) {
        const signer = (rows[r]![1] as readonly P[])[PROOF_SIGNER]!;
        let fresh = r === start;
        if (!fresh) {
          const c = element(SCALARS[7]!, signers[signers.length - 1]!, signer);
          if (c > 0) throw new TypeError("proof rows within a key are not in signer order");
          fresh = c < 0;
        }
        if (fresh) {
          keysTmp[g] = i;
          rowsTmp[g] = r;
          signers.push(signer);
          g += 1;
        }
        rowElements[r] = g - 1;
      }
      value = construct(ENDPOINT_TYPES[1]!, Object.freeze(signers));
    }
    values[i] = value;
  }
  if (end !== rows.length) throw new TypeError("the bounds must cover the whole union");
  keyElements[k] = g;
  rowsTmp[g] = rows.length;
  const elementKeys = keysTmp.slice(0, g);
  const elementRows = rowsTmp.slice(0, g + 1);
  return { values: Object.freeze(values), keyElements, elementKeys, elementRows, rowElements };
}

/** Endpoint bitmask: sourceHeader 1, sourceSigners 2, targetHeader 4, targetSigners 8. */
export function ruleEndpointMask(plan: CheckedRule): number {
  return openRule(plan).shape.mask;
}
