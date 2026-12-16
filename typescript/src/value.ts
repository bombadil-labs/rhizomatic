// Typed values, one order and set membership: spec/alg2/01-values.md §1 under the local policy of
// docs/alg2/3-1-typed-keys.md. Abstract values only. No codec: spec/alg2/05-typed-bytes.md §2
// fixes the type distinctions, and a later decoder must check received order and uniqueness.
//
// makeValue checks a fully expanded type and one input of it, then builds an immutable checked
// value. Sets are sorted once by the value order and keep one of each equal group. sameType,
// compareValues and memberOf work on checked values only. A semantic refusal is a returned
// reason. A local limit throws ExecutionLimit with no value or answer. Host errors propagate.

import { isUint8Array } from "node:util/types";
import { reducedWithWidths, width, type Target } from "./assertion.ts";
import { ExecutionLimit, Work } from "./restricted.ts";

/** The local limits of one construction (docs/alg2/3-1-typed-keys.md, "One order and bounded work"). */
export const MAX_TYPE_LEVELS = 128;
export const MAX_NODES = 65_536;
/** Each numerator by opposite denominator width product of one Number comparison. */
export const MAX_COMPARISON_WIDTH = 1_048_576;

/** The ten scalar types take the Target tags, in ascending variant order. */
export type ScalarKind = Target["kind"];

/** A fully expanded type. Named fields and tuple items are sequences, so duplicates can be seen. */
export type ValueType =
  | { readonly kind: ScalarKind }
  | { readonly kind: "target" }
  | { readonly kind: "option"; readonly of: ValueType }
  | { readonly kind: "list"; readonly of: ValueType }
  | { readonly kind: "set"; readonly of: ValueType }
  | { readonly kind: "record"; readonly fields: readonly (readonly [string, ValueType])[] }
  | { readonly kind: "tuple"; readonly items: readonly ValueType[] };

/**
 * One input of a type. A scalar takes its own Target shape and Target takes any of the ten.
 * An Option takes None or Some. A list, a set and a tuple take sequences. A named record takes a
 * sequence of name/value pairs in any order.
 */
export type ValueInput =
  | Target
  | { readonly kind: "none" }
  | { readonly kind: "some"; readonly value: ValueInput }
  | readonly ValueInput[]
  | readonly (readonly [string, ValueInput])[];

export type Ordering = "less" | "equal" | "greater";

export type MakeResult =
  | { readonly ok: true; readonly value: Value }
  | { readonly ok: false; readonly reason: "invalid-value" };
export type CompareResult =
  | { readonly ok: true; readonly order: Ordering }
  | { readonly ok: false; readonly reason: "ill-typed" };
export type MemberResult =
  | { readonly ok: true; readonly member: boolean }
  | { readonly ok: false; readonly reason: "ill-typed" };

/**
 * Counts for typed values, kept apart from the ten counters of Work. The fraction budget of a
 * construction stays on Work: pass the same Work to share one budget across operations.
 */
export class ValueWork {
  readonly #work: Work;
  #typeNodes = 0;
  #valueNodes = 0;
  #typeChecks = 0;
  #comparisons = 0;
  #components = 0;
  #octets = 0;
  #widths = 0;

  constructor(work: Work = new Work()) {
    if (!(work instanceof Work)) throw new TypeError("a ValueWork needs a Work");
    this.#work = work;
  }

