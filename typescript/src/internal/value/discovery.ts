// Key sets, reached Refs and the pointer union of whole discovery: spec/alg2/08-discovery.md §2.

import { isUint8Array } from "node:util/types";
import { width } from "../../assertion.ts";
import { DiscoverWork } from "../discover-work.ts";
import { LIMITS as DEMAND_LIMITS } from "../totals.ts";
import { ExecutionLimit } from "../../restricted.ts";
import {
  isChecked, type Num, type Occ, open, type P, payloadNodes, RECORD, SET, type Tgt, type Ty,
  typeNodes, type Value,
} from "./rep.ts";
import { ValueWork } from "./work.ts";
import { resultLimit } from "./budget.ts";
import { element, typeEqual } from "./order.ts";
import {
  INCOMING_REF_KEY_TY, KEYS_TY, OCCURRENCE_VARIANT, POINTER_TY, REF, REF_VARIANT, ROLE_TY,
  SEED_TY,
} from "./types.ts";
import { mergeSort, resultSet } from "./group.ts";
import { receivedRows } from "./union.ts";

// ---------------------------------------------------------------------------------------------
// Whole discovery (spec/alg2/08-discovery.md §2, docs/alg2/3-26-whole.md)
//
// These helpers are callable on their own, so each checks the exact types it relies on. They read
// checked payloads directly: nothing is decoded, revalidated or reduced again.

export function setOf(m: ValueWork, value: { readonly type: Ty }, of: Ty): boolean {
  return value.type.k === SET && typeEqual(m, (value.type as { of: Ty }).of, of);
}

/** The real view length decides, not a caller's own `length`. */
export function requireAddress(x: unknown): asserts x is Uint8Array {
  if (!isUint8Array(x) || Reflect.get(Uint8Array.prototype, "length", x) !== 32) throw new TypeError("a Ref address is 32 octets");
}

/** Fresh copies of the Refs of a checked Set({ref Ref}), in Set order. Anything else throws TypeError. */
export function seedRefs(seeds: Value, meter: ValueWork): Uint8Array[] {
  const s = open(seeds);
  if (!(meter instanceof ValueWork)) throw new TypeError("the meter must be a ValueWork");
  if (!setOf(meter, s, SEED_TY)) throw new TypeError("the seeds must be a Set({ref Ref})");
  return (s.payload as readonly (readonly P[])[]).map((row) => new Uint8Array(row[0] as Uint8Array));
}

/**
 * The incoming keys at one Ref: {role, target = Ref(address)} for each role of a checked
 * Set({role Text}), in role order. With the target fixed, role order is the key order, so the
 * Set is built directly from the checked roles with no sort or validation.
 */
export function incomingRefKeys(roles: Value, address: Uint8Array, meter: ValueWork): Value {
  return incomingTargetKeys(roles, address, null, meter);
}

/**
 * The incoming keys at one target of a reached Ref (docs/alg2/3-27-parts.md): {role, target} for
 * each role of a checked Set({role Text}), in role order, with the tagged target Ref(address) for
 * a null position or Occurrence(address, position) for a nonnegative safe integer or bigint.
 * The target is fixed, so role order is the key order and no sort or validation is needed.
 */
export function incomingTargetKeys(roles: Value, address: Uint8Array, position: number | bigint | null, meter: ValueWork): Value {
  const s = open(roles);
  if (!(meter instanceof ValueWork)) throw new TypeError("the meter must be a ValueWork");
  if (!setOf(meter, s, ROLE_TY)) throw new TypeError("the roles must be a Set({role Text})");
  requireAddress(address);
  // A claimed position of a calculation (docs/alg2/3-63-inside.md) can be any nonnegative integer: a bigint.
  if (typeof position === "bigint" ? position < 0n
    : position !== null && (typeof position !== "number" || !Number.isSafeInteger(position) || position < 0)) {
    throw new TypeError("a position is a nonnegative safe integer or bigint");
  }
  const input = s.payload as readonly (readonly P[])[];
  // A direct call can exceed the Set limit even though discovery reserves at most 1,024 demands.
  const total = typeNodes(KEYS_TY) + 1 + 3 * input.length;
  resultLimit(total);
  let target: Tgt;
  if (position === null) {
    target = Object.freeze({ v: REF_VARIANT, p: new Uint8Array(address) });
  } else {
    const z = BigInt(position);
    const w = width(z);
    ValueWork.widths(meter, w);
    const occ: Occ = Object.freeze({ address: new Uint8Array(address), position: Object.freeze({ z, w }) });
    target = Object.freeze({ v: OCCURRENCE_VARIANT, p: occ });
  }
  const rows = input.map((row) => Object.freeze<P[]>([row[0]!, target]));
  return resultSet(KEYS_TY, rows, total).result;
}

