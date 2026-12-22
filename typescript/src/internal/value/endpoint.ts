// Endpoint fields of correction rules from strict reads: spec/alg2/08-discovery.md §4.

import { LIMITS as DEMAND_LIMITS } from "../totals.ts";
import { ExecutionLimit } from "../../restricted.ts";
import { MAX_NODES } from "../limits.ts";
import {
  construct, NONE, open, type P, payloadNodes, SCALARS, SET, type Ty, typeNodes, type Value,
} from "./rep.ts";
import { element, typeEqual } from "./order.ts";
import { HEADER_TY, PAIR_TY, recordTy, REF, SEED_TY } from "./types.ts";
import { ENDPOINTS } from "./expression.ts";
import { setOf } from "./discovery.ts";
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
export function projectEndpoints(index: unknown, union: Value, bounds: readonly number[]): EndpointProjection {
  if (index !== "body" && index !== "proof") throw new TypeError("only a body or proof read supplies endpoint fields");
  const u = open(union);
  if (!typeEqual(index === "body" ? BODY_RESPONSE_TY : PROOF_RESPONSE_TY, u.type)) {
    throw new TypeError(`expected the ${index} response type for the key {ref Ref}`);
  }
  const rows = u.payload as readonly (readonly P[])[];
  if (!Array.isArray(bounds)) throw new TypeError("the bounds must be an array");
  const count: unknown = bounds.length;
  if (typeof count !== "number" || !Number.isSafeInteger(count) || count < 1) {
    throw new TypeError("the bounds need at least one entry");
  }
  const k = count - 1;
  // Even a one-component strict read needs one demand per key. Bound direct calls too.
  if (k > DEMAND_LIMITS.demands) throw new ExecutionLimit("too many endpoint keys for a strict read");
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
    // Carry the checked boundary forward. A getter must never supply it twice.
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

/** Key i's field Values of one prepared read: the read's K and one Value per key. */
export interface EndpointInputs {
  readonly keys: Value;
  readonly values: readonly Value[];
}

/** The position of the Ref payload in a checked Set({ref Ref}) by binary search, or -1. */
function refKeyPosition(keys: readonly P[], ref: P): number {
  let lo = 0;
  let hi = keys.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    const c = element(REF, (keys[mid] as readonly P[])[0]!, ref);
    if (c === 0) return mid;
    if (c < 0) lo = mid + 1;
    else hi = mid;
  }
  return -1;
}

export function endpointPair(
  plan: CheckedRule,
  narrow: Value,
  header: EndpointInputs | null,
  signers: EndpointInputs | null,
): { readonly pair: Value; readonly keys: readonly number[] } {
  const shape = openRule(plan).shape;
  const n = open(narrow);
  if (!typeEqual(PAIR_TY, n.type)) throw new TypeError("expected a narrow {source Ref, target Ref} pair");
  const ends = n.payload as readonly P[];
  const inputs: [(readonly P[]) | null, readonly Value[] | null][] = [];
  for (const input of [header, signers]) {
    if (input === null) {
      inputs.push([null, null]);
      continue;
    }
    const s = open(input.keys);
    if (!setOf(s, SEED_TY)) throw new TypeError("the keys must be a Set({ref Ref})");
    const values = input.values;
    if (!Array.isArray(values) || values.length !== (s.payload as readonly P[]).length) {
      throw new TypeError("expected one field Value per key");
    }
    inputs.push([s.payload as readonly P[], values]);
  }
  const keys = [-1, -1, -1, -1];
  // Header and signer projections already read for the source, if selected.
  const source: (P | undefined)[] = [];
  const payload: P[] = [ends[0]!];
  for (let e = 0; e < 4; e += 1) {
    if (e === 2) payload.push(ends[1]!);
    if ((shape.mask & (1 << e)) === 0) continue;
    const [k, values] = inputs[e & 1]!;
    if (k === null) throw new TypeError(`${ENDPOINTS[e]} needs the ${e & 1 ? "proof" : "body"} read`);
    const at = refKeyPosition(k, ends[e < 2 ? 0 : 1]!);
    if (at < 0) throw new TypeError(`the ${e < 2 ? "source" : "target"} Ref of ${ENDPOINTS[e]} is outside K`);
    // Two uses of the same key in the same slot share one value, even on a direct call.
    const shared = e >= 2 && keys[e - 2] === at;
    if (shared) {
      payload.push(source[e - 2]!);
    } else {
      const v = open(values![at]);
      if (!typeEqual(ENDPOINT_TYPES[e]!, v.type)) throw new TypeError(`${ENDPOINTS[e]} needs a Value of its field type`);
      if (e < 2) source[e] = v.payload;
      payload.push(v.payload);
    }
    keys[e] = at;
  }
  Object.freeze(payload);
  const nodes = typeNodes(shape.ty) + payloadNodes(shape.ty, payload);
  if (nodes > MAX_NODES) throw new ExecutionLimit(`a resolved pair exceeds ${MAX_NODES} expanded nodes`);
  return { pair: construct(shape.ty, payload), keys: Object.freeze(keys) };
}
