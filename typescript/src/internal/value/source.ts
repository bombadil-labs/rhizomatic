// Prepared pointers(source) inputs of correction rules: spec/alg2/08-discovery.md §4.

import { Work } from "../../restricted.ts";
import {
  construct, NONE, type Num, open, type P, SET, type Some, type Tgt, type Ty, type Value,
} from "./rep.ts";
import { ValueWork } from "./work.ts";
import { element, typeEqual } from "./order.ts";
import { at } from "./inspect.ts";
import { OCCURRENCE_VARIANT, POINTER_TY, recordTy, REF, REF_VARIANT, SEED_TY } from "./types.ts";
import { MAX_GROUP_POSITION } from "./rule.ts";

/** The pointers response row of 04 §2: {key {ref Ref}, value Pointer}. */
const POINTERS_ROW_TY = recordTy(["key", "value"], [SEED_TY, POINTER_TY]);
export const POINTERS_RESPONSE_TY: Ty = Object.freeze({ k: SET, of: POINTERS_ROW_TY });
/** Target variants that may carry a Some context (01 §2): Entity, Ref and Occurrence. */
const CONTEXT_VARIANTS: readonly number[] = Object.freeze([5, REF_VARIANT, OCCURRENCE_VARIANT]);

export class SourceWork {
  readonly #values: ValueWork;
  #preparations = 0;
  #rows = 0;

  constructor(values: ValueWork = new ValueWork()) {
    if (!(values instanceof ValueWork) || !Work.isWork(ValueWork.budget(values))) {
      throw new TypeError("a SourceWork needs a genuine ValueWork");
    }
    this.#values = values;
  }

  get values() { return this.#values; }
  get preparations() { return this.#preparations; }
  get rows() { return this.#rows; }

  toJSON() {
    return { preparations: this.#preparations, rows: this.#rows, values: this.#values.toJSON() };
  }

  static valueMeter(m: SourceWork): ValueWork { return m.#values; }
  static prepare(m: SourceWork): void { m.#preparations++; }
  static row(m: SourceWork): void { m.#rows++; }
  static is(x: unknown): x is SourceWork {
    return typeof x === "object" && x !== null && #preparations in x;
  }
}

export interface SourceState {
  /** The caller's checked Ref n. */
  readonly ref: Value;
  /** n's borrowed payload. */
  readonly address: Uint8Array;
  /** The caller's checked Set, kept as supplied. */
  readonly rows: Value;
  /** The Set's row payloads {key, value} in typed row order, borrowed. */
  readonly payloads: readonly (readonly P[])[];
  /** Each row's borrowed Pointer payload, in the same order. */
  readonly pointers: readonly (readonly P[])[];
}

const sourceToken = Symbol("prepared source input");
let makeSource: (state: SourceState) => SourcePointers;
export let openSource: (x: unknown) => SourceState;

/** One checked pointers(n) answer, reusable by every judgment of a pair with source n. */
export class SourcePointers {
  readonly #state: SourceState;
  private constructor(token: typeof sourceToken, state: SourceState) {
    if (token !== sourceToken) throw new TypeError("use prepareSource to construct a SourcePointers");
    this.#state = state;
    Object.freeze(this);
  }
  static {
    makeSource = (state) => new SourcePointers(sourceToken, state);
    openSource = (x) => {
      if (typeof x !== "object" || x === null || !(#state in x)) {
        throw new TypeError("expected a SourcePointers from prepareSource");
      }
      return (x as SourcePointers).#state;
    };
  }
}

export function prepareSource(ref: Value, rows: Value, meter: SourceWork = new SourceWork()): SourcePointers {
  if (!SourceWork.is(meter)) throw new TypeError("the meter must be a SourceWork");
  const vm = SourceWork.valueMeter(meter);
  const r = open(ref);
  if (!typeEqual(vm, REF, r.type)) throw new TypeError("the source must be a checked Ref");
  const set = open(rows);
  if (!typeEqual(vm, POINTERS_RESPONSE_TY, set.type)) {
    throw new TypeError("the rows must be a Set({key {ref Ref}, value Pointer})");
  }
  SourceWork.prepare(meter);
  const address = r.payload as Uint8Array;
  const payloads = set.payload as readonly (readonly P[])[];
  const pointers: (readonly P[])[] = [];
  const seen = new Uint8Array((MAX_GROUP_POSITION + 1) >>> 3);
  for (const row of payloads) {
    SourceWork.row(meter);
    const key = row[0] as readonly P[];
    const value = row[1] as readonly P[];
    if (element(vm, REF, key[0]!, address) !== 0) throw new TypeError("a source row's key is not {ref n}");
    const [context, position, owner, role, target] = value;
    if (element(vm, REF, owner!, address) !== 0) throw new TypeError("a source Pointer is not at n");
    if (role === "") throw new TypeError("a source Pointer has an empty role");
    const n = position as Num;
    if (n.d !== 1n || n.n < 0n || n.n > BigInt(MAX_GROUP_POSITION)) {
      throw new TypeError(`a source position is not an integer from 0 to ${MAX_GROUP_POSITION}`);
    }
    const z = Number(n.n);
    const bit = 1 << (z & 7);
    if ((seen[z >>> 3]! & bit) !== 0) throw new TypeError("a source position appears twice");
    seen[z >>> 3] = seen[z >>> 3]! | bit;
    if (context !== NONE) {
      if ((context as Some).some === "") throw new TypeError("a source Pointer has Some empty context");
      if (!CONTEXT_VARIANTS.includes((target as Tgt).v)) {
        throw new TypeError("a context needs an Entity, Ref or Occurrence target");
      }
    }
    pointers.push(value);
  }
  return makeSource(Object.freeze({ ref, address, rows, payloads, pointers: Object.freeze(pointers) }));
}

export function isSourcePointers(x: unknown): x is SourcePointers {
  try {
    openSource(x);
    return true;
  } catch {
    return false;
  }
}

/** What a prepared input shows: the caller's Ref and Set, and the row count. */
export interface SourceFields {
  readonly ref: Value;
  readonly rows: Value;
  readonly count: number;
}

export function inspectSource(source: SourcePointers): SourceFields {
  const s = openSource(source);
  return { ref: s.ref, rows: s.rows, count: s.payloads.length };
}

/** The Pointer of one source row by zero-based typed row index, hit or miss. */
export function sourcePointer(source: SourcePointers, index: number): Value {
  return construct(POINTER_TY, at(openSource(source).pointers, index));
}

/** One whole row {key, value} of the supplied Set by zero-based typed row index. */
export function sourceRow(source: SourcePointers, index: number): Value {
  return construct(POINTERS_ROW_TY, at(openSource(source).payloads, index));
}

export interface CalculationSource {
  readonly pointers: readonly Value[];
}
