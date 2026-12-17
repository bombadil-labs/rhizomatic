// Endpoint fields from strict reads: which rows gave a correction rule its inputs
// (spec/alg2/08-discovery.md §4 with 03 §4 and 04 §4), under the local policy of
// docs/alg2/3-33-endpoint-rows.md.
//
// prepareField takes one genuine 3.23 StrictRead of the body index (H) or the proof index (P) and
// keeps it, with one checked field Value per key of its K in K order: Option(Header) for body and
// Set(Key) of the distinct signers for proof. A key whose union range is empty still gets None or
// the typed empty Set; an empty K gets no Value. For each present Header and each signer it keeps
// the union rows behind it, in increasing order, and for each union row its key and element
// position, all by direct access. Ranges, misses and contributors stay on the original StrictRead:
// follow a union row with contributorsAt, then demandAt and rowEvidence, to the exact q, receipts
// and row evidence, and a key position with strictRange and strictDemand to every completed miss.
// The two reads have separate position spaces.
//
// assemblePair takes a genuine checked rule plan, a checked narrow {source Ref, target Ref} pair
// and prepared H and P fields, either null when no selected field needs it. It looks up only the
// exact key of each selected field, by the Ref the field names, and returns a sealed result with
// the plan, the narrow pair, the resolved pair of exactly the plan's type and one use per selected
// field in endpoint name order. The resolved pair works directly with judgeRule.
//
// The caller's responsibilities: authorization, the clock, which bindings feed H and P, and joint
// consistency across the reads (use 3.25 for fixed compatible steps). Nothing here acquires,
// decodes, hashes or verifies, establishes a citation, judges a rule or certifies an instruction.
// A missing response refuses before a StrictRead exists, so there is no semantic refusal here. The
// projection does not require the final consistency check of a whole instruction, so a later
// recursive instruction can reuse it on individually valid reads.
//
// Misuse throws TypeError: forged or proxied handles and meters, a read of another index, a
// narrow pair of another type, a slot holding the other kind of read, a null slot that a selected
// field needs, and a required Ref outside the read's K. A bad position throws RangeError.
// Returned arrays and objects are fresh; handles are genuine and immutable.

import type { IndexName } from "./request.ts";
import { inspectStrict, isStrictRead, type StrictRead, strictRange, strictValue } from "./strict.ts";
import {
  type CheckedRule, endpointPair, EndpointWork, projectEndpoints, ruleEndpointMask, setSize, type Value,
} from "./value.ts";

export { EndpointWork } from "./value.ts";

/** The four endpoint fields of 11 §4 in name order, which is also their order in the pair. */
const NAMES = Object.freeze(["sourceHeader", "sourceSigners", "targetHeader", "targetSigners"] as const);
export type EndpointName = (typeof NAMES)[number];

interface FieldState {
  readonly index: "body" | "proof";
  readonly read: StrictRead;
  readonly keys: Value;
  readonly values: readonly Value[];
  readonly keyElements: Uint32Array;
  readonly elementKeys: Uint32Array;
  readonly elementRows: Uint32Array;
  readonly rowElements: Uint32Array;
}

const fieldToken = Symbol("prepared endpoint field");
let makeField: (state: FieldState) => EndpointField;
let openField: (x: unknown) => FieldState;

