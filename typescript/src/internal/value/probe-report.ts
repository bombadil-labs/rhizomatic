// Checked names and the report relation of a probe: spec/alg2/04-coverage.md §4.

import { isUint8Array } from "node:util/types";
import { MAX_REPORTS, ProbeWork } from "../probe.ts";
import { StrictWork } from "../strict.ts";
import { ExecutionLimit } from "../../restricted.ts";
import { MAX_TYPE_LEVELS } from "../limits.ts";
import {
  construct, open, type P, payloadNodes, RECORD, SCALARS, SET, type Ty, typeLevels, typeNodes,
  type Value,
} from "./rep.ts";
import { ValueWork } from "./work.ts";
import { resultLimit } from "./budget.ts";
import { compareText, element, typeEqual } from "./order.ts";
import { Build, Invalid } from "./construct.ts";
import { mergeSort } from "./group.ts";

// ---------------------------------------------------------------------------------------------
// Probe report relations (spec/alg2/04-coverage.md §4, docs/alg2/3-22-probe.md)
//
// Three checked pieces for the private assembly in ./probe.ts. TextNames reads one
// caller sequence of component names, checks each as Text and proves them distinct by one sort.
// sameElement compares a checked value with one element of a checked Set. buildReports forms the
// report Set from a checked key Set, sealed TextNames and one small code per demand. Each returns
// only checked values: whatever codes a caller supplies, the result is a valid Set of its type.

const REPORT_FIELDS: readonly string[] = Object.freeze(["component", "disposition", "key", "qualification"]);
const DISPOSITIONS: readonly string[] = Object.freeze(["complete", "unavailable"]);
const QUALIFICATIONS: readonly string[] = Object.freeze(["other-profiles-observed", "none-observed", "unknown"]);

const sealedNames = Symbol("checked names");
let openNames: (names: unknown) => { readonly names: readonly string[]; readonly order: readonly number[] };
let createNames: (names: readonly string[], order: readonly number[]) => TextNames;