  /** The meter that holds the fraction budget. */
  get work() { return this.#work; }
  /** Type and input value occurrences visited by construction, each shared input per appearance. */
  get typeNodes() { return this.#typeNodes; }
  get valueNodes() { return this.#valueNodes; }
  /** Type nodes examined to check that two checked values have the same type. */
  get typeChecks() { return this.#typeChecks; }
  /** Element comparisons: one per sort, deduplication or probe step, or compareValues call. */
  get comparisons() { return this.#comparisons; }
  /** Value components visited inside those comparisons, the compared elements included. */
  get components() { return this.#components; }
  /** Text charges UTF-8 widths on each validation and on both sides through the last
   * scalar compared. An unpaired surrogate charges its two input bytes. For byte arrays
   * count each snapshot once per construction and one unit per compared position. */
  get octets() { return this.#octets; }
  /** Integer magnitude octets measured at construction and width products of Number comparisons. */
  get widths() { return this.#widths; }

  toJSON() {
    return {
      typeNodes: this.#typeNodes,
      valueNodes: this.#valueNodes,
      typeChecks: this.#typeChecks,
      comparisons: this.#comparisons,
      components: this.#components,
      octets: this.#octets,
      widths: this.#widths,
      fractions: this.#work.fractions,
    };
  }

  static nodes(m: ValueWork, type: number, value: number): void {
    m.#typeNodes += type;
    m.#valueNodes += value;
  }
  static budget(m: ValueWork): Work { return m.#work; }
  static typeCheck(m: ValueWork): void { m.#typeChecks++; }
  static comparison(m: ValueWork): void { m.#comparisons++; }
  static component(m: ValueWork): void { m.#components++; }
  static octets(m: ValueWork, n: number): void { m.#octets += n; }
  static widths(m: ValueWork, n: number): void { m.#widths += n; }
}

// ---------------------------------------------------------------------------------------------
// The checked representation. Private to this module and never handed out.

const KINDS = [
  "bool",
  "number",
  "text",
  "bytes",
  "time",
  "entity",
  "ref",
  "key",
  "external",
  "occurrence",
] as const satisfies readonly ScalarKind[];
const TARGET = 10;
const OPTION = 11;
const LIST = 12;
const SET = 13;
const RECORD = 14;
const TUPLE = 15;

type Ty =
  | { readonly k: number } // 0–9 scalars, 10 Target
  | { readonly k: typeof OPTION | typeof LIST | typeof SET; readonly of: Ty }
  | {
      readonly k: typeof RECORD;
      /** Names in ascending unsigned UTF-8 order and their corresponding types. */
      readonly names: readonly string[];
      readonly types: readonly Ty[];
    }
  | { readonly k: typeof TUPLE; readonly types: readonly Ty[] };

interface Num { readonly n: bigint; readonly d: bigint; readonly wn: number; readonly wd: number }
interface Int { readonly z: bigint; readonly w: number }
interface Byt { readonly media: string; readonly contents: Uint8Array }
interface Occ { readonly address: Uint8Array; readonly position: Int }
interface Tgt { readonly v: number; readonly p: P }
interface Some { readonly some: P }
const NONE: unique symbol = Symbol("None");
type P = boolean | Num | string | Byt | Int | Uint8Array | readonly string[] | Occ | Tgt | typeof NONE | Some | readonly P[];

const SCALARS: readonly Ty[] = Array.from({ length: 11 }, (_, k) => Object.freeze({ k }));

// TypeScript enforces private constructors only at compile time. Only the checker holds this token.
const checked = Symbol("checked value");
let construct: (type: Ty, payload: P) => Value;
let open: (value: unknown) => { type: Ty; payload: P };

/** One checked value: its full type and canonical contents. Immutable from outside this module. */
export class Value {
  readonly #type: Ty;
  readonly #payload: P;
  private constructor(token: typeof checked, type: Ty, payload: P) {
    if (token !== checked) throw new TypeError("use makeValue to construct a Value");
    this.#type = type;
    this.#payload = payload;
    Object.freeze(this);
  }
  static {
    construct = (type, payload) => new Value(checked, type, payload);
    open = (value) => {
      if (typeof value !== "object" || value === null || !(#payload in value)) {
        throw new TypeError("expected a checked Value from makeValue");
      }
      const v = value as Value;
      return { type: v.#type, payload: v.#payload };
    };
  }
}

// ---------------------------------------------------------------------------------------------
// Construction

/** An invalid type or input, thrown inside construction and caught at the boundary. */
class Invalid {}

/** Width of a Unicode scalar in UTF-8. */
function utf8Width(cp: number): number {
  return cp < 0x80 ? 1 : cp < 0x800 ? 2 : cp < 0x10000 ? 3 : 4;
}

/** State of one construction: the meter, the path of open inputs and the per-call copies. */
class Build {
  readonly path = new Set<object>();
  readonly buffers = new Map<Uint8Array, Uint8Array>();
  readonly m: ValueWork;
  constructor(m: ValueWork) {
    this.m = m;
  }

  // Instrumentation may be shared across calls. This allowance belongs to one build.
  remaining = MAX_NODES;

  requireNodes(count: number): void {
    if (count > this.remaining) throw new ExecutionLimit(`a construction exceeds ${MAX_NODES} expanded nodes`);
  }

  node(kind: "type" | "value"): void {
    this.requireNodes(1);
    this.remaining--;
    ValueWork.nodes(this.m, kind === "type" ? 1 : 0, kind === "value" ? 1 : 0);
  }

  enter(input: object): void {
    if (this.path.has(input)) throw new Invalid(); // a cycle
    this.path.add(input);
  }
  leave(input: object): void {
    this.path.delete(input);
  }

  /** Retain immutable strings directly. Content-keyed caches can do quadratic work
   * on long, equal-length strings. Encoding every appearance would multiply storage. */
  text(value: unknown): string {
    if (typeof value !== "string") throw new Invalid();
    let octets = 0;
    for (let i = 0; i < value.length;) {
      const cp = value.codePointAt(i)!;
      if (cp >= 0xd800 && cp <= 0xdfff) {
        ValueWork.octets(this.m, octets + 2);
        throw new Invalid();
      }
      octets += utf8Width(cp);
      i += cp > 0xffff ? 2 : 1;
    }
    ValueWork.octets(this.m, octets);
    return value;
  }

  /** A private copy, taken once per buffer object in this construction. */
  bytes(value: unknown, required?: number): Uint8Array {
    if (!isUint8Array(value)) throw new Invalid();
    const seen = this.buffers.get(value);
    if (seen !== undefined) {
      if (required !== undefined && seen.length !== required) throw new Invalid();
      return seen;
    }
    // Use the real extent, fixed before copying even if the backing store can grow.
    const length = Reflect.get(Uint8Array.prototype, "length", value);
    if (required !== undefined && length !== required) throw new Invalid();
    const buffer = Reflect.get(Uint8Array.prototype, "buffer", value);
    const offset = Reflect.get(Uint8Array.prototype, "byteOffset", value);
    const copy = new Uint8Array(new Uint8Array(buffer, offset, length));
    ValueWork.octets(this.m, copy.length);
    this.buffers.set(value, copy);
    return copy;
  }

  int(value: unknown): Int {
    if (typeof value !== "bigint") throw new Invalid();
    const w = width(value);
    ValueWork.widths(this.m, w);
    return { z: value, w };
  }
}

/**
 * Checks a fully expanded type and constructs one value of it (docs/alg2/3-1-typed-keys.md).
 * The whole type is checked first, then the input in its own order. The first violation or local
 * limit reached decides. A container checks its supplied count against the remaining nodes before
 * it visits or allocates any child, so a later invalid child can be preempted by a limit.
 * Fraction checks share the budget of `meter.work` across the construction, duplicates included.
 */
export function makeValue(type: unknown, input: unknown, meter: ValueWork = new ValueWork()): MakeResult {
  if (!(meter instanceof ValueWork)) throw new TypeError("the meter must be a ValueWork");
  const b = new Build(meter);
  try {
    const ty = checkType(b, type, 1);
    const payload = checkValue(b, ty, input);
    return { ok: true, value: construct(ty, payload) };
  } catch (error) {
    if (error instanceof Invalid) return { ok: false, reason: "invalid-value" };
    throw error;
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Check the own enumerable names and read the payload. The caller already read kind. */
function shape(value: unknown, expected: readonly string[]): Record<string, unknown> {
  if (!isObject(value)) throw new Invalid();
  const keys = Object.keys(value);
  if (keys.length !== expected.length || keys.some((key) => !expected.includes(key))) throw new Invalid();
  const out: Record<string, unknown> = Object.create(null);
  for (const key of expected) if (key !== "kind") out[key] = value[key];
  return out;
}

/** A sequence whose count is read once and fits the remaining nodes before any child is visited. */
function sequence(b: Build, value: unknown): { items: readonly unknown[]; count: number } {
  if (!Array.isArray(value)) throw new Invalid();
  const count = value.length;
  if (!Number.isSafeInteger(count) || count < 0) throw new Invalid();
  b.requireNodes(count);
  return { items: value, count };
}

function checkType(b: Build, input: unknown, level: number): Ty {
  if (level > MAX_TYPE_LEVELS) throw new ExecutionLimit(`a type exceeds ${MAX_TYPE_LEVELS} levels`);
  if (!isObject(input)) throw new Invalid();
  b.enter(input);
  b.node("type");
  const kind = input.kind;
  let ty: Ty;
  if (kind === "target") {
    shape(input, ["kind"]);
    ty = SCALARS[TARGET]!;
  } else if (kind === "option" || kind === "list" || kind === "set") {
    const { of } = shape(input, ["kind", "of"]);
    const k = kind === "option" ? OPTION : kind === "list" ? LIST : SET;
    ty = Object.freeze({ k, of: checkType(b, of, level + 1) });
  } else if (kind === "tuple") {
    const { items } = shape(input, ["items", "kind"]);
    const { items: list, count } = sequence(b, items);
    if (count === 0) {
      ty = emptyRecord();
    } else {
      b.enter(list);
      const types: Ty[] = [];
      for (let i = 0; i < count; i += 1) types.push(checkType(b, list[i], level + 1));
      b.leave(list);
      ty = Object.freeze({ k: TUPLE, types: Object.freeze(types) });
    }
  } else if (kind === "record") {
    const { fields } = shape(input, ["fields", "kind"]);
    ty = checkRecordType(b, fields, level);
  } else {
    const k = KINDS.indexOf(kind as ScalarKind);
    if (k < 0) throw new Invalid();
    shape(input, ["kind"]);
    ty = SCALARS[k]!;
  }
  b.leave(input);
  return ty;
}

function emptyRecord(): Ty {
  return Object.freeze({ k: RECORD, names: [], types: [] });
}

function checkRecordType(b: Build, fields: unknown, level: number): Ty {
  const { items, count } = sequence(b, fields);
  b.enter(items);
  const entries: { name: string; type: Ty }[] = [];
  for (let i = 0; i < count; i += 1) {
    const pair = items[i];
    if (!Array.isArray(pair)) throw new Invalid();
    b.enter(pair);
    if (pair.length !== 2) throw new Invalid();
    const name = b.text(pair[0]);
    const type = checkType(b, pair[1], level + 1);
    b.leave(pair);
    entries.push({ name, type });
  }
  b.leave(items);
  entries.sort((x, y) => compareText(b.m, x.name, y.name));
  for (let i = 1; i < entries.length; i += 1) {
    if (compareText(b.m, entries[i - 1]!.name, entries[i]!.name) === 0) throw new Invalid();
  }
  return Object.freeze({
    k: RECORD,
    names: Object.freeze(entries.map((e) => e.name)),
    types: Object.freeze(entries.map((e) => e.type)),
  });
}

/** Search the checked schema in the same order used to sort its fields. */
function fieldIndex(m: ValueWork, names: readonly string[], name: string): number {
  let lo = 0;
  let hi = names.length;
  while (lo < hi) {
    const mid = lo + ((hi - lo) >> 1);
    const c = compareText(m, name, names[mid]!);
    if (c === 0) return mid;
    if (c < 0) hi = mid;
    else lo = mid + 1;
  }
  throw new Invalid();
}

function checkValue(b: Build, ty: Ty, input: unknown): P {
  const k = ty.k;
  if (k < TARGET) {
    b.node("value");
    if (!isObject(input) || (input as { kind?: unknown }).kind !== KINDS[k]) throw new Invalid();
    return scalar(b, k, input);
  }
  if (k === TARGET) {
    b.node("value");
    if (!isObject(input)) throw new Invalid();
    const v = KINDS.indexOf((input as { kind?: unknown }).kind as ScalarKind);
    if (v < 0) throw new Invalid();
    return Object.freeze({ v, p: scalar(b, v, input) });
  }
  if (typeof input !== "object" || input === null) throw new Invalid();
  b.enter(input);
  b.node("value");
  let payload: P;
  switch (k) {
    case OPTION: {
      const of = (ty as { of: Ty }).of;
      const kind = isObject(input) ? input.kind : undefined;
      if (kind === "none") {
        shape(input, ["kind"]);
        payload = NONE;
      } else if (kind === "some") {
        const { value } = shape(input, ["kind", "value"]);
        payload = Object.freeze({ some: checkValue(b, of, value) });
      } else {
        throw new Invalid();
      }
      break;
    }
    case LIST:
    case SET: {
      const of = (ty as { of: Ty }).of;
      const { items, count } = sequence(b, input);
      const out: P[] = [];
      for (let i = 0; i < count; i += 1) out.push(checkValue(b, of, items[i]));
      payload = Object.freeze(k === SET ? canonicalSet(b.m, of, out) : out);
      break;
    }
    case TUPLE: {
      const types = (ty as { types: readonly Ty[] }).types;
      const { items, count } = sequence(b, input);
      if (count !== types.length) throw new Invalid();
      const out: P[] = [];
      for (let i = 0; i < count; i += 1) out.push(checkValue(b, types[i]!, items[i]));
      payload = Object.freeze(out);
      break;
    }
    case RECORD: {
      const r = ty as Extract<Ty, { k: typeof RECORD }>;
      const { items, count } = sequence(b, input);
      if (count !== r.types.length) throw new Invalid();
      const out: (P | undefined)[] = new Array(count).fill(undefined);
      const seen = new Uint8Array(count);
      for (let i = 0; i < count; i += 1) {
        const pair = items[i];
        if (!Array.isArray(pair)) throw new Invalid();
        b.enter(pair);
        if (pair.length !== 2) throw new Invalid();
        const at = fieldIndex(b.m, r.names, b.text(pair[0]));
        if (seen[at] === 1) throw new Invalid();
        seen[at] = 1;
        out[at] = checkValue(b, r.types[at]!, pair[1]);
        b.leave(pair);
      }
      payload = Object.freeze(out as P[]);
      break;
    }
    default:
      throw new Error("unreachable type code");
  }
  b.leave(input);
  return payload;
}

const SCALAR_FIELDS: Readonly<Record<ScalarKind, readonly string[]>> = {
  bool: ["kind", "value"],
  number: ["denominator", "kind", "numerator"],
  text: ["kind", "value"],
  bytes: ["contents", "kind", "media"],
  time: ["kind", "microseconds"],
  entity: ["kind", "name"],
  ref: ["address", "kind"],
  key: ["key", "kind"],
  external: ["kind", "locator", "scheme", "version"],
  occurrence: ["address", "kind", "position"],
};

/** The payload checks of 02 §2 for one Target shape. */
function scalar(b: Build, k: number, input: unknown): P {
  const f = shape(input, SCALAR_FIELDS[KINDS[k]!]);
  switch (KINDS[k]) {
    case "bool":
      if (typeof f.value !== "boolean") throw new Invalid();
      return f.value;
    case "number": {
      if (typeof f.numerator !== "bigint" || typeof f.denominator !== "bigint") throw new Invalid();
      const n = f.numerator;
      const d = f.denominator;
      if (d <= 0n) throw new Invalid();
      const wn = width(n);
      const wd = width(d);
      ValueWork.widths(b.m, wn + wd);
      if (!reducedWithWidths(n, d, wn, wd, ValueWork.budget(b.m))) throw new Invalid();
      return Object.freeze({ n, d, wn, wd });
    }
    case "text":
      return b.text(f.value);
    case "bytes": {
      const media = b.text(f.media);
      if (media === "") throw new Invalid();
      return Object.freeze({ media, contents: b.bytes(f.contents) });
    }
    case "time":
      return Object.freeze(b.int(f.microseconds));
    case "entity": {
      const name = b.bytes(f.name);
      if (name.length === 0) throw new Invalid();
      return name;
    }
    case "ref":
      return b.bytes(f.address, 32);
    case "key":
      return b.bytes(f.key, 32);
    case "external":
      return Object.freeze([b.text(f.scheme), b.text(f.locator), b.text(f.version)]);
    case "occurrence": {
      const address = b.bytes(f.address, 32);
      const position = b.int(f.position);
      if (position.z < 0n) throw new Invalid();
      return Object.freeze({ address, position: Object.freeze(position) });
    }
    default:
      throw new Error("unreachable scalar code");
  }
}

/** Sort a fresh array by the value order and keep one of each equal group. */
function canonicalSet(m: ValueWork, of: Ty, elements: P[]): P[] {
  elements.sort((x, y) => element(m, of, x, y));
  const out: P[] = [];
  for (const e of elements) {
    if (out.length === 0 || element(m, of, out[out.length - 1]!, e) !== 0) out.push(e);
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// The one order

function element(m: ValueWork, ty: Ty, a: P, b: P): number {
  ValueWork.comparison(m);
  return order(m, ty, a, b);
}

function sign(x: number | bigint): number {
  return x < 0 ? -1 : x > 0 ? 1 : 0;
}

/** -1, 0 or 1 for two payloads of one type. Records compare in name order, tuples by position. */
function order(m: ValueWork, ty: Ty, a: P, b: P): number {
  ValueWork.component(m);
  const k = ty.k;
  if (k < TARGET) return scalarOrder(m, k, a, b);
  switch (k) {
    case TARGET: {
      const x = a as Tgt;
      const y = b as Tgt;
      if (x.v !== y.v) return sign(x.v - y.v);
      return scalarOrder(m, x.v, x.p, y.p);
    }
    case OPTION: {
      if (a === NONE || b === NONE) return a === b ? 0 : a === NONE ? -1 : 1;
      return order(m, (ty as { of: Ty }).of, (a as Some).some, (b as Some).some);
    }
    case LIST:
    case SET: {
      const of = (ty as { of: Ty }).of;
      const x = a as readonly P[];
      const y = b as readonly P[];
      const n = Math.min(x.length, y.length);
      for (let i = 0; i < n; i += 1) {
        const c = order(m, of, x[i]!, y[i]!);
        if (c !== 0) return c;
      }
      return sign(x.length - y.length);
    }
    case RECORD:
    case TUPLE: {
      const types = (ty as { types: readonly Ty[] }).types;
      const x = a as readonly P[];
      const y = b as readonly P[];
      for (let i = 0; i < types.length; i += 1) {
        const c = order(m, types[i]!, x[i]!, y[i]!);
        if (c !== 0) return c;
      }
      return 0;
    }
    default:
      throw new Error("unreachable type code");
  }
}

function scalarOrder(m: ValueWork, k: number, a: P, b: P): number {
  switch (KINDS[k]) {
    case "bool":
      return a === b ? 0 : a === false ? -1 : 1;
    case "number":
      return numberOrder(m, a as Num, b as Num);
    case "text":
      return compareText(m, a as string, b as string);
    case "bytes": {
      const x = a as Byt;
      const y = b as Byt;
      return compareText(m, x.media, y.media) || compareOctets(m, x.contents, y.contents);
    }
    case "time":
      return intOrder(m, a as Int, b as Int);
    case "entity":
    case "ref":
    case "key":
      return compareOctets(m, a as Uint8Array, b as Uint8Array);
    case "external": {
      const x = a as readonly string[];
      const y = b as readonly string[];
      for (let i = 0; i < 3; i += 1) {
        const c = compareText(m, x[i]!, y[i]!);
        if (c !== 0) return c;
      }
      return 0;
    }
    case "occurrence": {
      const x = a as Occ;
      const y = b as Occ;
      return compareOctets(m, x.address, y.address) || intOrder(m, x.position, y.position);
    }
    default:
      throw new Error("unreachable scalar code");
  }
}

function intOrder(m: ValueWork, a: Int, b: Int): number {
  ValueWork.widths(m, Math.max(a.w, b.w));
  return a.z < b.z ? -1 : a.z > b.z ? 1 : 0;
}

/** Bounded per comparison before either cross product. Denominators are positive. */
function numberOrder(m: ValueWork, a: Num, b: Num): number {
  const left = crossWidth(a.wn, b.wd);
  const right = crossWidth(b.wn, a.wd);
  ValueWork.widths(m, left + right);
  const x = a.n * b.d;
  const y = b.n * a.d;
  return x < y ? -1 : x > y ? 1 : 0;
}

function crossWidth(p: number, q: number): number {
  if (p > MAX_COMPARISON_WIDTH || q > MAX_COMPARISON_WIDTH || p * q > MAX_COMPARISON_WIDTH) {
    throw new ExecutionLimit(`a Number comparison exceeds ${MAX_COMPARISON_WIDTH} width units`);
  }
  return p * q;
}

/**
 * UTF-8 preserves Unicode scalar order. Equal scalars occupy the same number of
 * UTF-16 units, so both strings advance together until the first difference.
 */
function compareText(m: ValueWork, a: string, b: string): number {
  const end = Math.min(a.length, b.length);
  let prefix = 0;
  for (let i = 0; i < end;) {
    const x = a.codePointAt(i)!;
    const y = b.codePointAt(i)!;
    if (x !== y) {
      ValueWork.octets(m, 2 * prefix + utf8Width(x) + utf8Width(y));
      return sign(x - y);
    }
    prefix += utf8Width(x);
    i += x > 0xffff ? 2 : 1;
  }
  ValueWork.octets(m, 2 * prefix);
  return sign(a.length - b.length);
}

/** Unsigned octet order, proper prefix first. */
function compareOctets(m: ValueWork, a: Uint8Array, b: Uint8Array): number {
  const n = Math.min(a.length, b.length);
  let i = 0;
  while (i < n && a[i] === b[i]) i += 1;
  ValueWork.octets(m, i < n ? i + 1 : i);
  if (i < n) return a[i]! < b[i]! ? -1 : 1;
  return sign(a.length - b.length);
}

function typeEqual(m: ValueWork, a: Ty, b: Ty): boolean {
  ValueWork.typeCheck(m);
  if (a === b) return true;
  if (a.k !== b.k) return false;
  switch (a.k) {
    case OPTION:
    case LIST:
    case SET:
      return typeEqual(m, (a as { of: Ty }).of, (b as { of: Ty }).of);
    case RECORD: {
      const x = a as Extract<Ty, { k: typeof RECORD }>;
      const y = b as Extract<Ty, { k: typeof RECORD }>;
      if (x.names.length !== y.names.length) return false;
      for (let i = 0; i < x.names.length; i += 1) {
        if (compareText(m, x.names[i]!, y.names[i]!) !== 0) return false;
        if (!typeEqual(m, x.types[i]!, y.types[i]!)) return false;
      }
      return true;
    }
    case TUPLE: {
      const x = (a as { types: readonly Ty[] }).types;
      const y = (b as { types: readonly Ty[] }).types;
      if (x.length !== y.length) return false;
      for (let i = 0; i < x.length; i += 1) if (!typeEqual(m, x[i]!, y[i]!)) return false;
      return true;
    }
    default:
      return true; // equal scalar or Target codes
  }
}

// ---------------------------------------------------------------------------------------------
// Operations on checked values

const ORDER: readonly Ordering[] = ["less", "equal", "greater"];

/** Exact type equality, inspecting the full types even of empty sets and None. */
export function sameType(a: Value, b: Value, meter: ValueWork = new ValueWork()): boolean {
  return typeEqual(meter, open(a).type, open(b).type);
}

/** One element comparison at a shared type. Different types are ill-typed. */
export function compareValues(a: Value, b: Value, meter: ValueWork = new ValueWork()): CompareResult {
  const x = open(a);
  const y = open(b);
  if (!typeEqual(meter, x.type, y.type)) return { ok: false, reason: "ill-typed" };
  return { ok: true, order: ORDER[element(meter, x.type, x.payload, y.payload) + 1]! };
}

/**
 * Whether x of T belongs to s of Set(T): one type check, then a binary search of the checked set
 * in at most ⌈log2(n+1)⌉ element comparisons. Any other type combination is ill-typed.
 */
export function memberOf(x: Value, s: Value, meter: ValueWork = new ValueWork()): MemberResult {
  const e = open(x);
  const set = open(s);
  if (set.type.k !== SET) return { ok: false, reason: "ill-typed" };
  const of = (set.type as { of: Ty }).of;
  if (!typeEqual(meter, e.type, of)) return { ok: false, reason: "ill-typed" };
  const items = set.payload as readonly P[];
  let lo = 0;
  let hi = items.length;
  while (lo < hi) {
    const mid = lo + ((hi - lo) >> 1);
    const c = element(meter, of, e.payload, items[mid]!);
    if (c === 0) return { ok: true, member: true };
    if (c < 0) hi = mid;
    else lo = mid + 1;
  }
  return { ok: true, member: false };
}

/**
 * A fresh copy of the full checked type and its contents in input shape: record fields in name
 * order and set elements in value order. Repeated byte arrays share one copy within this
 * inspection. No copy aliases the checked value or another inspection.
 */
export function inspectValue(value: Value): { readonly type: ValueType; readonly value: ValueInput } {
  const { type, payload } = open(value);
  const copies = new Map<Uint8Array, Uint8Array>();
  function copy(bytes: Uint8Array): Uint8Array {
    const cached = copies.get(bytes);
    if (cached) return cached;
    const result = new Uint8Array(bytes);
    copies.set(bytes, result);
    return result;
  }
  return { type: showType(type), value: show(type, payload, copy) };
}

function showType(ty: Ty): ValueType {
  const k = ty.k;
  if (k < TARGET) return { kind: KINDS[k]! };
  switch (k) {
    case TARGET:
      return { kind: "target" };
    case OPTION:
    case LIST:
    case SET:
      return {
        kind: k === OPTION ? "option" : k === LIST ? "list" : "set",
        of: showType((ty as { of: Ty }).of),
      };
    case RECORD: {
      const r = ty as Extract<Ty, { k: typeof RECORD }>;
      return { kind: "record", fields: r.names.map((name, i) => [name, showType(r.types[i]!)] as const) };
    }
    default:
      return { kind: "tuple", items: (ty as { types: readonly Ty[] }).types.map(showType) };
  }
}

type CopyBytes = (bytes: Uint8Array) => Uint8Array;

function show(ty: Ty, p: P, copy: CopyBytes): ValueInput {
  const k = ty.k;
  if (k < TARGET) return showScalar(k, p, copy);
  switch (k) {
    case TARGET:
      return showScalar((p as Tgt).v, (p as Tgt).p, copy);
    case OPTION:
      return p === NONE
        ? { kind: "none" }
        : { kind: "some", value: show((ty as { of: Ty }).of, (p as Some).some, copy) };
    case LIST:
    case SET:
      return (p as readonly P[]).map((e) => show((ty as { of: Ty }).of, e, copy));
    case RECORD: {
      const r = ty as Extract<Ty, { k: typeof RECORD }>;
      return (p as readonly P[]).map((e, i) => [r.names[i]!, show(r.types[i]!, e, copy)] as const);
    }
    default: {
      const types = (ty as { types: readonly Ty[] }).types;
      return (p as readonly P[]).map((e, i) => show(types[i]!, e, copy));
    }
  }
}

function showScalar(k: number, p: P, copy: CopyBytes): Target {
  switch (KINDS[k]) {
    case "bool":
      return { kind: "bool", value: p as boolean };
    case "number":
      return { kind: "number", numerator: (p as Num).n, denominator: (p as Num).d };
    case "text":
      return { kind: "text", value: p as string };
    case "bytes":
      return { kind: "bytes", media: (p as Byt).media, contents: copy((p as Byt).contents) };
    case "time":
      return { kind: "time", microseconds: (p as Int).z };
    case "entity":
      return { kind: "entity", name: copy(p as Uint8Array) };
    case "ref":
      return { kind: "ref", address: copy(p as Uint8Array) };
    case "key":
      return { kind: "key", key: copy(p as Uint8Array) };
    case "external": {
      const [scheme, locator, version] = p as readonly string[];
      return { kind: "external", scheme: scheme!, locator: locator!, version: version! };
    }
    case "occurrence":
      return {
        kind: "occurrence",
        address: copy((p as Occ).address),
        position: (p as Occ).position.z,
      };
    default:
      throw new Error("unreachable scalar code");
  }
}
