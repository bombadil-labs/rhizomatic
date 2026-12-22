// Endpoint fields of correction rules from strict reads: spec/alg2/08-discovery.md §4.

import { LIMITS as DEMAND_LIMITS } from "../totals.ts";
import { ExecutionLimit, Work } from "../../restricted.ts";
import { MAX_NODES } from "../limits.ts";
import {
  construct, NONE, open, type P, payloadNodes, SCALARS, SET, type Ty, typeNodes, type Value,
} from "./rep.ts";
import { ValueWork } from "./work.ts";
import { element, typeEqual } from "./order.ts";
import { HEADER_TY, PAIR_TY, recordTy, REF, SEED_TY } from "./types.ts";
import { ENDPOINTS } from "./expression.ts";
import { setOf } from "./discovery.ts";
import { type CheckedRule, ENDPOINT_TYPES, openRule } from "./rule.ts";

export class EndpointWork {
  readonly #values: ValueWork;
  #prepareCalls = 0;
  #prepareKeys = 0;
  #prepareRows = 0;
  #prepareElements = 0;
  #prepareComparisons = 0;
  #prepareNodes = 0;
  #prepareRetained = 0;
  #pairCalls = 0;
  #pairLookups = 0;
  #pairComparisons = 0;
  #pairUses = 0;
  #pairNodes = 0;
  #pairRetained = 0;

  constructor(values: ValueWork = new ValueWork()) {
    if (!(values instanceof ValueWork) || !Work.isWork(ValueWork.budget(values))) {
      throw new TypeError("an EndpointWork needs a genuine ValueWork");
    }
    this.#values = values;
  }