/**
 * The position of each row of a checked pointers response, a Set of {key {ref Ref}, value Pointer},
 * in row order (docs/alg2/3-63-inside.md, "What an offline reader can recover"): the exact integer
 * as a bigint, or null for a negative or fractional Number, which can form no Occurrence (01 §3).
 * Nothing is rounded; nothing else in a row is read.
 */
export function pointerPositions(response: Value, meter: ValueWork): Iterable<bigint | null> {
  const s = open(response);
  if (!(meter instanceof ValueWork)) throw new TypeError("the meter must be a ValueWork");
  if (!isResponse(meter, s.type, SEED_TY)) throw new TypeError("expected a Set of {key {ref Ref}, value Pointer}");
  // Let calculation stop at the first impossible position without touching subsequent rows.
  function* positions() {
    for (const row of s.payload as readonly (readonly P[])[]) {
      const n = (row[1] as readonly P[])[1] as Num;
      yield n.d === 1n && n.n >= 0n ? n.n : null;
    }
  }
  return positions();
}

/** Whether a type is Set({key K, value Pointer}), the shape of a pointers or an incoming response. */
function isResponse(m: ValueWork, ty: Ty, key: Ty): boolean {
  if (ty.k !== SET) return false;
  const row = (ty as { of: Ty }).of;
  if (row.k !== RECORD) return false;
  const r = row as { readonly names: readonly string[]; readonly types: readonly Ty[] };
  return r.names.length === 2 && r.names[0] === "key" && r.names[1] === "value"
    && typeEqual(m, r.types[0]!, key) && typeEqual(m, r.types[1]!, POINTER_TY);
}

/** The single key {ref = Ref(address)} of a pointers request, as a checked Set({ref Ref}). */
export function pointersKeys(address: Uint8Array, meter: ValueWork): Value {
  ValueWork.budget(meter); // Check the private brand even though the fixed schema needs no type comparison.
  requireAddress(address);
  const ty: Ty = Object.freeze({ k: SET, of: SEED_TY });
  const rows = [Object.freeze<P[]>([new Uint8Array(address)])];
  return resultSet(ty, rows, reachedNodes(1)).result;
}

/**
 * Fresh copies of the citing Ref (Pointer.ref) of each row of a checked incoming response, a
 * Set of {key {role Text, target Target}, value Pointer}, in row order. Nothing else in a row is read.
 */
export function citingRefs(response: Value, meter: ValueWork): Uint8Array[] {
  const s = open(response);
  if (!(meter instanceof ValueWork)) throw new TypeError("the meter must be a ValueWork");
  if (!isIncomingResponse(meter, s.type)) throw new TypeError("expected a Set of {key, value Pointer}");
  return (s.payload as readonly (readonly P[])[]).map((row) => new Uint8Array((row[1] as readonly P[])[2] as Uint8Array));
}

export function isIncomingResponse(m: ValueWork, ty: Ty): boolean {
  return isResponse(m, ty, INCOMING_REF_KEY_TY);
}

/** The expanded nodes of Set({ref Ref}) with n elements: three type nodes, the Set and two per element. */
export const reachedNodes = (n: number): number => 4 + 2 * n;

/**
 * The reached Set({ref Ref}): the checked seeds and further distinct Refs, none among the seeds.
 * The further Refs are sorted by one merge sort and merged with the seeds. An equal pair throws
 * TypeError; a result above MAX_NODES throws ExecutionLimit.
 */
export function reachedRefs(seeds: Value, found: readonly Uint8Array[], meter: ValueWork, work: DiscoverWork): Value {
  const s = open(seeds);
  if (!(meter instanceof ValueWork)) throw new TypeError("the meter must be a ValueWork");
  DiscoverWork.check(work);
  if (!setOf(meter, s, SEED_TY)) throw new TypeError("the seeds must be a Set({ref Ref})");
  if (!Array.isArray(found)) throw new TypeError("the further Refs must be an array");
  const n: unknown = found.length;
  if (typeof n !== "number" || !Number.isInteger(n) || n < 0) throw new TypeError("invalid array length");
  const old = s.payload as readonly (readonly P[])[];
  resultLimit(reachedNodes(old.length + n));
  if (n === 0) return seeds;
  const refs: Uint8Array[] = [];
  for (let i = 0; i < n; i += 1) {
    if (!Object.hasOwn(found, i)) throw new TypeError("a reached Ref is missing");
    const x: unknown = found[i];
    requireAddress(x);
    refs.push(new Uint8Array(x));
  }
  const compare = (a: Uint8Array, b: Uint8Array) => {
    DiscoverWork.sortComparison(work);
    return element(meter, REF, a, b);
  };
  const order = mergeSort(refs.map((_, i) => i), (x, y) => compare(refs[x]!, refs[y]!));
  const rows: P[] = [];
  let i = 0;
  let last: Uint8Array | null = null;
  const push = (r: readonly P[]) => {
    const ref = r[0] as Uint8Array;
    if (last !== null && compare(last, ref) >= 0) throw new TypeError("the reached Refs must be distinct");
    last = ref;
    rows.push(r);
  };
  for (const t of order) {
    const ref = refs[t]!;
    while (i < old.length && compare(old[i]![0] as Uint8Array, ref) < 0) push(old[i++]!);
    push(Object.freeze<P[]>([ref]));
  }
  while (i < old.length) push(old[i++]!);
  return resultSet(s.type, rows, reachedNodes(rows.length)).result;
}