/** Distinct Text names in slot order and their ordinals in chapter 01 Text order. */
export class TextNames {
  readonly #names: readonly string[];
  readonly #order: readonly number[];
  readonly length: number;
  private constructor(token: typeof sealedNames, names: readonly string[], order: readonly number[]) {
    if (token !== sealedNames) throw new TypeError("use readTextNames to obtain TextNames");
    this.#names = names;
    this.#order = order;
    this.length = names.length;
    Object.freeze(this);
  }
  static {
    createNames = (names, order) => new TextNames(sealedNames, names, order);
    openNames = (x) => {
      if (typeof x !== "object" || x === null || !(#names in x)) throw new TypeError("expected TextNames from readTextNames");
      return { names: (x as TextNames).#names, order: (x as TextNames).#order };
    };
  }
}

/** A fresh copy of the names in slot order. */
export function textNames(names: TextNames): string[] {
  return [...openNames(names).names];
}

/**
 * Reads one caller sequence of component names (docs/alg2/3-22-probe.md, 3-23-strict.md). The
 * names count on the meter of the reading operation, a ProbeWork or a StrictWork. The length is read
 * once: anything but an array, an invalid length or zero names throws TypeError, and more than
 * MAX_REPORTS throws ExecutionLimit before any entry is read. Then each entry once, in sequence: a
 * hole, a non-string or an unpaired surrogate throws TypeError. Each name charges its UTF-8
 * octets. After reading, one merge sort of the ordinals in Text order and one pass over adjacent
 * pairs; an equal pair throws TypeError.
 */
export function readTextNames(input: unknown, meter: ValueWork, work: ProbeWork | StrictWork): TextNames {
  if (!(meter instanceof ValueWork)) throw new TypeError("the meter must be a ValueWork");
  // Name counts go to the meter of the operation that reads them: a probe or a strict read.
  const strict = StrictWork.is(work);
  const readName = strict ? () => StrictWork.readName(work) : () => ProbeWork.readName(work as ProbeWork);
  const counted = strict ? () => StrictWork.compare(work) : () => ProbeWork.compare(work as ProbeWork);
  if (!Array.isArray(input)) throw new TypeError("the component names must be an array");
  const count: unknown = input.length;
  if (typeof count !== "number" || !Number.isInteger(count) || count < 0 || count > 0xffff_ffff) {
    throw new TypeError("invalid array length");
  }
  if (count === 0) throw new TypeError("a slot names at least one component");
  if (count > MAX_REPORTS) throw new ExecutionLimit(`a slot has more than ${MAX_REPORTS} components`);
  const b = new Build(meter);
  const names: string[] = [];
  for (let i = 0; i < count; i += 1) {
    if (!Object.hasOwn(input, i)) throw new TypeError("a component name is missing");
    const name: unknown = input[i];
    try {
      names.push(b.text(name));
      readName();
    } catch (error) {
      if (error instanceof Invalid) throw new TypeError("a component name must be well-formed Text");
      throw error;
    }
  }
  const compare = (x: number, y: number) => {
    counted();
    ValueWork.comparison(meter);
    return compareText(meter, names[x]!, names[y]!);
  };
  const order = mergeSort(names.map((_, i) => i), compare);
  for (let t = 1; t < count; t += 1) {
    if (compare(order[t - 1]!, order[t]!) === 0) throw new TypeError("component names must be distinct");
  }
  return createNames(Object.freeze(names), Object.freeze(order));
}

/** The number of elements of a checked Set. Anything else throws TypeError. */
export function setSize(set: Value): number {
  const s = open(set);
  if (s.type.k !== SET) throw new TypeError("expected a checked Set");
  return (s.payload as readonly P[]).length;
}

/**
 * The element at position i of a checked Set in chapter 01 order, as an immutable checked Value of
 * the Set's element type (docs/alg2/3-24-acquire.md). The type and contents are taken directly
 * from the checked Set: no copy, encoding round trip, validation or fraction work. A position
 * outside the Set throws RangeError, and anything but a checked Set throws TypeError.
 */
export function setElement(set: Value, position: number): Value {
  const s = open(set);
  if (s.type.k !== SET) throw new TypeError("expected a checked Set");
  const items = s.payload as readonly P[];
  if (!Number.isInteger(position) || position < 0 || position >= items.length) throw new RangeError("no such element");
  return construct((s.type as { of: Ty }).of, items[position]!);
}

/**
 * Whether x has exactly the element type of the checked Set and equals its element at position i
 * in chapter 01 order: one type check, then one element comparison. A position outside the Set
 * throws RangeError.
 */
export function sameElement(set: Value, position: number, x: Value, meter: ValueWork): boolean {
  const s = open(set);
  const e = open(x);
  if (!(meter instanceof ValueWork)) throw new TypeError("the meter must be a ValueWork");
  if (s.type.k !== SET) throw new TypeError("expected a checked Set");
  const items = s.payload as readonly P[];
  if (!Number.isInteger(position) || position < 0 || position >= items.length) throw new RangeError("no such element");
  const of = (s.type as { of: Ty }).of;
  if (!typeEqual(meter, e.type, of)) return false;
  return element(meter, of, e.payload, items[position]!) === 0;
}

/** The report type: Set of {component Text, disposition Text, key R, qualification Text}. */
function reportType(key: Ty): Ty {
  const text = SCALARS[2]!;
  return Object.freeze({
    k: SET,
    of: Object.freeze({ k: RECORD, names: REPORT_FIELDS, types: Object.freeze([text, text, key, text]) }),
  });
}

/**
 * The report relation of a probe over a checked key Set of k keys and c checked names. `codes`
 * holds one code per demand at position i × c + j for key i and component j: disposition × 4 +
 * qualification, with disposition 0 complete or 1 unavailable and qualification 0, 1 or 2. Any
 * other length or code throws TypeError. The size d + 6 + c × Σ(4 + p(i)) is checked against
 * MAX_NODES before any row exists. Then, for each name in Text order, the complete keys in
 * increasing position and then the unavailable ones: whole-row order with no sort of rows.
 * `demands[r]` is the demand position of result position r.
 */
export function buildReports(
  keys: Value,
  names: TextNames,
  supplied: Uint8Array,
  meter: ValueWork,
): { readonly value: Value; readonly demands: Uint32Array; readonly nodes: number } {
  const s = open(keys);
  const n = openNames(names);
  if (!(meter instanceof ValueWork)) throw new TypeError("the meter must be a ValueWork");
  if (s.type.k !== SET) throw new TypeError("the keys must be a checked Set");
  const keyTy = (s.type as { of: Ty }).of;
  const items = s.payload as readonly P[];
  const k = items.length;
  const c = n.names.length;
  // This helper is callable on its own. Bound the copy by the real view length and
  // check the extra type level even for Sets outside the seven index schemas.
  if (k * c > MAX_REPORTS) throw new ExecutionLimit(`a probe reports more than ${MAX_REPORTS} demands`);
  if (!isUint8Array(supplied) || Reflect.get(Uint8Array.prototype, "length", supplied) !== k * c) {
    throw new TypeError("one code per demand");
  }
  const codes = new Uint8Array(k * c);
  codes.set(supplied);
  for (let d = 0; d < codes.length; d += 1) {
    if ((codes[d]! & 3) > 2 || codes[d]! > 6) throw new TypeError("an invalid report code");
  }
  const ty = reportType(keyTy);
  if (typeLevels(ty) > MAX_TYPE_LEVELS) throw new ExecutionLimit(`a result type exceeds ${MAX_TYPE_LEVELS} levels`);
  let perComponent = 0;
  for (const key of items) perComponent += 4 + payloadNodes(keyTy, key);
  const nodes = typeNodes(ty) + 1 + c * perComponent;
  resultLimit(nodes);

  const rows: P[] = new Array(k * c);
  const demands = new Uint32Array(k * c);
  let r = 0;
  for (const j of n.order) {
    const name = n.names[j]!;
    for (const disposition of [0, 1]) {
      for (let i = 0; i < k; i += 1) {
        const d = i * c + j;
        const code = codes[d]!;
        if (code >> 2 !== disposition) continue;
        rows[r] = Object.freeze<P[]>([name, DISPOSITIONS[disposition]!, items[i]!, QUALIFICATIONS[code & 3]!]);
        demands[r] = d;
        r += 1;
      }
    }
  }
  if (r !== k * c) throw new Error("every demand gives exactly one report");
  const payload = Object.freeze(rows);
  if (typeNodes(ty) + payloadNodes(ty, payload) !== nodes) throw new Error("report size disagrees with its rows");
  return { value: construct(ty, payload), demands, nodes };
}