  get values() { return this.#values; }
  get prepareCalls() { return this.#prepareCalls; }
  get prepareKeys() { return this.#prepareKeys; }
  get prepareRows() { return this.#prepareRows; }
  get prepareElements() { return this.#prepareElements; }
  get prepareComparisons() { return this.#prepareComparisons; }
  get prepareNodes() { return this.#prepareNodes; }
  get prepareRetained() { return this.#prepareRetained; }
  get pairCalls() { return this.#pairCalls; }
  get pairLookups() { return this.#pairLookups; }
  get pairComparisons() { return this.#pairComparisons; }
  get pairUses() { return this.#pairUses; }
  get pairNodes() { return this.#pairNodes; }
  get pairRetained() { return this.#pairRetained; }

  toJSON() {
    return {
      prepareCalls: this.#prepareCalls,
      prepareKeys: this.#prepareKeys,
      prepareRows: this.#prepareRows,
      prepareElements: this.#prepareElements,
      prepareComparisons: this.#prepareComparisons,
      prepareNodes: this.#prepareNodes,
      prepareRetained: this.#prepareRetained,
      pairCalls: this.#pairCalls,
      pairLookups: this.#pairLookups,
      pairComparisons: this.#pairComparisons,
      pairUses: this.#pairUses,
      pairNodes: this.#pairNodes,
      pairRetained: this.#pairRetained,
      values: this.#values.toJSON(),
    };
  }

  static valueMeter(m: EndpointWork): ValueWork { return m.#values; }
  static prepare(m: EndpointWork): void { m.#prepareCalls++; }
  static key(m: EndpointWork): void { m.#prepareKeys++; }
  static row(m: EndpointWork): void { m.#prepareRows++; }
  static element(m: EndpointWork): void { m.#prepareElements++; }
  static adjacent(m: EndpointWork): void { m.#prepareComparisons++; }
  static prepared(m: EndpointWork, nodes: number, retained: number): void {
    m.#prepareNodes += nodes;
    m.#prepareRetained += retained;
  }
  static pair(m: EndpointWork): void { m.#pairCalls++; }
  static lookup(m: EndpointWork): void { m.#pairLookups++; }
  static comparison(m: EndpointWork): void { m.#pairComparisons++; }
  static use(m: EndpointWork): void { m.#pairUses++; }
  static assembled(m: EndpointWork, nodes: number, retained: number): void {
    m.#pairNodes += nodes;
    m.#pairRetained += retained;
  }
  static is(x: unknown): x is EndpointWork {
    return typeof x === "object" && x !== null && #prepareCalls in x;
  }
}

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
export function projectEndpoints(index: unknown, union: Value, bounds: readonly number[], meter: EndpointWork): EndpointProjection {
  if (!EndpointWork.is(meter)) throw new TypeError("the meter must be an EndpointWork");
  if (index !== "body" && index !== "proof") throw new TypeError("only a body or proof read supplies endpoint fields");
  const vm = EndpointWork.valueMeter(meter);
  const u = open(union);
  if (!typeEqual(vm, index === "body" ? BODY_RESPONSE_TY : PROOF_RESPONSE_TY, u.type)) {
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
  let nodes = 0;
  for (let i = 0; i < k; i += 1) {
    EndpointWork.key(meter);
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
        EndpointWork.row(meter);
        EndpointWork.element(meter);
        keysTmp[g] = i;
        rowsTmp[g] = start;
        rowElements[start] = g;
        g += 1;
        value = construct(ENDPOINT_TYPES[0]!, Object.freeze({ some: rows[start]![1]! }));
      }
    } else {
      const signers: P[] = [];
      for (let r = start; r < end; r += 1) {
        EndpointWork.row(meter);
        const signer = (rows[r]![1] as readonly P[])[PROOF_SIGNER]!;
        let fresh = r === start;
        if (!fresh) {
          EndpointWork.adjacent(meter);
          const c = element(vm, SCALARS[7]!, signers[signers.length - 1]!, signer);
          if (c > 0) throw new TypeError("proof rows within a key are not in signer order");
          fresh = c < 0;
        }
        if (fresh) {
          EndpointWork.element(meter);
          keysTmp[g] = i;
          rowsTmp[g] = r;
          signers.push(signer);
          g += 1;
        }
        rowElements[r] = g - 1;
      }
      value = construct(ENDPOINT_TYPES[1]!, Object.freeze(signers));
    }
    const o = open(value);
    nodes += typeNodes(o.type) + payloadNodes(o.type, o.payload);
    values[i] = value;
  }
  if (end !== rows.length) throw new TypeError("the bounds must cover the whole union");
  keyElements[k] = g;
  rowsTmp[g] = rows.length;
  const elementKeys = keysTmp.slice(0, g);
  const elementRows = rowsTmp.slice(0, g + 1);
  EndpointWork.prepared(meter, nodes, (k + 1) + g + (g + 1) + rows.length);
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
function refKeyPosition(vm: ValueWork, keys: readonly P[], ref: P, meter: EndpointWork): number {
  EndpointWork.lookup(meter);
  let lo = 0;
  let hi = keys.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    EndpointWork.comparison(meter);
    const c = element(vm, REF, (keys[mid] as readonly P[])[0]!, ref);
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
  meter: EndpointWork,
): { readonly pair: Value; readonly keys: readonly number[] } {
  const shape = openRule(plan).shape;
  if (!EndpointWork.is(meter)) throw new TypeError("the meter must be an EndpointWork");
  const vm = EndpointWork.valueMeter(meter);
  const n = open(narrow);
  if (!typeEqual(vm, PAIR_TY, n.type)) throw new TypeError("expected a narrow {source Ref, target Ref} pair");
  const ends = n.payload as readonly P[];
  const inputs: [(readonly P[]) | null, readonly Value[] | null][] = [];
  for (const input of [header, signers]) {
    if (input === null) {
      inputs.push([null, null]);
      continue;
    }
    const s = open(input.keys);
    if (!setOf(vm, s, SEED_TY)) throw new TypeError("the keys must be a Set({ref Ref})");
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
    const at = refKeyPosition(vm, k, ends[e < 2 ? 0 : 1]!, meter);
    if (at < 0) throw new TypeError(`the ${e < 2 ? "source" : "target"} Ref of ${ENDPOINTS[e]} is outside K`);
    // Two uses of the same key in the same slot share one value, even on a direct call.
    const shared = e >= 2 && keys[e - 2] === at;
    if (shared) {
      payload.push(source[e - 2]!);
    } else {
      const v = open(values![at]);
      if (!typeEqual(vm, ENDPOINT_TYPES[e]!, v.type)) throw new TypeError(`${ENDPOINTS[e]} needs a Value of its field type`);
      if (e < 2) source[e] = v.payload;
      payload.push(v.payload);
    }
    keys[e] = at;
    EndpointWork.use(meter);
  }
  Object.freeze(payload);
  const nodes = typeNodes(shape.ty) + payloadNodes(shape.ty, payload);
  if (nodes > MAX_NODES) throw new ExecutionLimit(`a resolved pair exceeds ${MAX_NODES} expanded nodes`);
  const uses = keys.filter((x) => x >= 0).length;
  EndpointWork.assembled(meter, nodes, 2 * uses);
  return { pair: construct(shape.ty, payload), keys: Object.freeze(keys) };
}