/** The checked union of the incoming responses of one discovery and its links. Fresh arrays. */
export interface BuiltPointers {
  readonly value: Value;
  /** starts[r]..starts[r + 1] are the contributor pairs of result row r; length u + 1. */
  readonly starts: Uint32Array;
  /** The response position of each contributor pair, ascending within each group; length s. */
  readonly demands: Uint32Array;
  /** The row position within that response; length s. */
  readonly rows: Uint32Array;
  /** The number of rows of each response; length of the responses. */
  readonly sizes: Uint32Array;
  /** Expanded type and payload nodes of the result. */
  readonly nodes: number;
}

/**
 * The Set(Pointer) of the value fields of checked incoming responses, ordered and distinct by the
 * five Pointer fields, with no attached key. `empty` is a checked empty Set(Pointer). Each
 * response must be a checked Set of {key {role Text, target Target}, value Pointer} holding one key throughout (one key
 * comparison per further row), so its value fields are already in Pointer order. A balanced merge
 * of adjacent runs in response order compares whole Pointers and links equal ones, so each group
 * lists its contributors in ascending response position. The result is sized before each
 * distinct row is admitted: 9 + 6u + h nodes for u Pointers, h of them with context Some.
 */
export function buildPointerUnion(empty: Value, responses: readonly Value[], meter: ValueWork, work: DiscoverWork): BuiltPointers {
  const es = open(empty);
  if (!(meter instanceof ValueWork)) throw new TypeError("the meter must be a ValueWork");
  DiscoverWork.check(work);
  if (es.type.k !== SET || (es.payload as readonly P[]).length !== 0) throw new TypeError("the result type must be an empty checked Set");
  const ty = es.type;
  if (!typeEqual(meter, (ty as { of: Ty }).of, POINTER_TY)) throw new TypeError("the result type must be Set(Pointer)");
  const ptr = (ty as { of: Ty }).of;
  if (!Array.isArray(responses)) throw new TypeError("the responses must be an array");
  const count: unknown = responses.length;
  if (typeof count !== "number" || !Number.isInteger(count) || count < 0) throw new TypeError("invalid array length");
  if (count > DEMAND_LIMITS.demands) throw new ExecutionLimit(`a discovery has more than ${DEMAND_LIMITS.demands} demands`);
  const sets: (readonly (readonly P[])[])[] = new Array(count);
  const sizes = new Uint32Array(count);
  let s = 0;
  for (let d = 0; d < count; d += 1) {
    if (!Object.hasOwn(responses, d)) throw new TypeError("a response is missing");
    const x: unknown = responses[d];
    if (typeof x !== "object" || x === null || !isChecked(x)) throw new TypeError("each response must be a checked Value");
    const r = open(x);
    if (!isIncomingResponse(meter, r.type)) throw new TypeError("each response is a Set of {key, value Pointer}");
    const keyTy = ((r.type as { of: Ty }).of as { types: readonly Ty[] }).types[0]!;
    const rows = r.payload as readonly (readonly P[])[];
    for (let t = 1; t < rows.length; t += 1) {
      DiscoverWork.keyCheck(work);
      if (element(meter, keyTy, rows[0]![0]!, rows[t]![0]!) !== 0) throw new TypeError("a response holds one key");
    }
    sets[d] = rows;
    sizes[d] = rows.length;
    s += rows.length;
    // Each real response row contains at least its 34-octet Ref: bound the links before allocating them.
    if (s * 34 > DEMAND_LIMITS.octets) throw new ExecutionLimit("too many received rows for a discovery");
  }

  const received = receivedRows(sizes, (d, r) => sets[d]![r]![1]!, (a, b) => {
    DiscoverWork.comparison(work);
    return element(meter, ptr, a, b);
  });
  const groups = received.merged(0, count);

  let total = typeNodes(ty) + 1;
  resultLimit(total);
  const output: P[] = [];
  for (const g of groups) {
    const payload = received.at(g);
    total += payloadNodes(ptr, payload);
    resultLimit(total);
    output.push(payload);
  }
  const links = received.links(groups);
  const { result } = resultSet(ty, output, total);
  DiscoverWork.result(work, output.length, total, s);
  return { value: result, ...links, sizes, nodes: total };
}