/** One prepared body or proof read: the exact StrictRead and one field Value per key of its K. */
export class EndpointField {
  readonly #state: FieldState;
  private constructor(token: typeof fieldToken, state: FieldState) {
    if (token !== fieldToken) throw new TypeError("only prepareField produces an EndpointField");
    this.#state = state;
    Object.freeze(this);
  }
  static {
    makeField = (state) => new EndpointField(fieldToken, state);
    openField = (x) => {
      if (typeof x !== "object" || x === null || !(#state in x)) {
        throw new TypeError("expected an EndpointField from prepareField");
      }
      return (x as EndpointField).#state;
    };
  }
}

export function isEndpointField(x: unknown): x is EndpointField {
  try {
    openField(x);
    return true;
  } catch {
    return false;
  }
}

function meterOf(meter: unknown): EndpointWork {
  if (!EndpointWork.is(meter)) throw new TypeError("the meter must be an EndpointWork");
  return meter;
}

/**
 * Prepares one strict body or proof read (see the module comment). Linear in the keys, the union
 * rows and the slot width: one range per key, one pass over the rows and the name copy of
 * inspectStrict. No contributor, demand or evidence is read.
 */
export function prepareField(read: StrictRead, meter: EndpointWork = new EndpointWork()): EndpointField {
  const m = meterOf(meter);
  if (!isStrictRead(read)) throw new TypeError("expected a StrictRead from assembleStrict");
  const f = inspectStrict(read);
  const index: IndexName = f.index;
  if (index !== "body" && index !== "proof") throw new TypeError("only a body or proof read supplies endpoint fields");
  EndpointWork.prepare(m);
  const k = setSize(f.keys);
  const bounds: number[] = new Array(k + 1);
  bounds[0] = 0;
  for (let i = 0; i < k; i += 1) {
    const r = strictRange(read, i);
    if (r.start !== bounds[i]) throw new Error("the ranges of a strict read are contiguous");
    bounds[i + 1] = r.end;
  }
  const p = projectEndpoints(index, strictValue(read), bounds, m);
  return makeField(Object.freeze({ index, read, keys: f.keys, ...p }));
}

/** What a prepared read shows: its index, the original read and the number of keys. */
export interface FieldInfo {
  readonly index: "body" | "proof";
  readonly read: StrictRead;
  readonly count: number;
}

export function inspectField(field: EndpointField): FieldInfo {
  const s = openField(field);
  return { index: s.index, read: s.read, count: s.values.length };
}

function position(x: unknown, length: number, what: string): number {
  if (typeof x !== "number" || !Number.isInteger(x) || x < 0 || x >= length) {
    throw new RangeError(`${what} must be an integer within the read`);
  }
  return x;
}

/** The field Value at a zero-based key position of K: Option(Header) or Set(Key). */
export function fieldValue(field: EndpointField, key: number): Value {
  const s = openField(field);
  return s.values[position(key, s.values.length, "a key position")]!;
}

/** The number of elements at a key: 0 or 1 for a header, the distinct signers for a proof read. */
export function fieldElements(field: EndpointField, key: number): number {
  const s = openField(field);
  const i = position(key, s.values.length, "a key position");
  return s.keyElements[i + 1]! - s.keyElements[i]!;
}

/**
 * The union rows behind one element of a key's field, in increasing order: the one row of a
 * present Header (element 0) or every proof row of one signer. Copying is proportional to them.
 */
export function elementRows(field: EndpointField, key: number, element: number): number[] {
  const s = openField(field);
  const i = position(key, s.values.length, "a key position");
  const base = s.keyElements[i]!;
  const g = base + position(element, s.keyElements[i + 1]! - base, "an element position");
  const out: number[] = [];
  for (let r = s.elementRows[g]!; r < s.elementRows[g + 1]!; r += 1) out.push(r);
  return out;
}

/** The key position and element position of one union row of the original StrictRead. */
export interface RowField {
  readonly key: number;
  readonly element: number;
}

export function rowField(field: EndpointField, row: number): RowField {
  const s = openField(field);
  const g = s.rowElements[position(row, s.rowElements.length, "a union row")]!;
  const key = s.elementKeys[g]!;
  return Object.freeze({ key, element: g - s.keyElements[key]! });
}

// ---------------------------------------------------------------------------------------------
// From fields to a pair

/** One selected field: its endpoint name, the prepared read and the key position in that read. */
export interface FieldUse {
  readonly name: EndpointName;
  readonly field: EndpointField;
  readonly key: number;
}

interface PairState {
  readonly plan: CheckedRule;
  readonly narrow: Value;
  readonly pair: Value;
  readonly uses: readonly FieldUse[];
}

const pairToken = Symbol("assembled endpoint pair");
let makePair: (state: PairState) => EndpointPair;
let openPair: (x: unknown) => PairState;

/** One assembled pair: the plan, the narrow pair, the resolved pair and every field use. */
export class EndpointPair {
  readonly #state: PairState;
  private constructor(token: typeof pairToken, state: PairState) {
    if (token !== pairToken) throw new TypeError("only assemblePair produces an EndpointPair");
    this.#state = state;
    Object.freeze(this);
  }
  static {
    makePair = (state) => new EndpointPair(pairToken, state);
    openPair = (x) => {
      if (typeof x !== "object" || x === null || !(#state in x)) {
        throw new TypeError("expected an EndpointPair from assemblePair");
      }
      return (x as EndpointPair).#state;
    };
  }
}

export function isEndpointPair(x: unknown): x is EndpointPair {
  try {
    openPair(x);
    return true;
  } catch {
    return false;
  }
}

/** A supplied slot: null, or a genuine prepared read of exactly the expected index. */
function slot(x: unknown, index: "body" | "proof", what: string): FieldState | null {
  if (x === null) return null;
  const s = openField(x);
  if (s.index !== index) throw new TypeError(`${what} must be a prepared ${index} read`);
  return s;
}

/**
 * Assembles one pair (see the module comment): the meter, the plan, both slots and their kinds
 * first, then the narrow pair, then one lookup per selected field in name order. A slot that no
 * selected field needs may be null. No row, signer set or evidence is read.
 */
export function assemblePair(
  plan: CheckedRule,
  pair: Value,
  header: EndpointField | null,
  proof: EndpointField | null,
  meter: EndpointWork = new EndpointWork(),
): EndpointPair {
  const m = meterOf(meter);
  const mask = ruleEndpointMask(plan);
  const h = slot(header, "body", "the header slot");
  const p = slot(proof, "proof", "the proof slot");
  if ((mask & 5) !== 0 && h === null) throw new TypeError("a selected header needs the body read");
  if ((mask & 10) !== 0 && p === null) throw new TypeError("a selected signer set needs the proof read");
  EndpointWork.pair(m);
  const built = endpointPair(plan, pair, h, p, m);
  const uses: FieldUse[] = [];
  for (let e = 0; e < 4; e += 1) {
    const key = built.keys[e]!;
    if (key < 0) continue;
    uses.push(Object.freeze({ name: NAMES[e]!, field: (e & 1 ? proof : header)!, key }));
  }
  return makePair(Object.freeze({ plan, narrow: pair, pair: built.pair, uses: Object.freeze(uses) }));
}

/** What an assembled pair shows. uses is a fresh array of immutable uses in endpoint name order. */
export interface PairInfo {
  readonly plan: CheckedRule;
  readonly narrow: Value;
  readonly pair: Value;
  readonly uses: FieldUse[];
}

export function inspectPair(pair: EndpointPair): PairInfo {
  const s = openPair(pair);
  return { plan: s.plan, narrow: s.narrow, pair: s.pair, uses: [...s.uses] };
}

/** The resolved pair, ready for judgeRule. */
export function resolvedPair(pair: EndpointPair): Value {
  return openPair(pair).pair;
}

/** One use by zero-based position in endpoint name order. */
export function pairUse(pair: EndpointPair, use: number): FieldUse {
  const s = openPair(pair);
  return s.uses[position(use, s.uses.length, "a use position")]!;
}
