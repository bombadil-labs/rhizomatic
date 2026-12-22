// Checked names and probe report relations: spec/alg2/04-coverage.md §4.

import { MAX_REPORTS, ProbeWork } from "../probe.ts";
import { StrictWork } from "../strict.ts";
import { ExecutionLimit } from "../../restricted.ts";
import {
  construct, open, type P, payloadNodes, RECORD, SCALARS, SET, type Ty, typeLevels, typeNodes,
  type Value,
} from "./rep.ts";
import { ValueWork } from "./work.ts";
import { resultLimit, typeLevelsFit } from "./budget.ts";
import { compareText, element, typeEqual } from "./order.ts";
import { Build, Invalid } from "./construct.ts";
import { mergeSort } from "./group.ts";
import { extent } from "../octets.ts";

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

export function readTextNames(input: unknown, meter: ValueWork, work: ProbeWork | StrictWork): TextNames {
  if (!(meter instanceof ValueWork)) throw new TypeError("the meter must be a ValueWork");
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

export function setElement(set: Value, position: number): Value {
  const s = open(set);
  if (s.type.k !== SET) throw new TypeError("expected a checked Set");
  const items = s.payload as readonly P[];
  if (!Number.isInteger(position) || position < 0 || position >= items.length) throw new RangeError("no such element");
  return construct((s.type as { of: Ty }).of, items[position]!);
}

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

/** Builds probe report Set from codes[i * c + j] = disposition * 4 + qualification (0 = complete, 1 = unavailable; qual 0..2). Emits in whole-row order without sorting. */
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
  if (extent(supplied) !== k * c) throw new TypeError("one code per demand");
  const codes = new Uint8Array(k * c);
  codes.set(supplied);
  for (let d = 0; d < codes.length; d += 1) {
    if ((codes[d]! & 3) > 2 || codes[d]! > 6) throw new TypeError("an invalid report code");
  }
  const ty = reportType(keyTy);
  typeLevelsFit(typeLevels(ty));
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
