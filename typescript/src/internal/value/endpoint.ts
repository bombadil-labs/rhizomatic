// Endpoint fields of correction rules from strict reads: spec/alg2/08-discovery.md §4.

import { LIMITS as DEMAND_LIMITS } from "../totals.ts";
import { ExecutionLimit, Work } from "../../restricted.ts";
import { MAX_NODES } from "../limits.ts";
import {
  construct, NONE, open, type P, payloadNodes, SCALARS, SET, type Ty, typeNodes, type Value,
} from "./rep.ts";
import { ValueWork } from "./work.ts";
import { element, typeEqual } from "./order.ts";
import { D_REF, HEADER_TY, PAIR_TY, recordTy, SEED_TY } from "./types.ts";
import { ENDPOINTS } from "./expression.ts";
import { setOf } from "./discovery.ts";
import { type CheckedRule, ENDPOINT_TYPES, openRule } from "./rule.ts";

// ---------------------------------------------------------------------------------------------
// Endpoint fields from strict reads (spec/alg2/08-discovery.md §4 with 03 §4 and 04 §4, under
// docs/alg2/3-33-endpoint-rows.md). ./fields.ts owns the sealed handles and their links. These
// two helpers are callable on their own, so each checks the exact types it relies on and preserves
// type, order, uniqueness, depth and size on any input. They read checked payloads directly and
// borrow them: nothing is copied, decoded, validated, reduced, hashed or verified again.

/**
 * Counts for endpoint fields, kept apart for preparation and pair assembly so that one meter shows
 * each phase on its own even when a caller shares it. Ref and signer comparisons also reach the
 * nested ValueWork as ordinary element comparisons. The meter only accumulates.
 */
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

  /** Element comparisons, components and octets of the signer and Ref comparisons below. */
  get values() { return this.#values; }
  /** Preparations with a genuine strict read and meter. */
  get prepareCalls() { return this.#prepareCalls; }
  /** Key positions of K given one field Value each, a key with an empty range included. */
  get prepareKeys() { return this.#prepareKeys; }
  /** Union rows read by projections, each exactly once. */
  get prepareRows() { return this.#prepareRows; }
  /** Projected elements: one per present Header and one per distinct signer. */
  get prepareElements() { return this.#prepareElements; }
  /** Adjacent signer comparisons within one key's range: one per proof row after the first. */
  get prepareComparisons() { return this.#prepareComparisons; }
  /** Expanded type and payload nodes of the prepared field Values, each Value counted once. */
  get prepareNodes() { return this.#prepareNodes; }
  /**
   * Positions retained by preparations: k + 1 element bounds, one key per element, E + 1 row
   * bounds for E elements and one element per union row.
   */
  get prepareRetained() { return this.#prepareRetained; }
  /** Pair attempts after the plan, slots and meter pass, before checking the narrow pair. */
  get pairCalls() { return this.#pairCalls; }
  /** Key lookups: one per selected field, by Ref in the read's K. */
  get pairLookups() { return this.#pairLookups; }
  /** Ref comparisons of those lookups: binary search, at most ⌈log2(k + 1)⌉ each. */
  get pairComparisons() { return this.#pairComparisons; }
  /** Field uses recorded: one per selected field, both kept on a self-pair. */
  get pairUses() { return this.#pairUses; }
  /** Expanded type and payload nodes of the resolved pairs, a shared projection per appearance. */
  get pairNodes() { return this.#pairNodes; }
  /** Positions retained by assemblies: two per use, its endpoint and its key position. */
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

  // Private fields throughout: a caller can shadow the public getters. Each static method throws
  // TypeError for anything but an EndpointWork.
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
  /** Whether x carries this class's private fields. Reads no caller-defined property. */
  static is(x: unknown): x is EndpointWork {
    return typeof x === "object" && x !== null && #prepareCalls in x;
  }
}

/** Proof of 04 §2, fields in Text order: proof, ref, signer. */
const PROOF_TY = recordTy(["proof", "ref", "signer"], [SCALARS[3]!, D_REF, SCALARS[7]!]);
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

/**
 * Projects a checked body or proof union to one field per key (docs/alg2/3-33-endpoint-rows.md,
 * "From an existing read to fields"). bounds has k + 1 nondecreasing integers from 0 to the union
 * size: key i's rows are bounds[i]..bounds[i + 1]. A body range gives None when empty and Some of the
 * borrowed Header of its one row otherwise. A proof range gives the Set(Key) of the distinct
 * borrowed signer payloads, the empty Set when empty.
 *
 * One pass over the rows, with one adjacent signer comparison per proof row after the first in its
 * range and no scan of contributors. It relies on the order of a genuine strict proof union: rows
 * sort by whole row, so by key and then by the proof's Bytes value. In preview.1 a verified proof
 * row has media application/cbor and contents of the fixed-length chapter 03 §1 item, whose fixed
 * prefix precedes the 32-octet signer, then the Ref and the signature. 3.19 accepted each row only
 * after its proof verified against the body at its key and its signer field equalled the proof's
 * key, so within a key the rows of one signer are consecutive and in signer order. An arbitrary
 * typed Bytes value carries no such guarantee: a decrease of signer within a range throws TypeError
 * rather than give a Set out of order. A body range of more than one row, which identity and the
 * row checks of 3.19 exclude, also throws TypeError. A wrong index, union type or bounds throws
 * TypeError. More keys than the strict demand limit throw ExecutionLimit before any boundary is
 * read. A signer set fits because each signer has a proof row. An Option(Header) takes at most
 * 12 type and 12 payload nodes, including the case of an empty body union.
 *
 * Outside the counts: one exact type check of the union, a bounds check per key, two temporary
 * Uint32Arrays of u and u + 1 entries trimmed to E and E + 1, and a cached node count per Value.
 * Retained: k Values whose signer arrays hold E borrowed Keys, and the four position arrays.
 */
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

/** The endpoints a checked rule selects, by weight: sourceHeader 1, sourceSigners 2, targetHeader 4,
 * targetSigners 8. Read from the plan; no syntax is walked again. A forged plan throws TypeError. */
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
    const c = element(vm, D_REF, (keys[mid] as readonly P[])[0]!, ref);
    if (c === 0) return mid;
    if (c < 0) lo = mid + 1;
    else hi = mid;
  }
  return -1;
}

/**
 * The resolved pair of a checked rule from a narrow {source Ref, target Ref} pair and the prepared
 * fields of the header and signer reads (docs/alg2/3-33-endpoint-rows.md, "From fields to a pair").
 * For each selected endpoint in field order it looks up the named Ref once in the K of its own read
 * and borrows that key's Value: sourceHeader and targetHeader from header, sourceSigners and
 * targetSigners from signers. Four lookups at most, no scan of rows or signer sets. Both uses of a
 * self-pair share one projection, counted per appearance. The result is a checked Value of exactly
 * the plan's pair type. keys[e] is the key position used for endpoint e, or -1 when unselected.
 *
 * Misuse throws TypeError: a forged plan, meter or narrow pair, a narrow pair of another type, a
 * missing input for a selected field, keys that are not a Set({ref Ref}), a values array that is
 * not one Value per key, a Ref outside K, or a Value of the wrong type. A genuine resolved pair has
 * at most 31 type nodes, two Headers of at most 12 payload nodes each and two signer sets. A strict
 * proof union fits 65,536 nodes and gives each distinct signer a row of seven payload nodes, so the
 * two sets hold fewer than 2 × 65,536 / 7 + 2 nodes together. A larger result throws ExecutionLimit.
 */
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
